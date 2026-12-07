import test from 'node:test';
import assert from 'node:assert/strict';
import {
  abbreviatePlayerName,
  ADMIN_VEHICLES,
  applyArmorDamageSplit,
  applyWwiiiNuclearHit,
  ARMOR_MAX,
  canUnlockWhitebox,
  canUseBlindFireCornerCamera,
  canWeaponBlindFirePeek,
  CHINA_ROBOT_DOG_DAMAGE,
  CHINA_ROBOT_DOG_DURATION_MS,
  CHINA_ROBOT_DOG_MAX_HP,
  computeBlastFalloff,
  computeVehicleCrushDamage,
  computeVehicleWeaponDamage,
  computeWeaponDamage,
  COUNTRY_SPECIAL_COOLDOWN_MS,
  createInitialPeekState,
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
  getPeekStanceSide,
  getScopeZoomSpec,
  getVehicleChaseCameraOffset,
  getWeaponBallistics,
  getWeaponInitialAmmo,
  getWeaponInitialReserve,
  getWeaponMaxReserve,
  isBlindFireStance,
  isGrenadeThrowable,
  isLethalHeadshotSniper,
  isMineArmed,
  isOperativeLoud,
  isPickupAllowedInWwiii,
  isSniperWeapon,
  isThirdPersonVehicle,
  isWeaponAllowedForCountry,
  MINE_ARMING_DELAY_MS,
  MINE_BLAST_RADIUS,
  normalizePeekStance,
  OTHER_SNIPER_DAMAGE,
  PEEK_DOUBLE_TAP_WINDOW_MS,
  resolvePeekSideFromCode,
  RUSSIA_CRUISE_DAMAGE,
  RUSSIA_CRUISE_RADIUS,
  sanitizePeekStanceForWeapon,
  SESSION_RULE_AGREEMENT,
  SNIPER_LETHAL_HEADSHOT_DAMAGE,
  stepPeekStateOnTap,
  AA_HOMING_SPEED,
  AA_HOMING_TURN_RATE_RAD,
  AA_PROXIMITY_FUZE_RADIUS,
  acquireAaTarget,
  canVehicleAerialRoll,
  canVehicleDeployFlares,
  canVehicleIndependentTurret,
  computeSu30BombReleaseVelocity,
  FLARE_COOLDOWN_MS,
  FLARE_DURATION_MS,
  HOMING_AA_WEAPONS,
  isAerialVehicle,
  isBomberVehicle,
  isHomingAaWeapon,
  normalizeVehicleId,
  stepAaHomingVelocity,
  stepWwiiiRadiationTick,
  SU30_BOMB_GRAVITY,
  applyPotatoHeal,
  canEatPotatoHeal,
  POTATO_EAT_COOLDOWN_MS,
  POTATO_HEAL_HP,
  UK_FPV_BLAST_DAMAGE,
  UK_FPV_MAX_DURATION_MS,
  USA_F35_STRIKE_DAMAGE,
  USA_UAV_RADIUS,
  VEHICLES,
  WEAPON_ORDER,
  WEAPONS,
  WWIII_NUKE_KILL_RADIUS,
  WWIII_RELEASE_TAG,
  WWIII_VERSION_LABEL,
} from './rules.ts';
import {
  AWM_SAMPLE_URL,
  BARRETT_SAMPLE_URL,
  computeRemoteVehicleAcousticMix,
  EVIL_EYES_FEMALE_VOICE_URL,
  EVIL_EYES_MALE_VOICE_URL,
  getEvilEyesVoiceSampleUrl,
  getVehicleAudibleRange,
  getWeaponAudioSampleSpec,
} from './audio.ts';
import {
  clampGroundToIslandShore,
  getIslandZoneInfo,
  getStructureColliders,
  groundHeightAt,
  isInsideUniversityClearZone,
  MILITARY_TRENCH_LINES,
  pickRandomSupplyNode,
  resolveEntityWorldCollision3D,
  resolvePlayerWorldCollision,
  SEA_LEVEL_Y,
  STRUCTURES,
  SUPPLY_DROP_NODES,
  UNIVERSITY_POS,
  WAR_DUGOUTS,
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

  // AWM & Barrett headshots = immediate death (even through full 100 armor)
  assert.equal(isLethalHeadshotSniper('awm'), true);
  assert.equal(isLethalHeadshotSniper('barrett'), true);
  assert.equal(isLethalHeadshotSniper('svd'), false);
  assert.equal(isLethalHeadshotSniper('qbu88'), false);

  const awmHeadDmg = computeWeaponDamage('awm', 'none', 80, true);
  const barrettHeadDmg = computeWeaponDamage('barrett', 'none', 80, true);
  assert.equal(awmHeadDmg, SNIPER_LETHAL_HEADSHOT_DAMAGE);
  assert.equal(barrettHeadDmg, SNIPER_LETHAL_HEADSHOT_DAMAGE);
  assert.equal(applyArmorDamageSplit(100, 100, awmHeadDmg, false).nextHp, 0);
  assert.equal(applyArmorDamageSplit(100, 100, barrettHeadDmg, false).nextHp, 0);

  // AWM & Barrett non-headshot body hits deal heavy damage without overshadowing headshots
  const awmBody = computeWeaponDamage('awm', 'none', 40, false);
  const barrettBody = computeWeaponDamage('barrett', 'none', 40, false);
  assert.ok(awmBody >= 80 && awmBody < 100);
  assert.ok(barrettBody >= 88 && barrettBody < 100);

  // Other snipers (SVD Dragunov, QBU-88) deal 75% damage (75 HP out of 100), not instant death
  assert.equal(computeWeaponDamage('svd', 'none', 40, false), OTHER_SNIPER_DAMAGE);
  assert.equal(computeWeaponDamage('svd', 'none', 40, true), OTHER_SNIPER_DAMAGE);
  assert.equal(computeWeaponDamage('qbu88', 'none', 40, false), OTHER_SNIPER_DAMAGE);
  assert.equal(computeWeaponDamage('qbu88', 'none', 40, true), OTHER_SNIPER_DAMAGE);
  assert.equal(OTHER_SNIPER_DAMAGE, 75);

  // RPGs are lethal (100%+) against humans on clean hits
  assert.ok(computeWeaponDamage('rpg', 'none', 25) >= 100);
  assert.ok(computeWeaponDamage('nlaw', 'none', 25) >= 100);
  assert.ok(computeWeaponDamage('pf89', 'none', 25) >= 100);

  // Barrett vs helicopter deals serious heavy anti-materiel damage
  const barrettVsHeli = computeWeaponDamage('barrett', 'hunter', 50);
  assert.ok(barrettVsHeli > 220);

  // Real MP3 sample routing for AWM and Barrett snipers
  assert.equal(getWeaponAudioSampleSpec('awm')?.url, AWM_SAMPLE_URL);
  assert.equal(AWM_SAMPLE_URL, '/assets/aistudio/awm_279cf047.mp3');
  assert.equal(getWeaponAudioSampleSpec('barrett')?.url, BARRETT_SAMPLE_URL);
  assert.equal(BARRETT_SAMPLE_URL, '/assets/aistudio/barell_52eda80a.mp3');
  assert.equal(getWeaponAudioSampleSpec('svd'), null);
  assert.equal(getWeaponAudioSampleSpec('ak47'), null);

  // Batata deals serious impact damage (58 base)
  assert.equal(WEAPONS.potato.damage, 58);
  assert.ok(computeWeaponDamage('potato', 'none', 10) >= 50);

  // Blast core kills inside 22% radius with 100% multiplier and scales strictly down with distance
  const centerBlast = computeBlastFalloff(2, 20);
  const midBlast = computeBlastFalloff(10, 20);
  const outerBlast = computeBlastFalloff(17, 20);
  assert.equal(centerBlast, 1.0);
  assert.ok(midBlast < centerBlast && midBlast > outerBlast);
  assert.ok(outerBlast >= 0.15);
  assert.equal(computeBlastFalloff(25, 20), 0);

  // RPG full hit kills 100% even through 100 armor
  assert.equal(applyArmorDamageSplit(100, 100, WEAPONS.rpg.damage, false).nextHp, 0);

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
  assert.equal(EVIL_EYES_MALE_VOICE_URL, '/assets/aistudio/m_2d6b2409.wav');
  assert.equal(EVIL_EYES_FEMALE_VOICE_URL, '/assets/aistudio/f_453f2c93.wav');
  assert.equal(getEvilEyesVoiceSampleUrl('male'), EVIL_EYES_MALE_VOICE_URL);
  assert.equal(getEvilEyesVoiceSampleUrl('female'), EVIL_EYES_FEMALE_VOICE_URL);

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
    { x: 73.7, z: -37.8 }, // EEDIS East doorway toward East Amphi
    { x: 65.5, z: -31 },
    { x: 44.2, z: -31 },
    { x: UNIVERSITY_POS.x - 10, z: -24 },
    { x: 14.5, z: -40.8 }, // NW cluster south doorway
    { x: 18.7, z: -28.0 }, // SW stepped wing east doorway
    { x: 26.0, z: -23.0 }, // PAIISE south doorway
    { x: 83.2, z: -35.0 }, // East Amphi lobby exit
    { x: 45.5, z: -12.5 }, // South retaining wall assault gate
  ];
  for (const wp of waypoints) {
    const res = resolvePlayerWorldCollision(wp.x, wp.z, 0.85, colliders);
    assert.ok(
      Math.hypot(res.x - wp.x, res.z - wp.z) < 0.05,
      `UDL doorway/path at (${wp.x}, ${wp.z}) should remain passable`
    );
  }

  const uniBoxes = BLACKBOX_CHALLENGES.filter((b) => b.landmarkType === 'university');
  assert.equal(uniBoxes.length, 1, 'Djillali Liabes University should contain only 1 Blackbox after island redistribution');
  for (const box of uniBoxes) {
    assert.ok(isInsideUniversityClearZone(box.x, box.z), `${box.codeName} must be inside University bounds`);
  }

  const clamped = resolvePlayerWorldCollision(500, 0, 0.5, colliders);
  const clampedInfo = getIslandZoneInfo(clamped.x, clamped.z);
  assert.ok(clampedInfo.dist <= clampedInfo.shoreR && groundHeightAt(clamped.x, clamped.z) >= SEA_LEVEL_Y + 0.2);
  assert.equal(typeof groundHeightAt(0, 0), 'number');
});

