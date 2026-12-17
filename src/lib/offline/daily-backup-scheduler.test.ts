import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_WORKSPACE_SYNC_POLICY,
  estimateNeonCuSavings,
  formatBackupTimeHHMM,
  getNextScheduledBackupLabel,
  normalizeWorkspaceSyncPolicy,
  parseBackupTimeInput,
  shouldRunDailyBackupNow,
} from './daily-backup-scheduler.ts';

test('normalizeWorkspaceSyncPolicy clamps out-of-range times and preserves mode', () => {
  const clamped = normalizeWorkspaceSyncPolicy({
    mode: 'DAILY_SCHEDULED',
    dailyBackupHour: 29,
    dailyBackupMinute: -4,
    syncMasterCatalogOnLogin: false,
  });
  assert.equal(clamped.mode, 'DAILY_SCHEDULED');
  assert.equal(clamped.dailyBackupHour, 23);
  assert.equal(clamped.dailyBackupMinute, 0);
  assert.equal(clamped.syncMasterCatalogOnLogin, false);
  assert.equal(formatBackupTimeHHMM(clamped), '23:00');
  assert.deepEqual(parseBackupTimeInput('21:30'), { hour: 21, minute: 30 });
});

test('shouldRunDailyBackupNow stays dormant before backup hour and triggers once after slot', () => {
  const policy = normalizeWorkspaceSyncPolicy({
    mode: 'DAILY_SCHEDULED',
    dailyBackupHour: 22,
    dailyBackupMinute: 0,
    lastAutoBackupAt: new Date(2026, 11, 14, 22, 5, 0).toISOString(),
  });

  // Before 22:00 today (Dec 15, 14:00): must NOT wake database
  assert.equal(
    shouldRunDailyBackupNow({
      policy,
      now: new Date(2026, 11, 15, 14, 0, 0),
      hasPendingChanges: true,
    }),
    false
  );

  // At 22:02 today with pending changes: MUST trigger backup
  assert.equal(
    shouldRunDailyBackupNow({
      policy,
      now: new Date(2026, 11, 15, 22, 2, 0),
      hasPendingChanges: true,
    }),
    true
  );

  // Once backed up today at 22:02, must NOT trigger again at 22:30
  const afterPolicy = {
    ...policy,
    lastAutoBackupAt: new Date(2026, 11, 15, 22, 2, 0).toISOString(),
  };
  assert.equal(
    shouldRunDailyBackupNow({
      policy: afterPolicy,
      now: new Date(2026, 11, 15, 22, 30, 0),
      hasPendingChanges: true,
    }),
    false
  );

  // Never triggers if there are zero pending changes
  assert.equal(
    shouldRunDailyBackupNow({
      policy,
      now: new Date(2026, 11, 15, 22, 30, 0),
      hasPendingChanges: false,
    }),
    false
  );
});

test('shouldRunDailyBackupNow catches up missed yesterday backup and never runs in REALTIME mode', () => {
  const missedPolicy = normalizeWorkspaceSyncPolicy({
    mode: 'DAILY_SCHEDULED',
    dailyBackupHour: 22,
    dailyBackupMinute: 0,
    lastAutoBackupAt: new Date(2026, 11, 13, 22, 1, 0).toISOString(),
  });

  assert.equal(
    shouldRunDailyBackupNow({
      policy: missedPolicy,
      now: new Date(2026, 11, 15, 8, 30, 0),
      hasPendingChanges: true,
    }),
    true
  );

  assert.equal(DEFAULT_WORKSPACE_SYNC_POLICY.mode, 'DAILY_SCHEDULED');
  assert.equal(DEFAULT_WORKSPACE_SYNC_POLICY.dailyBackupHour, 22);
  assert.equal(DEFAULT_WORKSPACE_SYNC_POLICY.dailyBackupMinute, 0);

  assert.equal(
    shouldRunDailyBackupNow({
      policy: { ...DEFAULT_WORKSPACE_SYNC_POLICY, mode: 'REALTIME' },
      now: new Date(2026, 11, 15, 22, 30, 0),
      hasPendingChanges: true,
    }),
    false
  );
});

test('getNextScheduledBackupLabel and estimateNeonCuSavings report clear schedule and 95% savings', () => {
  const policy = normalizeWorkspaceSyncPolicy({
    mode: 'DAILY_SCHEDULED',
    dailyBackupHour: 22,
    dailyBackupMinute: 15,
  });
  const before = getNextScheduledBackupLabel(policy, new Date(2026, 11, 15, 16, 0, 0));
  assert.equal(before.isToday, true);
  assert.equal(before.timeLabel, '22:15');
  assert.equal(before.dateKey, '2026-12-15');

  const savings = estimateNeonCuSavings('DAILY_SCHEDULED');
  assert.equal(savings.estimatedSavingsPct, 95);
  assert.equal(savings.estimatedDailyWakeups, 2);
});
