/**
 * Centralized System Activity Log Store with Strict 7-Day Auto-Retention,
 * PostgreSQL Auto-Backup, Downloadable Copies (JSON/CSV), and Neon Object Storage Archive.
 *
 * Records:
 * - All user activities & data changes
 * - All Master Admin actions
 * - All login attempts (success, failed password/OTP/QR, blocked brute-force/fraud)
 * - System & UI errors
 * - Automatic & manual backup snapshots
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Prisma } from '@prisma/client';
import { getPrismaClient, isNeonWarm } from '../prisma.ts';
import { uploadArchiveToStorage } from '../storage/s3-client.ts';

export const SYSTEM_LOG_RETENTION_DAYS = 7;
export const SYSTEM_LOG_RETENTION_MS = SYSTEM_LOG_RETENTION_DAYS * 24 * 60 * 60 * 1000;
const MAX_IN_MEMORY_LOGS = 8000;
const MAX_BACKUP_RECORDS = 50;

export type SystemLogCategory =
  | 'AUTH_LOGIN'
  | 'MASTER_ACTION'
  | 'USER_ACTION'
  | 'TRANSACTION'
  | 'DATA_CHANGE'
  | 'APP_ERROR'
  | 'BACKUP';

export type SystemLogStatus = 'SUCCESS' | 'WARNING' | 'FAILED' | 'ERROR';

export interface SystemActivityLogEntry {
  id: string;
  actorEmail: string;
  actorName: string;
  actorRole: 'MASTER_ADMIN' | 'OWNER' | 'STAFF' | 'GUEST' | 'SYSTEM';
  tenantId: string;
  category: SystemLogCategory;
  action: string;
  status: SystemLogStatus;
  summary: string;
  ipAddress: string;
  userAgent: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface SystemLogBackupRecord {
  id: string;
  triggerType: 'AUTO_BACKUP' | 'MANUAL_DB_BACKUP' | 'OBJECT_STORAGE_ARCHIVE';
  recordCount: number;
  purgedCount: number;
  storageType: 'DATABASE' | 'NEON_OBJECT_STORAGE' | 'LOCAL_FALLBACK';
  objectKey: string | null;
  objectUrl: string | null;
  createdBy: string;
  createdAt: string;
}

export interface SystemLogQueryFilter {
  email?: string;
  actorRole?: string;
  category?: string;
  status?: string;
  q?: string;
  days?: number;
  limit?: number;
  offset?: number;
}

/**
 * Pure helper: strips entries older than retentionDays (default 7 days).
 */
export function pruneExpiredSystemLogs(
  entries: SystemActivityLogEntry[],
  nowMs: number = Date.now(),
  retentionDays: number = SYSTEM_LOG_RETENTION_DAYS,
): { kept: SystemActivityLogEntry[]; purgedCount: number } {
  const cutoffMs = nowMs - Math.max(1, retentionDays) * 24 * 60 * 60 * 1000;
  const kept: SystemActivityLogEntry[] = [];
  let purgedCount = 0;
  for (const entry of entries) {
    const ts = Date.parse(entry.createdAt);
    if (!Number.isFinite(ts) || ts < cutoffMs) {
      purgedCount += 1;
    } else {
      kept.push(entry);
    }
  }
  return { kept, purgedCount };
}

/**
 * Pure helper: formats system logs into RFC 4180 CSV with UTF-8 BOM for Excel.
 */