test('expanded island preserves inner arena, adds heavy corner forest, sandy beach, open sea (no swim), war dugouts, and unobstructed redistributed blackboxes', () => {
  const colliders = getStructureColliders();

  // 1. Inner arena untouched, while outer corners extend into heavy forest -> beach -> sea
  assert.equal(groundHeightAt(0, 14) > SEA_LEVEL_Y + 1.0, true);
  assert.equal(getIslandZoneInfo(140, 130).isHeavyForest, true);
  assert.equal(getIslandZoneInfo(152, 148).isBeach, true);
  assert.equal(getIslandZoneInfo(152, 148).isWater, false);
  assert.ok(groundHeightAt(260, 260) < SEA_LEVEL_Y - 2, 'Offshore corners must be deep sea below sea level');

  // 2. Players can walk onto sandy beach corners and are blocked cleanly at shoreline (cannot swim into water)
  const northShoreClamp = clampGroundToIslandShore(0, -450, 0.6);
  const cornerShoreClamp = clampGroundToIslandShore(300, 300, 0.6);
  assert.ok(groundHeightAt(northShoreClamp.x, northShoreClamp.z) >= SEA_LEVEL_Y + 0.25);
  assert.ok(getIslandZoneInfo(cornerShoreClamp.x, cornerShoreClamp.z).isBeach);
  assert.ok(Math.hypot(cornerShoreClamp.x, cornerShoreClamp.z) > 205, 'Corners must reach outer beach headlands (>205m)');

  // 3. War dugouts present in heavy forest & all 20 Blackboxes redistributed across landmarks and unobstructed
  assert.ok(WAR_DUGOUTS.length >= 6);
  const dugoutBoxes = BLACKBOX_CHALLENGES.filter((b) => b.landmarkType === 'dugout');
  const beachBoxes = BLACKBOX_CHALLENGES.filter((b) => b.landmarkType === 'beach');
  assert.ok(dugoutBoxes.length >= 3, 'At least 3 Blackboxes must be placed inside war dugouts');
  assert.ok(beachBoxes.length >= 2, 'At least 2 Blackboxes must be placed on beach corners');

  for (const box of BLACKBOX_CHALLENGES) {
    assert.ok(groundHeightAt(box.x, box.z) >= SEA_LEVEL_Y + 0.3, `${box.codeName} must be on dry land`);
    const res = resolvePlayerWorldCollision(box.x, box.z, 0.45, colliders, groundHeightAt(box.x, box.z));
    assert.ok(
      Math.hypot(res.x - box.x, res.z - box.z) < 0.05,
      `${box.codeName} at (${box.x}, ${box.z}) must not be blocked by trees/walls/props`
    );
  }
});

