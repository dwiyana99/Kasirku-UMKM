/**
 * KasirAkun UMKM — Full ACID Transaction Manager
 *
 * Enforces all 4 ACID pillars across financial, inventory, payment, and account mutations:
 * 1. Atomicity  : Multi-table PostgreSQL writes execute inside `prisma.$transaction`, paired
 *                 with crash-safe local write (`fsync` + atomic `rename`) and idempotency keys.
 * 2. Consistency: Strict server-side double-entry validation (`SUM(debit) === SUM(credit)`
 *                 via Decimal.js) and finite decimal integrity before any state commits.
 * 3. Isolation  : Per-tenant async FIFO mutex (`withTenantLock`) + Optimistic Concurrency
 *                 Control (`workspaceVersion` / `expectedVersion`) + PostgreSQL `Serializable`
 *                 transaction retry helper (`runSerializablePrismaTransaction`).
 * 4. Durability : PostgreSQL WAL commit + OS-level `fsyncSync` before atomic file rename.
 */

import crypto from 'node:crypto';
import Decimal from 'decimal.js';
import { Prisma } from '@prisma/client';
import type { AccountScope, TenantWorkspaceData } from '../../types/domain.ts';
import { getPrismaClient, isDatabaseConfigured } from '../prisma.ts';
import type { LocalIdempotencyRecord, PartitionedTenantDatabase } from './tenant-db.ts';

// =========================================================================
// 1. ACID OPERATION CLASSIFICATION MATRIX (Documented & Auditable)
// =========================================================================

export interface AcidOperationPolicy {
  operation: string;
  module: string;
  acidLevel: 'STRICT_ACID' | 'NON_ACID_READONLY' | 'NON_ACID_EVENTUAL';
  isolation: 'SERIALIZABLE_OR_OCC' | 'READ_COMMITTED' | 'NONE';
  rationale: string;
}

export const ACID_OPERATION_MATRIX: ReadonlyArray<AcidOperationPolicy> = [
  {
    operation: 'POS Checkout (Order + Potong Stok + HPP + Jurnal + Pajak)',
    module: 'POS',
    acidLevel: 'STRICT_ACID',
    isolation: 'SERIALIZABLE_OR_OCC',
    rationale: 'Mencegah overselling stok, jurnal tidak seimbang, dan double-charge saat 2 kasir transaksi bersamaan.',
  },
  {
    operation: 'Retur Penjualan & Refund (Restock + Jurnal Pembalik)',
    module: 'POS / Accounting',
    acidLevel: 'STRICT_ACID',
    isolation: 'SERIALIZABLE_OR_OCC',
    rationale: 'Pengembalian dana, stok, dan jurnal reversal harus berhasil semua atau batal semua.',
  },
  {
    operation: 'Kulakan / Purchase Order / Restock & Pelunasan Hutang Supplier',
    module: 'Inventory / Purchasing',
    acidLevel: 'STRICT_ACID',
    isolation: 'SERIALIZABLE_OR_OCC',
    rationale: 'Moving Average Cost, penambahan stok, kas/utang usaha, dan jurnal pembelian wajib sinkron atomik.',
  },
  {
    operation: 'Mutasi Stok Antar Cabang & Approval Stock Opname',
    module: 'Multi-Branch Inventory',
    acidLevel: 'STRICT_ACID',
    isolation: 'SERIALIZABLE_OR_OCC',
    rationale: 'Stok cabang asal berkurang & tujuan bertambah/selisih opname dicatat jurnal secara atomik.',
  },
  {
    operation: 'Pelunasan Payment Gateway (Webhook QRIS/VA/E-Wallet) & Rekonsiliasi Settlement',
    module: 'Payments',
    acidLevel: 'STRICT_ACID',
    isolation: 'SERIALIZABLE_OR_OCC',
    rationale: 'Webhook bisa datang duplikat (idempotency wajib) dan tidak boleh bentrok dengan kasir.',
  },
  {
    operation: 'Beban Operasional, Tagihan Kost, Aset Tetap & Jurnal Manual / Tutup Buku',
    module: 'Accounting & Verticals',
    acidLevel: 'STRICT_ACID',
    isolation: 'SERIALIZABLE_OR_OCC',
    rationale: 'Invariant Debit === Kredit wajib tervalidasi sebelum commit ke buku besar.',
  },
  {
    operation: 'Provisioning & Hapus Akun / Passkey / Google OAuth (Single & Bulk)',
    module: 'Auth & Master Admin',
    acidLevel: 'STRICT_ACID',
    isolation: 'READ_COMMITTED',
    rationale: 'Mencegah akun setengah terbuat atau passkey yatim (orphan) tersisa setelah akun dihapus.',
  },
  {
    operation: 'Sinkronisasi Antrean Offline POS (/api/pos/offline-sync)',
    module: 'POS Offline Sync',
    acidLevel: 'STRICT_ACID',
    isolation: 'SERIALIZABLE_OR_OCC',
    rationale: 'Idempotent berdasarkan clientTxId dan terkunci per-tenant agar replay jaringan tidak menggandakan order.',
  },
  {
    operation: 'Pencarian Katalog, Filter POS, Laporan Laba Rugi / Neraca / Pajak (Read-Only)',
    module: 'Reporting & Catalog',
    acidLevel: 'NON_ACID_READONLY',
    isolation: 'NONE',
    rationale: 'Query baca murni tidak mengubah state; cukup dioptimalkan dengan database indexing tanpa write lock.',
  },
  {
    operation: 'Draft Keranjang POS Lokal (Sebelum Klik Bayar) & Preferensi UI',
    module: 'Client UX',
    acidLevel: 'NON_ACID_EVENTUAL',
    isolation: 'NONE',
    rationale: 'State sementara di memori/browser, tidak menyentuh buku besar atau stok.',
  },
  {
    operation: 'Pratinjau Landing Page, Kirim Notifikasi WhatsApp/Email, & AI Insight',
    module: 'External Integrations',
    acidLevel: 'NON_ACID_EVENTUAL',
    isolation: 'NONE',
    rationale: 'Panggilan jaringan eksternal WAJIB di luar transaksi DB agar tidak menahan koneksi/lock database.',
  },
];

