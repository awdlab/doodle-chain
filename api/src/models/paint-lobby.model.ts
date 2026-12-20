import { PaintIncrement } from './paint-increment.model.js';
import { PaintLobbySettings } from './paint-lobby-settings.model.js';

export interface PaintLobby {
  name: string;
  id: string;
  settings: PaintLobbySettings;
  increments: PaintIncrement[];
  /** The account user id. Missing on lobbies from the old paint login until claimed (LobbyService.claimByEmail). */
  creatorUserId?: string;
  /** Where lobby mails go; on unclaimed lobbies also the old login's email. */
  creatorEmail: string;
  inviteCodes: string[];
}
