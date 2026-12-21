import {
  AddPixelsRequest,
  AdminLinkRequestDto,
  AdminUserDto,
  ConfirmIncrementRequest,
  CreateLobbyRequest,
  EditPixelsRequest,
  LegacyLinkConfirmRequestDto,
  LegacyLinkRequestDto,
  NewInviteCodeRequestDto,
  ValidateCreatorSecretRequestDto,
  ValidateInviteCodeRequestDto,
} from '@shared/api/models';
import { safeLobbyName } from '@shared/utils/safe-lobby-name';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import supertokens from 'supertokens-node';

import { Auth } from './auth';
import { Db } from './db';
import { LegacyLinks } from './legacy-links';
import { Lobbies } from './lobbies';

export interface ApiDeps {
  db: Db;
  auth: Auth;
  lobbies: Lobbies;
  legacyLinks: LegacyLinks;
  /** The app's public origin. */
  appUrl: string;
}

/** Everything under /api. */
export function apiRouter({ db, auth, lobbies, legacyLinks, appUrl }: ApiDeps) {
  const api = new Hono().basePath('/api');

  api.onError((err, c) => {
    if (err instanceof HTTPException) {
      return err.getResponse();
    }
    console.error(c.req.method, c.req.path, err);
    return c.json({ statusCode: 500, message: 'Internal server error' }, 500);
  });

  api.use('/auth/*', auth.routes); // SuperTokens: session refresh, sign-out
  // Called by the account app (no session; Bearer GRANT_SECRET), before the terms gate.
  api.post(
    '/account/:event',
    auth.hooks({
      secret: process.env['GRANT_SECRET'] ?? '',
      onDeleteUser: userId => lobbies.deleteLobbiesOfUser(userId),
      onExportUser: userId => lobbies.exportLobbiesOfUser(userId),
    })
  );
  api.use('/*', auth.requireTerms);

  // --- me

  /** The signed-in user. Also claims old-login lobbies with the same email (the common case after the switch). */
  api.get('/me', async c => {
    const user = await auth.requireUser(c);
    await lobbies.claimByEmail(user);
    return c.json(user);
  });

  api.post('/me/legacy-link', async c => {
    const { email } = await c.req.json<LegacyLinkRequestDto>();
    return c.json({ sent: await legacyLinks.request(await auth.requireUser(c), email) });
  });

  api.post('/me/legacy-link/confirm', async c => {
    const { token } = await c.req.json<LegacyLinkConfirmRequestDto>();
    return c.json({ claimed: await legacyLinks.confirm(await auth.requireUser(c), token) });
  });

  // --- lobby

  api.get('/lobby/my-lobbies', async c => {
    const user = await auth.requireUser(c);
    await lobbies.claimByEmail(user);
    return c.json(await lobbies.getLobbiesOfUser(user));
  });

  api.get('/lobby/:lobbyId', async c => {
    // Server-side renders come without the user's cookies.
    const user =
      c.req.query('isBrowser') === 'true' ? ((await auth.userOf(c)) ?? undefined) : undefined;
    return c.json(await lobbies.getLobby(c.req.param('lobbyId'), user));
  });

  // The owner gets the project's mails (contributions to accept): no lobby without a confirmed email.
  api.post('/lobby', auth.requireEmail, async c => {
    const user = await auth.requireUser(c);
    return c.json(await lobbies.createLobby(await c.req.json<CreateLobbyRequest>(), user));
  });

  api.post('/lobby/invite', async c => {
    const user = await auth.requireUser(c);
    return c.json(await lobbies.generateInvite(await c.req.json<NewInviteCodeRequestDto>(), user));
  });

  api.post('/lobby/invite/validate', async c =>
    c.json(await lobbies.inviteValid(await c.req.json<ValidateInviteCodeRequestDto>()))
  );

  api.post('/lobby/validateCreator', async c => {
    const user = await auth.requireUser(c);
    return c.json(
      await lobbies.validateCreator(await c.req.json<ValidateCreatorSecretRequestDto>(), user)
    );
  });

  api.post('/lobby/increment', async c => {
    const user = (await auth.userOf(c)) ?? undefined;
    await lobbies.addIncrement(await c.req.json<AddPixelsRequest>(), user);
    return c.body(null, 204);
  });

  api.patch('/lobby/increment', async c => {
    const user = await auth.requireUser(c);
    await lobbies.editIncrement(await c.req.json<EditPixelsRequest>(), user);
    return c.body(null, 204);
  });

  api.patch('/lobby/increment/confirm', async c => {
    const user = await auth.requireUser(c);
    await lobbies.confirmIncrement(await c.req.json<ConfirmIncrementRequest>(), user);
    return c.body(null, 204);
  });

  // The accept/reject links in the creator's "new contribution" mail.
  for (const action of ['accept', 'reject'] as const) {
    api.get(`/lobby/${action}/:lobbyId/:code`, async c => {
      const lobby = await lobbies.acceptOrReject(
        c.req.param('lobbyId'),
        c.req.param('code'),
        action === 'accept'
      );
      const result = action === 'accept' ? 'confirmed' : 'rejected';
      return c.redirect(`${appUrl}/lobby/${safeLobbyName(lobby.name)}/${lobby.id}?${result}=true`);
    });
  }

  // --- admin: every user with their lobby count, and linking old paint logins

  /** Every account (with or without lobbies), then every old paint login that still owns lobbies. */
  api.get('/admin/users', async c => {
    await auth.requireAdmin(c);
    const byUser = await db.all<{ id: string; n: number }>(
      'SELECT creatorUserId AS id, COUNT(*) AS n FROM lobbies WHERE creatorUserId IS NOT NULL GROUP BY creatorUserId'
    );
    const legacy = await db.all<{ email: string; n: number }>(
      'SELECT creatorEmail AS email, COUNT(*) AS n FROM lobbies WHERE creatorUserId IS NULL GROUP BY creatorEmail'
    );

    const counts = new Map(byUser.map(u => [u.id, Number(u.n)]));
    const users: AdminUserDto[] = [];
    if (!auth.dev) {
      let paginationToken: string | undefined;
      do {
        const page = await supertokens.getUsersNewestFirst({
          tenantId: 'public',
          limit: 500,
          paginationToken,
        });
        for (const u of page.users) {
          users.push({ userId: u.id, email: u.emails[0], lobbies: counts.get(u.id) ?? 0 });
          counts.delete(u.id);
        }
        paginationToken = page.nextPaginationToken;
      } while (paginationToken);
    }
    // Left over: dev mode, or accounts deleted at the core whose lobbies are still here.
    for (const [userId, lobbies] of counts) {
      users.push({ userId, lobbies });
    }
    for (const l of legacy) {
      users.push({ email: l.email, lobbies: Number(l.n) });
    }
    return c.json(users.sort((a, b) => b.lobbies - a.lobbies));
  });

  /** The lobbies of an account (`userId`) or of an old paint login (`email`; none: old lobbies without an email). */
  api.get('/admin/lobbies', async c => {
    await auth.requireAdmin(c);
    const userId = c.req.query('userId');
    const found = userId
      ? await db.lobbies('creatorUserId = ?', userId)
      : await db.lobbies('creatorEmail = ? AND creatorUserId IS NULL', c.req.query('email') ?? '');
    return c.json(found.map(l => ({ id: l.id, name: l.name })));
  });

  /** Moves an old paint login's lobbies to an account, without the emailed confirm (the admin vouches). */
  api.post('/admin/link', async c => {
    await auth.requireAdmin(c);
    const request = await c.req.json<AdminLinkRequestDto>();
    if (!request.email || !request.userId) {
      throw new HTTPException(400, { message: 'email and userId' });
    }
    if (!auth.dev && !(await supertokens.getUser(request.userId))) {
      throw new HTTPException(400, { message: 'No such account' });
    }
    const claimed = await lobbies.claimByEmail(
      { id: request.userId, email: (await auth.emailOf(request.userId)) ?? undefined },
      request.email
    );
    return c.json({ claimed });
  });

  return api;
}
