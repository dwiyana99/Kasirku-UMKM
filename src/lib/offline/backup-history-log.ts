/**
 * KasirAkun UMKM — Per-Tenant Database Backup History Log
 *
 * Stores a compact rolling history (max 15 entries per tenant) of scheduled,
 * next-day login catch-up, and manual database backups so owners can inspect
 * whether yesterday's data was backed up, is currently running, or failed.
 */

export type BackupTriggerKind = 'SCHEDULED' | 'LOGIN_CATCHUP' | 'MANUAL' | 'REALTIME';
export type BackupLogStatus = 'IN_PROGRESS' | 'SUCCESS' | 'FAILED';

export interface BackupLogEntry {
  id: string;
  tenantId: string;
  trigger: BackupTriggerKind;
  status: BackupLogStatus;
  itemCount: number;
  startedAt: string;
  finishedAt?: string;
  note?: string;
  errorMessage?: string;
}

const STORAGE_KEY_PREFIX = 'kasirakun_backup_history_v1:';
const LOG_EVENT_NAME = 'kasirakun-backup-log-updated';
const MAX_ENTRIES_PER_TENANT = 15;

// In-memory mirror for environments without window.localStorage (e.g. Node unit tests / SSR)
const memoryFallbackStore = new Map<string, BackupLogEntry[]>();

function hasLocalStorage(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

function readRawList(tenantId: string): BackupLogEntry[] {
  const key = `${STORAGE_KEY_PREFIX}${tenantId}`;
  if (!hasLocalStorage()) {
    return [...(memoryFallbackStore.get(tenantId) ?? [])];
  }
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is BackupLogEntry =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        typeof item.tenantId === 'string' &&
        typeof item.startedAt === 'string'
    );
  } catch {
    return [];
  }
}

function writeRawList(tenantId: string, entries: BackupLogEntry[]): void {
  const trimmed = entries.slice(0, MAX_ENTRIES_PER_TENANT);
  const key = `${STORAGE_KEY_PREFIX}${tenantId}`;
  if (!hasLocalStorage()) {
    memoryFallbackStore.set(tenantId, trimmed);
    return;
  }
  try {
    window.localStorage.setItem(key, JSON.stringify(trimmed));
  } catch {
    memoryFallbackStore.set(tenantId, trimmed);
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(LOG_EVENT_NAME, { detail: { tenantId } }));
  }
}

export function readBackupHistoryLog(tenantId: string): BackupLogEntry[] {
  if (!tenantId) return [];
  return readRawList(tenantId);
}

