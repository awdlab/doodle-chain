import { Routes } from '@angular/router';
import { isAdminGuard, isLoggedInGuard } from '@shared/auth';

import { HomeComponent } from './home/home.component';
import { DownloadComponent } from './lobby/download/download.component';
import { HistoryComponent } from './lobby/history/history.component';
import { LobbyComponent } from './lobby/lobby/lobby.component';
import { lobbyResolver } from './lobby/lobby/lobby.resolver';
import { MyLobbiesComponent } from './lobby/my-lobbies/my-lobbies.component';
import { NewLobbyComponent } from './lobby/new-lobby/new-lobby.component';

export const routes: Routes = [
  {
    path: '',
    component: HomeComponent,
  },
  {
    path: 'tutorial',
    loadComponent: () => import('./tutorial/tutorial.component').then(m => m.TutorialComponent),
  },
  {
    path: 'example',
    loadComponent: () => import('./example/example.component').then(m => m.ExampleComponent),
  },
  {
    path: 'lobby',
    children: [
      {
        path: '',
        redirectTo: '/',
        pathMatch: 'full',
      },
      {
        path: 'new',
        component: NewLobbyComponent,
        canActivate: [isLoggedInGuard],
      },
      {
        path: 'my',
        component: MyLobbiesComponent,
        canActivate: [isLoggedInGuard],
      },
      {
        path: ':name/:id',
        resolve: {
          lobby: lobbyResolver,
        },
        children: [
          {
            path: 'history',
            component: HistoryComponent,
          },
          {
            path: 'history/edit/:editIndex',
            component: LobbyComponent,
          },
          {
            path: 'download',
            component: DownloadComponent,
          },
          {
            path: '',
            component: LobbyComponent,
          },
        ],
      },
    ],
  },
  {
    path: 'admin',
    canActivate: [isLoggedInGuard, isAdminGuard],
    loadComponent: () => import('./admin/admin.component').then(m => m.AdminComponent),
  },
  {
    path: 'settings',
    canActivate: [isLoggedInGuard],
    children: [
      {
        path: '',
        loadComponent: () => import('./settings/settings.component').then(m => m.SettingsComponent),
      },
      {
        path: 'link/:token',
        loadComponent: () =>
          import('./settings/legacy-link-confirm.component').then(
            m => m.LegacyLinkConfirmComponent
          ),
      },
    ],
  },
];
