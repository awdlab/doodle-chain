import { UserInfo } from '@shared/api/models';
import {
  WsCommunicationDefinitionsClientToServer as ClientToServer,
  WsCommunicationDefinitionsServerToClient as ServerToClient,
} from '@shared/api/ws/ws-event-definitions.model';
import { Server, Socket } from 'socket.io';

import { Auth } from '../auth';
import { clients } from './state';

import type { Server as HttpServer } from 'node:http';

type Incoming<T extends ClientToServer['name']> = Extract<
  ClientToServer,
  { name: T }
>['payload'] & {
  /** The connection's id (user id when signed in), from the handshake: never what the client sent. */
  uid: string;
  /** The signed-in user (verified at the handshake), or undefined for anonymous contributors. */
  user?: UserInfo;
};

export type Outgoing<T extends ServerToClient['name']> = Extract<
  ServerToClient,
  { name: T }
>['payload'];

/** Socket.io on `http` (same origin: /socket.io). `onConnect` registers the handlers of each new connection. */
export function attachSockets(
  http: HttpServer,
  auth: Auth,
  onConnect: (socket: Socket, clientId: string) => void
) {
  const io = new Server(http, { transports: ['websocket'], serveClient: false });

  io.engine.on('connection_error', (err: { code: number; message: string; context: unknown }) => {
    console.log('WS connection error', err.code, err.message, err.context);
  });

  io.on('connection', async socket => {
    // Signed in: the user id from the session cookie. Anonymous contributors (invite links): the client's
    // random id, which is never trusted as a user (see on: only the verified userId becomes a user).
    const uid = socket.handshake.auth['uid'] as string | undefined;
    let userId: string | null;
    try {
      userId = await auth.userIdFromCookies(socket.handshake.headers.cookie);
    } catch (error) {
      console.log(error);
      emit(socket, '401', { message: 'Invalid access token (expired?)' });
      socket.disconnect();
      return;
    }

    const clientId = userId ?? uid;
    if (!clientId) {
      socket.disconnect();
      return;
    }
    socket.data = { clientId, userId };
    clients[clientId] = socket;
    onConnect(socket, clientId);
  });

  return io;
}

/** Handles a client message; the identity comes from the handshake. A failing handler is logged. */
export function on<T extends ClientToServer['name']>(
  socket: Socket,
  event: T,
  handler: (data: Incoming<T>) => Promise<void>
) {
  socket.on(event as string, (payload: object) => {
    const { clientId, userId } = socket.data as { clientId: string; userId: string | null };
    const data = {
      ...payload,
      uid: clientId,
      user: userId ? { id: userId } : undefined,
    } as Incoming<T>;
    handler(data).catch((e: unknown) => console.error(`WS ${event} failed`, e));
  });
}

/** To one client: a socket, or a client id (its newest socket). */
export function emit<T extends ServerToClient['name']>(
  to: Socket | string,
  event: T,
  payload: Outgoing<T>
) {
  (typeof to === 'string' ? clients[to] : to)?.emit(event, payload);
}

/** To everyone in `room` but the client itself. */
export function emitToRoom<T extends ServerToClient['name']>(
  clientId: string,
  room: string,
  event: T,
  payload: Outgoing<T>
) {
  clients[clientId]?.to(room).emit(event, payload);
}
