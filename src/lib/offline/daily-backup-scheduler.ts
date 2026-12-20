/**
 * KasirAkun UMKM — Pure Daily Backup Scheduler & Neon CU-Hour Estimator
 *
 * Enables Local-First operation where:
 * - Login pulls workspace + Master Catalog bundle ONCE (checked via revision / ETag).
 * - Daytime operations (POS checkout, inventory, new products) write ONLY to local IndexedDB.
 * - Scheduled daily backup (default 00:00 WITA / Asia/Makassar UTC+8) wakes Neon PostgreSQL ONCE
 *   to flush all deltas.
 * - If the device is offline/inactive at 00:00 WITA, pending data automatically catches up the next
 *   day on login, reconnect (`online`), background/foreground wake (`visibilitychange` / Capacitor
 *   `appStateChange`), or immediately whenever the user clicks "Backup Sekarang".
 */

import type {
  AddOnModuleCode,
  BackupTimezoneId,
  BusinessVertical,
  WorkspaceSyncPolicy,
} from '../../types/domain.ts';

export type AppRuntimeKind = 'CAPACITOR_ANDROID' | 'PWA_STANDALONE' | 'WEB_BROWSER';
export type VerticalOfflineClass = 'FULL_LOCAL_DAILY' | 'HYBRID_PERIODIC' | 'REALTIME_RECOMMENDED';

export interface VerticalOfflineRecommendation {
  vertical: BusinessVertical;
  offlineClass: VerticalOfflineClass;
  defaultSyncModeOnMobile: WorkspaceSyncPolicy['mode'];
  label: string;
  reason: string;
}

export const DEFAULT_BACKUP_TIMEZONE: BackupTimezoneId = 'Asia/Makassar';

export const DEFAULT_WORKSPACE_SYNC_POLICY: WorkspaceSyncPolicy = {
  mode: 'DAILY_SCHEDULED',
  dailyBackupHour: 0, // 00:00 WITA (jam 12 malam WITA)
  dailyBackupMinute: 0,
  timezone: DEFAULT_BACKUP_TIMEZONE,
  syncMasterCatalogOnLogin: true,
  lastAutoBackupAt: null,
  lastMasterCatalogRevision: null,
  lastMasterCatalogSyncAt: null,
};

export function normalizeBackupTimezone(raw?: string | null): BackupTimezoneId {
  if (raw === 'Asia/Jakarta' || raw === 'Asia/Jayapura' || raw === 'Asia/Makassar') {
    return raw;
  }
  return DEFAULT_BACKUP_TIMEZONE;
}

/**
 * Indonesia has fixed UTC offsets with zero DST:
 * - WIB (Asia/Jakarta): UTC+7
 * - WITA (Asia/Makassar): UTC+8 (default)
 * - WIT (Asia/Jayapura): UTC+9
 */
export function getBackupTimezoneOffsetHours(timezone?: BackupTimezoneId | null): number {
  const tz = normalizeBackupTimezone(timezone);
  if (tz === 'Asia/Jakarta') return 7;
  if (tz === 'Asia/Jayapura') return 9;
  return 8;
}

export function getBackupTimezoneShortLabel(timezone?: BackupTimezoneId | null): 'WIB' | 'WITA' | 'WIT' {
  const tz = normalizeBackupTimezone(timezone);
  if (tz === 'Asia/Jakarta') return 'WIB';
  if (tz === 'Asia/Jayapura') return 'WIT';
  return 'WITA';
}

/**
 * Detects whether the app is currently running inside Capacitor Android APK,
 * an installed PWA (standalone display-mode), or standard desktop/mobile browser.
 */
export function detectNativeOrStandaloneRuntime(): AppRuntimeKind {
  if (typeof window === 'undefined') return 'WEB_BROWSER';

  const win = window as unknown as {
    Capacitor?: {
      isNativePlatform?: () => boolean;
      getPlatform?: () => string;
    };
    navigator?: Navigator & { standalone?: boolean };
  };

  if (
    win.Capacitor?.isNativePlatform?.() ||
    win.Capacitor?.getPlatform?.() === 'android' ||
    window.location?.protocol === 'capacitor:'
  ) {
    return 'CAPACITOR_ANDROID';
  }

  const hasMetaApiBase =
    typeof import.meta !== 'undefined' &&
    Boolean((import.meta as unknown as { env?: Record<string, unknown> })?.env?.VITE_API_BASE_URL);
  if (hasMetaApiBase && window.location?.hostname === 'localhost') {
    return 'CAPACITOR_ANDROID';
  }

  const isStandaloneDisplay =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  if (isStandaloneDisplay || win.navigator?.standalone === true) {
    return 'PWA_STANDALONE';
  }

  return 'WEB_BROWSER';
}

