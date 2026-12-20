import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hashQuickPin,
  isValidQuickPin,
  normalizeQuickPin,
  verifyQuickPin,
} from './quick-pin.ts';
import {
  formatBackupScheduleWithZone,
  normalizeWorkspaceSyncPolicy,
  parseBackupTimeInput,
} from '../offline/daily-backup-scheduler.ts';

test('normalizeQuickPin strips non-digits and enforces max 6 digits', () => {
  assert.equal(normalizeQuickPin('12-34 56 78'), '123456');
  assert.equal(normalizeQuickPin('ab90cd'), '90');
});

test('isValidQuickPin accepts strictly 4 to 6 numeric digits', () => {
  assert.equal(isValidQuickPin('123'), false);
  assert.equal(isValidQuickPin('1234'), true);
  assert.equal(isValidQuickPin('123456'), true);
  assert.equal(isValidQuickPin('1234567'), false);
  assert.equal(isValidQuickPin('12a4'), false);
});

test('hashQuickPin & verifyQuickPin isolate tenants and verify exact match', () => {
  const hashA = hashQuickPin('2580', 'tenant-warung-a');
  const hashB = hashQuickPin('2580', 'tenant-resto-b');

  assert.ok(hashA.startsWith('pinv1_'));
  assert.notEqual(hashA, hashB, 'Same PIN across different tenants must yield distinct salted hashes');

  assert.equal(verifyQuickPin('2580', hashA, 'tenant-warung-a'), true);
  assert.equal(verifyQuickPin('2581', hashA, 'tenant-warung-a'), false);
  assert.equal(verifyQuickPin('2580', hashA, 'tenant-resto-b'), false);
  assert.equal(verifyQuickPin('2580', null, 'tenant-warung-a'), false);
});

test('Master Admin per-user syncPolicy patch parses time & timezone cleanly', () => {
  const parsed = parseBackupTimeInput('23:15');
  const normalized = normalizeWorkspaceSyncPolicy({
    mode: 'DAILY_SCHEDULED',
    dailyBackupHour: parsed.hour,
    dailyBackupMinute: parsed.minute,
    timezone: 'Asia/Jakarta',
    syncMasterCatalogOnLogin: false,
  });

  assert.equal(normalized.mode, 'DAILY_SCHEDULED');
  assert.equal(normalized.dailyBackupHour, 23);
  assert.equal(normalized.dailyBackupMinute, 15);
  assert.equal(normalized.timezone, 'Asia/Jakarta');
  assert.equal(normalized.syncMasterCatalogOnLogin, false);
  assert.equal(formatBackupScheduleWithZone(normalized), '23:15 WIB');
});
