import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { isBrowser } from '@shared/utils';

import { AuthService } from './auth.service';

/** After isLoggedInGuard: only the account app's admins (the token's admin claim); others go home. */
export const isAdminGuard: CanActivateFn = async () => {
  const home = inject(Router).createUrlTree(['/']);
  return (await inject(AuthService).isAdmin()) || home;
};

export const isLoggedInGuard: CanActivateFn = async (_next, state) => {
  if (!isBrowser()) {
    return false;
  }
  const authService = inject(AuthService);
  if (await authService.hasSession()) {
    return true;
  }
  // Back to the full target URL (incl. params like the legacy-link token) after signing in.
  authService.navigateToLogin(state.url);
  return false;
};
