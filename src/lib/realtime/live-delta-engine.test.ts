import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyWorkspaceLiveDelta,
  computeAdaptivePollIntervalMs,
  extractStockUpdatesFromProducts,
  resolveConnectionStatusPresentation,
  type WorkspaceLiveDeltaPayload,
} from './live-delta-engine.ts';
import type { TenantWorkspaceData } from '../../types/domain.ts';

function makeMinimalWorkspace(): TenantWorkspaceData {
  return {
    tenant: {
      id: 'tenant-resto-1',
      name: 'Resto Nusantara',
      slug: 'resto-nusantara',
      vertical: 'RESTORAN',
      taxEntity: 'WP_OP',
      isPkp: false,
      pb1Rate: '0.1000',
      annualGrossTurnover: '120000000.0000',
      settings: {},
    } as unknown as TenantWorkspaceData['tenant'],
    accounts: [],
    products: [
      {
        id: 'prod-nasi',
        tenantId: 'tenant-resto-1',
        sku: 'NG-01',
        name: 'Nasi Goreng Spesial',
        unit: 'porsi',
        sellingPrice: '35000.0000',
        costPriceAvg: '14000.0000',
        stockQty: '20.0000',
        warehouseQty: '10.0000',
        shelfQty: '10.0000',
        minStockAlert: '5.0000',
        itemType: 'PRODUCT',
        isActive: true,
      } as unknown as TenantWorkspaceData['products'][number],
    ],
    recipes: [],
    orders: [],
    inventoryMovements: [],
    journalEntries: [],
    expenses: [],
    salesReturns: [],
    fixedAssets: [],
    branches: [],
    branchStocks: [],
    tables: [],
    staff: [],
    crmCustomers: [],
    suppliers: [],
    purchaseOrders: [],
    promotions: [],
    cashierShifts: [],
    activityLogs: [],
    auditLogs: [],
  } as unknown as TenantWorkspaceData;
}

test('applyWorkspaceLiveDelta merges POS sale order, journals, movements, and stock onto monitoring device', () => {
  const ownerWs = makeMinimalWorkspace();
  const delta: WorkspaceLiveDeltaPayload = {
    originDeviceId: 'dev-cashier-1',
    tenantId: 'tenant-resto-1',
    action: 'POS_SALE',
    orders: [
      {
        id: 'ord-101',
        tenantId: 'tenant-resto-1',
        orderNumber: 'INV-101',
        orderSource: 'POS_CASHIER',
        customerName: 'Meja 3',
        subtotal: '70000.0000',
        discountAmount: '0.0000',
        taxAmount: '7000.0000',
        grandTotal: '77000.0000',
        paymentStatus: 'PAID',
        kitchenStatus: 'PENDING',
        items: [],
        createdAt: '2026-12-25T02:00:00.000Z',
      } as unknown as TenantWorkspaceData['orders'][number],
    ],
    journalEntries: [
      {
        id: 'je-101',
        tenantId: 'tenant-resto-1',
        entryNumber: 'JE-101',
        entryDate: '2026-12-25',
        description: 'Penjualan INV-101',
        sourceType: 'POS_SALE',
        sourceId: 'ord-101',
        status: 'POSTED',
        lines: [],
        createdAt: '2026-12-25T02:00:00.000Z',
      } as unknown as TenantWorkspaceData['journalEntries'][number],
    ],
    inventoryMovements: [
      {
        id: 'mov-101',
        tenantId: 'tenant-resto-1',
        productId: 'prod-nasi',
        movementType: 'OUT_SALE',
        qtyChange: '-2.0000',
        unitCost: '14000.0000',
        referenceId: 'ord-101',
        createdAt: '2026-12-25T02:00:00.000Z',
      },
    ],
    stockUpdates: [
      {
        productId: 'prod-nasi',
        stockQty: '18.0000',
        warehouseQty: '10.0000',
        shelfQty: '8.0000',
      },
    ],
    emittedAt: '2026-12-25T02:00:00.000Z',
  };

  // Owner device receives cashier's delta
  const res = applyWorkspaceLiveDelta(ownerWs, delta, 'dev-owner-phone');
  assert.equal(res.changed, true);
  assert.equal(res.ignoredOwnEcho, false);
  assert.equal(res.workspace.orders.length, 1);
  assert.equal(res.workspace.journalEntries.length, 1);
  assert.equal(res.workspace.inventoryMovements.length, 1);
  assert.equal(res.workspace.products[0]?.stockQty, '18.0000');
  assert.equal(res.workspace.products[0]?.shelfQty, '8.0000');

  // Re-applying same delta is 100% idempotent (no duplicate orders/journals)
  const repeat = applyWorkspaceLiveDelta(res.workspace, delta, 'dev-owner-phone');
  assert.equal(repeat.changed, false);
  assert.equal(repeat.workspace.orders.length, 1);
  assert.equal(repeat.workspace.journalEntries.length, 1);
});

