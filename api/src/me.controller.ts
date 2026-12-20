import { Body, Controller, Get, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';

import { isAdmin, requireUser } from './auth/auth.js';
import { UserInfo } from './auth/user-info.dto.js';
import { LegacyLinkConfirmRequestDto } from './models/dtos/legacy-link-confirm-request.dto.js';
import { LegacyLinkConfirmResponseDto } from './models/dtos/legacy-link-confirm-response.dto.js';
import { LegacyLinkRequestResponseDto } from './models/dtos/legacy-link-request-response.dto.js';
import { LegacyLinkRequestDto } from './models/dtos/legacy-link-request.dto.js';
import { LegacyLinkService } from './services/legacy-link.service.js';
import { LobbyService } from './services/lobby.service.js';

@Controller('me')
export class MeController {
  private readonly _lobbyService: LobbyService;
  private readonly _legacyLinkService: LegacyLinkService;

  constructor(lobbyService: LobbyService, legacyLinkService: LegacyLinkService) {
    this._lobbyService = lobbyService;
    this._legacyLinkService = legacyLinkService;
  }

  /** The signed-in user. Also claims old-login lobbies with the same email (the common case after the switch). */
  @Get()
  public async getMe(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response
  ): Promise<UserInfo> {
    const user = await requireUser(req, res);
    await this._lobbyService.claimByEmail(user);
    return { id: user.id, email: user.email, admin: isAdmin(user.id) };
  }

  @Post('legacy-link')
  public async requestLegacyLink(
    @Body() request: LegacyLinkRequestDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response
  ): Promise<LegacyLinkRequestResponseDto> {
    const sent = await this._legacyLinkService.request(await requireUser(req, res), request.email);
    return { sent };
  }

  @Post('legacy-link/confirm')
  public async confirmLegacyLink(
    @Body() request: LegacyLinkConfirmRequestDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response
  ): Promise<LegacyLinkConfirmResponseDto> {
    const claimed = await this._legacyLinkService.confirm(
      await requireUser(req, res),
      request.token
    );
    return { claimed };
  }
}
