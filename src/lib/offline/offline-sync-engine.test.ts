import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { InventoryMovement, JournalEntry, Order } from '../../types/domain.ts';
import {
  buildIndexedDbOfflineTransaction,
  computeRetryBackoffMs,
  mergeOfflineTransactionsIdempotently,
  syncPendingOfflineTransactions,
  type IndexedDbOfflineTransaction,
  type OfflineTxRepository,
  type OfflineTxSyncStatus,
} from './offline-sync-engine.ts';

function makeOrder(id: string, orderNumber: string, tenantId = 'tenant-warung'): Order {
  return {
    id,
    tenantId,
    branchId: 'branch-1',
    orderNumber,
    orderSource: 'POS_CASHIER',
    tableId: null,
    customerName: 'Pelanggan Umum',
    subtotal: '45000.0000',
    discountAmount: '0.0000',
    serviceCharge: '0.0000',
    taxType: 'NONE',
    dppNilaiLain: '0.0000',
    taxAmount: '0.0000',
    grandTotal: '45000.0000',
    totalCogs: '36000.0000',
    paymentStatus: 'PAID',
    kitchenStatus: 'SERVED',
    isReceiptPrinted: false,
    customAttributes: {},
    createdAt: '2026-11-28T08:00:00.000Z',
    items: [
      {
        id: `item-${id}`,
        orderId: id,
        productId: 'prod-beras',
        itemNameSnapshot: 'Beras Pandan Wangi 5kg',
        qty: '1',
        unitPrice: '45000.0000',
        unitCogs: '36000.0000',
      },
    ],
    payment: {
      id: `pay-${id}`,
      tenantId,
      orderId: id,
      paymentMethod: 'CASH',
      amountPaid: '45000.0000',
      mdrFee: '0.0000',
      gatewayRefId: null,
      paidAt: '2026-11-28T08:00:00.000Z',
    },
  };
}

function makeInMemoryRepo(initial: IndexedDbOfflineTransaction[] = []): {
  repo: OfflineTxRepository;
  store: Map<string, IndexedDbOfflineTransaction>;
} {
  const store = new Map<string, IndexedDbOfflineTransaction>();
  for (const item of initial) store.set(item.clientTxId, item);
  return {
    store,
    repo: {
      async listByStatuses(statuses: OfflineTxSyncStatus[]) {
        const set = new Set(statuses);
        return Array.from(store.values()).filter((tx) => set.has(tx.status));
      },
      async put(record) {
        store.set(record.clientTxId, record);
      },
      async delete(clientTxId) {
        store.delete(clientTxId);
      },
    },
  };
}

