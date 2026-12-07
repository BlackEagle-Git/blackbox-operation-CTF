import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyLocalSupplyPickup,
  createInitialArenaPickups,
  createLocalCompanion,
  createLocalOperativePlayer,
  respawnDueArenaPickups,
  stepRemoteRobotDog,
} from './serverlessArena.ts';
import { ARMOR_MAX, CHINA_ROBOT_DOG_MAX_HP } from './rules.ts';

test('serverlessArena initializes all 18 random supply crates and 6 campfires and handles pickup + respawn', () => {
  const pickups = createInitialArenaPickups();
  assert.equal(pickups.length, 24);
  assert.equal(pickups.filter((p) => p.type === 'campfire').length, 6);
  assert.equal(pickups.filter((p) => p.type === 'armor').length, 6);
  assert.equal(pickups.filter((p) => p.type === 'ammo').length, 8);
  assert.equal(pickups.filter((p) => p.type === 'medkit').length, 4);

  const player = createLocalOperativePlayer({
    id: 'p1',
    name: 'Test Op',
    gender: 'male',
    country: 'russia',
    isAdmin: false,
    vehicleId: 'none',
    x: 0,
    y: 0,
    z: 14,
    yaw: 0,
  });

  const armorBox = pickups.find((p) => p.type === 'armor')!;
  const armorRes = applyLocalSupplyPickup(armorBox, player, 1000);
  assert.equal(armorRes.collected, true);
  assert.equal(player.armor, ARMOR_MAX);
  assert.equal(armorBox.active, false);

  const ammoBox = pickups.find((p) => p.type === 'ammo')!;
  const ammoRes = applyLocalSupplyPickup(ammoBox, player, 1000);
  assert.equal(ammoRes.collected, true);
  assert.equal(ammoRes.refillAll, true);

  armorBox.respawnAt = 2000;
  assert.equal(respawnDueArenaPickups(pickups, 2500), true);
  assert.equal(armorBox.active, true);
});

test('serverlessArena spawns China 3D Robot Dog and steps third-person movement', () => {
  const chinaPlayer = createLocalOperativePlayer({
    id: 'cn1',
    name: 'Wei Chen',
    gender: 'male',
    country: 'china',
    isAdmin: false,
    vehicleId: 'none',
    x: 10,
    y: 0,
    z: 10,
    yaw: 0,
  });

  const dog = createLocalCompanion(chinaPlayer, 5000);
  assert.equal(dog.ownerId, 'cn1');
  assert.equal(dog.id, 'dog_cn1');
  assert.equal(dog.hp, CHINA_ROBOT_DOG_MAX_HP);
  assert.ok(dog.expiresAt > 5000);

  const state = {
    x: dog.x,
    y: dog.y,
    z: dog.z,
    vy: 0,
    yaw: 0,
    moving: false,
  };
  const startZ = state.z;
  stepRemoteRobotDog(
    state,
    { forward: 1, strafe: 0, boost: true, jumpPressed: false },
    0.25
  );
  assert.equal(state.moving, true);
  assert.ok(state.z < startZ, 'Moving forward with yaw=0 should advance along -Z');
});
