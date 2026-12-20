import { inject, Service } from '@angular/core';
import { AuthService } from '@shared/auth';
import { StorageService } from '@shared/shared/storage';
import { throwExp } from '@shared/utils';
import { v4 as uuid } from 'uuid';

@Service()
export class IdService {
  private readonly _storage = inject(StorageService).init<string>('uid', uuid());
  private readonly _authService = inject(AuthService);
  /** The account user id when signed in, otherwise a random id kept in storage (anonymous contributors). */
  public async id(): Promise<string> {
    return (await this._authService.userId()) ?? this._storage.value ?? throwExp('User id not found');
  }
}
