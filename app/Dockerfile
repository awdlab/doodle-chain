FROM mirror.gcr.io/library/node:24-slim AS builder

RUN npm i -g pnpm@11.8.0

WORKDIR /app

# Dependencies in their own layer, so unchanged deps skip the reinstall.
COPY ./app/package.json ./app/pnpm-lock.yaml ./app/pnpm-workspace.yaml ./
RUN pnpm i --frozen-lockfile

COPY ./app .
RUN pnpm run build


# The SSR server: the Angular app, /api and /socket.io. The bundle is self-contained except the native/external deps.
FROM mirror.gcr.io/library/node:24-slim

WORKDIR /app

# keep in sync with package.json (externalDependencies in angular.json)
RUN npm install --no-save --omit=dev @tursodatabase/database@0.8.4 supertokens-node@21.1.2 canvas@3.2.5

COPY --from=builder /app/dist/awd-paint ./

ENV NODE_ENV=production
ENV PORT=80
# The Turso db file; the compose file mounts a volume here. backup.db next to it is the ops backup copy.
ENV DB_PATH=/data/doodle.db
VOLUME /data
# Mail account: the compose file mounts config.json into /app.

# node as the process itself (no pnpm/sh in between), so SIGUSR2 from the ops backup reaches it.
CMD ["node", "server/server.mjs"]

EXPOSE 80
