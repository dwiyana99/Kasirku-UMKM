import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_BACKUP_TIMEZONE,
  DEFAULT_WORKSPACE_SYNC_POLICY,
  estimateNeonCuSavings,
  formatBackupScheduleWithZone,
  formatBackupTimeHHMM,
  getBackupTimezoneOffsetHours,
  getBackupTimezoneShortLabel,
  getNextScheduledBackupLabel,
  getSmartDefaultSyncPolicy,
  getVerticalOfflineClassification,
  isMissedScheduledBackupPending,
  normalizeWorkspaceSyncPolicy,
  parseBackupTimeInput,
  shouldRunDailyBackupNow,
} from './daily-backup-scheduler.ts';
import { ACTIVE_VERTICAL_DEFINITIONS } from '../verticals/vertical-registry.ts';

test('normalizeWorkspaceSyncPolicy clamps out-of-range times and defaults to 00:00 WITA', () => {
  const defaults = normalizeWorkspaceSyncPolicy();
  assert.equal(defaults.mode, 'DAILY_SCHEDULED');
  assert.equal(defaults.dailyBackupHour, 0);
  assert.equal(defaults.dailyBackupMinute, 0);
  assert.equal(defaults.timezone, 'Asia/Makassar');
  assert.equal(formatBackupScheduleWithZone(defaults), '00:00 WITA');
  assert.equal(getBackupTimezoneOffsetHours('Asia/Makassar'), 8);
  assert.equal(getBackupTimezoneShortLabel('Asia/Jakarta'), 'WIB');
  assert.equal(getBackupTimezoneShortLabel('Asia/Jayapura'), 'WIT');

  const clamped = normalizeWorkspaceSyncPolicy({
    mode: 'DAILY_SCHEDULED',
    dailyBackupHour: 29,
    dailyBackupMinute: -4,
    timezone: 'Asia/Jakarta',
    syncMasterCatalogOnLogin: false,
  });
  assert.equal(clamped.mode, 'DAILY_SCHEDULED');
  assert.equal(clamped.dailyBackupHour, 23);
  assert.equal(clamped.dailyBackupMinute, 0);
  assert.equal(clamped.timezone, 'Asia/Jakarta');
  assert.equal(clamped.syncMasterCatalogOnLogin, false);
  assert.equal(formatBackupTimeHHMM(clamped), '23:00');
  assert.deepEqual(parseBackupTimeInput('21:30'), { hour: 21, minute: 30 });
});

test('shouldRunDailyBackupNow anchors strictly to 00:00 WITA (UTC+8), respects jitter, and prevents Day-1 false wakeups', () => {
  // Brand-new tenant starts selling Monday Dec 15 at 09:05 WITA
  const freshPolicy = normalizeWorkspaceSyncPolicy({
    mode: 'DAILY_SCHEDULED',
    dailyBackupHour: 0,
    dailyBackupMinute: 0,
    timezone: DEFAULT_BACKUP_TIMEZONE,
    lastAutoBackupAt: null,
  });
  const mondaySaleIso = '2026-12-15T09:05:00+08:00';

  // Monday 14:00 WITA & 23:55 WITA: must stay ASLEEP (wait for Tuesday 00:00 WITA)
  assert.equal(
    shouldRunDailyBackupNow({
      policy: freshPolicy,
      now: new Date('2026-12-15T14:00:00+08:00'),
      hasPendingChanges: true,
      oldestPendingAt: mondaySaleIso,
    }),
    false
  );
  assert.equal(
    shouldRunDailyBackupNow({
      policy: freshPolicy,
      now: new Date('2026-12-15T23:55:00+08:00'),
      hasPendingChanges: true,
      oldestPendingAt: mondaySaleIso,
    }),
    false
  );

  // Tuesday 00:00:45 WITA with 120s jitter: still waiting inside jitter window
  assert.equal(
    shouldRunDailyBackupNow({
      policy: freshPolicy,
      now: new Date('2026-12-16T00:00:45+08:00'),
      hasPendingChanges: true,
      jitterSeconds: 120,
      oldestPendingAt: mondaySaleIso,
    }),
    false
  );

  // Tuesday 00:02:10 WITA (past 120s jitter): MUST trigger midnight WITA backup!
  assert.equal(
    shouldRunDailyBackupNow({
      policy: freshPolicy,
      now: new Date('2026-12-16T00:02:10+08:00'),
      hasPendingChanges: true,
      jitterSeconds: 120,
      oldestPendingAt: mondaySaleIso,
    }),
    true
  );

  // After backup completes at 00:02:10 WITA, must NOT trigger again at 00:30 WITA or 09:30 WITA
  const backedUpPolicy = {
    ...freshPolicy,
    lastAutoBackupAt: '2026-12-16T00:02:10+08:00',
  };
  assert.equal(
    shouldRunDailyBackupNow({
      policy: backedUpPolicy,
      now: new Date('2026-12-16T00:30:00+08:00'),
      hasPendingChanges: true,
      oldestPendingAt: '2026-12-16T00:15:00+08:00',
    }),
    false
  );

  // Never triggers if zero pending changes
  assert.equal(
    shouldRunDailyBackupNow({
      policy: freshPolicy,
      now: new Date('2026-12-16T00:30:00+08:00'),
      hasPendingChanges: false,
      oldestPendingAt: mondaySaleIso,
    }),
    false
  );
});

