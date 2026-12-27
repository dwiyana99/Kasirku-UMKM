import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { hashQuickPin } from '../pos/quick-pin.ts';
import {
  createInitialPinLockoutState,
  getPinLockoutRemainingSeconds,
  hashManagerPin,
  isStaffFinancialRestricted,
  isValidManagerPin,
  MANAGER_PIN_LOCKOUT_MS,
  MANAGER_PIN_MAX_ATTEMPTS,
  recordFailedPinAttempt,
  resetPinLockoutState,
  shouldRequireManagerPin,
  verifyManagerPin,
} from './manager-pin-guard.ts';

describe('manager-pin-guard', () => {
  it('validates 4-6 digit numeric PINs and rejects invalid inputs', () => {
    assert.equal(isValidManagerPin('1234'), true);
    assert.equal(isValidManagerPin('987654'), true);
    assert.equal(isValidManagerPin('123'), false);
    assert.equal(isValidManagerPin('1234567'), false);
    assert.equal(isValidManagerPin('12ab'), false);
  });

  it('hashes & verifies manager PIN with tenant + mgr namespace isolation', () => {
    const hash = hashManagerPin('4589', 'tenant-resto-pak-budi');
    assert.equal(verifyManagerPin('4589', hash, 'tenant-resto-pak-budi'), true);
    assert.equal(verifyManagerPin('9999', hash, 'tenant-resto-pak-budi'), false);
    assert.equal(verifyManagerPin('4589', hash, 'tenant-other'), false);
    // Must not collide with Screen Lock Quick PIN hash for same digits + tenant
    const screenLockHash = hashQuickPin('4589', 'tenant-resto-pak-budi');
    assert.notEqual(hash, screenLockHash);
    assert.equal(verifyManagerPin('4589', screenLockHash, 'tenant-resto-pak-budi'), false);
  });

  it('locks out after 5 consecutive failed attempts for 60 seconds and recovers after cooldown', () => {
    const t0 = 1_700_000_000_000;
    let state = createInitialPinLockoutState();

    for (let i = 1; i < MANAGER_PIN_MAX_ATTEMPTS; i += 1) {
      state = recordFailedPinAttempt(state, t0 + i * 1000);
      assert.equal(state.failedAttempts, i);
      assert.equal(getPinLockoutRemainingSeconds(state, t0 + i * 1000), 0);
    }

    const tLock = t0 + 10_000;
    state = recordFailedPinAttempt(state, tLock);
    assert.equal(state.failedAttempts, MANAGER_PIN_MAX_ATTEMPTS);
    assert.equal(getPinLockoutRemainingSeconds(state, tLock), 60);
    assert.equal(getPinLockoutRemainingSeconds(state, tLock + 25_000), 35);

    // After cooldown expires, remaining is 0 and next failure restarts attempt count from 1
    const tAfter = tLock + MANAGER_PIN_LOCKOUT_MS + 1000;
    assert.equal(getPinLockoutRemainingSeconds(state, tAfter), 0);
    const nextState = recordFailedPinAttempt(state, tAfter);
    assert.equal(nextState.failedAttempts, 1);
    assert.equal(nextState.lockedUntilMs, null);

    // Explicit reset clears everything
    const reset = resetPinLockoutState();
    assert.equal(reset.failedAttempts, 0);
    assert.equal(reset.lockedUntilMs, null);
  });

  it('restricts sensitive financial metrics only for STAFF role', () => {
    assert.equal(isStaffFinancialRestricted({ role: 'STAFF' }), true);
    assert.equal(isStaffFinancialRestricted({ role: 'CUSTOMER' }), false);
    assert.equal(isStaffFinancialRestricted({ role: 'MASTER_ADMIN' }), false);
    assert.equal(isStaffFinancialRestricted(null), false);
  });

  it('requires Manager PIN only when both toggle and PIN hash are configured', () => {
    assert.equal(shouldRequireManagerPin(undefined), false);
    assert.equal(
      shouldRequireManagerPin({
        requireManagerPinForSensitiveActions: true,
        ownerAuthorizationPinHash: null,
      }),
      false
    );
    assert.equal(
      shouldRequireManagerPin({
        requireManagerPinForSensitiveActions: false,
        ownerAuthorizationPinHash: 'v1:abc',
      }),
      false
    );
    assert.equal(
      shouldRequireManagerPin({
        requireManagerPinForSensitiveActions: true,
        ownerAuthorizationPinHash: 'v1:abc',
      }),
      true
    );
  });

  it('bypasses Manager PIN for Owner login only when bypassManagerPinForOwnerLogin is enabled, while always guarding STAFF', () => {
    const withBypass = {
      requireManagerPinForSensitiveActions: true,
      ownerAuthorizationPinHash: 'v1:abc',
      bypassManagerPinForOwnerLogin: true,
    };
    assert.equal(shouldRequireManagerPin(withBypass, { role: 'CUSTOMER' }), false);
    assert.equal(shouldRequireManagerPin(withBypass, { role: 'MASTER_ADMIN' }), false);
    assert.equal(shouldRequireManagerPin(withBypass, { role: 'STAFF' }), true);

    const withoutBypass = {
      requireManagerPinForSensitiveActions: true,
      ownerAuthorizationPinHash: 'v1:abc',
      bypassManagerPinForOwnerLogin: false,
    };
    assert.equal(shouldRequireManagerPin(withoutBypass, { role: 'CUSTOMER' }), true);
    assert.equal(shouldRequireManagerPin(withoutBypass, { role: 'STAFF' }), true);
  });
});