export function formatSystemLogsAsCsv(entries: SystemActivityLogEntry[]): string {
  const header = [
    'Waktu',
    'Email Pengguna',
    'Nama',
    'Peran',
    'ID Usaha',
    'Kategori',
    'Aktivitas',
    'Status',
    'Ringkasan',
    'IP',
  ];
  const escapeCsv = (val: unknown): string => {
    const str = String(val ?? '').replace(/\r?\n/g, ' ');
    if (/[",]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const rows = entries.map((e) =>
    [
      e.createdAt,
      e.actorEmail,
      e.actorName,
      e.actorRole,
      e.tenantId,
      e.category,
      e.action,
      e.status,
      e.summary,
      e.ipAddress,
    ]
      .map(escapeCsv)
      .join(','),
  );
  return `\uFEFF${header.join(',')}\n${rows.join('\n')}`;
}

/**
 * Pure helper: filter logs by actorEmail, actorRole, category, status, free text, and lookback window.
 */
export function filterSystemLogs(
  entries: SystemActivityLogEntry[],
  filter: SystemLogQueryFilter,
  nowMs: number = Date.now(),
): SystemActivityLogEntry[] {
  const days = Math.min(SYSTEM_LOG_RETENTION_DAYS, Math.max(1, Number(filter.days || SYSTEM_LOG_RETENTION_DAYS)));
  const cutoffMs = nowMs - days * 24 * 60 * 60 * 1000;
  const emailFilter = (filter.email || '').trim().toLowerCase();
  const roleFilter = (filter.actorRole || '').trim().toUpperCase();
  const catFilter = (filter.category || '').trim().toUpperCase();
  const statusFilter = (filter.status || '').trim().toUpperCase();
  const qFilter = (filter.q || '').trim().toLowerCase();

  return entries.filter((e) => {
    const ts = Date.parse(e.createdAt);
    if (!Number.isFinite(ts) || ts < cutoffMs) return false;
    if (emailFilter && !e.actorEmail.toLowerCase().includes(emailFilter)) return false;
    if (roleFilter && roleFilter !== 'ALL' && e.actorRole.toUpperCase() !== roleFilter) return false;
    if (catFilter && catFilter !== 'ALL' && e.category.toUpperCase() !== catFilter) return false;
    if (statusFilter && statusFilter !== 'ALL' && e.status.toUpperCase() !== statusFilter) return false;
    if (qFilter) {
      const hay = `${e.actorEmail} ${e.actorName} ${e.action} ${e.summary} ${e.ipAddress} ${e.tenantId}`.toLowerCase();
      if (!hay.includes(qFilter)) return false;
    }
    return true;
  });
}

function resolveLogFilePath(): string {
  const baseDir = process.env.VERCEL ? '/tmp' : path.join(process.cwd(), '.data');
  try {
    if (!fs.existsSync(baseDir)) {
      fs.mkdirSync(baseDir, { recursive: true });
    }
  } catch {
    // Fallback to /tmp if workspace dir is read-only
    return '/tmp/kasirakun-system-activity-logs.json';
  }
  return path.join(baseDir, 'system-activity-logs.json');
}

interface PersistedLogFile {
  logs: SystemActivityLogEntry[];
  backups: SystemLogBackupRecord[];
  lastAutoBackupAt: string | null;
}

let pgTablesChecked = false;
let pgTablesReady = false;

async function ensureSystemLogPostgresTables(): Promise<boolean> {
  if (pgTablesChecked) return pgTablesReady;
  const prisma = getPrismaClient();
  if (!prisma) {
    pgTablesChecked = true;
    pgTablesReady = false;
    return false;
  }
  try {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS system_activity_logs (
        id VARCHAR(64) PRIMARY KEY,
        actor_email VARCHAR(180),
        actor_name VARCHAR(150),
        actor_role VARCHAR(40) NOT NULL DEFAULT 'USER',
        tenant_id VARCHAR(80),
        category VARCHAR(40) NOT NULL DEFAULT 'USER_ACTION',
        action VARCHAR(100) NOT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'SUCCESS',
        summary TEXT NOT NULL,
        ip_address VARCHAR(64),
        user_agent VARCHAR(250),
        metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await prisma.$executeRawUnsafe(
      `CREATE INDEX IF NOT EXISTS idx_sys_logs_created_at ON system_activity_logs (created_at DESC);`,
    );
    await prisma.$executeRawUnsafe(
      `CREATE INDEX IF NOT EXISTS idx_sys_logs_actor_created ON system_activity_logs (actor_email, created_at DESC);`,
    );
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS system_log_backups (
        id VARCHAR(64) PRIMARY KEY,
        trigger_type VARCHAR(30) NOT NULL DEFAULT 'AUTO_BACKUP',
        record_count INTEGER NOT NULL DEFAULT 0,
        purged_count INTEGER NOT NULL DEFAULT 0,
        storage_type VARCHAR(30) NOT NULL DEFAULT 'DATABASE',
        object_key VARCHAR(255),
        object_url TEXT,
        created_by VARCHAR(180),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    pgTablesChecked = true;
    pgTablesReady = true;
    return true;
  } catch {
    pgTablesChecked = true;
    pgTablesReady = false;
    return false;
  }
}

class SystemActivityLogStore {
  private logs: SystemActivityLogEntry[] = [];
  private backups: SystemLogBackupRecord[] = [];
  private lastAutoBackupAt: string | null = null;
  private loaded = false;
  private hasUnsyncedDbLogs = false;

  private ensureLoaded(): void {
    if (this.loaded) return;
    this.loaded = true;
    try {
      const filePath = resolveLogFilePath();
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<PersistedLogFile>;
        if (Array.isArray(parsed.logs)) {
          const pruned = pruneExpiredSystemLogs(parsed.logs);
          this.logs = pruned.kept.slice(0, MAX_IN_MEMORY_LOGS);
        }
        if (Array.isArray(parsed.backups)) {
          this.backups = parsed.backups.slice(0, MAX_BACKUP_RECORDS);
        }
        if (typeof parsed.lastAutoBackupAt === 'string') {
          this.lastAutoBackupAt = parsed.lastAutoBackupAt;
        }
      }
    } catch {
      this.logs = [];
      this.backups = [];
    }
  }

  private persistLocal(): void {
    try {
      const filePath = resolveLogFilePath();
      const payload: PersistedLogFile = {
        logs: this.logs.slice(0, MAX_IN_MEMORY_LOGS),
        backups: this.backups.slice(0, MAX_BACKUP_RECORDS),
        lastAutoBackupAt: this.lastAutoBackupAt,
      };
      fs.writeFileSync(filePath, JSON.stringify(payload), 'utf8');
    } catch {
      // Ignore read-only filesystem errors in serverless edge environments
    }
  }

  record(input: {
    actorEmail?: string;
    actorName?: string;
    actorRole?: SystemActivityLogEntry['actorRole'];
    tenantId?: string;
    category: SystemLogCategory;
    action: string;
    status?: SystemLogStatus;
    summary: string;
    ipAddress?: string;
    userAgent?: string;
    metadata?: Record<string, unknown>;
  }): SystemActivityLogEntry {
    this.ensureLoaded();
    const now = new Date();
    const entry: SystemActivityLogEntry = {
      id: `slog_${now.getTime()}_${crypto.randomBytes(4).toString('hex')}`,
      actorEmail: String(input.actorEmail || 'anonim@kasirakun.id').slice(0, 180),
      actorName: String(input.actorName || 'Pengguna').slice(0, 150),
      actorRole: input.actorRole || 'OWNER',
      tenantId: String(input.tenantId || '').slice(0, 80),
      category: input.category,
      action: String(input.action || 'ACTIVITY').slice(0, 100),
      status: input.status || 'SUCCESS',
      summary: String(input.summary || '').slice(0, 1000),
      ipAddress: String(input.ipAddress || '').slice(0, 64),
      userAgent: String(input.userAgent || '').slice(0, 250),
      metadata: input.metadata || {},
      createdAt: now.toISOString(),
    };

    const pruned = pruneExpiredSystemLogs(this.logs, now.getTime());
    this.logs = [entry, ...pruned.kept].slice(0, MAX_IN_MEMORY_LOGS);
    this.persistLocal();

    // Neon Economy Mode: only mirror immediately if Neon compute is ALREADY warm (0 cold wakeups).
    // Otherwise buffer locally and flush during the daily 00:00 WITA backup or manual Master backup.
    if (isNeonWarm()) {
      void this.persistSingleToPostgres(entry);
    } else {
      this.hasUnsyncedDbLogs = true;
    }
    return entry;
  }

  private async persistSingleToPostgres(entry: SystemActivityLogEntry): Promise<void> {
    const ready = await ensureSystemLogPostgresTables();
    if (!ready) return;
    const prisma = getPrismaClient();
    if (!prisma) return;
    try {
      const metaStr = JSON.stringify(entry.metadata || {});
      await prisma.$executeRaw(
        Prisma.sql`
          INSERT INTO system_activity_logs (
            id, actor_email, actor_name, actor_role, tenant_id, category,
            action, status, summary, ip_address, user_agent, metadata_json, created_at
          ) VALUES (
            ${entry.id}, ${entry.actorEmail}, ${entry.actorName}, ${entry.actorRole},
            ${entry.tenantId}, ${entry.category}, ${entry.action}, ${entry.status},
            ${entry.summary}, ${entry.ipAddress}, ${entry.userAgent}, ${metaStr}::jsonb,
            ${new Date(entry.createdAt)}
          )
          ON CONFLICT (id) DO NOTHING
        `,
      );
    } catch {
      // Never crash request flow on background log sync failure
    }
  }

  async query(filter: SystemLogQueryFilter = {}): Promise<{
    items: SystemActivityLogEntry[];
    total: number;
    retentionDays: number;
    summary: {
      totalLast7Days: number;
      loginAttempts: number;
      failedLogins: number;
      masterActions: number;
      errorEvents: number;
      uniqueUsers: string[];
    };
    backups: SystemLogBackupRecord[];
    lastAutoBackupAt: string | null;
    storageEngine: 'NEON_POSTGRES' | 'LOCAL_JSON';
  }> {
    this.ensureLoaded();
    const pruned = pruneExpiredSystemLogs(this.logs);
    if (pruned.purgedCount > 0) {
      this.logs = pruned.kept;
      this.persistLocal();
    }

    // Hydrate recent rows from Postgres if available so multi-instance deploys share history
    let storageEngine: 'NEON_POSTGRES' | 'LOCAL_JSON' = 'LOCAL_JSON';
    const ready = await ensureSystemLogPostgresTables();
    if (ready) {
      const prisma = getPrismaClient();
      if (prisma) {
        storageEngine = 'NEON_POSTGRES';
        try {
          const rows = await prisma.$queryRaw<
            Array<{
              id: string;
              actor_email: string | null;
              actor_name: string | null;
              actor_role: string;
              tenant_id: string | null;
              category: string;
              action: string;
              status: string;
              summary: string;
              ip_address: string | null;
              user_agent: string | null;
              metadata_json: Record<string, unknown> | null;
              created_at: Date;
            }>
          >(
            Prisma.sql`
              SELECT id, actor_email, actor_name, actor_role, tenant_id, category,
                     action, status, summary, ip_address, user_agent, metadata_json, created_at
              FROM system_activity_logs
              WHERE created_at >= NOW() - INTERVAL '7 days'
              ORDER BY created_at DESC
              LIMIT 1500
            `,
          );
          const mergedMap = new Map<string, SystemActivityLogEntry>();
          for (const e of this.logs) mergedMap.set(e.id, e);
          for (const r of rows) {
            if (!mergedMap.has(r.id)) {
              mergedMap.set(r.id, {
                id: r.id,
                actorEmail: r.actor_email || 'anonim@kasirakun.id',
                actorName: r.actor_name || 'Pengguna',
                actorRole: (r.actor_role as SystemActivityLogEntry['actorRole']) || 'OWNER',
                tenantId: r.tenant_id || '',
                category: (r.category as SystemLogCategory) || 'USER_ACTION',
                action: r.action,
                status: (r.status as SystemLogStatus) || 'SUCCESS',
                summary: r.summary,
                ipAddress: r.ip_address || '',
                userAgent: r.user_agent || '',
                metadata: (r.metadata_json && typeof r.metadata_json === 'object' ? r.metadata_json : {}),
                createdAt: new Date(r.created_at).toISOString(),
              });
            }
          }
          this.logs = Array.from(mergedMap.values())
            .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
            .slice(0, MAX_IN_MEMORY_LOGS);
        } catch {
          // Keep in-memory logs
        }
      }
    }

    const filtered = filterSystemLogs(this.logs, filter);
    const limit = Math.min(500, Math.max(1, Number(filter.limit || 100)));
    const offset = Math.max(0, Number(filter.offset || 0));
    const uniqueUsersSet = new Set<string>();
    let loginAttempts = 0;
    let failedLogins = 0;
    let masterActions = 0;
    let errorEvents = 0;

    for (const item of this.logs) {
      if (item.actorEmail) uniqueUsersSet.add(item.actorEmail);
      if (item.category === 'AUTH_LOGIN') {
        loginAttempts += 1;
        if (item.status === 'FAILED' || item.status === 'ERROR' || item.status === 'WARNING') {
          failedLogins += 1;
        }
      }
      if (item.actorRole === 'MASTER_ADMIN' || item.category === 'MASTER_ACTION') {
        masterActions += 1;
      }
      if (item.category === 'APP_ERROR' || item.status === 'ERROR') {
        errorEvents += 1;
      }
    }

    return {
      items: filtered.slice(offset, offset + limit),
      total: filtered.length,
      retentionDays: SYSTEM_LOG_RETENTION_DAYS,
      summary: {
        totalLast7Days: this.logs.length,
        loginAttempts,
        failedLogins,
        masterActions,
        errorEvents,
        uniqueUsers: Array.from(uniqueUsersSet).sort(),
      },
      backups: this.backups.slice(0, 20),
      lastAutoBackupAt: this.lastAutoBackupAt,
      storageEngine,
    };
  }

  /**
   * Syncs active logs to PostgreSQL and strictly purges any record older than 7 days.
   */
  async backupAndPurge(params: {
    triggerType: 'AUTO_BACKUP' | 'MANUAL_DB_BACKUP';
    createdBy: string;
  }): Promise<{
    ok: boolean;
    recordCount: number;
    purgedCount: number;
    storageType: 'DATABASE' | 'LOCAL_FALLBACK';
    backup: SystemLogBackupRecord;
    message: string;
  }> {
    this.ensureLoaded();
    const now = new Date();
    const prunedLocal = pruneExpiredSystemLogs(this.logs, now.getTime());
    this.logs = prunedLocal.kept;
    let totalPurged = prunedLocal.purgedCount;
    let storageType: 'DATABASE' | 'LOCAL_FALLBACK' = 'LOCAL_FALLBACK';

    // Neon Economy Mode: skip cold-waking PostgreSQL on idle AUTO_BACKUP when no unsynced logs exist
    const shouldTouchPostgres =
      params.triggerType === 'MANUAL_DB_BACKUP' ||
      this.hasUnsyncedDbLogs ||
      isNeonWarm();

    if (shouldTouchPostgres) {
      const ready = await ensureSystemLogPostgresTables();
      if (ready) {
        const prisma = getPrismaClient();
        if (prisma) {
          storageType = 'DATABASE';
          try {
            // 1. Delete entries older than 7 days from PostgreSQL
            const deletedCount = await prisma.$executeRawUnsafe(
              `DELETE FROM system_activity_logs WHERE created_at < NOW() - INTERVAL '7 days';`,
            );
            if (typeof deletedCount === 'number' && deletedCount > 0) {
              totalPurged += deletedCount;
            }

            // 2. Ensure recent in-memory logs are synced to DB
            for (const entry of this.logs.slice(0, 400)) {
              await this.persistSingleToPostgres(entry);
            }
            this.hasUnsyncedDbLogs = false;
          } catch {
            storageType = 'LOCAL_FALLBACK';
          }
        }
      }
    }

    const backupRecord: SystemLogBackupRecord = {
      id: `slogbak_${now.getTime()}_${crypto.randomBytes(3).toString('hex')}`,
      triggerType: params.triggerType,
      recordCount: this.logs.length,
      purgedCount: totalPurged,
      storageType,
      objectKey: null,
      objectUrl: null,
      createdBy: params.createdBy,
      createdAt: now.toISOString(),
    };

    this.backups = [backupRecord, ...this.backups].slice(0, MAX_BACKUP_RECORDS);
    this.lastAutoBackupAt = now.toISOString();
    this.persistLocal();

    if (storageType === 'DATABASE') {
      const prisma = getPrismaClient();
      if (prisma) {
        try {
          await prisma.$executeRaw(
            Prisma.sql`
              INSERT INTO system_log_backups (
                id, trigger_type, record_count, purged_count, storage_type,
                object_key, object_url, created_by, created_at
              ) VALUES (
                ${backupRecord.id}, ${backupRecord.triggerType}, ${backupRecord.recordCount},
                ${backupRecord.purgedCount}, ${backupRecord.storageType},
                ${backupRecord.objectKey}, ${backupRecord.objectUrl}, ${backupRecord.createdBy},
                ${now}
              )
              ON CONFLICT (id) DO NOTHING
            `,
          );
        } catch {
          // Non-fatal
        }
      }
    }

    return {
      ok: true,
      recordCount: this.logs.length,
      purgedCount: totalPurged,
      storageType,
      backup: backupRecord,
      message:
        storageType === 'DATABASE'
          ? `Backup ${this.logs.length} log ke database berhasil. ${totalPurged} log lebih dari 7 hari telah dibersihkan.`
          : `Backup lokal ${this.logs.length} log selesai. ${totalPurged} log lebih dari 7 hari dibersihkan.`,
    };
  }

  /**
   * Archives current 7-day log snapshot to Neon Object Storage (S3-compatible).
   */
  async archiveToNeonObjectStorage(params: {
    format: 'json' | 'csv';
    createdBy: string;
    filter?: SystemLogQueryFilter;
  }): Promise<{
    ok: boolean;
    configured: boolean;
    recordCount: number;
    objectKey: string | null;
    objectUrl: string | null;
    backup?: SystemLogBackupRecord;
    message: string;
  }> {
    this.ensureLoaded();
    const pruned = pruneExpiredSystemLogs(this.logs);
    this.logs = pruned.kept;
    const targetLogs = filterSystemLogs(this.logs, params.filter || {});
    const timestampTag = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);

    const isCsv = params.format === 'csv';
    const content = isCsv
      ? formatSystemLogsAsCsv(targetLogs)
      : JSON.stringify(
          {
            exportedAt: new Date().toISOString(),
            retentionDays: SYSTEM_LOG_RETENTION_DAYS,
            totalRecords: targetLogs.length,
            exportedBy: params.createdBy,
            logs: targetLogs,
          },
          null,
          2,
        );

    const upload = await uploadArchiveToStorage({
      buffer: Buffer.from(content, 'utf8'),
      fileName: `kasirakun-system-logs-${timestampTag}.${isCsv ? 'csv' : 'json'}`,
      contentType: isCsv ? 'text/csv' : 'application/json',
      folder: 'system-logs',
    });

    if (!upload.ok) {
      return {
        ok: false,
        configured: upload.configured,
        recordCount: targetLogs.length,
        objectKey: null,
        objectUrl: null,
        message: upload.message,
      };
    }

    const now = new Date();
    const backupRecord: SystemLogBackupRecord = {
      id: `slogobj_${now.getTime()}_${crypto.randomBytes(3).toString('hex')}`,
      triggerType: 'OBJECT_STORAGE_ARCHIVE',
      recordCount: targetLogs.length,
      purgedCount: 0,
      storageType: 'NEON_OBJECT_STORAGE',
      objectKey: upload.key,
      objectUrl: upload.url,
      createdBy: params.createdBy,
      createdAt: now.toISOString(),
    };

    this.backups = [backupRecord, ...this.backups].slice(0, MAX_BACKUP_RECORDS);
    this.persistLocal();

    return {
      ok: true,
      configured: true,
      recordCount: targetLogs.length,
      objectKey: upload.key,
      objectUrl: upload.url,
      backup: backupRecord,
      message: `Salinan ${targetLogs.length} log berhasil disimpan ke Neon Object Storage.`,
    };
  }
}

let singletonStore: SystemActivityLogStore | null = null;

export function getSystemActivityLogStore(): SystemActivityLogStore {
  if (!singletonStore) {
    singletonStore = new SystemActivityLogStore();
  }
  return singletonStore;
}

export function recordSystemActivityLog(
  input: Parameters<SystemActivityLogStore['record']>[0],
): SystemActivityLogEntry {
  return getSystemActivityLogStore().record(input);
}
