import test from 'node:test';
import assert from 'node:assert/strict';
import {
  abbreviatePlayerName,
  applyArmorDamageSplit,
  ARMOR_MAX,
  canUnlockWhitebox,
  CHINA_ROBOT_DOG_DAMAGE,
  CHINA_ROBOT_DOG_DURATION_MS,
  CHINA_ROBOT_DOG_MAX_HP,
  computeBlastFalloff,
  computeVehicleWeaponDamage,
  computeWeaponDamage,
  COUNTRY_SPECIAL_COOLDOWN_MS,
  doesEntityTriggerMine,
  EVIL_EYES_COOLDOWN_MS,
  EVIL_EYES_FREEZE_MS,
  formatFpsRate,
  formatPingRate,
  getCompassHeading,
  getCountryRespawnSpec,
  getCountrySpecialSpec,
  getCountryWeapons,
  getDefaultWeaponForCountry,
  getFpsStatusTone,
  getPingStatusTone,
  getScopeZoomSpec,
  getVehicleChaseCameraOffset,
  getWeaponBallistics,
  getWeaponInitialAmmo,
  getWeaponInitialReserve,
  getWeaponMaxReserve,
  isMineArmed,
  isOperativeLoud,
  isSniperWeapon,
  isThirdPersonVehicle,
  isWeaponAllowedForCountry,
  MINE_ARMING_DELAY_MS,
  MINE_BLAST_RADIUS,
  RUSSIA_CRUISE_DAMAGE,
  RUSSIA_CRUISE_RADIUS,
  SESSION_RULE_AGREEMENT,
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
  assert.equal(abbreviatePlayerName('Test .S'), 'Test .S');
  assert.equal(abbreviatePlayerName('  john   smith  '), 'John .S');
  assert.equal(abbreviatePlayerName('sara'), 'Sara');
  assert.equal(abbreviatePlayerName('', false), 'Operative');
  assert.equal(abbreviatePlayerName('   ', true), '');
});

test('realistic weapon damage, snipers/RPG lethality, Batata power, and blast falloff', () => {
  const aaVsJet = computeWeaponDamage('aa', 'mig29', 40);
  const aaVsHuman = computeWeaponDamage('aa', 'none', 40);
  assert.ok(aaVsJet > aaVsHuman * 2.5, 'Stinger AA should deal massive bonus damage to aircraft');

  // Snipers & RPGs are lethal (100%+) against humans on clean hits
  assert.ok(computeWeaponDamage('svd', 'none', 40) >= 95);
  assert.ok(computeWeaponDamage('awm', 'none', 40) >= 100);
  assert.ok(computeWeaponDamage('barrett', 'none', 40) >= 115);
  assert.ok(computeWeaponDamage('rpg', 'none', 25) >= 100);
  assert.ok(computeWeaponDamage('nlaw', 'none', 25) >= 100);
  assert.ok(computeWeaponDamage('pf89', 'none', 25) >= 100);

  // Barrett vs helicopter deals serious heavy damage
  const barrettVsHeli = computeWeaponDamage('barrett', 'blackhawk', 50);
  assert.ok(barrettVsHeli > 240);

  // Batata deals serious impact damage (58 base)
  assert.equal(WEAPONS.potato.damage, 58);
  assert.ok(computeWeaponDamage('potato', 'none', 10) >= 50);

  // Blast core kills inside 45% radius with 100% multiplier
  assert.equal(computeBlastFalloff(2, 20), 1.0);
  assert.ok(computeBlastFalloff(15, 20) >= 0.35);
  assert.equal(computeBlastFalloff(25, 20), 0);

  assert.ok(WEAPONS.ak47.damage > 0 && VEHICLES.su57.maxHp > VEHICLES.kamikaze_drone.maxHp);
});

