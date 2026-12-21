import { HttpClient, HttpErrorResponse, HttpResponse } from '@angular/common/http';
import { DOCUMENT, inject, Service } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import {
  AddPixelsRequest,
  AdminLinkRequestDto,
  AdminUserDto,
  ConfirmIncrementRequest,
  CreateLobbyRequest,
  EditPixelsRequest,
  LegacyLinkConfirmRequestDto,
  LegacyLinkConfirmResponseDto,
  LegacyLinkRequestDto,
  LegacyLinkRequestResponseDto,
  LobbyPreviewResponse,
  LobbyResponse,
  NewInviteCodeRequestDto,
  NewInviteCodeResponseDto,
  UserInfo,
  ValidateCreatorSecretRequestDto,
  ValidateCreatorSecretResponseDto,
  ValidateInviteCodeRequestDto,
  ValidateInviteCodeResponseDto,
} from '../models';

/** An api answer: never throws for an http error status, check `ok`. */
export type ApiResponse<T> = (HttpResponse<T> & { ok: true }) | HttpErrorResponse;

/** Calls the api under /api on the app's own origin (shared awdlab session cookie). */
@Service()
export class ApiService {
  private readonly _http = inject(HttpClient);
  // Absolute, so server-side renders reach it too.
  private readonly _root = `${inject(DOCUMENT).location.origin}/api`;

  public request<T>(
    method: 'GET' | 'POST' | 'PATCH',
    path: string,
    body?: unknown,
    params?: Record<string, string | boolean | undefined>
  ): Promise<ApiResponse<T>> {
    const defined =
      params && Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined));
    return firstValueFrom(
      this._http.request<T>(method, `${this._root}/${path}`, {
        body,
        params: defined as Record<string, string | boolean> | undefined,
        observe: 'response',
      })
    ).then(
      r => r as ApiResponse<T>,
      (e: unknown) => {
        if (e instanceof HttpErrorResponse) {
          return e;
        }
        throw e;
      }
    );
  }
}

@Service()
export class LobbyService {
  private readonly _api = inject(ApiService);

  public myLobbies() {
    return this._api.request<LobbyPreviewResponse[]>('GET', 'lobby/my-lobbies');
  }

  /** Server-side renders come without the user's cookies: `isBrowser` false skips the session lookup. */
  public getLobby({ lobbyId, isBrowser }: { lobbyId: string; isBrowser: boolean }) {
    return this._api.request<LobbyResponse>(
      'GET',
      `lobby/${encodeURIComponent(lobbyId)}`,
      undefined,
      {
        isBrowser,
      }
    );
  }

  public create(body: CreateLobbyRequest) {
    return this._api.request<LobbyResponse>('POST', 'lobby', body);
  }

  public generateInvite(body: NewInviteCodeRequestDto) {
    return this._api.request<NewInviteCodeResponseDto>('POST', 'lobby/invite', body);
  }

  public validateInvite(body: ValidateInviteCodeRequestDto) {
    return this._api.request<ValidateInviteCodeResponseDto>('POST', 'lobby/invite/validate', body);
  }

  public validateCreator(body: ValidateCreatorSecretRequestDto) {
    return this._api.request<ValidateCreatorSecretResponseDto>(
      'POST',
      'lobby/validateCreator',
      body
    );
  }

  public addIncrement(body: AddPixelsRequest) {
    return this._api.request<null>('POST', 'lobby/increment', body);
  }

  public editIncrement(body: EditPixelsRequest) {
    return this._api.request<null>('PATCH', 'lobby/increment', body);
  }

  public confirmIncrement(body: ConfirmIncrementRequest) {
    return this._api.request<null>('PATCH', 'lobby/increment/confirm', body);
  }
}

@Service()
export class MeService {
  private readonly _api = inject(ApiService);

  public getMe() {
    return this._api.request<UserInfo>('GET', 'me');
  }

  public requestLegacyLink(body: LegacyLinkRequestDto) {
    return this._api.request<LegacyLinkRequestResponseDto>('POST', 'me/legacy-link', body);
  }

  public confirmLegacyLink(body: LegacyLinkConfirmRequestDto) {
    return this._api.request<LegacyLinkConfirmResponseDto>('POST', 'me/legacy-link/confirm', body);
  }
}

@Service()
export class AdminService {
  private readonly _api = inject(ApiService);

  public users() {
    return this._api.request<AdminUserDto[]>('GET', 'admin/users');
  }

  /** The lobbies of an account (`userId`) or of an old paint login (`email`). */
  public lobbies(query: { userId: string } | { email?: string }) {
    return this._api.request<LobbyPreviewResponse[]>('GET', 'admin/lobbies', undefined, query);
  }

  public link(body: AdminLinkRequestDto) {
    return this._api.request<LegacyLinkConfirmResponseDto>('POST', 'admin/link', body);
  }
}
