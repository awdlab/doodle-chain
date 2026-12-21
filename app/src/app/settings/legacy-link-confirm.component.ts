import { Component, inject, resource } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { MeService } from '@shared/api';
import { ButtonComponent, LoadingComponent } from '@shared/controls';
import { injectI18n } from '@shared/i18n';
import { assertBody } from '@shared/utils';

/** Opened from the mail LegacyLinkService sends: moves the old login's projects to the signed-in account. */
@Component({
  selector: 'awd-legacy-link-confirm',
  imports: [ButtonComponent, LoadingComponent],
  template: `
    <div class="paper-container">
      <h2>{{ i18n.settings_linkTitle() }}</h2>
      <div class="content" role="status">
        @if (result.isLoading()) {
          <awd-loading [label]="i18n.settings_linkWorking()" />
        } @else if (result.value(); as claimed) {
          <p data-testid="legacy-link-done">
            {{ i18n.settings_linkDone({ count: claimed.count }) }}
          </p>
        } @else {
          <p data-testid="legacy-link-failed">{{ i18n.settings_linkFailed() }}</p>
        }
      </div>
      <div class="actions">
        <awd-button
          data-testid="my-lobbies-button"
          (onClick)="toMyLobbies()"
          [text]="i18n.settings_toMyLobbies()"
        />
      </div>
    </div>
  `,
})
export class LegacyLinkConfirmComponent {
  private readonly _router = inject(Router);
  private readonly _meService = inject(MeService);
  protected readonly i18n = injectI18n();

  private readonly _token = inject(ActivatedRoute).snapshot.paramMap.get('token') ?? '';

  protected readonly result = resource({
    params: () => this._token,
    loader: async ({ params: token }) => {
      const res = await this._meService.confirmLegacyLink({ token });
      return res.ok ? { count: assertBody(res).claimed } : null;
    },
  });

  protected toMyLobbies() {
    this._router.navigate(['lobby', 'my']);
  }
}