test('applyWorkspaceLiveDelta ignores own echo when owner phone also creates a transaction', () => {
  const ownerWs = makeMinimalWorkspace();
  const delta: WorkspaceLiveDeltaPayload = {
    originDeviceId: 'dev-owner-phone',
    tenantId: 'tenant-resto-1',
    action: 'EXPENSE',
    expenses: [
      {
        id: 'exp-1',
        tenantId: 'tenant-resto-1',
        expenseAccountId: 'acc-6101',
        paymentAccountId: 'acc-1101',
        expenseDate: '2026-12-25',
        description: 'Beli gas LPG',
        amount: '45000.0000',
        withholdingTaxType: 'NONE',
        withholdingTaxAmount: '0.0000',
        customAttributes: {},
        createdAt: '2026-12-25T03:00:00.000Z',
      },
    ],
    emittedAt: '2026-12-25T03:00:00.000Z',
  };

  const ownEcho = applyWorkspaceLiveDelta(ownerWs, delta, 'dev-owner-phone');
  assert.equal(ownEcho.ignoredOwnEcho, true);
  assert.equal(ownEcho.changed, false);

  // Cashier device receives Owner's expense delta cleanly
  const cashierView = applyWorkspaceLiveDelta(ownerWs, delta, 'dev-cashier-1');
  assert.equal(cashierView.changed, true);
  assert.equal(cashierView.workspace.expenses.length, 1);
  assert.equal(cashierView.workspace.expenses[0]?.description, 'Beli gas LPG');
});

test('applyWorkspaceLiveDelta handles ORDER_VOID reversing journals cleanly', () => {
  const base = makeMinimalWorkspace();
  base.journalEntries = [
    {
      id: 'je-orig',
      tenantId: 'tenant-resto-1',
      entryNumber: 'JE-1',
      entryDate: '2026-12-25',
      description: 'Penjualan',
      sourceType: 'POS_SALE',
      sourceId: 'ord-1',
      status: 'POSTED',
      lines: [],
      createdAt: '2026-12-25T01:00:00.000Z',
    } as unknown as TenantWorkspaceData['journalEntries'][number],
  ];

  const voidDelta: WorkspaceLiveDeltaPayload = {
    originDeviceId: 'dev-cashier-1',
    tenantId: 'tenant-resto-1',
    action: 'ORDER_VOID',
    reversedJournalIds: ['je-orig'],
    journalEntries: [
      {
        id: 'je-rev',
        tenantId: 'tenant-resto-1',
        entryNumber: 'JE-2',
        entryDate: '2026-12-25',
        description: 'Reversal Void',
        sourceType: 'POS_SALE',
        sourceId: 'ord-1',
        status: 'POSTED',
        lines: [],
        createdAt: '2026-12-25T02:00:00.000Z',
      } as unknown as TenantWorkspaceData['journalEntries'][number],
    ],
    emittedAt: '2026-12-25T02:00:00.000Z',
  };

  const res = applyWorkspaceLiveDelta(base, voidDelta, 'dev-owner-phone');
  assert.equal(res.changed, true);
  assert.equal(res.workspace.journalEntries.length, 2);
  assert.equal(res.workspace.journalEntries.find((j) => j.id === 'je-orig')?.status, 'REVERSED');
});

