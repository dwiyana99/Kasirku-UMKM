/**
 * KasirAkun UMKM — Pure Daily Backup Scheduler & Neon CU-Hour Estimator
 *
 * Enables Local-First operation where:
 * - Login pulls workspace + Master Catalog bundle ONCE (checked via revision).
 * - Daytime operations (POS checkout, inventory, new products) write ONLY to local IndexedDB.
 * - Scheduled daily backup hour (e.g. 22:00) wakes Neon PostgreSQL ONCE to flush all deltas.
 */

import type { WorkspaceSyncPolicy } from '../../types/domain.ts';

export const DEFAULT_WORKSPACE_SYNC_POLICY: WorkspaceSyncPolicy = {
  mode: 'REALTIME',
  dailyBackupHour: 22,
  dailyBackupMinute: 0,
  syncMasterCatalogOnLogin: true,
  lastAutoBackupAt: null,
  lastMasterCatalogRevision: null,
  lastMasterCatalogSyncAt: null,
};

export function normalizeWorkspaceSyncPolicy(
  raw?: Partial<WorkspaceSyncPolicy> | null
): WorkspaceSyncPolicy {
  const hour = Number.isFinite(raw?.dailyBackupHour)
    ? Math.min(23, Math.max(0, Math.floor(Number(raw!.dailyBackupHour))))
    : DEFAULT_WORKSPACE_SYNC_POLICY.dailyBackupHour;
  const minute = Number.isFinite(raw?.dailyBackupMinute)
    ? Math.min(59, Math.max(0, Math.floor(Number(raw!.dailyBackupMinute))))
    : DEFAULT_WORKSPACE_SYNC_POLICY.dailyBackupMinute;

  return {
    mode: raw?.mode === 'DAILY_SCHEDULED' ? 'DAILY_SCHEDULED' : 'REALTIME',
    dailyBackupHour: hour,
    dailyBackupMinute: minute,
    syncMasterCatalogOnLogin:
      typeof raw?.syncMasterCatalogOnLogin === 'boolean' ? raw.syncMasterCatalogOnLogin : true,
    lastAutoBackupAt: raw?.lastAutoBackupAt ?? null,
    lastMasterCatalogRevision: raw?.lastMasterCatalogRevision ?? null,
    lastMasterCatalogSyncAt: raw?.lastMasterCatalogSyncAt ?? null,
  };
}

export function formatBackupTimeHHMM(policy: Pick<WorkspaceSyncPolicy, 'dailyBackupHour' | 'dailyBackupMinute'>): string {
  const hh = String(Math.min(23, Math.max(0, Math.floor(policy.dailyBackupHour)))).padStart(2, '0');
  const mm = String(Math.min(59, Math.max(0, Math.floor(policy.dailyBackupMinute)))).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function parseBackupTimeInput(hhmm: string): { hour: number; minute: number } {
  const match = String(hhmm || '').trim().match(/^(\d{1,2}):(\d{1,2})$/);
  if (!match) return { hour: 22, minute: 0 };
  const hour = Math.min(23, Math.max(0, Number(match[1])));
  const minute = Math.min(59, Math.max(0, Number(match[2])));
  return { hour, minute };
}

function getLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Determines whether the scheduled daily backup should fire right now.
 * Rules:
 * - Only applies when `mode === 'DAILY_SCHEDULED'` and `hasPendingChanges === true`.
 * - Runs once per local calendar day once current local time >= `dailyBackupHour:dailyBackupMinute`.
 * - Also catches up if the previous day's scheduled backup was missed (lastAutoBackupAt is before yesterday's backup slot or missing).
 */
export function shouldRunDailyBackupNow(params: {
  policy: WorkspaceSyncPolicy;
  now?: Date;
  hasPendingChanges: boolean;
}): boolean {
  const policy = normalizeWorkspaceSyncPolicy(params.policy);
  if (policy.mode !== 'DAILY_SCHEDULED') return false;
  if (!params.hasPendingChanges) return false;

  const now = params.now ?? new Date();
  const todaySlot = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    policy.dailyBackupHour,
    policy.dailyBackupMinute,
    0,
    0
  );

  const lastBackup = policy.lastAutoBackupAt ? new Date(policy.lastAutoBackupAt) : null;
  const lastBackupValid = lastBackup && !Number.isNaN(lastBackup.getTime()) ? lastBackup : null;

  // Already backed up today after today's scheduled slot
  if (lastBackupValid && lastBackupValid.getTime() >= todaySlot.getTime()) {
    return false;
  }

  // Case A: Current time has reached or passed today's scheduled slot
  if (now.getTime() >= todaySlot.getTime()) {
    return true;
  }

  // Case B: Catch-up for a missed backup from yesterday (e.g., device was turned off at 22:00 yesterday)
  const yesterdaySlot = new Date(todaySlot.getTime() - 24 * 60 * 60 * 1000);
  if (lastBackupValid && lastBackupValid.getTime() < yesterdaySlot.getTime()) {
    return true;
  }

  return false;
}

export function getNextScheduledBackupLabel(
  policy: WorkspaceSyncPolicy,
  now: Date = new Date()
): { dateKey: string; timeLabel: string; isToday: boolean } {
  const norm = normalizeWorkspaceSyncPolicy(policy);
  const timeLabel = formatBackupTimeHHMM(norm);
  const todaySlot = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    norm.dailyBackupHour,
    norm.dailyBackupMinute,
    0,
    0
  );

  const lastBackup = norm.lastAutoBackupAt ? new Date(norm.lastAutoBackupAt) : null;
  const backedUpAfterTodaySlot =
    lastBackup && !Number.isNaN(lastBackup.getTime()) && lastBackup.getTime() >= todaySlot.getTime();

  if (now.getTime() < todaySlot.getTime() && !backedUpAfterTodaySlot) {
    return {
      dateKey: getLocalDateKey(todaySlot),
      timeLabel,
      isToday: true,
    };
  }

  const tomorrowSlot = new Date(todaySlot.getTime() + 24 * 60 * 60 * 1000);
  return {
    dateKey: getLocalDateKey(tomorrowSlot),
    timeLabel,
    isToday: false,
  };
}

export function estimateNeonCuSavings(mode: WorkspaceSyncPolicy['mode']): {
  estimatedDailyWakeups: number;
  estimatedActiveMinutesPerDay: number;
  estimatedSavingsPct: number;
  summary: string;
} {
  if (mode === 'DAILY_SCHEDULED') {
    return {
      estimatedDailyWakeups: 2, // 1x login + 1x scheduled daily backup
      estimatedActiveMinutesPerDay: 11, // ~5m idle after login + ~5m idle after batch backup
      estimatedSavingsPct: 95,
      summary:
        'Database Neon hanya aktif saat login & jam backup harian (~11 menit/hari), hemat hingga 95% CU-hour.',
    };
  }
  return {
    estimatedDailyWakeups: 48,
    estimatedActiveMinutesPerDay: 360,
    estimatedSavingsPct: 0,
    summary:
      'Setiap transaksi & edit barang langsung menulis ke database server secara real-time.',
  };
}
