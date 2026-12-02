import test from 'node:test';
import assert from 'node:assert/strict';
import {
  abbreviatePlayerName,
  canUnlockWhitebox,
  CHINA_HUMANOID_DURATION_MS,
  CHINA_HUMANOID_MAX_HP,
  computeWeaponDamage,
  COUNTRY_SPECIAL_COOLDOWN_MS,
  EVIL_EYES_COOLDOWN_MS,
  EVIL_EYES_FREEZE_MS,
  getCompassHeading,
  getCountrySpecialSpec,
  getCountryWeapons,
  getDefaultWeaponForCountry,
  getScopeZoomSpec,
  getVehicleChaseCameraOffset,
  getWeaponBallistics,
  isOperativeLoud,
  isSniperWeapon,
  isThirdPersonVehicle,
  applyArmorDamageSplit,
  ARMOR_MAX,
  getWeaponInitialAmmo,
  getWeaponInitialReserve,
  getWeaponMaxReserve,
  isWeaponAllowedForCountry,
  RUSSIA_CRUISE_DAMAGE,
  RUSSIA_CRUISE_RADIUS,
  UK_FPV_BLAST_DAMAGE,
  UK_FPV_MAX_DURATION_MS,
  USA_F35_STRIKE_DAMAGE,
  USA_UAV_RADIUS,
  VEHICLES,
  WEAPON_ORDER,
  WEAPONS,
} from './rules.ts';
import {
  getStructureColliders,
  groundHeightAt,
  isInsideUniversityClearZone,
  pickRandomSupplyNode,
  resolvePlayerWorldCollision,
  SUPPLY_DROP_NODES,
  UNIVERSITY_POS,
  WHITEBOX_POS,
} from './worldLayout.ts';
import { BLACKBOX_CHALLENGES } from './cipherChallenges.ts';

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

test('country-specific arsenals isolate national weapons and give Algeria Russian weapons + infinite Batata + Evil Eyes', () => {
  assert.equal(getDefaultWeaponForCountry('usa'), 'm4');
  assert.equal(getDefaultWeaponForCountry('china'), 'qbz95');
  assert.equal(getDefaultWeaponForCountry('russia'), 'ak47');
  assert.equal(getDefaultWeaponForCountry('algeria'), 'ak47');
  assert.equal(getDefaultWeaponForCountry('uk'), 'l85a3');

  assert.equal(isWeaponAllowedForCountry('usa', 'm4'), true);
  assert.equal(isWeaponAllowedForCountry('usa', 'ak47'), false);
  assert.equal(isWeaponAllowedForCountry('usa', 'potato'), false);

  assert.equal(isWeaponAllowedForCountry('china', 'qbz191'), true);
  assert.equal(isWeaponAllowedForCountry('china', 'm4'), false);

  assert.equal(isWeaponAllowedForCountry('russia', 'svd'), true);
  assert.equal(isWeaponAllowedForCountry('russia', 'potato'), false);

  assert.equal(isWeaponAllowedForCountry('uk', 'awm'), true);
  assert.equal(isWeaponAllowedForCountry('uk', 'ak47'), false);

  // Algeria uses Russian weapons + unlimited Potato
  const dz = getCountryWeapons('algeria');
  assert.ok(dz.includes('ak47') && dz.includes('svd') && dz.includes('rpg') && dz.includes('igla'));
  assert.ok(dz.includes('potato'));
  assert.equal(WEAPONS.potato.infiniteAmmo, true);

  assert.equal(EVIL_EYES_COOLDOWN_MS, 15 * 60 * 1000);
  assert.equal(EVIL_EYES_FREEZE_MS, 10 * 1000);
});

test('whitebox requires all 20 unique military secret cards', () => {
  assert.equal(canUnlockWhitebox([1, 2, 3]), false);
  assert.equal(canUnlockWhitebox(Array(20).fill(1)), false);
  const all20 = Array.from({ length: 20 }, (_, i) => i + 1);
  assert.equal(canUnlockWhitebox(all20), true);
});

