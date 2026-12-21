import { PaintLobbySettings } from '@shared/api/models';

/** How a lobby is stored (the `data` column, see db.ts). */
export interface PaintLobby {
  name: string;
  id: string;
  settings: PaintLobbySettings;
  increments: PaintIncrement[];
  /** The account user id. Missing on lobbies from the old paint login until claimed (Lobbies.claimByEmail). */
  creatorUserId?: string;
  /** Where lobby mails go; on unclaimed lobbies also the old login's email. */
  creatorEmail: string;
  inviteCodes: string[];
}

export interface PaintIncrement {
  name: string;
  id: string;
  email: string;
  pixels: [number, number][];
  confirmed: boolean;
  confirmCode: string | null;
}
