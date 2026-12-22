/**
 * Lifetime-Exclusive Maintenance Package & Per-Account Unique Custom Menu Routes.
 *
 * Security & Business Rules:
 * - Only Master Admin can grant or revoke `LIFETIME` status on a customer account.
 * - `/api/lifetime/*` strictly requires an authenticated session whose account has `billingCycle === 'LIFETIME'`
 *   (or `MASTER_ADMIN` inspecting/impersonating).
 * - Custom menus created for Customer A are strictly isolated to Customer A's tenant(s) and never
 *   leak to any other account.
 */

import crypto from 'node:crypto';
import path from 'node:path';
import type express from 'express';
import { z } from 'zod';
import type { SignedSessionPayload } from '../lib/db/tenant-db.ts';
import type { ManagedCustomerAccount, TenantWorkspaceData } from '../types/domain.ts';
import {
  computeMaintenanceExpiryIso,
  evaluateMaintenanceStatus,
  getMaintenancePlanOption,
  LIFETIME_MAINTENANCE_BENEFITS,
  LIFETIME_MAINTENANCE_PLANS,
  sanitizeCustomMenuSlug,
  type LifetimeCustomMenuField,
  type LifetimeCustomMenuItem,
  type LifetimeCustomRequest,
  type LifetimeMaintenanceSubscription,
  type MaintenancePlanCode,
} from '../lib/saas/lifetime-maintenance.ts';
import { recordSystemActivityLog } from '../lib/security/system-activity-log.ts';

interface LifetimeMaintenanceStoreFile {
  subscriptions: Record<string, LifetimeMaintenanceSubscription>;
  customMenus: LifetimeCustomMenuItem[];
  customRequests: LifetimeCustomRequest[];
}

export interface MountLifetimeMaintenanceDeps {
  DATA_ROOT: string;
  extractSessionFromRequest: (req: express.Request) => SignedSessionPayload | null;
  loadJsonFile: <T>(filePath: string, fallback: T) => T;
  saveJsonFile: (filePath: string, data: unknown) => void;
  findCustomerById: (id: string) => ManagedCustomerAccount | null;
  findCustomerByEmail: (email: string) => ManagedCustomerAccount | null;
  listCustomers: () => ManagedCustomerAccount[];
  upsertCustomer: (customer: ManagedCustomerAccount) => void;
  getWorkspaceByTenantId: (tenantId: string) => TenantWorkspaceData | null;
  upsertWorkspace: (workspace: TenantWorkspaceData) => void;
}

const orderMaintenanceSchema = z.object({
  planCode: z.enum(['MONTHLY', 'SEMIANNUAL', 'ANNUAL']),
  note: z.string().trim().max(240).optional(),
});

const customRequestSchema = z.object({
  title: z.string().trim().min(4, 'Judul permintaan minimal 4 karakter.').max(80, 'Judul maksimal 80 karakter.'),
  description: z
    .string()
    .trim()
    .min(10, 'Jelaskan kebutuhan menu minimal 10 karakter.')
    .max(600, 'Penjelasan maksimal 600 karakter.'),
  urgency: z.enum(['NORMAL', 'PRIORITAS']).default('NORMAL'),
});

const customMenuFieldSchema = z.object({
  key: z.string().trim().min(1).max(40).regex(/^[a-z0-9_]+$/i),
  label: z.string().trim().min(1).max(60),
  type: z.enum(['TEXT', 'NUMBER', 'DATE', 'SELECT', 'CHECKBOX']),
  required: z.boolean().default(false),
  placeholder: z.string().trim().max(80).optional(),
  options: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
});

const upsertCustomMenuSchema = z.object({
  title: z.string().trim().min(3, 'Nama menu minimal 3 karakter.').max(60, 'Nama menu maksimal 60 karakter.'),
  description: z.string().trim().min(5, 'Deskripsi minimal 5 karakter.').max(260, 'Deskripsi maksimal 260 karakter.'),
  category: z.enum(['OPERASIONAL', 'LAPORAN', 'KATALOG', 'LAINNYA']).default('OPERASIONAL'),
  versionTag: z.string().trim().max(24).default('v1.0'),
  enabled: z.boolean().default(true),
  fields: z.array(customMenuFieldSchema).min(1, 'Minimal harus ada 1 kolom isian.').max(10),
});

