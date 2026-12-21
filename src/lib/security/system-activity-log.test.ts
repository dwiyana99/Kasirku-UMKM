import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SYSTEM_LOG_RETENTION_DAYS,
  filterSystemLogs,
  formatSystemLogsAsCsv,
  pruneExpiredSystemLogs,
  type SystemActivityLogEntry,
} from './system-activity-log';

function makeEntry(overrides: Partial<SystemActivityLogEntry>): SystemActivityLogEntry {
  return {
    id: overrides.id || 'slog_1',
    actorEmail: overrides.actorEmail || 'owner@toko.id',
    actorName: overrides.actorName || 'Budi',
    actorRole: overrides.actorRole || 'OWNER',
    tenantId: overrides.tenantId || 'tenant-1',
    category: overrides.category || 'USER_ACTION',
    action: overrides.action || 'CREATE_SALE',
    status: overrides.status || 'SUCCESS',
    summary: overrides.summary || 'Transaksi berhasil dicatat',
    ipAddress: overrides.ipAddress || '127.0.0.1',
    userAgent: overrides.userAgent || 'Mozilla/5.0',
    metadata: overrides.metadata || {},
    createdAt: overrides.createdAt || new Date().toISOString(),
  };
}

test('pruneExpiredSystemLogs strictly removes entries older than 7 days', () => {
  const nowMs = Date.parse('2026-05-15T12:00:00.000Z');
  const dayMs = 24 * 60 * 60 * 1000;
  const entries = [
    makeEntry({ id: 'fresh-1', createdAt: new Date(nowMs - 2 * dayMs).toISOString() }),
    makeEntry({ id: 'edge-keep', createdAt: new Date(nowMs - 6.9 * dayMs).toISOString() }),
    makeEntry({ id: 'expired-8d', createdAt: new Date(nowMs - 8 * dayMs).toISOString() }),
    makeEntry({ id: 'expired-30d', createdAt: new Date(nowMs - 30 * dayMs).toISOString() }),
  ];

  const { kept, purgedCount } = pruneExpiredSystemLogs(entries, nowMs, SYSTEM_LOG_RETENTION_DAYS);
  assert.equal(purgedCount, 2);
  assert.deepEqual(
    kept.map((e) => e.id),
    ['fresh-1', 'edge-keep']
  );
});

test('filterSystemLogs filters by actorEmail, actorRole, category, status, and keyword', () => {
  const nowMs = Date.parse('2026-05-15T12:00:00.000Z');
  const entries = [
    makeEntry({
      id: 'login-fail',
      actorEmail: 'kasir@toko.id',
      actorRole: 'STAFF',
      category: 'AUTH_LOGIN',
      status: 'FAILED',
      summary: 'Kata sandi salah pada login',
      createdAt: new Date(nowMs - 1000).toISOString(),
    }),
    makeEntry({
      id: 'master-ok',
      actorEmail: 'master@kasirakun.id',
      actorRole: 'MASTER_ADMIN',
      category: 'MASTER_ACTION',
      status: 'SUCCESS',
      summary: 'Backup log sistem ke Neon Object Storage',
      createdAt: new Date(nowMs - 2000).toISOString(),
    }),
  ];

  const failedLogins = filterSystemLogs(entries, { category: 'AUTH_LOGIN', status: 'FAILED' }, nowMs);
  assert.equal(failedLogins.length, 1);
  assert.equal(failedLogins[0].id, 'login-fail');

  const masterOnly = filterSystemLogs(entries, { actorRole: 'MASTER_ADMIN', q: 'neon' }, nowMs);
  assert.equal(masterOnly.length, 1);
  assert.equal(masterOnly[0].id, 'master-ok');
});

test('formatSystemLogsAsCsv escapes commas and quotes properly with UTF-8 BOM', () => {
  const csv = formatSystemLogsAsCsv([
    makeEntry({
      summary: 'Gagal simpan, "barcode" duplikat',
      actorEmail: 'admin@usaha.id',
    }),
  ]);
  assert.ok(csv.startsWith('\uFEFFWaktu,Email Pengguna'));
  assert.ok(csv.includes('"Gagal simpan, ""barcode"" duplikat"'));
});