test('country-specific arsenals isolate national weapons, 10s Evil Eyes, and country respawn rules', () => {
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

  assert.equal(EVIL_EYES_COOLDOWN_MS, 10 * 1000);
  assert.equal(EVIL_EYES_FREEZE_MS, 10 * 1000);

  assert.equal(getCountryRespawnSpec('usa').seconds, 60);
  assert.equal(getCountryRespawnSpec('russia').seconds, 60);
  assert.equal(getCountryRespawnSpec('uk').seconds, 60);
  assert.equal(getCountryRespawnSpec('china').seconds, 30);
  assert.equal(getCountryRespawnSpec('china').message, "they are 2 billion that's why you can respawn so fast");
  assert.equal(getCountryRespawnSpec('algeria').seconds, 10);
  assert.equal(getCountryRespawnSpec('algeria').message, 'because you love to make family and we raise kids a lot');
  assert.equal(
    SESSION_RULE_AGREEMENT,
    "you can't quit the game session until it ends, choosing your military force is only once per session game"
  );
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

  const waypoints = [
    { x: 45, z: -57 },
    { x: 45, z: -45 },
    { x: 53.7, z: -38.2 },
    { x: 57.3, z: -38.2 },
    { x: 65.5, z: -31 },
    { x: 44.2, z: -31 },
    { x: UNIVERSITY_POS.x - 10, z: -24 },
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

test('all admin vehicles differentiate cannons vs missiles, Su-57 200% electric-blue blast, MQ-9 light drone, and kamikaze 100% kill', () => {
  assert.equal(isThirdPersonVehicle('none'), false);
  for (const vid of ['f35', 'mig29', 'su30', 'su57', 'blackhawk', 'armed_drone', 'kamikaze_drone', 'kamikaze_car'] as const) {
    assert.equal(isThirdPersonVehicle(vid), true);
    const offset = getVehicleChaseCameraOffset(vid);
    assert.ok(offset.back > 3 && offset.up > 1, `${vid} should have positive chase camera offsets`);
    if (!VEHICLES[vid].isKamikaze) {
      assert.equal(VEHICLES[vid].splashRadius, 0, `${vid} primary cannon must not explode`);
      assert.ok(VEHICLES[vid].missileCapacity >= 2 && VEHICLES[vid].missileDamage > VEHICLES[vid].damage);
    } else {
      assert.ok(VEHICLES[vid].damage >= 200 && VEHICLES[vid].splashRadius >= 12);
    }
  }

  // F-35 & Black Hawk match NATO missiles & heavy cannons
  assert.equal(VEHICLES.blackhawk.ammoVisualStyle, 'nato');
  assert.equal(VEHICLES.f35.ammoVisualStyle, 'nato');
  assert.equal(VEHICLES.blackhawk.damage, VEHICLES.f35.damage);
  assert.equal(VEHICLES.blackhawk.missileDamage, VEHICLES.f35.missileDamage);

  // MiG-29 & Su-30 have Russian distinct visuals and match F-35/Black Hawk damage
  assert.equal(VEHICLES.mig29.ammoVisualStyle, 'russian');
  assert.equal(VEHICLES.su30.ammoVisualStyle, 'russian');
  assert.equal(VEHICLES.mig29.damage, VEHICLES.f35.damage);
  assert.equal(VEHICLES.su30.missileDamage, VEHICLES.f35.missileDamage);

  // Su-57 missiles are 200% heavy electric-blue blasts; cannons match heavy aircraft
  assert.equal(VEHICLES.su57.damage, VEHICLES.f35.damage);
  assert.equal(VEHICLES.su57.missileDamage, VEHICLES.f35.missileDamage * 2);
  assert.equal(VEHICLES.su57.explosionStyle, 'electric_blue');

  // MQ-9 Armed Drone shoots rifle-like rounds + light 50% explosions (52 dmg)
  assert.equal(VEHICLES.armed_drone.ammoVisualStyle, 'rifle');
  assert.equal(VEHICLES.armed_drone.damage, 28);
  assert.equal(VEHICLES.armed_drone.missileDamage, 52);

  assert.equal(computeVehicleWeaponDamage('su57', true, 'none'), 480);
  assert.equal(computeVehicleWeaponDamage('f35', false, 'none'), 58);

  assert.ok(getWeaponBallistics('barrett').muzzleSpeed > getWeaponBallistics('ak47').muzzleSpeed);
  assert.ok(getWeaponBallistics('potato').gravity > 10);
});

test('sniper optical scope zoom levels, stealth noise logic, and compass heading', () => {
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

  const hit1 = applyArmorDamageSplit(100, 100, 40, false);
  assert.equal(hit1.nextArmor, 74);
  assert.equal(hit1.nextHp, 86);

  const hit2 = applyArmorDamageSplit(100, 10, 40, false);
  assert.equal(hit2.nextArmor, 0);
  assert.equal(hit2.nextHp, 70);

  const hitVeh = applyArmorDamageSplit(150, 80, 30, true);
  assert.equal(hitVeh.nextArmor, 80);
  assert.equal(hitVeh.nextHp, 120);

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
      assert.equal(WEAPONS.mine.magSize, 1, 'Each player can hold strictly 1 mine per life');
      assert.equal(initAmmo, 1);
      assert.equal(initRes, 0);
      assert.equal(maxRes, 0, 'Mines cannot be refilled from ammo crates until respawn');
    } else {
      assert.ok(initAmmo > 0 && initAmmo <= WEAPONS[wid].magSize);
      assert.equal(initRes, 0, `${wid} must start with 0 reserve bullets so players loot ammo on map`);
      assert.ok(maxRes > 0, `${wid} should refill reserve bullets from ammo packages`);
    }
  }

  // Indiscriminate proximity mine arming + safe 2.25m placement clearance + 100% lethal kill through armor
  const placedAt = 10_000;
  const minePos = { x: 20, y: 1, z: 30, placedAt };
  assert.equal(isMineArmed(placedAt, placedAt + 500), false);
  assert.equal(isMineArmed(placedAt, placedAt + MINE_ARMING_DELAY_MS), true);
  assert.equal(
    doesEntityTriggerMine(minePos, { x: 20, y: 1, z: 32.25, alive: true, isVehicle: false }, placedAt + MINE_ARMING_DELAY_MS),
    false,
    'Placer standing still at placement clearance (2.25m) does not detonate prematurely'
  );
  assert.equal(
    doesEntityTriggerMine(
      minePos,
      { x: 20.5, y: 1, z: 30.2, alive: true, isVehicle: false },
      placedAt + MINE_ARMING_DELAY_MS
    ),
    true,
    'Armed mine triggers indiscriminately on any operative (including placer) passing through it'
  );
  const mineDmg = Math.round(
    computeWeaponDamage('mine', 'none', 0) * computeBlastFalloff(1.5, MINE_BLAST_RADIUS)
  );
  const fullArmorOutcome = applyArmorDamageSplit(100, 100, mineDmg, false);
  assert.equal(fullArmorOutcome.nextHp, 0, 'Stepping on a mine must kill 100% even through 100 armor');

  assert.ok(SUPPLY_DROP_NODES.length >= 20);
  const occupied = SUPPLY_DROP_NODES.slice(0, 6).map((n) => ({ x: n.x, z: n.z }));
  const picked = pickRandomSupplyNode(occupied);
  const collides = occupied.some((o) => Math.hypot(o.x - picked.x, o.z - picked.z) < 6);
  assert.equal(collides, false);
});

test('national special abilities assign 10-minute cooldown to USA, Russia, China, UK and 10s to Algeria', () => {
  assert.equal(COUNTRY_SPECIAL_COOLDOWN_MS, 10 * 60 * 1000);
  assert.equal(EVIL_EYES_COOLDOWN_MS, 10 * 1000);

  const usa = getCountrySpecialSpec('usa');
  const ru = getCountrySpecialSpec('russia');
  const cn = getCountrySpecialSpec('china');
  const uk = getCountrySpecialSpec('uk');
  const dz = getCountrySpecialSpec('algeria');

  assert.equal(usa.id, 'uav_f35');
  assert.equal(usa.cooldownMs, 600000);
  assert.ok(USA_UAV_RADIUS >= 50 && USA_F35_STRIKE_DAMAGE >= 200);

  assert.equal(ru.id, 'sat_cruise');
  assert.equal(ru.cooldownMs, 600000);
  assert.ok(RUSSIA_CRUISE_RADIUS >= 22 && RUSSIA_CRUISE_DAMAGE >= 240);

  assert.equal(cn.id, 'robot_dog');
  assert.equal(cn.cooldownMs, 600000);
  assert.ok(CHINA_ROBOT_DOG_MAX_HP >= 200 && CHINA_ROBOT_DOG_DURATION_MS >= 60000 && CHINA_ROBOT_DOG_DAMAGE >= 25);

  assert.equal(uk.id, 'fpv_kamikaze');
  assert.equal(uk.cooldownMs, 600000);
  assert.ok(UK_FPV_BLAST_DAMAGE >= 200 && UK_FPV_MAX_DURATION_MS >= 30000);

  assert.equal(dz.id, 'evil_eyes');
  assert.equal(dz.cooldownMs, 10000);
});

test('FPS and ping telemetry formatting and status thresholds behave cleanly', () => {
  assert.equal(formatFpsRate(0), '--');
  assert.equal(formatFpsRate(null), '--');
  assert.equal(formatFpsRate(59.6), '60');

  assert.equal(formatPingRate(null), '--');
  assert.equal(formatPingRate(-5), '--');
  assert.equal(formatPingRate(0.2), '1ms');
  assert.equal(formatPingRate(42.4), '42ms');

  assert.equal(getFpsStatusTone(0), 'neutral');
  assert.equal(getFpsStatusTone(60), 'good');
  assert.equal(getFpsStatusTone(38), 'warn');
  assert.equal(getFpsStatusTone(18), 'bad');

  assert.equal(getPingStatusTone(null), 'neutral');
  assert.equal(getPingStatusTone(24), 'good');
  assert.equal(getPingStatusTone(110), 'warn');
  assert.equal(getPingStatusTone(220), 'bad');
});

