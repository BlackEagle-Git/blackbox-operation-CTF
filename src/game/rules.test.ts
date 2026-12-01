import test from 'node:test';
import assert from 'node:assert/strict';
import {
  abbreviatePlayerName,
  canUnlockWhitebox,
  computeWeaponDamage,
  getCompassHeading,
  getScopeZoomSpec,
  getVehicleChaseCameraOffset,
  getWeaponBallistics,
  isOperativeLoud,
  isThirdPersonVehicle,
  VEHICLES,
  WEAPONS,
} from './rules.ts';
import {
  getStructureColliders,
  groundHeightAt,
  resolvePlayerWorldCollision,
  WHITEBOX_POS,
} from './worldLayout.ts';

test('abbreviatePlayerName formats full names cleanly and allows empty for admin', () => {
  assert.equal(abbreviatePlayerName('debab mohammed'), 'Debab .M');
  assert.equal(abbreviatePlayerName('  john   smith  '), 'John .S');
  assert.equal(abbreviatePlayerName('sara'), 'Sara');
  assert.equal(abbreviatePlayerName('', false), 'Operative');
  assert.equal(abbreviatePlayerName('   ', true), '');
});

test('weapon damage vs infantry and admin vehicles scales properly', () => {
  const aaVsJet = computeWeaponDamage('aa', 'mig29', 40);
  const aaVsHuman = computeWeaponDamage('aa', 'none', 40);
  assert.ok(aaVsJet > aaVsHuman * 2.5, 'Stinger AA should deal massive bonus damage to aircraft');

  const barrettVsHeli = computeWeaponDamage('barrett', 'blackhawk', 50);
  assert.ok(barrettVsHeli > 200);

  assert.ok(WEAPONS.ak47.damage > 0 && VEHICLES.su57.maxHp > VEHICLES.kamikaze_drone.maxHp);
});

test('whitebox requires all 20 unique military secret cards', () => {
  assert.equal(canUnlockWhitebox([1, 2, 3]), false);
  assert.equal(canUnlockWhitebox(Array(20).fill(1)), false);
  const all20 = Array.from({ length: 20 }, (_, i) => i + 1);
  assert.equal(canUnlockWhitebox(all20), true);
});

test('world colliders conceal whitebox in outer cave with navigable SE chasm entrance', () => {
  assert.ok(Math.hypot(WHITEBOX_POS.x, WHITEBOX_POS.z) > 95, 'Whitebox must be hidden far from map center');
  const colliders = getStructureColliders();
  assert.ok(colliders.length > 40);

  // SE cave chasm entrance (x: -105.5, z: -20.5) should pass without blocking pushback
  const entryCheck = resolvePlayerWorldCollision(WHITEBOX_POS.x + 6.5, WHITEBOX_POS.z + 7.5, 0.88, colliders);
  assert.ok(Math.hypot(entryCheck.x - (WHITEBOX_POS.x + 6.5), entryCheck.z - (WHITEBOX_POS.z + 7.5)) < 0.01);

  const clamped = resolvePlayerWorldCollision(500, 0, 0.5, colliders);
  assert.ok(Math.hypot(clamped.x, clamped.z) <= 138.1);
  assert.equal(typeof groundHeightAt(0, 0), 'number');
});

test('all admin vehicles force third-person camera while normal infantry stays first-person', () => {
  assert.equal(isThirdPersonVehicle('none'), false);
  for (const vid of ['f35', 'mig29', 'su30', 'su57', 'blackhawk', 'armed_drone', 'kamikaze_drone', 'kamikaze_car'] as const) {
    assert.equal(isThirdPersonVehicle(vid), true);
    const offset = getVehicleChaseCameraOffset(vid);
    assert.ok(offset.back > 3 && offset.up > 1, `${vid} should have positive chase camera offsets`);
    if (!VEHICLES[vid].isKamikaze) {
      assert.ok(VEHICLES[vid].missileCapacity >= 2 && VEHICLES[vid].missileDamage > VEHICLES[vid].damage);
    }
  }
  assert.ok(getWeaponBallistics('barrett').muzzleSpeed > getWeaponBallistics('ak47').muzzleSpeed);
  assert.ok(getWeaponBallistics('ak47').gravity > 0);
});

test('sniper optical scope zoom levels, stealth noise logic, and compass heading', () => {
  const s0 = getScopeZoomSpec('awm', 0);
  const s1 = getScopeZoomSpec('awm', 1);
  const s2 = getScopeZoomSpec('barrett', 2);
  assert.equal(s0.isSniperOptic, true);
  assert.equal(s0.magLabel, '6x');
  assert.equal(s1.magLabel, '12x');
  assert.equal(s2.magLabel, '18x');
  assert.ok(s2.fov < s1.fov && s1.fov < s0.fov);

  assert.equal(getScopeZoomSpec('ak47', 1).isSniperOptic, false);

  assert.equal(
    isOperativeLoud({ vehicleId: 'none', sprinting: false, crouched: true, msSinceLastShot: 5000, movingSpeed: 5 }),
    false
  );
  assert.equal(
    isOperativeLoud({ vehicleId: 'none', sprinting: true, crouched: false, msSinceLastShot: 5000, movingSpeed: 12 }),
    true
  );
  assert.equal(
    isOperativeLoud({ vehicleId: 'none', sprinting: false, crouched: true, msSinceLastShot: 400, movingSpeed: 0 }),
    true
  );

  assert.equal(getCompassHeading(0).cardinal, 'N');
  assert.equal(getCompassHeading(-Math.PI / 2).cardinal, 'E');
});