test('all walls, roofs, ruins, bunkers, trees, and war dugouts enforce 100% solid collision for players, drones, and aircraft', () => {
  const colliders = getStructureColliders();

  // Watchtower legs / ruin pillars block ground players instead of being transparent
  const ruinNorth = STRUCTURES.find((s) => s.id === 'ruin_north')!;
  const legHit = resolvePlayerWorldCollision(ruinNorth.x - 2.2, ruinNorth.z - 2.2, 0.7, colliders);
  assert.ok(
    Math.hypot(legHit.x - (ruinNorth.x - 2.2), legHit.z - (ruinNorth.z - 2.2)) > 0.25,
    'Ruin watchtower pillar must block infantry cleanly'
  );

  // Flying drones/helicopters colliding horizontally with EEDIS / UDL library wall are pushed out & cannot phase through walls
  const udlWallY = groundHeightAt(40, -45) + 2.5;
  const droneWallHit = resolveEntityWorldCollision3D({
    x: 40,
    y: udlWallY,
    z: -45.05,
    prevY: udlWallY,
    vx: 0,
    vy: 0,
    vz: 15,
    radius: 1.3,
    minYOffset: -0.5,
    maxYOffset: 0.7,
    colliders,
    allowWater: true,
  });
  assert.equal(droneWallHit.collided, true, 'Drones must collide solidly with building walls instead of phasing through');
  assert.ok(Math.abs(droneWallHit.z - -45.05) > 0.5, 'Drone must be displaced outside wall geometry');

  // Jets flying well ABOVE building rooftops must fly over unobstructed without false horizontal collision
  const highAltHit = resolveEntityWorldCollision3D({
    x: 40,
    y: udlWallY + 26,
    z: -40,
    prevY: udlWallY + 26,
    vx: 0,
    vy: 0,
    vz: -50,
    radius: 3.2,
    minYOffset: -1.0,
    maxYOffset: 1.6,
    colliders,
    allowWater: true,
  });
  assert.equal(highAltHit.collided, false, 'Aircraft flying high above rooftops must pass cleanly over structures');
});

