import { MongoClient } from 'mongodb';

import type { DbService } from './db.service.js';
import { PaintLobby } from '../models/paint-lobby.model.js';

/**
 * One-time move of the lobbies from MongoDB, run at startup while the db is empty and config.json still has
 * `db.address`. Pending legacy links are left behind (they expire within an hour anyway).
 * ponytail: delete this file, the `db` config section and the mongodb dependency once prod ran it.
 */
export async function importFromMongo(db: DbService, address: string, database: string) {
  const client = new MongoClient(address, { serverSelectionTimeoutMS: 10_000 });
  try {
    await client.connect();
    const docs = await client.db(database).collection('lobbies').find({}).toArray();
    const lobbies = docs.map(({ _id, ...lobby }) => lobby as unknown as PaintLobby);
    await db.serial(async c => {
      await c.exec('BEGIN');
      try {
        for (const l of lobbies) {
          await c.run(
            'INSERT INTO lobbies(id, creatorUserId, creatorEmail, data) VALUES (?, ?, ?, ?)',
            l.id,
            l.creatorUserId ?? null,
            l.creatorEmail ?? '',
            JSON.stringify(l)
          );
        }
        await c.exec('COMMIT');
      } catch (e) {
        await c.exec('ROLLBACK');
        throw e;
      }
    });
    console.log(`Db: imported ${lobbies.length} lobbies from MongoDB ${database}`);
  } finally {
    await client.close();
  }
}
