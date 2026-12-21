import { inject, Service } from '@angular/core';
import { Router } from '@angular/router';
import { account } from '@awdlab/account';
import { isBrowser } from '@shared/utils';

import { MeService } from '../api';

/**
 * The shared awdlab session: sign-in happens at account.<domain> (account.awdlab.dev), which sends the user back
 * to the page they came from. Browser only; on the server every call answers "signed out".
 */
@Service()
export class AuthService {
  private readonly _router = inject(Router);
  private readonly _meService = inject(MeService);
  private readonly _acc = isBrowser() ? account({ product: 'doodle' }) : null;

  /** Call once at app start, before the first API call. True when the page is leaving for the terms page. */
  public async init(): Promise<boolean> {
    if (!this._acc) {
      return false;
    }
    await this._acc.ready();
    return this._acc.checkTermsOnStart();
  }

  /** Sends the user to the account app's sign-in; they come back to `url` (an app path) or the current page. */
  public navigateToLogin(url?: string) {
    if (!this._acc) {
      return;
    }
    const page =
      url !== undefined ? new URL(`/${url.replace(/^\//, '')}`, location.origin) : undefined;
    if (this._acc.signIn(page) === 'failed') {
      // The account app sent the user straight back without a session here (e.g. blocked cookies).
      console.error('Sign-in failed');
      this._router.navigate(['/']);
    }
  }

  public async hasSession(): Promise<boolean> {
    if (!this._acc) {
      return false;
    }
    const { Session } = await this._acc.ready();
    return Session.doesSessionExist();
  }

  public async userId(): Promise<string | undefined> {
    if (!(await this.hasSession())) {
      return undefined;
    }
    const { Session } = await this._acc!.ready();
    return Session.getUserId();
  }

  /** The access token's admin claim (the account app's admins). For the UI; the API checks it again. */
  public async isAdmin(): Promise<boolean> {
    return (await this._acc?.admin()) ?? false;
  }

  /** Refreshes the access token (e.g. before reconnecting the websocket). False when the session is gone. */
  public async refresh(): Promise<boolean> {
    if (!this._acc) {
      return false;
    }
    const { Session } = await this._acc.ready();
    return Session.attemptRefreshingSession();
  }

  /** The account page (handle, sign-in methods, data download, deletion), coming back to the current page. */
  public accountUrl(): string | undefined {
    return this._acc?.accountUrl();
  }

  /** The account app's page to confirm an email (needed to create a project), coming back to the current page. */
  public emailUrl(): string | undefined {
    return this._acc?.emailUrl();
  }

  /** The account app's Impressum, privacy notice and terms (whatever its operator set up; none on the server). */
  public async legalLinks() {
    return (await this._acc?.links().catch(() => undefined)) ?? [];
  }

  /** Signs out of every awdlab app. */
  public async logout() {
    await this._acc?.signOut();
    this._router.navigate(['/']);
  }

  public getUserInfo() {
    return this._meService.getMe();
  }
}