test('shouldRunDailyBackupNow catches up missed 00:00 WITA backup the next day on login/online/background and never runs in REALTIME mode', () => {
  // Store backed up Monday 00:03 WITA, made sales Monday 16:00 WITA, then went offline overnight
  const missedMidnightPolicy = normalizeWorkspaceSyncPolicy({
    mode: 'DAILY_SCHEDULED',
    dailyBackupHour: 0,
    dailyBackupMinute: 0,
    timezone: 'Asia/Makassar',
    lastAutoBackupAt: '2026-12-15T00:03:00+08:00',
  });

  // Next morning Tuesday 08:15 WITA when app comes online or owner logs in -> MUST catch up immediately!
  assert.equal(
    shouldRunDailyBackupNow({
      policy: missedMidnightPolicy,
      now: new Date('2026-12-16T08:15:00+08:00'),
      hasPendingChanges: true,
      jitterSeconds: 250,
      oldestPendingAt: '2026-12-15T16:00:00+08:00',
    }),
    true
  );
  assert.equal(
    isMissedScheduledBackupPending({
      policy: missedMidnightPolicy,
      now: new Date('2026-12-16T08:15:00+08:00'),
      hasPendingChanges: true,
      oldestPendingAt: '2026-12-15T16:00:00+08:00',
    }),
    true
  );

  // Once caught up at Tuesday 08:15 WITA, new Tuesday sales wait until Wednesday 00:00 WITA
  const afterCatchUpPolicy = {
    ...missedMidnightPolicy,
    lastAutoBackupAt: '2026-12-16T08:15:30+08:00',
  };
  assert.equal(
    shouldRunDailyBackupNow({
      policy: afterCatchUpPolicy,
      now: new Date('2026-12-16T10:00:00+08:00'),
      hasPendingChanges: true,
      oldestPendingAt: '2026-12-16T09:10:00+08:00',
    }),
    false
  );

  assert.equal(DEFAULT_WORKSPACE_SYNC_POLICY.mode, 'DAILY_SCHEDULED');
  assert.equal(DEFAULT_WORKSPACE_SYNC_POLICY.dailyBackupHour, 0);
  assert.equal(DEFAULT_WORKSPACE_SYNC_POLICY.dailyBackupMinute, 0);
  assert.equal(DEFAULT_WORKSPACE_SYNC_POLICY.timezone, 'Asia/Makassar');

  assert.equal(
    shouldRunDailyBackupNow({
      policy: { ...DEFAULT_WORKSPACE_SYNC_POLICY, mode: 'REALTIME' },
      now: new Date('2026-12-16T00:30:00+08:00'),
      hasPendingChanges: true,
      oldestPendingAt: '2026-12-15T15:00:00+08:00',
    }),
    false
  );
});

