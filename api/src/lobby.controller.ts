import { Body, Controller, Get, Param, Patch, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';

import { requireUser, userOf } from './auth/auth.js';
import { AddPixelsRequest } from './models/dtos/add-pixels-request.dto.js';
import { ConfirmIncrementRequest } from './models/dtos/confirm-increment-request.dto.js';
import { CreateLobbyRequest } from './models/dtos/create-lobby-request.dto.js';
import { EditPixelsRequest } from './models/dtos/edit-pixels-request.dto.js';
import { LobbyPreviewResponse } from './models/dtos/lobby-preview-response.dto.js';
import { LobbyResponse } from './models/dtos/lobby-response.dto.js';
import { NewInviteCodeRequestDto } from './models/dtos/new-invite-code-request.dto.js';
import { NewInviteCodeResponseDto } from './models/dtos/new-invite-code-response.dto.js';
import { ValidateCreatorSecretRequestDto } from './models/dtos/validate-creator-secret-request.dto.js';
import { ValidateCreatorSecretResponseDto } from './models/dtos/validate-creator-secret-response.dto.js';
import { ValidateInviteCodeRequestDto } from './models/dtos/validate-invite-code-request.dto.js';
import { ValidateInviteCodeResponseDto } from './models/dtos/validate-invite-code-response.dto.js';
import { ConfigService } from './services/config.service.js';
import { LobbyService } from './services/lobby.service.js';
import { safeLobbyName } from './util/safe-lobby-name.js';

@Controller('lobby')
export class LobbyController {
  private readonly _lobbyService: LobbyService;
  private readonly _configService: ConfigService;

  constructor(lobbyService: LobbyService, configService: ConfigService) {
    this._lobbyService = lobbyService;
    this._configService = configService;
  }

  @Get('test')
  public async test() {
    return 'test';
  }

  @Get('my-lobbies')
  public async myLobbies(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response
  ): Promise<LobbyPreviewResponse[]> {
    const userInfo = await requireUser(req, res);
    await this._lobbyService.claimByEmail(userInfo);
    return this._lobbyService.getLobbiesOfUser(userInfo);
  }

  @Get(':lobbyId')
  public async getLobby(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Param('lobbyId') lobbyId: string,
    @Query('isBrowser') isBrowser: boolean
  ): Promise<LobbyResponse> {
    // Server-side renders come without the user's cookies.
    const userInfo = isBrowser ? ((await userOf(req, res)) ?? undefined) : undefined;

    return this._lobbyService.getLobby(lobbyId, userInfo);
  }

  @Post('invite')
  public async generateInvite(
    @Body() request: NewInviteCodeRequestDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response
  ): Promise<NewInviteCodeResponseDto> {
    const userInfo = await requireUser(req, res);
    return this._lobbyService.generateInvite(request, userInfo);
  }

  @Post('invite/validate')
  public async validateInvite(
    @Body() request: ValidateInviteCodeRequestDto
  ): Promise<ValidateInviteCodeResponseDto> {
    return this._lobbyService.inviteValid(request);
  }

  @Post('validateCreator')
  public async validateCreator(
    @Body() request: ValidateCreatorSecretRequestDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response
  ): Promise<ValidateCreatorSecretResponseDto> {
    const userInfo = await requireUser(req, res);
    return this._lobbyService.validateCreator(request, userInfo);
  }

  @Post()
  public async postLobby(
    @Body() request: CreateLobbyRequest,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response
  ): Promise<LobbyResponse> {
    const userInfo = await requireUser(req, res);
    return this._lobbyService.createLobby(request, userInfo);
  }

  @Post('increment')
  public async addPointsToLobby(
    @Body() request: AddPixelsRequest,

    @Req() req: Request,
    @Res({ passthrough: true }) res: Response
  ): Promise<void> {
    const userInfo = (await userOf(req, res)) ?? undefined;
    return this._lobbyService.addIncrement(request, userInfo);
  }

  @Patch('increment')
  public async editLobbyPoints(
    @Body() request: EditPixelsRequest,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response
  ): Promise<void> {
    const userInfo = await requireUser(req, res);
    return this._lobbyService.editIncrement(request, userInfo);
  }

  @Patch('increment/confirm')
  public async confirmIncrement(
    @Body() request: ConfirmIncrementRequest,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response
  ): Promise<void> {
    const userInfo = await requireUser(req, res);
    return this._lobbyService.confirmIncrement(request, userInfo);
  }

  @Get('accept/:lobbyId/:code')
  public async acceptInvite(@Param('lobbyId') lobbyId: string, @Param('code') code: string) {
    const lobby = await this._lobbyService.acceptInvite(lobbyId, code);
    const url = `${this._configService.appUrl}/lobby/${safeLobbyName(lobby.name)}/${
      lobby.id
    }?confirmed=true`;
    return `<script>window.location.href = "${url}";</script>`;
  }

  @Get('reject/:lobbyId/:code')
  public async rejectInvite(@Param('lobbyId') lobbyId: string, @Param('code') code: string) {
    const lobby = await this._lobbyService.rejectInvite(lobbyId, code);
    const url = `${this._configService.appUrl}/lobby/${safeLobbyName(lobby.name)}/${
      lobby.id
    }?rejected=true`;
    return `<script>window.location.href = "${url}";</script>`;
  }
}