test('extractStockUpdatesFromProducts detects only changed products', () => {
  const ws = makeMinimalWorkspace();
  const after = [
    { ...ws.products[0], stockQty: '17.0000', shelfQty: '7.0000' },
  ];
  const updates = extractStockUpdatesFromProducts(ws.products, after);
  assert.equal(updates.length, 1);
  assert.equal(updates[0]?.stockQty, '17.0000');
  assert.equal(updates[0]?.shelfQty, '7.0000');
});

test('computeAdaptivePollIntervalMs slows down smoothly when idle and throttles user channels', () => {
  const now = 1_000_000;
  assert.equal(
    computeAdaptivePollIntervalMs({ scope: 'user', lastActivityMs: now, nowMs: now }),
    25_000,
  );
  assert.equal(
    computeAdaptivePollIntervalMs({ scope: 'tenant', lastActivityMs: now - 10_000, nowMs: now }),
    2_500,
  );
  assert.equal(
    computeAdaptivePollIntervalMs({ scope: 'tenant', lastActivityMs: now - 120_000, nowMs: now }),
    6_000,
  );
  assert.equal(
    computeAdaptivePollIntervalMs({ scope: 'tenant', lastActivityMs: now - 400_000, nowMs: now }),
    15_000,
  );
});

test('resolveConnectionStatusPresentation distinguishes Offline, Hemat DB Live SSE, Reconnecting, and Real-Time DB', () => {
  const offline = resolveConnectionStatusPresentation({
    isOnline: false,
    syncMode: 'DAILY_SCHEDULED',
    sseStatus: 'DISCONNECTED',
    upstashEnabled: true,
    backupTimeLabel: '00:00 WITA',
  });
  assert.equal(offline.shortLabel, 'Offline · Lokal');
  assert.equal(offline.tone, 'amber');

  const saverLive = resolveConnectionStatusPresentation({
    isOnline: true,
    syncMode: 'DAILY_SCHEDULED',
    sseStatus: 'CONNECTED',
    ablyEnabled: true,
    activeDeviceCount: 2,
    upstashEnabled: false,
    backupTimeLabel: '00:00 WITA',
  });
  assert.equal(saverLive.shortLabel, 'Hemat DB · Live (2)');
  assert.equal(saverLive.tone, 'blue');
  assert.ok(saverLive.liveChannelLabel.includes('Ably Push Aktif'));

  const saverSolo = resolveConnectionStatusPresentation({
    isOnline: true,
    syncMode: 'DAILY_SCHEDULED',
    sseStatus: 'DISCONNECTED',
    ablyEnabled: true,
    ablySleepingSolo: true,
    activeDeviceCount: 1,
    minDevicesToActivate: 2,
    upstashEnabled: false,
    backupTimeLabel: '00:00 WITA',
  });
  assert.equal(saverSolo.shortLabel, 'Hemat DB · 1 Perangkat');
  assert.equal(saverSolo.tone, 'blue');
  assert.ok(saverSolo.liveChannelLabel.includes('Ably Tidur'));

  const saverConnecting = resolveConnectionStatusPresentation({
    isOnline: true,
    syncMode: 'DAILY_SCHEDULED',
    sseStatus: 'CONNECTING',
    upstashEnabled: false,
    backupTimeLabel: '00:00 WITA',
  });
  assert.equal(saverConnecting.shortLabel, 'Hemat DB · Menyambung');
  assert.equal(saverConnecting.tone, 'amber');

  const realtimeLive = resolveConnectionStatusPresentation({
    isOnline: true,
    syncMode: 'REALTIME',
    sseStatus: 'CONNECTED',
    ablyEnabled: true,
    activeDeviceCount: 3,
    upstashEnabled: false,
    backupTimeLabel: '00:00 WITA',
  });
  assert.equal(realtimeLive.shortLabel, 'Real-Time · Live');
  assert.equal(realtimeLive.tone, 'emerald');
});
