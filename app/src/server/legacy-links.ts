import { randomBytes } from 'node:crypto';

import { UserInfo } from '@shared/api/models';
import { HTTPException } from 'hono/http-exception';

import { Db } from './db';
import { Lobbies } from './lobbies';
import { Mail } from './mail';

const TTL_MS = 60 * 60_000;

/**
 * Moves lobbies of an old paint login (owned by email only) to the signed-in account when the emails differ:
 * a link mailed to the old address proves the user owns it.
 * ponytail: transition feature; delete this file, its endpoints and the settings section once no lobby
 * lacks a creatorUserId (`SELECT COUNT(*) FROM lobbies WHERE creatorUserId IS NULL`).
 */
export class LegacyLinks {
  constructor(
    private readonly _db: Db,
    private readonly _lobbies: Lobbies,
    private readonly _mail: Pick<Mail, 'send'>,
    private readonly _appUrl: string
  ) {}

  /**
   * Mails a confirm link if the address owns unclaimed lobbies; returns whether it did.
   * ponytail: tells a signed-in user whether an address has old projects (minor probing); fine for a transition feature.
   */
  public async request(user: UserInfo, rawEmail: string): Promise<boolean> {
    const email = rawEmail?.trim();
    if (!email || !email.includes('@')) {
      throw new HTTPException(400, { message: 'Invalid email' });
    }
    // One pending request per user: a new one replaces the last (and limits mails to one address at a time).
    await this._db.run(
      'DELETE FROM legacyLinks WHERE userId = ? OR expires < ?',
      user.id,
      Date.now()
    );
    if ((await this._lobbies.countUnclaimed(email)) === 0) {
      return false;
    }
    const token = randomBytes(24).toString('base64url');
    await this._db.run(
      'INSERT INTO legacyLinks(token, userId, email, expires) VALUES (?, ?, ?, ?)',
      token,
      user.id,
      email,
      Date.now() + TTL_MS
    );

    const url = `${this._appUrl}/settings/link/${token}`;
    const html = `
    <h1>Doodle chain <small>by awdlab</small></h1>
    <p>Someone asked to move the Doodle chain projects of this email address to their new awdlab account.</p>
    <p>If that was you, open this link while signed in to that account (valid for 1 hour):
      <a href="${url}">Connect my old projects</a></p>
    <p>If it was not you, ignore this mail; nothing changes.</p>
    `;
    this._mail.send(email, 'Connect your old Doodle chain projects', html);
    return true;
  }

  /** Moves the old login's lobbies to the user who asked. The token is single-use. */
  public async confirm(user: UserInfo, token: string): Promise<number> {
    const link = await this._db.serial(async c => {
      const row = (await c.get(
        'SELECT email FROM legacyLinks WHERE token = ? AND userId = ? AND expires > ?',
        token,
        user.id,
        Date.now()
      )) as { email: string } | undefined;
      await c.run('DELETE FROM legacyLinks WHERE token = ?', token);
      return row;
    });
    if (!link) {
      throw new HTTPException(400, {
        message: 'This link is invalid, expired, or was requested from another account',
      });
    }
    return this._lobbies.claimByEmail(user, link.email);
  }
}
