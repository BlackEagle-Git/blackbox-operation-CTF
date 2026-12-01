import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialVehicleState, stepVehiclePhysics } from './vehiclePhysics.ts';
import { VEHICLES } from './rules.ts';

const flatGround = () => 0;
const slopedGround = (x: number, z: number) => x * 0.1 + z * 0.05;

test('fixed-wing jets (f35, mig29, su30, su57) always fly forward above stall speed and never reverse', () => {
  for (const vid of ['f35', 'mig29', 'su30', 'su57'] as const) {
    const state = createInitialVehicleState(vid, 0, 35, 0, 0);
    // Hold brake (S / forwardIn = -1) for 4 seconds — jet slows to minSpeed, NEVER stops or goes backward!
    for (let i = 0; i < 200; i++) {
      stepVehiclePhysics(state, vid, { forwardIn: -1, strafeIn: 0, ascendIn: 0, boost: false }, flatGround, 0.02);
    }
    assert.ok(
      state.airspeed >= VEHICLES[vid].minSpeed - 0.01,
      `${vid} airspeed ${state.airspeed} must stay >= minSpeed ${VEHICLES[vid].minSpeed}`
    );
    assert.ok(state.z < -80, `${vid} must keep moving forward along -Z even under airbrake`);

    // Afterburner boost accelerates cleanly above cruise speed
    for (let i = 0; i < 150; i++) {
      stepVehiclePhysics(state, vid, { forwardIn: 1, strafeIn: 0, ascendIn: 0, boost: true }, flatGround, 0.02);
    }
    assert.ok(state.airspeed > VEHICLES[vid].cruiseSpeed + 10, `${vid} afterburner should exceed cruise`);
    assert.equal(state.afterburner, true);
  }
});

test('fixed-wing jets bank wings and circle continuously in the sky when turning', () => {
  const state = createInitialVehicleState('su57', 0, 40, 0, 0);
  const startYaw = state.yaw;
  // Hold D (strafeIn = +1 right bank) for 2.5 seconds
  for (let i = 0; i < 125; i++) {
    stepVehiclePhysics(state, 'su57', { forwardIn: 0, strafeIn: 1, ascendIn: 0, boost: false }, flatGround, 0.02);
  }
  assert.ok(state.bankRoll < -0.7, 'Right turn should bank right wing down (negative Z roll)');
  assert.ok(Math.abs(state.yaw - startYaw) > 1.2, 'Jet must continuously turn/circle around the sky');
});

test('helicopter hovers, climbs with collective, and tilts nose down when accelerating forward', () => {
  const heli = createInitialVehicleState('blackhawk', 0, 15, 0, 0);
  for (let i = 0; i < 60; i++) {
    stepVehiclePhysics(heli, 'blackhawk', { forwardIn: 1, strafeIn: 0, ascendIn: 1, boost: false }, flatGround, 0.02);
  }
  assert.ok(heli.y > 22, 'Black Hawk should climb with Space');
  assert.ok(heli.z < -10, 'Black Hawk should fly forward');
  assert.ok(heli.visualPitch < -0.1, 'Black Hawk nose should pitch down in forward flight');
});

test('drones retain agile forward, backward, and strafe flight capability', () => {
  const drone = createInitialVehicleState('kamikaze_drone', 0, 20, 0, 0);
  for (let i = 0; i < 60; i++) {
    stepVehiclePhysics(drone, 'kamikaze_drone', { forwardIn: -1, strafeIn: 0, ascendIn: 0, boost: false }, flatGround, 0.02);
  }
  assert.ok(drone.z > 10, 'Drone should be able to fly backward cleanly unlike fixed-wing jets');
});

test('ground RC bot steers front wheels, reverses, and aligns pitch/roll to terrain slope', () => {
  const bot = createInitialVehicleState('kamikaze_car', 0, 0, 0, 0);
  for (let i = 0; i < 60; i++) {
    stepVehiclePhysics(bot, 'kamikaze_car', { forwardIn: 1, strafeIn: 1, ascendIn: 0, boost: false }, slopedGround, 0.02);
  }
  assert.ok(bot.steerAngle < -0.2, 'Front wheels should turn toward steering input');
  assert.ok(Math.abs(bot.yaw) > 0.5, 'Wheeled bot should turn smoothly while driving');
  assert.ok(Math.abs(bot.wheelAngle) > 5, 'Wheels should rotate with distance traveled');
  assert.ok(Math.abs(bot.visualPitch) > 0.01, 'UGV chassis should conform to terrain slope');
});
