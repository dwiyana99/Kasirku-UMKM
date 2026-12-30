import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  clearBackupHistoryLogForTests,
  completeBackupLogEntry,
  formatBackupTriggerLabel,
  readBackupHistoryLog,
  startBackupLogEntry,
  summarizeBackupStatus,
} from './backup-history-log.ts';
import {
  parseBackupTimeInput,
  shouldRunDailyBackupNow,
  normalizeWorkspaceSyncPolicy,
} from './daily-backup-scheduler.ts';

describe('backup-history-log & custom backup schedule', () => {
  beforeEach(() => {
    clearBackupHistoryLogForTests();
  });

  it('records IN_PROGRESS -> SUCCESS lifecycle and summarizes cleanly', () => {
    const entry = startBackupLogEntry({
      tenantId: 't-warung',
      trigger: 'LOGIN_CATCHUP',
      itemCount: 3,
      now: new Date('2026-12-30T01:00:00.000Z'),
    });

    const inProgressSummary = summarizeBackupStatus({
      entries: readBackupHistoryLog('t-warung'),
      pendingCount: 3,
      isSyncing: true,
      isMissed: false,
      scheduleLabel: '22:00 WIB',
    });
    assert.equal(inProgressSummary.badgeText, 'Dalam Proses');
    assert.equal(inProgressSummary.tone, 'blue');

    completeBackupLogEntry({
      tenantId: 't-warung',
      entryId: entry.id,
      status: 'SUCCESS',
      itemCount: 3,
      now: new Date('2026-12-30T01:00:05.000Z'),
    });

    const list = readBackupHistoryLog('t-warung');
    assert.equal(list.length, 1);
    assert.equal(list[0]?.status, 'SUCCESS');
    assert.equal(formatBackupTriggerLabel(list[0]!.trigger), 'Susulan Login');

    const okSummary = summarizeBackupStatus({
      entries: list,
      pendingCount: 0,
      isSyncing: false,
      isMissed: false,
      scheduleLabel: '22:00 WIB',
    });
    assert.equal(okSummary.badgeText, 'Terbackup');
    assert.equal(okSummary.tone, 'emerald');
  });

  it('records FAILED status and surfaces error tone when pending items remain', () => {
    const entry = startBackupLogEntry({
      tenantId: 't-kost',
      trigger: 'MANUAL',
      itemCount: 2,
    });
    completeBackupLogEntry({
      tenantId: 't-kost',
      entryId: entry.id,
      status: 'FAILED',
      errorMessage: 'Koneksi timeout',
    });

    const summary = summarizeBackupStatus({
      entries: readBackupHistoryLog('t-kost'),
      pendingCount: 2,
      isSyncing: false,
      isMissed: false,
      scheduleLabel: '00:00 WITA',
    });
    assert.equal(summary.tone, 'rose');
    assert.equal(summary.badgeText, 'Gagal');
    assert.match(summary.detailText, /Koneksi timeout/);
  });

  it('respects custom backup schedule time (e.g. 21:30 WIB) and triggers catch-up next morning', () => {
    const parsed = parseBackupTimeInput('21:30');
    assert.deepEqual(parsed, { hour: 21, minute: 30 });

    const policy = normalizeWorkspaceSyncPolicy({
      mode: 'DAILY_SCHEDULED',
      dailyBackupHour: parsed.hour,
      dailyBackupMinute: parsed.minute,
      timezone: 'Asia/Jakarta',
      lastAutoBackupAt: '2026-12-28T14:35:00.000Z',
    });

    // Next morning 08:00 WIB (01:00 UTC) with pending data created yesterday 18:00 WIB (11:00 UTC)
    const shouldCatchUp = shouldRunDailyBackupNow({
      policy,
      now: new Date('2026-12-30T01:00:00.000Z'),
      hasPendingChanges: true,
      jitterSeconds: 0,
      oldestPendingAt: '2026-12-29T11:00:00.000Z',
    });
    assert.equal(shouldCatchUp, true);

    // Same-day daytime data created today 09:00 WIB (02:00 UTC) should wait for tonight 21:30 WIB
    const shouldWait = shouldRunDailyBackupNow({
      policy,
      now: new Date('2026-12-30T03:00:00.000Z'),
      hasPendingChanges: true,
      jitterSeconds: 0,
      oldestPendingAt: '2026-12-30T02:00:00.000Z',
    });
    assert.equal(shouldWait, false);
  });
});
