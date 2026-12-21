import { existsSync } from 'node:fs';
import { createServer, type Server as HttpServer } from 'node:http';
import { join, relative } from 'node:path';

import { AngularAppEngine, createRequestHandler } from '@angular/ssr';
import { isMainModule } from '@angular/ssr/node';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';

import { apiRouter } from './server/api';
import { createAuth } from './server/auth';
import { Db } from './server/db';
import { LegacyLinks } from './server/legacy-links';
import { Lobbies } from './server/lobbies';
import { Mail } from './server/mail';
import { socketHandlers } from './server/ws/handlers';
import { attachSockets } from './server/ws/sockets';

const browserDistFolder = join(import.meta.dirname, '../browser');

const app = new Hono();
// Angular refuses every Host it does not know (400 "not allowed"). The Node engine reads NG_ALLOWED_HOSTS by itself; this
// fetch engine (Hono) only takes it as an option.
const angularApp = new AngularAppEngine({
  allowedHosts: (process.env['NG_ALLOWED_HOSTS'] ?? '')
    .split(',')
    .map(h => h.trim())
    .filter(Boolean),
});

/**
 * Db, auth, mail, `/api` and the socket handlers. Built on first use, so the build and its route extraction never
 * open the db or SuperTokens.
 */
async function createBackend(env: NodeJS.ProcessEnv) {
  const appUrl = env['APP_URL'] ?? 'http://localhost:4200';
  const db = await Db.open(env['DB_PATH'] || 'data/doodle.db');
  const auth = createAuth(env);
  const mail = new Mail({ url: auth.account.url, secret: env['GRANT_SECRET'] });
  const lobbies = new Lobbies(db, mail, appUrl);
  const legacyLinks = new LegacyLinks(db, lobbies, mail, appUrl);
  return {
    db,
    api: apiRouter({ db, auth, lobbies, legacyLinks, appUrl }),
    attachSockets: (http: HttpServer) => attachSockets(http, auth, socketHandlers(lobbies)),
  };
}
let backend: ReturnType<typeof createBackend> | undefined;
// A failed start is forgotten so the next request retries (a restarted dev server's first call can hit the db lock
// while the old process is still exiting; cached, that error would stick forever).
const getBackend = () =>
  (backend ??= createBackend(process.env).catch(e => ((backend = undefined), Promise.reject(e))));

app.all('/api/*', async c => (await getBackend()).api.fetch(c.req.raw));

// Static files: content-hashed bundles for a year; the rest (icons, manifest, ...) revalidated every time.
// (No folder while the CLI extracts routes during the build.)
if (existsSync(browserDistFolder)) {
  app.use(
    serveStatic({
      root: relative(process.cwd(), browserDistFolder),
      onFound: (path, c) => {
        c.header(
          'Cache-Control',
          /-[A-Za-z0-9_-]{8,}\.(js|css)$/.test(path) || path.includes('/media/')
            ? 'public, max-age=31536000, immutable'
            : 'no-cache'
        );
      },
    })
  );
}

// Everything else is the Angular app.
app.use(async (c, next) => (await angularApp.handle(c.req.raw)) ?? next());

// Production: `node server/server.mjs`.
if (isMainModule(import.meta.url) || process.env['pm_id']) {
  const port = Number(process.env['PORT'] || 4000);
  // Fail fast (e.g. production without SuperTokens) before accepting requests.
  void getBackend().then(b => {
    const server = serve({ fetch: app.fetch, port }, () =>
      console.log(`Doodle server listening on http://localhost:${port}`)
    ) as HttpServer;
    const io = b.attachSockets(server);
    // The db file is locked by this process, so backups run in here: `docker kill -s USR2 doodle_app` writes
    // `backup.db` next to the db.
    process.on(
      'SIGUSR2',
      () => void b.db.backup().catch(e => console.error('Db: backup failed', e))
    );
    // `docker stop` sends SIGTERM: finish in-flight requests, close the db, exit (instead of the 10 s SIGKILL).
    const stop = () => void io.close(() => void b.db.close().finally(() => process.exit(0)));
    process.once('SIGTERM', stop);
    process.once('SIGINT', stop);
  });
}

/**
 * `ng serve` owns the http server and hands this file plain fetch Requests, so socket.io gets a small server of its own
 * on this port, where proxy.conf.json sends /socket.io. It starts with the first request. When Vite reloads this file
 * after an edit, the new copy first closes the old copy's sockets and db (clients reconnect on their own).
 */
const DEV_SOCKET_PORT = 3000;
const DEV_SOCKETS = Symbol.for('doodle.devSockets');

function startDevSockets() {
  const g = globalThis as { [DEV_SOCKETS]?: Promise<() => Promise<void>> };
  const previous = g[DEV_SOCKETS];
  const started = (async () => {
    const closePrevious = await previous?.catch(() => undefined);
    await closePrevious?.();
    const b = await getBackend();
    const http = createServer();
    const io = b.attachSockets(http);
    await new Promise<void>((resolve, reject) =>
      http.once('error', reject).listen(DEV_SOCKET_PORT, resolve)
    );
    http.unref(); // never keeps a CLI process alive
    console.log(`Dev sockets on http://localhost:${DEV_SOCKET_PORT}`);
    return () =>
      new Promise<void>(resolve => void io.close(() => resolve())).then(() => b.db.close());
  })();
  g[DEV_SOCKETS] = started;
  return started;
}
let devSockets: Promise<unknown> | undefined;

/** Request handler used by the Angular CLI (dev server, build). */
export const reqHandler = createRequestHandler(async req => {
  await (devSockets ??= startDevSockets().catch(e =>
    console.error('Dev sockets failed to start', e)
  ));
  return app.fetch(req);
});
