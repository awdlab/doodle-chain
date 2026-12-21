# stage 1

ARG skipBuild=false

FROM mirror.gcr.io/library/node:24

# ENV YARN_CACHE_FOLDER=/tmp/yarn-cache

WORKDIR /app

RUN npm i -g pnpm@11.8.0

COPY ./api/package.json .
COPY ./api/pnpm-lock.yaml .
COPY ./api/pnpm-workspace.yaml .
RUN node -v

RUN pnpm i

COPY ./api .
COPY ./app/src/shared/api/ws/ws-event-definitions.model.ts ./src/models

RUN pnpm run build

EXPOSE 80

ENV PORT 80
# The Turso db file; the compose file mounts a volume here. backup.db next to it is the ops backup copy.
ENV DB_PATH=/data/doodle.db
VOLUME /data

# node as the process itself (no pnpm/sh in between), so SIGUSR2 from the ops backup reaches it.
CMD ["node", "dist/main"]