export function mountLifetimeMaintenanceRoutes(
  app: express.Express,
  deps: MountLifetimeMaintenanceDeps,
): void {
  const storePath = path.join(deps.DATA_ROOT, '_lifetime_maintenance.json');

  const readStore = (): LifetimeMaintenanceStoreFile => {
    const raw = deps.loadJsonFile<Partial<LifetimeMaintenanceStoreFile>>(storePath, {});
    return {
      subscriptions: raw.subscriptions && typeof raw.subscriptions === 'object' ? raw.subscriptions : {},
      customMenus: Array.isArray(raw.customMenus) ? raw.customMenus : [],
      customRequests: Array.isArray(raw.customRequests) ? raw.customRequests : [],
    };
  };

  const writeStore = (data: LifetimeMaintenanceStoreFile): void => {
    deps.saveJsonFile(storePath, data);
  };

  const resolveLifetimeCustomerForSession = (
    session: SignedSessionPayload,
    requestedCustomerId?: string,
  ): { customer: ManagedCustomerAccount | null; isLifetime: boolean } => {
    if (session.role === 'MASTER_ADMIN' && requestedCustomerId) {
      const target = deps.findCustomerById(requestedCustomerId);
      return { customer: target, isLifetime: target?.billingCycle === 'LIFETIME' };
    }
    const cust =
      (session.ownerAccountId ? deps.findCustomerById(session.ownerAccountId) : null) ||
      deps.findCustomerByEmail(session.email);
    if (!cust) return { customer: null, isLifetime: false };
    return { customer: cust, isLifetime: cust.billingCycle === 'LIFETIME' };
  };

  // GET /api/lifetime/maintenance — Fetch Lifetime status, maintenance package, custom requests & unique custom menus
  app.get('/api/lifetime/maintenance', (req, res) => {
    const session = deps.extractSessionFromRequest(req);
    if (!session) {
      return res.status(401).json({ error: 'Silakan masuk terlebih dahulu.' });
    }
    const queryCustomerId = typeof req.query.customerId === 'string' ? req.query.customerId.trim() : undefined;
    const { customer, isLifetime } = resolveLifetimeCustomerForSession(session, queryCustomerId);

    if (!customer) {
      return res.status(404).json({ error: 'Akun usaha tidak ditemukan.' });
    }
    if (!isLifetime && session.role !== 'MASTER_ADMIN') {
      return res.status(403).json({
        error: 'Menu Layanan Maintenance hanya tersedia khusus untuk akun dengan status Lifetime.',
        code: 'LIFETIME_REQUIRED',
      });
    }

    const store = readStore();
    const sub = store.subscriptions[customer.id] ?? null;
    const statusEval = evaluateMaintenanceStatus(sub);
    const customMenus = store.customMenus.filter(
      (m) => m.customerId === customer.id && (session.role === 'MASTER_ADMIN' || m.enabled),
    );
    const customRequests = store.customRequests
      .filter((r) => r.customerId === customer.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return res.status(200).json({
      ok: true,
      customerId: customer.id,
      tenantId: customer.primaryTenantId,
      isLifetime,
      plans: LIFETIME_MAINTENANCE_PLANS,
      benefits: LIFETIME_MAINTENANCE_BENEFITS,
      subscription: sub,
      statusEval,
      customMenus,
      customRequests,
    });
  });

  // POST /api/lifetime/maintenance/order — Lifetime tenant submits maintenance plan selection (20rb / 100rb / 175rb)
  app.post('/api/lifetime/maintenance/order', (req, res) => {
    const session = deps.extractSessionFromRequest(req);
    if (!session) {
      return res.status(401).json({ error: 'Silakan masuk terlebih dahulu.' });
    }
    const { customer, isLifetime } = resolveLifetimeCustomerForSession(session);
    if (!customer || !isLifetime) {
      return res.status(403).json({
        error: 'Paket maintenance hanya tersedia untuk akun dengan status Lifetime.',
      });
    }

    const parsed = orderMaintenanceSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Pilihan paket maintenance tidak valid.' });
    }

    const plan = getMaintenancePlanOption(parsed.data.planCode);
    const store = readStore();
    const nowIso = new Date().toISOString();
    const prev = store.subscriptions[customer.id];

    const updated: LifetimeMaintenanceSubscription = {
      customerId: customer.id,
      tenantId: customer.primaryTenantId || '',
      planCode: prev?.planCode ?? parsed.data.planCode,
      status: prev && evaluateMaintenanceStatus(prev).isActive ? 'ACTIVE' : 'PENDING_CONFIRMATION',
      startedAt: prev?.startedAt ?? null,
      expiresAt: prev?.expiresAt ?? null,
      lastPaidAmount: prev?.lastPaidAmount ?? 0,
      pendingPlanCode: parsed.data.planCode,
      pendingRequestedAt: nowIso,
      pendingNote: parsed.data.note || '',
      lastBackupCompletedAt: prev?.lastBackupCompletedAt ?? null,
      updatedBy: session.email,
      updatedAt: nowIso,
    };

    store.subscriptions[customer.id] = updated;
    writeStore(store);

    recordSystemActivityLog({
      category: 'TRANSACTION',
      action: 'LIFETIME_MAINTENANCE_ORDER',
      actorRole: 'OWNER',
      actorEmail: session.email,
      actorName: customer.fullName,
      tenantId: customer.primaryTenantId,
      status: 'SUCCESS',
      summary: `Pengajuan ${plan.name} (Rp ${plan.price.toLocaleString('id-ID')}) oleh akun Lifetime ${customer.fullName}.`,
      metadata: { planCode: plan.code, amount: plan.price, note: parsed.data.note || '' },
    });

    return res.status(200).json({
      ok: true,
      message: `Pengajuan ${plan.name} (Rp ${plan.price.toLocaleString('id-ID')}) berhasil dikirim ke Master Admin. Lakukan konfirmasi pembayaran untuk aktivasi.`,
      subscription: updated,
      statusEval: evaluateMaintenanceStatus(updated),
    });
  });

  // POST /api/lifetime/custom-requests — Lifetime tenant requests a bespoke menu/update unique to their account
  app.post('/api/lifetime/custom-requests', (req, res) => {
    const session = deps.extractSessionFromRequest(req);
    if (!session) {
      return res.status(401).json({ error: 'Silakan masuk terlebih dahulu.' });
    }
    const { customer, isLifetime } = resolveLifetimeCustomerForSession(session);
    if (!customer || !isLifetime) {
      return res.status(403).json({
        error: 'Permintaan menu kustom hanya tersedia untuk akun dengan status Lifetime.',
      });
    }

    const parsed = customRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      const firstErr = parsed.error.issues[0]?.message || 'Isian permintaan belum lengkap.';
      return res.status(400).json({ error: firstErr });
    }

    const store = readStore();
    const nowIso = new Date().toISOString();
    const ws = customer.primaryTenantId ? deps.getWorkspaceByTenantId(customer.primaryTenantId) : null;
    const item: LifetimeCustomRequest = {
      id: `lcr_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
      customerId: customer.id,
      tenantId: customer.primaryTenantId || '',
      tenantName: ws?.tenant.name || customer.fullName,
      ownerEmail: customer.email,
      title: parsed.data.title,
      description: parsed.data.description,
      urgency: parsed.data.urgency,
      status: 'SUBMITTED',
      adminResponse: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    store.customRequests = [item, ...store.customRequests].slice(0, 500);
    writeStore(store);

    recordSystemActivityLog({
      category: 'USER_ACTION',
      action: 'LIFETIME_CUSTOM_REQUEST',
      actorRole: 'OWNER',
      actorEmail: session.email,
      actorName: customer.fullName,
      tenantId: customer.primaryTenantId,
      status: 'SUCCESS',
      summary: `Permintaan menu kustom Lifetime: "${item.title}".`,
      metadata: { requestId: item.id, urgency: item.urgency },
    });

    return res.status(201).json({
      ok: true,
      request: item,
      message: 'Permintaan menu kustom berhasil dikirim ke tim pengelola.',
    });
  });

  // POST /api/lifetime/custom-menus/:menuId/records — Save an entry into the tenant's unique custom menu
  app.post('/api/lifetime/custom-menus/:menuId/records', (req, res) => {
    const session = deps.extractSessionFromRequest(req);
    if (!session) {
      return res.status(401).json({ error: 'Silakan masuk terlebih dahulu.' });
    }
    const { customer, isLifetime } = resolveLifetimeCustomerForSession(session);
    if (!customer || !isLifetime) {
      return res.status(403).json({ error: 'Akses khusus akun Lifetime.' });
    }

    const store = readStore();
    const menu = store.customMenus.find(
      (m) => m.id === req.params.menuId && m.customerId === customer.id && m.enabled,
    );
    if (!menu) {
      return res.status(404).json({ error: 'Menu kustom tidak ditemukan pada akun Anda.' });
    }

    const rawValues = req.body?.values;
    if (!rawValues || typeof rawValues !== 'object') {
      return res.status(400).json({ error: 'Isian data tidak valid.' });
    }

    const cleanValues: Record<string, string | number | boolean> = {};
    for (const field of menu.fields) {
      const val = (rawValues as Record<string, unknown>)[field.key];
      if (field.type === 'CHECKBOX') {
        cleanValues[field.key] = Boolean(val);
      } else if (field.type === 'NUMBER') {
        const str = String(val ?? '').trim();
        if (field.required && !str) {
          return res.status(400).json({ error: `Kolom "${field.label}" wajib diisi.` });
        }
        const num = Number(str);
        if (str && !Number.isFinite(num)) {
          return res.status(400).json({ error: `Kolom "${field.label}" harus berupa angka.` });
        }
        cleanValues[field.key] = str ? num : '';
      } else {
        const str = String(val ?? '').trim().slice(0, 300);
        if (field.required && !str) {
          return res.status(400).json({ error: `Kolom "${field.label}" wajib diisi.` });
        }
        cleanValues[field.key] = str;
      }
    }

    const record = {
      id: `cmr_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
      values: cleanValues,
      createdBy: session.email,
      createdAt: new Date().toISOString(),
    };
    menu.records = [record, ...menu.records].slice(0, 500);
    menu.updatedAt = new Date().toISOString();
    writeStore(store);

    return res.status(201).json({ ok: true, record, menu });
  });

  // DELETE /api/lifetime/custom-menus/:menuId/records/:recordId
  app.delete('/api/lifetime/custom-menus/:menuId/records/:recordId', (req, res) => {
    const session = deps.extractSessionFromRequest(req);
    if (!session) {
      return res.status(401).json({ error: 'Silakan masuk terlebih dahulu.' });
    }
    const { customer, isLifetime } = resolveLifetimeCustomerForSession(session);
    if (!customer || !isLifetime) {
      return res.status(403).json({ error: 'Akses khusus akun Lifetime.' });
    }

    const store = readStore();
    const menu = store.customMenus.find((m) => m.id === req.params.menuId && m.customerId === customer.id);
    if (!menu) {
      return res.status(404).json({ error: 'Menu kustom tidak ditemukan.' });
    }
    menu.records = menu.records.filter((r) => r.id !== req.params.recordId);
    menu.updatedAt = new Date().toISOString();
    writeStore(store);

    return res.status(200).json({ ok: true, menu });
  });

  // ---------------------------------------------------------------------------
  // MASTER ADMIN ROUTES (Exclusive Lifetime Grant + Maintenance + Per-Account Custom Menus)
  // ---------------------------------------------------------------------------

  const requireMasterAdmin = (req: express.Request, res: express.Response): SignedSessionPayload | null => {
    const session = deps.extractSessionFromRequest(req);
    if (!session || session.role !== 'MASTER_ADMIN') {
      res.status(403).json({ error: 'Hanya Master Admin yang berwenang mengatur paket Lifetime & Maintenance.' });
      return null;
    }
    return session;
  };

  // GET /api/master/lifetime/overview
  app.get('/api/master/lifetime/overview', (req, res) => {
    const session = requireMasterAdmin(req, res);
    if (!session) return;

    const store = readStore();
    const allCustomers = deps.listCustomers().filter((c) => c.accountScope !== 'SIMULATION');

    const lifetimeAccounts = allCustomers
      .filter((c) => c.billingCycle === 'LIFETIME')
      .map((c) => {
        const sub = store.subscriptions[c.id] ?? null;
        const ws = c.primaryTenantId ? deps.getWorkspaceByTenantId(c.primaryTenantId) : null;
        return {
          customerId: c.id,
          fullName: c.fullName,
          email: c.email,
          phone: c.phone,
          tenantId: c.primaryTenantId,
          tenantName: ws?.tenant.name || c.fullName,
          vertical: ws?.tenant.vertical || 'TOKO_RETAIL',
          subscriptionPlan: c.subscriptionPlan || 'PRO',
          status: c.status,
          maintenance: sub,
          maintenanceEval: evaluateMaintenanceStatus(sub),
          customMenus: store.customMenus.filter((m) => m.customerId === c.id),
          customRequests: store.customRequests.filter((r) => r.customerId === c.id),
        };
      });

    const eligibleAccounts = allCustomers
      .filter((c) => c.billingCycle !== 'LIFETIME' && !c.isDemoAccount)
      .map((c) => {
        const ws = c.primaryTenantId ? deps.getWorkspaceByTenantId(c.primaryTenantId) : null;
        return {
          customerId: c.id,
          fullName: c.fullName,
          email: c.email,
          tenantName: ws?.tenant.name || c.fullName,
          billingCycle: c.billingCycle,
          subscriptionPlan: c.subscriptionPlan || 'BASIC',
          status: c.status,
        };
      });

    return res.status(200).json({
      ok: true,
      plans: LIFETIME_MAINTENANCE_PLANS,
      benefits: LIFETIME_MAINTENANCE_BENEFITS,
      lifetimeAccounts,
      eligibleAccounts,
      allRequests: store.customRequests.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    });
  });

  // POST /api/master/lifetime/:customerId/grant — Grant or revoke exclusive Lifetime status
  app.post('/api/master/lifetime/:customerId/grant', (req, res) => {
    const session = requireMasterAdmin(req, res);
    if (!session) return;

    const cust = deps.findCustomerById(req.params.customerId);
    if (!cust) {
      return res.status(404).json({ error: 'Akun pelanggan tidak ditemukan.' });
    }

    const enableLifetime = req.body?.enableLifetime !== false;
    const note = typeof req.body?.adminNote === 'string' ? req.body.adminNote.trim().slice(0, 240) : '';
    const nextBillingCycle = enableLifetime ? 'LIFETIME' : 'MONTHLY';

    const updatedCustomer: ManagedCustomerAccount = {
      ...cust,
      billingCycle: nextBillingCycle,
      status: enableLifetime ? 'ACTIVE' : cust.status,
      validUntil: enableLifetime ? '2099-12-31' : cust.validUntil,
      adminNotes: note
        ? `${cust.adminNotes ? `${cust.adminNotes}\n` : ''}[Master ${new Date().toISOString().slice(0, 10)}] ${note}`
        : cust.adminNotes,
    };
    deps.upsertCustomer(updatedCustomer);

    for (const tid of updatedCustomer.tenantIds) {
      const ws = deps.getWorkspaceByTenantId(tid);
      if (ws) {
        deps.upsertWorkspace({
          ...ws,
          tenant: {
            ...ws.tenant,
            billingCycle: nextBillingCycle,
          },
        });
      }
    }

    recordSystemActivityLog({
      category: 'MASTER_ACTION',
      action: enableLifetime ? 'MASTER_GRANT_LIFETIME' : 'MASTER_REVOKE_LIFETIME',
      actorRole: 'MASTER_ADMIN',
      actorEmail: session.email,
      actorName: session.email,
      tenantId: cust.primaryTenantId,
      status: 'SUCCESS',
      summary: enableLifetime
        ? `Master Admin mengaktifkan status LIFETIME untuk ${cust.fullName} (${cust.email}).`
        : `Master Admin mengubah akun ${cust.fullName} (${cust.email}) kembali ke siklus Bulanan.`,
      metadata: { customerId: cust.id, enableLifetime, note },
    });

    return res.status(200).json({
      ok: true,
      billingCycle: nextBillingCycle,
      message: enableLifetime
        ? `Status Lifetime berhasil diaktifkan untuk ${cust.fullName}. Menu Layanan Maintenance otomatis terbuka di akun tersebut.`
        : `Status Lifetime dicabut untuk ${cust.fullName}.`,
    });
  });

  // POST /api/master/lifetime/:customerId/maintenance — Activate or renew Maintenance (20rb / 100rb / 175rb)
  app.post('/api/master/lifetime/:customerId/maintenance', (req, res) => {
    const session = requireMasterAdmin(req, res);
    if (!session) return;

    const cust = deps.findCustomerById(req.params.customerId);
    if (!cust || cust.billingCycle !== 'LIFETIME') {
      return res.status(400).json({ error: 'Pelanggan harus berstatus Lifetime terlebih dahulu.' });
    }

    const planCode = req.body?.planCode as MaintenancePlanCode;
    if (!['MONTHLY', 'SEMIANNUAL', 'ANNUAL'].includes(planCode)) {
      return res.status(400).json({ error: 'Pilih paket maintenance: Bulanan, Semester, atau Tahunan.' });
    }

    const markBackupDone = Boolean(req.body?.markBackupDone);
    const store = readStore();
    const prev = store.subscriptions[cust.id];
    const calc = computeMaintenanceExpiryIso(planCode, prev?.expiresAt);
    const nowIso = new Date().toISOString();

    const updated: LifetimeMaintenanceSubscription = {
      customerId: cust.id,
      tenantId: cust.primaryTenantId || '',
      planCode,
      status: 'ACTIVE',
      startedAt: prev?.startedAt || calc.startedAt,
      expiresAt: calc.expiresAt,
      lastPaidAmount: calc.amount,
      pendingPlanCode: null,
      pendingRequestedAt: null,
      pendingNote: null,
      lastBackupCompletedAt: markBackupDone ? nowIso : (prev?.lastBackupCompletedAt ?? null),
      updatedBy: session.email,
      updatedAt: nowIso,
    };

    store.subscriptions[cust.id] = updated;
    writeStore(store);

    const plan = getMaintenancePlanOption(planCode);
    recordSystemActivityLog({
      category: 'MASTER_ACTION',
      action: 'MASTER_ACTIVATE_MAINTENANCE',
      actorRole: 'MASTER_ADMIN',
      actorEmail: session.email,
      actorName: session.email,
      tenantId: cust.primaryTenantId,
      status: 'SUCCESS',
      summary: `Master Admin mengaktifkan ${plan.name} (Rp ${plan.price.toLocaleString('id-ID')}) untuk ${cust.fullName} hingga ${calc.expiresAt.slice(0, 10)}.`,
      metadata: { customerId: cust.id, planCode, amount: calc.amount, expiresAt: calc.expiresAt },
    });

    return res.status(200).json({
      ok: true,
      subscription: updated,
      statusEval: evaluateMaintenanceStatus(updated),
      message: `${plan.name} aktif untuk ${cust.fullName} hingga ${calc.expiresAt.slice(0, 10)}.`,
    });
  });

  // POST /api/master/lifetime/:customerId/custom-menus — Create a unique custom menu ONLY for this Lifetime account
  app.post('/api/master/lifetime/:customerId/custom-menus', (req, res) => {
    const session = requireMasterAdmin(req, res);
    if (!session) return;

    const cust = deps.findCustomerById(req.params.customerId);
    if (!cust || cust.billingCycle !== 'LIFETIME') {
      return res.status(400).json({ error: 'Menu kustom unik per akun hanya dapat dibuat untuk akun Lifetime.' });
    }

    const parsed = upsertCustomMenuSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Konfigurasi menu kustom belum valid.' });
    }

    const store = readStore();
    const nowIso = new Date().toISOString();
    const newItem: LifetimeCustomMenuItem = {
      id: `lcm_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
      customerId: cust.id,
      tenantId: cust.primaryTenantId || '',
      title: parsed.data.title,
      slug: sanitizeCustomMenuSlug(parsed.data.title),
      description: parsed.data.description,
      category: parsed.data.category,
      versionTag: parsed.data.versionTag || 'v1.0',
      enabled: parsed.data.enabled,
      fields: parsed.data.fields as LifetimeCustomMenuField[],
      records: [],
      createdBy: session.email,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    store.customMenus = [newItem, ...store.customMenus];
    writeStore(store);

    recordSystemActivityLog({
      category: 'MASTER_ACTION',
      action: 'MASTER_CREATE_CUSTOM_MENU',
      actorRole: 'MASTER_ADMIN',
      actorEmail: session.email,
      actorName: session.email,
      tenantId: cust.primaryTenantId,
      status: 'SUCCESS',
      summary: `Menu kustom unik "${newItem.title}" ditambahkan khusus untuk akun Lifetime ${cust.fullName}.`,
      metadata: { customerId: cust.id, menuId: newItem.id, fieldsCount: newItem.fields.length },
    });

    return res.status(201).json({
      ok: true,
      menu: newItem,
      message: `Menu kustom "${newItem.title}" berhasil diaktifkan khusus untuk ${cust.fullName}.`,
    });
  });

  // PATCH /api/master/lifetime/:customerId/custom-menus/:menuId — Toggle/update custom menu
  app.patch('/api/master/lifetime/:customerId/custom-menus/:menuId', (req, res) => {
    const session = requireMasterAdmin(req, res);
    if (!session) return;

    const store = readStore();
    const menu = store.customMenus.find(
      (m) => m.id === req.params.menuId && m.customerId === req.params.customerId,
    );
    if (!menu) {
      return res.status(404).json({ error: 'Menu kustom tidak ditemukan.' });
    }

    if (typeof req.body?.enabled === 'boolean') menu.enabled = req.body.enabled;
    if (typeof req.body?.title === 'string' && req.body.title.trim().length >= 3) {
      menu.title = req.body.title.trim().slice(0, 60);
    }
    if (typeof req.body?.description === 'string' && req.body.description.trim().length >= 5) {
      menu.description = req.body.description.trim().slice(0, 260);
    }
    if (typeof req.body?.versionTag === 'string' && req.body.versionTag.trim()) {
      menu.versionTag = req.body.versionTag.trim().slice(0, 24);
    }
    menu.updatedAt = new Date().toISOString();
    writeStore(store);

    return res.status(200).json({ ok: true, menu });
  });

  // DELETE /api/master/lifetime/:customerId/custom-menus/:menuId
  app.delete('/api/master/lifetime/:customerId/custom-menus/:menuId', (req, res) => {
    const session = requireMasterAdmin(req, res);
    if (!session) return;

    const store = readStore();
    store.customMenus = store.customMenus.filter(
      (m) => !(m.id === req.params.menuId && m.customerId === req.params.customerId),
    );
    writeStore(store);
    return res.status(200).json({ ok: true });
  });

  // PATCH /api/master/lifetime/custom-requests/:requestId — Respond to a Lifetime user's custom feature request
  app.patch('/api/master/lifetime/custom-requests/:requestId', (req, res) => {
    const session = requireMasterAdmin(req, res);
    if (!session) return;

    const store = readStore();
    const item = store.customRequests.find((r) => r.id === req.params.requestId);
    if (!item) {
      return res.status(404).json({ error: 'Permintaan tidak ditemukan.' });
    }

    const allowedStatuses = ['SUBMITTED', 'IN_REVIEW', 'IN_PROGRESS', 'ACTIVATED', 'DECLINED'] as const;
    if (allowedStatuses.includes(req.body?.status)) {
      item.status = req.body.status;
    }
    if (typeof req.body?.adminResponse === 'string') {
      item.adminResponse = req.body.adminResponse.trim().slice(0, 400);
    }
    item.updatedAt = new Date().toISOString();
    writeStore(store);

    return res.status(200).json({ ok: true, request: item });
  });
}