const REALTIME_FNB_VERTICALS = new Set<BusinessVertical>(['RESTORAN', 'KEDAI_MAKAN']);
const HYBRID_PERIODIC_VERTICALS = new Set<BusinessVertical>([
  'TOKO_RETAIL',
  'BAKERY_CATERING',
  'RENTAL_KENDARAAN',
  'SEWA_LAPANGAN',
  'HOMESTAY_VILLA',
]);

/**
 * Classifies all 22 UMKM verticals into FULL_LOCAL_DAILY, HYBRID_PERIODIC, or REALTIME_RECOMMENDED
 * to balance Neon Postgres CU-hour savings vs multi-screen live operations (QR Meja / KDS / Multi-Branch).
 */
export function getVerticalOfflineClassification(
  vertical: BusinessVertical
): VerticalOfflineRecommendation {
  if (REALTIME_FNB_VERTICALS.has(vertical)) {
    return {
      vertical,
      offlineClass: 'REALTIME_RECOMMENDED',
      defaultSyncModeOnMobile: 'DAILY_SCHEDULED',
      label: 'SSE Live (Kasir & Dapur) + Backup DB 00:00 WITA',
      reason:
        'Notifikasi QR Meja, Layar Dapur (KDS), Layar Pelanggan, dan QRIS Dinamis berjalan real-time via SSE/Upstash tanpa membangunkan Neon DB. Pembukuan & stok disimpan lokal lalu dibackup otomatis pukul 00:00 WITA atau menyusul besok saat online (hemat ~95% CU-hour).',
    };
  }

  if (HYBRID_PERIODIC_VERTICALS.has(vertical)) {
    return {
      vertical,
      offlineClass: 'HYBRID_PERIODIC',
      defaultSyncModeOnMobile: 'DAILY_SCHEDULED',
      label: 'SSE Live + Lokal & Backup DB 00:00 WITA',
      reason:
        'Transaksi kasir, booking jadwal & cek stok berjalan penuh di lokal, notifikasi QRIS/antar-layar jalan real-time via SSE, dan backup ke database Neon berjalan otomatis pukul 00:00 WITA atau menyusul otomatis saat login/online keesokan hari.',
    };
  }

  return {
    vertical,
    offlineClass: 'FULL_LOCAL_DAILY',
    defaultSyncModeOnMobile: 'DAILY_SCHEDULED',
    label: 'Full Lokal + Backup DB 00:00 WITA (Hemat 95%)',
    reason:
      'Cocok untuk Web, PWA, maupun Android APK/AAB: tarik katalog saat login, semua transaksi & tambah barang tersimpan lokal siang hari, dan backup otomatis ke Neon pukul 00:00 WITA (jika HP mati/offline, otomatis menyusul besok saat login atau online).',
  };
}

/**
 * Resolves the smart default sync policy for newly created or opened workspaces.
 * Defaults to DAILY_SCHEDULED ("Mode Hemat Database Neon", 00:00 WITA) across Web, PWA, and Android APK/AAB
 * for ALL 22 UMKM verticals — while live Kasir <-> Dapur <-> QR Meja <-> Customer Display
 * coordination runs over SSE / Upstash Redis with ZERO Neon DB wakeups.
 */
