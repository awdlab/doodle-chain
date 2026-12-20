import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { MeService } from '@shared/api';
import { AuthService } from '@shared/auth';
import { ButtonComponent, TextboxComponent } from '@shared/controls';
import { injectI18n } from '@shared/i18n';
import { assertBody } from '@shared/utils';

@Component({
  selector: 'awd-settings',
  imports: [FormsModule, ButtonComponent, TextboxComponent],
  templateUrl: 'settings.component.html',
  styleUrls: ['settings.component.scss'],
})
export class SettingsComponent {
  private readonly _router = inject(Router);
  private readonly _authService = inject(AuthService);
  private readonly _meService = inject(MeService);
  protected readonly i18n = injectI18n();

  protected readonly legacyEmail = signal('');
  protected readonly sentTo = signal<string | null>(null);
  protected readonly invalid = signal(false);
  protected readonly notFound = signal<string | null>(null);
  protected readonly sending = signal(false);

  protected openAccount() {
    const url = this._authService.accountUrl();
    if (url) {
      location.assign(url);
    }
  }

  protected async sendLegacyLink() {
    const email = this.legacyEmail().trim();
    this.invalid.set(!email.includes('@'));
    this.notFound.set(null);
    if (this.invalid() || this.sending()) {
      return;
    }
    this.sending.set(true);
    try {
      const res = await this._meService.meControllerRequestLegacyLink({ body: { email } });
      if (!res.ok) {
        this.invalid.set(true);
      } else if (assertBody(res).sent) {
        this.sentTo.set(email);
      } else {
        this.notFound.set(email);
      }
    } finally {
      this.sending.set(false);
    }
  }

  protected logout() {
    return this._authService.logout();
  }

  protected navigateHome() {
    this._router.navigate(['/']);
  }
}