test('getNextScheduledBackupLabel and estimateNeonCuSavings report clear 00:00 WITA schedule and 95% savings', () => {
  const policy = normalizeWorkspaceSyncPolicy({
    mode: 'DAILY_SCHEDULED',
    dailyBackupHour: 0,
    dailyBackupMinute: 0,
    timezone: 'Asia/Makassar',
  });
  // At Dec 15 16:00 WITA, next 00:00 WITA is tomorrow Dec 16 00:00 WITA
  const nextMidnight = getNextScheduledBackupLabel(policy, new Date('2026-12-15T16:00:00+08:00'));
  assert.equal(nextMidnight.isToday, false);
  assert.equal(nextMidnight.timeLabel, '00:00');
  assert.equal(nextMidnight.zoneLabel, 'WITA');
  assert.equal(nextMidnight.dateKey, '2026-12-16');

  // Custom evening slot (22:15 WITA) checked at 16:00 WITA -> today
  const customEvening = getNextScheduledBackupLabel(
    normalizeWorkspaceSyncPolicy({ dailyBackupHour: 22, dailyBackupMinute: 15, timezone: 'Asia/Makassar' }),
    new Date('2026-12-15T16:00:00+08:00')
  );
  assert.equal(customEvening.isToday, true);
  assert.equal(customEvening.timeLabel, '22:15');
  assert.equal(customEvening.zoneLabel, 'WITA');

  const savings = estimateNeonCuSavings('DAILY_SCHEDULED');
  assert.equal(savings.estimatedSavingsPct, 95);
  assert.equal(savings.estimatedDailyWakeups, 2);
});

test('getSmartDefaultSyncPolicy defaults Web, PWA, and APK (including F&B QR/KDS) to DAILY_SCHEDULED 00:00 WITA, and maps all 25 verticals', () => {
  assert.equal(ACTIVE_VERTICAL_DEFINITIONS.length, 25);
  for (const v of ACTIVE_VERTICAL_DEFINITIONS) {
    const info = getVerticalOfflineClassification(v.id);
    assert.ok(info.label.length > 0 && info.reason.length > 0);
  }

  assert.equal(
    getVerticalOfflineClassification('WARUNG_SEMBAKO').offlineClass,
    'FULL_LOCAL_DAILY'
  );
  assert.equal(
    getVerticalOfflineClassification('RESTORAN').offlineClass,
    'REALTIME_RECOMMENDED'
  );
  assert.equal(
    getVerticalOfflineClassification('TOKO_RETAIL').offlineClass,
    'HYBRID_PERIODIC'
  );

  const webWarung = getSmartDefaultSyncPolicy({
    vertical: 'WARUNG_SEMBAKO',
    runtime: 'WEB_BROWSER',
  });
  assert.equal(webWarung.mode, 'DAILY_SCHEDULED');
  assert.equal(webWarung.dailyBackupHour, 0);
  assert.equal(webWarung.timezone, 'Asia/Makassar');

  const apkWarung = getSmartDefaultSyncPolicy({
    vertical: 'WARUNG_SEMBAKO',
    runtime: 'CAPACITOR_ANDROID',
  });
  assert.equal(apkWarung.mode, 'DAILY_SCHEDULED');
  assert.equal(apkWarung.dailyBackupHour, 0);

  const pwaLaundry = getSmartDefaultSyncPolicy({
    vertical: 'LAUNDRY',
    runtime: 'PWA_STANDALONE',
  });
  assert.equal(pwaLaundry.mode, 'DAILY_SCHEDULED');

  const apkRestoQr = getSmartDefaultSyncPolicy({
    vertical: 'RESTORAN',
    runtime: 'CAPACITOR_ANDROID',
    activeAddOns: ['ADDON_RESTO_QR_KDS'],
  });
  assert.equal(apkRestoQr.mode, 'DAILY_SCHEDULED');

  const webMultiBranch = getSmartDefaultSyncPolicy({
    vertical: 'TOKO_RETAIL',
    runtime: 'WEB_BROWSER',
    activeAddOns: ['ADDON_EXTRA_BRANCH'],
  });
  assert.equal(webMultiBranch.mode, 'DAILY_SCHEDULED');
});
