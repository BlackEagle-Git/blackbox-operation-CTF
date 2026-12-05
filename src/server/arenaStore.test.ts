import test from 'node:test';
import assert from 'node:assert/strict';
import {
  __resetMemoryArenaForTests,
  clearArenaMines,
  resetArenaStoreSession,
  syncArenaState,
} from './arenaStore.ts';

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

test('arenaStore resets WWIII nuclear state, stale players, and prior nuclear events on admin session end and start', async () => {
  __resetMemoryArenaForTests();

  // Simulate active player, placed mine, nuke launch + detonation + gameover
  const afterDetonate = await syncArenaState({
    since: 0,
    player: {
      id: 'op-1',
      name: 'Operative',
      gender: 'male',
      country: 'usa',
      isAdmin: false,
      vehicleId: 'none',
      weaponId: 'm4',
      peekMode: 'none',
      x: 10,
      y: 0,
      z: 10,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0,
      pitch: 0,
      hp: 40,
      maxHp: 100,
      armor: 0,
      maxArmor: 100,
      alive: true,
      respawnAt: 0,
      cardsCollected: [1, 2],
      score: 350,
      kills: 2,
      crouched: false,
    },
    events: [
      {
        id: 'ev-mine-nuke',
        kind: 'mine_placed',
        senderId: 'op-1',
        payload: { id: 'mine-nuke', ownerId: 'op-1', x: 1, y: 0, z: 1, placedAt: 100 },
      },
      {
        id: 'ev-nuke-launch',
        kind: 'nuclear_launched',
        senderId: 'admin',
        payload: { ox: 0, oy: 4, oz: 0, tx: 40, ty: 0, tz: -38, launchAt: 1000, impactAt: 4400 },
      },
      {
        id: 'ev-nuke-det',
        kind: 'nuclear_detonated',
        senderId: 'admin',
        payload: { x: 40, y: 0, z: -38, detonatedAt: 4400 },
      },
      {
        id: 'ev-nuke-go',
        kind: 'wwiii_gameover',
        senderId: 'admin',
        payload: { launcherName: 'Admin' },
      },
    ],
  });

  assert.equal(afterDetonate.wwiiiState.active, true);
  assert.equal(afterDetonate.wwiiiState.gameoverReason, 'wwiii');
  assert.equal(afterDetonate.players.length, 1);
  assert.equal(afterDetonate.mines.length, 1);

  // Admin ends session -> everything clears cleanly
  const afterEnd = await syncArenaState({
    since: 0,
    events: [
      {
        id: 'ev-admin-end',
        kind: 'admin_session',
        senderId: 'admin',
        payload: { action: 'end', sessionId: 'sess-1' },
      },
    ],
  });
  assert.equal(afterEnd.wwiiiState.active, false);
  assert.equal(afterEnd.wwiiiState.launching, false);
  assert.equal(afterEnd.wwiiiState.gameoverReason, null);
  assert.equal(afterEnd.players.length, 0);
  assert.equal(afterEnd.mines.length, 0);
  assert.equal(afterEnd.events.some((e) => e.kind === 'nuclear_detonated' || e.kind === 'wwiii_gameover'), false);

  // Mid-flight launch interrupted by resetArenaStoreSession -> defaults back to 0 cleanly
  await syncArenaState({
    since: 0,
    events: [
      {
        id: 'ev-nuke-launch-2',
        kind: 'nuclear_launched',
        senderId: 'admin',
        payload: { ox: 0, oy: 4, oz: 0, tx: 10, ty: 0, tz: 10, launchAt: 1000, impactAt: 4400 },
      },
    ],
  });
  await resetArenaStoreSession(true);
  const afterReset = await syncArenaState({ since: 0 });
  assert.equal(afterReset.wwiiiState.active, false);
  assert.equal(afterReset.wwiiiState.launching, false);
  assert.equal(afterReset.wwiiiState.gameoverReason, null);
  assert.equal(afterReset.events.length, 0);
});
