import { mkdir, rename, rm } from 'fs/promises';
import { dirname, join } from 'path';

import { Injectable, OnModuleInit } from '@nestjs/common';
import { connect } from '@tursodatabase/database';

import { ConfigService } from './config.service.js';
import { importFromMongo } from './mongo-import.js';
import { PaintLobby } from '../models/paint-lobby.model.js';

type Conn = Awaited<ReturnType<typeof connect>>;

/**
 * Index i = schema version i+1. Append only: never edit a migration that has shipped, add a new one.
 * A lobby is one row: `data` is the whole PaintLobby as JSON (the source of truth); the other columns are copies of
 * its fields for WHERE clauses, written from it on every save. creatorUserId is NULL on lobbies of the old paint login.
 */
const MIGRATIONS = [
  `
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE lobbies (
  id TEXT PRIMARY KEY,
  creatorUserId TEXT,
  creatorEmail TEXT NOT NULL DEFAULT '',
  data TEXT NOT NULL
);
CREATE INDEX lobbies_user ON lobbies(creatorUserId);
CREATE INDEX lobbies_email ON lobbies(creatorEmail);
-- Pending "connect old paint login" requests (LegacyLinkService). expires: UTC epoch ms.
CREATE TABLE legacyLinks (
  token TEXT PRIMARY KEY,
  userId TEXT NOT NULL,
  email TEXT NOT NULL,
  expires INTEGER NOT NULL
);
`,
];

@Injectable()
export class DbService implements OnModuleInit {
  /** Where the db file lives; its folder also gets the backup copy (see backup). */
  public readonly path = process.env.DB_PATH ?? 'data/doodle.db';
  private _conn!: Conn;
  private _queue: Promise<unknown> = Promise.resolve();
  private readonly _configService: ConfigService;

  constructor(configService: ConfigService) {
    this._configService = configService;
  }

  public async onModuleInit() {
    if (this.path !== ':memory:') {
      await mkdir(dirname(this.path), { recursive: true });
    }
    this._conn = await connect(this.path);
    await this.migrate();
    console.log(`Db: opened ${this.path}`);

    const mongo = this._configService.config.db;
    if (mongo?.address && !(await this.get('SELECT 1 AS x FROM lobbies LIMIT 1'))) {
      await importFromMongo(this, mongo.address, mongo.database);
    }
  }

  private async migrate() {
    const c = this._conn;
    const hasMeta = await c.get(
      "SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'meta'"
    );
    const row = hasMeta
      ? ((await c.get("SELECT value FROM meta WHERE key = 'schemaVersion'")) as
          | { value: string }
          | undefined)
      : undefined;
    const current = row ? Number(row.value) : 0;
    if (current > MIGRATIONS.length) {
      throw new Error(
        `Db schema version ${current} is newer than this code knows; deploy newer code`
      );
    }
    for (let v = current; v < MIGRATIONS.length; v++) {
      await c.exec('BEGIN');
      try {
        await c.exec(MIGRATIONS[v]);
        await c.run(
          "INSERT INTO meta(key, value) VALUES ('schemaVersion', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
          String(v + 1)
        );
        await c.exec('COMMIT');
      } catch (e) {
        await c.exec('ROLLBACK');
        throw e;
      }
    }
  }

  /**
   * Runs `f` alone: every db call goes through here, one at a time, so a read-modify-write inside one `serial` can't
   * interleave with another. `f` must use `conn`, not the public methods (they would wait for `f` itself).
   * ponytail: one connection, all calls serialized; fine for one api instance and this traffic.
   */
  public serial<T>(f: (conn: Conn) => Promise<T>): Promise<T> {
    const result = this._queue.then(() => f(this._conn));
    this._queue = result.catch(() => undefined);
    return result;
  }

  public all<T>(sql: string, ...params: unknown[]) {
    return this.serial(c => c.all(sql, ...params) as Promise<T[]>);
  }

  public get<T>(sql: string, ...params: unknown[]) {
    return this.serial(c => c.get(sql, ...params) as Promise<T | undefined>);
  }

  public run(sql: string, ...params: unknown[]) {
    return this.serial(c => c.run(sql, ...params));
  }

  public async lobby(id: string): Promise<PaintLobby | undefined> {
    const row = await this.get<{ data: string }>('SELECT data FROM lobbies WHERE id = ?', id);
    return row && (JSON.parse(row.data) as PaintLobby);
  }

  /** The lobbies matching `where` (an SQL condition on the lobbies columns). */
  public async lobbies(where: string, ...params: unknown[]): Promise<PaintLobby[]> {
    const rows = await this.all<{ data: string }>(
      `SELECT data FROM lobbies WHERE ${where}`,
      ...params
    );
    return rows.map(r => JSON.parse(r.data) as PaintLobby);
  }

  public insertLobby(lobby: PaintLobby) {
    return this.serial(c => saveLobby(c, lobby, true));
  }

  /**
   * Reads the lobby, lets `change` edit it in place, writes it back, atomically (see serial). Returns the changed
   * lobby, or undefined if there is none with that id.
   */
  public updateLobby(id: string, change: (lobby: PaintLobby) => void) {
    return this.serial(async c => {
      const row = (await c.get('SELECT data FROM lobbies WHERE id = ?', id)) as
        | { data: string }
        | undefined;
      if (!row) {
        return undefined;
      }
      const lobby = JSON.parse(row.data) as PaintLobby;
      change(lobby);
      await saveLobby(c, lobby, false);
      return lobby;
    });
  }

  /** Changes every lobby matching `where` (see lobbies, updateLobby); returns how many. */
  public updateLobbies(where: string, params: unknown[], change: (lobby: PaintLobby) => void) {
    return this.serial(async c => {
      const rows = (await c.all(`SELECT data FROM lobbies WHERE ${where}`, ...params)) as {
        data: string;
      }[];
      await c.exec('BEGIN');
      try {
        for (const row of rows) {
          const lobby = JSON.parse(row.data) as PaintLobby;
          change(lobby);
          await saveLobby(c, lobby, false);
        }
        await c.exec('COMMIT');
      } catch (e) {
        await c.exec('ROLLBACK');
        throw e;
      }
      return rows.length;
    });
  }

  /** Writes a consistent copy next to the db (`backup.db`) while it stays in use: the ops backup signal (main.ts). */
  public async backup() {
    const dest = join(dirname(this.path), 'backup.db');
    const tmp = `${dest}.tmp`;
    // VACUUM INTO refuses an existing file: a leftover from a killed run would block every later backup.
    await rm(tmp, { force: true });
    await this.serial(c => c.exec(`VACUUM INTO '${tmp.replaceAll("'", "''")}'`));
    await rename(tmp, dest);
    await rm(`${tmp}-wal`, { force: true }); // VACUUM INTO leaves an empty one behind
  }
}

async function saveLobby(c: Conn, lobby: PaintLobby, insert: boolean) {
  const cols = [lobby.creatorUserId ?? null, lobby.creatorEmail ?? '', JSON.stringify(lobby)];
  if (insert) {
    await c.run(
      'INSERT INTO lobbies(creatorUserId, creatorEmail, data, id) VALUES (?, ?, ?, ?)',
      ...cols,
      lobby.id
    );
  } else {
    await c.run(
      'UPDATE lobbies SET creatorUserId = ?, creatorEmail = ?, data = ? WHERE id = ?',
      ...cols,
      lobby.id
    );
  }
}