test('inland terrain has zero lakes or rivers and converts former lake/river basins into solid walkable military trenches', () => {
  const colliders = getStructureColliders();

  // 1. Scan entire island interior: zero inland lakes or rivers anywhere inside shore margin
  for (let x = -220; x <= 220; x += 4) {
    for (let z = -220; z <= 220; z += 4) {
      const zone = getIslandZoneInfo(x, z);
      if (zone.dToShore > 2.5) {
        assert.ok(
          groundHeightAt(x, z) > SEA_LEVEL_Y + 0.05,
          `Inland point (${x}, ${z}) must remain dry above sea level (no lakes or rivers)`
        );
      }
    }
  }

  // 2. Former lake/river basins now hold fortified military trench networks
  assert.ok(MILITARY_TRENCH_LINES.length >= 16, 'Military trench networks must span former lake/river zones');
  for (const tr of MILITARY_TRENCH_LINES) {
    const ty = groundHeightAt(tr.x, tr.z);
    // Soldiers walk cleanly down the center duckboard corridor (even under overhead splinter canopies)
    const walkRes = resolvePlayerWorldCollision(tr.x, tr.z, 0.55, colliders, ty);
    assert.ok(
      Math.hypot(walkRes.x - tr.x, walkRes.z - tr.z) < 0.05,
      `Trench corridor ${tr.id} center must be freely walkable`
    );

    // Front sandbag firing parapet (+Z local at 1.45m) blocks infantry solidly
    const sinY = Math.sin(tr.yaw);
    const cosY = Math.cos(tr.yaw);
    const frontWallX = tr.x + 1.45 * sinY;
    const frontWallZ = tr.z + 1.45 * cosY;
    const wallHit = resolvePlayerWorldCollision(frontWallX, frontWallZ, 0.5, colliders, ty);
    assert.ok(
      Math.hypot(wallHit.x - frontWallX, wallHit.z - frontWallZ) > 0.25,
      `Trench ${tr.id} front sandbag parapet must block soldiers solidly`
    );

    // Armored trench splinter canopy roof blocks aerial drones from diving through
    if (tr.hasCanopy) {
      const roofHit = resolveEntityWorldCollision3D({
        x: tr.x,
        y: ty + 2.7,
        z: tr.z,
        prevY: ty + 4.5,
        vx: 0,
        vy: -5,
        vz: 0,
        radius: 0.7,
        minYOffset: -0.35,
        maxYOffset: 0.35,
        colliders,
        allowWater: true,
      });
      assert.equal(roofHit.collided, true, `Trench ${tr.id} canopy roof must solidly deflect drones`);
    }
  }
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
    } else if (isGrenadeThrowable(wid)) {
      assert.equal(WEAPONS[wid].magSize, 2, `${wid} capacity is strictly 2`);
      assert.equal(initAmmo, 2, `${wid} spawns with 2 grenades`);
      assert.equal(initRes, 0);
      assert.equal(maxRes, 0, `${wid} has 0 extra reserve beyond 2 held`);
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

test('tactical peek (Q/E & AZERTY A/E), double-tap blind fire (QQ/EE), and USA/Russia weapon corner camera', () => {
  assert.equal(resolvePeekSideFromCode('KeyQ'), 'left');
  assert.equal(resolvePeekSideFromCode('KeyE'), 'right');
  assert.equal(resolvePeekSideFromCode('KeyW'), null);

  let s = createInitialPeekState();
  assert.equal(s.stance, 'none');

  // Single tap Q/A -> peek_left; slow second tap -> back to center
  s = stepPeekStateOnTap(s, 'left', 1000);
  assert.equal(s.stance, 'peek_left');
  assert.equal(getPeekStanceSide(s.stance), -1);
  assert.equal(isBlindFireStance(s.stance), false);

  s = stepPeekStateOnTap(s, 'left', 1600);
  assert.equal(s.stance, 'none');

  // Rapid double-tap QQ -> enters blind_left (arms out around cover, no body peek)
  s = stepPeekStateOnTap(s, 'left', 2000);
  assert.equal(s.stance, 'peek_left');
  s = stepPeekStateOnTap(s, 'left', 2180);
  assert.equal(s.stance, 'blind_left');
  assert.equal(isBlindFireStance(s.stance), true);
  assert.equal(getPeekStanceSide(s.stance), -1);

  // Single slow tap while blind-firing does NOT accidentally drop cover; QQ double-tap leaves cleanly
  s = stepPeekStateOnTap(s, 'left', 3000);
  assert.equal(s.stance, 'blind_left');
  s = stepPeekStateOnTap(s, 'left', 3900);
  assert.equal(s.stance, 'blind_left');
  s = stepPeekStateOnTap(s, 'left', 4080);
  assert.equal(s.stance, 'none');

  // Rapid double-tap EE -> enters blind_right, then EE exits to none
  s = stepPeekStateOnTap(s, 'right', 5000);
  assert.equal(s.stance, 'peek_right');
  s = stepPeekStateOnTap(s, 'right', 5150);
  assert.equal(s.stance, 'blind_right');
  assert.equal(getPeekStanceSide(s.stance), 1);
  s = stepPeekStateOnTap(s, 'right', 6000);
  s = stepPeekStateOnTap(s, 'right', 6150);
  assert.equal(s.stance, 'none');

  // Weapon-mounted corner camera square is EXCLUSIVE to USA & Russia during blind fire
  assert.equal(canUseBlindFireCornerCamera('usa', 'blind_left'), true);
  assert.equal(canUseBlindFireCornerCamera('usa', 'blind_right'), true);
  assert.equal(canUseBlindFireCornerCamera('russia', 'blind_left'), true);
  assert.equal(canUseBlindFireCornerCamera('russia', 'blind_right'), true);
  assert.equal(canUseBlindFireCornerCamera('usa', 'peek_left'), false);
  assert.equal(canUseBlindFireCornerCamera('russia', 'none'), false);
  assert.equal(canUseBlindFireCornerCamera('china', 'blind_left'), false);
  assert.equal(canUseBlindFireCornerCamera('algeria', 'blind_right'), false);
  assert.equal(canUseBlindFireCornerCamera('uk', 'blind_left'), false);

  assert.equal(normalizePeekStance('blind_left'), 'blind_left');
  assert.equal(normalizePeekStance('invalid'), 'none');

  // Heavy weapons (snipers, RPGs, Igla/AA equivalents, mines, potato) CANNOT double-peek blind-fire,
  // whereas rifles and shotguns CAN double-peek, and ALL weapons can single-peek.
  for (const rifleOrShotgun of [
    'ak47',
    'ak74m',
    'saiga12',
    'm4',
    'm16',
    'scar',
    'm1014',
    'qbz95',
    'qbz191',
    'qbs09',
    'l85a3',
    'l119a2',
    'l128a1',
    'shotgun',
  ] as const) {
    assert.equal(canWeaponBlindFirePeek(rifleOrShotgun), true);
    assert.equal(sanitizePeekStanceForWeapon('blind_left', rifleOrShotgun), 'blind_left');
    assert.equal(sanitizePeekStanceForWeapon('peek_left', rifleOrShotgun), 'peek_left');
  }

  for (const heavyWeapon of [
    'svd',
    'barrett',
    'qbu88',
    'awm',
    'rpg',
    'pf89',
    'nlaw',
    'igla',
    'aa',
    'qw2',
    'starstreak',
    'mine',
    'potato',
  ] as const) {
    assert.equal(canWeaponBlindFirePeek(heavyWeapon), false);
    assert.equal(sanitizePeekStanceForWeapon('blind_left', heavyWeapon), 'none');
    assert.equal(sanitizePeekStanceForWeapon('blind_right', heavyWeapon), 'none');
    assert.equal(sanitizePeekStanceForWeapon('peek_left', heavyWeapon), 'peek_left');
    assert.equal(sanitizePeekStanceForWeapon('peek_right', heavyWeapon), 'peek_right');
  }

  // Rapid QQ while holding a heavy weapon (allowBlindFire = false) peeks left on 1st tap then returns to center, never entering blind_left
  let heavyPeek = createInitialPeekState();
  heavyPeek = stepPeekStateOnTap(heavyPeek, 'left', 1000, PEEK_DOUBLE_TAP_WINDOW_MS, false);
  assert.equal(heavyPeek.stance, 'peek_left');
  heavyPeek = stepPeekStateOnTap(heavyPeek, 'left', 1120, PEEK_DOUBLE_TAP_WINDOW_MS, false);
  assert.equal(heavyPeek.stance, 'none');
});

test('WWIII v1.2.0: T-90 Panzer, Russian Nuclear Handler, crush scaling, 50% corner hit, and -1 radiation drain', () => {
  assert.equal(WWIII_VERSION_LABEL, '1.2.0');
  assert.equal(WWIII_RELEASE_TAG, 'WWIII');
  assert.ok(ADMIN_VEHICLES.includes('t90'));
  assert.ok(ADMIN_VEHICLES.includes('nuclear_truck'));

  // T-90 Panzer specs & 100% lethal direct hit + full shell kill
  assert.equal(VEHICLES.t90.category, 'ground');
  assert.ok(VEHICLES.t90.maxHp >= 800);
  assert.ok(VEHICLES.t90.missileDamage >= 240);
  assert.equal(applyArmorDamageSplit(100, 100, computeVehicleWeaponDamage('t90', true, 'none'), false).nextHp, 0);
  const t90Crush = computeVehicleCrushDamage('t90', 3.5, 0.5);
  assert.equal(applyArmorDamageSplit(100, 100, t90Crush, false).nextHp, 0, 'T-90 direct hit must deal 100% lethal damage');

  // Nuclear truck crush scales proportionally from grazing brush to full center crush
  const lightCrush = computeVehicleCrushDamage('nuclear_truck', 2.0, 0.25);
  const fullCrush = computeVehicleCrushDamage('nuclear_truck', 12.0, 1.0);
  assert.ok(lightCrush > 0 && lightCrush < 100);
  assert.equal(applyArmorDamageSplit(100, 100, fullCrush, false).nextHp, 0, 'Nuclear truck direct crush kills 100%');

  // WWIII nuclear strike kills nearby operatives immediately and deals 50% hit in corners
  const nearBlast = applyWwiiiNuclearHit(100, 100, 35, WWIII_NUKE_KILL_RADIUS);
  assert.equal(nearBlast.killedImmediately, true);
  assert.equal(nearBlast.nextHp, 0);

  const cornerBlast = applyWwiiiNuclearHit(100, 80, 140, WWIII_NUKE_KILL_RADIUS);
  assert.equal(cornerBlast.killedImmediately, false);
  assert.equal(cornerBlast.nextHp, 50);
  assert.equal(cornerBlast.nextArmor, 40);

  // Radiation decrements score starting to -1 and drains HP until death
  const r1 = stepWwiiiRadiationTick(50, 0, true);
  assert.equal(r1.nextScore, -1);
  assert.ok(r1.nextHp < 50 && !r1.diedFromRadiation);

  const rFinal = stepWwiiiRadiationTick(4, -5, true);
  assert.equal(rFinal.nextHp, 0);
  assert.equal(rFinal.nextScore, -6);
  assert.equal(rFinal.diedFromRadiation, true);

  // Only ammo pickups exist in WWIII
  assert.equal(isPickupAllowedInWwiii('ammo'), true);
  assert.equal(isPickupAllowedInWwiii('medkit'), false);
  assert.equal(isPickupAllowedInWwiii('armor'), false);
  assert.equal(isPickupAllowedInWwiii('campfire'), false);
});

test('remote vehicle spatial acoustics model approach, nearby roar, fade out, stereo direction, and Doppler shift', () => {
  assert.equal(getVehicleAudibleRange('none'), 0);
  assert.ok(getVehicleAudibleRange('f35') > getVehicleAudibleRange('hunter'));
  assert.ok(getVehicleAudibleRange('hunter') > getVehicleAudibleRange('kamikaze_drone'));
  assert.ok(getVehicleAudibleRange('kamikaze_drone') >= 150);

  const listener = { x: 0, y: 1.7, z: 0, yaw: 0 }; // facing North (-Z), Right is +X

  // Distance falloff + air-absorption opening as a kamikaze drone approaches, gets close, and flies past range
  const droneNear = computeRemoteVehicleAcousticMix(listener, {
    id: 'd1',
    vehicleId: 'kamikaze_drone',
    x: 8,
    y: 4,
    z: -4,
    vx: -20,
    vy: 0,
    vz: 0,
  });
  const droneMid = computeRemoteVehicleAcousticMix(listener, {
    id: 'd1',
    vehicleId: 'kamikaze_drone',
    x: 55,
    y: 12,
    z: 0,
    vx: -20,
    vy: 0,
    vz: 0,
  });
  const droneFar = computeRemoteVehicleAcousticMix(listener, {
    id: 'd1',
    vehicleId: 'kamikaze_drone',
    x: 130,
    y: 15,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
  });
  const droneOutOfRange = computeRemoteVehicleAcousticMix(listener, {
    id: 'd1',
    vehicleId: 'kamikaze_drone',
    x: 200,
    y: 15,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
  });

  assert.ok(droneNear.gain > droneMid.gain && droneMid.gain > droneFar.gain && droneFar.gain > 0);
  assert.equal(droneOutOfRange.gain, 0);
  assert.ok(droneNear.airLowpassHz > droneMid.airLowpassHz && droneMid.airLowpassHz > droneFar.airLowpassHz);

  // Stereo pan matches listener heading (+X is right, -X is left, straight ahead is centered)
  const rightChopper = computeRemoteVehicleAcousticMix(listener, {
    id: 'heli',
    vehicleId: 'hunter',
    x: 35,
    y: 12,
    z: 0,
  });
  const leftChopper = computeRemoteVehicleAcousticMix(listener, {
    id: 'heli',
    vehicleId: 'hunter',
    x: -35,
    y: 12,
    z: 0,
  });
  const aheadChopper = computeRemoteVehicleAcousticMix(listener, {
    id: 'heli',
    vehicleId: 'hunter',
    x: 0,
    y: 12,
    z: -35,
  });
  assert.ok(rightChopper.pan > 0.75);
  assert.ok(leftChopper.pan < -0.75);
  assert.ok(Math.abs(aheadChopper.pan) < 0.05);

  // Doppler pitch raises on approach and drops when going away
  const jetIncoming = computeRemoteVehicleAcousticMix(listener, {
    id: 'jet1',
    vehicleId: 'f35',
    x: 0,
    y: 25,
    z: -80,
    vx: 0,
    vy: 0,
    vz: 65,
    afterburner: true,
  });
  const jetLeaving = computeRemoteVehicleAcousticMix(listener, {
    id: 'jet1',
    vehicleId: 'f35',
    x: 0,
    y: 25,
    z: -80,
    vx: 0,
    vy: 0,
    vz: -65,
    afterburner: true,
  });
  assert.ok(jetIncoming.dopplerRatio > 1.08);
  assert.ok(jetLeaving.dopplerRatio < 0.92);
});

test('AA weapons lock & track aircraft/drones, F-35/Su-57 deploy flares exclusively, and Su-30 drops gravity bombs', () => {
  // All 4 AA missiles are homing, while RPG/PF89/NLAW/rifles are not
  assert.deepEqual([...HOMING_AA_WEAPONS], ['igla', 'aa', 'qw2', 'starstreak']);
  for (const w of HOMING_AA_WEAPONS) {
    assert.equal(isHomingAaWeapon(w), true);
  }
  assert.equal(isHomingAaWeapon('rpg'), false);
  assert.equal(isHomingAaWeapon('pf89'), false);
  assert.equal(isHomingAaWeapon('nlaw'), false);
  assert.equal(isHomingAaWeapon('ak47'), false);

  // Aerial vehicle classification & exclusive F-35 / Su-57 flare capability
  assert.equal(isAerialVehicle('f35'), true);
  assert.equal(isAerialVehicle('su57'), true);
  assert.equal(isAerialVehicle('mig29'), true);
  assert.equal(isAerialVehicle('su30'), true);
  assert.equal(isAerialVehicle('hunter'), true);
  assert.equal(isAerialVehicle('armed_drone'), true);
  assert.equal(isAerialVehicle('kamikaze_drone'), true);
  assert.equal(isAerialVehicle('t90'), false);
  assert.equal(isAerialVehicle('kamikaze_car'), false);
  assert.equal(isAerialVehicle('nuclear_truck'), false);
  assert.equal(isAerialVehicle('none'), false);

  assert.equal(canVehicleDeployFlares('f35'), true);
  assert.equal(canVehicleDeployFlares('su57'), true);
  assert.equal(canVehicleDeployFlares('mig29'), false);
  assert.equal(canVehicleDeployFlares('su30'), false);
  assert.equal(canVehicleDeployFlares('hunter'), false);
  assert.equal(canVehicleDeployFlares('armed_drone'), false);
  assert.equal(canVehicleDeployFlares('kamikaze_drone'), false);
  assert.equal(canVehicleDeployFlares('t90'), false);
  assert.equal(canVehicleDeployFlares('none'), false);
  assert.ok(FLARE_DURATION_MS >= 2500 && FLARE_COOLDOWN_MS > FLARE_DURATION_MS);

  // Su-30 uses a gravity bomb bay instead of missiles
  assert.equal(isBomberVehicle('su30'), true);
  assert.equal(isBomberVehicle('f35'), false);
  assert.equal(isBomberVehicle('su57'), false);
  assert.equal(isBomberVehicle('mig29'), false);
  assert.equal(VEHICLES.su30.secondaryWeaponName, 'FAB-500 Gravity Bomb Bay');

  // Target acquisition ignores dead/ground entities and picks aligned aerial target
  const acquired = acquireAaTarget(
    { x: 0, y: 2, z: 0 },
    { dx: 0, dy: 0.35, dz: -1 },
    [
      { id: 'tank1', vehicleId: 't90', x: 0, y: 1, z: -40, alive: true },
      { id: 'deadJet', vehicleId: 'su30', x: 0, y: 40, z: -100, alive: false },
      { id: 'flanker', vehicleId: 'su30', x: 10, y: 44, z: -120, vx: 38, vy: 2, vz: -15, alive: true },
      { id: 'behindDrone', vehicleId: 'kamikaze_drone', x: 0, y: 22, z: 50, alive: true },
    ]
  );
  assert.equal(acquired?.id, 'flanker');

  // Multi-step homing pursuit catches maneuvering MiG-29 / Su-30 / drones with no flares
  for (const targetSpec of [
    { name: 'mig29', start: { x: 20, y: 55, z: -145 }, vel: { vx: 42, vy: 4, vz: 18 } },
    { name: 'kamikaze_drone', start: { x: -15, y: 28, z: -95 }, vel: { vx: -22, vy: -3, vz: 16 } },
  ]) {
    let px = 0;
    let py = 2;
    let pz = 0;
    let vx = 0;
    let vy = 40;
    let vz = -AA_HOMING_SPEED;
    let tx = targetSpec.start.x;
    let ty = targetSpec.start.y;
    let tz = targetSpec.start.z;
    let detonated = false;
    const dt = 1 / 60;
    for (let step = 0; step < 300; step++) {
      tx += targetSpec.vel.vx * dt;
      ty += targetSpec.vel.vy * dt;
      tz += targetSpec.vel.vz * dt;
      const g = stepAaHomingVelocity({
        px,
        py,
        pz,
        vx,
        vy,
        vz,
        tx,
        ty,
        tz,
        tvx: targetSpec.vel.vx,
        tvy: targetSpec.vel.vy,
        tvz: targetSpec.vel.vz,
        targetHasFlares: false,
        dt,
        speed: AA_HOMING_SPEED,
        turnRateRad: AA_HOMING_TURN_RATE_RAD,
        proximityRadius: AA_PROXIMITY_FUZE_RADIUS,
      });
      assert.equal(g.decoyed, false);
      if (g.proximityDetonate) {
        detonated = true;
        break;
      }
      vx = g.vx;
      vy = g.vy;
      vz = g.vz;
      px += vx * dt;
      py += vy * dt;
      pz += vz * dt;
    }
    assert.equal(detonated, true, `AA missile must catch ${targetSpec.name} with no flares`);
  }

  // F-35 / Su-57 flare deployment decoys the missile off course and avoids impact
  const decoyed = stepAaHomingVelocity({
    px: 0,
    py: 20,
    pz: -40,
    vx: 0,
    vy: 15,
    vz: -115,
    tx: 0,
    ty: 28,
    tz: -80,
    targetHasFlares: true,
    dt: 1 / 60,
  });
  assert.equal(decoyed.decoyed, true);
  assert.equal(decoyed.proximityDetonate, false);
  assert.ok(decoyed.vy < 0, 'Decoyed AA missile dives downward off aircraft heat');

  // Su-30 gravity bomb drops downward under SU30_BOMB_GRAVITY and hits the ground
  const rel = computeSu30BombReleaseVelocity(48, 3, -20, 0.9, -0.4);
  assert.ok(rel.vy < 0, 'Released Su-30 bomb starts descending immediately');
  let bx = 0;
  let by = 48;
  let bz = 0;
  let bvx = rel.vx;
  let bvy = rel.vy;
  let bvz = rel.vz;
  let hitGround = false;
  for (let s = 0; s < 300; s++) {
    const dt = 1 / 60;
    bvy -= SU30_BOMB_GRAVITY * dt;
    bx += bvx * dt;
    by += bvy * dt;
    bz += bvz * dt;
    if (by <= 0) {
      hitGround = true;
      break;
    }
  }
  assert.equal(hitGround, true);
  assert.ok(Math.hypot(bx, bz) > 20, 'Gravity bomb retains forward momentum while falling to ground');
});

test('Algerian soldiers can eat Batata potatoes to heal +2 HP per bite and respect eligibility & maxHp cap', () => {
  assert.equal(POTATO_HEAL_HP, 2);
  assert.ok(POTATO_EAT_COOLDOWN_MS >= 300);

  // Eligible: alive, unfrozen Algerian operative on foot holding Batata
  assert.equal(
    canEatPotatoHeal({ country: 'algeria', vehicleId: 'none', weaponId: 'potato', alive: true, frozen: false }),
    true
  );

  // Ineligible: other nations, non-potato weapons, inside vehicle, dead, or frozen
  assert.equal(
    canEatPotatoHeal({ country: 'usa', vehicleId: 'none', weaponId: 'potato', alive: true }),
    false
  );
  assert.equal(
    canEatPotatoHeal({ country: 'russia', vehicleId: 'none', weaponId: 'potato', alive: true }),
    false
  );
  assert.equal(
    canEatPotatoHeal({ country: 'algeria', vehicleId: 'none', weaponId: 'ak47', alive: true }),
    false
  );
  assert.equal(
    canEatPotatoHeal({ country: 'algeria', vehicleId: 't90', weaponId: 'potato', alive: true }),
    false
  );
  assert.equal(
    canEatPotatoHeal({ country: 'algeria', vehicleId: 'none', weaponId: 'potato', alive: false }),
    false
  );
  assert.equal(
    canEatPotatoHeal({ country: 'algeria', vehicleId: 'none', weaponId: 'potato', alive: true, frozen: true }),
    false
  );

  // Healing +2 HP per bite and clamping cleanly at maxHp
  const bite1 = applyPotatoHeal(60, 100);
  assert.deepEqual(bite1, { nextHp: 62, healed: 2 });
  const bite2 = applyPotatoHeal(bite1.nextHp, 100);
  assert.deepEqual(bite2, { nextHp: 64, healed: 2 });

  const nearCap = applyPotatoHeal(99, 100);
  assert.deepEqual(nearCap, { nextHp: 100, healed: 1 });

  const fullHp = applyPotatoHeal(100, 100);
  assert.deepEqual(fullHp, { nextHp: 100, healed: 0 });
});

test('AWM and Barrett headshots deliver direct armor-bypassing instant kill regardless of range', () => {
  for (const wid of ['awm', 'barrett'] as const) {
    assert.equal(isLethalHeadshotSniper(wid), true);
    const closeDmg = computeWeaponDamage(wid, 'none', 10, true);
    const farDmg = computeWeaponDamage(wid, 'none', 250, true);
    assert.equal(closeDmg, SNIPER_LETHAL_HEADSHOT_DAMAGE);
    assert.equal(farDmg, SNIPER_LETHAL_HEADSHOT_DAMAGE);

    // Full 100 HP + 100 Armor operative must die immediately on AWM/Barrett headshot
    const res = applyArmorDamageSplit(100, 100, farDmg, false, true);
    assert.equal(res.nextHp, 0, `${wid} headshot must bypass armor and kill directly`);
    assert.equal(res.hpDamage, SNIPER_LETHAL_HEADSHOT_DAMAGE);
  }
});

test('Algerian Gendarmerie 4x4 Mercedes G-Class is an Admin ground SUV with crisp weapons, ramming, and spatial audio', () => {
  assert.ok(ADMIN_VEHICLES.includes('gendarmerie_4x4'));
  const spec = VEHICLES.gendarmerie_4x4;
  assert.equal(spec.category, 'ground');
  assert.ok(spec.name.includes('Gendarmerie'));
  assert.ok(spec.maxHp >= 500);
  assert.ok(spec.maxSpeed > spec.cruiseSpeed);
  assert.equal(isAerialVehicle('gendarmerie_4x4'), false);
  assert.equal(canVehicleDeployFlares('gendarmerie_4x4'), false);
  assert.ok(getVehicleAudibleRange('gendarmerie_4x4') >= 140);

  // Driving at speed delivers controlled 4x4 impact damage, while parked does 0
  assert.equal(computeVehicleCrushDamage('gendarmerie_4x4', 0, 1), 0);
  assert.ok(computeVehicleCrushDamage('gendarmerie_4x4', 20, 1) >= 60);
});

test('all military forces carry 2 smoke grenades and 2 frag grenades alongside their weapons', () => {
  const countries = ['usa', 'china', 'russia', 'algeria', 'uk'] as const;
  for (const country of countries) {
    const arsenal = getCountryWeapons(country);
    assert.ok(arsenal.includes('smoke'), `${country} arsenal must include smoke grenade`);
    assert.ok(arsenal.includes('grenade'), `${country} arsenal must include frag grenade`);
    assert.equal(isWeaponAllowedForCountry(country, 'smoke'), true);
    assert.equal(isWeaponAllowedForCountry(country, 'grenade'), true);
  }
  assert.equal(getCountryWeapons('algeria').length, 10);
  assert.equal(getCountryWeapons('usa').length, 9);

  assert.equal(isGrenadeThrowable('smoke'), true);
  assert.equal(isGrenadeThrowable('grenade'), true);
  assert.equal(isGrenadeThrowable('ak47'), false);

  // Strictly 2 smoke and 2 grenade held alongside weapons (max reserve 0)
  assert.equal(getWeaponInitialAmmo('smoke'), 2);
  assert.equal(getWeaponInitialReserve('smoke'), 0);
  assert.equal(getWeaponMaxReserve('smoke'), 0);
  assert.equal(WEAPONS.smoke.magSize, 2);

  assert.equal(getWeaponInitialAmmo('grenade'), 2);
  assert.equal(getWeaponInitialReserve('grenade'), 0);
  assert.equal(getWeaponMaxReserve('grenade'), 0);
  assert.equal(WEAPONS.grenade.magSize, 2);

  // Smoke grenade provides tactical concealment with zero damage; frag grenade delivers lethal splash damage
  assert.equal(computeWeaponDamage('smoke', 'none', 0), 0);
  assert.equal(computeWeaponDamage('smoke', 't90', 0), 0);
  assert.ok(computeWeaponDamage('grenade', 'none', 0) >= 150);
  assert.ok(WEAPONS.grenade.splashRadius >= 9);
  assert.ok(WEAPONS.smoke.splashRadius >= 9);
});

test('F-35/Su-57 exclusive aerial roll, T-90 independent turret, and Hunter Attack Helicopter replacement', () => {
  assert.equal(canVehicleAerialRoll('f35'), true);
  assert.equal(canVehicleAerialRoll('su57'), true);
  assert.equal(canVehicleAerialRoll('mig29'), false);
  assert.equal(canVehicleAerialRoll('su30'), false);
  assert.equal(canVehicleAerialRoll('hunter'), false);
  assert.equal(canVehicleAerialRoll('t90'), false);

  assert.equal(canVehicleIndependentTurret('t90'), true);
  assert.equal(canVehicleIndependentTurret('gendarmerie_4x4'), false);
  assert.equal(canVehicleIndependentTurret('f35'), false);

  assert.equal(ADMIN_VEHICLES.includes('hunter'), true);
  assert.equal(normalizeVehicleId('blackhawk'), 'hunter');
  assert.equal(normalizeVehicleId('hunter'), 'hunter');
  assert.equal(normalizeVehicleId('unknown_id'), 'none');
  assert.equal(VEHICLES.hunter.name, 'Hunter Attack Helicopter');
  assert.equal(VEHICLES.hunter.category, 'helicopter');
  assert.ok(VEHICLES.hunter.maxHp >= 420);
});







