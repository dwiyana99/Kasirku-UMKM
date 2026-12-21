/**
 * System Activity Log & 7-Day Auto-Backup Routes
 *
 * - Authenticated users:
 *   POST /api/activity-logs/client-event
 * - Master Admin only:
 *   GET  /api/master/system-logs
 *   POST /api/master/system-logs/backup-now
 *   GET  /api/master/system-logs/export?format=json|csv
 *   POST /api/master/system-logs/archive-storage
 */

import type express from 'express';
import { z } from 'zod';
import { getCurrentSession, type UnifiedCurrentSession } from '../lib/auth.ts';
import type { SignedSessionPayload } from '../lib/db/tenant-db.ts';
import {
  formatSystemLogsAsCsv,
  getSystemActivityLogStore,
  recordSystemActivityLog,
  SYSTEM_LOG_RETENTION_DAYS,
} from '../lib/security/system-activity-log.ts';

export interface MountSystemLogsRoutesDeps {
  extractSessionFromRequest: (req: express.Request) => SignedSessionPayload | null;
}

export function mountSystemLogsRoutes(
  app: express.Express,
  deps: MountSystemLogsRoutesDeps,
): void {
  const { extractSessionFromRequest } = deps;

  const requireMaster = async (
    req: express.Request,
    res: express.Response,
  ): Promise<UnifiedCurrentSession | null> => {
    const session = await getCurrentSession(req, extractSessionFromRequest);
    if (!session) {
      res.status(401).json({ error: 'Silakan masuk sebagai Master Admin.' });
      return null;
    }
    if (session.role !== 'MASTER_ADMIN') {
      res.status(403).json({ error: 'Akses ditolak. Khusus Master Admin.' });
      return null;
    }
    return session;
  };

  // Authenticated client-side activity & error reporting (e.g. validation error, modal failure, key actions)
  app.post('/api/activity-logs/client-event', async (req, res) => {
    const session = await getCurrentSession(req, extractSessionFromRequest);
    if (!session) {
      return res.status(401).json({ error: 'Sesi tidak ditemukan.' });
    }

    const schema = z.object({
      category: z
        .enum(['USER_ACTION', 'TRANSACTION', 'DATA_CHANGE', 'APP_ERROR', 'MASTER_ACTION'])
        .default('USER_ACTION'),
      action: z.string().trim().min(2).max(100),
      status: z.enum(['SUCCESS', 'WARNING', 'FAILED', 'ERROR']).default('SUCCESS'),
      summary: z.string().trim().min(2).max(800),
      metadata: z.record(z.string(), z.unknown()).optional(),
    });

    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: 'Data log tidak valid.' });
    }

    const entry = recordSystemActivityLog({
      actorEmail: session.email,
      actorName: session.fullName,
      actorRole: session.role === 'MASTER_ADMIN' ? 'MASTER_ADMIN' : 'OWNER',
      tenantId: session.allowedTenantIds?.[0] || '',
      category: parsed.data.category,
      action: parsed.data.action,
      status: parsed.data.status,
      summary: parsed.data.summary,
      ipAddress: req.ip || '',
      userAgent: String(req.headers['user-agent'] || '').slice(0, 220),
      metadata: parsed.data.metadata || {},
    });

    return res.status(201).json({ ok: true, id: entry.id });
  });

  // Master Admin: Inspect all logs (per user, Master Admin, login attempts, errors) within 7-day retention
  app.get('/api/master/system-logs', async (req, res) => {
    const session = await requireMaster(req, res);
    if (!session) return;

    const store = getSystemActivityLogStore();
    const result = await store.query({
      email: String(req.query.email || ''),
      actorRole: String(req.query.actorRole || ''),
      category: String(req.query.category || ''),
      status: String(req.query.status || ''),
      q: String(req.query.q || ''),
      days: Number(req.query.days || SYSTEM_LOG_RETENTION_DAYS),
      limit: Number(req.query.limit || 100),
      offset: Number(req.query.offset || 0),
    });

    return res.status(200).json({ ok: true, ...result });
  });

  // Master Admin: Trigger manual DB backup & 7-day purge immediately
  app.post('/api/master/system-logs/backup-now', async (req, res) => {
    const session = await requireMaster(req, res);
    if (!session) return;

    const store = getSystemActivityLogStore();
    const result = await store.backupAndPurge({
      triggerType: 'MANUAL_DB_BACKUP',
      createdBy: session.email,
    });

    recordSystemActivityLog({
      actorEmail: session.email,
      actorName: session.fullName,
      actorRole: 'MASTER_ADMIN',
      category: 'BACKUP',
      action: 'SYSTEM_LOG_DB_BACKUP',
      status: 'SUCCESS',
      summary: result.message,
      ipAddress: req.ip || '',
    });

    return res.status(200).json(result);
  });

  // Master Admin: Download copy of system logs (JSON or CSV)
  app.get('/api/master/system-logs/export', async (req, res) => {
    const session = await requireMaster(req, res);
    if (!session) return;

    const format = String(req.query.format || 'json').toLowerCase() === 'csv' ? 'csv' : 'json';
    const store = getSystemActivityLogStore();
    const queried = await store.query({
      email: String(req.query.email || ''),
      actorRole: String(req.query.actorRole || ''),
      category: String(req.query.category || ''),
      status: String(req.query.status || ''),
      q: String(req.query.q || ''),
      days: Number(req.query.days || SYSTEM_LOG_RETENTION_DAYS),
      limit: 500,
      offset: 0,
    });

    recordSystemActivityLog({
      actorEmail: session.email,
      actorName: session.fullName,
      actorRole: 'MASTER_ADMIN',
      category: 'MASTER_ACTION',
      action: 'SYSTEM_LOG_EXPORT_DOWNLOAD',
      status: 'SUCCESS',
      summary: `Mengunduh salinan ${queried.items.length} log sistem dalam format ${format.toUpperCase()}.`,
      ipAddress: req.ip || '',
    });

    const dateTag = new Date().toISOString().slice(0, 10);
    if (format === 'csv') {
      const csv = formatSystemLogsAsCsv(queried.items);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="kasirakun-log-sistem-${dateTag}.csv"`,
      );
      return res.status(200).send(csv);
    }

    const jsonBody = JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        retentionDays: SYSTEM_LOG_RETENTION_DAYS,
        totalRecords: queried.items.length,
        exportedBy: session.email,
        logs: queried.items,
      },
      null,
      2,
    );
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="kasirakun-log-sistem-${dateTag}.json"`,
    );
    return res.status(200).send(jsonBody);
  });

  // Master Admin: Archive copy of system logs directly to Neon Object Storage
  app.post('/api/master/system-logs/archive-storage', async (req, res) => {
    const session = await requireMaster(req, res);
    if (!session) return;

    const format = String(req.body?.format || 'json').toLowerCase() === 'csv' ? 'csv' : 'json';
    const store = getSystemActivityLogStore();
    try {
      const outcome = await store.archiveToNeonObjectStorage({
        format,
        createdBy: session.email,
        filter: {
          email: String(req.body?.email || ''),
          actorRole: String(req.body?.actorRole || ''),
          category: String(req.body?.category || ''),
          status: String(req.body?.status || ''),
        },
      });

      recordSystemActivityLog({
        actorEmail: session.email,
        actorName: session.fullName,
        actorRole: 'MASTER_ADMIN',
        category: 'BACKUP',
        action: 'SYSTEM_LOG_NEON_ARCHIVE',
        status: outcome.ok ? 'SUCCESS' : 'WARNING',
        summary: outcome.message,
        ipAddress: req.ip || '',
        metadata: { objectKey: outcome.objectKey, format },
      });

      return res.status(outcome.ok ? 200 : 400).json(outcome);
    } catch (err) {
      return res.status(500).json({
        ok: false,
        configured: true,
        error: err instanceof Error ? err.message : 'Gagal menyimpan salinan log ke Neon Object Storage.',
      });
    }
  });
}
