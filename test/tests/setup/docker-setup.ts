import { test as setup } from '@playwright/test';

import { GenericContainer } from 'testcontainers';
import { settings } from '../util/application-url';

setup('Setup', async () => {
  if (!process.env.USE_CONTAINERS) {
    return;
  }

  setup.setTimeout(5 * 60 * 1000);

  // One container: the SSR server also serves /api and /socket.io (dev mode auth: no SuperTokens core).
  const image = await GenericContainer.fromDockerfile('..', 'app/Dockerfile').build();
  const container = await image
    .withEnvironment({ NODE_ENV: 'development', NG_ALLOWED_HOSTS: 'localhost' })
    .withExposedPorts(80)
    .start();

  settings.applicationUrl = `http://localhost:${container.getMappedPort(80)}`;
});