export function getSmartDefaultSyncPolicy(_params: {
  vertical: BusinessVertical;
  runtime?: AppRuntimeKind;
  hasQrOrMultiBranch?: boolean;
  activeAddOns?: AddOnModuleCode[];
}): WorkspaceSyncPolicy {
  return {
    ...DEFAULT_WORKSPACE_SYNC_POLICY,
    mode: 'DAILY_SCHEDULED',
    dailyBackupHour: 0,
    dailyBackupMinute: 0,
    timezone: DEFAULT_BACKUP_TIMEZONE,
    syncMasterCatalogOnLogin: true,
  };
}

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
    mode: raw?.mode === 'REALTIME' ? 'REALTIME' : 'DAILY_SCHEDULED',
    dailyBackupHour: hour,
    dailyBackupMinute: minute,
    timezone: normalizeBackupTimezone(raw?.timezone),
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

export function formatBackupScheduleWithZone(
  policy: Pick<WorkspaceSyncPolicy, 'dailyBackupHour' | 'dailyBackupMinute' | 'timezone'>
): string {
  return `${formatBackupTimeHHMM(policy)} ${getBackupTimezoneShortLabel(policy.timezone)}`;
}

export function parseBackupTimeInput(hhmm: string): { hour: number; minute: number } {
  const match = String(hhmm || '').trim().match(/^(\d{1,2}):(\d{1,2})$/);
  if (!match) return { hour: 0, minute: 0 };
  const hour = Math.min(23, Math.max(0, Number(match[1])));
  const minute = Math.min(59, Math.max(0, Number(match[2])));
  return { hour, minute };
}

