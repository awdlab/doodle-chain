import { Component, computed, inject, resource, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AdminService, AdminUserDto } from '@shared/api';
import { ButtonComponent, LoadingComponent } from '@shared/controls';
import { injectI18n } from '@shared/i18n';
import { assertBody, safeLobbyName } from '@shared/utils';

/** `/admin`, for the account app's admins: every user with their project count, and linking old logins. */
@Component({
  selector: 'awd-admin',
  imports: [ButtonComponent, LoadingComponent, RouterLink],
  templateUrl: 'admin.component.html',
  styleUrls: ['admin.component.scss'],
})
export class AdminComponent {
  private readonly _router = inject(Router);
  private readonly _admin = inject(AdminService);
  protected readonly i18n = injectI18n();

  /** Null when the API says this user is no admin. */
  protected readonly users = resource({
    loader: async () => {
      const res = await this._admin.adminControllerUsers();
      return res.ok ? assertBody(res) : null;
    },
  });
  protected readonly accounts = computed(() => (this.users.value() ?? []).filter(u => u.userId));

  protected readonly selected = signal<AdminUserDto | null>(null);
  protected readonly lobbies = resource({
    params: () => this.selected() ?? undefined,
    loader: async ({ params: u }) => {
      const res = await this._admin.adminControllerLobbies(
        u.userId ? { userId: u.userId } : { email: u.email }
      );
      return (res.ok ? assertBody(res) : []).map(l => ({
        ...l,
        link: ['/lobby', safeLobbyName(l.name), l.id],
      }));
    },
  });

  protected readonly linkTo = signal('');
  protected readonly linked = signal<number | null>(null);

  protected select(user: AdminUserDto) {
    this.selected.set(this.selected() === user ? null : user);
    this.linkTo.set('');
    this.linked.set(null);
  }

  /** Moves the selected old login's projects to the chosen account. */
  protected async link() {
    const email = this.selected()?.email;
    const userId = this.linkTo();
    if (!email || !userId) {
      return;
    }
    const res = await this._admin.adminControllerLink({ body: { email, userId } });
    if (res.ok) {
      this.linked.set(assertBody(res).claimed);
      this.selected.set(null);
      this.users.reload();
    }
  }

  protected label(u: AdminUserDto) {
    return u.email || u.userId || this.i18n.admin_noEmail();
  }

  protected navigateHome() {
    this._router.navigate(['/']);
  }
}
