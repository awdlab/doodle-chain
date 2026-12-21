import {
  AddPixelsRequest,
  ConfirmIncrementRequest,
  CreateLobbyRequest,
  EditPixelsRequest,
  LobbyPreviewResponse,
  LobbyResponse,
  NewInviteCodeRequestDto,
  NewInviteCodeResponseDto,
  PaintLobbySettings,
  UserInfo,
  ValidateCreatorSecretRequestDto,
  ValidateCreatorSecretResponseDto,
  ValidateInviteCodeRequestDto,
  ValidateInviteCodeResponseDto,
} from '@shared/api/models';
import { safeLobbyName } from '@shared/utils/safe-lobby-name';
import { createCanvas } from 'canvas';
import { nanoid } from 'nanoid';

import { Db } from './db';
import { esc, Mail } from './mail';
import { PaintIncrement, PaintLobby } from './models';
import { lockState, stopTimer } from './ws/state';

export const id = () => nanoid(12).replace(/_/g, '-');

/** Marks the lobby's pending increment as accepted. */
const acceptUnconfirmed = (lobby: PaintLobby) => {
  const i = lobby.increments.find(x => !x.confirmed);
  if (i) {
    i.confirmed = true;
    i.confirmCode = null;
  }
};

/** Drops the lobby's pending increments. */
const rejectUnconfirmed = (lobby: PaintLobby) => {
  lobby.increments = lobby.increments.filter(x => x.confirmed);
};

/** Lobbies are owned by the account user id; a lobby without one is from the old paint login (see claimByEmail). */
const isOwner = (lobby: PaintLobby, user?: UserInfo) => !!user && lobby.creatorUserId === user.id;

export class Lobbies {
  constructor(
    private readonly _db: Db,
    private readonly _mail: Pick<Mail, 'send'>,
    /** The app's public origin (the api is served under /api on it). */
    private readonly _appUrl: string
  ) {}

  public async createLobby(request: CreateLobbyRequest, user: UserInfo): Promise<LobbyResponse> {
    const settings: PaintLobbySettings = {
      height: request.settings.height ?? 128,
      width: request.settings.height ?? 128,
      maxPixels: request.settings.maxPixels,
      timeLimit: request.settings.timeLimit ?? 15,
    };

    if (!settings.maxPixels || settings.maxPixels < 1) {
      throw new Error('Max pixels must be greater than 0');
    }

    const lobby: PaintLobby = {
      id: id(),
      name: request.name,
      increments: [],
      settings,
      creatorUserId: user.id,
      creatorEmail: user.email ?? '',
      inviteCodes: [],
    };

    await this._db.insertLobby(lobby);

    const lobbyUrl = `${this._appUrl}/lobby/${safeLobbyName(lobby.name)}/${lobby.id}`;

    const html = `
    <h1>Doodle chain <small>by awdlab</small></h1>
    <h2>Hi, ${esc(request.ownerName)}. You started the project '${esc(lobby.name)}'.</h2>

    <p>
      Open it any time with this link:
      <a href="${esc(lobbyUrl)}">${esc(lobby.name)}</a>
    </p>

    `;

    this._mail.send(lobby.creatorEmail, `Project started: ${lobby.name} - Doodle chain`, html);

    return {
      id: lobby.id,
      name: lobby.name,
      pixelIterations: [],
      settings: lobby.settings,
      isCreator: true,
    };
  }

  public async generateInvite(
    request: NewInviteCodeRequestDto,
    user?: UserInfo
  ): Promise<NewInviteCodeResponseDto> {
    if (!user) {
      throw new Error('Cannot create invite if not logged in');
    }
    const lobby = await this._db.lobby(request.lobbyId);
    if (!lobby) {
      throw new Error(`Cannot find lobby with id ${request.lobbyId}`);
    }
    if (!isOwner(lobby, user)) {
      throw new Error('Cannot edit lobby if not creator');
    }
    const newCode = id();

    await this._db.updateLobby(request.lobbyId, l => {
      l.inviteCodes.push(newCode);
    });

    return { inviteCode: newCode };
  }

  public async inviteValid(
    request: ValidateInviteCodeRequestDto
  ): Promise<ValidateInviteCodeResponseDto> {
    const lobby = await this._db.lobby(request.lobbyId);
    if (!lobby) {
      throw new Error(`Cannot find lobby with id${request.lobbyId}`);
    }

    return { isValid: lobby.inviteCodes.some(x => x === request.inviteCode) };
  }

  public async validateCreator(
    request: ValidateCreatorSecretRequestDto,
    user?: UserInfo
  ): Promise<ValidateCreatorSecretResponseDto> {
    if (!user) {
      return { isValid: false };
    }
    const lobby = await this._db.lobby(request.lobbyId);
    if (!lobby) {
      throw new Error(`Cannot find lobby with id ${request.lobbyId}`);
    }
    return { isValid: isOwner(lobby, user) };
  }

