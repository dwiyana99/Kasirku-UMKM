/**
 * KasirAkun UMKM — Secure Staff Account Password Hashing & Sanitization
 *
 * Ensures staff credentials stored in workspace snapshots (disk + Neon PostgreSQL)
 * are hashed with scrypt (`hashAccountPassword`) instead of stored in plaintext,
 * while transparently supporting legacy plaintext accounts during transition and
 * never exposing raw hashes or plaintext passwords to browser clients.
 */

import type { StaffAccount, TenantWorkspaceData } from '../../types/domain.ts';
import { hashAccountPassword, verifyAccountPassword } from './account-management.ts';

export const MASKED_STAFF_PASSWORD = '••••••••';

/**
 * Detects whether a stored string is already a Better Auth / scrypt hash (`salt:derivedKeyHex`).
 */
export function isStaffPasswordHashed(value?: string | null): boolean {
  if (!value || typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (trimmed === MASKED_STAFF_PASSWORD) return false;
  // Better Auth scrypt hash format is `<32-hex-salt>:<128-hex-key>`
  return /^[0-9a-f]{16,64}:[0-9a-f]{64,256}$/i.test(trimmed) || trimmed.startsWith('$scrypt$');
}

/**
 * Verifies a staff login password against `passwordHash` (preferred) or legacy plaintext `password`.
 * Returns `{ valid, needsRehash }` so legacy plaintext accounts can be upgraded transparently on login.
 */
export async function verifyStaffAccountPassword(
  plainPassword: string,
  staff: Pick<StaffAccount, 'password' | 'passwordHash'>,
): Promise<{ valid: boolean; needsRehash: boolean }> {
  if (!plainPassword) return { valid: false, needsRehash: false };

  const storedHash =
    staff.passwordHash && isStaffPasswordHashed(staff.passwordHash)
      ? staff.passwordHash
      : isStaffPasswordHashed(staff.password)
      ? staff.password
      : null;

  if (storedHash) {
    const valid = await verifyAccountPassword(plainPassword, storedHash, null);
    return { valid, needsRehash: false };
  }

  const legacyPlain =
    staff.password && staff.password !== MASKED_STAFF_PASSWORD ? staff.password : null;
  if (!legacyPlain) {
    return { valid: false, needsRehash: false };
  }

  const valid = await verifyAccountPassword(plainPassword, null, legacyPlain);
  return { valid, needsRehash: valid };
}

/**
 * Hashes any newly entered plaintext staff passwords inside a workspace before persisting to disk/Neon,
 * preserving existing hashes whenever the client sends back the masked `'••••••••'` placeholder.
 */
export async function hashStaffAccountsInWorkspace(
  incoming: TenantWorkspaceData,
  existing?: TenantWorkspaceData | null,
): Promise<TenantWorkspaceData> {
  const incomingStaff = incoming.staffAccounts;
  if (!Array.isArray(incomingStaff) || incomingStaff.length === 0) {
    return incoming;
  }

  const existingById = new Map<string, StaffAccount>();
  for (const prev of existing?.staffAccounts ?? []) {
    if (prev?.id) existingById.set(prev.id, prev);
  }

  const processed: StaffAccount[] = [];
  for (const staff of incomingStaff) {
    const prev = existingById.get(staff.id);
    const rawPass = typeof staff.password === 'string' ? staff.password.trim() : '';
    const existingHash =
      staff.passwordHash && isStaffPasswordHashed(staff.passwordHash)
        ? staff.passwordHash
        : prev?.passwordHash && isStaffPasswordHashed(prev.passwordHash)
        ? prev.passwordHash
        : prev?.password && isStaffPasswordHashed(prev.password)
        ? prev.password
        : undefined;

    if (!rawPass || rawPass === MASKED_STAFF_PASSWORD) {
      processed.push({
        ...staff,
        password: MASKED_STAFF_PASSWORD,
        ...(existingHash ? { passwordHash: existingHash } : {}),
      });
    } else if (isStaffPasswordHashed(rawPass)) {
      processed.push({
        ...staff,
        password: MASKED_STAFF_PASSWORD,
        passwordHash: rawPass,
      });
    } else {
      const hashed = await hashAccountPassword(rawPass);
      processed.push({
        ...staff,
        password: MASKED_STAFF_PASSWORD,
        passwordHash: hashed,
      });
    }
  }

  return {
    ...incoming,
    staffAccounts: processed,
  };
}

/**
 * Strips `passwordHash` and masks `password` before sending a workspace or staff object over HTTP APIs.
 */
export function sanitizeStaffAccountForApi(staff: StaffAccount): StaffAccount {
  const { passwordHash: _omit, ...rest } = staff;
  return {
    ...rest,
    password: MASKED_STAFF_PASSWORD,
  };
}

export function sanitizeWorkspaceStaffForApi(workspace: TenantWorkspaceData): TenantWorkspaceData {
  if (!Array.isArray(workspace.staffAccounts) || workspace.staffAccounts.length === 0) {
    return workspace;
  }
  return {
    ...workspace,
    staffAccounts: workspace.staffAccounts.map(sanitizeStaffAccountForApi),
  };
}