function formatZonedDateKey(utcMs: number, offsetHours: number): string {
  const shifted = new Date(utcMs + offsetHours * 3_600_000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Computes the most recent scheduled backup slot (<= now) and the next scheduled slot (> now)
 * anchored strictly to the configured Indonesian timezone (default WITA / UTC+8),
 * independent of the user's browser or OS timezone.
 */
export function resolveBackupSlotBoundsMs(
  policy: Pick<WorkspaceSyncPolicy, 'dailyBackupHour' | 'dailyBackupMinute' | 'timezone'>,
  now: Date = new Date()
): {
  mostRecentSlotMs: number;
  nextSlotMs: number;
  todaySlotMs: number;
  offsetHours: number;
  zoneLabel: 'WIB' | 'WITA' | 'WIT';
} {
  const offsetHours = getBackupTimezoneOffsetHours(policy.timezone);
  const offsetMs = offsetHours * 3_600_000;
  const nowMs = now.getTime();
  const shiftedNow = new Date(nowMs + offsetMs);

  const todaySlotMs =
    Date.UTC(
      shiftedNow.getUTCFullYear(),
      shiftedNow.getUTCMonth(),
      shiftedNow.getUTCDate(),
      Math.min(23, Math.max(0, Math.floor(policy.dailyBackupHour))),
      Math.min(59, Math.max(0, Math.floor(policy.dailyBackupMinute))),
      0,
      0
    ) - offsetMs;

  const dayMs = 24 * 3_600_000;
  const mostRecentSlotMs = nowMs >= todaySlotMs ? todaySlotMs : todaySlotMs - dayMs;
  const nextSlotMs = mostRecentSlotMs + dayMs;

  return {
    mostRecentSlotMs,
    nextSlotMs,
    todaySlotMs,
    offsetHours,
    zoneLabel: getBackupTimezoneShortLabel(policy.timezone),
  };
}

/**
 * Computes a deterministic per-tenant offset (default 0..299 seconds = 5 minutes)
 * so thousands of stores backing up at 00:00 WITA spread cleanly without hitting Neon in the same second.
 */
export function computeTenantBackupJitterSeconds(
  tenantId: string,
  windowSeconds = 300
): number {
  const cap = Math.max(1, Math.floor(windowSeconds));
  const clean = String(tenantId || '').trim().toLowerCase();
  if (!clean) return 0;
  let hash = 2166136261;
  for (let i = 0; i < clean.length; i++) {
    hash ^= clean.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % cap;
}

/**
 * Determines whether the scheduled daily backup should fire right now.
 * Timezone-anchored to WITA (UTC+8, default 00:00 WITA) using `mostRecentSlotMs`:
 * - Only applies when `mode === 'DAILY_SCHEDULED'` and `hasPendingChanges === true`.
 * - Never fires twice for the same cycle once `lastAutoBackupAt >= mostRecentSlotMs`.
 * - Respects per-tenant anti-thundering-herd jitter right after the scheduled minute.
 * - Fires automatically right at 00:00 WITA (+ jitter) when online, OR catches up immediately
 *   the next day on login, reconnect (`online`), or background/foreground wake if the device
 *   was offline/inactive at midnight!
 * - Prevents false Day-1 wakeups when a brand-new tenant records daytime sales AFTER today's 00:00 WITA.
 */
export function shouldRunDailyBackupNow(params: {
  policy: WorkspaceSyncPolicy;
  now?: Date;
  hasPendingChanges: boolean;
  jitterSeconds?: number;
  /** Optional ISO timestamp of the oldest unbacked-up local change */
  oldestPendingAt?: string | null;
}): boolean {
  const policy = normalizeWorkspaceSyncPolicy(params.policy);
  if (policy.mode !== 'DAILY_SCHEDULED') return false;
  if (!params.hasPendingChanges) return false;

  const now = params.now ?? new Date();
  const { mostRecentSlotMs } = resolveBackupSlotBoundsMs(policy, now);
  const jitterMs = Math.max(0, Math.floor(params.jitterSeconds ?? 0)) * 1000;

  const lastBackup = policy.lastAutoBackupAt ? new Date(policy.lastAutoBackupAt) : null;
  const lastBackupValid = lastBackup && !Number.isNaN(lastBackup.getTime()) ? lastBackup : null;

  // Already backed up in this cycle (>= mostRecentSlotMs)
  if (lastBackupValid && lastBackupValid.getTime() >= mostRecentSlotMs) {
    return false;
  }

  // Still inside the post-midnight jitter window (e.g. 00:00:00..00:04:59 WITA)
  if (now.getTime() < mostRecentSlotMs + jitterMs) {
    return false;
  }

  // When oldestPendingAt is known, only fire if pending data existed BEFORE mostRecentSlotMs
  // (so daytime sales made at 09:00 WITA wait for the NEXT 00:00 WITA, while yesterday's
  // sales caught at 00:01 WITA or 08:00 WITA next morning fire immediately!).
  if (params.oldestPendingAt) {
    const oldestMs = Date.parse(params.oldestPendingAt);
    if (Number.isFinite(oldestMs)) {
      return oldestMs < mostRecentSlotMs;
    }
  }

  // Fallback when oldestPendingAt isn't provided: fire if previous backup predates mostRecentSlotMs
  if (lastBackupValid) {
    return lastBackupValid.getTime() < mostRecentSlotMs;
  }

  return true;
}

/**
 * Helper for UI indicators: returns true when pending local changes missed the last scheduled
 * backup slot (e.g., device was offline at 00:00 WITA) and are queued for immediate catch-up.
 */
export function isMissedScheduledBackupPending(params: {
  policy: WorkspaceSyncPolicy;
  now?: Date;
  hasPendingChanges: boolean;
  oldestPendingAt?: string | null;
}): boolean {
  return shouldRunDailyBackupNow({
    ...params,
    jitterSeconds: 0,
  });
}

export function getNextScheduledBackupLabel(
  policy: WorkspaceSyncPolicy,
  now: Date = new Date()
): { dateKey: string; timeLabel: string; zoneLabel: 'WIB' | 'WITA' | 'WIT'; isToday: boolean } {
  const norm = normalizeWorkspaceSyncPolicy(policy);
  const timeLabel = formatBackupTimeHHMM(norm);
  const { nextSlotMs, offsetHours, zoneLabel } = resolveBackupSlotBoundsMs(norm, now);
  const todayDateKey = formatZonedDateKey(now.getTime(), offsetHours);
  const nextDateKey = formatZonedDateKey(nextSlotMs, offsetHours);

  return {
    dateKey: nextDateKey,
    timeLabel,
    zoneLabel,
    isToday: nextDateKey === todayDateKey,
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
      estimatedDailyWakeups: 2, // 1x login + 1x scheduled daily backup (00:00 WITA or next-day catch-up)
      estimatedActiveMinutesPerDay: 11, // ~5m idle after login + ~5m idle after batch backup
      estimatedSavingsPct: 95,
      summary:
        'Database Neon hanya aktif saat login & backup 00:00 WITA (~11 menit/hari), hemat hingga 95% CU-hour.',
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
