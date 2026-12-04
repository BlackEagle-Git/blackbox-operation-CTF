import test from 'node:test';
import assert from 'node:assert/strict';
import {
  __resetMemorySessionsForTests,
  adminCreateSession,
  adminEndSession,
  getSessionStatus,
  markParticipantDead,
  registerForSession,
} from './sessionStore.ts';

test('sessionStore enforces rule acceptance, single-force lock, anti-alt ban on IP/UA/hw while dead, Admin bypass, and Admin session reset', async () => {
  __resetMemorySessionsForTests();
  const sigA = { ip: '203.0.113.10', userAgent: 'Mozilla/5.0 TestBrowser', deviceId: 'dev-a', hwSig: 'en|1920x1080|8' };
  const sigAlt = { ip: '203.0.113.10', userAgent: 'Mozilla/5.0 TestBrowser', deviceId: 'dev-alt-incognito', hwSig: 'en|1920x1080|8' };

  // Requires rule acceptance for regular players
  const rejectedNoRules = await registerForSession({
    name: 'Karim Benali',
    country: 'algeria',
    acceptedRules: false,
    signals: sigA,
  });
  assert.equal(rejectedNoRules.ok, false);
  assert.equal(rejectedNoRules.statusCode, 400);

  // First registration succeeds and locks country to Algeria for the session
  const firstJoin = await registerForSession({
    name: 'Karim Benali',
    country: 'algeria',
    acceptedRules: true,
    signals: sigA,
  });
  assert.equal(firstJoin.ok, true);
  assert.equal(firstJoin.session.lockedCountry, 'algeria');
  assert.equal(firstJoin.resolvedName, 'Karim .B');

  // Trying to switch force to USA in the same session is blocked
  const switchForce = await registerForSession({
    name: 'Karim Benali',
    country: 'usa',
    acceptedRules: true,
    signals: sigA,
  });
  assert.equal(switchForce.ok, false);
  assert.equal(switchForce.statusCode, 403);

  // Mark participant dead for 10s, then try creating another account from same IP+UA+hw -> BANNED
  await markParticipantDead(sigA, 10_000, 'because you love to make family and we raise kids a lot', 'Karim Benali', 'algeria');
  const altAttempt = await registerForSession({
    name: 'New Alt Account',
    country: 'russia',
    acceptedRules: true,
    signals: sigAlt,
  });
  assert.equal(altAttempt.ok, false);
  assert.equal(altAttempt.statusCode, 403);
  assert.equal(altAttempt.session.banned, true);

  // Admin can deploy anytime with blank name & no country lock
  const prevAdminEnv = process.env.ADMIN_ACCESS_CODE;
  process.env.ADMIN_ACCESS_CODE = 'test-admin-secret';
  try {
    const adminJoin = await registerForSession({
      name: '',
      country: 'usa',
      isAdmin: true,
      adminCode: 'test-admin-secret',
      acceptedRules: false,
      signals: sigA,
    });
    assert.equal(adminJoin.ok, true);
    assert.equal(adminJoin.isAdminVerified, true);
    assert.equal(adminJoin.resolvedName, '');
  } finally {
    if (prevAdminEnv === undefined) {
      delete process.env.ADMIN_ACCESS_CODE;
    } else {
      process.env.ADMIN_ACCESS_CODE = prevAdminEnv;
    }
  }

  // Admin ends session -> closes active session and clears participants/bans
  const ended = await adminEndSession();
  assert.equal(ended.active, false);

  const blockedEnded = await registerForSession({
    name: 'Karim Benali',
    country: 'usa',
    acceptedRules: true,
    signals: sigA,
  });
  assert.equal(blockedEnded.ok, false);

  // Admin creates new session -> players can re-register and pick a new military force freely
  const started = await adminCreateSession();
  assert.equal(started.active, true);
  const status = await getSessionStatus(sigA);
  assert.equal(status.banned, false);
  assert.equal(status.lockedCountry, null);

  const rejoin = await registerForSession({
    name: 'Karim Benali',
    country: 'china',
    acceptedRules: true,
    signals: sigA,
  });
  assert.equal(rejoin.ok, true);
  assert.equal(rejoin.session.lockedCountry, 'china');
});
