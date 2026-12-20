import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hashStaffAccountsInWorkspace,
  isStaffPasswordHashed,
  sanitizeStaffAccountForApi,
  sanitizeWorkspaceStaffForApi,
  verifyStaffAccountPassword,
} from './staff-password.ts';
import type { StaffAccount, TenantWorkspaceData } from '../../types/domain.ts';

function makeStaff(overrides: Partial<StaffAccount> = {}): StaffAccount {
  return {
    id: 'staff-1',
    tenantId: 'tenant-1',
    fullName: 'Rina Kasir',
    username: 'rina.kasir',
    email: 'rina@kedai.id',
    password: 'SecretKasir2026!',
    roleTitle: 'Kasir',
    permissions: ['POS_CASHIER'],
    isActive: true,
    createdAt: '2026-04-01T08:00:00.000Z',
    ...overrides,
  };
}

test('hashStaffAccountsInWorkspace hashes plaintext staff passwords with scrypt and preserves existing hashes when masked', async () => {
  const initialWs = {
    tenant: { id: 'tenant-1', name: 'Kedai Test' },
    staffAccounts: [makeStaff()],
  } as unknown as TenantWorkspaceData;

  const hashedWs = await hashStaffAccountsInWorkspace(initialWs, null);
  const storedStaff = hashedWs.staffAccounts?.[0];
  assert.ok(storedStaff);
  assert.equal(isStaffPasswordHashed(storedStaff.passwordHash), true);
  assert.equal(storedStaff.password, '••••••••', 'plaintext password must not remain on disk');

  // Correct password verifies cleanly without needing rehash
  const okCheck = await verifyStaffAccountPassword('SecretKasir2026!', storedStaff);
  assert.equal(okCheck.valid, true);
  assert.equal(okCheck.needsRehash, false);

  // Wrong password fails
  const badCheck = await verifyStaffAccountPassword('WrongPass999', storedStaff);
  assert.equal(badCheck.valid, false);

  // Subsequent edit from UI sending masked password preserves existing scrypt hash
  const editedWs = {
    ...hashedWs,
    staffAccounts: [
      {
        ...storedStaff,
        fullName: 'Rina Senior Kasir',
        password: '••••••••',
        passwordHash: undefined,
      },
    ],
  } as unknown as TenantWorkspaceData;

  const preservedWs = await hashStaffAccountsInWorkspace(editedWs, hashedWs);
  const preservedStaff = preservedWs.staffAccounts?.[0];
  assert.equal(preservedStaff?.passwordHash, storedStaff.passwordHash);
  const okAfterEdit = await verifyStaffAccountPassword('SecretKasir2026!', preservedStaff!);
  assert.equal(okAfterEdit.valid, true);
});

test('verifyStaffAccountPassword supports legacy plaintext accounts and flags needsRehash', async () => {
  const legacyStaff = makeStaff({ password: 'LegacyPassword123', passwordHash: undefined });
  const check = await verifyStaffAccountPassword('LegacyPassword123', legacyStaff);
  assert.equal(check.valid, true);
  assert.equal(check.needsRehash, true);

  const wrong = await verifyStaffAccountPassword('WrongLegacy', legacyStaff);
  assert.equal(wrong.valid, false);
});

test('sanitizeStaffAccountForApi and sanitizeWorkspaceStaffForApi never expose passwordHash or plaintext password', async () => {
  const ws = {
    tenant: { id: 'tenant-1', name: 'Kedai Test' },
    staffAccounts: [makeStaff()],
  } as unknown as TenantWorkspaceData;

  const hashedWs = await hashStaffAccountsInWorkspace(ws, null);
  const sanitizedWs = sanitizeWorkspaceStaffForApi(hashedWs);
  const apiStaff = sanitizedWs.staffAccounts?.[0];
  assert.ok(apiStaff);
  assert.equal(apiStaff.passwordHash, undefined);
  assert.equal(apiStaff.password, '••••••••');

  const singleApiStaff = sanitizeStaffAccountForApi(hashedWs.staffAccounts![0]);
  assert.equal(singleApiStaff.passwordHash, undefined);
  assert.equal(singleApiStaff.password, '••••••••');
});