export function startBackupLogEntry(params: {
  tenantId: string;
  trigger: BackupTriggerKind;
  itemCount: number;
  note?: string;
  now?: Date;
}): BackupLogEntry {
  const nowIso = (params.now ?? new Date()).toISOString();
  const entry: BackupLogEntry = {
    id: `bkp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    tenantId: params.tenantId,
    trigger: params.trigger,
    status: 'IN_PROGRESS',
    itemCount: Math.max(0, Math.floor(params.itemCount)),
    startedAt: nowIso,
    note: params.note,
  };
  const prev = readRawList(params.tenantId).map((item) =>
    item.status === 'IN_PROGRESS'
      ? {
          ...item,
          status: 'FAILED' as const,
          finishedAt: nowIso,
          errorMessage: item.errorMessage || 'Tergantikan proses backup berikutnya',
        }
      : item
  );
  writeRawList(params.tenantId, [entry, ...prev]);
  return entry;
}

export function completeBackupLogEntry(params: {
  tenantId: string;
  entryId: string;
  status: 'SUCCESS' | 'FAILED';
  itemCount?: number;
  note?: string;
  errorMessage?: string;
  now?: Date;
}): BackupLogEntry | null {
  const nowIso = (params.now ?? new Date()).toISOString();
  const list = readRawList(params.tenantId);
  let updated: BackupLogEntry | null = null;
  const next = list.map((item) => {
    if (item.id !== params.entryId) return item;
    updated = {
      ...item,
      status: params.status,
      itemCount:
        typeof params.itemCount === 'number'
          ? Math.max(0, Math.floor(params.itemCount))
          : item.itemCount,
      finishedAt: nowIso,
      note: params.note ?? item.note,
      errorMessage: params.status === 'FAILED' ? params.errorMessage : undefined,
    };
    return updated;
  });
  if (!updated) return null;
  writeRawList(params.tenantId, next);
  return updated;
}

export function subscribeBackupHistoryLog(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => listener();
  window.addEventListener(LOG_EVENT_NAME, handler);
  return () => window.removeEventListener(LOG_EVENT_NAME, handler);
}

export function formatBackupTriggerLabel(trigger: BackupTriggerKind): string {
  switch (trigger) {
    case 'SCHEDULED':
      return 'Otomatis Jadwal';
    case 'LOGIN_CATCHUP':
      return 'Susulan Login';
    case 'MANUAL':
      return 'Manual Pemilik';
    case 'REALTIME':
      return 'Langsung';
    default:
      return 'Otomatis';
  }
}

export function summarizeBackupStatus(params: {
  entries: BackupLogEntry[];
  lastAutoBackupAt?: string | null;
  pendingCount: number;
  isSyncing: boolean;
  isMissed: boolean;
  scheduleLabel: string;
}): {
  tone: 'emerald' | 'amber' | 'rose' | 'blue';
  badgeText: string;
  detailText: string;
} {
  const latest = params.entries[0] ?? null;

  if (params.isSyncing || latest?.status === 'IN_PROGRESS') {
    return {
      tone: 'blue',
      badgeText: 'Dalam Proses',
      detailText:
        latest?.trigger === 'LOGIN_CATCHUP'
          ? 'Sedang membackup otomatis data kemarin yang tertunda...'
          : 'Sedang mengirim data lokal ke database cloud...',
    };
  }

  if (latest?.status === 'FAILED' && params.pendingCount > 0) {
    return {
      tone: 'rose',
      badgeText: 'Gagal',
      detailText: latest.errorMessage || 'Backup terakhir gagal. Tekan Backup DB untuk mencoba lagi.',
    };
  }

  if (params.isMissed && params.pendingCount > 0) {
    return {
      tone: 'amber',
      badgeText: 'Susulan Tertunda',
      detailText: `Ada ${params.pendingCount} data dari jadwal ${params.scheduleLabel} sebelumnya, siap dibackup otomatis.`,
    };
  }

  if (latest?.status === 'SUCCESS') {
    const ts = latest.finishedAt || latest.startedAt;
    const formatted = new Date(ts).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
    return {
      tone: 'emerald',
      badgeText: 'Terbackup',
      detailText:
        params.pendingCount > 0
          ? `Terakhir berhasil ${formatted} · ${params.pendingCount} data hari ini dijadwalkan ${params.scheduleLabel}.`
          : `Data sudah dibackup ke cloud (${formatted}).`,
    };
  }

  if (params.lastAutoBackupAt) {
    const formatted = new Date(params.lastAutoBackupAt).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
    return {
      tone: 'emerald',
      badgeText: 'Terbackup',
      detailText:
        params.pendingCount > 0
          ? `Backup terakhir ${formatted} · ${params.pendingCount} data menunggu jadwal ${params.scheduleLabel}.`
          : `Semua data sudah dibackup (${formatted}).`,
    };
  }

  return {
    tone: params.pendingCount > 0 ? 'amber' : 'emerald',
    badgeText: params.pendingCount > 0 ? 'Menunggu Jadwal' : 'Siap',
    detailText:
      params.pendingCount > 0
        ? `${params.pendingCount} data lokal siap dibackup otomatis pukul ${params.scheduleLabel}.`
        : `Backup otomatis aktif sesuai jadwal ${params.scheduleLabel}.`,
  };
}

export function clearBackupHistoryLogForTests(): void {
  memoryFallbackStore.clear();
}
