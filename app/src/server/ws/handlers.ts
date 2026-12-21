import { Lobbies } from '../lobbies';
import { emit, emitToRoom, on } from './sockets';
import { lockOf, stopTimer } from './state';

import type { Socket } from 'socket.io';

/** UI shows 30 s less than the lock lasts: a grace period for the grace period. */
const GRACE_SECONDS = 32;

/** The socket handlers of one connection: the lobby's drawing lock, and the creator's edits of iterations. */
export function socketHandlers(lobbies: Lobbies) {
  return (socket: Socket, clientId: string) => {
    on(socket, 'lookAtLobby', async ({ lobbyId, uid, user }) => {
      await socket.join(lobbyId);
      const lock = lockOf(lobbyId);
      const lobby = await lobbies.getLobby(lobbyId, user);
      if (lobby.pixelIterations.length === 0) {
        if (lobby.isCreator) {
          lock.lockedBy = uid;
          emit(clientId, 'lobbyReserved', { isReserved: true });
        } else {
          emit(clientId, 'lobbyLocked', { isLocked: true });
        }
        return;
      }

      if (lock.lockedBy === uid) {
        emit(clientId, 'lobbyReserved', { isReserved: true });
      } else {
        emit(clientId, 'lobbyLocked', {
          isLocked: !!lock.lockedBy,
          lockedBy: lock.lockedByName ?? undefined,
        });
      }
    });

    on(socket, 'discardDrawing', async ({ lobbyId, uid }) => {
      const lock = lockOf(lobbyId);
      if (lock.lockedBy === uid) {
        lock.timeoutTime = 0;
      }
    });

    on(socket, 'lockLobby', async ({ lobbyId, name, inviteCode, uid, user }) => {
      const lock = lockOf(lobbyId);
      if (lock.lockedBy) {
        emit(clientId, 'lobbyReserved', { isReserved: false });
        return;
      }
      const lobby = await lobbies.validateAccess(lobbyId, user, inviteCode);
      lock.lockedBy = uid;
      lock.lockedByName = name;
      lock.timeoutTime = lobby.settings.timeLimit * 60 + GRACE_SECONDS; // configured time plus grace period
      lock.interval = setInterval(async () => {
        if (lock.timeoutTime === undefined) {
          stopTimer(lock);
          return;
        }
        lock.timeoutTime--;
        if (lock.timeoutTime > 0) {
          emit(clientId, 'reservationTime', { timeLeft: lock.timeoutTime - GRACE_SECONDS });
          return;
        }
        stopTimer(lock);
        if (inviteCode) {
          await lobbies
            .invalidateInvite(lobbyId, inviteCode)
            .catch((e: unknown) => console.error(e));
        }
        emitToRoom(clientId, lobbyId, 'lobbyLocked', { isLocked: false });
        emit(clientId, 'lobbyReserved', { isReserved: false });
        lock.lockedBy = null;
      }, 1000);
      emit(clientId, 'lobbyReserved', { isReserved: true });
      emitToRoom(clientId, lobbyId, 'lobbyLocked', { isLocked: true, lockedBy: name });
    });

    on(socket, 'unlockLobby', async ({ lobbyId, uid, user }) => {
      const lock = lockOf(lobbyId);
      if (lock.lockedBy === uid || (await lobbies.getLobby(lobbyId, user)).isCreator) {
        stopTimer(lock);
        lock.lockedBy = null;
        emitToRoom(clientId, lobbyId, 'reloadLobby', { lobbyId });
        emitToRoom(clientId, lobbyId, 'lobbyLocked', { isLocked: false });
        emit(clientId, 'lobbyLocked', { isLocked: false });
        emit(clientId, 'lobbyReserved', { isReserved: false });
      }
    });

    on(socket, 'reloadLobby', async ({ lobbyId }) => {
      emitToRoom(clientId, lobbyId, 'reloadLobby', { lobbyId });
    });

    /** The creator's edits of an iteration (history page). */
    const creatorsIteration = async (
      lobbyId: string,
      iterationId: string,
      user: { id: string } | undefined
    ) => {
      const lobby = await lobbies.getLobby(lobbyId, user);
      if (!lobby.isCreator) {
        throw new Error('You are not the creator of this lobby');
      }
      if (!lobby.pixelIterations.some(i => i.id === iterationId)) {
        throw new Error('Iteration not found');
      }
    };

    on(socket, 'deleteIteration', async ({ lobbyId, iterationId, user }) => {
      await creatorsIteration(lobbyId, iterationId, user);
      await lobbies.deleteIteration(lobbyId, iterationId);
    });

    on(socket, 'changeIterationName', async ({ lobbyId, iterationId, newName, user }) => {
      await creatorsIteration(lobbyId, iterationId, user);
      await lobbies.changeIterationName(lobbyId, iterationId, newName);
    });

    on(socket, 'changeIterationIndex', async ({ lobbyId, iterationId, newIndex, user }) => {
      await creatorsIteration(lobbyId, iterationId, user);
      await lobbies.changeIterationIndex(lobbyId, iterationId, newIndex);
    });
  };
}