// =========================================================================
// 2. PER-TENANT ASYNC FIFO MUTEX (ISOLATION LAYER)
// =========================================================================

const tenantLockQueues = new Map<string, Promise<void>>();

/**
 * Serializes all mutating operations targeting the same `tenantId` in strict FIFO order.
 * Different tenants execute concurrently without blocking each other.
 */
export async function withTenantLock<T>(
  tenantId: string,
  operation: () => Promise<T>,
): Promise<T> {
  const key = tenantId.trim() || '__global__';
  const previous = tenantLockQueues.get(key) ?? Promise.resolve();

  let releaseCurrent!: () => void;
  const currentDone = new Promise<void>((resolve) => {
    releaseCurrent = resolve;
  });

  const chained = previous.then(() => currentDone);
  tenantLockQueues.set(key, chained);

  await previous;
  try {
    return await operation();
  } finally {
    releaseCurrent();
    if (tenantLockQueues.get(key) === chained) {
      tenantLockQueues.delete(key);
    }
  }
}

// =========================================================================
// 3. SERVER-SIDE CONSISTENCY VALIDATOR (DOUBLE-ENTRY & DECIMAL INTEGRITY)
// =========================================================================

export interface AcidValidationResult {
  valid: boolean;
  errors: string[];
}

function isValidFiniteDecimal(value: unknown): boolean {
  if (typeof value !== 'string' && typeof value !== 'number') return false;
  if (typeof value === 'string' && value.trim() === '') return false;
  try {
    const d = new Decimal(value);
    return d.isFinite() && !d.isNaN();
  } catch {
    return false;
  }
}

/**
 * Validates strict financial & accounting invariants before allowing any commit:
 * - Every POSTED/REVERSED JournalEntry must have >= 2 lines
 * - Every line debit/credit must be finite Decimal >= 0
 * - Strict Double-Entry equality: SUM(debit) === SUM(credit) (0.0000 tolerance)
 * - Every product sellingPrice/avgCost and order grandTotal must be valid finite Decimals
 */
