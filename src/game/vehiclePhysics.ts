import { canVehicleAerialRoll, canVehicleIndependentTurret, VEHICLES } from './rules.ts';
import type { PeekStance, VehicleId } from './types.ts';
import { clampGroundToIslandShore, WORLD_AIRSPACE_RADIUS } from './worldLayout.ts';

export interface VehiclePhysicsState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  bankRoll: number;
  extraRoll: number;
  visualRoll: number;
  turretYaw: number;
  visualPitch: number;
  airspeed: number;
  throttle: number; // 0..1
  vx: number;
  vy: number;
  vz: number;
  wheelAngle: number;
  steerAngle: number;
  afterburner: boolean;
}

export interface VehicleControlInput {
  forwardIn: number; // W (+1) / S (-1)
  strafeIn: number; // D (+1) / A (-1)
  ascendIn: number; // Space (+1) / C or Ctrl (-1)
  boost: boolean; // Shift
  mouseTurnRate?: number; // Mouse X yaw velocity hint for realistic bank coupling
  peekMode?: PeekStance; // F-35 & Su-57 inverted flight / fast barrel-roll dribble
  turretSteerIn?: number; // T-90 independent turret traverse: -1 = left (Q/A), +1 = right (E)
  mouseTurretDelta?: number; // T-90 direct mouse horizontal turret slew delta
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

function wrapNearTarget(angle: number, target: number): number {
  const twoPi = Math.PI * 2;
  let diff = (angle - target) % twoPi;
  if (diff > Math.PI) diff -= twoPi;
  if (diff < -Math.PI) diff += twoPi;
  return target + diff;
}

export function createInitialVehicleState(vehicleId: VehicleId, x = 0, y = 24, z = 14, yaw = 0): VehiclePhysicsState {
  const spec = VEHICLES[vehicleId];
  const startSpeed = spec.category === 'jet' ? spec.cruiseSpeed : 0;
  return {
    x,
    y,
    z,
    yaw,
    pitch: 0,
    bankRoll: 0,
    extraRoll: 0,
    visualRoll: 0,
    turretYaw: 0,
    visualPitch: 0,
    airspeed: startSpeed,
    throttle: spec.category === 'jet' ? 0.55 : 0,
    vx: spec.category === 'jet' ? -Math.sin(yaw) * startSpeed : 0,
    vy: 0,
    vz: spec.category === 'jet' ? -Math.cos(yaw) * startSpeed : 0,
    wheelAngle: 0,
    steerAngle: 0,
    afterburner: false,
  };
}

export function stepVehiclePhysics(
  state: VehiclePhysicsState,
  vehicleId: VehicleId,
  input: VehicleControlInput,
  groundAt: (x: number, z: number) => number,
  dt: number
): void {
  const spec = VEHICLES[vehicleId];
  const ground = groundAt(state.x, state.z);

  if (spec.category === 'jet') {
    // 1. REAL FIXED-WING JET AERODYNAMICS
    // Cannot hover or reverse! Throttle controls target airspeed above stall speed.
    if (input.boost && input.forwardIn >= 0) {
      state.throttle = damp(state.throttle, 1.0, 3.2, dt);
      state.afterburner = true;
    } else if (input.forwardIn > 0) {
      state.throttle = damp(state.throttle, 0.92, 2.6, dt);
      state.afterburner = state.throttle > 0.84;
    } else if (input.forwardIn < 0) {
      state.throttle = damp(state.throttle, 0.0, 3.6, dt);
      state.afterburner = false;
    } else {
      state.throttle = damp(state.throttle, 0.48, 0.9, dt);
      state.afterburner = false;
    }

    // Energy management: diving adds kinetic speed, steep climbing bleeds speed slightly
    const gravityAccel = -Math.sin(state.pitch) * 18;
    const engineTarget = spec.minSpeed + (spec.maxSpeed - spec.minSpeed) * state.throttle;
    state.airspeed = clamp(
      damp(state.airspeed, engineTarget, 1.85, dt) + gravityAccel * dt,
      spec.minSpeed,
      spec.maxSpeed * 1.08
    );

    // Pitch authority (Space climbs / Ctrl/C dives) + natural nose drop near stall
    const pitchCmd = input.ascendIn * 1.35;
    state.pitch = clamp(state.pitch + pitchCmd * dt, -1.18, 1.18);

    // Soft automatic stall/terrain recovery pull-up if skimming terrain deck
    const minSafeAlt = ground + spec.minAltitude;
    if (state.y < minSafeAlt + 4.5 && state.pitch < 0.08) {
      state.pitch = damp(state.pitch, 0.22, 4.5, dt);
    }

    // Coordinated banking turns: A/D banks wings strongly and arcs the jet cleanly around the sky!
    // strafeIn > 0 is 'D' (right turn -> yaw decreases, right wing dips negative roll)
    const manualRollTarget = -input.strafeIn * 1.16; // up to ~66° bank angle
    const mouseYawFactor = clamp((input.mouseTurnRate || 0) * 0.45, -0.75, 0.75);
    const desiredRoll = clamp(manualRollTarget + mouseYawFactor, -1.22, 1.22);
    state.bankRoll = damp(state.bankRoll, desiredRoll, 4.6, dt);

    // Aerodynamic lift turn rate proportional to sin(bankRoll) — positive bankRoll turns left (+yaw)
    const speedRatio = clamp(state.airspeed / spec.cruiseSpeed, 0.75, 1.35);
    const bankTurnRate = Math.sin(state.bankRoll) * spec.turnRate * (1.25 / Math.sqrt(speedRatio));
    state.yaw += bankTurnRate * dt;

    // Gentle auto-turnback over surrounding sea perimeter so jets circle naturally back over the island
    const distFromCenter = Math.hypot(state.x, state.z);
    if (distFromCenter > WORLD_AIRSPACE_RADIUS - 30) {
      const toCenterYaw = Math.atan2(-(-state.x), -(-state.z)); // Three.js forward is (-sin(yaw), -cos(yaw))
      let diff = ((toCenterYaw - state.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (diff < -Math.PI) diff += Math.PI * 2;
      state.yaw += clamp(diff, -1.6, 1.6) * dt * 0.9;
      state.bankRoll = damp(state.bankRoll, clamp(diff * 0.7, -0.85, 0.85), 3.0, dt);
    }

    // Always advance strictly along the jet's 3D forward velocity vector (never backward!)
    const cosP = Math.cos(state.pitch);
    const fx = -Math.sin(state.yaw) * cosP;
    const fy = Math.sin(state.pitch);
    const fz = -Math.cos(state.yaw) * cosP;

    state.vx = fx * state.airspeed;
    state.vy = fy * state.airspeed;
    state.vz = fz * state.airspeed;

    state.x += state.vx * dt;
    state.y += state.vy * dt;
    state.z += state.vz * dt;
    const jetDist = Math.hypot(state.x, state.z);
    if (jetDist > WORLD_AIRSPACE_RADIUS) {
      state.x *= WORLD_AIRSPACE_RADIUS / jetDist;
      state.z *= WORLD_AIRSPACE_RADIUS / jetDist;
    }
    state.visualPitch = damp(state.visualPitch, state.pitch, 10, dt);

    // F-35 & Su-57 Exclusive: Q/A or E inverted upside-down roll + QQ/AA or EE fast aerial barrel-roll dribble
    const peekMode = input.peekMode ?? 'none';
    if (canVehicleAerialRoll(vehicleId)) {
      if (peekMode === 'blind_left') {
        state.extraRoll += 13.8 * dt;
      } else if (peekMode === 'blind_right') {
        state.extraRoll -= 13.8 * dt;
      } else if (peekMode === 'peek_left') {
        state.extraRoll = damp(wrapNearTarget(state.extraRoll, Math.PI), Math.PI, 10.5, dt);
      } else if (peekMode === 'peek_right') {
        state.extraRoll = damp(wrapNearTarget(state.extraRoll, -Math.PI), -Math.PI, 10.5, dt);
      } else {
        state.extraRoll = damp(wrapNearTarget(state.extraRoll, 0), 0, 10.5, dt);
      }
    } else {
      state.extraRoll = damp(wrapNearTarget(state.extraRoll, 0), 0, 12, dt);
    }
    state.visualRoll = state.bankRoll + state.extraRoll;
    state.turretYaw = 0;

    const nextGround = groundAt(state.x, state.z);
    state.y = clamp(state.y, nextGround + spec.minAltitude, nextGround + spec.maxAltitude);
    return;
  }

  if (spec.category === 'helicopter') {
    // 2. ROTORCRAFT HELICOPTER PHYSICS (Hunter Attack Helicopter)
    // Cyclic tilt (pitch forward/back, roll left/right) + collective lift (Space / C) with inertial momentum
    const cosY = Math.cos(state.yaw);
    const sinY = Math.sin(state.yaw);
    const fwdX = -sinY;
    const fwdZ = -cosY;
    const rightX = cosY;
    const rightZ = -sinY;

    const maxSpd = input.boost ? spec.maxSpeed : spec.cruiseSpeed + 5;
    const accelRate = 24;
    const targetVx = (fwdX * input.forwardIn + rightX * input.strafeIn) * maxSpd;
    const targetVz = (fwdZ * input.forwardIn + rightZ * input.strafeIn) * maxSpd;

    state.vx = damp(state.vx, targetVx, 2.2, dt);
    state.vz = damp(state.vz, targetVz, 2.2, dt);
    state.vy = damp(state.vy, input.ascendIn * 13.5, 3.6, dt);

    // Rudder/tail-rotor turn if A/D held lightly vs cyclic strafe; plus momentum tilt
    const forwardVelProj = state.vx * fwdX + state.vz * fwdZ;
    const rightVelProj = state.vx * rightX + state.vz * rightZ;

    state.x += state.vx * dt;
    state.z += state.vz * dt;
    state.y += state.vy * dt;

    // Helicopter pitches nose DOWN (-X rot) when flying forward!
    const targetPitchTilt = clamp(-forwardVelProj * 0.017 + state.pitch * 0.35, -0.45, 0.45);
    const targetRollTilt = clamp(-rightVelProj * 0.022 - (input.mouseTurnRate || 0) * 0.25, -0.48, 0.48);
    state.visualPitch = damp(state.visualPitch, targetPitchTilt, 6.5, dt);
    state.bankRoll = damp(state.bankRoll, targetRollTilt, 6.5, dt);
    state.extraRoll = 0;
    state.visualRoll = state.bankRoll;
    state.turretYaw = 0;
    state.airspeed = Math.hypot(state.vx, state.vy, state.vz);
    state.throttle = clamp(0.45 + (state.airspeed / Math.max(1, spec.maxSpeed)) * 0.45 + Math.max(0, input.ascendIn) * 0.25, 0.3, 1.0);
    state.afterburner = input.boost && state.airspeed > 14;

    const nextGround = groundAt(state.x, state.z);
    state.y = clamp(state.y, nextGround + spec.minAltitude, nextGround + spec.maxAltitude);
    const heliAirLim = 265;
    const r = Math.hypot(state.x, state.z);
    if (r > heliAirLim) {
      state.x *= heliAirLim / r;
      state.z *= heliAirLim / r;
    }
    void accelRate;
    return;
  }

  if (spec.category === 'drone') {
    // 3. TACTICAL DRONE PHYSICS (MQ-9 Armed UAV / FPV Kamikaze Quad)
    // Agile 6-DOF hover + forward/backward + strafe flight with snappy aerodynamic tilt
    const cosP = Math.cos(state.pitch);
    const fx = -Math.sin(state.yaw) * cosP;
    const fy = Math.sin(state.pitch);
    const fz = -Math.cos(state.yaw) * cosP;
    const rightX = Math.cos(state.yaw);
    const rightZ = -Math.sin(state.yaw);

    const topSpd = input.boost ? spec.maxSpeed : spec.speed;
    const desVx = (fx * input.forwardIn + rightX * input.strafeIn) * topSpd;
    const desVz = (fz * input.forwardIn + rightZ * input.strafeIn) * topSpd;
    const desVy = fy * input.forwardIn * topSpd + input.ascendIn * 15;

    state.vx = damp(state.vx, desVx, 5.2, dt);
    state.vy = damp(state.vy, desVy, 5.2, dt);
    state.vz = damp(state.vz, desVz, 5.2, dt);

    state.x += state.vx * dt;
    state.y += state.vy * dt;
    state.z += state.vz * dt;

    const fwdProj = state.vx * -Math.sin(state.yaw) + state.vz * -Math.cos(state.yaw);
    const rightProj = state.vx * rightX + state.vz * rightZ;
    state.visualPitch = damp(state.visualPitch, clamp(state.pitch * 0.6 - fwdProj * 0.015, -0.6, 0.6), 9, dt);
    state.bankRoll = damp(state.bankRoll, clamp(-rightProj * 0.025, -0.58, 0.58), 9, dt);
    state.extraRoll = 0;
    state.visualRoll = state.bankRoll;
    state.turretYaw = 0;
    state.airspeed = Math.hypot(state.vx, state.vy, state.vz);
    state.throttle = clamp(0.35 + (state.airspeed / Math.max(1, spec.maxSpeed)) * 0.65, 0.25, 1.0);
    state.afterburner = input.boost;

    const nextGround = groundAt(state.x, state.z);
    state.y = clamp(state.y, nextGround + spec.minAltitude, nextGround + spec.maxAltitude);
    const droneAirLim = 255;
    const r = Math.hypot(state.x, state.z);
    if (r > droneAirLim) {
      state.x *= droneAirLim / r;
      state.z *= droneAirLim / r;
    }
    return;
  }

  // 4. GROUND WHEELED / TRACKED VEHICLE PHYSICS (Kamikaze RC Bot, T-90 Panzer, Nuclear Handler, Gendarmerie 4x4)
  const isTank = vehicleId === 't90';
  const isNukeTruck = vehicleId === 'nuclear_truck';
  const isGendarmerie = vehicleId === 'gendarmerie_4x4';
  const targetSpd =
    input.forwardIn > 0
      ? (input.boost ? spec.maxSpeed : spec.cruiseSpeed) * input.forwardIn
      : input.forwardIn < 0
      ? spec.minSpeed * Math.abs(input.forwardIn)
      : 0;

  const accelLambda = isNukeTruck
    ? input.forwardIn !== 0
      ? 2.2
      : 2.0
    : isTank
    ? input.forwardIn !== 0
      ? 3.1
      : 2.8
    : isGendarmerie
    ? input.forwardIn !== 0
      ? 4.3
      : 3.6
    : input.forwardIn !== 0
    ? 4.4
    : 3.2;
  state.airspeed = damp(state.airspeed, targetSpd, accelLambda, dt);

  // Real wheeled / tracked steering: A/D steers wheels/tracks and turns chassis cleanly
  const targetSteer = -input.strafeIn * (isNukeTruck ? 0.36 : isTank ? 0.28 : isGendarmerie ? 0.48 : 0.55);
  state.steerAngle = damp(state.steerAngle, targetSteer, isNukeTruck ? 6 : 10, dt);

  const steerDirection = state.airspeed >= -0.2 ? 1 : -1;
  const minTurn = isTank ? 0.65 : isNukeTruck ? 0.22 : isGendarmerie ? 0.28 : 0.38; // Tanks can pivot-turn in place
  const speedTurnAuthority = Math.max(minTurn, Math.min(1, Math.abs(state.airspeed) / 8));
  state.yaw += -input.strafeIn * spec.turnRate * speedTurnAuthority * steerDirection * dt;

  // T-90 Independent Turret Traverse: Q/A & E peeking or mouse X slews ONLY turret head without turning the tank hull!
  if (canVehicleIndependentTurret(vehicleId)) {
    const turretRate = 2.15;
    state.turretYaw += -(input.turretSteerIn || 0) * turretRate * dt + (input.mouseTurretDelta || 0);
  } else {
    state.turretYaw = 0;
  }

  const fx = -Math.sin(state.yaw);
  const fz = -Math.cos(state.yaw);
  state.vx = fx * state.airspeed;
  state.vz = fz * state.airspeed;

  state.x += state.vx * dt;
  state.z += state.vz * dt;
  const wheelRadius = isNukeTruck ? 0.72 : isTank ? 0.48 : isGendarmerie ? 0.42 : 0.22;
  state.wheelAngle += (state.airspeed / wheelRadius) * dt;

  // Keep ground vehicles on dry island / beach shoreline (cannot drive into deep ocean water)
  const footprintR = isNukeTruck ? 2.6 : isTank ? 2.35 : isGendarmerie ? 1.65 : 0.72;
  const clamped = clampGroundToIslandShore(state.x, state.z, footprintR);
  state.x = clamped.x;
  state.z = clamped.z;

  // Compute terrain slope pitch & roll alignment over vehicle footprint
  const halfLen = isNukeTruck ? 4.4 : isTank ? 2.6 : isGendarmerie ? 2.15 : 0.7;
  const halfWid = isNukeTruck ? 1.45 : isTank ? 1.45 : isGendarmerie ? 1.0 : 0.55;
  const gCenter = groundAt(state.x, state.z);
  const gAhead = groundAt(state.x + fx * halfLen, state.z + fz * halfLen);
  const gRight = groundAt(state.x + Math.cos(state.yaw) * halfWid, state.z - Math.sin(state.yaw) * halfWid);
  state.y = gCenter;
  state.vy = 0;
  state.visualPitch = damp(state.visualPitch, clamp(Math.atan2(gAhead - gCenter, halfLen), -0.42, 0.42), 10, dt);
  state.bankRoll = damp(state.bankRoll, clamp(-Math.atan2(gRight - gCenter, halfWid), -0.35, 0.35), 10, dt);
  state.extraRoll = 0;
  state.visualRoll = state.bankRoll;
  state.throttle = clamp(Math.abs(state.airspeed) / Math.max(1, spec.maxSpeed), 0, 1);
  state.afterburner = input.boost && state.airspeed > spec.cruiseSpeed;
}
