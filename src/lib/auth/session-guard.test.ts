import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAccountSessionKey,
  buildAppHandoffLinks,
  formatFriendlyDeviceLabel,
  generateSessionId,
  SingleSessionGuardStore,
} from './session-guard.ts';

test('SingleSessionGuardStore detects conflict on second device, allows cancel or atomic takeover revoking first device', () => {
  const store = new SingleSessionGuardStore();
  const accountKey = buildAccountSessionKey('CUSTOMER', 'owner@toko.id');
  const sidA = generateSessionId();
  const t0 = 1_700_000_000_000;

  // Device A logs in
  const actA = store.activateSession({
    accountKey,
    sessionId: sidA,
    deviceLabel: 'Chrome di Android',
    ipAddress: '10.0.0.1',
    nowMs: t0,
  });
  assert.equal(actA.replacedSessionId, null);
  assert.deepEqual(store.verifyAndTouchSession(accountKey, sidA, t0 + 1000), { ok: true });

  // Device B attempts login while Device A is active -> conflict!
  const conflict = store.checkOrCreateConflict({
    accountKey,
    incomingDeviceLabel: 'Chrome di Windows',
    incomingIpAddress: '10.0.0.2',
    sessionPayload: {
      role: 'CUSTOMER',
      accountScope: 'REAL',
      ownerAccountId: 'cust-1',
      email: 'owner@toko.id',
      allowedTenantIds: ['t-1'],
      issuedAt: t0 + 5000,
    },
    authResponsePayload: { authenticated: true, role: 'CUSTOMER', email: 'owner@toko.id' },
    nowMs: t0 + 5000,
  });

  assert.equal(conflict.hasConflict, true);
  assert.ok(conflict.conflictToken);
  assert.equal(conflict.activeDevice?.deviceLabel, 'Chrome di Android');

  // If user chooses "Tetap di perangkat sebelumnya" -> cancelConflict keeps Device A alive
  const cancelled = store.cancelConflict(conflict.conflictToken!);
  assert.equal(cancelled, true);
  assert.deepEqual(store.verifyAndTouchSession(accountKey, sidA, t0 + 6000), { ok: true });

  // Device B attempts again and chooses "Pindah ke perangkat ini"
  const conflict2 = store.checkOrCreateConflict({
    accountKey,
    incomingDeviceLabel: 'Chrome di Windows',
    incomingIpAddress: '10.0.0.2',
    sessionPayload: {
      role: 'CUSTOMER',
      accountScope: 'REAL',
      ownerAccountId: 'cust-1',
      email: 'owner@toko.id',
      allowedTenantIds: ['t-1'],
      issuedAt: t0 + 10_000,
    },
    authResponsePayload: { authenticated: true, role: 'CUSTOMER', email: 'owner@toko.id' },
    nowMs: t0 + 10_000,
  });
  assert.equal(conflict2.hasConflict, true);

  const pending = store.consumeConflictForTakeover(conflict2.conflictToken!, t0 + 12_000);
  assert.ok(pending);
  // Single-use: consuming again returns null
  assert.equal(store.consumeConflictForTakeover(conflict2.conflictToken!, t0 + 13_000), null);

  const sidB = generateSessionId();
  const actB = store.activateSession({
    accountKey,
    sessionId: sidB,
    deviceLabel: pending.incomingDeviceLabel,
    ipAddress: pending.incomingIpAddress,
    nowMs: t0 + 12_000,
  });
  assert.equal(actB.replacedSessionId, sidA);

  // Device A is now immediately revoked; Device B is active
  const checkA = store.verifyAndTouchSession(accountKey, sidA, t0 + 13_000);
  assert.equal(checkA.ok, false);
  if (!checkA.ok) {
    assert.equal(checkA.replacedByDevice, 'Chrome di Windows');
  }
  assert.deepEqual(store.verifyAndTouchSession(accountKey, sidB, t0 + 13_000), { ok: true });
});

test('App Handoff mints single-use token preserving active session without conflict and builds APK-first Intent with PWA fallback', () => {
  const store = new SingleSessionGuardStore();
  const accountKey = buildAccountSessionKey('CUSTOMER', 'kasir@warung.id');
  const sid = generateSessionId();
  const t0 = 1_700_000_000_000;

  store.activateSession({
    accountKey,
    sessionId: sid,
    deviceLabel: 'Chrome di Android',
    ipAddress: '10.0.0.5',
    nowMs: t0,
  });

  const handoff = store.createAppHandoff({
    accountKey,
    sessionId: sid,
    targetPreference: 'APK_FIRST',
    authResponsePayload: { authenticated: true, role: 'CUSTOMER', email: 'kasir@warung.id', token: 'tok_abc' },
    nowMs: t0 + 1000,
  });
  assert.ok(handoff.token.startsWith('hnd_'));

  const links = buildAppHandoffLinks({
    origin: 'https://kasirakun.vercel.app',
    token: handoff.token,
  });
  assert.ok(links.androidIntentUrl.includes('package=id.kasirakun.umkm'));
  assert.ok(links.androidIntentUrl.includes('S.browser_fallback_url='));
  assert.ok(links.pwaUrl.startsWith('https://kasirakun.vercel.app/app-handoff?token='));
  assert.ok(links.apkCustomSchemeUrl.startsWith('id.kasirakun.umkm://app-handoff?token='));

  // Exchange once succeeds
  const consumed = store.consumeAppHandoff(handoff.token, t0 + 10_000);
  assert.ok(consumed);
  assert.equal(consumed.sessionId, sid);
  assert.equal(consumed.authResponsePayload.email, 'kasir@warung.id');

  // Replay fails
  assert.equal(store.consumeAppHandoff(handoff.token, t0 + 11_000), null);

  // Device label formatting
  assert.equal(formatFriendlyDeviceLabel('Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126.0'), 'Chrome di Android');
  assert.equal(formatFriendlyDeviceLabel('Mozilla/5.0 (Windows NT 10.0) Chrome/126.0 Edg/126.0'), 'Edge di Windows');
});
