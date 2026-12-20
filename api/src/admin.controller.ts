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
    const byUser = await this._db.lobbies
      .aggregate<{ _id: string; n: number }>([
        { $match: { creatorUserId: { $exists: true } } },
        { $group: { _id: '$creatorUserId', n: { $sum: 1 } } },
      ])
      .toArray();
    const legacy = await this._db.lobbies
      .aggregate<{ _id: string; n: number }>([
        { $match: { creatorUserId: { $exists: false } } },
        { $group: { _id: '$creatorEmail', n: { $sum: 1 } } },
      ])
      .toArray();

    const counts = new Map(byUser.map(u => [u._id, u.n]));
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
      users.push({ email: l._id, lobbies: l.n });
    }
    return users.sort((a, b) => b.lobbies - a.lobbies);
  }

  /** The lobbies of an account (`userId`) or of an old paint login (`email`). */
  @Get('lobbies')
  public async lobbies(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Query('userId') userId?: string,
    @Query('email') email?: string
  ): Promise<LobbyPreviewResponse[]> {
    await requireAdmin(req, res);
    if (!userId && !email) {
      throw new BadRequestException('userId or email');
    }
    const filter = userId
      ? { creatorUserId: userId }
      : { creatorEmail: email, creatorUserId: { $exists: false } };
    return this._db.lobbies
      .find(filter, { projection: { _id: 0, id: 1, name: 1 } })
      .toArray() as Promise<LobbyPreviewResponse[]>;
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
