import { isPlatformBrowser } from '@angular/common';
import { Component, inject, InjectionToken, PLATFORM_ID, resource } from '@angular/core';
import { maintenance, type MaintenanceNotice } from '@awdlab/account/maintenance';
import { injectI18n } from '@shared/i18n';

/** Asks the ops app for this app's maintenance notice (tests swap it). */
export const MAINTENANCE = new InjectionToken<
  (product: string) => Promise<MaintenanceNotice | null>
>('maintenance', { factory: () => maintenance });

const time = (t: number) =>
  new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** Maintenance announced in the ops app: a note at the top, or an overlay while a blocking window runs. */
@Component({
  selector: 'awd-maintenance-banner',
  styles: `
    .note {
      position: fixed; top: 12px; left: 50%; transform: translateX(-50%); z-index: 9000;
      width: min(40rem, calc(100% - 24px)); box-sizing: border-box; padding: 12px 16px;
      background: rgb(255 255 255); color: rgb(13, 13, 18);
      border: 2px solid rgb(13, 13, 18); border-left: 8px solid rgb(255, 160, 30); border-radius: 10px;
      box-shadow: 4px 4px 0 rgb(13 13 18 / 0.25);
    }
    p { margin: 0; overflow-wrap: anywhere; }
    .overlay {
      position: fixed; inset: 0; z-index: 9000; display: grid; place-items: center; padding: 12px;
      background: rgb(13 13 18 / 0.55);
    }
    .overlay .note { position: static; transform: none; }
  `,
  template: `
    @if (notice.value(); as n) {
      @if (n.active && n.block) {
        <div class="overlay">
          <div class="note" role="alert">
            <p><strong>{{ i18n.maintenance_now() }}</strong> {{ n.message }}</p>
            @if (n.until) {
              <p>{{ i18n.maintenance_backBy({ until: time(n.until) }) }}</p>
            }
          </div>
        </div>
      } @else {
        <div class="note" role="status">
          <p><strong>{{ title(n) }}</strong> {{ n.message }}</p>
        </div>
      }
    }
  `,
})
export class MaintenanceBanner {
  private readonly load = inject(MAINTENANCE);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  protected readonly i18n = injectI18n();
  protected readonly time = time;
  /** Not on the server: the notice is per visit, and ops may be unreachable from there. */
  protected readonly notice = resource({
    params: () => (this.browser ? 'doodle' : undefined),
    loader: ({ params }) => this.load(params),
  });

  protected title(n: MaintenanceNotice): string {
    if (n.active) {
      return n.until
        ? this.i18n.maintenance_nowUntil({ until: time(n.until) })
        : this.i18n.maintenance_now();
    }
    const from = time(n.from);
    return n.until
      ? this.i18n.maintenance_plannedRange({ from, until: time(n.until) })
      : this.i18n.maintenance_planned({ from });
  }
}
