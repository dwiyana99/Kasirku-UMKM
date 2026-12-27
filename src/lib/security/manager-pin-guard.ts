/**
 * KasirAkun UMKM — Anti-Fraud Manager PIN Guard & Staff Financial Privacy Engine
 *
 * Pure, deterministic security utilities:
 * 1. Tenant-namespaced Owner/Manager Authorization PIN hashing & verification
 *    (distinct from Screen Lock PIN via `mgr:` namespace salt).
 * 2. Brute-force lockout state machine (5 consecutive wrong attempts -> 60s cooldown).
 * 3. Staff financial privacy check (hides gross profit / COGS margins from STAFF cashiers).
 */

import {
  hashQuickPin,
  isValidQuickPin,
  QUICK_PIN_MAX_LENGTH,
  QUICK_PIN_MIN_LENGTH,
  verifyQuickPin,
} from '../pos/quick-pin.ts';

export const MANAGER_PIN_MIN_LENGTH = QUICK_PIN_MIN_LENGTH;
export const MANAGER_PIN_MAX_LENGTH = QUICK_PIN_MAX_LENGTH;
export const MANAGER_PIN_MAX_ATTEMPTS = 5;
export const MANAGER_PIN_LOCKOUT_MS = 60_000;

export interface PinLockoutState {
  failedAttempts: number;
  lockedUntilMs: number | null;
}

export function isValidManagerPin(pin: string): boolean {
  return isValidQuickPin(pin);
}

/**
 * Hashes an Owner/Manager Authorization PIN with a dedicated tenant-bound namespace
 * so it cannot collide with the Screen Lock Quick PIN.
 */
export function hashManagerPin(pin: string, tenantId: string): string {
  return hashQuickPin(pin, `mgr:${tenantId}`);
}

export function verifyManagerPin(
  pin: string,
  storedHash: string | null | undefined,
  tenantId: string
): boolean {
  return verifyQuickPin(pin, storedHash, `mgr:${tenantId}`);
}

export function createInitialPinLockoutState(): PinLockoutState {
  return { failedAttempts: 0, lockedUntilMs: null };
}

export function resetPinLockoutState(): PinLockoutState {
  return { failedAttempts: 0, lockedUntilMs: null };
}

export function getPinLockoutRemainingSeconds(
  state: PinLockoutState,
  nowMs: number = Date.now()
): number {
  if (!state.lockedUntilMs || state.lockedUntilMs <= nowMs) {
    return 0;
  }
  return Math.ceil((state.lockedUntilMs - nowMs) / 1000);
}

export function recordFailedPinAttempt(
  state: PinLockoutState,
  nowMs: number = Date.now()
): PinLockoutState {
  if (state.lockedUntilMs && state.lockedUntilMs > nowMs) {
    return state;
  }
  const baseAttempts =
    state.lockedUntilMs && state.lockedUntilMs <= nowMs ? 0 : state.failedAttempts;
  const nextAttempts = baseAttempts + 1;
  if (nextAttempts >= MANAGER_PIN_MAX_ATTEMPTS) {
    return {
      failedAttempts: nextAttempts,
      lockedUntilMs: nowMs + MANAGER_PIN_LOCKOUT_MS,
    };
  }
  return {
    failedAttempts: nextAttempts,
    lockedUntilMs: null,
  };
}

/**
 * Staff accounts (role === 'STAFF') should not see sensitive business margins
 * such as Est. Laba Kotor / HPP totals in the cashier closing recap.
 */
export function isStaffFinancialRestricted(
  session: { role?: string } | null | undefined
): boolean {
  return session?.role === 'STAFF';
}

/**
 * Returns true when sensitive cashier actions (manual ad-hoc discount, refund/return,
 * void order, or selling price edits) must be unlocked by the Owner/Manager Authorization PIN.
 * When `bypassManagerPinForOwnerLogin` is enabled, direct Owner (`CUSTOMER` / `MASTER_ADMIN`)
 * logins skip the PIN prompt while `STAFF` sessions remain strictly guarded.
 */
export function shouldRequireManagerPin(
  settings:
    | {
        ownerAuthorizationPinHash?: string | null;
        requireManagerPinForSensitiveActions?: boolean;
        bypassManagerPinForOwnerLogin?: boolean;
      }
    | null
    | undefined,
  session?: { role?: string } | null
): boolean {
  if (!settings?.requireManagerPinForSensitiveActions || !settings?.ownerAuthorizationPinHash) {
    return false;
  }
  if (
    settings.bypassManagerPinForOwnerLogin &&
    (session?.role === 'CUSTOMER' || session?.role === 'MASTER_ADMIN')
  ) {
    return false;
  }
  return true;
}