describe('PWA IndexedDB Offline Transaction Sync Engine', () => {
  it('merges incoming offline transactions idempotently without duplicating orders, movements, or journals', () => {
    const existingOrder = makeOrder('ord-1', 'INV-001');
    const freshOrder = makeOrder('ord-2', 'INV-002');
    const existingMov: InventoryMovement = {
      id: 'mov-1',
      tenantId: 'tenant-warung',
      branchId: 'branch-1',
      productId: 'prod-beras',
      movementType: 'OUT_SALE',
      qtyChange: '-1',
      unitCost: '36000.0000',
      referenceId: 'ord-1',
      notes: 'Penjualan POS',
      createdAt: '2026-11-28T08:00:00.000Z',
    };
    const freshMov: InventoryMovement = {
      ...existingMov,
      id: 'mov-2',
      referenceId: 'ord-2',
    };
    const freshJournal: JournalEntry = {
      id: 'jr-2',
      tenantId: 'tenant-warung',
      branchId: 'branch-1',
      entryNumber: 'JRN-002',
      entryDate: '2026-11-28T08:00:00.000Z',
      sourceModule: 'POS',
      sourceId: 'ord-2',
      description: 'Penjualan POS Offline',
      status: 'POSTED',
      reversedEntryId: null,
      createdAt: '2026-11-28T08:00:00.000Z',
      lines: [
        {
          id: 'jl-1',
          journalEntryId: 'jr-2',
          accountId: 'acc-1101',
          accountCodeSnapshot: '1101',
          accountNameSnapshot: 'Kas Tunai',
          debit: '45000.0000',
          credit: '0.0000',
        },
        {
          id: 'jl-2',
          journalEntryId: 'jr-2',
          accountId: 'acc-4101',
          accountCodeSnapshot: '4101',
          accountNameSnapshot: 'Pendapatan Penjualan',
          debit: '0.0000',
          credit: '45000.0000',
        },
      ],
    };

    const result = mergeOfflineTransactionsIdempotently({
      existingOrders: [existingOrder],
      existingMovements: [existingMov],
      existingJournals: [],
      incoming: [
        {
          clientTxId: 'tx-tenant-warung-ord-1',
          order: existingOrder,
          inventoryMovements: [existingMov],
          journalEntries: [],
        },
        {
          clientTxId: 'tx-tenant-warung-ord-2',
          order: freshOrder,
          inventoryMovements: [freshMov],
          journalEntries: [freshJournal],
        },
      ],
    });

    assert.deepEqual(result.duplicateIds, ['tx-tenant-warung-ord-1']);
    assert.deepEqual(result.syncedIds, ['tx-tenant-warung-ord-2']);
    assert.equal(result.mergedOrders.length, 2);
    assert.equal(result.mergedMovements.length, 2);
    assert.equal(result.mergedJournals.length, 1);
  });

  it('aborts safely without mutating PENDING items when /api/health reports unstable connection', async () => {
    const tx = buildIndexedDbOfflineTransaction({
      tenantId: 'tenant-warung',
      source: 'POS_CASHIER',
      order: makeOrder('ord-10', 'INV-010'),
      inventoryMovements: [],
      journalEntries: [],
    });
    const { repo, store } = makeInMemoryRepo([tx]);

    let pushCalled = false;
    const res = await syncPendingOfflineTransactions({
      repository: repo,
      transport: {
        checkServerStable: async () => false,
        pushBatch: async () => {
          pushCalled = true;
          return { ok: true, syncedIds: [], duplicateIds: [] };
        },
      },
    });

    assert.equal(pushCalled, false);
    assert.equal(res.serverStable, false);
    assert.equal(res.attemptedCount, 0);
    assert.equal(res.remainingPendingCount, 1);
    assert.equal(store.get(tx.clientTxId)?.status, 'PENDING');
  });

  it('syncs pending transactions and marks both synced and server-duplicate records as SYNCED', async () => {
    const tx1 = buildIndexedDbOfflineTransaction({
      tenantId: 'tenant-warung',
      source: 'POS_CASHIER',
      order: makeOrder('ord-11', 'INV-011'),
      inventoryMovements: [],
      journalEntries: [],
    });
    const tx2 = buildIndexedDbOfflineTransaction({
      tenantId: 'tenant-warung',
      source: 'QR_SELF_ORDER',
      order: makeOrder('ord-12', 'INV-012'),
      inventoryMovements: [],
      journalEntries: [],
    });
    const { repo, store } = makeInMemoryRepo([tx1, tx2]);

    const res = await syncPendingOfflineTransactions({
      repository: repo,
      transport: {
        checkServerStable: async () => true,
        pushBatch: async () => ({
          ok: true,
          syncedIds: [tx1.clientTxId],
          duplicateIds: [tx2.clientTxId],
        }),
      },
    });

    assert.equal(res.serverStable, true);
    assert.equal(res.syncedCount, 1);
    assert.equal(res.duplicateCount, 1);
    assert.equal(res.failedCount, 0);
    assert.equal(res.remainingPendingCount, 0);
    assert.equal(store.get(tx1.clientTxId)?.status, 'SYNCED');
    assert.equal(store.get(tx2.clientTxId)?.status, 'SYNCED');
    assert.ok(store.get(tx1.clientTxId)?.syncedAt);
  });

  it('increments retryCount and schedules bounded exponential backoff when server rejects batch', async () => {
    const baseTime = new Date('2026-11-28T10:00:00.000Z');
    const tx = buildIndexedDbOfflineTransaction({
      tenantId: 'tenant-warung',
      source: 'POS_CASHIER',
      order: makeOrder('ord-13', 'INV-013'),
      inventoryMovements: [],
      journalEntries: [],
      now: baseTime,
    });
    const { repo, store } = makeInMemoryRepo([tx]);

    const res = await syncPendingOfflineTransactions({
      repository: repo,
      now: baseTime,
      transport: {
        checkServerStable: async () => true,
        pushBatch: async () => ({
          ok: false,
          syncedIds: [],
          duplicateIds: [],
          error: 'Database sementara sibuk',
        }),
      },
    });

    assert.equal(res.failedCount, 1);
    assert.equal(res.remainingPendingCount, 1);
    const updated = store.get(tx.clientTxId);
    assert.equal(updated?.status, 'FAILED');
    assert.equal(updated?.retryCount, 1);
    assert.equal(updated?.lastError, 'Database sementara sibuk');
    assert.ok(updated?.nextRetryAfter);
    assert.equal(computeRetryBackoffMs(1), 6000);
    assert.equal(computeRetryBackoffMs(10), 60000);

    // Calling again 1 second later without forceIgnoreBackoff skips due to backoff
    const skipped = await syncPendingOfflineTransactions({
      repository: repo,
      now: new Date(baseTime.getTime() + 1000),
      transport: {
        checkServerStable: async () => true,
        pushBatch: async () => ({ ok: true, syncedIds: [tx.clientTxId], duplicateIds: [] }),
      },
    });
    assert.equal(skipped.attemptedCount, 0);
    assert.equal(skipped.remainingPendingCount, 1);

    // Manual sync with forceIgnoreBackoff immediately retries and succeeds
    const forced = await syncPendingOfflineTransactions({
      repository: repo,
      now: new Date(baseTime.getTime() + 1000),
      forceIgnoreBackoff: true,
      transport: {
        checkServerStable: async () => true,
        pushBatch: async () => ({ ok: true, syncedIds: [tx.clientTxId], duplicateIds: [] }),
      },
    });
    assert.equal(forced.syncedCount, 1);
    assert.equal(forced.remainingPendingCount, 0);
  });
});
