import test from 'node:test';
import assert from 'node:assert/strict';
import { __resetMemoryArenaForTests, clearArenaMines, syncArenaState } from './arenaStore.ts';

test('arenaStore persists mines indefinitely across syncs until destroyed or session resets', async () => {
  __resetMemoryArenaForTests();

  const mine1 = {
    id: 'mine-persist-1',
    ownerId: 'p1',
    x: 15,
    y: 0.5,
    z: -12,
    placedAt: 1000,
  };

  const r1 = await syncArenaState({
    since: 0,
    events: [
      {
        id: 'ev-place-1',
        kind: 'mine_placed',
        senderId: 'p1',
        payload: mine1,
      },
    ],
  });
  assert.equal(r1.mines.length, 1);
  assert.equal(r1.mines[0].id, 'mine-persist-1');

  // Even after subsequent syncs with no mine events, mine remains active on battlefield
  const r2 = await syncArenaState({ since: Date.now() });
  assert.equal(r2.mines.length, 1);
  assert.equal(r2.mines[0].x, 15);

  // Destroying the mine removes it permanently
  const r3 = await syncArenaState({
    since: 0,
    events: [
      {
        id: 'ev-destroy-1',
        kind: 'mine_destroyed',
        senderId: 'p2',
        payload: { id: 'mine-persist-1' },
      },
    ],
  });
  assert.equal(r3.mines.length, 0);

  // Place another mine and clear via admin session reset
  await syncArenaState({
    since: 0,
    events: [
      {
        id: 'ev-place-2',
        kind: 'mine_placed',
        senderId: 'p1',
        payload: { ...mine1, id: 'mine-persist-2' },
      },
    ],
  });
  await clearArenaMines();
  const r4 = await syncArenaState({ since: 0 });
  assert.equal(r4.mines.length, 0);
});
