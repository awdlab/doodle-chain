import { BadRequestException, Body, Controller, Get, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import supertokens from 'supertokens-node';

import { auth, emailOf, requireAdmin } from './auth/auth.js';
import { AdminLinkRequestDto } from './models/dtos/admin-link-request.dto.js';
import { AdminUserDto } from './models/dtos/admin-user.dto.js';
import { LegacyLinkConfirmResponseDto } from './models/dtos/legacy-link-confirm-response.dto.js';
import { LobbyPreviewResponse } from './models/dtos/lobby-preview-response.dto.js';
import { DbService } from './services/db.service.js';
import { LobbyService } from './services/lobby.service.js';

/** For the account app's admins (ADMIN_IDS): every user with their lobby count, and linking old paint logins. */
@Controller('admin')
export class AdminController {
  private readonly _db: DbService;
  private readonly _lobbies: LobbyService;

  constructor(db: DbService, lobbies: LobbyService) {
    this._db = db;
    this._lobbies = lobbies;
  }

  /** Every account (with or without lobbies), then every old paint login that still owns lobbies. */
  @Get('users')
  public async users(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response
  ): Promise<AdminUserDto[]> {
    await requireAdmin(req, res);
    const byUser = await this._db.all<{ id: string; n: number }>(
      'SELECT creatorUserId AS id, COUNT(*) AS n FROM lobbies WHERE creatorUserId IS NOT NULL GROUP BY creatorUserId'
    );
    const legacy = await this._db.all<{ email: string; n: number }>(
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
    return users.sort((a, b) => b.lobbies - a.lobbies);
  }

  /** The lobbies of an account (`userId`) or of an old paint login (`email`; none: old lobbies without an email). */
  @Get('lobbies')
  public async lobbies(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Query('userId') userId?: string,
    @Query('email') email?: string
  ): Promise<LobbyPreviewResponse[]> {
    await requireAdmin(req, res);
    const lobbies = userId
      ? await this._db.lobbies('creatorUserId = ?', userId)
      : await this._db.lobbies('creatorEmail = ? AND creatorUserId IS NULL', email ?? ''); // none: ''
    return lobbies.map(l => ({ id: l.id, name: l.name }));
  }

  /** Moves an old paint login's lobbies to an account, without the emailed confirm (the admin vouches). */
  @Post('link')
  public async link(
    @Body() request: AdminLinkRequestDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response
  ): Promise<LegacyLinkConfirmResponseDto> {
    await requireAdmin(req, res);
    if (!request.email || !request.userId) {
      throw new BadRequestException('email and userId');
    }
    if (!auth.dev && !(await supertokens.getUser(request.userId))) {
      throw new BadRequestException('No such account');
    }
    const claimed = await this._lobbies.claimByEmail(
      { id: request.userId, email: await emailOf(request.userId) },
      request.email
    );
    return { claimed };
  }
}