test('world colliders model Djillali Liabes University with EEDIS Whitebox Laptop & 5 campus Blackboxes', () => {
  assert.ok(isInsideUniversityClearZone(WHITEBOX_POS.x, WHITEBOX_POS.z), 'Whitebox Laptop must sit inside EEDIS Lab on UDL campus');
  assert.ok(WHITEBOX_POS.x > 57 && WHITEBOX_POS.x < 74 && WHITEBOX_POS.z > -45 && WHITEBOX_POS.z < -31);
  const colliders = getStructureColliders();
  assert.ok(colliders.length > 50);

  // Verify walkable path through North Boulevard Gate -> CS Dept Portico -> CS/EEDIS Bridge -> EEDIS Lab -> Courtyard
  const waypoints = [
    { x: 45, z: -57 },   // Center Boulevard gate
    { x: 45, z: -45 },   // Dept. d'Informatique front portico door
    { x: 53.7, z: -38.2 }, // CS-to-EEDIS bridge doorway
    { x: 57.3, z: -38.2 }, // EEDIS West doorway
    { x: 65.5, z: -31 },   // EEDIS South Amphitheater doorway
    { x: 44.2, z: -31 },   // CS South Courtyard doorway
    { x: UNIVERSITY_POS.x - 10, z: -24 }, // Landscaped courtyard
  ];
  for (const wp of waypoints) {
    const res = resolvePlayerWorldCollision(wp.x, wp.z, 0.85, colliders);
    assert.ok(
      Math.hypot(res.x - wp.x, res.z - wp.z) < 0.05,
      `UDL doorway/path at (${wp.x}, ${wp.z}) should remain passable`
    );
  }

  const uniBoxes = BLACKBOX_CHALLENGES.filter((b) => b.landmarkType === 'university');
  assert.equal(uniBoxes.length, 5, 'Exactly 5 Blackboxes must be placed inside Djillali Liabes University');
  for (const box of uniBoxes) {
    assert.ok(isInsideUniversityClearZone(box.x, box.z), `${box.codeName} must be inside University bounds`);
  }

  const clamped = resolvePlayerWorldCollision(500, 0, 0.5, colliders);
  assert.ok(Math.hypot(clamped.x, clamped.z) <= 138.1);
  assert.equal(typeof groundHeightAt(0, 0), 'number');
});

test('all admin vehicles force third-person camera and aircraft missiles have wide impact scope', () => {
  assert.equal(isThirdPersonVehicle('none'), false);
  for (const vid of ['f35', 'mig29', 'su30', 'su57', 'blackhawk', 'armed_drone', 'kamikaze_drone', 'kamikaze_car'] as const) {
    assert.equal(isThirdPersonVehicle(vid), true);
    const offset = getVehicleChaseCameraOffset(vid);
    assert.ok(offset.back > 3 && offset.up > 1, `${vid} should have positive chase camera offsets`);
    if (!VEHICLES[vid].isKamikaze) {
      assert.ok(VEHICLES[vid].missileCapacity >= 2 && VEHICLES[vid].missileDamage > VEHICLES[vid].damage);
      assert.ok(VEHICLES[vid].missileSplashRadius >= 19, `${vid} missile impact scope should be high (>=19m)`);
    }
  }
  assert.ok(VEHICLES.f35.missileSplashRadius >= 24 && VEHICLES.su57.missileSplashRadius >= 26);
  assert.ok(getWeaponBallistics('barrett').muzzleSpeed > getWeaponBallistics('ak47').muzzleSpeed);
  assert.ok(getWeaponBallistics('potato').gravity > 10);
});

