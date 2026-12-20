
import { inject, DOCUMENT } from '@angular/core';

import { environment } from './environment';
import { objectKeys } from '../utils';

export async function loadEnv() {
  const win = inject(DOCUMENT).defaultView;
  const file = await fetch(`${win?.location.origin}/environment.json`, {
    cache: 'no-store',
  });
  const env = (await file.json()) as typeof environment;

  objectKeys(env).forEach(k => {
    (environment[k] as any) = env[k];
  });
  // The api is served under /api on the app's own origin (shared awdlab session cookie).
  environment.apiUrl ||= win?.location.origin ?? '';
}
