/**
 * KasirAkun UMKM — Idempotent Offline Transaction Sync Engine (Pure Logic, Unit-Testable)
 *
 * Works with IndexedDB (`offline_transactions` object store) to:
 * 1. Persist complete offline POS / QR transactions locally with a stable `clientTxId`
 * 2. Probe server stability (`/api/ping`, zero Neon DB) before transmitting batches so flaky networks never drop writes
 * 3. Deduplicate synced transactions idempotently on the server (zero double-revenue / zero double-stock-deduction)
 * 4. Apply bounded exponential backoff on transient failures and mark items SYNCED only after verified 200 OK
 */

import type { InventoryMovement, JournalEntry, Order } from '../../types/domain.ts';

export type OfflineTxSyncStatus = 'PENDING' | 'SYNCING' | 'SYNCED' | 'FAILED';

export interface IndexedDbOfflineTransaction {
  clientTxId: string;
  tenantId: string;
  source: 'POS_CASHIER' | 'QR_SELF_ORDER';
  orderNumber: string;
  customerName: string;
  grandTotal: string;
  paymentMethod: string;
  order: Order;
  inventoryMovements: InventoryMovement[];
  journalEntries: JournalEntry[];
  status: OfflineTxSyncStatus;
  retryCount: number;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
  syncedAt: string | null;
  nextRetryAfter: string | null;
}

export interface OfflineTxRepository {
  listByStatuses: (statuses: OfflineTxSyncStatus[]) => Promise<IndexedDbOfflineTransaction[]>;
  put: (record: IndexedDbOfflineTransaction) => Promise<void>;
  delete: (clientTxId: string) => Promise<void>;
}

export interface OfflineSyncTransport {
  checkServerStable: () => Promise<boolean>;
  pushBatch: (
    tenantId: string,
    transactions: IndexedDbOfflineTransaction[]
  ) => Promise<{
    ok: boolean;
    syncedIds: string[];
    duplicateIds: string[];
    failedItems?: Array<{ clientTxId: string; error: string }>;
    error?: string;
  }>;
}

export interface OfflineBatchSyncResult {
  serverStable: boolean;
  attemptedCount: number;
  syncedCount: number;
  duplicateCount: number;
  failedCount: number;
  remainingPendingCount: number;
  lastError: string | null;
}

const MAX_BACKOFF_MS = 60_000;
const BASE_BACKOFF_MS = 3_000;

export function computeRetryBackoffMs(retryCount: number): number {
  const safeCount = Math.max(0, Math.min(6, Math.floor(retryCount)));
  return Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * Math.pow(2, safeCount));
}

export function buildIndexedDbOfflineTransaction(params: {
  tenantId: string;
  source: 'POS_CASHIER' | 'QR_SELF_ORDER';
  order: Order;
  inventoryMovements: InventoryMovement[];
  journalEntries: JournalEntry[];
  now?: Date;
}): IndexedDbOfflineTransaction {
  const nowIso = (params.now ?? new Date()).toISOString();
  const clientTxId = `tx-${params.tenantId}-${params.order.id}`;
  return {
    clientTxId,
    tenantId: params.tenantId,
    source: params.source,
    orderNumber: params.order.orderNumber,
    customerName: params.order.customerName,
    grandTotal: params.order.grandTotal,
    paymentMethod: params.order.payment?.paymentMethod ?? 'CASH',
    order: params.order,
    inventoryMovements: params.inventoryMovements,
    journalEntries: params.journalEntries,
    status: 'PENDING',
    retryCount: 0,
    lastError: null,
    createdAt: nowIso,
    updatedAt: nowIso,
    syncedAt: null,
    nextRetryAfter: null,
  };
}

/**
 * Pure server-side merge utility used by `/api/pos/offline-sync` to guarantee idempotency:
 * replays with the same `order.id` or `order.orderNumber` are marked as duplicates and skipped.
 */
