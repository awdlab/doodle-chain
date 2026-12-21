import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '@shared/auth';
import { ButtonComponent, DialogBase } from '@shared/controls';
import { TooltipDirective } from '@shared/controls/tooltip';
import { injectI18n } from '@shared/i18n';

/** Has no way to dismiss it on purpose: add an email, or leave the page (whose component then closes it). */
@Component({
  imports: [ButtonComponent, TooltipDirective],
  selector: 'awd-email-needed',
  templateUrl: 'email-needed.component.html',
  host: {
    role: 'alertdialog',
    'aria-modal': 'true',
    'aria-labelledby': 'email-needed-title',
    'data-testid': 'email-needed',
  },
})
export class EmailNeededComponent extends DialogBase {
  private readonly _auth = inject(AuthService);
  private readonly _router = inject(Router);
  protected readonly i18n = injectI18n();

  /** To the account app, which comes back here once the email is confirmed. */
  protected addEmail() {
    const url = this._auth.emailUrl();
    if (url) {
      location.assign(url);
    }
  }

  protected goHome() {
    this._router.navigate(['/']);
  }
}