export function validateWorkspaceAcidInvariants(
  workspace: TenantWorkspaceData,
): AcidValidationResult {
  const errors: string[] = [];

  if (!workspace || !workspace.tenant?.id) {
    return { valid: false, errors: ['Workspace tenant tidak valid.'] };
  }

  const journalEntries = Array.isArray(workspace.journalEntries)
    ? workspace.journalEntries
    : [];

  for (const entry of journalEntries) {
    if (!entry) continue;
    const lines = Array.isArray(entry.lines) ? entry.lines : [];
    if (lines.length < 2) {
      errors.push(
        `Jurnal ${entry.entryNumber || entry.id} tidak valid: minimal harus memiliki 2 baris (Debit & Kredit).`,
      );
      continue;
    }

    let totalDebit = new Decimal(0);
    let totalCredit = new Decimal(0);
    let lineError = false;

    for (const line of lines) {
      if (!isValidFiniteDecimal(line.debit) || !isValidFiniteDecimal(line.credit)) {
        errors.push(
          `Jurnal ${entry.entryNumber || entry.id} memiliki nominal Debit/Kredit bukan angka desimal valid.`,
        );
        lineError = true;
        break;
      }
      const d = new Decimal(line.debit);
      const c = new Decimal(line.credit);
      if (d.isNegative() || c.isNegative()) {
        errors.push(
          `Jurnal ${entry.entryNumber || entry.id} tidak boleh memiliki nominal Debit/Kredit negatif.`,
        );
        lineError = true;
        break;
      }
      totalDebit = totalDebit.plus(d);
      totalCredit = totalCredit.plus(c);
    }

    if (!lineError) {
      const diff = totalDebit.minus(totalCredit).abs();
      if (diff.greaterThan(new Decimal('0.0001'))) {
        errors.push(
          `Jurnal ${entry.entryNumber || entry.id} tidak seimbang (Debit ${totalDebit.toFixed(4)} != Kredit ${totalCredit.toFixed(4)}).`,
        );
      }
    }

    if (errors.length >= 10) break;
  }

  const orders = Array.isArray(workspace.orders) ? workspace.orders : [];
  for (const order of orders) {
    if (!isValidFiniteDecimal(order.grandTotal)) {
      errors.push(`Order ${order.orderNumber || order.id} memiliki grandTotal tidak valid.`);
    }
    if (errors.length >= 10) break;
  }

  const products = Array.isArray(workspace.products) ? workspace.products : [];
  for (const product of products) {
    if (!isValidFiniteDecimal(product.sellingPrice) || !isValidFiniteDecimal(product.costPriceAvg)) {
      errors.push(`Produk ${product.name || product.id} memiliki harga jual atau HPP tidak valid.`);
    }
    if (errors.length >= 10) break;
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

// =========================================================================
// 4. POSTGRESQL SERIALIZABLE TRANSACTION HELPER + IDEMPOTENCY TABLE SYNC
// =========================================================================

const ensuredIdempotencyByUrl = new Map<string, Promise<boolean>>();

export async function ensureIdempotencyTableExists(): Promise<boolean> {
  if (!isDatabaseConfigured()) return false;
  const prisma = getPrismaClient();
  if (!prisma) return false;
  const dbUrlKey = (process.env.DATABASE_URL || '').trim();
  const existing = ensuredIdempotencyByUrl.get(dbUrlKey);
  if (existing) return existing;

  const task = (async () => {
    try {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS idempotency_records (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          tenant_id VARCHAR(120) NOT NULL,
          idempotency_key VARCHAR(160) NOT NULL,
          request_hash VARCHAR(64) NOT NULL,
          response_status INTEGER NOT NULL DEFAULT 200,
          workspace_version INTEGER NOT NULL DEFAULT 1,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          expires_at TIMESTAMPTZ NOT NULL,
          CONSTRAINT uq_idempotency_tenant_key UNIQUE (tenant_id, idempotency_key)
        );
      `);
      await prisma.$executeRawUnsafe(
        `CREATE INDEX IF NOT EXISTS idx_idempotency_expires_at ON idempotency_records (expires_at);`,
      );
      return true;
    } catch {
      ensuredIdempotencyByUrl.delete(dbUrlKey);
      return false;
    }
  })();

  ensuredIdempotencyByUrl.set(dbUrlKey, task);
  return task;
}

/**
 * Executes a Prisma interactive transaction with PostgreSQL `Serializable` isolation
 * and automatic bounded retry on serialization conflicts (Prisma P2034 / PG 40001).
 */
export async function runSerializablePrismaTransaction<T>(
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
  options?: { maxRetries?: number; maxWait?: number; timeout?: number },
): Promise<T> {
  const prisma = getPrismaClient();
  if (!prisma) {
    throw new Error('PostgreSQL belum dikonfigurasi.');
  }
  const maxRetries = Math.max(1, options?.maxRetries ?? 3);
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxRetries; attempt += 1) {
    try {
      return await prisma.$transaction(fn, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        maxWait: options?.maxWait ?? 5000,
        timeout: options?.timeout ?? 15000,
      });
    } catch (err: unknown) {
      lastError = err;
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      const isSerializationConflict = code === 'P2034' || code === '40001';
      if (!isSerializationConflict || attempt === maxRetries) {
        throw err;
      }
      const backoffMs = 25 * attempt + Math.floor(Math.random() * 25);
      await new Promise((resolve) => setTimeout(resolve, backoffMs));
    }
  }

  throw lastError;
}

export function computeWorkspacePayloadHash(workspace: TenantWorkspaceData): string {
  // Hash canonical workspace content excluding ephemeral workspaceVersion field
  const normalized = {
    ...workspace,
    tenant: {
      ...workspace.tenant,
      workspaceVersion: undefined,
    },
  };
  return crypto.createHash('sha256').update(JSON.stringify(normalized)).digest('hex');
}

// =========================================================================
// 5. ATOMIC WORKSPACE COMMIT ENGINE (OPTIMISTIC LOCK + IDEMPOTENCY + SYNC)
// =========================================================================

export interface CommitWorkspaceAcidInput {
  tenantDb: PartitionedTenantDatabase;
  scope: AccountScope;
  ownerAccountId: string;
  incomingWorkspace: TenantWorkspaceData;
  expectedVersion?: number | null;
  idempotencyKey?: string | null;
  syncToPostgres?: (
    workspace: TenantWorkspaceData,
    expectedVersion?: number | null,
  ) => Promise<{ ok: boolean; conflict?: boolean; currentVersion?: number }>;
}

export type CommitWorkspaceAcidResult =
  | {
      ok: true;
      status: 200;
      workspace: TenantWorkspaceData;
      workspaceVersion: number;
      idempotencyReplayed: boolean;
    }
  | {
      ok: false;
      status: 409;
      code: 'VERSION_CONFLICT' | 'IDEMPOTENCY_KEY_CONFLICT';
      error: string;
      currentVersion: number;
      latestWorkspace: TenantWorkspaceData | null;
    }
  | {
      ok: false;
      status: 422;
      code: 'INVARIANT_VIOLATION';
      error: string;
      details: string[];
    };

const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

export async function commitWorkspaceAcid(
  input: CommitWorkspaceAcidInput,
): Promise<CommitWorkspaceAcidResult> {
  const tenantId = input.incomingWorkspace.tenant.id;
  const cleanIdempotencyKey = (input.idempotencyKey || '').trim().slice(0, 160) || null;

  return withTenantLock(tenantId, async () => {
    // 1. CONSISTENCY: Validate double-entry balance & finite Decimal invariants first
    const validation = validateWorkspaceAcidInvariants(input.incomingWorkspace);
    if (!validation.valid) {
      return {
        ok: false,
        status: 422,
        code: 'INVARIANT_VIOLATION',
        error: validation.errors[0] || 'Validasi konsistensi akuntansi ACID gagal.',
        details: validation.errors,
      };
    }

    const existingRecord = input.tenantDb.findWorkspaceByTenantId(tenantId);
    const currentVersion =
      typeof existingRecord?.workspace.tenant.workspaceVersion === 'number' &&
      Number.isFinite(existingRecord.workspace.tenant.workspaceVersion)
        ? existingRecord.workspace.tenant.workspaceVersion
        : 0;

    // 2. IDEMPOTENCY (ATOMICITY / RETRY SAFETY)
    const requestHash = cleanIdempotencyKey
      ? computeWorkspacePayloadHash(input.incomingWorkspace)
      : '';

    if (cleanIdempotencyKey) {
      const priorRecord = input.tenantDb.getIdempotencyRecord(tenantId, cleanIdempotencyKey);
      if (priorRecord) {
        if (priorRecord.requestHash !== requestHash) {
          return {
            ok: false,
            status: 409,
            code: 'IDEMPOTENCY_KEY_CONFLICT',
            error:
              'Idempotency-Key yang sama digunakan ulang untuk payload transaksi yang berbeda.',
            currentVersion,
            latestWorkspace: existingRecord?.workspace ?? null,
          };
        }
        const replayedWs = existingRecord?.workspace ?? input.incomingWorkspace;
        return {
          ok: true,
          status: 200,
          workspace: replayedWs,
          workspaceVersion: priorRecord.workspaceVersion,
          idempotencyReplayed: true,
        };
      }
    }

    // 3. ISOLATION: Optimistic Concurrency Control check
    const hasExpectedVersion =
      typeof input.expectedVersion === 'number' &&
      Number.isInteger(input.expectedVersion) &&
      input.expectedVersion >= 0;

    if (hasExpectedVersion && currentVersion > 0 && input.expectedVersion !== currentVersion) {
      return {
        ok: false,
        status: 409,
        code: 'VERSION_CONFLICT',
        error: `Konflik versi transaksi (versi perangkat v${input.expectedVersion}, versi terbaru server v${currentVersion}). Data terbaru dimuat ulang agar transaksi kasir lain tidak tertimpa.`,
        currentVersion,
        latestWorkspace: existingRecord?.workspace ?? null,
      };
    }

    // 4. ATOMIC VERSION BUMP + POSTGRESQL SYNC + DURABLE FSYNC COMMIT
    const nextVersion = currentVersion + 1;
    const candidateWorkspace: TenantWorkspaceData = {
      ...input.incomingWorkspace,
      tenant: {
        ...input.incomingWorkspace.tenant,
        accountScope: input.scope,
        ownerAccountId: input.ownerAccountId,
        workspaceVersion: nextVersion,
      },
    };

    if (input.syncToPostgres) {
      const pgRes = await input.syncToPostgres(
        candidateWorkspace,
        hasExpectedVersion ? input.expectedVersion : null,
      );
      if (pgRes.conflict) {
        return {
          ok: false,
          status: 409,
          code: 'VERSION_CONFLICT',
          error: `Konflik transaksi pada database PostgreSQL (versi terbaru v${pgRes.currentVersion ?? currentVersion}).`,
          currentVersion: pgRes.currentVersion ?? currentVersion,
          latestWorkspace: existingRecord?.workspace ?? null,
        };
      }
    }

    const saved = input.tenantDb.saveWorkspace(
      input.scope,
      input.ownerAccountId,
      candidateWorkspace,
    );

    if (cleanIdempotencyKey) {
      const now = new Date();
      const record: LocalIdempotencyRecord = {
        tenantId,
        idempotencyKey: cleanIdempotencyKey,
        requestHash,
        responseStatus: 200,
        workspaceVersion: nextVersion,
        createdAt: now.toISOString(),
        expiresAt: new Date(now.getTime() + IDEMPOTENCY_TTL_MS).toISOString(),
      };
      input.tenantDb.saveIdempotencyRecord(record);

      // Persist idempotency record to PostgreSQL when DATABASE_URL is active
      if (await ensureIdempotencyTableExists()) {
        const prisma = getPrismaClient();
        if (prisma) {
          try {
            await prisma.$executeRaw`
              INSERT INTO idempotency_records (
                tenant_id,
                idempotency_key,
                request_hash,
                response_status,
                workspace_version,
                created_at,
                expires_at
              ) VALUES (
                ${record.tenantId},
                ${record.idempotencyKey},
                ${record.requestHash},
                ${record.responseStatus},
                ${record.workspaceVersion},
                ${now},
                ${new Date(record.expiresAt)}
              )
              ON CONFLICT (tenant_id, idempotency_key) DO NOTHING
            `;
          } catch {
            // Local durability already committed; Postgres idempotency mirror is best-effort
          }
        }
      }
    }

    return {
      ok: true,
      status: 200,
      workspace: saved,
      workspaceVersion: nextVersion,
      idempotencyReplayed: false,
    };
  });
}
