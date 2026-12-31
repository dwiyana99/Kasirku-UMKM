/**
 * KasirAkun UMKM — Full-Stack Express + Vite Server (Port 3000)
 * Provides:
 * - POST /api/webhooks/qris: HMAC-SHA256 verified Dynamic QRIS payment webhook with idempotency,
 *   automated double-entry journal payload generation, Cashier auto-print trigger, and KDS ticket push.
 * - POST /api/qris/generate: Generates Dynamic QRIS payload + signed simulation signature.
 * - GET/POST/PATCH /api/kitchen/tickets: Live Kitchen Display System ticket state sync.
 * - GET/POST/DELETE /api/custom-fields: Dynamic Custom Fields definition API (Zod validated).
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import express from 'express';
import { z } from 'zod';
import Decimal from 'decimal.js';
import {
  PartitionedTenantDatabase,
  assertTenantAccess,
  resolveAccountScope,
  resolveDefaultDataRoot,
  signSessionToken,
  verifySessionToken,
  type SignedSessionPayload,
} from './src/lib/db/tenant-db.ts';
import {
  checkPublicDocRateLimit,
  createStoredPublicDocDurable,
  getStoredPublicDocDurable,
} from './src/server/public-doc-store.ts';
import {
  createInitialCustomers,
  createInitialWorkspaces,
  DEFAULT_SYSTEM_DEMO_CONFIG,
  INITIAL_DEMO_APPOINTMENTS,
} from './src/data/seedData.ts';
import {
  calculateHybridPricing,
  deriveLegacyModulesFromHybrid,
  enforceWorkspacePlanEntitlements,
  normalizeSubscriptionPlanCode,
  resolveWaFonnteMonthlyLimit,
  tenantHasAddOn,
} from './src/lib/saas/hybrid-pricing.ts';
import {
  ALL_ADDON_MODULE_CODES,
  isQrisDokuFrozen,
  isWhatsAppAutoFrozen,
  sanitizeSelectedAddOns,
} from './src/lib/saas/platform-modules.ts';
import { provisionOnboardedCustomer } from './src/lib/saas/onboarding-service.ts';
import {
  computeNewTrialExpiryIso,
  deriveDefaultUsernameFromEmail,
  evaluateAccountAvailability,
  isDemoTrialExpired,
  validateDemoUsername,
} from './src/lib/auth/demo-trial-service.ts';
import { validateStrongPassword } from './src/lib/auth/password-policy.ts';
import {
  createAutoPaymentChallenge,
  verifyAutoPaymentCallback,
  type AutoPaymentSession,
} from './src/lib/pos/payment-verifier.ts';
import { DokuAdapter } from './src/lib/payments/adapters/doku.ts';
import {
  buildSubscriptionDokuChargeInput,
  hasDokuWebhookHeaders,
  isDokuSubscriptionAmountValid,
  resolvePlatformDokuCredentials,
  verifySubscriptionDokuWebhook,
} from './src/lib/payments/subscription-doku.ts';
import {
  buildPostgresMigrationSql,
  buildProductionEnvSnippet,
  DEFAULT_INFRA_MIGRATION_CONFIG,
  runMigrationPreflightAudit,
  validatePostgresConnectionUri,
  validateStorageTargetConfig,
} from './src/lib/infra/pg-migration-builder.ts';
import { toNodeHandler, fromNodeHeaders } from 'better-auth/node';
import { mountPaymentAndWaRoutes } from './src/server/payment-routes.ts';
import {
  mountMasterEnvSecretsRoutes,
  type MountedEnvSecretsHandle,
} from './src/server/env-secrets-routes.ts';
import {
  collectMergedPublicBookingsForBackup,
  mountLandingPageRoutes,
  syncWorkspaceStocksForBackup,
} from './src/server/landing-routes.ts';
import { mountUploadRoutes } from './src/server/upload-routes.ts';
import { mountMasterAccountsRoutes } from './src/server/master-accounts-routes.ts';
import { mountBarcodeLookupRoutes } from './src/server/barcode-lookup-routes.ts';
import { mountMasterCatalogRoutes } from './src/server/master-catalog-routes.ts';
import { getMasterCatalogStore } from './src/lib/catalog/master-catalog-db.ts';
import { mountPasskeyRoutes } from './src/server/passkey-routes.ts';
import { mountRealtimeRoutes, publishRealtimeEvent } from './src/server/realtime-bus.ts';
import { mountSystemLogsRoutes } from './src/server/system-logs-routes.ts';
import { mountAuthExtraRoutes } from './src/server/auth-extra-routes.ts';
import { mountSessionHandoffRoutes } from './src/server/session-handoff-routes.ts';
import { mountLifetimeMaintenanceRoutes } from './src/server/lifetime-maintenance-routes.ts';
import {
  buildAccountSessionKey,
  buildUserRealtimeChannel,
  formatFriendlyDeviceLabel,
  generateSessionId,
  getSingleSessionGuardStore,
} from './src/lib/auth/session-guard.ts';
import { isPubliclyPurchasableBillingCycle } from './src/lib/saas/lifetime-maintenance.ts';
import {
  getSystemActivityLogStore,
  recordSystemActivityLog,
} from './src/lib/security/system-activity-log.ts';
import { createSubdomainRewriteMiddleware } from './src/middleware.ts';
import { getRuntimeSecretHex } from './src/lib/security/runtime-secret.ts';
import {
  generateCodeCaptchaChallenge,
  getTurnstileSiteKey,
  isTurnstileConfigured,
  issueHumanVerifiedTicket,
  verifyHumanChallengePayload,
} from './src/lib/auth/captcha-service.ts';
import {
  decryptLocalVaultSecret,
  encryptLocalVaultSecret,
  maskSecretKey,
} from './src/lib/payments/crypto.ts';
import { formatMasterRelayMessage } from './src/lib/messaging/whatsapp-policy.ts';
import { mergeOfflineTransactionsIdempotently } from './src/lib/offline/offline-sync-engine.ts';
import {
  applyWorkspaceDelta,
  type WorkspaceDeltaPayload,
} from './src/lib/offline/workspace-delta-sync.ts';
import {
  hashStaffAccountsInWorkspace,
  sanitizeStaffAccountForApi,
  sanitizeWorkspaceStaffForApi,
} from './src/lib/auth/staff-password.ts';
import { processOrderCheckout } from './src/lib/pos/checkout-service.ts';
import { normalizeIndonesianWhatsApp } from './src/lib/payments/qr-cashier-guard.ts';
import {
  buildTrustedOrigins,
  extractRequestOrigin,
  getAuthConfigurationStatus,
  getBetterAuthInstance,
  getCurrentSession,
  isGoogleOAuthConfigured,
} from './src/lib/auth.ts';
import {
  buildInitialMasterAdminAccounts,
  hashAccountPassword,
  maskEmailForRecovery,
  maskUsernameForRecovery,
  normalizeUsername,
  resolveBetterAuthLoginTarget,
  sanitizeCustomerForApi,
  suggestUsernameFromEmail,
  verifyAccountPassword,
} from './src/lib/auth/account-management.ts';
import { PasswordRecoveryManager } from './src/lib/auth/password-recovery.ts';
import {
  DEFAULT_MASTER_IDLE_TIMEOUT_MINUTES,
  DEFAULT_STAFF_IDLE_TIMEOUT_MINUTES,
  DEFAULT_USER_IDLE_TIMEOUT_MINUTES,
  normalizeIdleTimeoutMinutes,
} from './src/lib/auth/session-timeout.ts';
import {
  hydrateAllPostgresWorkspacesForMaster,
  hydrateStaffLoginFromPostgres,
  hydrateUserFromPostgresByEmail,
  hydrateUserFromPostgresByUsername,
  hydrateWorkspaceFromPostgresBySlug,
  hydrateWorkspaceFromPostgresByTenantId,
  syncCustomerUpdateToPostgres,
  syncTenantWorkspaceOnlyToPostgres,
  syncTenantWorkspaceOnlyToPostgresAcid,
  syncTenantWorkspaceToPostgres,
  syncUserAccountToPostgres,
} from './src/lib/auth/postgres-sync.ts';
import {
  commitWorkspaceAcid,
  validateWorkspaceAcidInvariants,
  withTenantLock,
} from './src/lib/db/acid-transaction-manager.ts';
import {
  checkDatabaseHealth,
  ensureNeonAwake,
  getPrismaClient,
  isDatabaseConfigured,
} from './src/lib/prisma.ts';
import { isPlaceholderEnvValue } from './src/lib/configSync.ts';
import { isS3StorageConfigured } from './src/lib/storage/s3-client.ts';
import type {
  AddOnModuleCode,
  BusinessVertical,
  DemoAppointmentRequest,
  InfraMigrationConfig,
  ManagedCustomerAccount,
  PaymentMethod,
  SubscriptionPlanCode,
  SystemDemoConfig,
  TenantWorkspaceData,
  WaFonnteMessageLogEntry,
  WaFonnteQuotaRequest,
  WaFonnteQuotaTier,
} from './src/types/domain.ts';

const PORT = Number(process.env.PORT) || 3000;
function getQrisWebhookSecret(): string {
  const explicit = (process.env.QRIS_WEBHOOK_SECRET || '').trim();
  if (explicit && !explicit.includes('REPLACE_WITH_')) {
    return explicit;
  }
  const betterAuthSecret = (process.env.BETTER_AUTH_SECRET || '').trim();
  if (betterAuthSecret && !betterAuthSecret.includes('REPLACE_WITH_')) {
    return crypto
      .createHmac('sha256', betterAuthSecret)
      .update('kasirakun:qris-webhook:v1', 'utf8')
      .digest('hex');
  }
  return getRuntimeSecretHex('qris-webhook-hmac');
}

const ALL_VERTICAL_ENUM = [
  'WARUNG_SEMBAKO',
  'TOKO_RETAIL',
  'TOKO_FASHION',
  'TOKO_BANGUNAN',
  'TOKO_BUAH_SAYUR',
  'TOKO_DUPA_SEMBAHYANG',
  'TOKO_FROZEN_FOOD',
  'MANUFAKTUR_KECIL',
  'BARBERSHOP',
  'SALON_KECANTIKAN',
  'SPA_WELLNESS',
  'BARBERSHOP_SALON',
  'KEDAI_MAKAN',
  'RESTORAN',
  'BAKERY_CATERING',
  'LAUNDRY',
  'CUCI_KENDARAAN',
  'RENTAL_KENDARAAN',
  'SEWA_LAPANGAN',
  'PET_SHOP',
  'BIMBEL_KURSUS_GYM',
  'HOMESTAY_VILLA',
  'SEWA_GARASI',
  'FREELANCE',
  'KOST_KONTRAKAN',
  'PETERNAKAN_PERTANIAN',
] as const;

const ALL_PAYMENT_METHODS_ENUM = [
  'CASH',
  'QRIS_DYNAMIC',
  'EWALLET_GOPAY',
  'EWALLET_DANA',
  'EWALLET_OVO',
  'EWALLET_SHOPEEPAY',
  'VIRTUAL_ACCOUNT',
  'BANK_TRANSFER',
] as const;

const ALL_ADDONS_ENUM = [
  'ADDON_NON_CASH_PAYMENT',
  'ADDON_THERMAL_RECEIPT',
  'ADDON_PRICING_SIMULATOR',
  'ADDON_PURCHASE_ORDER',
  'ADDON_INVENTORY_PRO',
  'ADDON_RESTO_QR_KDS',
  'ADDON_PROMO_CRM',
  'ADDON_ACCOUNTING_PRO',
  'ADDON_TAX_CORETAX',
  'ADDON_EXTRA_BRANCH',
  'ADDON_EXTRA_STAFF',
  'ADDON_WA_FONNTE',
  'ADDON_LANDING_PAGE',
] as const;

const tenantDb = new PartitionedTenantDatabase();
const seededCustomers = createInitialCustomers();
const seededWorkspaces = createInitialWorkspaces();
tenantDb.seedIfEmpty({
  initialCustomers: seededCustomers,
  initialWorkspaces: seededWorkspaces,
});
// Additive backfill: ensure newly added demo verticals (Barbershop & Toko Retail) exist on existing disk DBs
for (const demoCust of seededCustomers) {
  if (!tenantDb.findCustomerById(demoCust.id)) {
    tenantDb.upsertCustomer(demoCust);
    const matchingWs = seededWorkspaces.find((w) => w.tenant.id === demoCust.primaryTenantId);
    if (matchingWs) {
      tenantDb.saveWorkspace('DEMO', demoCust.id, matchingWs);
    }
  }
}
// Ensure demo Warung Makmur Jaya workspace starts in a clean normal state without pre-seeded variance alerts
const demoWarungRecord = tenantDb.findWorkspaceByTenantId('tenant-warung-berkah');
if (demoWarungRecord && demoWarungRecord.scope === 'DEMO') {
  const existingShifts = demoWarungRecord.workspace.cashierShifts ?? [];
  const existingAudits = demoWarungRecord.workspace.auditLogs ?? [];
  const hasOldSeedVariance = existingShifts.some(
    (s) => (s.id === 'sh-w-1' || s.id === 'sh-w-2') && s.cashVariance !== '0.0000'
  );
  const hasOldSeedAudit = existingAudits.some((a) => a.id === 'aud-w-1');
  if (hasOldSeedVariance || hasOldSeedAudit) {
    demoWarungRecord.workspace.cashierShifts = existingShifts.map((s) =>
      s.id === 'sh-w-1' || s.id === 'sh-w-2'
        ? { ...s, actualClosingCash: s.expectedCash, cashVariance: '0.0000' }
        : s
    );
    demoWarungRecord.workspace.auditLogs = existingAudits.filter(
      (a) => a.id !== 'aud-w-1'
    );
    tenantDb.saveWorkspace('DEMO', demoWarungRecord.ownerAccountId, demoWarungRecord.workspace);
  }

  // Additive backfill: ensure Warung Sembako demo products expose Multi-Satuan (dus/pcs)
  const freshWarungSeed = seededWorkspaces.find((w) => w.tenant.id === 'tenant-warung-berkah');
  const existingMie = demoWarungRecord.workspace.products.find((p) => p.id === 'prod-w-mie');
  if (freshWarungSeed && existingMie && !existingMie.secondaryUnit) {
    const seedProductById = new Map(freshWarungSeed.products.map((p) => [p.id, p]));
    demoWarungRecord.workspace.products = demoWarungRecord.workspace.products.map((prod) => {
      const seedProd = seedProductById.get(prod.id);
      if (!seedProd || !seedProd.secondaryUnit) return prod;
      if (prod.id === 'prod-w-mie' && prod.unit === 'dus') {
        return {
          ...prod,
          name: seedProd.name,
          sizeLabel: seedProd.sizeLabel,
          description: seedProd.description,
          unit: seedProd.unit,
          secondaryUnit: seedProd.secondaryUnit,
          secondaryUnitRatio: seedProd.secondaryUnitRatio,
          secondaryUnitSellingPrice: seedProd.secondaryUnitSellingPrice,
          sellingPrice: seedProd.sellingPrice,
          costPriceAvg: seedProd.costPriceAvg,
          stockQty: seedProd.stockQty,
          minStockAlert: seedProd.minStockAlert,
        };
      }
      return {
        ...prod,
        secondaryUnit: seedProd.secondaryUnit,
        secondaryUnitRatio: seedProd.secondaryUnitRatio,
        secondaryUnitSellingPrice: seedProd.secondaryUnitSellingPrice,
      };
    });
    tenantDb.saveWorkspace('DEMO', demoWarungRecord.ownerAccountId, demoWarungRecord.workspace);
  }
}

const DATA_ROOT = resolveDefaultDataRoot();
const DEMO_CONFIG_PATH = path.join(DATA_ROOT, '_demo_config.json');
const DEMO_REQUESTS_PATH = path.join(DATA_ROOT, '_demo_requests.json');
const INFRA_CONFIG_PATH = path.join(DATA_ROOT, '_infra_config.json');
const FONNTE_GATEWAY_PATH = path.join(DATA_ROOT, '_fonnte_gateway.json');
const WA_FONNTE_LOGS_JSON_PATH = path.join(DATA_ROOT, '_wa_fonnte_logs.json');
const WA_FONNTE_WEB_LOG_PATH = path.join(DATA_ROOT, '_wa_fonnte_web.log');

function loadJsonFile<T>(filePath: string, fallback: T): T {
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
    }
  } catch {
    // fallback
  }
  return fallback;
}

function saveJsonFile(filePath: string, data: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
}

const DEMO_SEED_VERSION = '2026-12-realism-v3';
const DEMO_SEED_VERSION_PATH = path.join(DATA_ROOT, '_demo_seed_version.json');
const loadedDemoSeedMeta = loadJsonFile<{ version?: string }>(DEMO_SEED_VERSION_PATH, {});
if (loadedDemoSeedMeta.version !== DEMO_SEED_VERSION) {
  for (const demoCust of seededCustomers) {
    if (
      demoCust.accountScope === 'DEMO' &&
      !demoCust.id.startsWith('cust-demo-apv-') &&
      !demoCust.id.startsWith('cust-demo-reg-')
    ) {
      tenantDb.upsertCustomer(demoCust);
      const matchingWorkspaces = seededWorkspaces.filter(
        (w) =>
          w.tenant.ownerAccountId === demoCust.id ||
          demoCust.tenantIds.includes(w.tenant.id)
      );
      for (const matchingWs of matchingWorkspaces) {
        tenantDb.saveWorkspace('DEMO', demoCust.id, matchingWs);
      }
    }
  }
  saveJsonFile(DEMO_SEED_VERSION_PATH, {
    version: DEMO_SEED_VERSION,
    updatedAt: new Date().toISOString(),
  });
}

const loadedDemoConfig = loadJsonFile<Partial<SystemDemoConfig> & { policyVersion?: number }>(
  DEMO_CONFIG_PATH,
  DEFAULT_SYSTEM_DEMO_CONFIG
);
const needsDemoPolicyUpgrade = (loadedDemoConfig.policyVersion ?? 0) < 3;
let systemDemoConfig: SystemDemoConfig & { policyVersion?: number } = {
  ...DEFAULT_SYSTEM_DEMO_CONFIG,
  ...loadedDemoConfig,
  requireRegistrationForDemo: needsDemoPolicyUpgrade
    ? true
    : (loadedDemoConfig.requireRegistrationForDemo ?? true),
  policyVersion: 3,
  demoVisibility: {
    ...DEFAULT_SYSTEM_DEMO_CONFIG.demoVisibility,
    ...(loadedDemoConfig.demoVisibility ?? {}),
  },
};
systemDemoConfig.visibleDemoVerticals = (
  Object.keys(systemDemoConfig.demoVisibility) as BusinessVertical[]
).filter((v) => systemDemoConfig.demoVisibility[v] !== false);
if (needsDemoPolicyUpgrade) {
  saveJsonFile(DEMO_CONFIG_PATH, systemDemoConfig);
}

const LEGACY_DUMMY_DEMO_REQUEST_IDS = new Set(['req-demo-001', 'req-demo-002']);
let demoAppointmentRequests: DemoAppointmentRequest[] = loadJsonFile<DemoAppointmentRequest[]>(
  DEMO_REQUESTS_PATH,
  INITIAL_DEMO_APPOINTMENTS
).filter((reqItem) => !LEGACY_DUMMY_DEMO_REQUEST_IDS.has(reqItem.id));
const autoPaymentSessions = new Map<string, AutoPaymentSession>();

function extractSessionFromRequest(req: express.Request): SignedSessionPayload | null {
  const authHeader = String(req.headers.authorization || '');
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const payload = verifySessionToken(token);
  if (!payload) return null;
  if (payload.sessionId) {
    const accountKey = buildAccountSessionKey(payload.role, payload.email);
    const guardCheck = getSingleSessionGuardStore().verifyAndTouchSession(accountKey, payload.sessionId);
    if (!guardCheck.ok) {
      return null;
    }
  }
  return payload;
}

function finalizeSingleDeviceLogin(
  req: express.Request,
  res: express.Response,
  params: {
    sessionPayload: Omit<SignedSessionPayload, 'sessionId'>;
    authResponsePayload: Record<string, unknown>;
    clearBetterAuthCookies: (res: express.Response) => void;
    clientIp?: string;
  },
): express.Response {
  const guard = getSingleSessionGuardStore();
  const accountKey = buildAccountSessionKey(params.sessionPayload.role, params.sessionPayload.email);
  const deviceLabel = formatFriendlyDeviceLabel(String(req.headers['user-agent'] || ''));
  const ipAddress = params.clientIp || req.ip || '';
  const forceTakeover = Boolean(req.body?.forceTakeover);

  // Inspect if caller already holds a valid Bearer sessionId (e.g. same-browser refresh)
  let currentRequestSessionId: string | null = null;
  const authHeader = String(req.headers.authorization || '');
  if (authHeader.startsWith('Bearer ')) {
    const existingPayload = verifySessionToken(authHeader.slice(7).trim());
    if (existingPayload?.sessionId) {
      currentRequestSessionId = existingPayload.sessionId;
    }
  }

  if (!forceTakeover) {
    const conflict = guard.checkOrCreateConflict({
      accountKey,
      currentRequestSessionId,
      incomingDeviceLabel: deviceLabel,
      incomingIpAddress: ipAddress,
      sessionPayload: params.sessionPayload,
      authResponsePayload: params.authResponsePayload,
    });
    if (conflict.hasConflict && conflict.conflictToken && conflict.activeDevice) {
      return res.status(409).json({
        code: 'SESSION_CONFLICT',
        error: `Akun ini sedang aktif di perangkat lain (${conflict.activeDevice.deviceLabel}). Pilih untuk tetap di perangkat lama atau pindahkan sesi ke perangkat ini.`,
        conflictToken: conflict.conflictToken,
        activeDevice: conflict.activeDevice,
        incomingDeviceLabel: deviceLabel,
      });
    }
  }

  const sessionId = generateSessionId();
  const { replacedSessionId } = guard.activateSession({
    accountKey,
    sessionId,
    deviceLabel,
    ipAddress,
  });

  const realtimeUserChannel = buildUserRealtimeChannel(accountKey);
  if (replacedSessionId) {
    publishRealtimeEvent(realtimeUserChannel, 'SESSION_REVOKED', {
      revokedSessionId: replacedSessionId,
      replacedByDevice: deviceLabel,
      revokedAt: new Date().toISOString(),
      message: `Akun Anda baru saja masuk di ${deviceLabel}. Sesi di perangkat ini otomatis dinonaktifkan.`,
    });
  }

  const token = signSessionToken({
    ...params.sessionPayload,
    sessionId,
  });

  params.clearBetterAuthCookies(res);
  return res.status(200).json({
    ...params.authResponsePayload,
    token,
    sessionId,
    realtimeUserChannel,
  });
}

// In-memory idempotency & real-time KDS/QRIS sync store (backed by Firestore on authenticated clients)
interface LiveTicket {
  id: string;
  tenantId: string;
  tenantSlug: string;
  orderNumber: string;
  tableNumber: string;
  customerName: string;
  grandTotal: string;
  mdrFee: string;
  paymentStatus: 'PENDING_QRIS' | 'PENDING_CASHIER' | 'PAID';
  kitchenStatus: 'PENDING' | 'COOKING' | 'READY' | 'SERVED';
  items: Array<{ name: string; qty: number; unitPrice: string; notes?: string }>;
  autoPrintTriggered: boolean;
  gatewayRefId: string;
  customerPhoneWa?: string;
  createdAt: string;
  paidAt: string | null;
}

const processedWebhookRefs = new Map<string, { orderId: string; paidAt: string; mdrFee: string }>();
const liveTickets = new Map<string, LiveTicket>();
const dynamicCustomFields = new Map<
  string,
  Array<{
    id: string;
    tenantId: string;
    targetEntity: 'products' | 'orders' | 'expenses' | 'assets';
    fieldKey: string;
    fieldLabel: string;
    fieldType: 'TEXT' | 'NUMBER' | 'DATE' | 'BOOLEAN' | 'SELECT';
    options: string[];
    isRequired: boolean;
  }>
>();

function computeHmacSignature(payload: string): string {
  return crypto.createHmac('sha256', getQrisWebhookSecret()).update(payload).digest('hex');
}

const generateQrisSchema = z.object({
  tenantId: z.string().min(1),
  tenantSlug: z.string().min(1),
  orderId: z.string().min(1),
  orderNumber: z.string().min(1),
  tableNumber: z.string().min(1),
  customerName: z.string().min(1),
  grandTotal: z.string().regex(/^\d+(\.\d+)?$/),
  mdrRate: z.string().default('0.007'),
  items: z.array(
    z.object({
      name: z.string().min(1),
      qty: z.number().positive(),
      unitPrice: z.string(),
      notes: z.string().optional(),
    })
  ),
});

const qrisWebhookSchema = z.object({
  gatewayRefId: z.string().min(4),
  orderId: z.string().min(1),
  tenantId: z.string().min(1),
  amountPaid: z.string().regex(/^\d+(\.\d+)?$/),
  mdrRate: z.string().default('0.007'),
  status: z.enum(['SETTLEMENT', 'PAID']),
});

const customFieldSchema = z.object({
  tenantId: z.string().min(1),
  targetEntity: z.enum(['products', 'orders', 'expenses', 'assets']),
  fieldKey: z
    .string()
    .min(2)
    .max(64)
    .regex(/^[a-z0-9_]+$/),
  fieldLabel: z.string().min(2).max(100),
  fieldType: z.enum(['TEXT', 'NUMBER', 'DATE', 'BOOLEAN', 'SELECT']),
  options: z.array(z.string()).default([]),
  isRequired: z.boolean().default(false),
});

const MASTER_LOGIN_EMAIL = process.env.MASTER_ADMIN_EMAIL || 'master@kasirakun.id';
const MASTER_LOGIN_PASSWORD =
  process.env.MASTER_ADMIN_PASSWORD ||
  (process.env.NODE_ENV === 'production' || process.env.VERCEL ? '' : 'Master2026!');
const MASTER_GOOGLE_ADMIN_EMAIL = (
  process.env.MASTER_ADMIN_GOOGLE_EMAIL || 'dwiyana99@gmail.com'
)
  .trim()
  .toLowerCase();

const MODULE_PRICES: Record<string, string> = {
  POS_BASIC: '0',
  QR_TABLE_KITCHEN: '79000',
  ACCOUNTING_FULL: '99000',
  TAX_CORETAX: '49000',
  MULTI_BRANCH: '39000',
};

const SUBSCRIPTION_INVOICES_PATH = path.join(DATA_ROOT, '_subscription_invoices.json');

interface StoredSubscriptionInvoice {
  id: string;
  invoiceNumber: string;
  customerEmail: string;
  billingCycle: 'MONTHLY' | 'ANNUAL';
  planCode: SubscriptionPlanCode;
  selectedAddOns: AddOnModuleCode[];
  waFonnteQuotaTier?: WaFonnteQuotaTier;
  selectedModules: string[];
  subtotalAmount: string;
  dppNilaiLain: string;
  ppnAmount: string;
  grandTotal: string;
  paymentMethod: PaymentMethod;
  paymentStatus: 'PENDING_PAYMENT' | 'VERIFIED_PAID';
  gatewayProvider?: 'DOKU' | 'SIMULATOR';
  dokuEnvironment?: 'SANDBOX' | 'PRODUCTION';
  dokuCheckoutUrl?: string | null;
  qrString?: string | null;
  tenantId?: string | null;
  planAppliedAt?: string | null;
  gatewayRefId: string;
  paidAt: string | null;
  createdAt: string;
}

const subscriptionInvoices = new Map<string, StoredSubscriptionInvoice>();
const verifiedSubscriptionRefs = new Map<string, StoredSubscriptionInvoice>();

const loadedSubscriptionInvoices = loadJsonFile<StoredSubscriptionInvoice[]>(
  SUBSCRIPTION_INVOICES_PATH,
  []
);
for (const inv of loadedSubscriptionInvoices) {
  if (inv && inv.id) {
    subscriptionInvoices.set(inv.id, inv);
    if (inv.paymentStatus === 'VERIFIED_PAID' && inv.gatewayRefId) {
      verifiedSubscriptionRefs.set(inv.gatewayRefId, inv);
    }
  }
}

function persistSubscriptionInvoices(): void {
  const list = Array.from(subscriptionInvoices.values()).slice(-500);
  saveJsonFile(SUBSCRIPTION_INVOICES_PATH, list);
}

function findSubscriptionInvoice(idOrNumber?: string | null): StoredSubscriptionInvoice | undefined {
  const needle = (idOrNumber || '').trim();
  if (!needle) return undefined;
  const direct = subscriptionInvoices.get(needle);
  if (direct) return direct;
  for (const inv of subscriptionInvoices.values()) {
    if (inv.invoiceNumber === needle || inv.gatewayRefId === needle) {
      return inv;
    }
  }
  return undefined;
}

const passwordRecoveryManager = new PasswordRecoveryManager();

const masterLoginSchema = z.object({
  email: z.string().trim().min(3, 'Masukkan email atau username Anda.').max(255),
  password: z.string().min(6, 'Kata sandi minimal 6 karakter.'),
  captchaChallengeToken: z.string().max(1024).optional(),
  captchaAnswer: z.string().max(32).optional(),
  turnstileToken: z.string().max(4096).optional(),
  humanTicket: z.string().max(1024).optional(),
});

const forgotPasswordRequestSchema = z.object({
  identifier: z.string().trim().min(3, 'Masukkan email atau username akun Anda.').max(255),
  role: z.enum(['AUTO', 'CUSTOMER', 'MASTER_ADMIN']).optional().default('AUTO'),
});

const resetPasswordConfirmSchema = z.object({
  identifier: z.string().trim().min(3).max(255),
  role: z.enum(['AUTO', 'CUSTOMER', 'MASTER_ADMIN']).optional().default('AUTO'),
  code: z.string().trim().min(6, 'Kode pemulihan harus 6 digit.').max(12),
  newPassword: z.string().min(6, 'Kata sandi baru minimal 6 karakter.').max(120),
});

const recoverAccountSchema = z.object({
  phone: z.string().trim().min(7, 'Masukkan nomor WhatsApp/HP yang terdaftar.').max(30),
  businessName: z.string().trim().max(150).optional().default(''),
});

const subscriptionCheckoutSchema = z.object({
  customerEmail: z.string().email().optional().default('calon.user@umkm.id'),
  customerName: z.string().trim().max(120).optional(),
  customerPhone: z.string().trim().max(30).optional(),
  tenantId: z.string().trim().max(120).optional(),
  billingCycle: z.enum(['MONTHLY', 'ANNUAL']).default('MONTHLY'),
  planCode: z.enum(['LITE', 'BASIC', 'PRO', 'EXPERT']).default('BASIC'),
  selectedAddOns: z.array(z.enum(ALL_ADDONS_ENUM)).optional().default([]),
  waFonnteQuotaTier: z.enum(['1000', '10000']).optional().default('1000'),
  extraBranchQty: z.number().int().min(1).max(50).optional().default(1),
  extraStaffQty: z.number().int().min(1).max(100).optional().default(1),
  selectedModules: z
    .array(z.enum(['POS_BASIC', 'QR_TABLE_KITCHEN', 'ACCOUNTING_FULL', 'TAX_CORETAX', 'MULTI_BRANCH']))
    .optional(),
  paymentMethod: z.enum(ALL_PAYMENT_METHODS_ENUM).default('QRIS_DYNAMIC'),
});

const subscriptionWebhookSchema = z.object({
  invoiceId: z.string().min(1),
  gatewayRefId: z.string().min(4),
  amountPaid: z.string().regex(/^\d+(\.\d+)?$/),
  status: z.enum(['SETTLEMENT', 'VERIFIED_PAID']),
});

export interface CreateExpressAppOptions {
  httpServer?: http.Server;
  enableVite?: boolean;
  serveStatic?: boolean;
}

export async function createExpressApp(
  options: CreateExpressAppOptions = {},
): Promise<express.Express> {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  const CAPACITOR_ALLOWED_ORIGINS = new Set([
    'https://localhost',
    'http://localhost',
    'capacitor://localhost',
    'ionic://localhost',
  ]);

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');

    const reqOrigin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
    if (reqOrigin && CAPACITOR_ALLOWED_ORIGINS.has(reqOrigin)) {
      res.setHeader('Access-Control-Allow-Origin', reqOrigin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, Idempotency-Key, x-workspace-version, x-oauth-handoff, X-Requested-With',
      );
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      if (req.method === 'OPTIONS') {
        return res.status(204).end();
      }
    }

    next();
  });

  const authRateWindows = new Map<string, number[]>();
  const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
  const RATE_LIMIT_MAX_ATTEMPTS = 40;
  const RATE_LIMITED_AUTH_PATHS = new Set([
    '/api/auth/master-login',
    '/api/auth/login',
    '/api/auth/captcha/verify',
    '/api/auth/forgot-password',
    '/api/auth/reset-password-confirm',
    '/api/auth/recover-account',
    '/api/auth/check-availability',
    '/api/auth/demo-register',
    '/api/auth/demo-register-google',
    '/api/qr-orders/cashier-submit',
  ]);
  app.use((req, res, next) => {
    const reqPath = req.path;
    if (req.method !== 'POST' || !RATE_LIMITED_AUTH_PATHS.has(reqPath)) {
      return next();
    }
    const clientIp =
      String(req.headers['x-forwarded-for'] || req.ip || req.socket.remoteAddress || 'unknown')
        .split(',')[0]
        .trim();
    const bucketKey = `${clientIp}::${reqPath}`;
    const now = Date.now();
    const recent = (authRateWindows.get(bucketKey) ?? []).filter(
      (ts) => now - ts < RATE_LIMIT_WINDOW_MS
    );
    if (recent.length >= RATE_LIMIT_MAX_ATTEMPTS) {
      const oldest = recent[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((RATE_LIMIT_WINDOW_MS - (now - oldest)) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: 'Terlalu banyak percobaan autentikasi. Silakan tunggu beberapa menit sebelum mencoba lagi.',
        retryAfterSec,
      });
    }
    recent.push(now);
    authRateWindows.set(bucketKey, recent);
    if (authRateWindows.size > 2000) {
      for (const [k, arr] of authRateWindows.entries()) {
        if (!arr.some((ts) => now - ts < RATE_LIMIT_WINDOW_MS)) {
          authRateWindows.delete(k);
        }
      }
    }
    return next();
  });

  // Seed Master Admin accounts directory with hashed credentials if empty
  if (tenantDb.listMasterAccounts().length === 0) {
    const initialMasters = await buildInitialMasterAdminAccounts({
      primaryEmail: MASTER_LOGIN_EMAIL,
      primaryPassword: MASTER_LOGIN_PASSWORD,
      secondaryOwnerEmail: MASTER_GOOGLE_ADMIN_EMAIL,
    });
    tenantDb.saveMasterAccounts(initialMasters);
  }

  // Mount Better Auth handler BEFORE express.json() for Better Auth specific paths,
  // preserving existing `/api/auth/login`, `/api/auth/master-login`, `/api/auth/register-onboarded`,
  // `/api/auth/demo-*`, and `/api/auth/magic-demo/*` endpoints intact.
  const BETTER_AUTH_PREFIXES = [
    '/api/auth/sign-in',
    '/api/auth/sign-up',
    '/api/auth/sign-out',
    '/api/auth/get-session',
    '/api/auth/callback',
    '/api/auth/error',
    '/api/auth/ok',
    '/api/auth/list-sessions',
    '/api/auth/revoke-session',
    '/api/auth/revoke-sessions',
    '/api/auth/link-social',
    '/api/auth/verify-email',
    '/api/auth/forget-password',
    '/api/auth/reset-password',
  ];
  app.use('/api/auth', (req, res, next) => {
    const startedAt = Date.now();
    const authStatus = getAuthConfigurationStatus();
    const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || 'unknown');
    res.on('finish', () => {
      console.info(
        `[auth-diag] ${req.method} ${req.originalUrl.split('?')[0]} host=${reqHost} status=${res.statusCode} baReady=${authStatus.betterAuthReady} googleReady=${authStatus.googleAuthConfigured} ms=${Date.now() - startedAt}`,
      );
    });
    next();
  });

  let envSecretsHandle: MountedEnvSecretsHandle | null = null;

  interface OAuthPopupHandoffRecord {
    userId: string;
    email: string;
    fullName: string;
    image: string | null;
    authMethod: 'GOOGLE' | 'EMAIL';
    expiresAt: number;
  }
  const oauthPopupHandoffs = new Map<string, OAuthPopupHandoffRecord>();
  const consumedOAuthHandoffNonces = new Map<string, number>();

  const resolveOAuthHandoffSecret = (): string => {
    const seed =
      (process.env.KASIRAKUN_DB_SESSION_SECRET || '').trim() ||
      (process.env.BETTER_AUTH_SECRET || '').trim() ||
      (process.env.DATABASE_URL || '').trim();
    if (seed && !isPlaceholderEnvValue(seed)) {
      return crypto
        .createHmac('sha256', seed)
        .update('kasirakun:oauth-handoff:v1', 'utf8')
        .digest('hex');
    }
    return getRuntimeSecretHex('oauth-handoff-v1');
  };

  const signOAuthHandoffToken = (rec: OAuthPopupHandoffRecord): string => {
    const nonce = crypto.randomBytes(16).toString('base64url');
    const b64 = Buffer.from(JSON.stringify({ ...rec, nonce }), 'utf8').toString('base64url');
    const sig = crypto
      .createHmac('sha256', resolveOAuthHandoffSecret())
      .update(b64, 'utf8')
      .digest('base64url');
    return `${b64}.${sig}`;
  };

  const verifyAndConsumeOAuthHandoffCode = (code: string): OAuthPopupHandoffRecord | null => {
    const now = Date.now();
    const inMemoryRec = oauthPopupHandoffs.get(code);
    if (inMemoryRec) {
      oauthPopupHandoffs.delete(code);
      return inMemoryRec.expiresAt > now ? inMemoryRec : null;
    }

    const parts = code.split('.');
    if (parts.length !== 2) return null;
    const [b64, sig] = parts;
    if (!b64 || !sig) return null;

    const expectedSig = crypto
      .createHmac('sha256', resolveOAuthHandoffSecret())
      .update(b64, 'utf8')
      .digest('base64url');
    const sigBuf = Buffer.from(sig, 'utf8');
    const expBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }

    try {
      const parsed = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8')) as
        | (OAuthPopupHandoffRecord & { nonce?: string })
        | null;
      if (
        !parsed ||
        typeof parsed.userId !== 'string' ||
        typeof parsed.email !== 'string' ||
        typeof parsed.expiresAt !== 'number' ||
        typeof parsed.nonce !== 'string'
      ) {
        return null;
      }
      if (consumedOAuthHandoffNonces.has(parsed.nonce)) {
        return null;
      }
      if (parsed.expiresAt <= now) {
        return null;
      }
      consumedOAuthHandoffNonces.set(parsed.nonce, parsed.expiresAt);
      if (consumedOAuthHandoffNonces.size > 2000) {
        for (const [k, exp] of consumedOAuthHandoffNonces.entries()) {
          if (exp <= now) consumedOAuthHandoffNonces.delete(k);
        }
      }
      return {
        userId: parsed.userId,
        email: parsed.email,
        fullName: parsed.fullName,
        image: parsed.image ?? null,
        authMethod: parsed.authMethod === 'GOOGLE' ? 'GOOGLE' : 'EMAIL',
        expiresAt: parsed.expiresAt,
      };
    } catch {
      return null;
    }
  };

  const pruneExpiredOAuthHandoffs = () => {
    const now = Date.now();
    for (const [code, rec] of oauthPopupHandoffs.entries()) {
      if (rec.expiresAt <= now) oauthPopupHandoffs.delete(code);
    }
    for (const [nonce, exp] of consumedOAuthHandoffNonces.entries()) {
      if (exp <= now) consumedOAuthHandoffNonces.delete(nonce);
    }
  };

  app.use((req, res, next) => {
    const reqPath = req.path || '';
    const isBetterAuthPath = BETTER_AUTH_PREFIXES.some(
      (prefix) => reqPath === prefix || reqPath.startsWith(`${prefix}/`),
    );
    if (!isBetterAuthPath) {
      next();
      return;
    }

    void (async () => {
      if (isDatabaseConfigured()) {
        await ensureNeonAwake();
        if (!isGoogleOAuthConfigured()) {
          await syncPlatformEnvVaultBestEffort('better-auth-middleware');
        }
      }

      const reqOrigin = extractRequestOrigin(req);
      const authInstance = getBetterAuthInstance(reqOrigin);
      if (!authInstance) {
        if (reqPath === '/api/auth/sign-out' || reqPath === '/api/auth/sign-out/') {
          return res.status(200).json({ ok: true, signedOut: true });
        }
        return res.status(503).json({
          error:
            'Layanan Better Auth (PostgreSQL Neon) belum terhubung. Atur DATABASE_URL dan BETTER_AUTH_SECRET di Vercel atau Master Admin > Pengaturan API.',
          code: 'BETTER_AUTH_DB_UNCONFIGURED',
        });
      }

      const handler = toNodeHandler(authInstance);
      await Promise.resolve(handler(req, res));
    })().catch(() => {
      if (!res.headersSent) {
        res.status(500).json({
          error: 'Terjadi gangguan pada layanan autentikasi. Silakan coba lagi.',
        });
      }
    });
  });

  // Transparent Gzip request body decompression (cuts sync payloads 80–88% to stay well under Vercel 4.5MB limit)
  app.use((req, res, next) => {
    const enc = String(req.headers['content-encoding'] || '').trim().toLowerCase();
    if (enc !== 'gzip') return next();
    const chunks: Buffer[] = [];
    let totalCompressed = 0;
    const MAX_COMPRESSED_BYTES = 4_200_000;
    const MAX_DECOMPRESSED_BYTES = 15_000_000;
    let aborted = false;

    req.on('data', (chunk: Buffer) => {
      if (aborted) return;
      totalCompressed += chunk.length;
      if (totalCompressed > MAX_COMPRESSED_BYTES) {
        aborted = true;
        res.status(413).json({ error: 'Payload terkompresi melebihi batas maksimal server.' });
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (aborted) return;
      try {
        const compressed = Buffer.concat(chunks);
        const decompressed = zlib.gunzipSync(compressed, {
          maxOutputLength: MAX_DECOMPRESSED_BYTES,
        });
        const text = decompressed.toString('utf8');
        (req as express.Request & { rawBody?: string }).rawBody = text;
        const contentType = String(req.headers['content-type'] || '').toLowerCase();
        if (contentType.includes('application/json') || text.trim().startsWith('{') || text.trim().startsWith('[')) {
          req.body = JSON.parse(text);
        } else {
          req.body = text;
        }
        delete req.headers['content-encoding'];
        next();
      } catch {
        res.status(400).json({ error: 'Gagal mendekode payload gzip yang dikirim klien.' });
      }
    });
    req.on('error', () => {
      if (!aborted && !res.headersSent) {
        res.status(400).json({ error: 'Aliran data terkompresi terputus.' });
      }
    });
  });

  app.use((req, res, next) => {
    // Skip express.json() if already parsed by the gzip middleware above
    if (req.body && typeof req.body === 'object' && Object.keys(req.body as Record<string, unknown>).length > 0) {
      return next();
    }
    return express.json({
      limit: '10mb',
      verify: (r, _rs, buf) => {
        (r as express.Request & { rawBody?: string }).rawBody = buf.toString('utf8');
      },
    })(req, res, (err) => {
      if (err) return next(err);
      // Transparently unpack CapacitorHttp-safe `{ __gzipBase64: "..." }` envelope (Android APK/AAB)
      if (
        req.body &&
        typeof req.body === 'object' &&
        !Array.isArray(req.body) &&
        typeof (req.body as { __gzipBase64?: unknown }).__gzipBase64 === 'string' &&
        Object.keys(req.body as Record<string, unknown>).length === 1
      ) {
        try {
          const b64 = (req.body as { __gzipBase64: string }).__gzipBase64;
          const compressed = Buffer.from(b64, 'base64');
          const decompressed = zlib.gunzipSync(compressed, { maxOutputLength: 15_000_000 });
          const text = decompressed.toString('utf8');
          (req as express.Request & { rawBody?: string }).rawBody = text;
          req.body = JSON.parse(text);
        } catch {
          return res.status(400).json({ error: 'Gagal mendekode amplop backup gzip dari aplikasi mobile.' });
        }
      }
      return next();
    });
  });

  // Zero-DB lightweight liveness & network stability probe (never wakes Neon PostgreSQL)
  app.get('/api/ping', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ ok: true, ts: Date.now() });
  });

  // Healthcheck endpoint for Vercel, Neon PostgreSQL, Universal S3, and Better Auth verification
  app.get('/api/health', async (req, res) => {
    if (envSecretsHandle) {
      try {
        await Promise.race([
          envSecretsHandle.ensureSynced('health-sync'),
          new Promise<void>((resolve) => setTimeout(resolve, 2500)),
        ]);
      } catch {
        // non-fatal during health check
      }
    }
    const reqOrigin = extractRequestOrigin(req);
    const dbHealth = await checkDatabaseHealth();
    const authStatus = getAuthConfigurationStatus(process.env, reqOrigin);
    const storageConfigured = isS3StorageConfigured();
    res.status(200).json({
      status: dbHealth.status === 'error' ? 'degraded' : 'ok',
      database: dbHealth.status,
      ...(typeof dbHealth.latencyMs === 'number' ? { databaseLatencyMs: dbHealth.latencyMs } : {}),
      storageConfigured,
      googleAuthConfigured: authStatus.googleAuthConfigured,
      betterAuthConfigured: authStatus.betterAuthReady,
      service: 'kasirakun-umkm',
      timestamp: new Date().toISOString(),
    });
  });

  // Google Play Store Digital Asset Links (App Links & WebAuthn Passkey binding for id.kasirakun.umkm)
  app.get(
    [
      '/.well-known/assetlinks.json',
      '/api/.well-known/assetlinks.json',
      '/api/well-known/assetlinks.json',
    ],
    (_req, res) => {
    const raw = (process.env.ANDROID_APP_SHA256_FINGERPRINTS || '').trim();
    const fingerprints = raw
      .split(/[,;\s]+/)
      .map((s) => s.trim().toUpperCase())
      .filter((s) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(s));
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    if (fingerprints.length === 0) {
      return res.status(200).json([]);
    }
    return res.status(200).json([
      {
        relation: [
          'delegate_permission/common.handle_all_urls',
          'delegate_permission/common.get_login_creds',
        ],
        target: {
          namespace: 'android_app',
          package_name: 'id.kasirakun.umkm',
          sha256_cert_fingerprints: fingerprints,
        },
      },
    ]);
  });

  // Safe, non-secret diagnostic endpoint to inspect Better Auth routing, BETTER_AUTH_URL match, and Google OAuth readiness
  app.get('/api/auth/diagnostics', async (req, res) => {
    if (envSecretsHandle) {
      try {
        await Promise.race([
          envSecretsHandle.ensureSynced('diagnostics-sync'),
          new Promise<void>((resolve) => setTimeout(resolve, 2500)),
        ]);
      } catch {
        // non-fatal during diagnostics
      }
    }
    const reqOrigin = extractRequestOrigin(req);
    const authStatus = getAuthConfigurationStatus(process.env, reqOrigin);
    const authInstance = getBetterAuthInstance(reqOrigin);
    const trustedOrigins = buildTrustedOrigins(process.env, reqOrigin);
    const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').trim();
    const proto = String(req.headers['x-forwarded-proto'] || (rawHost.includes('localhost') ? 'http' : 'https'))
      .split(',')[0]
      .trim();
    const requestOrigin = reqOrigin || (rawHost ? `${proto}://${rawHost}` : authStatus.baseURL);

    let configuredHost = '';
    try {
      configuredHost = new URL(authStatus.baseURL).host;
    } catch {
      configuredHost = '';
    }
    const betterAuthUrlMatchesRequestHost = Boolean(
      rawHost && configuredHost && rawHost.toLowerCase() === configuredHost.toLowerCase(),
    );
    const requestOriginTrusted =
      trustedOrigins.includes(requestOrigin) ||
      (rawHost.endsWith('.vercel.app') && trustedOrigins.includes('https://*.vercel.app')) ||
      (rawHost.endsWith('.run.app') && trustedOrigins.includes('https://*.run.app'));

    const hints: string[] = [];
    if (!authStatus.databaseConfigured) {
      hints.push('DATABASE_URL Neon belum terpasang atau masih berupa placeholder.');
    }
    if (!authStatus.betterAuthSecretConfigured) {
      hints.push('BETTER_AUTH_SECRET belum terpasang atau kurang dari 16 karakter.');
    }
    if (!betterAuthUrlMatchesRequestHost && rawHost) {
      hints.push(
        `BETTER_AUTH_URL (${authStatus.baseURL}) berbeda dengan host saat ini (${requestOrigin}). Sesuaikan BETTER_AUTH_URL di Vercel lalu Redeploy.`,
      );
    }
    if (!authStatus.googleAuthConfigured) {
      hints.push(
        `Login Google belum aktif karena GOOGLE_CLIENT_ID dan GOOGLE_CLIENT_SECRET belum diisi. Pasang Redirect URI: ${authStatus.baseURL}/api/auth/callback/google`,
      );
    }

    return res.status(200).json({
      status: 'ok',
      matchedPath: req.path,
      originalUrl: req.originalUrl.split('?')[0],
      requestHost: rawHost || null,
      requestOrigin,
      configuredBetterAuthUrl: authStatus.baseURL,
      betterAuthUrlMatchesRequestHost,
      requestOriginTrusted,
      betterAuthMounted: Boolean(authInstance),
      betterAuthReady: authStatus.betterAuthReady,
      betterAuthSecretConfigured: authStatus.betterAuthSecretConfigured,
      databaseConfigured: authStatus.databaseConfigured,
      googleAuthConfigured: authStatus.googleAuthConfigured,
      googleCallbackUrl: `${authStatus.baseURL}/api/auth/callback/google`,
      storageConfigured: isS3StorageConfigured(),
      masterGoogleAdminEmail: MASTER_GOOGLE_ADMIN_EMAIL,
      masterPasswordCustomConfigured: Boolean(process.env.MASTER_ADMIN_PASSWORD?.trim()),
      newUserGoogleOnboardingEnabled: true,
      vercelEnv: process.env.VERCEL_ENV || (process.env.VERCEL ? 'vercel' : 'local'),
      hints,
      timestamp: new Date().toISOString(),
    });
  });

  // Public non-sensitive auth capability check for Login & Register pages
  app.get('/api/auth/config-status', async (req, res) => {
    if (isDatabaseConfigured() && !isGoogleOAuthConfigured()) {
      await syncPlatformEnvVaultBestEffort('auth-config-status');
    }
    const authStatus = getAuthConfigurationStatus(process.env, extractRequestOrigin(req));
    return res.status(200).json({
      googleAuthConfigured: authStatus.googleAuthConfigured,
      betterAuthSecretConfigured: authStatus.betterAuthSecretConfigured,
      databaseConfigured: authStatus.databaseConfigured,
      betterAuthReady: authStatus.betterAuthReady,
      storageConfigured: isS3StorageConfigured(),
      turnstileConfigured: isTurnstileConfigured(process.env),
      turnstileSiteKey: getTurnstileSiteKey(process.env),
    });
  });

  // Human verification challenge generator (Cloudflare Turnstile when configured, simple random-code CAPTCHA by default)
  app.get('/api/auth/captcha', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    const codeChallenge = generateCodeCaptchaChallenge();
    const turnstileEnabled = isTurnstileConfigured(process.env);
    return res.status(200).json({
      mode: turnstileEnabled ? 'turnstile' : 'code',
      siteKey: turnstileEnabled ? getTurnstileSiteKey(process.env) : null,
      challengeToken: codeChallenge.challengeToken,
      svgDataUrl: codeChallenge.svgDataUrl,
      expiresAt: codeChallenge.expiresAt,
    });
  });

  // Pre-auth human verification check (used before Google OAuth / Passkey / Register)
  app.post('/api/auth/captcha/verify', async (req, res) => {
    const clientIp =
      String(req.headers['x-forwarded-for'] || req.ip || req.socket.remoteAddress || '')
        .split(',')[0]
        .trim() || undefined;
    const verification = await verifyHumanChallengePayload(
      {
        captchaChallengeToken:
          typeof req.body?.captchaChallengeToken === 'string' ? req.body.captchaChallengeToken : undefined,
        captchaAnswer: typeof req.body?.captchaAnswer === 'string' ? req.body.captchaAnswer : undefined,
        turnstileToken: typeof req.body?.turnstileToken === 'string' ? req.body.turnstileToken : undefined,
        humanTicket: typeof req.body?.humanTicket === 'string' ? req.body.humanTicket : undefined,
      },
      { remoteIp: clientIp }
    );

    if (!verification.ok) {
      const replacement = generateCodeCaptchaChallenge();
      return res.status(400).json({
        ok: false,
        error: verification.error || 'Verifikasi keamanan gagal.',
        nextChallenge: {
          challengeToken: replacement.challengeToken,
          svgDataUrl: replacement.svgDataUrl,
          expiresAt: replacement.expiresAt,
        },
      });
    }

    const issued = issueHumanVerifiedTicket(verification.mode === 'turnstile' ? 'turnstile' : 'code');
    return res.status(200).json({
      ok: true,
      mode: verification.mode,
      humanTicket: issued.ticket,
      expiresAt: issued.expiresAt,
    });
  });

  // Native Android APK OAuth launcher: starts Better Auth Google OAuth inside Chrome Custom Tab
  // so the CSRF state cookie lives in the exact same browser cookie jar as Google's callback.
  app.get(['/api/auth/native-google-start', '/api/auth/native-google-start/'], async (req, res) => {
    const sendNativeError = (msg: string) => {
      const deepLink = `id.kasirakun.umkm://oauth-callback?error=${encodeURIComponent(msg)}`;
      const escAttr = (v: string) =>
        v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const safeJson = JSON.stringify(deepLink).replace(/</g, '\\u003c');
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).send(`<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Login Google — KasirAkun UMKM</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #FAFAF9; color: #1C1917; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 24px; }
    .card { max-width: 420px; width: 100%; background: #FFFFFF; border: 1px solid #E7E5E4; border-radius: 12px; padding: 24px; text-align: center; }
    h1 { font-size: 16px; margin: 0 0 8px; }
    p { font-size: 13px; color: #57534E; margin: 0; line-height: 1.5; }
    .btn { display: inline-block; margin-top: 16px; padding: 10px 18px; border-radius: 8px; background: #059669; color: #FFFFFF; text-decoration: none; font-size: 13px; font-weight: 600; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Login Google Belum Bisa Dimulai</h1>
    <p>${escAttr(msg)}</p>
    <a class="btn" href="${escAttr(deepLink)}">Kembali ke KasirAkun UMKM</a>
  </div>
  <script>try { window.location.replace(${safeJson}); } catch (e) {}</script>
</body>
</html>`);
    };

    if (isDatabaseConfigured()) {
      await ensureNeonAwake();
      if (!isGoogleOAuthConfigured()) {
        await syncPlatformEnvVaultBestEffort('native-google-start');
      }
    }
    const reqOrigin = extractRequestOrigin(req);
    const authStatus = getAuthConfigurationStatus(process.env, reqOrigin);
    if (!authStatus.googleAuthConfigured || !authStatus.betterAuthReady) {
      return sendNativeError(
        'Login Google belum aktif di server. Lengkapi GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, dan DATABASE_URL Neon di Vercel.'
      );
    }
    const authInstance = getBetterAuthInstance(reqOrigin);
    if (!authInstance) {
      return sendNativeError('Layanan autentikasi belum siap di server.');
    }

    const baseURL = authStatus.baseURL.replace(/\/+$/, '');
    const callbackURL = `${baseURL}/api/auth/oauth-popup-done?native=1`;
    const errorCallbackURL = `${baseURL}/api/auth/oauth-popup-done?native=1&error=oauth_failed`;

    try {
      const baResp = await authInstance.api.signInSocial({
        headers: fromNodeHeaders(req.headers),
        body: {
          provider: 'google',
          callbackURL,
          newUserCallbackURL: callbackURL,
          errorCallbackURL,
          disableRedirect: true,
        },
        asResponse: true,
      });

      const respHeaders = baResp.headers as Headers & { getSetCookie?: () => string[] };
      const setCookies =
        typeof respHeaders.getSetCookie === 'function'
          ? respHeaders.getSetCookie()
          : baResp.headers.get('set-cookie')
          ? [baResp.headers.get('set-cookie') as string]
          : [];
      for (const cookie of setCookies) {
        if (cookie) res.append('Set-Cookie', cookie);
      }

      const data = (await baResp.json().catch(() => ({}))) as { url?: string; message?: string };
      if (!baResp.ok || !data?.url) {
        return sendNativeError(data?.message || 'Gagal menyiapkan halaman login Google dari server.');
      }

      let parsedUrl: URL;
      try {
        parsedUrl = new URL(data.url);
      } catch {
        return sendNativeError('URL otorisasi Google dari server tidak valid.');
      }
      if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
        return sendNativeError('URL otorisasi Google dari server tidak didukung.');
      }

      res.setHeader('Cache-Control', 'no-store');
      return res.redirect(302, parsedUrl.toString());
    } catch {
      return sendNativeError('Terjadi kendala saat menghubungkan ke layanan login Google.');
    }
  });

  // Iframe-safe OAuth popup completion page: verifies Better Auth top-level cookie,
  // mints a single-use 90s handoffCode, notifies window.opener via postMessage, and closes the popup.
  app.get(['/api/auth/oauth-popup-done', '/api/auth/oauth-popup-done/'], async (req, res) => {
    pruneExpiredOAuthHandoffs();
    const rawError = typeof req.query.error === 'string' ? req.query.error.trim() : '';
    let handoffCode = '';
    let errorMessage = rawError
      ? rawError === 'oauth_failed'
        ? 'Login Google dibatalkan atau Authorized Redirect URI belum cocok di Google Cloud Console.'
        : `Autentikasi Google gagal (${rawError}).`
      : '';

    if (!errorMessage) {
      if (isDatabaseConfigured()) {
        await ensureNeonAwake();
        if (!isGoogleOAuthConfigured()) {
          await syncPlatformEnvVaultBestEffort('oauth-popup-done');
        }
      }
      const authInstance = getBetterAuthInstance(extractRequestOrigin(req));
      if (!authInstance) {
        errorMessage = 'Layanan Better Auth (Neon PostgreSQL) belum terhubung di server ini.';
      } else {
        try {
          const baSession = await authInstance.api.getSession({
            headers: fromNodeHeaders(req.headers),
          });
          if (baSession?.user?.email) {
            handoffCode = signOAuthHandoffToken({
              userId: baSession.user.id,
              email: baSession.user.email.trim().toLowerCase(),
              fullName: baSession.user.name || baSession.user.email.split('@')[0] || 'Pengguna KasirAkun',
              image: baSession.user.image ?? null,
              authMethod: 'GOOGLE',
              expiresAt: Date.now() + 90_000,
            });
          } else {
            errorMessage =
              'Sesi Google tidak ditemukan setelah callback. Pastikan Authorized Redirect URI di Google Cloud Console cocok dengan domain ini.';
          }
        } catch {
          errorMessage = 'Gagal memverifikasi sesi Google dari server autentikasi.';
        }
      }
    }

    const isNativeReturn = req.query.native === '1';
    const nativeDeepLinkUrl = isNativeReturn
      ? `id.kasirakun.umkm://oauth-callback?${
          handoffCode
            ? `handoffCode=${encodeURIComponent(handoffCode)}`
            : `error=${encodeURIComponent(errorMessage || 'Login Google belum berhasil.')}`
        }`
      : '';
    const escapeHtmlAttr = (val: string) =>
      val.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const safeNativeDeepLinkJson = JSON.stringify(nativeDeepLinkUrl).replace(/</g, '\\u003c');

    const safePayloadJson = JSON.stringify({
      type: 'KASIRAKUN_OAUTH_SUCCESS',
      handoffCode: handoffCode || null,
      error: errorMessage || null,
    }).replace(/</g, '\\u003c');

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).send(`<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Autentikasi Google — KasirAkun UMKM</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #FAFAF9; color: #1C1917; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 24px; }
    .card { max-width: 420px; width: 100%; background: #FFFFFF; border: 1px solid #E7E5E4; border-radius: 12px; padding: 24px; text-align: center; }
    h1 { font-size: 16px; margin: 0 0 8px; }
    p { font-size: 13px; color: #57534E; margin: 0; line-height: 1.5; }
    .btn { display: inline-block; margin-top: 16px; padding: 10px 18px; border-radius: 8px; background: #059669; color: #FFFFFF; text-decoration: none; font-size: 13px; font-weight: 600; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${errorMessage ? 'Login Google Belum Berhasil' : 'Login Google Berhasil'}</h1>
    <p>${
      isNativeReturn
        ? errorMessage
          ? 'Mengembalikan Anda ke aplikasi KasirAkun UMKM...'
          : 'Mengalihkan kembali ke aplikasi KasirAkun UMKM. Jika belum terbuka otomatis, ketuk tombol di bawah.'
        : errorMessage
        ? 'Mengirim detail kendala ke jendela utama...'
        : 'Menghubungkan sesi ke KasirAkun UMKM. Jendela ini akan tertutup otomatis.'
    }</p>
    ${
      isNativeReturn
        ? `<a class="btn" href="${escapeHtmlAttr(nativeDeepLinkUrl)}">Buka Aplikasi KasirAkun UMKM</a>`
        : ''
    }
  </div>
  <script>
    (function () {
      var payload = ${safePayloadJson};
      var nativeDeepLink = ${safeNativeDeepLinkJson};
      if (nativeDeepLink) {
        try {
          window.location.replace(nativeDeepLink);
        } catch (e) {}
        return;
      }
      if (window.opener && !window.opener.closed) {
        try {
          window.opener.postMessage(payload, window.location.origin);
        } catch (e) {}
        setTimeout(function () { window.close(); }, 250);
      } else {
        window.location.replace(payload.error ? '/login?oauth_error=1' : '/login?oauth_callback=1');
      }
    })();
  </script>
</body>
</html>`);
  });

  // Helper to explicitly expire all Better Auth session cookies (both standard & __Secure- HTTPS variants)
  // so logging out or switching into a manual/simulation/demo account can NEVER revive a stale Google session.
  const clearBetterAuthCookies = (res: express.Response) => {
    const cookieNames = [
      'better-auth.session_token',
      '__Secure-better-auth.session_token',
      'better-auth.session_data',
      '__Secure-better-auth.session_data',
      'better-auth.dont_remember',
      '__Secure-better-auth.dont_remember',
    ];
    for (const name of cookieNames) {
      const isSecurePrefix = name.startsWith('__Secure-');
      res.append(
        'Set-Cookie',
        `${name}=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Lax${
          isSecurePrefix ? '; Secure' : ''
        }`
      );
      if (!isSecurePrefix) {
        res.append(
          'Set-Cookie',
          `${name}=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=None; Secure`
        );
      }
    }
  };

  // Dedicated server-side logout endpoint: revokes Better Auth session in Neon PostgreSQL AND expires all cookies
  app.post('/api/auth/force-logout', async (req, res) => {
    const authInstance = getBetterAuthInstance(extractRequestOrigin(req));
    if (authInstance) {
      try {
        await authInstance.api.signOut({
          headers: fromNodeHeaders(req.headers),
        });
      } catch {
        // Always expire browser cookies even if DB session was already gone
      }
    }
    clearBetterAuthCookies(res);
    return res.status(200).json({ ok: true, signedOut: true });
  });

  // Unified current session reader (Better Auth cookie OR existing HMAC Bearer token)
  app.get('/api/auth/me', async (req, res) => {
    const current = await getCurrentSession(req, extractSessionFromRequest);
    if (!current) {
      return res.status(200).json({ authenticated: false });
    }
    return res.status(200).json({
      authenticated: true,
      user: current,
    });
  });

  // Exchange an active Better Auth cookie session OR single-use popup handoff code
  // into a scoped KasirAkun workspace session + HMAC Bearer token.
  app.get('/api/auth/better-auth/exchange', async (req, res) => {
    pruneExpiredOAuthHandoffs();
    const rawHandoffHeader = req.headers['x-oauth-handoff'];
    const rawHandoffQuery = typeof req.query.handoffCode === 'string' ? req.query.handoffCode : '';
    const handoffCode = (
      Array.isArray(rawHandoffHeader) ? rawHandoffHeader[0] : rawHandoffHeader || rawHandoffQuery
    )?.trim();

    let resolvedIdentity: {
      userId: string;
      email: string;
      fullName: string;
      image: string | null;
      authMethod: 'GOOGLE' | 'EMAIL';
    } | null = null;

    if (handoffCode) {
      const rec = verifyAndConsumeOAuthHandoffCode(handoffCode);
      if (rec) {
        resolvedIdentity = {
          userId: rec.userId,
          email: rec.email,
          fullName: rec.fullName,
          image: rec.image,
          authMethod: rec.authMethod,
        };
      } else {
        return res.status(401).json({
          authenticated: false,
          error: 'Kode sesi popup Google sudah kedaluwarsa atau sudah dipakai. Silakan klik Masuk dengan Google lagi.',
        });
      }
    }

    if (isDatabaseConfigured()) {
      await ensureNeonAwake();
      if (!resolvedIdentity && !isGoogleOAuthConfigured()) {
        await syncPlatformEnvVaultBestEffort('better-auth-exchange');
      }
    }

    const authInstance = getBetterAuthInstance(extractRequestOrigin(req));
    if (!resolvedIdentity && !authInstance) {
      return res.status(200).json({ authenticated: false, betterAuthReady: false });
    }
    try {
      if (!resolvedIdentity && authInstance) {
        const baSession = await authInstance.api.getSession({
          headers: fromNodeHeaders(req.headers),
        });
        if (!baSession?.user?.email) {
          return res.status(200).json({ authenticated: false, betterAuthReady: true });
        }
        resolvedIdentity = {
          userId: baSession.user.id,
          email: baSession.user.email.trim().toLowerCase(),
          fullName: baSession.user.name || baSession.user.email.split('@')[0] || 'Pengguna KasirAkun',
          image: baSession.user.image ?? null,
          authMethod: 'EMAIL',
        };
      }

      if (!resolvedIdentity) {
        return res.status(200).json({ authenticated: false, betterAuthReady: true });
      }

      const emailNorm = resolvedIdentity.email;
      const prismaClient = getPrismaClient();
      const dbUser = prismaClient
        ? await prismaClient.user.findUnique({
            where: { email: emailNorm },
            select: { isSuperAdmin: true, accountStatus: true, fullName: true },
          })
        : null;

      // Determine whether user signed in via Google OAuth or credential
      let authMethod: 'GOOGLE' | 'EMAIL' = resolvedIdentity.authMethod;
      if (authMethod !== 'GOOGLE' && prismaClient) {
        const googleAcct = await prismaClient.authAccount.findFirst({
          where: { userId: resolvedIdentity.userId, providerId: 'google' },
          select: { id: true },
        });
        if (googleAcct) {
          authMethod = 'GOOGLE';
        }
      }

      const masterAccounts = tenantDb.listMasterAccounts();
      let customer = tenantDb.findCustomerByEmail(emailNorm);
      if (
        !customer &&
        !masterAccounts.some((m) => m.email.trim().toLowerCase() === emailNorm)
      ) {
        const hydrated = await hydrateUserFromPostgresByEmail(emailNorm);
        if (hydrated?.customer && hydrated.workspaces?.length) {
          const scope = resolveAccountScope(hydrated.customer);
          tenantDb.upsertCustomer(hydrated.customer);
          for (const ws of hydrated.workspaces) {
            tenantDb.saveWorkspace(scope, hydrated.customer.id, ws);
          }
          customer = hydrated.customer;
        }
      }
      const staffMatch = customer ? null : tenantDb.findStaffByEmail(emailNorm);

      const resolution = resolveBetterAuthLoginTarget({
        email: emailNorm,
        authMethod,
        masterAccounts,
        customer,
        staffMatch,
        isPostgresSuperAdmin: Boolean(dbUser?.isSuperAdmin),
      });

      if (!resolution.allowed) {
        return res.status(403).json({
          authenticated: false,
          error: resolution.error || 'Akses akun ditolak.',
        });
      }

      if (resolution.targetRole === 'MASTER_ADMIN') {
        const masterAcc = resolution.masterAccount;
        if (masterAcc) {
          tenantDb.upsertMasterAccount({
            ...masterAcc,
            lastLoginAt: new Date().toISOString(),
          });
        }
        const token = signSessionToken({
          role: 'MASTER_ADMIN',
          accountScope: 'REAL',
          ownerAccountId: masterAcc?.id || 'master-admin',
          email: emailNorm,
          allowedTenantIds: [],
          issuedAt: Date.now(),
        });
        return res.status(200).json({
          authenticated: true,
          role: 'MASTER_ADMIN',
          accountScope: 'REAL',
          authProvider: authMethod === 'GOOGLE' ? 'BETTER_AUTH_GOOGLE' : 'BETTER_AUTH_EMAIL',
          email: emailNorm,
          username: masterAcc?.username,
          fullName: masterAcc?.fullName || dbUser?.fullName || resolvedIdentity.fullName || 'Master Admin',
          phone: masterAcc?.phone || '',
          idleTimeoutMinutes: normalizeIdleTimeoutMinutes(
            masterAcc?.idleTimeoutMinutes,
            DEFAULT_MASTER_IDLE_TIMEOUT_MINUTES,
          ),
          token,
          customers: tenantDb.listCustomers().map(sanitizeCustomerForApi),
          workspaces: tenantDb.listAllWorkspaces(),
        });
      }

      if (resolution.targetRole === 'CUSTOMER' && resolution.customer) {
        const cust = resolution.customer;
        if (isDemoTrialExpired(cust)) {
          return res.status(403).json({
            authenticated: false,
            trialExpired: true,
            expiresAt: cust.demoExpiresAt,
            error:
              'Masa uji coba 7 hari akun demo Anda telah habis. Silakan pilih dan beli paket langganan untuk melanjutkan.',
          });
        }
        const scope = resolveAccountScope(cust);
        const workspaces = tenantDb.listWorkspacesForOwner(scope, cust.id);
        const token = signSessionToken({
          role: 'CUSTOMER',
          accountScope: scope,
          ownerAccountId: cust.id,
          email: cust.email,
          allowedTenantIds: cust.tenantIds,
          issuedAt: Date.now(),
        });
        return res.status(200).json({
          authenticated: true,
          role: 'CUSTOMER',
          accountScope: scope,
          needsDemoSetup: scope === 'DEMO' && workspaces.length === 0,
          authProvider: authMethod === 'GOOGLE' ? 'BETTER_AUTH_GOOGLE' : 'BETTER_AUTH_EMAIL',
          idleTimeoutMinutes: normalizeIdleTimeoutMinutes(
            cust.idleTimeoutMinutes,
            DEFAULT_USER_IDLE_TIMEOUT_MINUTES,
          ),
          token,
          customer: sanitizeCustomerForApi(cust),
          workspaces,
        });
      }

      if (resolution.targetRole === 'STAFF' && resolution.staffMatch) {
        const hit = resolution.staffMatch;
        const token = signSessionToken({
          role: 'STAFF',
          accountScope: hit.scope,
          ownerAccountId: hit.ownerAccountId,
          email: hit.staff.email,
          allowedTenantIds: [hit.workspace.tenant.id],
          staffId: hit.staff.id,
          staffTenantId: hit.workspace.tenant.id,
          issuedAt: Date.now(),
        });
        return res.status(200).json({
          authenticated: true,
          role: 'STAFF',
          accountScope: hit.scope,
          authProvider: authMethod === 'GOOGLE' ? 'BETTER_AUTH_GOOGLE' : 'BETTER_AUTH_EMAIL',
          idleTimeoutMinutes: normalizeIdleTimeoutMinutes(
            hit.staff.idleTimeoutMinutes,
            DEFAULT_STAFF_IDLE_TIMEOUT_MINUTES,
          ),
          token,
          staff: hit.staff,
          ownerAccount: hit.ownerAccount ? sanitizeCustomerForApi(hit.ownerAccount) : null,
          workspaces: [hit.workspace],
        });
      }

      return res.status(200).json({
        authenticated: true,
        needsOnboarding: true,
        authProvider: authMethod === 'GOOGLE' ? 'BETTER_AUTH_GOOGLE' : 'BETTER_AUTH_EMAIL',
        profile: {
          userId: resolvedIdentity.userId,
          email: emailNorm,
          fullName: dbUser?.fullName || resolvedIdentity.fullName || emailNorm.split('@')[0],
          image: resolvedIdentity.image,
        },
      });
    } catch {
      return res.status(200).json({ authenticated: false, betterAuthReady: true });
    }
  });

  // 0a. Master Admin Login (Verifies scrypt hash from Master Accounts directory + PostgreSQL fallback)
  app.post('/api/auth/master-login', async (req, res) => {
    const parsed = masterLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Format email/username atau kata sandi tidak valid.' });
    }
    const identifierNorm = parsed.data.email.trim().toLowerCase().replace(/^@/, '');
    const password = parsed.data.password;

    const masterAcc = tenantDb.findMasterAccountByUsernameOrEmail(identifierNorm);
    const resolvedEmail = masterAcc ? masterAcc.email.trim().toLowerCase() : identifierNorm;
    let verified = false;
    let displayName = 'Master Pemilik KasirAkun';
    let masterPhone = '';
    let masterId = 'master-admin';

    if (masterAcc) {
      if (masterAcc.status !== 'ACTIVE') {
        return res.status(403).json({
          error: 'Akun Master Admin ini sedang ditangguhkan. Hubungi pengelola utama.',
        });
      }
      if (!masterAcc.allowPasswordLogin) {
        return res.status(403).json({
          error: 'Login kata sandi dinonaktifkan untuk akun ini. Gunakan Masuk dengan Google.',
        });
      }
      verified = await verifyAccountPassword(password, masterAcc.passwordHash);
      if (!verified) {
        const envMasterPwd = (process.env.MASTER_ADMIN_PASSWORD || '').trim();
        const envMasterEmail = (process.env.MASTER_ADMIN_EMAIL || 'master@kasirakun.id')
          .trim()
          .toLowerCase();
        if (
          envMasterPwd &&
          !envMasterPwd.startsWith('<') &&
          (masterAcc.isPrimaryOwner || masterAcc.email.trim().toLowerCase() === envMasterEmail)
        ) {
          const a = Buffer.from(password, 'utf8');
          const b = Buffer.from(envMasterPwd, 'utf8');
          if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
            verified = true;
          }
        }
      }
      displayName = masterAcc.fullName;
      masterPhone = masterAcc.phone;
      masterId = masterAcc.id;
    } else if (identifierNorm.includes('@')) {
      // Fallback check against PostgreSQL Better Auth user if created directly in Neon DB
      const prismaClient = getPrismaClient();
      if (prismaClient) {
        try {
          const pgMaster = await prismaClient.user.findUnique({
            where: { email: resolvedEmail },
            include: {
              authAccounts: {
                where: { providerId: 'credential' },
                select: { password: true },
              },
            },
          });
          if (pgMaster?.isSuperAdmin && pgMaster.accountStatus === 'ACTIVE') {
            const hash = pgMaster.authAccounts[0]?.password || pgMaster.passwordHash;
            verified = await verifyAccountPassword(password, hash);
            displayName = pgMaster.fullName || pgMaster.name || displayName;
            masterPhone = pgMaster.phone || '';
            masterId = pgMaster.id;
          }
        } catch {
          verified = false;
        }
      }
    }

    if (!verified) {
      recordSystemActivityLog({
        actorEmail: resolvedEmail,
        actorName: displayName,
        actorRole: 'MASTER_ADMIN',
        category: 'AUTH_LOGIN',
        action: 'MASTER_LOGIN_FAILED',
        status: 'FAILED',
        summary: `Percobaan masuk Master Admin gagal untuk "${identifierNorm}".`,
        ipAddress: req.ip || '',
        userAgent: String(req.headers['user-agent'] || '').slice(0, 220),
      });
      return res.status(401).json({ error: 'Email/username atau kata sandi Master Admin tidak sesuai.' });
    }

    if (masterAcc) {
      tenantDb.upsertMasterAccount({
        ...masterAcc,
        lastLoginAt: new Date().toISOString(),
      });
    }

    const token = signSessionToken({
      role: 'MASTER_ADMIN',
      accountScope: 'REAL',
      ownerAccountId: masterId,
      email: resolvedEmail,
      allowedTenantIds: [],
      issuedAt: Date.now(),
    });

    recordSystemActivityLog({
      actorEmail: resolvedEmail,
      actorName: displayName,
      actorRole: 'MASTER_ADMIN',
      category: 'AUTH_LOGIN',
      action: 'MASTER_LOGIN_SUCCESS',
      status: 'SUCCESS',
      summary: `Master Admin "${displayName}" (${resolvedEmail}) berhasil masuk.`,
      ipAddress: req.ip || '',
      userAgent: String(req.headers['user-agent'] || '').slice(0, 220),
    });

    clearBetterAuthCookies(res);
    return res.status(200).json({
      authenticated: true,
      role: 'MASTER_ADMIN',
      accountScope: 'REAL',
      email: resolvedEmail,
      username: masterAcc?.username,
      fullName: displayName,
      phone: masterPhone,
      idleTimeoutMinutes: normalizeIdleTimeoutMinutes(
        masterAcc?.idleTimeoutMinutes,
        DEFAULT_MASTER_IDLE_TIMEOUT_MINUTES,
      ),
      token,
      customers: tenantDb.listCustomers().map(sanitizeCustomerForApi),
      workspaces: tenantDb.listAllWorkspaces(),
    });
  });

  // 0a-2. Unified Role-Aware Login (Master Admin, Owner/Customer, Demo, and Staff in ONE endpoint)
  app.post('/api/auth/login', async (req, res) => {
    const parsed = masterLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Format email/username atau kata sandi tidak valid.' });
    }

    const clientIp =
      String(req.headers['x-forwarded-for'] || req.ip || req.socket.remoteAddress || '')
        .split(',')[0]
        .trim() || undefined;
    const captchaCheck = await verifyHumanChallengePayload(
      {
        captchaChallengeToken: parsed.data.captchaChallengeToken,
        captchaAnswer: parsed.data.captchaAnswer,
        turnstileToken: parsed.data.turnstileToken,
        humanTicket: parsed.data.humanTicket,
      },
      { remoteIp: clientIp }
    );
    if (!captchaCheck.ok) {
      const replacement = generateCodeCaptchaChallenge();
      return res.status(400).json({
        error: captchaCheck.error || 'Verifikasi keamanan belum valid.',
        captchaError: true,
        nextChallenge: {
          challengeToken: replacement.challengeToken,
          svgDataUrl: replacement.svgDataUrl,
          expiresAt: replacement.expiresAt,
        },
      });
    }

    const identifierNorm = parsed.data.email.trim().toLowerCase().replace(/^@/, '');
    const password = parsed.data.password;

    // 0. Check Master Admin accounts first (by username OR email, + PostgreSQL isSuperAdmin fallback)
    const masterAcc = tenantDb.findMasterAccountByUsernameOrEmail(identifierNorm);
    if (masterAcc) {
      if (masterAcc.status !== 'ACTIVE') {
        return res.status(403).json({
          error: 'Akun Master Admin ini sedang ditangguhkan. Hubungi pengelola utama.',
        });
      }
      if (!masterAcc.allowPasswordLogin) {
        return res.status(403).json({
          error: 'Login kata sandi dinonaktifkan untuk akun ini. Gunakan tombol Masuk dengan Google.',
        });
      }
      let masterPasswordOk = await verifyAccountPassword(password, masterAcc.passwordHash);
      if (!masterPasswordOk) {
        const envMasterPwd = (process.env.MASTER_ADMIN_PASSWORD || '').trim();
        const envMasterEmail = (process.env.MASTER_ADMIN_EMAIL || 'master@kasirakun.id')
          .trim()
          .toLowerCase();
        if (
          envMasterPwd &&
          !envMasterPwd.startsWith('<') &&
          (masterAcc.isPrimaryOwner || masterAcc.email.trim().toLowerCase() === envMasterEmail)
        ) {
          const a = Buffer.from(password, 'utf8');
          const b = Buffer.from(envMasterPwd, 'utf8');
          if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
            masterPasswordOk = true;
          }
        }
      }
      if (masterPasswordOk) {
        const resolvedMasterEmail = masterAcc.email.trim().toLowerCase();
        tenantDb.upsertMasterAccount({
          ...masterAcc,
          lastLoginAt: new Date().toISOString(),
        });
        recordSystemActivityLog({
          actorEmail: resolvedMasterEmail,
          actorName: masterAcc.fullName,
          actorRole: 'MASTER_ADMIN',
          category: 'AUTH_LOGIN',
          action: 'LOGIN_MASTER_SUCCESS',
          status: 'SUCCESS',
          summary: `Master Admin "${masterAcc.fullName}" masuk melalui halaman login.`,
          ipAddress: clientIp || req.ip || '',
          userAgent: String(req.headers['user-agent'] || '').slice(0, 220),
        });
        return finalizeSingleDeviceLogin(req, res, {
          clientIp,
          clearBetterAuthCookies,
          sessionPayload: {
            role: 'MASTER_ADMIN',
            accountScope: 'REAL',
            ownerAccountId: masterAcc.id,
            email: resolvedMasterEmail,
            allowedTenantIds: [],
            issuedAt: Date.now(),
          },
          authResponsePayload: {
            authenticated: true,
            role: 'MASTER_ADMIN',
            accountScope: 'REAL',
            email: resolvedMasterEmail,
            username: masterAcc.username,
            fullName: masterAcc.fullName,
            phone: masterAcc.phone,
            idleTimeoutMinutes: normalizeIdleTimeoutMinutes(
              masterAcc.idleTimeoutMinutes,
              DEFAULT_MASTER_IDLE_TIMEOUT_MINUTES,
            ),
            customers: tenantDb.listCustomers().map(sanitizeCustomerForApi),
            workspaces: tenantDb.listAllWorkspaces(),
          },
        });
      }
    } else if (identifierNorm.includes('@')) {
      const prismaClient = getPrismaClient();
      if (prismaClient) {
        try {
          const pgMaster = await prismaClient.user.findUnique({
            where: { email: identifierNorm },
            include: {
              authAccounts: {
                where: { providerId: 'credential' },
                select: { password: true },
              },
            },
          });
          if (pgMaster?.isSuperAdmin && pgMaster.accountStatus === 'ACTIVE') {
            const hash = pgMaster.authAccounts[0]?.password || pgMaster.passwordHash;
            const pgMasterOk = await verifyAccountPassword(password, hash);
            if (pgMasterOk) {
              const token = signSessionToken({
                role: 'MASTER_ADMIN',
                accountScope: 'REAL',
                ownerAccountId: pgMaster.id,
                email: identifierNorm,
                allowedTenantIds: [],
                issuedAt: Date.now(),
              });
              clearBetterAuthCookies(res);
              return res.status(200).json({
                authenticated: true,
                role: 'MASTER_ADMIN',
                accountScope: 'REAL',
                email: identifierNorm,
                fullName: pgMaster.fullName || pgMaster.name || 'Master Pemilik KasirAkun',
                phone: pgMaster.phone || '',
                idleTimeoutMinutes: DEFAULT_MASTER_IDLE_TIMEOUT_MINUTES,
                token,
                customers: tenantDb.listCustomers().map(sanitizeCustomerForApi),
                workspaces: tenantDb.listAllWorkspaces(),
              });
            }
          }
        } catch {
          // fall through to Customer / Staff check
        }
      }
    }

    // 1. Check Customer / Simulation / Demo Owner accounts by email OR username
    const customer = tenantDb.findCustomerByUsernameOrEmail(identifierNorm);
    if (customer) {
      const passwordOk = await verifyAccountPassword(
        password,
        customer.passwordHash,
        customer.passwordDemo
      );
      if (passwordOk) {
        if (customer.status === 'SUSPENDED' || customer.status === 'DEACTIVATED') {
          return res.status(403).json({
            error: `Akun ini berstatus ${customer.status}. Hubungi Master Admin untuk mengaktifkan kembali.`,
          });
        }
        if (customer.allowPasswordLogin === false) {
          return res.status(403).json({
            error: 'Login kata sandi dinonaktifkan untuk akun ini. Gunakan tombol Masuk dengan Google.',
          });
        }
        if (
          customer.accountScope === 'DEMO' &&
          customer.demoExpiresAt &&
          new Date(customer.demoExpiresAt).getTime() < Date.now()
        ) {
          return res.status(403).json({
            error:
              'Masa uji coba 7 hari akun demo Anda telah habis. Silakan pilih dan beli paket langganan untuk melanjutkan.',
            trialExpired: true,
            expiresAt: customer.demoExpiresAt,
          });
        }
        const scope = resolveAccountScope(customer);
        const workspaces = tenantDb.listWorkspacesForOwner(scope, customer.id);
        recordSystemActivityLog({
          actorEmail: customer.email,
          actorName: customer.fullName,
          actorRole: 'OWNER',
          tenantId: customer.tenantIds[0] || '',
          category: 'AUTH_LOGIN',
          action: 'LOGIN_OWNER_SUCCESS',
          status: 'SUCCESS',
          summary: `Pemilik usaha "${customer.fullName}" (${scope}) berhasil masuk.`,
          ipAddress: clientIp || req.ip || '',
          userAgent: String(req.headers['user-agent'] || '').slice(0, 220),
        });

        return finalizeSingleDeviceLogin(req, res, {
          clientIp,
          clearBetterAuthCookies,
          sessionPayload: {
            role: 'CUSTOMER',
            accountScope: scope,
            ownerAccountId: customer.id,
            email: customer.email,
            allowedTenantIds: customer.tenantIds,
            issuedAt: Date.now(),
          },
          authResponsePayload: {
            authenticated: true,
            role: 'CUSTOMER',
            accountScope: scope,
            idleTimeoutMinutes: normalizeIdleTimeoutMinutes(
              customer.idleTimeoutMinutes,
              DEFAULT_USER_IDLE_TIMEOUT_MINUTES,
            ),
            customer: sanitizeCustomerForApi(customer),
            workspaces,
          },
        });
      }
    }

    // 2. Check Staff accounts within any tenant (email OR username) with scrypt hash verification
    const staffHit = await tenantDb.findStaffLoginAsync(identifierNorm, password);
    if (staffHit) {
      if (!staffHit.staff.isActive) {
        return res.status(403).json({
          error: 'Akun pegawai ini sedang dinonaktifkan oleh pemilik usaha.',
        });
      }
      if (
        staffHit.ownerAccount &&
        (staffHit.ownerAccount.status === 'SUSPENDED' || staffHit.ownerAccount.status === 'DEACTIVATED')
      ) {
        return res.status(403).json({
          error: 'Akun pemilik usaha sedang nonaktif. Hubungi pemilik usaha.',
        });
      }
      if (staffHit.upgradedPasswordHash) {
        void syncTenantWorkspaceOnlyToPostgres(
          staffHit.workspace,
          staffHit.ownerAccount?.email,
        ).catch(() => {});
      }
      recordSystemActivityLog({
        actorEmail: staffHit.staff.email,
        actorName: staffHit.staff.fullName,
        actorRole: 'STAFF',
        tenantId: staffHit.workspace.tenant.id,
        category: 'AUTH_LOGIN',
        action: 'LOGIN_STAFF_SUCCESS',
        status: 'SUCCESS',
        summary: `Pegawai "${staffHit.staff.fullName}" (${staffHit.staff.roleTitle}) masuk ke usaha "${staffHit.workspace.tenant.name}".`,
        ipAddress: clientIp || req.ip || '',
        userAgent: String(req.headers['user-agent'] || '').slice(0, 220),
      });

      return finalizeSingleDeviceLogin(req, res, {
        clientIp,
        clearBetterAuthCookies,
        sessionPayload: {
          role: 'STAFF',
          accountScope: staffHit.scope,
          ownerAccountId: staffHit.ownerAccountId,
          email: staffHit.staff.email,
          allowedTenantIds: [staffHit.workspace.tenant.id],
          staffId: staffHit.staff.id,
          staffTenantId: staffHit.workspace.tenant.id,
          issuedAt: Date.now(),
        },
        authResponsePayload: {
          authenticated: true,
          role: 'STAFF',
          accountScope: staffHit.scope,
          idleTimeoutMinutes: normalizeIdleTimeoutMinutes(
            staffHit.staff.idleTimeoutMinutes,
            DEFAULT_STAFF_IDLE_TIMEOUT_MINUTES,
          ),
          staff: sanitizeStaffAccountForApi(staffHit.staff),
          ownerAccount: staffHit.ownerAccount ? sanitizeCustomerForApi(staffHit.ownerAccount) : null,
          workspaces: [sanitizeWorkspaceStaffForApi(staffHit.workspace)],
        },
      });
    }

    // 3. Cold-start fallback: verify against Neon PostgreSQL (e.g. Vercel ephemeral /tmp)
    const hydrated = identifierNorm.includes('@')
      ? await hydrateUserFromPostgresByEmail(identifierNorm)
      : await hydrateUserFromPostgresByUsername(identifierNorm);
    if (hydrated?.found && hydrated.passwordHash) {
      const pgPasswordOk = await verifyAccountPassword(password, hydrated.passwordHash);
      if (pgPasswordOk) {
        if (hydrated.accountStatus === 'SUSPENDED' || hydrated.accountStatus === 'DEACTIVATED') {
          return res.status(403).json({
            error: `Akun ini berstatus ${hydrated.accountStatus}. Hubungi Master Admin untuk mengaktifkan kembali.`,
          });
        }
        if (hydrated.customer && hydrated.workspaces?.length) {
          const scope = resolveAccountScope(hydrated.customer);
          tenantDb.upsertCustomer(hydrated.customer);
          for (const ws of hydrated.workspaces) {
            tenantDb.saveWorkspace(scope, hydrated.customer.id, ws);
          }
          const token = signSessionToken({
            role: 'CUSTOMER',
            accountScope: scope,
            ownerAccountId: hydrated.customer.id,
            email: hydrated.customer.email,
            allowedTenantIds: hydrated.customer.tenantIds,
            issuedAt: Date.now(),
          });
          clearBetterAuthCookies(res);
          return res.status(200).json({
            authenticated: true,
            role: 'CUSTOMER',
            accountScope: scope,
            idleTimeoutMinutes: normalizeIdleTimeoutMinutes(
              hydrated.customer.idleTimeoutMinutes,
              DEFAULT_USER_IDLE_TIMEOUT_MINUTES,
            ),
            token,
            customer: sanitizeCustomerForApi(hydrated.customer),
            workspaces: hydrated.workspaces,
          });
        }
      }
    }

    const hydratedStaff = await hydrateStaffLoginFromPostgres(identifierNorm, password);
    if (hydratedStaff) {
      if (!hydratedStaff.staff.isActive) {
        return res.status(403).json({
          error: 'Akun pegawai ini sedang dinonaktifkan oleh pemilik usaha.',
        });
      }
      if (
        hydratedStaff.ownerAccount &&
        (hydratedStaff.ownerAccount.status === 'SUSPENDED' ||
          hydratedStaff.ownerAccount.status === 'DEACTIVATED')
      ) {
        return res.status(403).json({
          error: 'Akun pemilik usaha sedang nonaktif. Hubungi pemilik usaha.',
        });
      }
      if (hydratedStaff.ownerAccount) {
        tenantDb.upsertCustomer(hydratedStaff.ownerAccount);
      }
      tenantDb.saveWorkspace(
        hydratedStaff.scope,
        hydratedStaff.ownerAccountId,
        hydratedStaff.workspace,
      );
      const token = signSessionToken({
        role: 'STAFF',
        accountScope: hydratedStaff.scope,
        ownerAccountId: hydratedStaff.ownerAccountId,
        email: hydratedStaff.staff.email,
        allowedTenantIds: [hydratedStaff.workspace.tenant.id],
        staffId: hydratedStaff.staff.id,
        staffTenantId: hydratedStaff.workspace.tenant.id,
        issuedAt: Date.now(),
      });
      clearBetterAuthCookies(res);
      return res.status(200).json({
        authenticated: true,
        role: 'STAFF',
        accountScope: hydratedStaff.scope,
        idleTimeoutMinutes: normalizeIdleTimeoutMinutes(
          hydratedStaff.staff.idleTimeoutMinutes,
          DEFAULT_STAFF_IDLE_TIMEOUT_MINUTES,
        ),
        token,
        staff: sanitizeStaffAccountForApi(hydratedStaff.staff),
        ownerAccount: hydratedStaff.ownerAccount
          ? sanitizeCustomerForApi(hydratedStaff.ownerAccount)
          : null,
        workspaces: [sanitizeWorkspaceStaffForApi(hydratedStaff.workspace)],
      });
    }

    recordSystemActivityLog({
      actorEmail: identifierNorm,
      actorName: 'Percobaan Masuk',
      actorRole: 'GUEST',
      category: 'AUTH_LOGIN',
      action: 'LOGIN_FAILED_CREDENTIALS',
      status: 'FAILED',
      summary: `Gagal masuk untuk "${identifierNorm}" — email/username atau kata sandi tidak cocok.`,
      ipAddress: clientIp || req.ip || '',
      userAgent: String(req.headers['user-agent'] || '').slice(0, 220),
    });

    const replacement = generateCodeCaptchaChallenge();
    return res.status(401).json({
      error: 'Email/username atau kata sandi tidak cocok.',
      nextChallenge: {
        challengeToken: replacement.challengeToken,
        svgDataUrl: replacement.svgDataUrl,
        expiresAt: replacement.expiresAt,
      },
    });
  });

  // 0a-2a. Update Own Session Idle Timeout (Master Admin or UMKM Owner)
  const updateSessionTimeoutSchema = z.object({
    idleTimeoutMinutes: z.number().min(0).max(1440),
  });

  app.patch('/api/auth/session-timeout', async (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session) {
      return res.status(401).json({ error: 'Autentikasi diperlukan untuk mengubah batas waktu sesi.' });
    }
    const parsed = updateSessionTimeoutSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Masukkan durasi 0 (nonaktif) atau antara 5 hingga 1440 menit.',
      });
    }
    const normalizedMinutes = normalizeIdleTimeoutMinutes(parsed.data.idleTimeoutMinutes, 0);

    if (session.role === 'MASTER_ADMIN') {
      const existingMaster =
        tenantDb.findMasterAccountById(session.ownerAccountId) ??
        tenantDb.findMasterAccountByEmail(session.email);
      if (existingMaster) {
        tenantDb.upsertMasterAccount({
          ...existingMaster,
          idleTimeoutMinutes: normalizedMinutes,
          updatedAt: new Date().toISOString(),
        });
      }
      return res.status(200).json({
        ok: true,
        idleTimeoutMinutes: normalizedMinutes,
      });
    }

    if (session.role === 'CUSTOMER') {
      const existingCustomer = tenantDb.findCustomerById(session.ownerAccountId);
      if (!existingCustomer) {
        return res.status(404).json({ error: 'Akun pemilik usaha tidak ditemukan.' });
      }
      const updatedCustomer: ManagedCustomerAccount = {
        ...existingCustomer,
        idleTimeoutMinutes: normalizedMinutes,
      };
      tenantDb.upsertCustomer(updatedCustomer);
      await syncCustomerUpdateToPostgres(updatedCustomer);
      const scope = resolveAccountScope(updatedCustomer);
      const primaryWs = tenantDb.getWorkspace(scope, updatedCustomer.id, updatedCustomer.primaryTenantId);
      if (primaryWs) {
        await syncTenantWorkspaceToPostgres({
          email: updatedCustomer.email,
          customer: updatedCustomer,
          workspace: primaryWs,
        });
      }
      return res.status(200).json({
        ok: true,
        idleTimeoutMinutes: normalizedMinutes,
        customer: sanitizeCustomerForApi(updatedCustomer),
      });
    }

    return res.status(403).json({
      error: 'Batas waktu sesi pegawai diatur oleh Pemilik Usaha atau Master Admin.',
    });
  });

  // 0a-2b. Forgot Password — Issue hashed 6-digit recovery code (15-min TTL, optional WA Fonnte delivery)
  app.post('/api/auth/forgot-password', async (req, res) => {
    const parsed = forgotPasswordRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Masukkan email atau username akun Anda.',
      });
    }
    const { identifier, role } = parsed.data;
    const norm = identifier.trim().toLowerCase().replace(/^@/, '');

    let resolvedRole: 'MASTER_ADMIN' | 'CUSTOMER' =
      role === 'MASTER_ADMIN' ? 'MASTER_ADMIN' : 'CUSTOMER';
    let targetAccount: {
      id: string;
      email: string;
      phone: string;
      scope: 'REAL' | 'DEMO' | 'SIMULATION';
      fullName: string;
    } | null = null;

    if (role === 'MASTER_ADMIN' || role === 'AUTO') {
      const m = tenantDb.findMasterAccountByUsernameOrEmail(norm);
      if (m) {
        resolvedRole = 'MASTER_ADMIN';
        targetAccount = {
          id: m.id,
          email: m.email,
          phone: m.phone,
          scope: 'REAL',
          fullName: m.fullName,
        };
      }
    }

    if (!targetAccount && (role === 'CUSTOMER' || role === 'AUTO')) {
      const c = tenantDb.findCustomerByUsernameOrEmail(norm);
      if (c) {
        resolvedRole = 'CUSTOMER';
        targetAccount = {
          id: c.id,
          email: c.email,
          phone: c.phone,
          scope: resolveAccountScope(c),
          fullName: c.fullName,
        };
      }
    }

    if (!targetAccount) {
      // Uniform safe response to prevent user enumeration
      return res.status(200).json({
        ok: true,
        deliveryChannel: 'NONE',
        message:
          'Jika email atau username terdaftar, kode pemulihan 6 digit telah diproses. Periksa WhatsApp terdaftar atau hubungi Master Admin.',
      });
    }

    const issuedRes = passwordRecoveryManager.issueChallenge({
      accountRole: resolvedRole,
      accountId: targetAccount.id,
      email: targetAccount.email,
    });
    if (!issuedRes.ok) {
      return res.status(429).json({
        error: issuedRes.error,
        retryAfterSec: issuedRes.retryAfterSec,
      });
    }

    const { code, ttlMinutes } = issuedRes.issued;
    let fonnteToken = (process.env.FONNTE_TOKEN || '').trim();
    if (!fonnteToken || fonnteToken === 'YOUR_FONNTE_DEVICE_TOKEN') {
      try {
        const storedVault = loadJsonFile<{ masterEncryptedToken?: string }>(FONNTE_GATEWAY_PATH, {});
        if (storedVault.masterEncryptedToken) {
          const decrypted = decryptLocalVaultSecret(storedVault.masterEncryptedToken).plaintext.trim();
          if (decrypted && decrypted !== 'YOUR_FONNTE_DEVICE_TOKEN') {
            fonnteToken = decrypted;
          }
        }
      } catch {
        fonnteToken = '';
      }
    }
    const hasValidPhone = Boolean(
      targetAccount.phone && targetAccount.phone.replace(/\D/g, '').length >= 9,
    );
    let waSent = false;
    if (fonnteToken && hasValidPhone) {
      try {
        const cleanDigits = targetAccount.phone.replace(/\D/g, '');
        const waTarget = cleanDigits.startsWith('0')
          ? `62${cleanDigits.slice(1)}`
          : cleanDigits.startsWith('62')
          ? cleanDigits
          : `62${cleanDigits}`;
        const waRes = await fetch('https://api.fonnte.com/send', {
          method: 'POST',
          headers: { Authorization: fonnteToken },
          body: new URLSearchParams({
            target: waTarget,
            message: `[KasirAkun UMKM] Kode reset kata sandi untuk ${targetAccount.fullName}: ${code}. Berlaku ${ttlMinutes} menit. Jangan berikan kode ini ke siapa pun.`,
            countryCode: '62',
          }),
        });
        waSent = waRes.ok;
      } catch {
        waSent = false;
      }
    }

    const isSandboxOrLocal = !process.env.VERCEL || targetAccount.scope !== 'REAL';
    return res.status(200).json({
      ok: true,
      deliveryChannel: waSent ? 'WHATSAPP' : isSandboxOrLocal ? 'PREVIEW_ASSIST' : 'MASTER_ADMIN',
      maskedEmail: maskEmailForRecovery(targetAccount.email),
      ttlMinutes,
      // Only return preview code for non-production/sandbox environments when WA Fonnte is not active
      ...(!waSent && isSandboxOrLocal ? { previewCode: code } : {}),
      message: waSent
        ? `Kode pemulihan 6 digit telah dikirim ke WhatsApp terdaftar untuk ${maskEmailForRecovery(targetAccount.email)} (berlaku ${ttlMinutes} menit).`
        : !hasValidPhone
        ? isSandboxOrLocal
          ? `Akun ${maskEmailForRecovery(targetAccount.email)} belum memiliki nomor WhatsApp terdaftar dan modul Email OTP belum diaktifkan. Gunakan kode pratinjau lokal di bawah (berlaku ${ttlMinutes} menit) atau hubungi Master Admin.`
          : `Akun ${maskEmailForRecovery(targetAccount.email)} belum memiliki nomor WhatsApp terdaftar dan modul Email OTP belum aktif. Silakan hubungi Master Admin untuk reset kata sandi.`
        : isSandboxOrLocal
        ? `Kode pemulihan 6 digit siap digunakan (berlaku ${ttlMinutes} menit). Hubungkan FONNTE_TOKEN di Master Admin agar kode terkirim otomatis via WhatsApp.`
        : `Permintaan reset kata sandi tercatat untuk ${maskEmailForRecovery(targetAccount.email)}. Aktifkan WhatsApp Fonnte atau hubungi Master Admin untuk verifikasi reset.`,
    });
  });

  // 0a-2c. Confirm Password Reset using verified 6-digit single-use recovery code
  app.post('/api/auth/reset-password-confirm', async (req, res) => {
    const parsed = resetPasswordConfirmSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Data reset kata sandi tidak lengkap.',
      });
    }
    const { identifier, role, code, newPassword } = parsed.data;
    const pwCheck = validateStrongPassword(newPassword);
    if (!pwCheck.valid) {
      return res.status(400).json({ error: pwCheck.error || 'Kata sandi belum memenuhi syarat keamanan.' });
    }
    const norm = identifier.trim().toLowerCase().replace(/^@/, '');

    const matchedMaster =
      role === 'MASTER_ADMIN' || role === 'AUTO'
        ? tenantDb.findMasterAccountByUsernameOrEmail(norm)
        : null;

    if (role === 'MASTER_ADMIN' || (role === 'AUTO' && matchedMaster)) {
      const master = matchedMaster;
      if (!master) {
        return res.status(400).json({ error: 'Kode pemulihan tidak cocok atau sudah kedaluwarsa.' });
      }
      const verified = passwordRecoveryManager.verifyAndConsume({
        accountRole: 'MASTER_ADMIN',
        email: master.email,
        code,
      });
      if (!verified.ok) {
        return res.status(400).json({ error: verified.error });
      }
      const nextHash = await hashAccountPassword(newPassword);
      tenantDb.upsertMasterAccount({
        ...master,
        passwordHash: nextHash,
        allowPasswordLogin: true,
        updatedAt: new Date().toISOString(),
      });
      await syncUserAccountToPostgres({
        email: master.email,
        fullName: master.fullName,
        phone: master.phone,
        passwordHash: nextHash,
        isSuperAdmin: true,
        accountStatus: master.status,
        maxTenantsAllowed: 100,
      });
      return res.status(200).json({
        ok: true,
        message: 'Kata sandi Master Admin berhasil diperbarui. Silakan masuk dengan sandi baru Anda.',
      });
    }

    const customer = tenantDb.findCustomerByUsernameOrEmail(norm);
    if (!customer) {
      return res.status(400).json({ error: 'Kode pemulihan tidak cocok atau sudah kedaluwarsa.' });
    }
    const verified = passwordRecoveryManager.verifyAndConsume({
      accountRole: 'CUSTOMER',
      email: customer.email,
      code,
    });
    if (!verified.ok) {
      return res.status(400).json({ error: verified.error });
    }

    const nextHash = await hashAccountPassword(newPassword);
    tenantDb.upsertCustomer({
      ...customer,
      passwordHash: nextHash,
      passwordDemo: '••••••••',
      allowPasswordLogin: true,
    });
    await syncUserAccountToPostgres({
      email: customer.email,
      fullName: customer.fullName,
      phone: customer.phone,
      passwordHash: nextHash,
      isSuperAdmin: false,
      accountStatus: customer.status,
      maxTenantsAllowed: customer.maxTenantsAllowed,
    });

    return res.status(200).json({
      ok: true,
      message: 'Kata sandi baru berhasil disimpan. Silakan masuk menggunakan email/username dan sandi baru.',
    });
  });

  // 0a-2d. Recover Forgotten Account (Email / Username hint via registered WhatsApp + business name)
  app.post('/api/auth/recover-account', (req, res) => {
    const parsed = recoverAccountSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Masukkan nomor WhatsApp/HP terdaftar.',
      });
    }
    const matches = tenantDb.findCustomerByPhoneAndBusiness(
      parsed.data.phone,
      parsed.data.businessName,
    );
    if (matches.length === 0) {
      return res.status(404).json({
        error:
          'Tidak ditemukan akun yang cocok dengan nomor WhatsApp tersebut. Pastikan nomor sesuai atau hubungi Master Admin.',
      });
    }
    return res.status(200).json({
      ok: true,
      accounts: matches.slice(0, 3).map(({ customer, businessName }) => ({
        businessName,
        accountScope: resolveAccountScope(customer),
        maskedEmail: maskEmailForRecovery(customer.email),
        maskedUsername: customer.username ? maskUsernameForRecovery(customer.username) : null,
        googleLoginEnabled: customer.allowGoogleLogin !== false,
      })),
    });
  });

  // 0a-3. Persist Newly Onboarded REAL or SIMULATION Customer + Workspace into isolated partition (+ Neon PostgreSQL)
  app.post('/api/auth/register-onboarded', async (req, res) => {
    const body = req.body as {
      customer?: ManagedCustomerAccount;
      workspace?: TenantWorkspaceData;
      invoiceId?: string;
    };
    if (!body?.customer?.id || !body?.customer?.email || !body?.workspace?.tenant?.id) {
      return res.status(400).json({ error: 'Data pendaftaran akun dan usaha tidak lengkap.' });
    }

    const emailNorm = body.customer.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emailNorm)) {
      return res.status(400).json({
        error: 'Format alamat email tidak valid. Periksa kembali email yang Anda masukkan.',
      });
    }
    const existing = tenantDb.findCustomerByEmail(emailNorm);
    if (existing && existing.id !== body.customer.id) {
      return res.status(409).json({
        error: 'Email sudah terdaftar. Gunakan email lain atau masuk melalui halaman Login.',
      });
    }

    const requestedSimulation =
      body.customer.accountScope === 'SIMULATION' ||
      body.workspace.tenant.accountScope === 'SIMULATION';

    if (requestedSimulation) {
      const callerSession = extractSessionFromRequest(req);
      if (!callerSession || callerSession.role !== 'MASTER_ADMIN') {
        return res.status(403).json({
          error:
            'Pendaftaran akun Simulasi tanpa pembayaran hanya dapat dilakukan oleh Master Admin.',
        });
      }
    }

    const targetScope: 'REAL' | 'SIMULATION' = requestedSimulation ? 'SIMULATION' : 'REAL';

    let verifiedInvoice: StoredSubscriptionInvoice | undefined;
    if (targetScope === 'REAL') {
      verifiedInvoice = findSubscriptionInvoice(body.invoiceId || body.customer.lastInvoiceNumber);
      if (!verifiedInvoice || verifiedInvoice.paymentStatus !== 'VERIFIED_PAID') {
        return res.status(402).json({
          error:
            'Pembayaran QRIS Dinamis DOKU pada invoice paket ini belum terverifikasi lunas.',
        });
      }
    }

    let resolvedUsername =
      normalizeUsername(body.customer.username) || suggestUsernameFromEmail(emailNorm);
    if (tenantDb.isUsernameTaken(resolvedUsername, body.customer.id)) {
      resolvedUsername = `${resolvedUsername.slice(0, 24)}_${Date.now().toString(36).slice(-4)}`;
    }

    const rawUserPass = body.customer.passwordDemo?.trim() || '';
    if (rawUserPass && rawUserPass !== '••••••••') {
      const pwCheck = validateStrongPassword(rawUserPass);
      if (!pwCheck.valid) {
        return res.status(400).json({ error: pwCheck.error || 'Kata sandi belum memenuhi syarat keamanan.' });
      }
    }
    const rawPass =
      rawUserPass && rawUserPass !== '••••••••'
        ? rawUserPass
        : `Ka!${Date.now().toString(36)}A9`;
    const passwordHash = await hashAccountPassword(rawPass);

    const authoritativePlan = verifiedInvoice
      ? verifiedInvoice.planCode
      : body.customer.subscriptionPlan ?? body.workspace.tenant.subscriptionPlan ?? 'BASIC';
    const authoritativeAddOns = verifiedInvoice
      ? verifiedInvoice.selectedAddOns
      : body.customer.activeAddOns ?? body.workspace.tenant.activeAddOns ?? [];
    const authoritativeLegacyModules = deriveLegacyModulesFromHybrid(
      authoritativePlan,
      authoritativeAddOns
    );
    const rawRequestedCycle = verifiedInvoice
      ? verifiedInvoice.billingCycle
      : body.customer.billingCycle;
    // Public self-service registration can NEVER self-assign LIFETIME (exclusive to Master Admin)
    const authoritativeBillingCycle: 'MONTHLY' | 'ANNUAL' = isPubliclyPurchasableBillingCycle(
      String(rawRequestedCycle || 'MONTHLY'),
    )
      ? (rawRequestedCycle as 'MONTHLY' | 'ANNUAL')
      : 'MONTHLY';
    const authoritativeWaTier: WaFonnteQuotaTier =
      verifiedInvoice?.waFonnteQuotaTier ??
      body.workspace.tenant.settings?.waFonnteQuotaTier ??
      '1000';
    const authoritativeWaLimit = resolveWaFonnteMonthlyLimit(authoritativeWaTier);
    const authoritativeMrr =
      targetScope === 'SIMULATION'
        ? '0.0000'
        : verifiedInvoice
        ? verifiedInvoice.billingCycle === 'ANNUAL'
          ? new Decimal(verifiedInvoice.subtotalAmount)
              .div(12)
              .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
              .toFixed(4)
          : new Decimal(verifiedInvoice.subtotalAmount).toFixed(4)
        : body.customer.monthlyRecurringRevenue;

    const nextCustomer: ManagedCustomerAccount = {
      ...body.customer,
      username: resolvedUsername,
      email: emailNorm,
      passwordDemo: '••••••••',
      passwordHash,
      allowGoogleLogin: true,
      allowPasswordLogin: true,
      accountScope: targetScope,
      accountOrigin:
        body.customer.accountOrigin ??
        (targetScope === 'SIMULATION' ? 'ADMIN_CREATED' : 'USER_REGISTERED'),
      isDemoAccount: false,
      subscriptionPlan: authoritativePlan,
      activeAddOns: authoritativeAddOns,
      activeModules: authoritativeLegacyModules,
      billingCycle: authoritativeBillingCycle,
      monthlyRecurringRevenue: authoritativeMrr,
      idleTimeoutMinutes: normalizeIdleTimeoutMinutes(
        body.customer.idleTimeoutMinutes,
        DEFAULT_USER_IDLE_TIMEOUT_MINUTES,
      ),
    };
    const nextWorkspaceRaw: TenantWorkspaceData = enforceWorkspacePlanEntitlements({
      ...body.workspace,
      tenant: {
        ...body.workspace.tenant,
        accountScope: targetScope,
        ownerAccountId: nextCustomer.id,
        subscriptionPlan: authoritativePlan,
        activeAddOns: authoritativeAddOns,
        activeModules: authoritativeLegacyModules,
        billingCycle: authoritativeBillingCycle,
        settings: {
          ...body.workspace.tenant.settings,
          waFonnteQuotaTier: authoritativeWaTier,
          waFonnteMonthlyLimit: authoritativeWaLimit,
        },
      },
    });

    const acidCheck = validateWorkspaceAcidInvariants(nextWorkspaceRaw);
    if (!acidCheck.valid) {
      return res.status(422).json({
        error: acidCheck.errors[0] || 'Data akuntansi awal tidak memenuhi validasi ACID.',
        details: acidCheck.errors,
      });
    }

    const { savedCustomer, savedWorkspace } = await withTenantLock(
      nextWorkspaceRaw.tenant.id,
      async () => {
        const cust = tenantDb.upsertCustomer(nextCustomer);
        const ws = tenantDb.saveWorkspace(targetScope, cust.id, nextWorkspaceRaw);
        return { savedCustomer: cust, savedWorkspace: ws };
      }
    );

    const pgSync = await syncUserAccountToPostgres({
      email: savedCustomer.email,
      fullName: savedCustomer.fullName,
      phone: savedCustomer.phone,
      passwordHash,
      isSuperAdmin: false,
      accountStatus: savedCustomer.status,
      maxTenantsAllowed: savedCustomer.maxTenantsAllowed,
    });
    if (pgSync.synced) {
      await syncTenantWorkspaceToPostgres({
        email: savedCustomer.email,
        customer: savedCustomer,
        workspace: savedWorkspace,
      });
    }

    const token = signSessionToken({
      role: 'CUSTOMER',
      accountScope: targetScope,
      ownerAccountId: savedCustomer.id,
      email: savedCustomer.email,
      allowedTenantIds: savedCustomer.tenantIds,
      issuedAt: Date.now(),
    });

    return res.status(201).json({
      authenticated: true,
      role: 'CUSTOMER',
      accountScope: targetScope,
      idleTimeoutMinutes: normalizeIdleTimeoutMinutes(
        savedCustomer.idleTimeoutMinutes,
        DEFAULT_USER_IDLE_TIMEOUT_MINUTES,
      ),
      token,
      customer: sanitizeCustomerForApi(savedCustomer),
      workspace: savedWorkspace,
    });
  });

  // 0a-4. Authenticated Partitioned DB Bootstrap (Strictly scoped to Bearer Token + Neon Cold-Start Hydration)
  app.get('/api/db/bootstrap', async (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session) {
      return res.status(401).json({ error: 'Sesi tidak valid atau telah berakhir.' });
    }

    if (session.role === 'MASTER_ADMIN') {
      const pgHydrated = await hydrateAllPostgresWorkspacesForMaster();
      for (const c of pgHydrated.customers) {
        if (!tenantDb.findCustomerById(c.id)) {
          tenantDb.upsertCustomer(c);
        }
      }
      for (const ws of pgHydrated.workspaces) {
        if (!tenantDb.findWorkspaceByTenantId(ws.tenant.id)) {
          const scope = resolveAccountScope(null, ws.tenant.id);
          tenantDb.saveWorkspace(scope, ws.tenant.ownerAccountId || 'real-owner', ws);
        }
      }
      const masterRec =
        tenantDb.findMasterAccountById(session.ownerAccountId) ??
        tenantDb.findMasterAccountByEmail(session.email);
      void getMasterCatalogStore().getStats().catch(() => {});
      return res.status(200).json({
        role: 'MASTER_ADMIN',
        accountScope: 'REAL',
        idleTimeoutMinutes: normalizeIdleTimeoutMinutes(
          masterRec?.idleTimeoutMinutes,
          DEFAULT_MASTER_IDLE_TIMEOUT_MINUTES,
        ),
        customers: tenantDb.listCustomers().map(sanitizeCustomerForApi),
        workspaces: tenantDb.listAllWorkspaces(),
      });
    }

    if (session.role === 'CUSTOMER') {
      let customer = tenantDb.findCustomerById(session.ownerAccountId);
      if (!customer && session.email) {
        const hydrated = await hydrateUserFromPostgresByEmail(session.email);
        if (hydrated?.customer && hydrated.workspaces?.length) {
          const scope = resolveAccountScope(hydrated.customer);
          customer = tenantDb.upsertCustomer(hydrated.customer);
          for (const ws of hydrated.workspaces) {
            tenantDb.saveWorkspace(scope, customer.id, ws);
          }
        }
      }
      if (!customer) {
        return res.status(404).json({ error: 'Akun pengguna tidak ditemukan.' });
      }
      const scope = resolveAccountScope(customer);
      let workspaces = tenantDb
        .listWorkspacesForOwner(scope, customer.id)
        .filter((w) => customer.tenantIds.includes(w.tenant.id));
      if (workspaces.length === 0 && session.email) {
        const hydrated = await hydrateUserFromPostgresByEmail(session.email);
        if (hydrated?.workspaces?.length) {
          for (const ws of hydrated.workspaces) {
            tenantDb.saveWorkspace(scope, customer.id, ws);
          }
          workspaces = tenantDb
            .listWorkspacesForOwner(scope, customer.id)
            .filter((w) => customer.tenantIds.includes(w.tenant.id));
        }
      }
      const demoTrialExpired = Boolean(
        scope === 'DEMO' &&
          customer.demoExpiresAt &&
          new Date(customer.demoExpiresAt).getTime() < Date.now(),
      );
      return res.status(200).json({
        role: 'CUSTOMER',
        accountScope: scope,
        demoTrialExpired,
        demoExpiresAt: scope === 'DEMO' ? customer.demoExpiresAt ?? null : null,
        idleTimeoutMinutes: normalizeIdleTimeoutMinutes(
          customer.idleTimeoutMinutes,
          DEFAULT_USER_IDLE_TIMEOUT_MINUTES,
        ),
        customers: [sanitizeCustomerForApi(customer)],
        workspaces,
      });
    }

    if (session.role === 'STAFF' && session.staffTenantId) {
      let ws = tenantDb.getWorkspace(session.accountScope, session.ownerAccountId, session.staffTenantId);
      if (!ws) {
        const hydrated = await hydrateWorkspaceFromPostgresByTenantId(session.staffTenantId);
        if (hydrated) {
          if (hydrated.customer) tenantDb.upsertCustomer(hydrated.customer);
          ws = tenantDb.saveWorkspace(hydrated.scope, hydrated.ownerAccountId, hydrated.workspace);
        }
      }
      if (!ws) {
        return res.status(404).json({ error: 'Workspace usaha tidak ditemukan.' });
      }
      const owner = tenantDb.findCustomerById(session.ownerAccountId);
      const staffRec = (ws.staffAccounts ?? []).find((s) => s.id === session.staffId);
      return res.status(200).json({
        role: 'STAFF',
        accountScope: session.accountScope,
        idleTimeoutMinutes: normalizeIdleTimeoutMinutes(
          staffRec?.idleTimeoutMinutes,
          DEFAULT_STAFF_IDLE_TIMEOUT_MINUTES,
        ),
        customers: owner ? [sanitizeCustomerForApi(owner)] : [],
        workspaces: [ws],
      });
    }

    return res.status(403).json({ error: 'Akses ditolak.' });
  });

  // 0a-5. Read or Persist Workspace (Enforces Strict Per-User & DEMO vs REAL Privacy Isolation + Neon Sync)
  app.get('/api/db/workspace/:tenantId', async (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session) {
      return res.status(401).json({ error: 'Autentikasi diperlukan untuk membaca data usaha.' });
    }
    const tenantId = String(req.params.tenantId || '');
    let record = tenantDb.findWorkspaceByTenantId(tenantId);
    if (!record) {
      const hydrated = await hydrateWorkspaceFromPostgresByTenantId(tenantId);
      if (hydrated) {
        if (hydrated.customer) {
          tenantDb.upsertCustomer(hydrated.customer);
        }
        const cachedWs = tenantDb.saveWorkspace(
          hydrated.scope,
          hydrated.ownerAccountId,
          hydrated.workspace,
        );
        record = {
          scope: hydrated.scope,
          ownerAccountId: hydrated.ownerAccountId,
          workspace: cachedWs,
        };
      }
    }
    if (!record) {
      return res.status(404).json({ error: 'Workspace usaha tidak ditemukan.' });
    }
    if (!assertTenantAccess(session, tenantId, record.scope)) {
      return res.status(403).json({
        error: 'Akses ditolak: Anda tidak memiliki izin melihat data usaha pengguna lain.',
      });
    }
    if (session.role !== 'MASTER_ADMIN' && record.ownerAccountId !== session.ownerAccountId) {
      return res.status(403).json({
        error: 'Akses ditolak: Kepemilikan tenant tidak sesuai dengan akun aktif.',
      });
    }
    return res.status(200).json({ workspace: record.workspace });
  });

  app.put('/api/db/workspace/:tenantId', async (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session) {
      return res.status(401).json({ error: 'Autentikasi diperlukan untuk menyimpan data usaha.' });
    }
    const tenantId = String(req.params.tenantId || '');
    const incoming = req.body as {
      workspace?: TenantWorkspaceData;
      expectedVersion?: number | null;
      idempotencyKey?: string | null;
    };
    if (!incoming?.workspace?.tenant?.id || incoming.workspace.tenant.id !== tenantId) {
      return res.status(400).json({ error: 'Payload workspace tidak sesuai dengan tenantId.' });
    }

    const existingRecord = tenantDb.findWorkspaceByTenantId(tenantId);
    const targetScope =
      existingRecord?.scope ??
      incoming.workspace.tenant.accountScope ??
      session.accountScope;
    const targetOwnerId =
      existingRecord?.ownerAccountId ??
      incoming.workspace.tenant.ownerAccountId ??
      session.ownerAccountId;

    // Strict authorization check: prevent User A from ever overwriting User B or crossing DEMO/REAL
    if (!assertTenantAccess(session, tenantId, targetScope)) {
      return res.status(403).json({
        error: 'Akses ditolak: Anda tidak memiliki izin mengubah data usaha pengguna lain.',
      });
    }

    // If customer owns multiple branches and creates a new branch, verify ownerAccountId match
    if (session.role === 'CUSTOMER' && targetOwnerId !== session.ownerAccountId) {
      return res.status(403).json({
        error: 'Akses ditolak: Kepemilikan tenant tidak sesuai dengan akun aktif.',
      });
    }

    const rawHeaderVersion = req.headers['x-workspace-version'] ?? req.headers['if-match'];
    const parsedHeaderVersion =
      typeof rawHeaderVersion === 'string' && /^\d+$/.test(rawHeaderVersion.replace(/"/g, '').trim())
        ? Number.parseInt(rawHeaderVersion.replace(/"/g, '').trim(), 10)
        : null;
    const expectedVersion =
      typeof incoming.expectedVersion === 'number' && Number.isInteger(incoming.expectedVersion)
        ? incoming.expectedVersion
        : parsedHeaderVersion;

    const headerIdempotencyKey =
      typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'] : null;
    const idempotencyKey = incoming.idempotencyKey || headerIdempotencyKey;

    const ownerCust = tenantDb.findCustomerById(targetOwnerId);
    const ownerEmail = ownerCust?.email || session.email;

    // Server-side hard lock when a Demo account's 7-day trial has expired
    if (session.role !== 'MASTER_ADMIN' && ownerCust && isDemoTrialExpired(ownerCust)) {
      return res.status(402).json({
        error: 'Masa pakai akun demo Anda sudah habis. Silakan pilih dan beli paket langganan untuk melanjutkan.',
        code: 'DEMO_EXPIRED',
        trialExpired: true,
        expiresAt: ownerCust.demoExpiresAt,
      });
    }

    // Hash any newly added/edited plaintext staff passwords before persisting to disk & Neon
    const hashedWorkspace = await hashStaffAccountsInWorkspace(
      incoming.workspace,
      existingRecord?.workspace ?? null,
    );

    // Option 2 Hybrid: Fold pending Upstash storefront bookings into Neon workspace snapshot
    // inside this exact single scheduled/manual backup write (0 extra Neon wakeups).
    const mergedPublicBookings = await collectMergedPublicBookingsForBackup(
      tenantId,
      hashedWorkspace.publicBookings ?? existingRecord?.workspace?.publicBookings,
    );
    const workspaceWithBookings =
      mergedPublicBookings.length > 0
        ? { ...hashedWorkspace, publicBookings: mergedPublicBookings }
        : hashedWorkspace;

    const commitRes = await commitWorkspaceAcid({
      tenantDb,
      scope: targetScope,
      ownerAccountId: targetOwnerId,
      incomingWorkspace: workspaceWithBookings,
      expectedVersion,
      idempotencyKey,
      syncToPostgres: (wsToSync, expVer) =>
        syncTenantWorkspaceOnlyToPostgresAcid(wsToSync, ownerEmail, expVer),
    });

    if (!commitRes.ok) {
      if (commitRes.status === 422) {
        return res.status(422).json({
          saved: false,
          code: commitRes.code,
          error: commitRes.error,
          details: commitRes.details,
        });
      }
      return res.status(409).json({
        saved: false,
        code: commitRes.code,
        error: commitRes.error,
        currentVersion: commitRes.currentVersion,
        latestWorkspace: commitRes.latestWorkspace
          ? sanitizeWorkspaceStaffForApi(commitRes.latestWorkspace)
          : null,
      });
    }

    void syncWorkspaceStocksForBackup(commitRes.workspace);

    return res.status(200).json({
      saved: true,
      workspaceVersion: commitRes.workspaceVersion,
      idempotencyReplayed: commitRes.idempotencyReplayed,
      workspace: sanitizeWorkspaceStaffForApi(commitRes.workspace),
    });
  });

  // 0a-5b. Incremental Delta + Atomic Offline Backup Endpoint (1x Neon Write + Vercel <4.5MB Safe)
  // Merges offline POS transactions + incremental workspace delta + lastAutoBackupAt in ONE atomic Neon write.
  app.post('/api/db/workspace/:tenantId/delta', async (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session) {
      return res.status(401).json({ saved: false, error: 'Autentikasi diperlukan untuk sinkronisasi delta.' });
    }
    const tenantId = String(req.params.tenantId || '');
    const body = (req.body ?? {}) as {
      delta?: WorkspaceDeltaPayload;
      expectedVersion?: number | null;
      idempotencyKey?: string | null;
    };
    if (!body.delta || body.delta.kind !== 'DELTA_V1' || body.delta.tenantId !== tenantId) {
      return res.status(400).json({ saved: false, error: 'Payload delta workspace tidak valid.' });
    }

    let existingRecord = tenantDb.findWorkspaceByTenantId(tenantId);
    if (!existingRecord) {
      const hydrated = await hydrateWorkspaceFromPostgresByTenantId(tenantId);
      if (hydrated) {
        if (hydrated.customer) tenantDb.upsertCustomer(hydrated.customer);
        tenantDb.saveWorkspace(hydrated.scope, hydrated.ownerAccountId, hydrated.workspace);
        existingRecord = {
          scope: hydrated.scope,
          ownerAccountId: hydrated.ownerAccountId,
          workspace: hydrated.workspace,
        };
      }
    }
    if (!existingRecord) {
      return res.status(404).json({
        saved: false,
        code: 'BASE_SNAPSHOT_MISSING',
        error: 'Workspace dasar belum tersedia di server; lakukan sinkronisasi penuh.',
      });
    }

    if (!assertTenantAccess(session, tenantId, existingRecord.scope)) {
      return res.status(403).json({
        saved: false,
        error: 'Akses ditolak: Anda tidak memiliki izin mengubah data usaha pengguna lain.',
      });
    }
    if (session.role === 'CUSTOMER' && existingRecord.ownerAccountId !== session.ownerAccountId) {
      return res.status(403).json({
        saved: false,
        error: 'Akses ditolak: Kepemilikan tenant tidak sesuai dengan akun aktif.',
      });
    }

    const mergedRaw = applyWorkspaceDelta(existingRecord.workspace, body.delta);
    const hashedMerged = await hashStaffAccountsInWorkspace(mergedRaw, existingRecord.workspace);

    // Option 2 Hybrid: Automatically fold pending Upstash storefront bookings into Neon
    // inside this exact atomic delta backup write (0 extra Neon wakeups).
    const mergedPublicBookings = await collectMergedPublicBookingsForBackup(
      tenantId,
      hashedMerged.publicBookings ?? existingRecord.workspace.publicBookings,
    );
    const mergedWorkspace =
      mergedPublicBookings.length > 0
        ? { ...hashedMerged, publicBookings: mergedPublicBookings }
        : hashedMerged;

    const headerIdempotencyKey =
      typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'] : null;
    const idempotencyKey = body.idempotencyKey || headerIdempotencyKey;
    const ownerCust = tenantDb.findCustomerById(existingRecord.ownerAccountId);
    const ownerEmail = ownerCust?.email || session.email;

    const commitRes = await commitWorkspaceAcid({
      tenantDb,
      scope: existingRecord.scope,
      ownerAccountId: existingRecord.ownerAccountId,
      incomingWorkspace: mergedWorkspace,
      expectedVersion:
        typeof body.expectedVersion === 'number' && Number.isInteger(body.expectedVersion)
          ? body.expectedVersion
          : null,
      idempotencyKey,
      syncToPostgres: (wsToSync, expVer) =>
        syncTenantWorkspaceOnlyToPostgresAcid(wsToSync, ownerEmail, expVer),
    });

    if (!commitRes.ok) {
      if (commitRes.status === 422) {
        return res.status(422).json({
          saved: false,
          code: commitRes.code,
          error: commitRes.error,
          details: commitRes.details,
        });
      }
      return res.status(409).json({
        saved: false,
        code: commitRes.code,
        error: commitRes.error,
        currentVersion: commitRes.currentVersion,
        latestWorkspace: commitRes.latestWorkspace
          ? sanitizeWorkspaceStaffForApi(commitRes.latestWorkspace)
          : null,
      });
    }

    void syncWorkspaceStocksForBackup(commitRes.workspace);

    return res.status(200).json({
      saved: true,
      deltaApplied: true,
      workspaceVersion: commitRes.workspaceVersion,
      idempotencyReplayed: commitRes.idempotencyReplayed,
    });
  });

  // 0a-6. Persist Managed Customer Account Update (Master Admin or Self-Owner + Neon Sync)
  app.put('/api/db/customers/:customerId', async (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session) {
      return res.status(401).json({ error: 'Autentikasi diperlukan.' });
    }
    const customerId = String(req.params.customerId || '');
    if (session.role !== 'MASTER_ADMIN' && session.ownerAccountId !== customerId) {
      return res.status(403).json({ error: 'Akses ditolak untuk mengubah akun pengguna lain.' });
    }

    const body = req.body as { customer?: ManagedCustomerAccount };
    if (!body?.customer || body.customer.id !== customerId) {
      return res.status(400).json({ error: 'Payload customer tidak valid.' });
    }

    const saved = tenantDb.upsertCustomer(body.customer);
    await syncCustomerUpdateToPostgres(saved);
    return res.status(200).json({ saved: true, customer: sanitizeCustomerForApi(saved) });
  });

  // 0a-7. Public Read-Only Projection for QR Table Self-Order (/order/:slug/:qrToken)
  app.get('/api/public/tenant/:slug', async (req, res) => {
    const slug = String(req.params.slug || '');
    let ws = tenantDb.findWorkspaceBySlug(slug);
    if (!ws) {
      const hydratedWs = await hydrateWorkspaceFromPostgresBySlug(slug);
      if (hydratedWs) {
        const scope = resolveAccountScope(null, hydratedWs.tenant.id);
        ws = tenantDb.saveWorkspace(scope, hydratedWs.tenant.ownerAccountId || 'real-owner', hydratedWs);
      }
    }
    if (!ws) {
      return res.status(404).json({ error: 'Usaha tidak ditemukan.' });
    }
    return res.status(200).json({
      tenant: {
        id: ws.tenant.id,
        name: ws.tenant.name,
        slug: ws.tenant.slug,
        vertical: ws.tenant.vertical,
        isPkp: ws.tenant.isPkp,
        address: ws.tenant.address,
        logoUrl: ws.tenant.logoUrl,
        receiptFooter: ws.tenant.receiptFooter,
        serviceChargeRate: ws.tenant.serviceChargeRate,
        settings: ws.tenant.settings,
      },
      categories: ws.categories,
      products: ws.products.filter((p) => p.isAvailable && p.itemType !== 'RAW_MATERIAL'),
      tables: ws.tables.filter((t) => t.isActive),
    });
  });

  // 0a-8. Shareable Public Document Links for Zero-API WhatsApp (/dokumen/:token)
  app.post('/api/public-docs/create', async (req, res) => {
    const ipKey = `pubdoc-create:${req.ip || req.socket.remoteAddress || 'unknown'}`;
    if (!checkPublicDocRateLimit(ipKey, 45)) {
      return res.status(429).json({
        error: 'Terlalu banyak permintaan pembuatan tautan dokumen. Coba lagi sebentar lagi.',
      });
    }
    const result = await createStoredPublicDocDurable(req.body);
    if (!result.ok) {
      return res.status(400).json({ error: result.error });
    }
    return res.status(201).json({
      ok: true,
      token: result.doc.token,
      sharePath: `/dokumen/${result.doc.token}`,
      expiresAt: result.doc.expiresAt,
      storage: result.storageTier,
    });
  });

  app.get('/api/public-docs/:token', async (req, res) => {
    const ipKey = `pubdoc-read:${req.ip || req.socket.remoteAddress || 'unknown'}`;
    if (!checkPublicDocRateLimit(ipKey, 120)) {
      return res.status(429).json({ error: 'Terlalu banyak permintaan. Coba lagi sebentar lagi.' });
    }
    const token = String(req.params.token || '').trim();
    const doc = await getStoredPublicDocDurable(token);
    if (!doc) {
      return res.status(404).json({
        error: 'Dokumen tidak ditemukan atau masa berlaku tautan telah berakhir.',
      });
    }
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    return res.status(200).json({ ok: true, document: doc });
  });

  async function syncPlatformEnvVaultBestEffort(reason: string): Promise<void> {
    if (!envSecretsHandle) return;
    try {
      await Promise.race([
        envSecretsHandle.ensureSynced(reason),
        new Promise<void>((resolve) => setTimeout(resolve, 7500)),
      ]);
    } catch {
      // non-fatal
    }
  }

  async function applyPaidPlanUpgradeToTenant(
    invoice: StoredSubscriptionInvoice
  ): Promise<{ applied: boolean; workspace?: TenantWorkspaceData }> {
    if (!invoice.tenantId || invoice.planAppliedAt) {
      return { applied: false };
    }
    const rec = tenantDb.findWorkspaceByTenantId(invoice.tenantId);
    if (!rec) {
      return { applied: false };
    }
    const nextLegacy = deriveLegacyModulesFromHybrid(invoice.planCode, invoice.selectedAddOns);
    const nextWaTier: WaFonnteQuotaTier =
      invoice.waFonnteQuotaTier ?? rec.workspace.tenant.settings?.waFonnteQuotaTier ?? '1000';
    const nextWaLimit = resolveWaFonnteMonthlyLimit(nextWaTier);
    const updatedWs = enforceWorkspacePlanEntitlements({
      ...rec.workspace,
      tenant: {
        ...rec.workspace.tenant,
        subscriptionPlan: invoice.planCode,
        activeAddOns: invoice.selectedAddOns,
        activeModules: nextLegacy,
        billingCycle: invoice.billingCycle,
        settings: {
          ...rec.workspace.tenant.settings,
          waFonnteQuotaTier: nextWaTier,
          waFonnteMonthlyLimit: nextWaLimit,
        },
      },
    });
    const savedWs = tenantDb.saveWorkspace(rec.scope, rec.ownerAccountId, updatedWs);
    if (invoice.selectedAddOns.includes('ADDON_WA_FONNTE')) {
      fonnteVault.tenantMonthlyQuotas[savedWs.tenant.id] = {
        tier: nextWaTier,
        monthlyLimit: nextWaLimit,
        updatedAt: new Date().toISOString(),
        updatedBy: 'SUBSCRIPTION_CHECKOUT',
      };
      saveJsonFile(FONNTE_GATEWAY_PATH, fonnteVault);
    }
    const owner = tenantDb.findCustomerById(rec.ownerAccountId);
    if (owner) {
      const mrrDec =
        invoice.billingCycle === 'ANNUAL'
          ? new Decimal(invoice.subtotalAmount).div(12).toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
          : new Decimal(invoice.subtotalAmount);
      const updatedCustomer: ManagedCustomerAccount = {
        ...owner,
        subscriptionPlan: invoice.planCode,
        activeAddOns: invoice.selectedAddOns,
        activeModules: nextLegacy,
        billingCycle: invoice.billingCycle,
        lastInvoiceNumber: invoice.invoiceNumber,
        lastPaidAt: invoice.paidAt || new Date().toISOString(),
        monthlyRecurringRevenue:
          rec.scope === 'DEMO' || rec.scope === 'SIMULATION' ? '0.0000' : mrrDec.toFixed(4),
      };
      tenantDb.upsertCustomer(updatedCustomer);
      await syncCustomerUpdateToPostgres(updatedCustomer).catch(() => {});
    }
    await syncTenantWorkspaceOnlyToPostgres(savedWs).catch(() => {});
    invoice.planAppliedAt = new Date().toISOString();
    subscriptionInvoices.set(invoice.id, invoice);
    persistSubscriptionInvoices();
    return { applied: true, workspace: savedWs };
  }

  async function settleSubscriptionInvoice(
    invoice: StoredSubscriptionInvoice,
    gatewayRefId?: string | null
  ): Promise<{ idempotentReplay: boolean; invoice: StoredSubscriptionInvoice }> {
    const refKey = (gatewayRefId || invoice.gatewayRefId || invoice.id).trim();
    const existingRef = verifiedSubscriptionRefs.get(refKey);
    if (invoice.paymentStatus === 'VERIFIED_PAID' || existingRef) {
      if (invoice.tenantId && !invoice.planAppliedAt && invoice.paymentStatus === 'VERIFIED_PAID') {
        await applyPaidPlanUpgradeToTenant(invoice);
      }
      return { idempotentReplay: true, invoice: existingRef ?? invoice };
    }

    invoice.paymentStatus = 'VERIFIED_PAID';
    invoice.paidAt = new Date().toISOString();
    if (refKey) {
      invoice.gatewayRefId = refKey;
    }
    subscriptionInvoices.set(invoice.id, invoice);
    if (refKey) {
      verifiedSubscriptionRefs.set(refKey, invoice);
    }
    persistSubscriptionInvoices();

    if (invoice.tenantId) {
      await applyPaidPlanUpgradeToTenant(invoice);
    }
    return { idempotentReplay: false, invoice };
  }

  async function processMasterSubscriptionDokuWebhook(args: {
    rawBody: string;
    parsedBody: Record<string, unknown>;
    headers: Record<string, string | string[] | undefined>;
    requestTarget: string;
  }): Promise<{ handled: boolean; statusCode: number; body: Record<string, unknown> }> {
    await syncPlatformEnvVaultBestEffort('subscription-doku-webhook');

    const orderObj =
      args.parsedBody.order && typeof args.parsedBody.order === 'object'
        ? (args.parsedBody.order as Record<string, unknown>)
        : {};
    const orderNumber = String(
      orderObj.invoice_number || args.parsedBody.invoice_number || args.parsedBody.order_id || ''
    ).trim();

    const invoice = findSubscriptionInvoice(orderNumber);
    // For /api/webhooks/payment/doku/master, only intercept if invoice belongs to subscription checkout
    if (!invoice && !orderNumber.startsWith('SUB-') && args.requestTarget.includes('/payment/doku/master')) {
      return { handled: false, statusCode: 404, body: {} };
    }

    const verification = verifySubscriptionDokuWebhook({
      rawBody: args.rawBody,
      parsedBody: args.parsedBody,
      headers: args.headers,
      requestTarget: args.requestTarget,
    });

    if (!verification.isValid) {
      return {
        handled: true,
        statusCode: 401,
        body: {
          verified: false,
          error: verification.reason || 'Verifikasi tanda tangan HMAC-SHA256 DOKU gagal.',
        },
      };
    }

    const matchedInvoice =
      invoice ||
      findSubscriptionInvoice(verification.orderNumber) ||
      findSubscriptionInvoice(verification.gatewayRefId);

    if (!matchedInvoice) {
      return {
        handled: true,
        statusCode: 404,
        body: { error: 'Invoice langganan tidak ditemukan.' },
      };
    }

    if (!isDokuSubscriptionAmountValid(matchedInvoice.grandTotal, verification.grossAmount)) {
      return {
        handled: true,
        statusCode: 422,
        body: { error: 'Nominal pembayaran DOKU tidak sesuai dengan total tagihan paket.' },
      };
    }

    if (verification.isPaid) {
      const settled = await settleSubscriptionInvoice(matchedInvoice, verification.gatewayRefId);
      return {
        handled: true,
        statusCode: 200,
        body: {
          verified: true,
          gatewayProvider: 'DOKU',
          idempotentReplay: settled.idempotentReplay,
          invoice: settled.invoice,
        },
      };
    }

    return {
      handled: true,
      statusCode: 200,
      body: {
        verified: false,
        status: matchedInvoice.paymentStatus,
        invoice: matchedInvoice,
      },
    };
  }

  // 0b-00. Global Platform Module Visibility (Public Read + Master Admin Write)
  app.get('/api/platform/modules', (_req, res) => {
    const cfg = tenantDb.getPlatformModuleConfig();
    return res.status(200).json({
      ...cfg,
      qrisDokuFrozen: isQrisDokuFrozen(cfg.frozenAddOnCodes),
      whatsappAutoFrozen: isWhatsAppAutoFrozen(cfg.frozenAddOnCodes),
    });
  });

  app.post('/api/master/platform-modules', (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session || session.role !== 'MASTER_ADMIN') {
      return res.status(403).json({
        error: 'Hanya Master Admin yang dapat mengatur aktif/beku modul aplikasi.',
      });
    }
    const schema = z.object({
      frozenAddOnCodes: z.array(z.enum(ALL_ADDON_MODULE_CODES as [string, ...string[]])).max(30),
      note: z.string().max(240).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Daftar modul tidak valid.',
        details: parsed.error.flatten(),
      });
    }
    const saved = tenantDb.savePlatformModuleConfig({
      frozenAddOnCodes: parsed.data.frozenAddOnCodes as typeof ALL_ADDON_MODULE_CODES,
      updatedBy: session.email || 'Master Admin',
      note: parsed.data.note,
    });
    return res.status(200).json({
      ok: true,
      ...saved,
      qrisDokuFrozen: isQrisDokuFrozen(saved.frozenAddOnCodes),
      whatsappAutoFrozen: isWhatsAppAutoFrozen(saved.frozenAddOnCodes),
    });
  });

  // 0b-0. Safe non-secret status of Platform SaaS Subscription Gateway (DOKU vs Manual/Simulator)
  app.get('/api/subscriptions/gateway-status', async (_req, res) => {
    await syncPlatformEnvVaultBestEffort('subscription-gateway-status');
    const moduleCfg = tenantDb.getPlatformModuleConfig();
    const qrisFrozen = isQrisDokuFrozen(moduleCfg.frozenAddOnCodes);
    const platformDoku = resolvePlatformDokuCredentials(process.env);
    return res.status(200).json({
      gatewayMode: qrisFrozen ? 'MANUAL_TRANSFER' : platformDoku.configured ? 'DOKU' : 'SIMULATOR',
      qrisDokuFrozen: qrisFrozen,
      dokuEnvironment: platformDoku.credentials.environment,
      paymentMethod: qrisFrozen ? 'BANK_TRANSFER' : 'QRIS_DYNAMIC',
      notificationUrlPath: '/api/webhooks/payment/doku/master',
      subscriptionWebhookPath: '/api/webhooks/subscription',
    });
  });

  // 0b. SaaS Subscription Checkout (Hybrid Plan LITE/BASIC/PRO/EXPERT + Modular Add-Ons + PMK 131/2024 PPN 11/12)
  app.post('/api/subscriptions/checkout', async (req, res) => {
    await syncPlatformEnvVaultBestEffort('subscription-checkout');
    const parsed = subscriptionCheckoutSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Pilihan paket langganan tidak valid.', details: parsed.error.flatten() });
    }
    const moduleCfg = tenantDb.getPlatformModuleConfig();
    const qrisFrozen = isQrisDokuFrozen(moduleCfg.frozenAddOnCodes);
    const {
      planCode: rawPlanCode,
      selectedAddOns: rawSelectedAddOns,
      waFonnteQuotaTier,
      billingCycle,
      extraBranchQty,
      extraStaffQty,
      customerName,
      customerPhone,
      tenantId,
    } = parsed.data;
    const planCode = normalizeSubscriptionPlanCode(rawPlanCode);
    // Strip any module currently frozen by Master Admin so invoices never charge disabled modules
    const selectedAddOns = sanitizeSelectedAddOns(rawSelectedAddOns, moduleCfg.frozenAddOnCodes);
    const paymentMethod: PaymentMethod = qrisFrozen ? 'BANK_TRANSFER' : 'QRIS_DYNAMIC';

    const pricing = calculateHybridPricing({
      planCode,
      selectedAddOns,
      waFonnteQuotaTier,
      billingCycle,
      extraBranchQty,
      extraStaffQty,
    });
    const derivedLegacyModules = deriveLegacyModulesFromHybrid(planCode, selectedAddOns);
    const uniqueMods = Array.from(
      new Set([...derivedLegacyModules, ...(parsed.data.selectedModules ?? [])])
    );

    const subtotal = new Decimal(pricing.billingSubtotal);
    const dppNilaiLain = new Decimal(pricing.dppNilaiLain);
    const ppnAmount = new Decimal(pricing.ppnAmount);
    const grandTotal = new Decimal(pricing.grandTotal);

    const now = new Date().toISOString();
    const id = `subinv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const invoiceNumber = `SUB-${now.slice(0, 10).replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`;

    const originBase =
      extractRequestOrigin(req) || `http://${req.headers.host || `localhost:${PORT}`}`;
    const platformDoku = resolvePlatformDokuCredentials(process.env);

    if (!qrisFrozen && platformDoku.configured) {
      try {
        const dokuAdapter = new DokuAdapter();
        const callbackUrl = `${originBase}/api/webhooks/payment/doku/master`;
        const returnUrl = tenantId ? `${originBase}/billing` : `${originBase}/onboarding`;
        const dokuCharge = await dokuAdapter.createCharge(
          buildSubscriptionDokuChargeInput({
            invoiceNumber,
            grandTotal: grandTotal.toFixed(4),
            customerEmail: parsed.data.customerEmail,
            customerName,
            customerPhone,
            callbackUrl,
            returnUrl,
            credentials: platformDoku.credentials,
          })
        );

        const qrPayload = dokuCharge.qrString || dokuCharge.deeplinkUrl || invoiceNumber;
        const invoice: StoredSubscriptionInvoice = {
          id,
          invoiceNumber,
          customerEmail: parsed.data.customerEmail,
          billingCycle,
          planCode,
          selectedAddOns,
          waFonnteQuotaTier,
          selectedModules: uniqueMods,
          subtotalAmount: subtotal.toFixed(4),
          dppNilaiLain: dppNilaiLain.toFixed(4),
          ppnAmount: ppnAmount.toFixed(4),
          grandTotal: grandTotal.toFixed(4),
          paymentMethod,
          paymentStatus: 'PENDING_PAYMENT',
          gatewayProvider: 'DOKU',
          dokuEnvironment: platformDoku.credentials.environment,
          dokuCheckoutUrl: dokuCharge.deeplinkUrl,
          qrString: qrPayload,
          tenantId: tenantId || null,
          planAppliedAt: null,
          gatewayRefId: dokuCharge.gatewayRefId,
          paidAt: null,
          createdAt: now,
        };

        subscriptionInvoices.set(id, invoice);
        persistSubscriptionInvoices();

        return res.status(201).json({
          invoice,
          gatewayMode: 'DOKU',
          dokuEnvironment: platformDoku.credentials.environment,
          dokuCheckoutUrl: dokuCharge.deeplinkUrl,
          qrisString: qrPayload,
          virtualAccountNumber: null,
          webhookUrl: callbackUrl,
          subscriptionWebhookUrl: `${originBase}/api/webhooks/subscription`,
          instructions: dokuCharge.instructions,
        });
      } catch (err) {
        return res.status(502).json({
          error:
            err instanceof Error
              ? err.message
              : 'DOKU gagal membuat tagihan QRIS Dinamis langganan.',
        });
      }
    }

    const paymentChallenge = createAutoPaymentChallenge({
      paymentMethod,
      amount: grandTotal.toFixed(4),
      referenceLabel: invoiceNumber,
    });
    const gatewayRefId = paymentChallenge.gatewayRefId;

    const invoice: StoredSubscriptionInvoice = {
      id,
      invoiceNumber,
      customerEmail: parsed.data.customerEmail,
      billingCycle,
      planCode,
      selectedAddOns,
      waFonnteQuotaTier,
      selectedModules: uniqueMods,
      subtotalAmount: subtotal.toFixed(4),
      dppNilaiLain: dppNilaiLain.toFixed(4),
      ppnAmount: ppnAmount.toFixed(4),
      grandTotal: grandTotal.toFixed(4),
      paymentMethod,
      paymentStatus: 'PENDING_PAYMENT',
      gatewayProvider: 'SIMULATOR',
      dokuEnvironment: platformDoku.credentials.environment,
      dokuCheckoutUrl: null,
      qrString: paymentChallenge.paymentCode,
      tenantId: tenantId || null,
      planAppliedAt: null,
      gatewayRefId,
      paidAt: null,
      createdAt: now,
    };

    subscriptionInvoices.set(id, invoice);
    persistSubscriptionInvoices();

    const webhookBody = {
      invoiceId: id,
      gatewayRefId,
      amountPaid: grandTotal.toFixed(4),
      status: 'VERIFIED_PAID' as const,
    };
    const simulationSignature = computeHmacSignature(JSON.stringify(webhookBody));

    return res.status(201).json({
      invoice,
      gatewayMode: 'SIMULATOR',
      dokuEnvironment: platformDoku.credentials.environment,
      dokuCheckoutUrl: null,
      qrisString: paymentChallenge.paymentCode,
      virtualAccountNumber: paymentChallenge.paymentCode,
      paymentChallenge,
      simulationWebhookBody: webhookBody,
      simulationSignature,
      webhookUrl: `${originBase}/api/webhooks/payment/doku/master`,
      subscriptionWebhookUrl: `${originBase}/api/webhooks/subscription`,
    });
  });

  function sanitizeSubscriptionInvoiceForSession(
    invoice: StoredSubscriptionInvoice,
    session: SignedSessionPayload | null
  ): Omit<StoredSubscriptionInvoice, 'customerEmail'> & { customerEmail?: string } {
    if (
      session &&
      (session.role === 'MASTER_ADMIN' ||
        session.email.toLowerCase() === invoice.customerEmail.toLowerCase())
    ) {
      return invoice;
    }
    const { customerEmail: _omitted, ...safeInvoice } = invoice;
    return safeInvoice;
  }

  // 0b-2. Poll Real DOKU Order Status for Subscription Invoice
  app.post('/api/subscriptions/:invoiceId/check-status', async (req, res) => {
    const reqSession = extractSessionFromRequest(req);
    await syncPlatformEnvVaultBestEffort('subscription-check-status');
    const invoice = findSubscriptionInvoice(String(req.params.invoiceId || ''));
    if (!invoice) {
      return res.status(404).json({ error: 'Invoice langganan tidak ditemukan.' });
    }
    if (invoice.paymentStatus === 'VERIFIED_PAID') {
      return res.status(200).json({
        verified: true,
        status: 'VERIFIED_PAID',
        gatewayProvider: invoice.gatewayProvider ?? 'SIMULATOR',
        invoice: sanitizeSubscriptionInvoiceForSession(invoice, reqSession),
      });
    }

    if (invoice.gatewayProvider === 'DOKU') {
      const platformDoku = resolvePlatformDokuCredentials(process.env);
      if (platformDoku.configured) {
        try {
          const doku = new DokuAdapter();
          const statusCheck = await doku.checkOrderStatus({
            orderNumber: invoice.invoiceNumber,
            credentials: platformDoku.credentials,
          });
          if (statusCheck.ok && statusCheck.status === 'PAID') {
            const rawTxn =
              statusCheck.raw?.transaction && typeof statusCheck.raw.transaction === 'object'
                ? (statusCheck.raw.transaction as Record<string, unknown>)
                : {};
            const settled = await settleSubscriptionInvoice(
              invoice,
              String(rawTxn.original_request_id || invoice.gatewayRefId || invoice.invoiceNumber)
            );
            return res.status(200).json({
              verified: true,
              status: 'VERIFIED_PAID',
              gatewayProvider: 'DOKU',
              idempotentReplay: settled.idempotentReplay,
              invoice: sanitizeSubscriptionInvoiceForSession(settled.invoice, reqSession),
            });
          }
          return res.status(200).json({
            verified: false,
            status: invoice.paymentStatus,
            dokuStatus: statusCheck.status,
            gatewayProvider: 'DOKU',
            invoice: sanitizeSubscriptionInvoiceForSession(invoice, reqSession),
          });
        } catch {
          // Non-fatal: keep PENDING_PAYMENT if DOKU status API is momentarily unreachable
        }
      }
    }

    return res.status(200).json({
      verified: false,
      status: invoice.paymentStatus,
      gatewayProvider: invoice.gatewayProvider ?? 'SIMULATOR',
      invoice: sanitizeSubscriptionInvoiceForSession(invoice, reqSession),
    });
  });

  // 0b-3. Apply Paid Plan Upgrade onto an Existing REAL Tenant Workspace
  app.post('/api/subscriptions/:invoiceId/activate-plan', async (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session) {
      return res.status(401).json({ error: 'Silakan login terlebih dahulu.' });
    }
    const invoice = findSubscriptionInvoice(String(req.params.invoiceId || ''));
    if (!invoice) {
      return res.status(404).json({ error: 'Invoice langganan tidak ditemukan.' });
    }
    if (invoice.paymentStatus !== 'VERIFIED_PAID') {
      return res.status(402).json({
        error: 'Pembayaran paket belum terverifikasi lunas oleh DOKU.',
      });
    }
    const targetTenantId = String(req.body?.tenantId || invoice.tenantId || '').trim();
    if (!targetTenantId) {
      return res.status(400).json({ error: 'Tenant tujuan tidak ditemukan.' });
    }
    const rec = tenantDb.findWorkspaceByTenantId(targetTenantId);
    if (!rec || !assertTenantAccess(session, targetTenantId, rec.scope)) {
      return res.status(403).json({ error: 'Akses tenant ditolak.' });
    }
    invoice.tenantId = targetTenantId;
    const result = await withTenantLock(targetTenantId, () => applyPaidPlanUpgradeToTenant(invoice));
    return res.status(200).json({
      activated: true,
      invoice,
      workspace: result.workspace ?? rec.workspace,
    });
  });

  // 0d. Multi-Payment Auto-Verification Session (Authenticated POS Cashier / Owner Only)
  app.post('/api/payments/create-session', (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session) {
      return res.status(401).json({ error: 'Autentikasi diperlukan untuk membuat sesi pembayaran.' });
    }
    const schema = z.object({
      paymentMethod: z.enum(ALL_PAYMENT_METHODS_ENUM),
      amount: z.string().regex(/^\d+(\.\d+)?$/),
      referenceLabel: z.string().min(1).max(120).default('POS-ORDER'),
      bankCode: z.enum(['BCA', 'MANDIRI', 'BRI', 'BNI']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Parameter pembayaran tidak valid.', details: parsed.error.flatten() });
    }
    if (
      parsed.data.paymentMethod === 'QRIS_DYNAMIC' &&
      isQrisDokuFrozen(tenantDb.getPlatformModuleConfig().frozenAddOnCodes)
    ) {
      return res.status(403).json({
        error: 'Pembayaran QRIS Dinamis sedang dibekukan sementara. Gunakan pembayaran Tunai.',
      });
    }
    const sessionObj = createAutoPaymentChallenge(parsed.data);
    autoPaymentSessions.set(sessionObj.sessionId, sessionObj);
    return res.status(201).json({ session: sessionObj });
  });

  app.post('/api/payments/verify-auto', (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session) {
      return res.status(401).json({ error: 'Autentikasi diperlukan untuk verifikasi pembayaran.' });
    }
    const schema = z.object({
      sessionId: z.string().min(4),
      paymentMethod: z.enum(ALL_PAYMENT_METHODS_ENUM),
      amount: z.string().regex(/^\d+(\.\d+)?$/),
      gatewayRefId: z.string().min(4),
      signature: z.string().min(8),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Payload verifikasi pembayaran tidak valid.' });
    }
    const check = verifyAutoPaymentCallback(parsed.data);
    if (!check.verified) {
      return res.status(401).json({ verified: false, error: check.reason || 'Verifikasi gagal.' });
    }
    const existing = autoPaymentSessions.get(parsed.data.sessionId);
    if (existing) {
      existing.status = 'VERIFIED_PAID';
      existing.verifiedAt = check.verifiedAt;
      autoPaymentSessions.set(parsed.data.sessionId, existing);
    }
    return res.status(200).json({
      verified: true,
      status: 'VERIFIED_PAID',
      gatewayRefId: check.gatewayRefId,
      paymentMethod: check.paymentMethod,
      verifiedAt: check.verifiedAt,
      verificationSource: 'WEBHOOK_CALLBACK_0_TOKEN',
    });
  });

  // 0c. SaaS Subscription Payment Verification Webhook (DOKU Signed HTTP Notification + Simulator HMAC-SHA256 Fallback)
  app.post('/api/webhooks/subscription', async (req, res) => {
    if (hasDokuWebhookHeaders(req.headers)) {
      const rawBody =
        (req as express.Request & { rawBody?: string }).rawBody ?? JSON.stringify(req.body ?? {});
      const parsedBody = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
        string,
        unknown
      >;
      const result = await processMasterSubscriptionDokuWebhook({
        rawBody,
        parsedBody,
        headers: req.headers,
        requestTarget: req.originalUrl.split('?')[0],
      });
      return res.status(result.statusCode).json(result.body);
    }

    const parsed = subscriptionWebhookSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Payload verifikasi pembayaran tidak valid.' });
    }
    const receivedSig = String(req.headers['x-qris-signature'] || '').trim();
    const expectedSig = computeHmacSignature(JSON.stringify(parsed.data));
    const sigMatch =
      receivedSig.length === expectedSig.length &&
      receivedSig.length > 0 &&
      crypto.timingSafeEqual(Buffer.from(receivedSig, 'utf8'), Buffer.from(expectedSig, 'utf8'));
    if (!sigMatch) {
      return res.status(401).json({ error: 'Verifikasi tanda tangan HMAC-SHA256 gagal.' });
    }

    const { invoiceId, gatewayRefId } = parsed.data;
    const invoice = subscriptionInvoices.get(invoiceId);
    if (!invoice) {
      return res.status(404).json({ error: 'Invoice langganan tidak ditemukan.' });
    }
    if (invoice.gatewayProvider === 'DOKU') {
      return res.status(403).json({
        error:
          'Invoice DOKU live hanya dapat diverifikasi melalui HTTP Notification DOKU resmi atau Cek Status DOKU.',
      });
    }

    const settled = await settleSubscriptionInvoice(invoice, gatewayRefId);
    return res.status(200).json({
      verified: true,
      gatewayProvider: 'SIMULATOR',
      idempotentReplay: settled.idempotentReplay,
      invoice: settled.invoice,
    });
  });

  // 1. Generate Dynamic QRIS Payload & Register Pending Ticket (Authenticated Tenant Access)
  app.post('/api/qris/generate', (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session) {
      return res.status(401).json({ error: 'Autentikasi diperlukan untuk membuat QRIS.' });
    }
    if (isQrisDokuFrozen(tenantDb.getPlatformModuleConfig().frozenAddOnCodes)) {
      return res.status(403).json({
        error: 'Pembayaran QRIS Dinamis sedang dibekukan sementara. Gunakan pembayaran Tunai.',
      });
    }
    const parsed = generateQrisSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Payload QRIS tidak valid.', details: parsed.error.flatten() });
    }
    const data = parsed.data;
    const rec = tenantDb.findWorkspaceByTenantId(data.tenantId);
    if (!rec || !assertTenantAccess(session, data.tenantId, rec.scope)) {
      return res.status(403).json({ error: 'Akses ditolak untuk membuat QRIS pada usaha ini.' });
    }
    const gatewayRefId = `QRIS-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const grandTotalDec = new Decimal(data.grandTotal);
    const mdrFee = grandTotalDec.times(new Decimal(data.mdrRate)).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);

    // EMVCo-style Dynamic QRIS string payload
    const qrisString = `00020101021226610014ID.CO.KASIRAKUN01189360050300000898240214${gatewayRefId}52045812530336054${grandTotalDec.toFixed(
      0
    )}5802ID5915KASIRAKUN UMKM6007JAKARTA6304A1B2`;

    const webhookBody = {
      gatewayRefId,
      orderId: data.orderId,
      tenantId: data.tenantId,
      amountPaid: grandTotalDec.toFixed(4),
      mdrRate: data.mdrRate,
      status: 'SETTLEMENT' as const,
    };
    const signature = computeHmacSignature(JSON.stringify(webhookBody));

    liveTickets.set(data.orderId, {
      id: data.orderId,
      tenantId: data.tenantId,
      tenantSlug: data.tenantSlug,
      orderNumber: data.orderNumber,
      tableNumber: data.tableNumber,
      customerName: data.customerName,
      grandTotal: grandTotalDec.toFixed(4),
      mdrFee: mdrFee.toFixed(4),
      paymentStatus: 'PENDING_QRIS',
      kitchenStatus: 'PENDING',
      items: data.items,
      autoPrintTriggered: false,
      gatewayRefId,
      createdAt: new Date().toISOString(),
      paidAt: null,
    });

    return res.status(201).json({
      gatewayRefId,
      qrisString,
      mdrFee: mdrFee.toFixed(4),
      simulationWebhookBody: webhookBody,
      simulationSignature: signature,
    });
  });

  // 2. Dynamic QRIS Payment Webhook (HMAC verified + Idempotent + Auto-Print + Kitchen Push)
  app.post('/api/webhooks/qris', (req, res) => {
    const parsed = qrisWebhookSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Payload webhook QRIS tidak valid.', details: parsed.error.flatten() });
    }

    const receivedSig = String(req.headers['x-qris-signature'] || '').trim();
    const expectedSig = computeHmacSignature(JSON.stringify(parsed.data));
    const qrisSigOk =
      receivedSig.length === expectedSig.length &&
      receivedSig.length > 0 &&
      crypto.timingSafeEqual(Buffer.from(receivedSig, 'utf8'), Buffer.from(expectedSig, 'utf8'));

    if (!qrisSigOk) {
      return res.status(401).json({ error: 'Verifikasi tanda tangan HMAC-SHA256 QRIS gagal.' });
    }

    const { gatewayRefId, orderId, amountPaid, mdrRate } = parsed.data;

    // Idempotency guard
    const existingRef = processedWebhookRefs.get(gatewayRefId);
    if (existingRef) {
      return res.status(200).json({
        idempotentReplay: true,
        verified: true,
        orderId: existingRef.orderId,
        paymentStatus: 'PAID',
        paidAt: existingRef.paidAt,
        mdrFee: existingRef.mdrFee,
        autoPrintTriggered: true,
      });
    }

    const ticket = liveTickets.get(orderId);
    const amountDec = new Decimal(amountPaid);
    if (ticket && amountDec.lt(new Decimal(ticket.grandTotal))) {
      return res.status(422).json({
        error: 'Nominal pembayaran QRIS kurang dari total tagihan pesanan.',
      });
    }

    const paidAt = new Date().toISOString();
    const mdrFee = amountDec.times(new Decimal(mdrRate)).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
    const netQrisReceivable = amountDec.minus(mdrFee);

    processedWebhookRefs.set(gatewayRefId, {
      orderId,
      paidAt,
      mdrFee: mdrFee.toFixed(4),
    });

    if (ticket) {
      ticket.paymentStatus = 'PAID';
      ticket.paidAt = paidAt;
      ticket.mdrFee = mdrFee.toFixed(4);
      ticket.autoPrintTriggered = true;
      liveTickets.set(orderId, ticket);
      publishRealtimeEvent(`tenant:${ticket.tenantId}`, 'KITCHEN_TICKET_UPDATE', {
        tenantId: ticket.tenantId,
        orderId,
        paymentStatus: 'PAID',
        kitchenStatus: ticket.kitchenStatus,
        paidAt,
      });
    }
    publishRealtimeEvent(`order:${orderId}`, 'ORDER_PAYMENT_UPDATE', {
      orderId,
      paymentStatus: 'PAID',
      kitchenStatus: ticket?.kitchenStatus ?? 'PENDING',
      paidAt,
    });

    return res.status(200).json({
      verified: true,
      idempotentReplay: false,
      orderId,
      gatewayRefId,
      paymentStatus: 'PAID',
      kitchenStatus: 'PENDING',
      paidAt,
      amountPaid: amountDec.toFixed(4),
      mdrFee: mdrFee.toFixed(4),
      netQrisReceivable: netQrisReceivable.toFixed(4),
      autoPrintTriggered: true,
    });
  });

  // 3. Kitchen Display Tickets Sync (Protected with Tenant Access Check)
  app.get('/api/kitchen/tickets', (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session) {
      return res.status(401).json({ error: 'Autentikasi diperlukan untuk melihat antrean dapur.' });
    }
    const tenantId = String(req.query.tenantId || '').trim();
    if (!tenantId && session.role !== 'MASTER_ADMIN') {
      return res.status(400).json({ error: 'Parameter tenantId wajib diisi.' });
    }
    if (tenantId) {
      const rec = tenantDb.findWorkspaceByTenantId(tenantId);
      if (!rec || !assertTenantAccess(session, tenantId, rec.scope)) {
        return res.status(403).json({ error: 'Akses ditolak untuk antrean dapur usaha ini.' });
      }
    }
    const all = Array.from(liveTickets.values()).filter(
      (t) => (!tenantId || t.tenantId === tenantId) && t.paymentStatus === 'PAID'
    );
    res.json({ tickets: all });
  });

  app.patch('/api/kitchen/tickets/:id/status', (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session) {
      return res.status(401).json({ error: 'Autentikasi diperlukan untuk mengubah status dapur.' });
    }
    const schema = z.object({ kitchenStatus: z.enum(['PENDING', 'COOKING', 'READY', 'SERVED']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Status dapur tidak valid.' });
    }
    const ticket = liveTickets.get(req.params.id);
    if (!ticket) {
      return res.status(404).json({ error: 'Tiket dapur tidak ditemukan.' });
    }
    const rec = tenantDb.findWorkspaceByTenantId(ticket.tenantId);
    if (!rec || !assertTenantAccess(session, ticket.tenantId, rec.scope)) {
      return res.status(403).json({ error: 'Akses ditolak untuk tiket dapur usaha lain.' });
    }
    ticket.kitchenStatus = parsed.data.kitchenStatus;
    liveTickets.set(req.params.id, ticket);
    publishRealtimeEvent(`tenant:${ticket.tenantId}`, 'KITCHEN_TICKET_UPDATE', {
      tenantId: ticket.tenantId,
      orderId: ticket.id,
      kitchenStatus: ticket.kitchenStatus,
    });
    publishRealtimeEvent(`order:${ticket.id}`, 'KITCHEN_TICKET_UPDATE', {
      orderId: ticket.id,
      kitchenStatus: ticket.kitchenStatus,
    });
    res.json({ ticket });
  });

  // 3b. Zero-DB QR Self-Order Cash-at-Cashier (WA-Guarded) Submit -> SSE to Cashier Tablet & Guest Status
  const qrCashSubmitSchema = z.object({
    tenantId: z.string().min(1).max(120),
    tableId: z.string().max(120).optional().nullable(),
    tableNumber: z.string().max(40).optional(),
    customerName: z.string().max(120).optional(),
    customerPhoneWa: z.string().min(6).max(32),
    cart: z
      .array(
        z.object({
          productId: z.string().min(1),
          qty: z.number().positive().max(200),
          notes: z.string().max(200).optional(),
          selectedModifiers: z
            .array(
              z.object({
                groupId: z.string().min(1).max(120),
                groupName: z.string().min(1).max(120),
                optionId: z.string().min(1).max(120),
                optionLabel: z.string().min(1).max(120),
                priceDelta: z.string().max(40),
              })
            )
            .max(30)
            .optional(),
        })
      )
      .min(1)
      .max(80),
  });

  app.post('/api/qr-orders/cashier-submit', async (req, res) => {
    const parsed = qrCashSubmitSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Data pesanan QR tidak valid.',
      });
    }
    const d = parsed.data;
    const waCheck = normalizeIndonesianWhatsApp(d.customerPhoneWa);
    if (!waCheck.ok) {
      return res.status(400).json({ error: waCheck.error });
    }

    let rec = tenantDb.findWorkspaceByTenantId(d.tenantId);
    if (!rec) {
      const hydrated = await hydrateWorkspaceFromPostgresByTenantId(d.tenantId);
      if (hydrated) {
        tenantDb.saveWorkspace(hydrated.scope, hydrated.ownerAccountId || 'real-owner', hydrated.workspace);
        rec = tenantDb.findWorkspaceByTenantId(d.tenantId);
      }
    }
    if (!rec) {
      return res.status(404).json({ error: 'Usaha atau meja QR tidak ditemukan.' });
    }

    const tableNum = d.tableNumber?.trim() || '01';
    const custName = d.customerName?.trim() || `Tamu Meja ${tableNum}`;

    // Re-verify modifier prices strictly against server-side product catalog to prevent client price tampering
    const verifiedCart = d.cart.map((line) => {
      const prod = rec!.workspace.products.find((p) => p.id === line.productId);
      if (!prod || !line.selectedModifiers || line.selectedModifiers.length === 0) {
        return {
          productId: line.productId,
          qty: line.qty,
          notes: line.notes,
        };
      }
      const verifiedMods: Array<{
        groupId: string;
        groupName: string;
        optionId: string;
        optionLabel: string;
        priceDelta: string;
      }> = [];
      let deltaSum = 0;
      for (const sm of line.selectedModifiers) {
        const grp = (prod.modifierGroups ?? []).find((g) => g.id === sm.groupId);
        const opt = grp?.options.find((o) => o.id === sm.optionId && o.isAvailable !== false);
        if (grp && opt) {
          const safeDelta = Number(opt.priceDelta || '0');
          if (Number.isFinite(safeDelta) && safeDelta >= 0) {
            deltaSum += safeDelta;
            verifiedMods.push({
              groupId: grp.id,
              groupName: grp.name,
              optionId: opt.id,
              optionLabel: opt.label,
              priceDelta: opt.priceDelta,
            });
          }
        }
      }
      const basePrice = Number(prod.sellingPrice || '0');
      const verifiedUnitPrice = (basePrice + deltaSum).toFixed(4);
      return {
        productId: line.productId,
        qty: line.qty,
        notes: line.notes,
        selectedModifiers: verifiedMods.length > 0 ? verifiedMods : undefined,
        unitPriceOverride: verifiedMods.length > 0 ? verifiedUnitPrice : undefined,
      };
    });

    let checkoutRes;
    try {
      checkoutRes = processOrderCheckout({
        tenant: rec.workspace.tenant,
        products: rec.workspace.products,
        recipes: rec.workspace.recipes,
        accounts: rec.workspace.accounts,
        cart: verifiedCart,
        orderSource: 'QR_SELF_ORDER',
        paymentMethod: 'CASH',
        customerName: custName,
        tableId: d.tableId ?? null,
        tableNumber: tableNum,
        markPaidImmediately: false,
        journalSeqStart: rec.workspace.journalEntries.length + 1,
      });
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menghitung pesanan meja.',
      });
    }

    const orderWithWa = {
      ...checkoutRes.order,
      customerPhoneWa: waCheck.normalized,
      isOpenBill: true,
      paymentStatus: 'UNPAID' as const,
      kitchenStatus: 'PENDING' as const,
    };

    const wsClone = structuredClone(rec.workspace);
    wsClone.orders = [orderWithWa, ...wsClone.orders];
    tenantDb.saveWorkspace(rec.scope, rec.ownerAccountId, wsClone);

    const nowIso = new Date().toISOString();
    liveTickets.set(orderWithWa.id, {
      id: orderWithWa.id,
      tenantId: d.tenantId,
      tenantSlug: rec.workspace.tenant.slug,
      orderNumber: orderWithWa.orderNumber,
      tableNumber: tableNum,
      customerName: custName,
      grandTotal: orderWithWa.grandTotal,
      mdrFee: '0.0000',
      paymentStatus: 'PENDING_CASHIER',
      kitchenStatus: 'PENDING',
      items: orderWithWa.items.map((it) => ({
        name: it.itemNameSnapshot,
        qty: Number(it.qty),
        unitPrice: it.unitPrice,
        notes: it.notes,
      })),
      autoPrintTriggered: false,
      gatewayRefId: `CASH-QR-${orderWithWa.orderNumber}`,
      customerPhoneWa: waCheck.normalized,
      createdAt: nowIso,
      paidAt: null,
    });

    // Zero-DB instant broadcast over SSE to cashier tablet/APK & guest status page
    publishRealtimeEvent(`tenant:${d.tenantId}`, 'ORDER_PAYMENT_UPDATE', {
      tenantId: d.tenantId,
      orderId: orderWithWa.id,
      order: orderWithWa,
      paymentStatus: 'UNPAID',
      kitchenStatus: 'PENDING',
      requiresCashierConfirm: true,
      customerPhoneWa: waCheck.normalized,
    });
    publishRealtimeEvent(`order:${orderWithWa.id}`, 'ORDER_PAYMENT_UPDATE', {
      orderId: orderWithWa.id,
      orderNumber: orderWithWa.orderNumber,
      paymentStatus: 'UNPAID',
      kitchenStatus: 'PENDING',
      customerPhoneWa: waCheck.masked,
    });

    return res.status(201).json({
      ok: true,
      order: orderWithWa,
      maskedWhatsapp: waCheck.masked,
    });
  });

  app.post('/api/qr-orders/:orderId/cashier-confirm', (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session) {
      return res.status(401).json({ error: 'Autentikasi kasir diperlukan.' });
    }
    const orderId = String(req.params.orderId || '');
    const tenantIdParam = typeof req.body?.tenantId === 'string' ? req.body.tenantId : '';
    const ticket = liveTickets.get(orderId);
    const targetTenantId = ticket?.tenantId || tenantIdParam;
    if (!targetTenantId) {
      return res.status(404).json({ error: 'Pesanan QR tidak ditemukan.' });
    }
    const rec = tenantDb.findWorkspaceByTenantId(targetTenantId);
    if (!rec || !assertTenantAccess(session, targetTenantId, rec.scope)) {
      return res.status(403).json({ error: 'Akses ditolak untuk mengonfirmasi pesanan usaha ini.' });
    }

    const paidAt = new Date().toISOString();
    if (ticket) {
      ticket.paymentStatus = 'PAID';
      ticket.paidAt = paidAt;
      ticket.autoPrintTriggered = true;
      liveTickets.set(orderId, ticket);
    }

    publishRealtimeEvent(`tenant:${targetTenantId}`, 'ORDER_PAYMENT_UPDATE', {
      tenantId: targetTenantId,
      orderId,
      paymentStatus: 'PAID',
      kitchenStatus: ticket?.kitchenStatus ?? 'PENDING',
      paidAt,
    });
    publishRealtimeEvent(`order:${orderId}`, 'ORDER_PAYMENT_UPDATE', {
      orderId,
      paymentStatus: 'PAID',
      kitchenStatus: ticket?.kitchenStatus ?? 'PENDING',
      paidAt,
    });

    return res.status(200).json({ ok: true, orderId, paymentStatus: 'PAID', paidAt });
  });

  app.get('/api/qr-orders/:orderId/status', (req, res) => {
    const orderId = String(req.params.orderId || '');
    const ticket = liveTickets.get(orderId);
    if (!ticket) {
      return res.status(404).json({ error: 'Status pesanan tidak ditemukan.' });
    }
    return res.status(200).json({
      orderId: ticket.id,
      orderNumber: ticket.orderNumber,
      paymentStatus: ticket.paymentStatus,
      kitchenStatus: ticket.kitchenStatus,
      grandTotal: ticket.grandTotal,
      paidAt: ticket.paidAt,
    });
  });

  // 4. Dynamic Custom Fields API (Protected with Tenant Access Check)
  app.get('/api/custom-fields', (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session) {
      return res.status(401).json({ error: 'Autentikasi diperlukan.' });
    }
    const tenantId = String(req.query.tenantId || '').trim();
    const rec = tenantId ? tenantDb.findWorkspaceByTenantId(tenantId) : null;
    if (!tenantId || !rec || !assertTenantAccess(session, tenantId, rec.scope)) {
      return res.status(403).json({ error: 'Akses ditolak untuk konfigurasi kolom usaha ini.' });
    }
    res.json({ fields: dynamicCustomFields.get(tenantId) ?? [] });
  });

  app.post('/api/custom-fields', (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session) {
      return res.status(401).json({ error: 'Autentikasi diperlukan.' });
    }
    const parsed = customFieldSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Definisi custom field tidak valid.', details: parsed.error.flatten() });
    }
    const rec = tenantDb.findWorkspaceByTenantId(parsed.data.tenantId);
    if (!rec || !assertTenantAccess(session, parsed.data.tenantId, rec.scope)) {
      return res.status(403).json({ error: 'Akses ditolak untuk usaha ini.' });
    }
    const list = dynamicCustomFields.get(parsed.data.tenantId) ?? [];
    if (list.some((f) => f.targetEntity === parsed.data.targetEntity && f.fieldKey === parsed.data.fieldKey)) {
      return res.status(409).json({ error: 'Field key sudah terdaftar untuk entitas ini.' });
    }
    const created = { id: `cf-${Date.now()}`, ...parsed.data };
    dynamicCustomFields.set(parsed.data.tenantId, [...list, created]);
    return res.status(201).json({ field: created });
  });

  app.delete('/api/custom-fields/:id', (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session) {
      return res.status(401).json({ error: 'Autentikasi diperlukan.' });
    }
    const tenantId = String(req.query.tenantId || '').trim();
    const rec = tenantId ? tenantDb.findWorkspaceByTenantId(tenantId) : null;
    if (!tenantId || !rec || !assertTenantAccess(session, tenantId, rec.scope)) {
      return res.status(403).json({ error: 'Akses ditolak untuk usaha ini.' });
    }
    const list = dynamicCustomFields.get(tenantId) ?? [];
    dynamicCustomFields.set(
      tenantId,
      list.filter((f) => f.id !== req.params.id)
    );
    return res.status(200).json({ deleted: true });
  });

  // =========================================================================
  // 5. DEMO ACCESS CONTROL (PUBLIC_INSTANT vs APPOINTMENT_APPROVAL) & MAGIC LINK
  // =========================================================================

  app.get('/api/demo-config', (_req, res) => {
    return res.status(200).json({ config: systemDemoConfig });
  });

  app.put('/api/demo-config', (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session || session.role !== 'MASTER_ADMIN') {
      return res.status(403).json({ error: 'Hanya Master Admin yang dapat mengubah kontrol akses demo.' });
    }
    const schema = z.object({
      globalDemoMode: z.enum(['PUBLIC_INSTANT', 'APPOINTMENT_APPROVAL']).optional(),
      demoMode: z.enum(['PUBLIC_INSTANT', 'APPOINTMENT_APPROVAL']).optional(),
      requireRegistrationForDemo: z.boolean().optional(),
      defaultDemoDurationDays: z.number().int().min(1).max(30).optional(),
      defaultDurationDays: z.number().int().min(1).max(30).optional(),
      customEnabledPlan: z.enum(['LITE', 'BASIC', 'PRO', 'EXPERT']).optional(),
      allowedDemoPlan: z.enum(['LITE', 'BASIC', 'PRO', 'EXPERT']).optional(),
      customEnabledAddOns: z.array(z.string()).optional(),
      demoVisibility: z.record(z.string(), z.boolean()).optional(),
      visibleDemoVerticals: z.array(z.enum(ALL_VERTICAL_ENUM)).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Konfigurasi demo tidak valid.', details: parsed.error.flatten() });
    }
    const mode = parsed.data.globalDemoMode ?? parsed.data.demoMode ?? systemDemoConfig.globalDemoMode;
    const days = parsed.data.defaultDemoDurationDays ?? parsed.data.defaultDurationDays ?? systemDemoConfig.defaultDemoDurationDays;
    const plan = parsed.data.customEnabledPlan ?? parsed.data.allowedDemoPlan ?? systemDemoConfig.customEnabledPlan;
    const reqReg =
      parsed.data.requireRegistrationForDemo ?? systemDemoConfig.requireRegistrationForDemo ?? true;
    const vis = (parsed.data.demoVisibility as Record<BusinessVertical, boolean> | undefined) ?? systemDemoConfig.demoVisibility;
    const visibleVerticals: BusinessVertical[] =
      parsed.data.visibleDemoVerticals ??
      (Object.keys(vis) as BusinessVertical[]).filter((k) => vis[k] !== false);

    systemDemoConfig = {
      ...systemDemoConfig,
      globalDemoMode: mode,
      demoMode: mode,
      requireRegistrationForDemo: reqReg,
      policyVersion: 3,
      defaultDemoDurationDays: days,
      defaultDurationDays: days,
      customEnabledPlan: plan,
      allowedDemoPlan: plan,
      customEnabledAddOns: ['ADDON_EXTRA_BRANCH', 'ADDON_RESTO_QR_KDS'],
      demoVisibility: vis,
      visibleDemoVerticals: visibleVerticals,
      updatedAt: new Date().toISOString(),
    };
    saveJsonFile(DEMO_CONFIG_PATH, systemDemoConfig);
    return res.status(200).json({ config: systemDemoConfig });
  });

  app.post('/api/demo-requests', (req, res) => {
    const schema = z.object({
      fullName: z.string().min(2).max(120),
      businessName: z.string().min(2).max(120),
      vertical: z.enum(ALL_VERTICAL_ENUM),
      whatsappNumber: z.string().min(8).max(25),
      email: z.string().email(),
      branchCount: z.number().int().min(1).max(50).default(1),
      preferredSchedule: z.string().min(3).max(80),
      notes: z.string().max(400).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Formulir jadwal demo belum lengkap.', details: parsed.error.flatten() });
    }
    const created: DemoAppointmentRequest = {
      id: `req-demo-${Date.now().toString(36)}`,
      fullName: parsed.data.fullName,
      businessName: parsed.data.businessName,
      vertical: parsed.data.vertical,
      phoneWa: parsed.data.whatsappNumber,
      whatsappNumber: parsed.data.whatsappNumber,
      email: parsed.data.email,
      branchCount: parsed.data.branchCount,
      requestedModules: ['POS_BASIC', 'ACCOUNTING_FULL', 'TAX_CORETAX'],
      preferredDate: parsed.data.preferredSchedule,
      preferredSchedule: parsed.data.preferredSchedule,
      notes: parsed.data.notes ?? '',
      status: 'PENDING',
      createdAt: new Date().toISOString(),
    };
    demoAppointmentRequests = [created, ...demoAppointmentRequests];
    saveJsonFile(DEMO_REQUESTS_PATH, demoAppointmentRequests);
    return res.status(201).json({ request: created });
  });

  app.get('/api/demo-requests', (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session || session.role !== 'MASTER_ADMIN') {
      return res.status(403).json({ error: 'Hanya Master Admin yang dapat melihat antrean permintaan demo.' });
    }
    return res.status(200).json({ requests: demoAppointmentRequests });
  });

  app.post('/api/demo-requests/:id/approve', (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session || session.role !== 'MASTER_ADMIN') {
      return res.status(403).json({ error: 'Hanya Master Admin yang dapat menyetujui permintaan demo.' });
    }
    const target = demoAppointmentRequests.find((r) => r.id === req.params.id);
    if (!target) {
      return res.status(404).json({ error: 'Permintaan demo tidak ditemukan.' });
    }

    const durationDays = Number(req.body?.durationDays || systemDemoConfig.defaultDemoDurationDays || 7);
    const allowedPlan = normalizeSubscriptionPlanCode(
      (req.body?.allowedPlan || systemDemoConfig.allowedDemoPlan || 'PRO') as SubscriptionPlanCode
    );

    // Clone the matching realistic vertical template into an isolated DEMO workspace for this prospect
    const templateWs =
      tenantDb
        .listAllWorkspaces()
        .find((w) => w.tenant.accountScope === 'DEMO' && w.tenant.vertical === target.vertical) ??
      createInitialWorkspaces().find((w) => w.tenant.vertical === target.vertical) ??
      createInitialWorkspaces()[0];

    const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    const newCustId = `cust-demo-apv-${suffix}`;
    const newTenantId = `demo-tnt-${suffix}`;
    const magicToken = crypto.randomBytes(16).toString('hex');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000).toISOString();

    const clonedWorkspace: TenantWorkspaceData = {
      ...templateWs,
      tenant: {
        ...templateWs.tenant,
        id: newTenantId,
        name: target.businessName,
        slug: `demo-${target.businessName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)}-${suffix.slice(-4)}`,
        vertical: target.vertical,
        subscriptionPlan: allowedPlan,
        activeAddOns: target.branchCount > 1 ? ['ADDON_EXTRA_BRANCH'] : [],
        accountScope: 'DEMO',
        ownerAccountId: newCustId,
        createdAt: now.toISOString(),
      },
    };

    const newCustomer: ManagedCustomerAccount = {
      id: newCustId,
      fullName: `${target.fullName} (Demo Terjadwal)`,
      email: target.email.trim().toLowerCase(),
      passwordDemo: 'Demo2026!',
      phone: target.whatsappNumber ?? target.phoneWa ?? '',
      role: 'OWNER',
      status: 'TRIAL',
      billingCycle: 'MONTHLY',
      activeModules: ['POS_BASIC', 'QR_TABLE_KITCHEN', 'ACCOUNTING_FULL', 'TAX_CORETAX', 'MULTI_BRANCH'],
      subscriptionPlan: allowedPlan,
      activeAddOns: target.branchCount > 1 ? ['ADDON_EXTRA_BRANCH'] : [],
      monthlyRecurringRevenue: '0.0000',
      maxTenantsAllowed: Math.max(1, target.branchCount),
      tenantIds: [newTenantId],
      primaryTenantId: newTenantId,
      accountScope: 'DEMO',
      isDemoAccount: true,
      demoVertical: target.vertical,
      demoExpiresAt: expiresAt,
      onboardingCompleted: true,
      lastInvoiceNumber: `DEMO-${suffix.toUpperCase()}`,
      lastPaidAt: now.toISOString(),
      validUntil: expiresAt,
      adminNotes: `ACC Demo Appointment (${target.preferredSchedule ?? target.preferredDate}) — ${durationDays} hari.`,
      createdAt: now.toISOString(),
    };

    tenantDb.upsertCustomer(newCustomer);
    tenantDb.saveWorkspace('DEMO', newCustId, clonedWorkspace);

    const updatedReq: DemoAppointmentRequest = {
      ...target,
      status: 'APPROVED',
      approvedAccountId: newCustId,
      approvedTenantId: newTenantId,
      approvedEmail: newCustomer.email,
      approvedPassword: newCustomer.passwordDemo,
      magicAccessToken: magicToken,
      demoExpiresAt: expiresAt,
      reviewedAt: now.toISOString(),
    };
    demoAppointmentRequests = demoAppointmentRequests.map((r) => (r.id === target.id ? updatedReq : r));
    saveJsonFile(DEMO_REQUESTS_PATH, demoAppointmentRequests);

    return res.status(200).json({
      request: updatedReq,
      customer: sanitizeCustomerForApi(newCustomer),
      workspace: clonedWorkspace,
    });
  });

  app.post('/api/demo-requests/:id/reject', (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session || session.role !== 'MASTER_ADMIN') {
      return res.status(403).json({ error: 'Hanya Master Admin yang dapat menolak permintaan demo.' });
    }
    const target = demoAppointmentRequests.find((r) => r.id === req.params.id);
    if (!target) {
      return res.status(404).json({ error: 'Permintaan demo tidak ditemukan.' });
    }
    const updatedReq: DemoAppointmentRequest = {
      ...target,
      status: 'REJECTED',
      reviewedAt: new Date().toISOString(),
    };
    demoAppointmentRequests = demoAppointmentRequests.map((r) => (r.id === target.id ? updatedReq : r));
    saveJsonFile(DEMO_REQUESTS_PATH, demoAppointmentRequests);
    return res.status(200).json({ request: updatedReq });
  });

  const resolveDemoTrialTokenSecret = (): string => {
    const seed =
      (process.env.KASIRAKUN_DB_SESSION_SECRET || '').trim() ||
      (process.env.BETTER_AUTH_SECRET || '').trim() ||
      (process.env.DATABASE_URL || '').trim();
    if (seed && !isPlaceholderEnvValue(seed)) {
      return crypto
        .createHmac('sha256', seed)
        .update('kasirakun:demo-trial-token:v1', 'utf8')
        .digest('hex');
    }
    return getRuntimeSecretHex('demo-trial-token-v1');
  };

  const signDemoTrialAuthToken = (payload: {
    customerId: string;
    email: string;
    expiresAt: number;
  }): string => {
    const b64 = Buffer.from(
      JSON.stringify({ ...payload, purpose: 'demo_trial_launch' }),
      'utf8',
    ).toString('base64url');
    const sig = crypto
      .createHmac('sha256', resolveDemoTrialTokenSecret())
      .update(b64, 'utf8')
      .digest('base64url');
    return `${b64}.${sig}`;
  };

  const verifyDemoTrialAuthToken = (
    token?: string | null,
  ): { customerId: string; email: string } | null => {
    if (!token || typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [b64, sig] = parts;
    if (!b64 || !sig) return null;
    const expectedSig = crypto
      .createHmac('sha256', resolveDemoTrialTokenSecret())
      .update(b64, 'utf8')
      .digest('base64url');
    const sigBuf = Buffer.from(sig, 'utf8');
    const expBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    try {
      const parsed = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8')) as {
        customerId?: string;
        email?: string;
        expiresAt?: number;
        purpose?: string;
      } | null;
      if (
        !parsed ||
        parsed.purpose !== 'demo_trial_launch' ||
        typeof parsed.customerId !== 'string' ||
        typeof parsed.email !== 'string' ||
        typeof parsed.expiresAt !== 'number' ||
        parsed.expiresAt <= Date.now()
      ) {
        return null;
      }
      return { customerId: parsed.customerId, email: parsed.email };
    } catch {
      return null;
    }
  };

  // Live Account Availability Check (Username & Email) before Demo / Trial Registration
  app.post('/api/auth/check-availability', async (req, res) => {
    try {
      const schema = z.object({
        username: z.string().max(60).optional(),
        email: z.string().max(160).optional(),
      });
      const parsed = schema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return res.status(400).json({ error: 'Format pengecekan akun tidak valid.' });
      }
      const emailNorm = (parsed.data.email || '').trim().toLowerCase();
      let hasPostgresUserByEmail = false;
      if (emailNorm && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailNorm)) {
        const prismaClient = getPrismaClient();
        if (prismaClient) {
          try {
            const pgUser = await prismaClient.user.findUnique({
              where: { email: emailNorm },
              select: { id: true },
            });
            hasPostgresUserByEmail = Boolean(pgUser);
          } catch {
            hasPostgresUserByEmail = false;
          }
        }
      }

      const evaluation = evaluateAccountAvailability({
        username: parsed.data.username,
        email: parsed.data.email,
        findMasterByEmail: (e) => tenantDb.findMasterAccountByUsernameOrEmail(e),
        findCustomerByEmail: (e) => tenantDb.findCustomerByEmail(e),
        isUsernameTaken: (u) => {
          if (tenantDb.isUsernameTaken(u)) return true;
          return Boolean(tenantDb.findCustomerByUsernameOrEmail(u));
        },
        hasPostgresUserByEmail,
      });

      return res.status(200).json(evaluation);
    } catch (err) {
      console.error('[check-availability] error:', err instanceof Error ? err.message : String(err));
      return res.status(500).json({ error: 'Gagal memeriksa ketersediaan akun.' });
    }
  });

  // Demo Trial Registration via Username + Email + Password (Saved to local DB + Neon PostgreSQL for 7-day trial)
  app.post('/api/auth/demo-register', async (req, res) => {
    try {
      const schema = z.object({
        fullName: z.string().min(2).max(120),
        username: z.string().min(3).max(40).optional(),
        email: z.string().email(),
        whatsappNumber: z.string().min(8).max(25),
        password: z.string().min(6).max(80),
        source: z.enum(['mobile_apk', 'web']).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res
          .status(400)
          .json({ error: 'Data pendaftaran akun demo belum lengkap.', details: parsed.error.flatten() });
      }
      const emailClean = parsed.data.email.trim().toLowerCase();
      const isMobileApk = parsed.data.source === 'mobile_apk';
      const durationDays = isMobileApk ? 7 : systemDemoConfig.defaultDemoDurationDays || 7;
      const now = new Date();
      const expiresAt = computeNewTrialExpiryIso(durationDays, now.getTime());

      const normalizedWaDigits = parsed.data.whatsappNumber.replace(/\D/g, '').replace(/^0/, '62');
      if (normalizedWaDigits.length < 10 || normalizedWaDigits.length > 15) {
        return res.status(400).json({
          error: 'Nomor WhatsApp harus valid (10–15 angka, contoh: 081234567890).',
        });
      }

      // Check Master Admin collision
      if (tenantDb.findMasterAccountByUsernameOrEmail(emailClean)) {
        return res.status(409).json({
          error: 'Email ini terdaftar sebagai akun Master Admin. Silakan masuk melalui halaman Login.',
          code: 'ACCOUNT_EXISTS_MASTER',
        });
      }

      const existing = tenantDb.findCustomerByEmail(emailClean);
      if (existing && existing.accountScope !== 'DEMO' && !existing.isDemoAccount) {
        return res.status(409).json({
          error: 'Email ini sudah terdaftar sebagai akun usaha aktif. Silakan masuk melalui halaman Login.',
          code: 'ACCOUNT_EXISTS_REAL',
        });
      }

      // Prevent unlimited demo spawning using the same WhatsApp number with a different email
      if (!existing) {
        const samePhoneDemo = tenantDb.listCustomers().find((c) => {
          if (!c.demoExpiresAt && c.email.toLowerCase().endsWith('@kasirakun.id')) return false;
          const digits = String(c.phone || '').replace(/\D/g, '').replace(/^0/, '62');
          return digits && digits === normalizedWaDigits && (c.accountScope === 'DEMO' || c.isDemoAccount);
        });
        if (samePhoneDemo) {
          if (isDemoTrialExpired(samePhoneDemo)) {
            return res.status(403).json({
              error:
                'Nomor WhatsApp ini sudah pernah memakai masa uji coba 7 hari dan masa pakainya telah habis. Silakan beli paket langganan untuk melanjutkan.',
              trialExpired: true,
              code: 'DEMO_PHONE_EXPIRED',
              expiresAt: samePhoneDemo.demoExpiresAt,
            });
          }
          return res.status(409).json({
            error: `Nomor WhatsApp ini sudah terdaftar pada akun demo aktif (${samePhoneDemo.email}). Silakan masuk menggunakan akun tersebut.`,
            code: 'DEMO_PHONE_EXISTS',
          });
        }
      }

      if (existing && (existing.accountScope === 'DEMO' || existing.isDemoAccount)) {
        if (isDemoTrialExpired(existing)) {
          return res.status(403).json({
            error:
              'Masa percobaan 7 hari untuk email ini sudah habis. Silakan pilih dan beli paket langganan untuk melanjutkan.',
            trialExpired: true,
            expiresAt: existing.demoExpiresAt,
          });
        }
        const passwordOk = await verifyAccountPassword(
          parsed.data.password.trim(),
          existing.passwordHash,
          existing.passwordDemo,
        );
        if (!passwordOk) {
          return res.status(401).json({
            error:
              'Email ini sudah terdaftar sebagai akun demo aktif, tetapi kata sandi tidak sesuai. Masuk lewat halaman Login atau gunakan Lupa Kata Sandi.',
            code: 'ACCOUNT_EXISTS_DEMO',
          });
        }
        const trialAuthToken = signDemoTrialAuthToken({
          customerId: existing.id,
          email: existing.email,
          expiresAt: Date.now() + 30 * 60 * 1000,
        });
        return res.status(200).json({
          registered: true,
          resumed: true,
          trialAuthToken,
          registrant: {
            id: existing.id,
            fullName: existing.fullName,
            username: existing.username ?? '',
            email: existing.email,
            phone: existing.phone,
            demoExpiresAt: existing.demoExpiresAt ?? expiresAt,
            demoAuthMethod: existing.demoAuthMethod ?? 'PASSWORD',
            durationDays,
          },
        });
      }

      // Validate explicit username (or derive cleanly if omitted by legacy caller)
      let finalUsername = '';
      if (parsed.data.username && parsed.data.username.trim()) {
        const uCheck = validateDemoUsername(parsed.data.username);
        if (!uCheck.valid) {
          return res.status(400).json({ error: uCheck.error || 'Format username tidak valid.' });
        }
        if (
          tenantDb.isUsernameTaken(uCheck.normalized) ||
          tenantDb.findCustomerByUsernameOrEmail(uCheck.normalized)
        ) {
          return res.status(409).json({
            error: `Username @${uCheck.normalized} sudah digunakan. Pilih username lain atau masuk lewat halaman Login.`,
            code: 'USERNAME_TAKEN',
          });
        }
        finalUsername = uCheck.normalized;
      } else {
        finalUsername = deriveDefaultUsernameFromEmail(
          emailClean,
          (cand) => tenantDb.isUsernameTaken(cand) || Boolean(tenantDb.findCustomerByUsernameOrEmail(cand)),
        );
      }

      const pwCheck = validateStrongPassword(parsed.data.password.trim());
      if (!pwCheck.valid) {
        return res.status(400).json({
          error: pwCheck.error || 'Kata sandi belum memenuhi syarat keamanan.',
          code: 'WEAK_PASSWORD',
        });
      }

      const passwordHash = await hashAccountPassword(parsed.data.password.trim());
      const trialId = `cust-demo-reg-${Date.now().toString(36)}`;
      const registrant: ManagedCustomerAccount = {
        id: trialId,
        fullName: parsed.data.fullName.trim(),
        username: finalUsername,
        email: emailClean,
        passwordHash,
        passwordDemo: '••••••••',
        allowGoogleLogin: true,
        allowPasswordLogin: true,
        phone: parsed.data.whatsappNumber.trim(),
        role: 'OWNER',
        status: 'TRIAL',
        billingCycle: 'MONTHLY',
        activeModules: ['POS_BASIC'],
        subscriptionPlan: 'BASIC',
        activeAddOns: [],
        monthlyRecurringRevenue: '0.0000',
        maxTenantsAllowed: 1,
        tenantIds: [],
        primaryTenantId: '',
        accountScope: 'DEMO',
        accountOrigin: 'USER_REGISTERED',
        isDemoAccount: true,
        demoExpiresAt: expiresAt,
        demoAuthMethod: 'PASSWORD',
        onboardingCompleted: true,
        lastInvoiceNumber: `TRIAL-${Date.now().toString(36).toUpperCase()}`,
        lastPaidAt: now.toISOString(),
        validUntil: expiresAt,
        adminNotes: isMobileApk
          ? `Registrasi mandiri Demo Trial APK/AAB @${finalUsername} (${durationDays} hari)`
          : `Registrasi mandiri Demo Trial Web @${finalUsername} (${durationDays} hari)`,
        createdAt: now.toISOString(),
      };

      tenantDb.upsertCustomer(registrant);
      void syncUserAccountToPostgres({
        email: registrant.email,
        fullName: registrant.fullName,
        phone: registrant.phone,
        passwordHash,
        isSuperAdmin: false,
        accountStatus: 'TRIAL',
        maxTenantsAllowed: 1,
      }).catch(() => {});

      const trialAuthToken = signDemoTrialAuthToken({
        customerId: registrant.id,
        email: registrant.email,
        expiresAt: Date.now() + 30 * 60 * 1000,
      });
      return res.status(201).json({
        registered: true,
        trialAuthToken,
        registrant: {
          id: registrant.id,
          fullName: registrant.fullName,
          username: finalUsername,
          email: registrant.email,
          phone: registrant.phone,
          demoExpiresAt: registrant.demoExpiresAt ?? expiresAt,
          demoAuthMethod: 'PASSWORD',
          durationDays,
        },
      });
    } catch (err) {
      console.error('[demo-register] error:', err instanceof Error ? err.message : String(err));
      return res.status(500).json({ error: 'Terjadi kendala saat membuat akun demo. Silakan coba lagi.' });
    }
  });

  // Demo Trial Registration via Verified Google OAuth Session (Better Auth)
  app.post('/api/auth/demo-register-google', async (req, res) => {
    try {
      const handoffCode = String(req.headers['x-oauth-handoff'] || req.body?.handoffCode || '').trim();
      let resolvedEmail = '';
      let resolvedName = '';

      if (handoffCode) {
        const rec = verifyAndConsumeOAuthHandoffCode(handoffCode);
        if (!rec) {
          return res.status(401).json({
            error: 'Kode sesi Google sudah kedaluwarsa. Klik tombol Daftar dengan Google kembali.',
          });
        }
        resolvedEmail = rec.email.trim().toLowerCase();
        resolvedName = rec.fullName;
      } else {
        const authInstance = getBetterAuthInstance(extractRequestOrigin(req));
        if (!authInstance) {
          return res.status(503).json({
            error: 'Layanan Login Google belum terkonfigurasi. Silakan daftar menggunakan Username & Kata Sandi.',
          });
        }
        const baSession = await authInstance.api.getSession({
          headers: fromNodeHeaders(req.headers),
        });
        if (!baSession?.user?.email) {
          return res.status(401).json({
            error: 'Sesi Google tidak ditemukan. Silakan masuk dengan akun Google terlebih dahulu.',
          });
        }
        resolvedEmail = baSession.user.email.trim().toLowerCase();
        resolvedName = baSession.user.name || resolvedEmail.split('@')[0] || 'Pengguna Demo';
      }

      // Master Admin Google shortcut -> bypass registration
      const masterHit = tenantDb.findMasterAccountByUsernameOrEmail(resolvedEmail);
      if (masterHit) {
        return res.status(200).json({
          registered: true,
          masterBypass: true,
          isMasterBypass: true,
          registrant: {
            id: masterHit.id,
            fullName: masterHit.fullName,
            username: masterHit.username ?? 'master',
            email: masterHit.email,
            phone: masterHit.phone,
            demoExpiresAt: computeNewTrialExpiryIso(30),
            demoAuthMethod: 'GOOGLE',
            durationDays: 30,
          },
        });
      }

      const isMobileApk = req.body?.source === 'mobile_apk';
      const durationDays = isMobileApk ? 7 : systemDemoConfig.defaultDemoDurationDays || 7;
      const now = new Date();
      const expiresAt = computeNewTrialExpiryIso(durationDays, now.getTime());

      const existing = tenantDb.findCustomerByEmail(resolvedEmail);
      if (existing && existing.accountScope !== 'DEMO' && !existing.isDemoAccount) {
        return res.status(409).json({
          error: 'Akun Google ini sudah terdaftar sebagai akun usaha aktif. Silakan masuk di halaman Login.',
          code: 'ACCOUNT_EXISTS_REAL',
        });
      }

      if (existing && (existing.accountScope === 'DEMO' || existing.isDemoAccount)) {
        if (isDemoTrialExpired(existing)) {
          return res.status(403).json({
            error:
              'Masa uji coba 7 hari untuk akun Google ini sudah habis. Silakan pilih dan beli paket langganan untuk melanjutkan.',
            trialExpired: true,
            expiresAt: existing.demoExpiresAt,
          });
        }
        const trialAuthToken = signDemoTrialAuthToken({
          customerId: existing.id,
          email: existing.email,
          expiresAt: Date.now() + 30 * 60 * 1000,
        });
        const existingWs = tenantDb.listWorkspacesForOwner('DEMO', existing.id);
        return res.status(200).json({
          registered: true,
          resumed: true,
          existingWorkspacesCount: existingWs.length,
          trialAuthToken,
          registrant: {
            id: existing.id,
            fullName: existing.fullName,
            username: existing.username ?? '',
            email: existing.email,
            phone: existing.phone,
            demoExpiresAt: existing.demoExpiresAt ?? expiresAt,
            demoAuthMethod: existing.demoAuthMethod ?? 'GOOGLE',
            durationDays,
          },
        });
      }

      const derivedUsername = deriveDefaultUsernameFromEmail(
        resolvedEmail,
        (cand) => tenantDb.isUsernameTaken(cand) || Boolean(tenantDb.findCustomerByUsernameOrEmail(cand)),
      );
      const trialId = `cust-demo-reg-${Date.now().toString(36)}`;
      const registrant: ManagedCustomerAccount = {
        id: trialId,
        fullName: resolvedName.trim(),
        username: derivedUsername,
        email: resolvedEmail,
        passwordDemo: '••••••••',
        allowGoogleLogin: true,
        allowPasswordLogin: true,
        phone: '',
        role: 'OWNER',
        status: 'TRIAL',
        billingCycle: 'MONTHLY',
        activeModules: ['POS_BASIC'],
        subscriptionPlan: 'BASIC',
        activeAddOns: [],
        monthlyRecurringRevenue: '0.0000',
        maxTenantsAllowed: 1,
        tenantIds: [],
        primaryTenantId: '',
        accountScope: 'DEMO',
        accountOrigin: 'USER_REGISTERED',
        isDemoAccount: true,
        demoExpiresAt: expiresAt,
        demoAuthMethod: 'GOOGLE',
        onboardingCompleted: true,
        lastInvoiceNumber: `TRIAL-G-${Date.now().toString(36).toUpperCase()}`,
        lastPaidAt: now.toISOString(),
        validUntil: expiresAt,
        adminNotes: `Registrasi mandiri Demo Trial via Google @${derivedUsername} (${durationDays} hari)`,
        createdAt: now.toISOString(),
      };

      tenantDb.upsertCustomer(registrant);
      void syncUserAccountToPostgres({
        email: registrant.email,
        fullName: registrant.fullName,
        phone: registrant.phone,
        isSuperAdmin: false,
        accountStatus: 'TRIAL',
        maxTenantsAllowed: 1,
      }).catch(() => {});

      const trialAuthToken = signDemoTrialAuthToken({
        customerId: registrant.id,
        email: registrant.email,
        expiresAt: Date.now() + 30 * 60 * 1000,
      });

      return res.status(201).json({
        registered: true,
        existingWorkspacesCount: 0,
        trialAuthToken,
        registrant: {
          id: registrant.id,
          fullName: registrant.fullName,
          username: derivedUsername,
          email: registrant.email,
          phone: registrant.phone,
          demoExpiresAt: registrant.demoExpiresAt ?? expiresAt,
          demoAuthMethod: 'GOOGLE',
          durationDays,
        },
      });
    } catch (err) {
      console.error('[demo-register-google] error:', err instanceof Error ? err.message : String(err));
      return res.status(500).json({ error: 'Gagal memproses pendaftaran demo via Google.' });
    }
  });

  // 1-Click / Registered Demo Launch (Supports Preset Demo Data OR Custom Blank Workspace, 7-day trial, and Master Admin bypass)
  app.post('/api/auth/demo-instant', (req, res) => {
    clearBetterAuthCookies(res);
    const bearerSession = extractSessionFromRequest(req);
    const isMasterAdminBypass = bearerSession?.role === 'MASTER_ADMIN';

    const effectiveMode = systemDemoConfig.globalDemoMode ?? systemDemoConfig.demoMode ?? 'PUBLIC_INSTANT';
    if (effectiveMode !== 'PUBLIC_INSTANT' && !isMasterAdminBypass) {
      return res.status(403).json({
        error: 'Mode Demo Instan sedang ditutup oleh admin. Silakan jadwalkan demo melalui formulir.',
      });
    }

    const vertical = String(req.body?.vertical || 'WARUNG_SEMBAKO') as BusinessVertical;
    if (systemDemoConfig.demoVisibility?.[vertical] === false && !isMasterAdminBypass) {
      return res.status(403).json({
        error: `Demo untuk kategori ${vertical} sedang dinonaktifkan oleh Master Admin.`,
      });
    }

    const demoStyle: 'PRESET_DATA' | 'CUSTOM_BLANK' =
      req.body?.demoStyle === 'CUSTOM_BLANK' ? 'CUSTOM_BLANK' : 'PRESET_DATA';
    const customBusinessName =
      typeof req.body?.customBusinessName === 'string' ? req.body.customBusinessName.trim().slice(0, 120) : '';
    const initialCapitalRaw =
      typeof req.body?.initialCapital === 'string' || typeof req.body?.initialCapital === 'number'
        ? String(req.body.initialCapital).replace(/[^\d.]/g, '') || '0'
        : '0';

    const isMobileApk = req.body?.source === 'mobile_apk';
    const rawTrialToken =
      typeof req.body?.trialAuthToken === 'string' ? req.body.trialAuthToken.trim() : '';
    const verifiedTrial = verifyDemoTrialAuthToken(rawTrialToken);

    let registeredTrialCustomer: ManagedCustomerAccount | null | undefined;
    if (verifiedTrial) {
      registeredTrialCustomer = tenantDb.findCustomerById(verifiedTrial.customerId);
    } else if (
      bearerSession &&
      bearerSession.role === 'CUSTOMER' &&
      bearerSession.accountScope === 'DEMO' &&
      (bearerSession.ownerAccountId.startsWith('cust-demo-reg-') ||
        bearerSession.ownerAccountId.startsWith('cust-demo-apv-'))
    ) {
      registeredTrialCustomer = tenantDb.findCustomerById(bearerSession.ownerAccountId);
    }

    const registrationRequired = !isMasterAdminBypass && (isMobileApk || systemDemoConfig.requireRegistrationForDemo);
    if (registrationRequired || demoStyle === 'CUSTOM_BLANK') {
      if (!isMasterAdminBypass && !registeredTrialCustomer) {
        return res.status(403).json({
          error: 'Daftar akun uji coba 7 hari terlebih dahulu (via Google atau Username & Sandi) sebelum masuk ruang demo.',
          requiresRegistration: true,
        });
      }
      if (registeredTrialCustomer && isDemoTrialExpired(registeredTrialCustomer)) {
        return res.status(403).json({
          error:
            'Masa uji coba 7 hari akun demo Anda telah habis. Silakan pilih dan beli paket langganan untuk melanjutkan.',
          trialExpired: true,
          expiresAt: registeredTrialCustomer.demoExpiresAt,
        });
      }
    }

    const demoCust = tenantDb
      .listCustomers('DEMO')
      .find(
        (c) =>
          c.demoVertical === vertical &&
          !c.id.startsWith('cust-demo-apv-') &&
          !c.id.startsWith('cust-demo-reg-')
      );
    if (!demoCust) {
      return res.status(404).json({ error: `Akun demo untuk kategori ${vertical} tidak ditemukan.` });
    }

    const requestedPlan = normalizeSubscriptionPlanCode(
      (req.body?.selectedPlan === 'LITE' ||
      req.body?.selectedPlan === 'BASIC' ||
      req.body?.selectedPlan === 'PRO' ||
      req.body?.selectedPlan === 'EXPERT'
        ? req.body.selectedPlan
        : demoCust.subscriptionPlan ?? 'PRO') as SubscriptionPlanCode
    );

    const requestedAddOns: AddOnModuleCode[] = Array.isArray(req.body?.selectedAddOns)
      ? (req.body.selectedAddOns as AddOnModuleCode[]).filter((code) =>
          (ALL_ADDONS_ENUM as readonly string[]).includes(code)
        )
      : demoCust.activeAddOns ?? [];

    const requestedWaTier: '1000' | '10000' | undefined =
      req.body?.waFonnteQuotaTier === '10000'
        ? '10000'
        : req.body?.waFonnteQuotaTier === '1000'
          ? '1000'
          : undefined;

    const effectiveLegacyModules = deriveLegacyModulesFromHybrid(requestedPlan, requestedAddOns);

    // Branch A: Registered 7-day Demo User chooses CUSTOM_BLANK (build their own business from scratch, 0 dummy products)
    if (registeredTrialCustomer && demoStyle === 'CUSTOM_BLANK') {
      const bizName = customBusinessName || `Usaha ${registeredTrialCustomer.fullName}`;
      const nowIso = new Date().toISOString();
      const provisioned = provisionOnboardedCustomer({
        invoice: {
          id: `inv-trial-${Date.now().toString(36)}`,
          invoiceNumber: `TRIAL-${Date.now().toString(36).toUpperCase()}`,
          customerEmail: registeredTrialCustomer.email,
          billingCycle: 'MONTHLY',
          planCode: requestedPlan,
          selectedAddOns: requestedAddOns,
          selectedModules: effectiveLegacyModules,
          subtotalAmount: '0.0000',
          dppNilaiLain: '0.0000',
          ppnAmount: '0.0000',
          grandTotal: '0.0000',
          paymentMethod: 'QRIS_DYNAMIC',
          paymentStatus: 'VERIFIED_PAID',
          gatewayRefId: null,
          paidAt: nowIso,
          createdAt: nowIso,
        },
        fullName: registeredTrialCustomer.fullName,
        email: registeredTrialCustomer.email,
        username: registeredTrialCustomer.username,
        accountScope: 'REAL',
        passwordDemo: '••••••••',
        phone: registeredTrialCustomer.phone || '',
        businessName: bizName,
        vertical,
        taxEntity: 'WP_OP',
        isPkp: false,
        npwp16: '',
        nitku22: '',
        address: '',
        receiptFooter: 'Terima kasih telah berbelanja!',
        thermalPaperWidth: '58mm',
        autoPrintQrOrders: false,
        tableCount: vertical === 'RESTORAN' || vertical === 'KEDAI_MAKAN' ? 6 : 0,
        initialCapital: initialCapitalRaw,
        menuDrafts: [],
        customFields: [],
        waFonnteQuotaTier: requestedWaTier ?? '1000',
      });

      const customTenantId = `demo-custom-${registeredTrialCustomer.id.slice(-6)}-${Date.now().toString(36).slice(-4)}`;
      const customWorkspace = enforceWorkspacePlanEntitlements({
        ...provisioned.workspace,
        tenant: {
          ...provisioned.workspace.tenant,
          id: customTenantId,
          ownerAccountId: registeredTrialCustomer.id,
          accountScope: 'DEMO',
          subscriptionPlan: requestedPlan,
          activeAddOns: requestedAddOns,
          activeModules: effectiveLegacyModules,
        },
      });

      const updatedTrial: ManagedCustomerAccount = {
        ...registeredTrialCustomer,
        demoVertical: vertical,
        demoStyle: 'CUSTOM_BLANK',
        subscriptionPlan: requestedPlan,
        activeAddOns: requestedAddOns,
        activeModules: effectiveLegacyModules,
        primaryTenantId: customTenantId,
        tenantIds: Array.from(new Set([customTenantId, ...registeredTrialCustomer.tenantIds])),
      };
      tenantDb.upsertCustomer(updatedTrial);
      tenantDb.saveWorkspace('DEMO', updatedTrial.id, customWorkspace);
      void syncTenantWorkspaceToPostgres({
        email: updatedTrial.email,
        customer: updatedTrial,
        workspace: customWorkspace,
      }).catch(() => {});

      const token = signSessionToken({
        role: 'CUSTOMER',
        accountScope: 'DEMO',
        ownerAccountId: updatedTrial.id,
        email: updatedTrial.email,
        allowedTenantIds: updatedTrial.tenantIds,
        issuedAt: Date.now(),
      });
      return res.status(200).json({
        authenticated: true,
        role: 'CUSTOMER',
        accountScope: 'DEMO',
        token,
        customer: sanitizeCustomerForApi(updatedTrial),
        workspaces: [customWorkspace],
      });
    }

    const baseWorkspaces = tenantDb.listWorkspacesForOwner('DEMO', demoCust.id);
    const configuredWorkspaces: TenantWorkspaceData[] = baseWorkspaces.map((w) => {
      const nextTier = requestedWaTier ?? w.tenant.settings?.waFonnteQuotaTier ?? '1000';
      const nextMonthlyLimit = requestedWaTier
        ? requestedWaTier === '10000'
          ? 10000
          : 1000
        : (w.tenant.settings?.waFonnteMonthlyLimit ?? (nextTier === '10000' ? 10000 : 1000));
      return enforceWorkspacePlanEntitlements({
        ...w,
        tenant: {
          ...w.tenant,
          subscriptionPlan: requestedPlan,
          activeAddOns: requestedAddOns,
          activeModules: effectiveLegacyModules,
          settings: {
            ...w.tenant.settings,
            waFonnteQuotaTier: nextTier,
            waFonnteMonthlyLimit: nextMonthlyLimit,
          },
        },
      });
    });

    // Branch B: Registered 7-day Demo User chooses PRESET_DATA (pre-seeded vertical data cloned into their personal 7-day account)
    if (registeredTrialCustomer && configuredWorkspaces.length > 0) {
      const clonedTenantId = `demo-usr-${registeredTrialCustomer.id.slice(-6)}-${vertical.toLowerCase().slice(0, 6)}`;
      const primaryConfigured: TenantWorkspaceData = {
        ...configuredWorkspaces[0],
        tenant: {
          ...configuredWorkspaces[0].tenant,
          id: clonedTenantId,
          ownerAccountId: registeredTrialCustomer.id,
          accountScope: 'DEMO',
        },
      };
      const updatedTrial: ManagedCustomerAccount = {
        ...registeredTrialCustomer,
        demoVertical: vertical,
        demoStyle: 'PRESET_DATA',
        subscriptionPlan: requestedPlan,
        activeAddOns: requestedAddOns,
        activeModules: effectiveLegacyModules,
        primaryTenantId: clonedTenantId,
        tenantIds: Array.from(new Set([clonedTenantId, ...registeredTrialCustomer.tenantIds])),
      };
      tenantDb.upsertCustomer(updatedTrial);
      tenantDb.saveWorkspace('DEMO', updatedTrial.id, primaryConfigured);
      void syncTenantWorkspaceToPostgres({
        email: updatedTrial.email,
        customer: updatedTrial,
        workspace: primaryConfigured,
      }).catch(() => {});

      const token = signSessionToken({
        role: 'CUSTOMER',
        accountScope: 'DEMO',
        ownerAccountId: updatedTrial.id,
        email: updatedTrial.email,
        allowedTenantIds: updatedTrial.tenantIds,
        issuedAt: Date.now(),
      });
      return res.status(200).json({
        authenticated: true,
        role: 'CUSTOMER',
        accountScope: 'DEMO',
        token,
        customer: sanitizeCustomerForApi(updatedTrial),
        workspaces: [primaryConfigured],
      });
    }

    // Branch C: Master Admin direct bypass OR public un-gated demo (only if Master Admin toggled requireRegistrationForDemo = false)
    const configuredCustomer: ManagedCustomerAccount = {
      ...demoCust,
      subscriptionPlan: requestedPlan,
      activeAddOns: requestedAddOns,
      activeModules: effectiveLegacyModules,
    };
    tenantDb.upsertCustomer(configuredCustomer);
    for (const cw of configuredWorkspaces) {
      tenantDb.saveWorkspace('DEMO', demoCust.id, cw);
    }

    const token = signSessionToken({
      role: 'CUSTOMER',
      accountScope: 'DEMO',
      ownerAccountId: configuredCustomer.id,
      email: configuredCustomer.email,
      allowedTenantIds: configuredCustomer.tenantIds,
      issuedAt: Date.now(),
    });
    return res.status(200).json({
      authenticated: true,
      role: 'CUSTOMER',
      accountScope: 'DEMO',
      token,
      customer: sanitizeCustomerForApi(configuredCustomer),
      workspaces: configuredWorkspaces,
    });
  });

  // Master Admin: List Registered 7-Day Demo User Accounts
  app.get('/api/master/demo-accounts', (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session || session.role !== 'MASTER_ADMIN') {
      return res.status(403).json({ error: 'Hanya Master Admin yang dapat melihat daftar akun demo.' });
    }
    const allDemo = tenantDb.listCustomers('DEMO');
    const registeredUsers = allDemo
      .filter((c) => c.id.startsWith('cust-demo-reg-') || c.id.startsWith('cust-demo-apv-'))
      .map((c) => {
        const sanitized = sanitizeCustomerForApi(c);
        const ws = tenantDb.listWorkspacesForOwner('DEMO', c.id);
        return {
          ...sanitized,
          businessName: ws[0]?.tenant.name || (c.demoVertical ? c.demoVertical.replace(/_/g, ' ') : 'Belum pilih usaha'),
          isExpired: isDemoTrialExpired(c),
        };
      });
    return res.status(200).json({ accounts: registeredUsers });
  });

  // Master Admin: Extend a Demo User's Trial Period (+7 days default)
  app.post('/api/master/demo-accounts/:id/extend', (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session || session.role !== 'MASTER_ADMIN') {
      return res.status(403).json({ error: 'Hanya Master Admin yang dapat memperpanjang masa uji coba.' });
    }
    const cust = tenantDb.findCustomerById(req.params.id);
    if (!cust || (cust.accountScope !== 'DEMO' && !cust.isDemoAccount)) {
      return res.status(404).json({ error: 'Akun demo tidak ditemukan.' });
    }
    const extraDays = Math.max(1, Math.min(30, Number(req.body?.days || 7)));
    const baseMs =
      cust.demoExpiresAt && Date.parse(cust.demoExpiresAt) > Date.now()
        ? Date.parse(cust.demoExpiresAt)
        : Date.now();
    const nextExpiry = computeNewTrialExpiryIso(extraDays, baseMs);
    const updated: ManagedCustomerAccount = {
      ...cust,
      status: 'TRIAL',
      demoExpiresAt: nextExpiry,
      validUntil: nextExpiry,
    };
    tenantDb.upsertCustomer(updated);
    return res.status(200).json({
      ok: true,
      customer: sanitizeCustomerForApi(updated),
      demoExpiresAt: nextExpiry,
    });
  });

  // Master Admin: Direct 1-Click Preview / Impersonate any Demo Account without registering
  app.post('/api/master/demo-accounts/:id/impersonate', (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session || session.role !== 'MASTER_ADMIN') {
      return res.status(403).json({ error: 'Hanya Master Admin yang dapat membuka preview akun demo.' });
    }
    const cust = tenantDb.findCustomerById(req.params.id);
    if (!cust || (cust.accountScope !== 'DEMO' && !cust.isDemoAccount)) {
      return res.status(404).json({ error: 'Akun demo tidak ditemukan.' });
    }
    const workspaces = tenantDb.listWorkspacesForOwner('DEMO', cust.id);
    if (workspaces.length === 0) {
      return res.status(400).json({ error: 'Pengguna demo ini belum memilih jenis usaha/workspace.' });
    }
    const token = signSessionToken({
      role: 'CUSTOMER',
      accountScope: 'DEMO',
      ownerAccountId: cust.id,
      email: cust.email,
      allowedTenantIds: cust.tenantIds,
      issuedAt: Date.now(),
    });
    return res.status(200).json({
      authenticated: true,
      role: 'CUSTOMER',
      accountScope: 'DEMO',
      token,
      customer: sanitizeCustomerForApi(cust),
      workspaces,
    });
  });

  // Magic Link Entry for Approved Demo Appointment
  app.get('/api/auth/magic-demo/:magicToken', (req, res) => {
    const magicToken = String(req.params.magicToken || '');
    const hit = demoAppointmentRequests.find(
      (r) => r.status === 'APPROVED' && r.magicAccessToken === magicToken && r.approvedTenantId
    );
    if (!hit || !hit.approvedTenantId) {
      return res.status(404).json({ error: 'Link akses demo tidak ditemukan atau tidak valid.' });
    }
    if (hit.demoExpiresAt && new Date(hit.demoExpiresAt).getTime() < Date.now()) {
      return res.status(403).json({ error: 'Masa berlaku akses demo Anda telah berakhir.' });
    }
    const rec = tenantDb.findWorkspaceByTenantId(hit.approvedTenantId);
    if (!rec) {
      return res.status(404).json({ error: 'Workspace demo tidak ditemukan.' });
    }
    const customer = tenantDb.findCustomerById(rec.ownerAccountId);
    if (!customer) {
      return res.status(404).json({ error: 'Akun demo tidak ditemukan.' });
    }
    const token = signSessionToken({
      role: 'CUSTOMER',
      accountScope: 'DEMO',
      ownerAccountId: customer.id,
      email: customer.email,
      allowedTenantIds: customer.tenantIds,
      issuedAt: Date.now(),
    });
    clearBetterAuthCookies(res);
    return res.status(200).json({
      authenticated: true,
      role: 'CUSTOMER',
      accountScope: 'DEMO',
      token,
      customer: sanitizeCustomerForApi(customer),
      workspaces: [rec.workspace],
      expiresAt: hit.demoExpiresAt,
    });
  });

  // =========================================================================
  // 7. WHATSAPP GATEWAY ADD-ON (FONNTE — Rp35.000/1.000 pesan atau Rp70.000/10.000 pesan per bulan)
  //    Supports 3 modes per tenant + monthly quota monitoring + web message log file (.log / .json)
  //    - WA_ME_DIRECT (Gratis via wa.me, tanpa Add-On)
  //    - FONNTE_MASTER (Numpang WA Fonnte Master Admin — wajib ADDON_WA_FONNTE + izin Master)
  //    - FONNTE_OWN (WA Fonnte langganan sendiri — wajib ADDON_WA_FONNTE + token pribadi terenkripsi)
  // =========================================================================
  interface StoredFonnteGatewayVault {
    masterEncryptedToken: string;
    allowTenantMasterRelay: boolean;
    dailyQuotaPerTenant: number;
    masterSenderFooter: string;
    updatedAt: string;
    tenantConfigs: Record<
      string,
      {
        channelMode: 'WA_ME_DIRECT' | 'FONNTE_MASTER' | 'FONNTE_OWN';
        ownEncryptedToken: string;
        ownSenderLabel: string;
        updatedAt: string;
      }
    >;
    dailyRelayUsage: Record<string, Record<string, number>>; // YYYY-MM-DD -> tenantId -> count
    monthlyUsage: Record<string, Record<string, number>>; // YYYY-MM -> tenantId -> count
    tenantMonthlyQuotas: Record<
      string,
      {
        tier: WaFonnteQuotaTier | 'CUSTOM';
        monthlyLimit: number;
        updatedAt: string;
        updatedBy?: string;
      }
    >;
    quotaRequests: WaFonnteQuotaRequest[];
  }

  const DEFAULT_FONNTE_VAULT: StoredFonnteGatewayVault = {
    masterEncryptedToken: '',
    allowTenantMasterRelay: true,
    dailyQuotaPerTenant: 100,
    masterSenderFooter: 'via KasirAkun UMKM',
    updatedAt: new Date().toISOString(),
    tenantConfigs: {},
    dailyRelayUsage: {},
    monthlyUsage: {},
    tenantMonthlyQuotas: {},
    quotaRequests: [],
  };

  const loadedFonnteVault = loadJsonFile<Partial<StoredFonnteGatewayVault>>(
    FONNTE_GATEWAY_PATH,
    DEFAULT_FONNTE_VAULT
  );
  let fonnteVault: StoredFonnteGatewayVault = {
    ...DEFAULT_FONNTE_VAULT,
    ...loadedFonnteVault,
    tenantConfigs: loadedFonnteVault.tenantConfigs ?? {},
    dailyRelayUsage: loadedFonnteVault.dailyRelayUsage ?? {},
    monthlyUsage: loadedFonnteVault.monthlyUsage ?? {},
    tenantMonthlyQuotas: loadedFonnteVault.tenantMonthlyQuotas ?? {},
    quotaRequests: Array.isArray(loadedFonnteVault.quotaRequests)
      ? loadedFonnteVault.quotaRequests
      : [],
  };

  let waFonnteMessageLogs: WaFonnteMessageLogEntry[] = loadJsonFile<WaFonnteMessageLogEntry[]>(
    WA_FONNTE_LOGS_JSON_PATH,
    []
  );

  const appendWaFonnteWebLog = (entry: WaFonnteMessageLogEntry): void => {
    waFonnteMessageLogs = [entry, ...waFonnteMessageLogs].slice(0, 1000);
    saveJsonFile(WA_FONNTE_LOGS_JSON_PATH, waFonnteMessageLogs);
    try {
      fs.mkdirSync(path.dirname(WA_FONNTE_WEB_LOG_PATH), { recursive: true });
      const safePreview = entry.messagePreview.replace(/[\r\n]+/g, ' ').slice(0, 120);
      const logLine = `[${entry.createdAt}] tenant=${entry.tenantId} name="${entry.tenantName.replace(/"/g, "'")}" mode=${entry.gatewayMode} status=${entry.dispatchMode} to=${entry.targetPhone} quota=${entry.monthlyUsedAfter}/${entry.monthlyLimitSnapshot} ref=${entry.documentRef || '-'} msgId=${entry.providerMessageId || '-'} preview="${safePreview.replace(/"/g, "'")}"\n`;
      fs.appendFileSync(WA_FONNTE_WEB_LOG_PATH, logLine, 'utf8');
    } catch {
      // Non-fatal file log error
    }
  };

  const getTodayDateKey = () => new Date().toISOString().slice(0, 10);
  const getCurrentMonthKey = () => new Date().toISOString().slice(0, 7);

  const resolveTenantMonthlyQuota = (
    tenantId: string,
    workspace?: TenantWorkspaceData
  ): { tier: WaFonnteQuotaTier | 'CUSTOM'; monthlyLimit: number } => {
    const vaultOverride = fonnteVault.tenantMonthlyQuotas[tenantId];
    if (vaultOverride && Number.isFinite(vaultOverride.monthlyLimit) && vaultOverride.monthlyLimit > 0) {
      return {
        tier: vaultOverride.tier,
        monthlyLimit: vaultOverride.monthlyLimit,
      };
    }
    const settingsLimit = workspace?.tenant.settings?.waFonnteMonthlyLimit;
    const settingsTier = workspace?.tenant.settings?.waFonnteQuotaTier;
    if (typeof settingsLimit === 'number' && Number.isFinite(settingsLimit) && settingsLimit > 0) {
      return {
        tier: settingsTier ?? (settingsLimit >= 10000 ? '10000' : settingsLimit === 1000 ? '1000' : 'CUSTOM'),
        monthlyLimit: Math.round(settingsLimit),
      };
    }
    if (settingsTier === '10000') {
      return { tier: '10000', monthlyLimit: 10000 };
    }
    return { tier: '1000', monthlyLimit: 1000 };
  };

  const getTenantMonthlyUsed = (tenantId: string): number => {
    const monthKey = getCurrentMonthKey();
    return fonnteVault.monthlyUsage[monthKey]?.[tenantId] ?? 0;
  };

  const incrementTenantWaUsage = (tenantId: string, incrementDailyRelay: boolean): { usedToday: number; usedMonth: number } => {
    const todayKey = getTodayDateKey();
    const monthKey = getCurrentMonthKey();
    if (incrementDailyRelay) {
      if (!fonnteVault.dailyRelayUsage[todayKey]) {
        fonnteVault.dailyRelayUsage[todayKey] = {};
      }
      fonnteVault.dailyRelayUsage[todayKey][tenantId] =
        (fonnteVault.dailyRelayUsage[todayKey][tenantId] ?? 0) + 1;
    }
    if (!fonnteVault.monthlyUsage[monthKey]) {
      fonnteVault.monthlyUsage[monthKey] = {};
    }
    fonnteVault.monthlyUsage[monthKey][tenantId] =
      (fonnteVault.monthlyUsage[monthKey][tenantId] ?? 0) + 1;
    saveJsonFile(FONNTE_GATEWAY_PATH, fonnteVault);
    return {
      usedToday: fonnteVault.dailyRelayUsage[todayKey]?.[tenantId] ?? 0,
      usedMonth: fonnteVault.monthlyUsage[monthKey][tenantId],
    };
  };

  const safeDecryptVaultToken = (enc: string | undefined): string => {
    if (!enc) return '';
    try {
      return decryptLocalVaultSecret(enc).plaintext.trim();
    } catch {
      return '';
    }
  };

  const resolveMasterFonnteToken = (): { token: string; source: 'ENV' | 'VAULT' | 'NONE' } => {
    const vaultPlain = safeDecryptVaultToken(fonnteVault.masterEncryptedToken);
    if (vaultPlain && vaultPlain !== 'YOUR_FONNTE_DEVICE_TOKEN') {
      return { token: vaultPlain, source: 'VAULT' };
    }
    const envPlain = (process.env.FONNTE_TOKEN || '').trim();
    if (envPlain && envPlain !== 'YOUR_FONNTE_DEVICE_TOKEN') {
      return { token: envPlain, source: 'ENV' };
    }
    return { token: '', source: 'NONE' };
  };

  const buildMasterFonntePublicConfig = () => {
    const resolved = resolveMasterFonnteToken();
    const todayKey = getTodayDateKey();
    const monthKey = getCurrentMonthKey();
    const todayUsageByTenant = fonnteVault.dailyRelayUsage[todayKey] ?? {};
    const monthlyUsageByTenant = fonnteVault.monthlyUsage[monthKey] ?? {};
    const totalRelayedToday = Object.values(todayUsageByTenant).reduce((acc, n) => acc + n, 0);
    const pendingQuotaRequestsCount = fonnteVault.quotaRequests.filter(
      (r) => r.status === 'PENDING'
    ).length;
    return {
      masterTokenConfigured: Boolean(resolved.token),
      masterTokenSource: resolved.source,
      masterMaskedToken: resolved.token ? maskSecretKey(resolved.token) : null,
      allowTenantMasterRelay: fonnteVault.allowTenantMasterRelay,
      dailyQuotaPerTenant: fonnteVault.dailyQuotaPerTenant,
      masterSenderFooter: fonnteVault.masterSenderFooter || 'via KasirAkun UMKM',
      updatedAt: fonnteVault.updatedAt,
      todayUsageByTenant,
      totalRelayedToday,
      monthlyUsageByTenant,
      tenantMonthlyQuotas: fonnteVault.tenantMonthlyQuotas,
      quotaRequests: fonnteVault.quotaRequests.slice(0, 100),
      pendingQuotaRequestsCount,
    };
  };

  const buildTenantFonntePublicConfig = (
    tenantId: string,
    workspace: TenantWorkspaceData,
    hasAddOn: boolean
  ) => {
    const tenantVault = fonnteVault.tenantConfigs[tenantId];
    const ownPlain = safeDecryptVaultToken(tenantVault?.ownEncryptedToken);
    const resolvedMaster = resolveMasterFonnteToken();
    const todayKey = getTodayDateKey();
    const usedToday = fonnteVault.dailyRelayUsage[todayKey]?.[tenantId] ?? 0;
    const quota = resolveTenantMonthlyQuota(tenantId, workspace);
    const monthlyUsed = getTenantMonthlyUsed(tenantId);
    const ratio = quota.monthlyLimit > 0 ? monthlyUsed / quota.monthlyLimit : 0;
    const pendingQuotaRequest =
      fonnteVault.quotaRequests.find(
        (r) => r.tenantId === tenantId && r.status === 'PENDING'
      ) ?? null;

    const rawMode =
      tenantVault?.channelMode ??
      workspace.tenant.settings?.whatsappChannelMode ??
      (hasAddOn ? 'FONNTE_MASTER' : 'WA_ME_DIRECT');
    const channelMode = !hasAddOn && rawMode !== 'WA_ME_DIRECT' ? 'WA_ME_DIRECT' : rawMode;

    return {
      tenantId,
      channelMode,
      hasAddOn,
      hasOwnToken: Boolean(ownPlain),
      ownMaskedToken: ownPlain ? maskSecretKey(ownPlain) : null,
      ownSenderLabel: tenantVault?.ownSenderLabel || workspace.tenant.name,
      masterRelayAllowed: fonnteVault.allowTenantMasterRelay,
      masterTokenConfigured: Boolean(resolvedMaster.token),
      masterDailyQuota: fonnteVault.dailyQuotaPerTenant,
      masterUsedToday: usedToday,
      masterSenderFooter: fonnteVault.masterSenderFooter || 'via KasirAkun UMKM',
      quotaTier: quota.tier,
      monthlyQuota: quota.monthlyLimit,
      monthlyUsed,
      lowQuotaWarning: hasAddOn && ratio >= 0.8 && monthlyUsed < quota.monthlyLimit,
      quotaExhausted: hasAddOn && monthlyUsed >= quota.monthlyLimit,
      pendingQuotaRequest,
    };
  };

  // Master Admin: Get & Save Global Fonnte Gateway + Shared Relay Policy
  app.get('/api/master/fonnte-config', (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session || session.role !== 'MASTER_ADMIN') {
      return res.status(403).json({
        ok: false,
        error: 'Hanya Master Admin yang dapat mengakses konfigurasi WA Fonnte Master.',
      });
    }
    return res.status(200).json({
      ok: true,
      config: buildMasterFonntePublicConfig(),
    });
  });

  const masterFonnteConfigSchema = z.object({
    allowTenantMasterRelay: z.boolean().optional(),
    dailyQuotaPerTenant: z.number().int().min(5).max(5000).optional(),
    masterSenderFooter: z.string().trim().min(2).max(80).optional(),
    newMasterToken: z.string().trim().max(256).optional(),
    clearMasterToken: z.boolean().optional(),
  });

  app.post('/api/master/fonnte-config', (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session || session.role !== 'MASTER_ADMIN') {
      return res.status(403).json({
        ok: false,
        error: 'Hanya Master Admin yang dapat mengubah konfigurasi WA Fonnte Master.',
      });
    }
    const parsed = masterFonnteConfigSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        ok: false,
        error: 'Parameter konfigurasi Fonnte Master tidak valid.',
        details: parsed.error.flatten().fieldErrors,
      });
    }
    const data = parsed.data;
    if (typeof data.allowTenantMasterRelay === 'boolean') {
      fonnteVault.allowTenantMasterRelay = data.allowTenantMasterRelay;
    }
    if (typeof data.dailyQuotaPerTenant === 'number') {
      fonnteVault.dailyQuotaPerTenant = data.dailyQuotaPerTenant;
    }
    if (typeof data.masterSenderFooter === 'string') {
      fonnteVault.masterSenderFooter = data.masterSenderFooter;
    }
    if (data.clearMasterToken) {
      fonnteVault.masterEncryptedToken = '';
    } else if (data.newMasterToken && data.newMasterToken.length >= 6) {
      fonnteVault.masterEncryptedToken = encryptLocalVaultSecret(data.newMasterToken);
    }
    fonnteVault.updatedAt = new Date().toISOString();
    saveJsonFile(FONNTE_GATEWAY_PATH, fonnteVault);

    return res.status(200).json({
      ok: true,
      config: buildMasterFonntePublicConfig(),
    });
  });

  // Master Admin: Manage Per-Tenant Monthly Quota & Approve/Reject Tenant Quota Increase Requests
  app.get('/api/master/fonnte-quota-requests', (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session || session.role !== 'MASTER_ADMIN') {
      return res.status(403).json({ error: 'Hanya Master Admin yang dapat melihat permintaan kuota WA.' });
    }
    return res.status(200).json({
      requests: fonnteVault.quotaRequests,
      tenantMonthlyQuotas: fonnteVault.tenantMonthlyQuotas,
      monthlyUsageByTenant: fonnteVault.monthlyUsage[getCurrentMonthKey()] ?? {},
    });
  });

  const masterQuotaPatchSchema = z.object({
    tenantId: z.string().min(1),
    monthlyLimit: z.number().int().min(100).max(500000),
    requestId: z.string().optional(),
    action: z.enum(['APPROVE', 'REJECT', 'SET_LIMIT']).optional().default('SET_LIMIT'),
    adminNote: z.string().trim().max(240).optional(),
  });

  app.patch('/api/master/fonnte-quota', (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session || session.role !== 'MASTER_ADMIN') {
      return res.status(403).json({ error: 'Hanya Master Admin yang berwenang mengatur kuota WA Fonnte.' });
    }
    const parsed = masterQuotaPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Parameter penyesuaian kuota tidak valid.',
        details: parsed.error.flatten().fieldErrors,
      });
    }
    const { tenantId, monthlyLimit, requestId, action, adminNote } = parsed.data;
    const rec = tenantDb.findWorkspaceByTenantId(tenantId);
    if (!rec) {
      return res.status(404).json({ error: 'Workspace usaha tidak ditemukan.' });
    }

    const nowIso = new Date().toISOString();
    if (action !== 'REJECT') {
      const nextTier: WaFonnteQuotaTier | 'CUSTOM' =
        monthlyLimit === 1000 ? '1000' : monthlyLimit === 10000 ? '10000' : 'CUSTOM';
      fonnteVault.tenantMonthlyQuotas[tenantId] = {
        tier: nextTier,
        monthlyLimit,
        updatedAt: nowIso,
        updatedBy: session.email,
      };
      const updatedWs: TenantWorkspaceData = {
        ...rec.workspace,
        tenant: {
          ...rec.workspace.tenant,
          settings: {
            ...rec.workspace.tenant.settings,
            waFonnteQuotaTier: monthlyLimit >= 10000 ? '10000' : '1000',
            waFonnteMonthlyLimit: monthlyLimit,
          },
        },
      };
      tenantDb.saveWorkspace(rec.scope, rec.ownerAccountId, updatedWs);
    }

    if (requestId) {
      fonnteVault.quotaRequests = fonnteVault.quotaRequests.map((r) =>
        r.id === requestId
          ? {
              ...r,
              status: action === 'REJECT' ? 'REJECTED' : 'APPROVED',
              adminNote: adminNote || r.adminNote,
              reviewedAt: nowIso,
              reviewedBy: session.email,
            }
          : r
      );
    }

    fonnteVault.updatedAt = nowIso;
    saveJsonFile(FONNTE_GATEWAY_PATH, fonnteVault);

    return res.status(200).json({
      ok: true,
      config: buildMasterFonntePublicConfig(),
    });
  });

  // Tenant: Get & Save Channel Preference (wa.me vs Master Relay vs Own Fonnte Token)
  app.get('/api/tenant/fonnte-config', (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session) {
      return res.status(401).json({ ok: false, error: 'Autentikasi diperlukan.' });
    }
    const tenantId = String(req.query.tenantId || '').trim();
    if (!tenantId) {
      return res.status(400).json({ ok: false, error: 'Parameter tenantId wajib diisi.' });
    }
    const record = tenantDb.findWorkspaceByTenantId(tenantId);
    if (!record) {
      return res.status(404).json({ ok: false, error: 'Workspace usaha tidak ditemukan.' });
    }
    if (!assertTenantAccess(session, tenantId, record.scope)) {
      return res.status(403).json({ ok: false, error: 'Akses ditolak untuk usaha ini.' });
    }

    const hasAddOn =
      session.role === 'MASTER_ADMIN' ||
      tenantHasAddOn(record.workspace.tenant, 'ADDON_WA_FONNTE');

    return res.status(200).json({
      ok: true,
      config: buildTenantFonntePublicConfig(tenantId, record.workspace, hasAddOn),
    });
  });

  const tenantFonnteConfigSchema = z.object({
    tenantId: z.string().min(1),
    channelMode: z.enum(['WA_ME_DIRECT', 'FONNTE_MASTER', 'FONNTE_OWN']),
    newOwnToken: z.string().trim().max(256).optional(),
    clearOwnToken: z.boolean().optional(),
    ownSenderLabel: z.string().trim().max(80).optional(),
    demoAddOnActivated: z.boolean().optional(),
  });

  app.post('/api/tenant/fonnte-config', async (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session) {
      return res.status(401).json({ ok: false, error: 'Autentikasi diperlukan.' });
    }
    const parsed = tenantFonnteConfigSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        ok: false,
        error: 'Konfigurasi saluran WhatsApp tidak valid.',
        details: parsed.error.flatten().fieldErrors,
      });
    }
    const { tenantId, channelMode, newOwnToken, clearOwnToken, ownSenderLabel, demoAddOnActivated } =
      parsed.data;
    const record = tenantDb.findWorkspaceByTenantId(tenantId);
    if (!record) {
      return res.status(404).json({ ok: false, error: 'Workspace usaha tidak ditemukan.' });
    }
    if (!assertTenantAccess(session, tenantId, record.scope)) {
      return res.status(403).json({ ok: false, error: 'Akses ditolak untuk usaha ini.' });
    }
    if (session.role === 'STAFF') {
      return res.status(403).json({
        ok: false,
        error: 'Hanya pemilik usaha atau Master Admin yang dapat mengubah saluran WA Gateway.',
      });
    }

    const demoOverride = record.scope === 'DEMO' && demoAddOnActivated === true;
    const hasAddOn =
      session.role === 'MASTER_ADMIN' ||
      demoOverride ||
      tenantHasAddOn(record.workspace.tenant, 'ADDON_WA_FONNTE');

    if (channelMode !== 'WA_ME_DIRECT' && !hasAddOn) {
      return res.status(403).json({
        ok: false,
        error:
          'Untuk memakai WA Fonnte Master maupun WA Fonnte langganan sendiri, aktifkan Add-On WA Otomatis (Rp35.000/bulan untuk 1.000 pesan atau Rp70.000/bulan untuk 10.000 pesan) terlebih dahulu.',
        requiredAddOn: 'ADDON_WA_FONNTE',
      });
    }

    if (channelMode === 'FONNTE_MASTER' && !fonnteVault.allowTenantMasterRelay) {
      return res.status(403).json({
        ok: false,
        error:
          'Master Admin sedang menonaktifkan fitur numpang WA Fonnte Master. Gunakan WA Fonnte langganan sendiri atau wa.me.',
      });
    }

    const existing = fonnteVault.tenantConfigs[tenantId] ?? {
      channelMode: 'WA_ME_DIRECT' as const,
      ownEncryptedToken: '',
      ownSenderLabel: record.workspace.tenant.name,
      updatedAt: new Date().toISOString(),
    };

    let nextOwnEncrypted = existing.ownEncryptedToken;
    if (clearOwnToken) {
      nextOwnEncrypted = '';
    } else if (newOwnToken && newOwnToken.length >= 6) {
      nextOwnEncrypted = encryptLocalVaultSecret(newOwnToken);
    }

    fonnteVault.tenantConfigs[tenantId] = {
      channelMode,
      ownEncryptedToken: nextOwnEncrypted,
      ownSenderLabel: ownSenderLabel?.trim() || existing.ownSenderLabel || record.workspace.tenant.name,
      updatedAt: new Date().toISOString(),
    };
    saveJsonFile(FONNTE_GATEWAY_PATH, fonnteVault);

    const updatedWs = {
      ...record.workspace,
      tenant: {
        ...record.workspace.tenant,
        settings: {
          ...record.workspace.tenant.settings,
          whatsappChannelMode: channelMode,
        },
      },
    };
    tenantDb.saveWorkspace(record.scope, record.ownerAccountId, updatedWs);

    return res.status(200).json({
      ok: true,
      config: buildTenantFonntePublicConfig(tenantId, updatedWs, hasAddOn),
    });
  });

  // Tenant: Request Extra Monthly WA Fonnte Quota from Master Admin
  const requestQuotaSchema = z.object({
    tenantId: z.string().min(1),
    requestedLimit: z.number().int().min(1500).max(500000),
    reason: z.string().trim().min(5).max(300),
  });

  app.post('/api/whatsapp/fonnte/request-quota', (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session) {
      return res.status(401).json({ ok: false, error: 'Autentikasi diperlukan.' });
    }
    const parsed = requestQuotaSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        ok: false,
        error: 'Jumlah kuota atau alasan pengajuan tidak valid (min. 1.500 pesan).',
        details: parsed.error.flatten().fieldErrors,
      });
    }
    const { tenantId, requestedLimit, reason } = parsed.data;
    const record = tenantDb.findWorkspaceByTenantId(tenantId);
    if (!record) {
      return res.status(404).json({ ok: false, error: 'Workspace usaha tidak ditemukan.' });
    }
    if (!assertTenantAccess(session, tenantId, record.scope)) {
      return res.status(403).json({ ok: false, error: 'Akses ditolak untuk usaha ini.' });
    }

    const currentQuota = resolveTenantMonthlyQuota(tenantId, record.workspace);
    const reqEntry: WaFonnteQuotaRequest = {
      id: `fqr-${Date.now().toString(36)}`,
      tenantId,
      tenantName: record.workspace.tenant.name,
      ownerEmail: session.email,
      currentLimit: currentQuota.monthlyLimit,
      requestedLimit,
      reason,
      status: 'PENDING',
      createdAt: new Date().toISOString(),
    };
    fonnteVault.quotaRequests = [
      reqEntry,
      ...fonnteVault.quotaRequests.filter((r) => !(r.tenantId === tenantId && r.status === 'PENDING')),
    ].slice(0, 200);
    saveJsonFile(FONNTE_GATEWAY_PATH, fonnteVault);

    return res.status(201).json({
      ok: true,
      request: reqEntry,
    });
  });

  // Tenant & Master Admin: View & Download Persistent Web Message Logs (.log / .json)
  app.get('/api/whatsapp/fonnte/logs', (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session) {
      return res.status(401).json({ ok: false, error: 'Autentikasi diperlukan.' });
    }
    const tenantId = String(req.query.tenantId || '').trim();
    if (!tenantId && session.role !== 'MASTER_ADMIN') {
      return res.status(400).json({ ok: false, error: 'Parameter tenantId wajib diisi.' });
    }
    if (tenantId) {
      const record = tenantDb.findWorkspaceByTenantId(tenantId);
      if (!record || !assertTenantAccess(session, tenantId, record.scope)) {
        return res.status(403).json({ ok: false, error: 'Akses ditolak untuk log usaha ini.' });
      }
    }
    const filtered = tenantId
      ? waFonnteMessageLogs.filter((l) => l.tenantId === tenantId)
      : waFonnteMessageLogs;
    return res.status(200).json({
      ok: true,
      logs: filtered.slice(0, 200),
      totalCount: filtered.length,
    });
  });

  app.get('/api/whatsapp/fonnte/logs/download', (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session) {
      return res.status(401).json({ ok: false, error: 'Autentikasi diperlukan.' });
    }
    const tenantId = String(req.query.tenantId || '').trim();
    const format = String(req.query.format || 'log').toLowerCase() === 'json' ? 'json' : 'log';
    if (!tenantId && session.role !== 'MASTER_ADMIN') {
      return res.status(400).json({ ok: false, error: 'Parameter tenantId wajib diisi.' });
    }
    if (tenantId) {
      const record = tenantDb.findWorkspaceByTenantId(tenantId);
      if (!record || !assertTenantAccess(session, tenantId, record.scope)) {
        return res.status(403).json({ ok: false, error: 'Akses ditolak untuk unduh log usaha ini.' });
      }
    }
    const filtered = tenantId
      ? waFonnteMessageLogs.filter((l) => l.tenantId === tenantId)
      : waFonnteMessageLogs;

    if (format === 'json') {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="wa-fonnte-web-${tenantId || 'all'}.json"`
      );
      return res.status(200).send(JSON.stringify(filtered, null, 2));
    }

    const lines =
      filtered.length > 0
        ? filtered
            .map(
              (entry) =>
                `[${entry.createdAt}] tenant=${entry.tenantId} name="${entry.tenantName.replace(/"/g, "'")}" mode=${entry.gatewayMode} status=${entry.dispatchMode} to=${entry.targetPhone} quota=${entry.monthlyUsedAfter}/${entry.monthlyLimitSnapshot} ref=${entry.documentRef || '-'} msgId=${entry.providerMessageId || '-'} detail="${entry.detail.replace(/"/g, "'")}" preview="${entry.messagePreview.replace(/[\r\n]+/g, ' ').slice(0, 120).replace(/"/g, "'")}"`
            )
            .join('\n')
        : `# Belum ada log pengiriman pesan WA Fonnte web untuk ${tenantId || 'semua usaha'}.\n`;

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="wa-fonnte-web-${tenantId || 'all'}.log"`
    );
    return res.status(200).send(lines);
  });

  const fonnteSendSchema = z.object({
    tenantId: z.string().min(1),
    targetPhone: z.string().min(8).max(24),
    message: z.string().min(4).max(4000),
    documentType: z.string().max(40).optional(),
    documentRef: z.string().max(120).optional(),
    referenceNo: z.string().max(120).optional(),
    preferredGateway: z.enum(['FONNTE_MASTER', 'FONNTE_OWN']).optional(),
    demoAddOnActivated: z.boolean().optional(),
  });

  app.post('/api/whatsapp/fonnte/send', async (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session) {
      return res.status(401).json({ ok: false, error: 'Autentikasi diperlukan untuk mengirim pesan WhatsApp.' });
    }
    if (isWhatsAppAutoFrozen(tenantDb.getPlatformModuleConfig().frozenAddOnCodes)) {
      return res.status(403).json({
        ok: false,
        error:
          'Modul WhatsApp Otomatis sedang dibekukan sementara. Gunakan fitur Unduh & Bagikan PDF ke WhatsApp pelanggan.',
      });
    }
    const parsed = fonnteSendSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        ok: false,
        error: 'Nomor WhatsApp dan isi pesan tidak valid.',
        details: parsed.error.flatten().fieldErrors,
      });
    }

    const {
      tenantId,
      targetPhone,
      message,
      documentType,
      documentRef,
      referenceNo,
      preferredGateway,
      demoAddOnActivated,
    } = parsed.data;
    const effectiveRef = referenceNo ?? documentRef ?? null;
    const record = tenantDb.findWorkspaceByTenantId(tenantId);
    if (!record) {
      return res.status(404).json({ ok: false, error: 'Workspace usaha tidak ditemukan.' });
    }
    if (!assertTenantAccess(session, tenantId, record.scope)) {
      return res.status(403).json({ ok: false, error: 'Akses ditolak untuk usaha ini.' });
    }

    const demoOverride = record.scope === 'DEMO' && demoAddOnActivated === true;
    if (
      session.role !== 'MASTER_ADMIN' &&
      !demoOverride &&
      !tenantHasAddOn(record.workspace.tenant, 'ADDON_WA_FONNTE')
    ) {
      return res.status(403).json({
        ok: false,
        error:
          'Fitur kirim rincian transaksi via WA Fonnte memerlukan Add-On WA Otomatis (Rp35.000/bulan untuk 1.000 pesan atau Rp70.000/bulan untuk 10.000 pesan).',
        requiredAddOn: 'ADDON_WA_FONNTE',
      });
    }

    const tenantVault = fonnteVault.tenantConfigs[tenantId];
    const configuredMode =
      preferredGateway ??
      (tenantVault?.channelMode === 'FONNTE_OWN'
        ? 'FONNTE_OWN'
        : record.workspace.tenant.settings?.whatsappChannelMode === 'FONNTE_OWN'
        ? 'FONNTE_OWN'
        : 'FONNTE_MASTER');

    const digits = targetPhone.replace(/\D+/g, '');
    const normalizedPhone = digits.startsWith('0')
      ? `62${digits.slice(1)}`
      : digits.startsWith('62')
      ? digits
      : `62${digits}`;

    const quota = resolveTenantMonthlyQuota(tenantId, record.workspace);
    const currentMonthlyUsed = getTenantMonthlyUsed(tenantId);

    if (currentMonthlyUsed >= quota.monthlyLimit && session.role !== 'MASTER_ADMIN') {
      const blockedReason = `Kuota pesan WA Fonnte bulan ini telah habis (${currentMonthlyUsed}/${quota.monthlyLimit} pesan). Ajukan tambah limit ke Master Admin atau upgrade ke paket 10.000 pesan/bulan (Rp70rb).`;
      appendWaFonnteWebLog({
        id: `walog-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        tenantId,
        tenantName: record.workspace.tenant.name,
        targetPhone: normalizedPhone,
        gatewayMode: configuredMode,
        dispatchMode: 'QUOTA_BLOCKED',
        documentType,
        documentRef: effectiveRef,
        providerMessageId: null,
        messagePreview: message.trim().slice(0, 120),
        detail: blockedReason,
        monthlyUsedAfter: currentMonthlyUsed,
        monthlyLimitSnapshot: quota.monthlyLimit,
        createdAt: new Date().toISOString(),
      });
      return res.status(429).json({
        ok: false,
        error: blockedReason,
        monthlyUsed: currentMonthlyUsed,
        monthlyQuota: quota.monthlyLimit,
      });
    }

    let activeToken = '';
    let outboundMessage = message.trim();
    const todayKey = getTodayDateKey();

    if (configuredMode === 'FONNTE_OWN') {
      activeToken = safeDecryptVaultToken(tenantVault?.ownEncryptedToken);
      if (!activeToken) {
        return res.status(400).json({
          ok: false,
          error:
            'Token WA Fonnte langganan sendiri belum diisi. Masukkan token device Fonnte Anda di Pengaturan Usaha -> Pembayaran & WhatsApp, atau beralih ke Numpang WA Fonnte Master.',
        });
      }
    } else {
      if (!fonnteVault.allowTenantMasterRelay && session.role !== 'MASTER_ADMIN') {
        return res.status(403).json({
          ok: false,
          error:
            'Layanan numpang WA Fonnte Master Admin sedang dinonaktifkan oleh Master Admin. Silakan gunakan token Fonnte sendiri atau wa.me.',
        });
      }
      const usedToday = fonnteVault.dailyRelayUsage[todayKey]?.[tenantId] ?? 0;
      if (usedToday >= fonnteVault.dailyQuotaPerTenant && session.role !== 'MASTER_ADMIN') {
        return res.status(429).json({
          ok: false,
          error: `Batas kuota harian numpang WA Fonnte Master (${fonnteVault.dailyQuotaPerTenant} pesan/hari) telah tercapai. Gunakan WA Fonnte sendiri atau coba lagi besok.`,
        });
      }
      activeToken = resolveMasterFonnteToken().token;
      outboundMessage = formatMasterRelayMessage({
        message: outboundMessage,
        tenantName: record.workspace.tenant.name,
        senderFooter: fonnteVault.masterSenderFooter,
      });
    }

    const hasLiveToken = Boolean(activeToken && activeToken !== 'YOUR_FONNTE_DEVICE_TOKEN');

    if (hasLiveToken) {
      try {
        const form = new URLSearchParams();
        form.set('target', normalizedPhone);
        form.set('message', outboundMessage);
        form.set('countryCode', process.env.FONNTE_COUNTRY_CODE || '62');

        const apiResp = await fetch('https://api.fonnte.com/send', {
          method: 'POST',
          headers: {
            Authorization: activeToken,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: form.toString(),
        });
        const apiJson = (await apiResp.json().catch(() => ({}))) as {
          status?: boolean;
          reason?: string;
          id?: string[];
        };
        if (!apiResp.ok || apiJson.status === false) {
          const failReason =
            apiJson.reason || 'Fonnte API menolak pengiriman pesan. Periksa status perangkat Fonnte.';
          appendWaFonnteWebLog({
            id: `walog-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
            tenantId,
            tenantName: record.workspace.tenant.name,
            targetPhone: normalizedPhone,
            gatewayMode: configuredMode,
            dispatchMode: 'FAILED',
            documentType,
            documentRef: effectiveRef,
            providerMessageId: null,
            messagePreview: outboundMessage.slice(0, 120),
            detail: failReason,
            monthlyUsedAfter: currentMonthlyUsed,
            monthlyLimitSnapshot: quota.monthlyLimit,
            createdAt: new Date().toISOString(),
          });
          return res.status(502).json({ ok: false, error: failReason });
        }

        const usageAfter = incrementTenantWaUsage(tenantId, configuredMode === 'FONNTE_MASTER');
        const messageId = Array.isArray(apiJson.id) ? apiJson.id[0] : `FNT-${Date.now()}`;
        const detailMsg =
          configuredMode === 'FONNTE_MASTER'
            ? 'Pesan terkirim langsung via WA Fonnte Master Admin (Shared Relay).'
            : 'Pesan terkirim langsung via WA Fonnte langganan Anda sendiri.';
        const sentAt = new Date().toISOString();

        appendWaFonnteWebLog({
          id: `walog-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
          tenantId,
          tenantName: record.workspace.tenant.name,
          targetPhone: normalizedPhone,
          gatewayMode: configuredMode,
          dispatchMode: 'LIVE_FONNTE',
          documentType,
          documentRef: effectiveRef,
          providerMessageId: messageId,
          messagePreview: outboundMessage.slice(0, 120),
          detail: detailMsg,
          monthlyUsedAfter: usageAfter.usedMonth,
          monthlyLimitSnapshot: quota.monthlyLimit,
          createdAt: sentAt,
        });

        return res.status(200).json({
          ok: true,
          dispatched: true,
          mode: 'LIVE_FONNTE',
          gatewayMode: configuredMode,
          target: normalizedPhone,
          targetPhone: normalizedPhone,
          documentRef: effectiveRef,
          providerMessageId: messageId,
          messageId,
          monthlyUsed: usageAfter.usedMonth,
          monthlyQuota: quota.monthlyLimit,
          lowQuotaWarning:
            quota.monthlyLimit > 0 && usageAfter.usedMonth / quota.monthlyLimit >= 0.8,
          detail: detailMsg,
          sentAt,
        });
      } catch {
        const netErr = 'Gagal terhubung ke gateway api.fonnte.com. Periksa koneksi server.';
        appendWaFonnteWebLog({
          id: `walog-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
          tenantId,
          tenantName: record.workspace.tenant.name,
          targetPhone: normalizedPhone,
          gatewayMode: configuredMode,
          dispatchMode: 'FAILED',
          documentType,
          documentRef: effectiveRef,
          providerMessageId: null,
          messagePreview: outboundMessage.slice(0, 120),
          detail: netErr,
          monthlyUsedAfter: currentMonthlyUsed,
          monthlyLimitSnapshot: quota.monthlyLimit,
          createdAt: new Date().toISOString(),
        });
        return res.status(502).json({ ok: false, error: netErr });
      }
    }

    const usageAfter = incrementTenantWaUsage(tenantId, configuredMode === 'FONNTE_MASTER');
    const simId = `FNT-SIM-${Date.now().toString(36).toUpperCase()}`;
    const sentAt = new Date().toISOString();
    const simDetail =
      'Mode Numpang WA Fonnte Master aktif & tercatat (Sandbox). Isi Token Device Fonnte di Konsol Master -> WA Fonnte Gateway agar pesan dikirim otomatis ke WhatsApp asli.';

    appendWaFonnteWebLog({
      id: `walog-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      tenantId,
      tenantName: record.workspace.tenant.name,
      targetPhone: normalizedPhone,
      gatewayMode: configuredMode,
      dispatchMode: 'SANDBOX_SIMULATED',
      documentType,
      documentRef: effectiveRef,
      providerMessageId: simId,
      messagePreview: outboundMessage.slice(0, 120),
      detail: simDetail,
      monthlyUsedAfter: usageAfter.usedMonth,
      monthlyLimitSnapshot: quota.monthlyLimit,
      createdAt: sentAt,
    });

    return res.status(200).json({
      ok: true,
      dispatched: true,
      mode: 'SANDBOX_SIMULATED',
      gatewayMode: configuredMode,
      target: normalizedPhone,
      targetPhone: normalizedPhone,
      documentRef: effectiveRef,
      providerMessageId: simId,
      messageId: simId,
      monthlyUsed: usageAfter.usedMonth,
      monthlyQuota: quota.monthlyLimit,
      lowQuotaWarning:
        quota.monthlyLimit > 0 && usageAfter.usedMonth / quota.monthlyLimit >= 0.8,
      sentAt,
      detail: simDetail,
      note: 'Mode Numpang WA Fonnte Master aktif & tercatat di log web.',
      waFallbackUrl: `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(outboundMessage)}`,
    });
  });

  // =========================================================================
  // 7b. PWA OFFLINE INDEXEDDB TRANSACTION IDEMPOTENT SYNC ENDPOINT
  // =========================================================================
  const offlineSyncSchema = z.object({
    tenantId: z.string().min(1),
    transactions: z
      .array(
        z.object({
          clientTxId: z.string().min(3).max(160),
          source: z.enum(['POS_CASHIER', 'QR_SELF_ORDER']).optional(),
          order: z.object({
            id: z.string().min(1),
            tenantId: z.string().min(1),
            orderNumber: z.string().min(1),
            grandTotal: z.string().min(1),
          }).passthrough(),
          inventoryMovements: z.array(z.object({ id: z.string().min(1) }).passthrough()).default([]),
          journalEntries: z.array(z.object({ id: z.string().min(1) }).passthrough()).default([]),
        })
      )
      .min(1)
      .max(100),
  });

  app.post('/api/pos/offline-sync', async (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session) {
      return res.status(401).json({
        ok: false,
        error: 'Autentikasi diperlukan untuk menyinkronkan transaksi offline.',
      });
    }
    const parsed = offlineSyncSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        ok: false,
        error: 'Payload sinkronisasi transaksi offline tidak valid.',
        details: parsed.error.flatten().fieldErrors,
      });
    }

    const { tenantId, transactions } = parsed.data;
    let record = tenantDb.findWorkspaceByTenantId(tenantId);
    // Cold-start Vercel resilience: hydrate workspace from Neon PostgreSQL if ephemeral /tmp is empty
    if (!record) {
      const hydrated = await hydrateWorkspaceFromPostgresByTenantId(tenantId);
      if (hydrated) {
        if (hydrated.customer) {
          tenantDb.upsertCustomer(hydrated.customer);
        }
        tenantDb.saveWorkspace(hydrated.scope, hydrated.ownerAccountId, hydrated.workspace);
        record = {
          scope: hydrated.scope,
          ownerAccountId: hydrated.ownerAccountId,
          workspace: hydrated.workspace,
        };
      }
    }
    if (!record) {
      return res.status(404).json({ ok: false, error: 'Workspace usaha tidak ditemukan.' });
    }
    if (!assertTenantAccess(session, tenantId, record.scope)) {
      return res.status(403).json({
        ok: false,
        error: 'Akses ditolak: Anda tidak dapat menyinkronkan transaksi untuk usaha lain.',
      });
    }

    // Strict tenant isolation: ensure every queued order belongs to this tenantId
    const validBatch: typeof transactions = [];
    const failedItems: Array<{ clientTxId: string; error: string }> = [];
    for (const item of transactions) {
      if (item.order.tenantId !== tenantId) {
        failedItems.push({
          clientTxId: item.clientTxId,
          error: 'tenantId transaksi tidak sesuai dengan workspace aktif.',
        });
      } else {
        validBatch.push(item);
      }
    }

    const skipPostgresSync = Boolean((req.body as { deferPostgresWrite?: boolean })?.deferPostgresWrite);

    const syncResult = await withTenantLock(tenantId, async () => {
      const freshRecord = tenantDb.findWorkspaceByTenantId(tenantId);
      if (!freshRecord) {
        return { notFound: true as const };
      }

      const merged = mergeOfflineTransactionsIdempotently({
        existingOrders: freshRecord.workspace.orders,
        existingMovements: freshRecord.workspace.inventoryMovements,
        existingJournals: freshRecord.workspace.journalEntries,
        incoming: validBatch.map((item) => ({
          clientTxId: item.clientTxId,
          order: item.order as unknown as typeof freshRecord.workspace.orders[number],
          inventoryMovements:
            item.inventoryMovements as unknown as typeof freshRecord.workspace.inventoryMovements,
          journalEntries:
            item.journalEntries as unknown as typeof freshRecord.workspace.journalEntries,
        })),
      });

      let committedVersion = freshRecord.workspace.tenant.workspaceVersion ?? 0;
      if (merged.syncedIds.length > 0) {
        const nextVersion = committedVersion + 1;
        committedVersion = nextVersion;
        const nextWorkspace = {
          ...freshRecord.workspace,
          tenant: {
            ...freshRecord.workspace.tenant,
            workspaceVersion: nextVersion,
          },
          orders: merged.mergedOrders,
          inventoryMovements: merged.mergedMovements,
          journalEntries: merged.mergedJournals,
        };
        const validation = validateWorkspaceAcidInvariants(nextWorkspace);
        if (!validation.valid) {
          return { invariantError: validation.errors[0] || 'Jurnal transaksi offline tidak seimbang.' };
        }
        const saved = tenantDb.saveWorkspace(
          freshRecord.scope,
          freshRecord.ownerAccountId,
          nextWorkspace,
        );
        committedVersion = saved.tenant.workspaceVersion ?? nextVersion;
        if (!skipPostgresSync) {
          const ownerCust = tenantDb.findCustomerById(freshRecord.ownerAccountId);
          await syncTenantWorkspaceOnlyToPostgres(saved, ownerCust?.email || session.email);
        }
      }

      return { merged, workspaceVersion: committedVersion };
    });

    if ('notFound' in syncResult) {
      return res.status(404).json({ ok: false, error: 'Workspace usaha tidak ditemukan.' });
    }
    if ('invariantError' in syncResult) {
      return res.status(422).json({ ok: false, error: syncResult.invariantError });
    }

    return res.status(200).json({
      ok: true,
      workspaceVersion: syncResult.workspaceVersion,
      syncedIds: syncResult.merged.syncedIds,
      duplicateIds: syncResult.merged.duplicateIds,
      failedItems,
      syncedAt: new Date().toISOString(),
    });
  });

  // =========================================================================
  // 8. MASTER ADMIN 1-CLICK DATABASE & STORAGE MIGRATION CENTER
  //    PostgreSQL (Supabase / Neon) + Storage (Supabase Storage / Cloudflare R2)
  // =========================================================================
  let infraMigrationConfig: InfraMigrationConfig = loadJsonFile<InfraMigrationConfig>(
    INFRA_CONFIG_PATH,
    DEFAULT_INFRA_MIGRATION_CONFIG
  );

  app.get('/api/master/infra/status', (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session || session.role !== 'MASTER_ADMIN') {
      return res.status(403).json({ error: 'Hanya Master Admin yang dapat mengakses pusat migrasi infrastruktur.' });
    }
    const allCustomers = tenantDb.listCustomers();
    const allWorkspaces = tenantDb.listAllWorkspaces();
    const audit = runMigrationPreflightAudit(allCustomers, allWorkspaces);
    const envSnippet = buildProductionEnvSnippet(infraMigrationConfig);
    const authStatus = getAuthConfigurationStatus();
    const hasNeonObjectStorage = isS3StorageConfigured();
    return res.status(200).json({
      ok: true,
      config: infraMigrationConfig,
      audit,
      envSnippet,
      serverEnvReady: {
        hasDatabaseUrl: authStatus.databaseConfigured,
        hasBetterAuthSecret: authStatus.betterAuthSecretConfigured,
        hasNeonObjectStorage,
        hasDoku: Boolean(
          process.env.DOKU_CLIENT_ID &&
            process.env.DOKU_SECRET_KEY &&
            !process.env.DOKU_CLIENT_ID.includes('<ISI_') &&
            !process.env.DOKU_SECRET_KEY.includes('<ISI_')
        ),
        hasFonnteToken: Boolean(process.env.FONNTE_TOKEN && process.env.FONNTE_TOKEN !== 'YOUR_FONNTE_DEVICE_TOKEN'),
      },
    });
  });

  const infraTestSchema = z.object({
    targetDbProvider: z.enum(['NEON_POSTGRES', 'SUPABASE_POSTGRES']).default('NEON_POSTGRES'),
    postgresUri: z.string().min(10).max(500),
    targetStorageProvider: z
      .enum(['NEON_OBJECT_STORAGE', 'SUPABASE_STORAGE', 'CLOUDFLARE_R2'])
      .default('NEON_OBJECT_STORAGE'),
    storageEndpointUrl: z.string().min(8).max(300),
    storageBucketName: z.string().min(3).max(63),
    storagePublicBaseUrl: z.string().max(300).optional().default(''),
  });

  app.post('/api/master/infra/test-connection', (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session || session.role !== 'MASTER_ADMIN') {
      return res.status(403).json({ error: 'Hanya Master Admin yang berwenang.' });
    }
    const parsed = infraTestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Parameter koneksi PostgreSQL / Storage belum lengkap.',
        details: parsed.error.flatten().fieldErrors,
      });
    }

    const pgCheck = validatePostgresConnectionUri(parsed.data.postgresUri);
    const storageCheck = validateStorageTargetConfig({
      provider: parsed.data.targetStorageProvider,
      endpointUrl: parsed.data.storageEndpointUrl,
      bucketName: parsed.data.storageBucketName,
      publicBaseUrl: parsed.data.storagePublicBaseUrl,
    });

    const allOk = pgCheck.valid && storageCheck.valid;
    const nowIso = new Date().toISOString();

    if (allOk) {
      infraMigrationConfig = {
        ...infraMigrationConfig,
        targetDbProvider: parsed.data.targetDbProvider,
        targetStorageProvider: parsed.data.targetStorageProvider,
        pgHostPreview: pgCheck.hostPreview,
        pgDatabaseName: pgCheck.databaseName,
        pgSslRequired: pgCheck.sslRequired,
        pgPoolerEnabled: pgCheck.poolerDetected,
        storageBucketName: storageCheck.bucketName,
        storageEndpointPreview: storageCheck.endpointPreview,
        storagePublicBaseUrl: parsed.data.storagePublicBaseUrl.trim() || storageCheck.endpointPreview,
        lastTestedAt: nowIso,
        lastTestOk: true,
        cutoverStage:
          infraMigrationConfig.cutoverStage === 'IDLE'
            ? 'PREFLIGHT_VERIFIED'
            : infraMigrationConfig.cutoverStage,
        updatedAt: nowIso,
      };
      saveJsonFile(INFRA_CONFIG_PATH, infraMigrationConfig);
    }

    const validationErrors = [
      ...(pgCheck.error ? [pgCheck.error] : []),
      ...(storageCheck.error ? [storageCheck.error] : []),
    ];

    return res.status(allOk ? 200 : 422).json({
      ok: allOk,
      errors: validationErrors,
      error: validationErrors[0],
      pgCheck,
      storageCheck,
      config: infraMigrationConfig,
      envSnippet: buildProductionEnvSnippet(infraMigrationConfig),
    });
  });

  app.get('/api/master/infra/export-sql', (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session || session.role !== 'MASTER_ADMIN') {
      return res.status(403).json({ error: 'Hanya Master Admin yang berwenang mengekspor dump SQL.' });
    }
    const targetProvider =
      req.query.provider === 'NEON_POSTGRES' ? 'NEON_POSTGRES' : infraMigrationConfig.targetDbProvider;
    const sqlText = buildPostgresMigrationSql({
      targetProvider,
      customers: tenantDb.listCustomers(),
      workspaces: tenantDb.listAllWorkspaces(),
    });
    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    res.setHeader('Content-Type', 'application/sql; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="kasirakun_${targetProvider.toLowerCase()}_${stamp}.sql"`
    );
    return res.status(200).send(sqlText);
  });

  app.post('/api/master/infra/cutover', (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session || session.role !== 'MASTER_ADMIN') {
      return res.status(403).json({ error: 'Hanya Master Admin yang berwenang.' });
    }
    const action = String(req.body?.action || 'PREPARE_DUAL_WRITE');
    const allCustomers = tenantDb.listCustomers();
    const allWorkspaces = tenantDb.listAllWorkspaces();
    const audit = runMigrationPreflightAudit(allCustomers, allWorkspaces);

    if (!audit.allDoubleEntryBalanced && action !== 'ROLLBACK') {
      return res.status(409).json({
        error: `Ditemukan ${audit.unbalancedJournalsCount} jurnal tidak seimbang. Perbaiki sebelum cutover.`,
        audit,
      });
    }

    const nowIso = new Date().toISOString();
    if (action === 'ROLLBACK') {
      infraMigrationConfig = {
        ...infraMigrationConfig,
        activeDbProvider: 'CURRENT_LOCAL_FIRESTORE',
        activeStorageProvider: 'CURRENT_LOCAL_FIRESTORE',
        cutoverStage: 'PREFLIGHT_VERIFIED',
        updatedAt: nowIso,
      };
    } else if (action === 'PREPARE_DUAL_WRITE') {
      infraMigrationConfig = {
        ...infraMigrationConfig,
        cutoverStage: 'DUAL_WRITE_READY',
        updatedAt: nowIso,
      };
    } else if (action === 'ACTIVATE_CUTOVER') {
      infraMigrationConfig = {
        ...infraMigrationConfig,
        activeDbProvider: infraMigrationConfig.targetDbProvider,
        activeStorageProvider: infraMigrationConfig.targetStorageProvider,
        cutoverStage: 'CUTOVER_ACTIVE',
        lastCutoverAt: nowIso,
        updatedAt: nowIso,
      };
    } else {
      return res.status(400).json({ error: 'Aksi cutover tidak dikenal.' });
    }

    saveJsonFile(INFRA_CONFIG_PATH, infraMigrationConfig);
    const stageMessage =
      action === 'ROLLBACK'
        ? 'Rollback 1-Klik berhasil — trafik kembali aman ke Database & Storage awal tanpa kehilangan data.'
        : action === 'PREPARE_DUAL_WRITE'
        ? 'Mode Dual-Write aktif — transaksi user tetap berjalan normal sambil disinkronkan ke target PostgreSQL.'
        : 'Cutover 1-Klik aktif — trafik produksi dialihkan secara Zero-Downtime ke PostgreSQL & Storage baru.';
    return res.status(200).json({
      ok: true,
      action,
      message: stageMessage,
      config: infraMigrationConfig,
      audit,
      envSnippet: buildProductionEnvSnippet(infraMigrationConfig),
    });
  });

  /**
   * Master Admin Auto-Sync & Server Environment Readiness Check.
   * Never accepts or returns secret values in browser UI — strictly inspects process.env on the server,
   * audits double-entry ledger balance, and generates a fresh idempotent PostgreSQL sync snapshot on disk.
   */
  app.post('/api/master/infra/auto-sync', (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session || session.role !== 'MASTER_ADMIN') {
      return res.status(403).json({ ok: false, error: 'Hanya Master Admin yang berwenang.' });
    }

    const allCustomers = tenantDb.listCustomers();
    const allWorkspaces = tenantDb.listAllWorkspaces();
    const audit = runMigrationPreflightAudit(allCustomers, allWorkspaces);

    if (!audit.allDoubleEntryBalanced) {
      return res.status(409).json({
        ok: false,
        error: `Ditemukan ${audit.unbalancedJournalsCount} jurnal belum seimbang. Sinkronisasi otomatis ditunda demi integritas pembukuan.`,
        audit,
      });
    }

    const authStatus = getAuthConfigurationStatus();
    const hasDatabaseUrl = authStatus.databaseConfigured;
    const hasBetterAuthSecret = authStatus.betterAuthSecretConfigured;
    const hasNeonObjectStorage = isS3StorageConfigured();
    const hasDoku = Boolean(
      process.env.DOKU_CLIENT_ID &&
        process.env.DOKU_SECRET_KEY &&
        !process.env.DOKU_CLIENT_ID.includes('<ISI_') &&
        !process.env.DOKU_SECRET_KEY.includes('<ISI_')
    );
    const hasFonnteToken = Boolean(
      process.env.FONNTE_TOKEN && process.env.FONNTE_TOKEN !== 'YOUR_FONNTE_DEVICE_TOKEN'
    );

    const sqlText = buildPostgresMigrationSql({
      targetProvider: infraMigrationConfig.targetDbProvider,
      customers: allCustomers,
      workspaces: allWorkspaces,
    });
    const autoSyncPath = path.join(DATA_ROOT, 'autosync-latest.sql');
    try {
      fs.mkdirSync(path.dirname(autoSyncPath), { recursive: true });
      fs.writeFileSync(autoSyncPath, sqlText, 'utf-8');
    } catch {
      // non-fatal on read-only fs
    }

    const nowIso = new Date().toISOString();
    const autoSyncStatus = hasDatabaseUrl ? 'SYNCED_READY' : 'WAITING_SERVER_ENV';
    infraMigrationConfig = {
      ...infraMigrationConfig,
      lastAutoSyncAt: nowIso,
      autoSyncStatus,
      updatedAt: nowIso,
    };
    saveJsonFile(INFRA_CONFIG_PATH, infraMigrationConfig);

    const message = hasDatabaseUrl
      ? `Sinkronisasi otomatis siap & paket SQL terbaru (${(sqlText.length / 1024).toFixed(1)} KB, ${audit.totalJournalEntries} jurnal seimbang) telah disiapkan untuk Neon PostgreSQL.`
      : `Paket sinkronisasi otomatis (${(sqlText.length / 1024).toFixed(1)} KB, ${audit.totalJournalEntries} jurnal 100% seimbang) sudah siap. Saat Anda mengisi DATABASE_URL Neon di Vercel, sistem langsung terhubung otomatis.`;

    return res.status(200).json({
      ok: true,
      autoSyncStatus,
      message,
      snapshotSizeKb: Number((sqlText.length / 1024).toFixed(1)),
      config: infraMigrationConfig,
      audit,
      serverEnvReady: {
        hasDatabaseUrl,
        hasBetterAuthSecret,
        hasNeonObjectStorage,
        hasDoku,
        hasFonnteToken,
      },
      envSnippet: buildProductionEnvSnippet(infraMigrationConfig),
    });
  });

  // Mount Multi-Provider Payments, Customer Display, Universal Webhooks & Custom WA Templates
  mountPaymentAndWaRoutes(app, {
    tenantDb,
    extractSessionFromRequest,
    DATA_ROOT,
    loadJsonFile,
    saveJsonFile,
    liveTickets,
    onMasterDokuWebhook: processMasterSubscriptionDokuWebhook,
  });

  // Mount Master Admin Encrypted Environment API & Secret Key Vault (Auto-Sync to process.env)
  envSecretsHandle = mountMasterEnvSecretsRoutes(app, {
    DATA_ROOT,
    extractSessionFromRequest,
    loadJsonFile,
    saveJsonFile,
  });

  // Mount Master Admin Account Management (Demo, Real, Master + Neon PostgreSQL Sync)
  mountMasterAccountsRoutes(app, {
    tenantDb,
    extractSessionFromRequest,
  });

  // Mount WebAuthn / Passkey Biometric Authentication & Device Management API
  mountPasskeyRoutes(app, {
    tenantDb,
    extractSessionFromRequest,
  });

  // Mount Universal S3 Object Storage Upload API (`POST /api/upload`)
  mountUploadRoutes(app, {
    extractSessionFromRequest,
  });

  // Mount Deterministic Factory Barcode Metadata Proxy (`GET /api/barcode/lookup/:barcode`)
  mountBarcodeLookupRoutes(app);

  // Mount Master Catalog Database Index (50k-capacity PostgreSQL + Local O(1) Fallback)
  mountMasterCatalogRoutes(app, {
    extractSessionFromRequest,
  });

  // Mount Zero-DB Cross-Device Real-Time Sync Bus (SSE + Optional Upstash Redis REST)
  mountRealtimeRoutes(app, {
    extractSessionFromRequest,
    verifyToken: verifySessionToken,
    assertTenantAccess,
    findTenantScope: (tenantId) => tenantDb.findWorkspaceByTenantId(tenantId)?.scope,
  });

  // Mount Add-On Landing Page Usaha (+Rp25k/bln) APIs, Public Directory & Custom Domain Routing
  const landingRoutesHandle = mountLandingPageRoutes(app, {
    tenantDb,
    extractSessionFromRequest,
    DATA_ROOT,
    loadJsonFile,
    saveJsonFile,
  });

  // Mount System Activity Logs (7-Day Auto-Retention, DB Backup, Download & Neon Object Storage Archive)
  mountSystemLogsRoutes(app, {
    extractSessionFromRequest,
  });

  // Mount Extra Frictionless Non-Colliding Login Methods (legacy endpoints retained for backwards compatibility)
  mountAuthExtraRoutes(app, {
    tenantDb,
    extractSessionFromRequest,
    signSessionToken,
    clearBetterAuthCookies,
  });

  // Mount Single-Device Session Takeover & Seamless Web-to-APK/PWA Session Handoff
  mountSessionHandoffRoutes(app, {
    tenantDb,
    extractSessionFromRequest,
    sanitizeCustomerForApi,
    sanitizeStaffAccountForApi,
    sanitizeWorkspaceStaffForApi,
    clearBetterAuthCookies,
  });

  // Mount Lifetime-Exclusive Maintenance Plans (20rb/100rb/175rb) & Per-Account Unique Custom Menus
  mountLifetimeMaintenanceRoutes(app, {
    DATA_ROOT,
    extractSessionFromRequest,
    loadJsonFile,
    saveJsonFile,
    findCustomerById: (id) => tenantDb.findCustomerById(id),
    findCustomerByEmail: (email) => tenantDb.findCustomerByEmail(email),
    listCustomers: () => tenantDb.listCustomers(),
    upsertCustomer: (cust) => tenantDb.upsertCustomer(cust),
    getWorkspaceByTenantId: (tid) => tenantDb.findWorkspaceByTenantId(tid)?.workspace ?? null,
    upsertWorkspace: (ws) => {
      const rec = tenantDb.findWorkspaceByTenantId(ws.tenant.id);
      if (rec) {
        tenantDb.saveWorkspace(rec.scope, rec.ownerAccountId, ws);
      }
    },
  });

  // Neon Economy Mode: check hourly in RAM (0 DB wakeups) and run daily log backup & 7-day purge
  // ONLY once per day at 00:00 WITA (UTC+8), aligned with tenant daily backup schedule.
  if (!process.env.VERCEL) {
    let lastDailyLogBackupDateKey = '';
    const logBackupTimer = setInterval(() => {
      const witaNow = new Date(Date.now() + 8 * 60 * 60 * 1000);
      const witaHour = witaNow.getUTCHours();
      const dateKey = witaNow.toISOString().slice(0, 10);
      if (witaHour === 0 && lastDailyLogBackupDateKey !== dateKey) {
        lastDailyLogBackupDateKey = dateKey;
        void getSystemActivityLogStore()
          .backupAndPurge({ triggerType: 'AUTO_BACKUP', createdBy: 'system-scheduler-00wita' })
          .catch(() => {});
      }
    }, 60 * 60 * 1000);
    if (typeof logBackupTimer.unref === 'function') {
      logBackupTimer.unref();
    }
  }

  app.use(
    createSubdomainRewriteMiddleware({
      getPlatformDomainConfig: () => {
        const cfg = landingRoutesHandle.getPlatformDomainConfig();
        return { mode: cfg.urlMode, rootDomain: cfg.primaryRootDomain };
      },
      resolveCustomDomainSlug: (hostname) =>
        landingRoutesHandle.resolveCustomDomainSlug(hostname),
    })
  );

  app.all('/api/*', (_req, res) => {
    return res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  const isProd = process.env.NODE_ENV === 'production';
  const shouldEnableVite = options.enableVite ?? (!isProd && !process.env.VERCEL);
  const shouldServeStatic = options.serveStatic ?? (isProd && !process.env.VERCEL);

  if (shouldEnableVite && options.httpServer) {
    const { createServer: createViteServer } = await import('vite');
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        // Attach Vite's WebSocket upgrade handler directly to the port-3000 HTTP server
        // instead of spawning an unreachable standalone port 24678 server behind Cloud Run / HTTPS proxies.
        hmr: disableHmr ? false : { server: options.httpServer },
        ws: { server: options.httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (shouldServeStatic) {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  return app;
}

let cachedServerlessAppPromise: Promise<express.Express> | null = null;

export function getExpressApp(): Promise<express.Express> {
  if (!cachedServerlessAppPromise) {
    cachedServerlessAppPromise = createExpressApp({
      enableVite: false,
      serveStatic: false,
    }).catch((err) => {
      cachedServerlessAppPromise = null;
      throw err;
    });
  }
  return cachedServerlessAppPromise;
}

async function startServer() {
  const httpServer = http.createServer();
  const isProd = process.env.NODE_ENV === 'production';
  const app = await createExpressApp({
    httpServer,
    enableVite: !isProd,
    serveStatic: isProd,
  });
  httpServer.on('request', app);
  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`KasirAkun UMKM server listening on http://0.0.0.0:${PORT}`);
  });
}

const isServerlessRuntime = Boolean(
  process.env.VERCEL ||
    process.env.NOW_REGION ||
    process.env.AWS_LAMBDA_FUNCTION_NAME ||
    process.env.KASIRAKUN_SERVERLESS_ONLY,
);
const isDirectServerEntry =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1]) &&
  /(?:^|[\\/])server\.(?:ts|js|mjs|cjs)$/i.test(process.argv[1]);

if (!isServerlessRuntime && isDirectServerEntry) {
  void startServer();
}
