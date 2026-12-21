import type { Socket } from 'socket.io';

/** Who is drawing in a lobby right now (one at a time), and their countdown. In memory: one server instance. */
export interface LobbyLock {
  lockedBy: string | null;
  lockedByName: string | null;
  interval?: ReturnType<typeof setInterval>;
  timeoutTime?: number;
}

export const lockState: Record<string, LobbyLock> = {};

/** The newest socket of each client (user id, or the random id of an anonymous contributor). */
export const clients: Record<string, Socket> = {};

export const lockOf = (lobbyId: string) =>
  (lockState[lobbyId] ??= { lockedBy: null, lockedByName: null });

export function stopTimer(lock: LobbyLock | undefined) {
  if (lock?.interval) {
    clearInterval(lock.interval);
  }
  if (lock) {
    lock.interval = undefined;
  }
}