  public async getLobby(lobbyId: string, user?: UserInfo): Promise<LobbyResponse> {
    const lobby = await this._db.lobby(lobbyId);
    if (!lobby) {
      throw new Error(`Cannot find lobby with id ${lobbyId}`);
    }
    return {
      id: lobby.id,
      name: lobby.name,
      pixelIterations: lobby.increments.map(i => ({
        confirmed: i.confirmed,
        name: i.name,
        id: i.id,
        pixels: i.pixels.map(ip => ({ x: ip[0], y: ip[1] })),
      })),
      settings: lobby.settings,
      isCreator: isOwner(lobby, user),
    };
  }

  public async invalidateInvite(lobbyId: string, code: string) {
    await this._db.updateLobby(lobbyId, l => {
      l.inviteCodes = l.inviteCodes.filter(c => c !== code);
    });
  }

  public async addIncrement(request: AddPixelsRequest, user?: UserInfo) {
    const newIncrement: PaintIncrement = {
      name: request.name,
      id: id(),
      email: request.email,
      pixels: request.pixels.map(p => [p.x, p.y]),
      confirmed: false,
      confirmCode: id(),
    };

    const lobby = await this.validateNewIncrement(request, newIncrement, user);

    if (request.inviteCode) {
      await this.invalidateInvite(lobby.id, request.inviteCode);
    }

    await this._db.updateLobby(request.lobbyId, l => {
      l.increments.push(newIncrement);
    });

    stopTimer(lockState[request.lobbyId]);

    const imgData = this.getImageDataForNewIncrement(lobby, newIncrement);
    const url = `${this._appUrl}/api`;
    const acceptUrl = `${url}/lobby/accept/${lobby.id}/${newIncrement.confirmCode}`;
    const rejectUrl = `${url}/lobby/reject/${lobby.id}/${newIncrement.confirmCode}`;

    const html = `
    <h1>Doodle chain <small>by awdlab</small></h1>
    <h2>${esc(request.name)} added their part to ${esc(lobby.name)}</h2>
    <img src="cid:1">
    <a href="${acceptUrl}">Accept</a>
    <a href="${rejectUrl}">Reject</a>
    `;

    this._mail.send(
      lobby.creatorEmail,
      `New contribution to ${lobby.name} - Doodle chain`,
      html,
      imgData
    );
  }

  public async editIncrement(request: EditPixelsRequest, user: UserInfo) {
    const lobby = await this._db.lobby(request.lobbyId);
    if (!lobby) {
      throw new Error(`Cannot find lobby with id ${request.lobbyId}`);
    }
    if (!isOwner(lobby, user)) {
      throw new Error('Cannot edit increment if not lobby owner');
    }

    const increment = lobby.increments.find(x => x.id === request.incrementId);
    if (!increment) {
      throw new Error(`Cannot find increment with id ${request.incrementId}`);
    }

    await this._db.updateLobby(request.lobbyId, l => {
      const i = l.increments.find(x => x.id === request.incrementId);
      if (i) {
        i.pixels = request.pixels.map(p => [p.x, p.y]);
      }
    });
  }

  private getImageDataForNewIncrement(lobby: PaintLobby, newIncrement: PaintIncrement) {
    const canvasSize = 2048;
    const pixelSize = canvasSize / lobby.settings.width;
    const canvas = createCanvas(canvasSize, canvasSize);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, canvasSize, canvasSize);
    ctx.fillStyle = 'black';

    lobby.increments.forEach(x => {
      x.pixels.forEach(p => {
        ctx.fillRect(p[0] * pixelSize, p[1] * pixelSize, pixelSize, pixelSize);
      });
    });

    ctx.fillStyle = 'green';
    newIncrement.pixels.forEach(p => {
      ctx.fillRect(p[0] * pixelSize, p[1] * pixelSize, pixelSize, pixelSize);
    });

