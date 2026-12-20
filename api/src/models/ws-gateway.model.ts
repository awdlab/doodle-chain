import { Socket } from 'socket.io';

import { emailOf } from '../auth/auth.js';
import { UserInfo } from '../auth/user-info.dto.js';
import { WsService } from '../services/ws.service.js';

export abstract class WsGateway {
  protected readonly _wsService: WsService;

  protected constructor(wsService: WsService) {
    this._wsService = wsService;
  }

  public abstract addSocket(socket: Socket, clientId: string): void;

  /** The connection's id (user id when signed in), set by WsService.listen from the handshake. */
  protected async getUid<T extends object>(data: T): Promise<string> {
    const uid = (data as { uid?: string }).uid;
    if (!uid) {
      throw new Error('No uid found');
    }
    return uid;
  }

  /** The signed-in user of the connection (verified at the handshake), or undefined for anonymous ones. */
  protected async tryGetUserInfo<T extends object>(
    data: T,
    _resolvedUid?: string
  ): Promise<UserInfo | undefined> {
    const userId = (data as { userId?: string }).userId;
    return userId ? { id: userId, email: await emailOf(userId).catch(() => undefined) } : undefined;
  }

  protected async getUserInfo<T extends object>(data: T): Promise<UserInfo> {
    const res = await this.tryGetUserInfo(data);
    if (!res) {
      throw new Error('No user info found');
    }
    return res;
  }
}