export function mergeOfflineTransactionsIdempotently(params: {
  existingOrders: Order[];
  existingMovements: InventoryMovement[];
  existingJournals: JournalEntry[];
  incoming: Array<{
    clientTxId: string;
    order: Order;
    inventoryMovements: InventoryMovement[];
    journalEntries: JournalEntry[];
  }>;
}): {
  mergedOrders: Order[];
  mergedMovements: InventoryMovement[];
  mergedJournals: JournalEntry[];
  syncedIds: string[];
  duplicateIds: string[];
} {
  const existingOrderIds = new Set(params.existingOrders.map((o) => o.id));
  const existingOrderNumbers = new Set(params.existingOrders.map((o) => o.orderNumber));
  const existingMovementIds = new Set(params.existingMovements.map((m) => m.id));
  const existingJournalIds = new Set(params.existingJournals.map((j) => j.id));

  const addedOrders: Order[] = [];
  const addedMovements: InventoryMovement[] = [];
  const addedJournals: JournalEntry[] = [];
  const syncedIds: string[] = [];
  const duplicateIds: string[] = [];

  for (const item of params.incoming) {
    if (
      existingOrderIds.has(item.order.id) ||
      existingOrderNumbers.has(item.order.orderNumber)
    ) {
      duplicateIds.push(item.clientTxId);
      continue;
    }

    existingOrderIds.add(item.order.id);
    existingOrderNumbers.add(item.order.orderNumber);
    addedOrders.push(item.order);

    for (const mov of item.inventoryMovements) {
      if (!existingMovementIds.has(mov.id)) {
        existingMovementIds.add(mov.id);
        addedMovements.push(mov);
      }
    }
    for (const jr of item.journalEntries) {
      if (!existingJournalIds.has(jr.id)) {
        existingJournalIds.add(jr.id);
        addedJournals.push(jr);
      }
    }
    syncedIds.push(item.clientTxId);
  }

  return {
    mergedOrders: [...addedOrders, ...params.existingOrders],
    mergedMovements: [...addedMovements, ...params.existingMovements],
    mergedJournals: [...addedJournals, ...params.existingJournals],
    syncedIds,
    duplicateIds,
  };
}

/**
 * Drains eligible PENDING/FAILED offline transactions from IndexedDB to the server
 * grouped by tenantId, only after verifying connection stability.
 */