    return canvas.toDataURL();
  }

  public async validateAccess(
    lobbyId: string,
    user?: UserInfo,
    inviteCode?: string
  ): Promise<PaintLobby> {
    const lobby = await this._db.lobby(lobbyId);
    if (!lobby) {
      throw new Error(`Cannot find lobby with id${lobbyId}`);
    }

    if (!inviteCode) {
      if (!isOwner(lobby, user)) {
        throw new Error('create increment without invite code or being creator');
      }
      if (lobby.increments.length > 0) {
        throw new Error('Creator token can only be used when no iterations have been added');
      }
      return lobby;
    }

    if (!lobby.inviteCodes.some(x => x === inviteCode)) {
      throw new Error('Invalid or used invite code');
    }
    return lobby;
  }

  private async validateNewIncrement(
    request: AddPixelsRequest,
    newIncrement: PaintIncrement,
    user?: UserInfo
  ) {
    const lobby = await this.validateAccess(request.lobbyId, user, request.inviteCode);

    if (!request.inviteCode) {
      newIncrement.confirmed = true;
    }

    if (lobby.increments.some(x => !x.confirmed)) {
      throw new Error('Cannot add new increment if unaccepted increment exists');
    }

    const pixelConflict = request.pixels.some(newPixel =>
      lobby.increments.some(existing =>
        existing.pixels.some(p => p[0] === newPixel.x && p[1] === newPixel.y)
      )
    );
    if (pixelConflict) {
      throw new Error('Cannot add increment because some pixels are already occupied.');
    }

    if (!isOwner(lobby, user) && request.pixels.length > lobby.settings.maxPixels) {
      throw new Error(
        'Cannot add increment because it contains too many pixels and the iteration was not made by the creator'
      );
    }

    if (
      request.pixels.some(
        p => p.x < 0 || p.x >= lobby.settings.width || p.y < 0 || p.y >= lobby.settings.height
      )
    ) {
      throw new Error(
        'Cannot add increment because it contains pixels outside of the bounds of the lobby'
      );
    }
    return lobby;
  }

  public async confirmIncrement(request: ConfirmIncrementRequest, user?: UserInfo): Promise<void> {
    if (!user) {
      throw new Error('Cannot create invite if not logged in');
    }

    const lobby = await this._db.lobby(request.lobbyId);
    if (!lobby) {
      throw new Error(`Cannot find lobby with id ${request.lobbyId}`);
    }

    if (!isOwner(lobby, user)) {
      throw new Error('Invalid creator token');
    }

    await this._db.updateLobby(
      request.lobbyId,
      request.accept ? acceptUnconfirmed : rejectUnconfirmed
    );
  }

  /** The creator's answer from the mailed accept/reject link; returns the lobby. */
  public async acceptOrReject(lobbyId: string, code: string, accept: boolean) {
    const lobby = await this._db.lobby(lobbyId);
    if (!lobby) {
      throw new Error(`Cannot find lobby with id ${lobbyId}`);
    }
    const unconfirmedIncrement = lobby.increments.find(x => !x.confirmed);
    if (!unconfirmedIncrement) {
      throw new Error(`No unconfirmed increment in lobby ${lobbyId}`);
    }
    if (unconfirmedIncrement.confirmCode !== code) {
      throw new Error('Invalid confirm code');
    }
    await this._db.updateLobby(lobbyId, accept ? acceptUnconfirmed : rejectUnconfirmed);
    return lobby;
  }

  public async deleteIteration(lobbyId: string, incrementId: string) {
    await this._db.updateLobby(lobbyId, l => {
      l.increments = l.increments.filter(x => x.id !== incrementId);
    });
  }

  public async changeIterationName(lobbyId: string, incrementId: string, name: string) {
    await this._db.updateLobby(lobbyId, l => {
      const i = l.increments.find(x => x.id === incrementId);
      if (i) {
        i.name = name;
      }
    });
  }

  public async changeIterationIndex(lobbyId: string, incrementId: string, index: number) {
    const lobby = await this._db.updateLobby(lobbyId, l => {
      const from = l.increments.findIndex(x => x.id === incrementId);
      if (from === -1) {
        throw new Error(`Cannot find increment with id ${incrementId}`);
      }
      l.increments.splice(index, 0, ...l.increments.splice(from, 1));
    });
    if (!lobby) {
      throw new Error(`Cannot find lobby with id ${lobbyId}`);
    }
  }

  public async getLobbiesOfUser(user: UserInfo): Promise<LobbyPreviewResponse[]> {
    const lobbies = await this._db.lobbies('creatorUserId = ?', user.id);
    return lobbies.map(l => ({ id: l.id, name: l.name }));
  }

  /**
   * Hands lobbies from the old paint login (owned by email only) to the account with that email. Old users on the
   * shared core sign in with the same email, so most lobbies move over on their own; the rest go through the
   * emailed confirm link (LegacyLinks). Returns how many lobbies were claimed.
   * Also brings the user's own lobbies to their current email, so mails follow when they change it.
   */
  public async claimByEmail(user: UserInfo, email = user.email): Promise<number> {
    if (!email) {
      return 0;
    }
    const current = user.email;
    if (current) {
      await this._db.updateLobbies(
        'creatorUserId = ? AND creatorEmail <> ?',
        [user.id, current],
        l => {
          l.creatorEmail = current;
        }
      );
    }
    return this._db.updateLobbies('creatorEmail = ? AND creatorUserId IS NULL', [email], l => {
      l.creatorUserId = user.id;
      l.creatorEmail = user.email ?? email;
    });
  }

  public async countUnclaimed(email: string) {
    const row = await this._db.get<{ n: number }>(
      'SELECT COUNT(*) AS n FROM lobbies WHERE creatorEmail = ? AND creatorUserId IS NULL',
      email
    );
    return Number(row?.n ?? 0);
  }

  /** Account hook: the user was deleted at the account app. */
  public async deleteLobbiesOfUser(userId: string) {
    await this._db.run('DELETE FROM lobbies WHERE creatorUserId = ?', userId);
  }

  /** Account hook: the user's data download. Without the contributors' emails: those are other people's data. */
  public async exportLobbiesOfUser(userId: string) {
    const lobbies = await this._db.lobbies('creatorUserId = ?', userId);
    return {
      lobbies: lobbies.map(({ inviteCodes: _, ...l }) => ({
        ...l,
        increments: l.increments.map(({ email: _email, confirmCode: _code, ...i }) => i),
      })),
    };
  }
}
