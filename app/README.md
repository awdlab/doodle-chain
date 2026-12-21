# Doodle chain

One Angular SSR app. Its server (`src/server.ts`, Hono) also serves the api under `/api` (`src/server/`) and the
realtime lobby lock under `/socket.io`. The request and response types both sides use are in `src/shared/api/models.ts`.

## Development

```bash
pnpm i
pnpm start
```

Open http://localhost:4200. `ng serve` runs the api in-process. Socket.io can't share the dev server's http server, so
the first request starts it on port 3000, and `proxy.conf.json` sends `/socket.io` there. After an edit to server code
it restarts on its own.

Without `SUPERTOKENS_CONNECTION_URI` the server runs in dev mode: there is no account app, and the user id comes from
the `doodle_dev_uid` cookie (`dev-admin` is the admin).

- Db: a Turso (SQLite) file at `DB_PATH`, default `data/doodle.db`.
- Mail: sent through the account app (`POST /api/messages`, `sendMessage` from `@awdlab/account/server`), which holds
  the mail account; authenticated with `GRANT_SECRET`. Without it, mails are only logged.

## Checks

```bash
pnpm lint
pnpm test          # unit tests (vitest)
pnpm test:server   # db and lobby self-check against an in-memory db
```

## Production

`app/Dockerfile` (build context: repo root) builds the one image. It runs `node server/server.mjs` on `PORT`, with the
db in the `/data` volume. `docker kill -s USR2` writes `backup.db` next to the db.
