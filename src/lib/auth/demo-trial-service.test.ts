import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeNewTrialExpiryIso,
  deriveDefaultUsernameFromEmail,
  evaluateAccountAvailability,
  isDemoTrialExpired,
  validateDemoUsername,
} from './demo-trial-service';

test('validateDemoUsername enforces 3-30 safe chars and blocks reserved words', () => {
  assert.equal(validateDemoUsername('budi_toko').valid, true);
  assert.equal(validateDemoUsername('@Warung.Sari99').normalized, 'warung.sari99');
  assert.equal(validateDemoUsername('ab').valid, false);
  assert.equal(validateDemoUsername('budi toko').valid, false);
  assert.equal(validateDemoUsername('master').valid, false);
  assert.equal(validateDemoUsername('admin').valid, false);
});

test('deriveDefaultUsernameFromEmail produces unique non-reserved username', () => {
  const taken = new Set(['budi', 'budi2']);
  const derived = deriveDefaultUsernameFromEmail('Budi@gmail.com', (u) => taken.has(u));
  assert.equal(derived, 'budi3');

  const fromReserved = deriveDefaultUsernameFromEmail('admin@gmail.com', () => false);
  assert.equal(fromReserved, 'admin2');
});

test('evaluateAccountAvailability detects available, taken username, real email, active demo, and expired demo', () => {
  const nowMs = Date.parse('2026-12-20T00:00:00.000Z');

  const ok = evaluateAccountAvailability({
    username: 'toko_baru',
    email: 'baru@gmail.com',
    nowMs,
    findMasterByEmail: () => null,
    findCustomerByEmail: () => null,
    isUsernameTaken: () => false,
  });
  assert.equal(ok.canRegister, true);
  assert.equal(ok.usernameStatus, 'AVAILABLE');
  assert.equal(ok.emailStatus, 'AVAILABLE');

  const takenUser = evaluateAccountAvailability({
    username: 'warung_lama',
    email: 'baru@gmail.com',
    nowMs,
    findMasterByEmail: () => null,
    findCustomerByEmail: () => null,
    isUsernameTaken: (u) => u === 'warung_lama',
  });
  assert.equal(takenUser.canRegister, false);
  assert.equal(takenUser.usernameStatus, 'TAKEN');
  assert.equal(takenUser.suggestLogin, true);

  const realExists = evaluateAccountAvailability({
    username: 'baru123',
    email: 'real@usaha.id',
    nowMs,
    findMasterByEmail: () => null,
    findCustomerByEmail: (e) =>
      e === 'real@usaha.id'
        ? { id: 'c1', email: e, accountScope: 'REAL', isDemoAccount: false, demoExpiresAt: null }
        : null,
    isUsernameTaken: () => false,
  });
  assert.equal(realExists.canRegister, false);
  assert.equal(realExists.emailStatus, 'REAL_EXISTS');
  assert.equal(realExists.suggestLogin, true);

  const expiredDemo = evaluateAccountAvailability({
    username: 'baru456',
    email: 'expired@gmail.com',
    nowMs,
    findMasterByEmail: () => null,
    findCustomerByEmail: (e) =>
      e === 'expired@gmail.com'
        ? {
            id: 'c2',
            email: e,
            accountScope: 'DEMO',
            isDemoAccount: true,
            demoExpiresAt: '2026-12-19T23:59:59.000Z',
          }
        : null,
    isUsernameTaken: () => false,
  });
  assert.equal(expiredDemo.canRegister, false);
  assert.equal(expiredDemo.emailStatus, 'DEMO_EXPIRED');
  assert.equal(expiredDemo.suggestBuyPlan, true);
});

test('isDemoTrialExpired and computeNewTrialExpiryIso enforce 7-day trial boundaries', () => {
  const nowMs = Date.parse('2026-12-20T00:00:00.000Z');
  const exp7d = computeNewTrialExpiryIso(7, nowMs);
  assert.equal(exp7d, '2026-12-27T00:00:00.000Z');

  assert.equal(
    isDemoTrialExpired({ accountScope: 'DEMO', isDemoAccount: true, demoExpiresAt: exp7d }, nowMs),
    false,
  );
  assert.equal(
    isDemoTrialExpired(
      { accountScope: 'DEMO', isDemoAccount: true, demoExpiresAt: '2026-12-19T12:00:00.000Z' },
      nowMs,
    ),
    true,
  );
  assert.equal(
    isDemoTrialExpired(
      { accountScope: 'REAL', isDemoAccount: false, demoExpiresAt: '2026-12-19T12:00:00.000Z' },
      nowMs,
    ),
    false,
  );
});
