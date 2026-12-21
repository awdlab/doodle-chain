// Self-check of the db layer and lobby edits against an in-memory db: `pnpm test:server`.
import assert from 'node:assert';

import { Db } from './db';
import { Lobbies } from './lobbies';
import { PaintLobby } from './models';

async function main() {
  const db = await Db.open(':memory:');
  const lobbies = new Lobbies(db, { send() {} }, '');

  const inc = (id: string, confirmed = true) => ({
    id,
    name: id,
    email: `${id}@contributor`,
    pixels: [[0, 0]] as [number, number][],
    confirmed,
    confirmCode: confirmed ? null : 'code',
  });
  const lobby: PaintLobby = {
    id: 'l1',
    name: 'L1',
    settings: { width: 8, height: 8, maxPixels: 4, timeLimit: 15 },
    increments: [inc('a'), inc('b'), inc('c'), inc('d', false)],
    creatorEmail: 'old@x',
    inviteCodes: ['i1'],
  };
  await db.insertLobby(lobby);

  // Concurrent read-modify-writes must not lose each other's change.
  await Promise.all(
    ['x', 'y', 'z'].map(c => db.updateLobby('l1', l => void l.inviteCodes.push(c)))
  );
  assert.deepStrictEqual((await db.lobby('l1'))!.inviteCodes.sort(), ['i1', 'x', 'y', 'z']);

  await lobbies.changeIterationIndex('l1', 'c', 0);
  assert.deepStrictEqual(
    (await db.lobby('l1'))!.increments.map(i => i.id),
    ['c', 'a', 'b', 'd']
  );
  await assert.rejects(lobbies.changeIterationIndex('l1', 'nope', 0));

  await lobbies.acceptOrReject('l1', 'code', true);
  assert.ok((await db.lobby('l1'))!.increments.every(i => i.confirmed && i.confirmCode === null));

  await lobbies.deleteIteration('l1', 'a');
  await lobbies.changeIterationName('l1', 'b', 'B');
  assert.deepStrictEqual(
    (await db.lobby('l1'))!.increments.map(i => i.name),
    ['c', 'B', 'd']
  );

  // Old paint login → account.
  assert.strictEqual(await lobbies.countUnclaimed('old@x'), 1);
  assert.strictEqual(await lobbies.claimByEmail({ id: 'u1', email: 'new@x' }, 'old@x'), 1);
  assert.strictEqual(await lobbies.countUnclaimed('old@x'), 0);
  assert.deepStrictEqual(await lobbies.getLobbiesOfUser({ id: 'u1' }), [{ id: 'l1', name: 'L1' }]);
  const exported = await lobbies.exportLobbiesOfUser('u1');
  assert.ok(!('inviteCodes' in exported.lobbies[0]));
  // the download is the owner's: contributors' emails stay out, their names and pixels are in
  assert.ok(!JSON.stringify(exported).includes('@contributor'));
  assert.strictEqual(exported.lobbies[0].increments.length, 3);

  // A changed account email reaches the user's lobbies; without one nothing changes.
  assert.strictEqual(await lobbies.claimByEmail({ id: 'u1', email: 'changed@x' }), 0);
  assert.strictEqual((await db.lobby('l1'))!.creatorEmail, 'changed@x');
  await lobbies.claimByEmail({ id: 'u1' });
  assert.strictEqual((await db.lobby('l1'))!.creatorEmail, 'changed@x');
  await lobbies.deleteLobbiesOfUser('u1');
  assert.strictEqual(await db.lobby('l1'), undefined);

  await db.close();
  console.log('db check ok');
}
void main();