test('sniper optical scope zoom levels across national snipers, stealth noise logic, and compass heading', () => {
  for (const sniperId of ['awm', 'barrett', 'svd', 'qbu88'] as const) {
    assert.equal(isSniperWeapon(sniperId), true);
    assert.equal(getScopeZoomSpec(sniperId, 0).isSniperOptic, true);
  }
  const s0 = getScopeZoomSpec('svd', 0);
  const s1 = getScopeZoomSpec('qbu88', 1);
  const s2 = getScopeZoomSpec('barrett', 2);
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

test('armor mitigation, limited weapon/mine reserves, and random supply nodes work correctly', () => {
  assert.equal(ARMOR_MAX, 100);

  // Infantry with 100 armor absorbs 65% of incoming damage on armor
  const hit1 = applyArmorDamageSplit(100, 100, 40, false);
  assert.equal(hit1.nextArmor, 74);
  assert.equal(hit1.nextHp, 86);

  // Exhausted armor spills remaining damage to HP
  const hit2 = applyArmorDamageSplit(100, 10, 40, false);
  assert.equal(hit2.nextArmor, 0);
  assert.equal(hit2.nextHp, 70);

  // In vehicle, personal armor is untouched
  const hitVeh = applyArmorDamageSplit(150, 80, 30, true);
  assert.equal(hitVeh.nextArmor, 80);
  assert.equal(hitVeh.nextHp, 120);

  // All weapons except potato start with limited starter rounds and 0 reserve until looted
  for (const wid of WEAPON_ORDER) {
    const initAmmo = getWeaponInitialAmmo(wid);
    const initRes = getWeaponInitialReserve(wid);
    const maxRes = getWeaponMaxReserve(wid);
    assert.ok(maxRes >= initRes, `${wid} max reserve should be >= initial reserve`);
    if (wid === 'potato') {
      assert.equal(initAmmo, 999);
      assert.equal(initRes, 999);
      assert.equal(maxRes, 999);
    } else if (wid === 'mine') {
      assert.equal(initAmmo, 1);
      assert.equal(initRes, 0);
      assert.equal(maxRes, 3);
    } else {
      assert.ok(initAmmo > 0 && initAmmo <= WEAPONS[wid].magSize);
      assert.equal(initRes, 0, `${wid} must start with 0 reserve bullets so players loot ammo on map`);
      assert.ok(maxRes > 0, `${wid} should refill reserve bullets from ammo packages`);
    }
  }

  // Supply drops cover 20+ distinct nodes around the map and pickRandomSupplyNode avoids occupied spots
  assert.ok(SUPPLY_DROP_NODES.length >= 20);
  const occupied = SUPPLY_DROP_NODES.slice(0, 6).map((n) => ({ x: n.x, z: n.z }));
  const picked = pickRandomSupplyNode(occupied);
  const collides = occupied.some((o) => Math.hypot(o.x - picked.x, o.z - picked.z) < 6);
  assert.equal(collides, false);
});

test('national special abilities assign 30-minute cooldown to USA, Russia, China, UK and 15m to Algeria', () => {
  assert.equal(COUNTRY_SPECIAL_COOLDOWN_MS, 30 * 60 * 1000);
  assert.equal(EVIL_EYES_COOLDOWN_MS, 15 * 60 * 1000);

  const usa = getCountrySpecialSpec('usa');
  const ru = getCountrySpecialSpec('russia');
  const cn = getCountrySpecialSpec('china');
  const uk = getCountrySpecialSpec('uk');
  const dz = getCountrySpecialSpec('algeria');

  assert.equal(usa.id, 'uav_f35');
  assert.equal(usa.cooldownMs, 1800000);
  assert.ok(USA_UAV_RADIUS >= 50 && USA_F35_STRIKE_DAMAGE >= 200);

  assert.equal(ru.id, 'sat_cruise');
  assert.equal(ru.cooldownMs, 1800000);
  assert.ok(RUSSIA_CRUISE_RADIUS >= 22 && RUSSIA_CRUISE_DAMAGE >= 240);

  assert.equal(cn.id, 'humanoid_fighter');
  assert.equal(cn.cooldownMs, 1800000);
  assert.ok(CHINA_HUMANOID_MAX_HP >= 200 && CHINA_HUMANOID_DURATION_MS >= 60000);

  assert.equal(uk.id, 'fpv_kamikaze');
  assert.equal(uk.cooldownMs, 1800000);
  assert.ok(UK_FPV_BLAST_DAMAGE >= 200 && UK_FPV_MAX_DURATION_MS >= 30000);

  assert.equal(dz.id, 'evil_eyes');
  assert.equal(dz.cooldownMs, 900000);
});





