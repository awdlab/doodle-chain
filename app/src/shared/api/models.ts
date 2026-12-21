// The api's request and response bodies, shared by the server (src/server) and the app.

export interface UserInfo {
  id: string;
  /** From the account (core). Missing in local dev mode. */
  email?: string;
  /** An awdlab admin (the access token's admin claim): may open the admin area. */
  admin?: boolean;
}

export interface IncrementPixel {
  x: number;
  y: number;
}

export interface PaintLobbySettings {
  width: number;
  height: number;
  maxPixels: number;
  timeLimit: number;
}

export interface IterationModel {
  name: string;
  id: string;
  pixels: IncrementPixel[];
  confirmed: boolean;
}

export interface LobbyResponse {
  id: string;
  name: string;
  pixelIterations: IterationModel[];
  settings: PaintLobbySettings;
  isCreator: boolean;
}

export interface LobbyPreviewResponse {
  id: string;
  name: string;
}

export interface CreateLobbyRequest {
  name: string;
  ownerName: string;
  settings: PaintLobbySettings;
}

export interface AddPixelsRequest {
  lobbyId: string;
  name: string;
  email: string;
  pixels: IncrementPixel[];
  inviteCode?: string;
}

export interface EditPixelsRequest {
  lobbyId: string;
  pixels: IncrementPixel[];
  incrementId: string;
}

export interface ConfirmIncrementRequest {
  lobbyId: string;
  accept: boolean;
}

export interface NewInviteCodeRequestDto {
  lobbyId: string;
}

export interface NewInviteCodeResponseDto {
  inviteCode: string;
}

export interface ValidateInviteCodeRequestDto {
  lobbyId: string;
  inviteCode: string;
}

export interface ValidateInviteCodeResponseDto {
  isValid: boolean;
}

export interface ValidateCreatorSecretRequestDto {
  lobbyId: string;
}

export interface ValidateCreatorSecretResponseDto {
  isValid: boolean;
}

export interface LegacyLinkRequestDto {
  /** The email of the old paint login. */
  email: string;
}

export interface LegacyLinkRequestResponseDto {
  /** False when the address owns no projects of the old login, so no mail went out. */
  sent: boolean;
}

export interface LegacyLinkConfirmRequestDto {
  token: string;
}

export interface LegacyLinkConfirmResponseDto {
  /** How many lobbies moved to the signed-in account. */
  claimed: number;
}

export interface AdminUserDto {
  /** The account user id. Missing for an old paint login, which is known only by its email. */
  userId?: string;
  email?: string;
  /** Lobbies this user created. */
  lobbies: number;
}

export interface AdminLinkRequestDto {
  /** The email of the old paint login. */
  email: string;
  /** The account user id that gets the old login's lobbies. */
  userId: string;
}