export async function syncPendingOfflineTransactions(params: {
  repository: OfflineTxRepository;
  transport: OfflineSyncTransport;
  forceIgnoreBackoff?: boolean;
  now?: Date;
}): Promise<OfflineBatchSyncResult> {
  const nowDate = params.now ?? new Date();
  const nowMs = nowDate.getTime();
  const nowIso = nowDate.toISOString();

  const candidates = await params.repository.listByStatuses(['PENDING', 'FAILED']);
  if (candidates.length === 0) {
    return {
      serverStable: true,
      attemptedCount: 0,
      syncedCount: 0,
      duplicateCount: 0,
      failedCount: 0,
      remainingPendingCount: 0,
      lastError: null,
    };
  }

  const eligible = candidates.filter((tx) => {
    if (params.forceIgnoreBackoff) return true;
    if (!tx.nextRetryAfter) return true;
    const retryAt = Date.parse(tx.nextRetryAfter);
    return Number.isNaN(retryAt) || retryAt <= nowMs;
  });

  if (eligible.length === 0) {
    return {
      serverStable: true,
      attemptedCount: 0,
      syncedCount: 0,
      duplicateCount: 0,
      failedCount: 0,
      remainingPendingCount: candidates.length,
      lastError: null,
    };
  }

  const isStable = await params.transport.checkServerStable();
  if (!isStable) {
    return {
      serverStable: false,
      attemptedCount: 0,
      syncedCount: 0,
      duplicateCount: 0,
      failedCount: 0,
      remainingPendingCount: candidates.length,
      lastError: 'Koneksi ke server belum stabil. Sinkronisasi otomatis menunggu jaringan pulih.',
    };
  }

  // Group eligible transactions by tenantId in chronological order
  const byTenant = new Map<string, IndexedDbOfflineTransaction[]>();
  const sorted = [...eligible].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  for (const tx of sorted) {
    const list = byTenant.get(tx.tenantId) ?? [];
    list.push(tx);
    byTenant.set(tx.tenantId, list);
  }

  let syncedCount = 0;
  let duplicateCount = 0;
  let failedCount = 0;
  let lastError: string | null = null;

  for (const [tenantId, batch] of byTenant.entries()) {
    // Mark batch SYNCING
    for (const tx of batch) {
      await params.repository.put({
        ...tx,
        status: 'SYNCING',
        updatedAt: nowIso,
      });
    }

    try {
      const resp = await params.transport.pushBatch(tenantId, batch);
      const syncedSet = new Set(resp.syncedIds ?? []);
      const dupSet = new Set(resp.duplicateIds ?? []);
      const failedMap = new Map(
        (resp.failedItems ?? []).map((item) => [item.clientTxId, item.error])
      );

      if (!resp.ok && syncedSet.size === 0 && dupSet.size === 0) {
        const errMsg = resp.error || 'Server gagal memproses sinkronisasi transaksi offline.';
        lastError = errMsg;
        for (const tx of batch) {
          const nextRetryCount = tx.retryCount + 1;
          failedCount += 1;
          await params.repository.put({
            ...tx,
            status: 'FAILED',
            retryCount: nextRetryCount,
            lastError: errMsg,
            updatedAt: nowIso,
            nextRetryAfter: new Date(nowMs + computeRetryBackoffMs(nextRetryCount)).toISOString(),
          });
        }
        continue;
      }

      for (const tx of batch) {
        if (syncedSet.has(tx.clientTxId)) {
          syncedCount += 1;
          await params.repository.put({
            ...tx,
            status: 'SYNCED',
            lastError: null,
            syncedAt: nowIso,
            updatedAt: nowIso,
            nextRetryAfter: null,
          });
        } else if (dupSet.has(tx.clientTxId)) {
          duplicateCount += 1;
          await params.repository.put({
            ...tx,
            status: 'SYNCED',
            lastError: null,
            syncedAt: nowIso,
            updatedAt: nowIso,
            nextRetryAfter: null,
          });
        } else {
          const itemErr =
            failedMap.get(tx.clientTxId) ||
            resp.error ||
            'Transaksi belum terkonfirmasi oleh server.';
          const nextRetryCount = tx.retryCount + 1;
          failedCount += 1;
          lastError = itemErr;
          await params.repository.put({
            ...tx,
            status: 'FAILED',
            retryCount: nextRetryCount,
            lastError: itemErr,
            updatedAt: nowIso,
            nextRetryAfter: new Date(nowMs + computeRetryBackoffMs(nextRetryCount)).toISOString(),
          });
        }
      }
    } catch (err) {
      const errMsg =
        err instanceof Error
          ? err.message
          : 'Koneksi terputus saat mengirim transaksi offline ke server.';
      lastError = errMsg;
      for (const tx of batch) {
        const nextRetryCount = tx.retryCount + 1;
        failedCount += 1;
        await params.repository.put({
          ...tx,
          status: 'FAILED',
          retryCount: nextRetryCount,
          lastError: errMsg,
          updatedAt: nowIso,
          nextRetryAfter: new Date(nowMs + computeRetryBackoffMs(nextRetryCount)).toISOString(),
        });
      }
    }
  }

  const remaining = await params.repository.listByStatuses(['PENDING', 'FAILED']);
  return {
    serverStable: true,
    attemptedCount: eligible.length,
    syncedCount,
    duplicateCount,
    failedCount,
    remainingPendingCount: remaining.length,
    lastError,
  };
}
