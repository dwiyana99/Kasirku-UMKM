import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { PartitionedTenantDatabase } from './tenant-db.ts';
import {
  ACID_OPERATION_MATRIX,
  commitWorkspaceAcid,
  validateWorkspaceAcidInvariants,
  withTenantLock,
} from './acid-transaction-manager.ts';
import type { TenantWorkspaceData } from '../../types/domain.ts';

function buildMinimalWorkspace(tenantId: string): TenantWorkspaceData {
  return {
    tenant: {
      id: tenantId,
      name: 'Warung ACID Test',
      slug: `warung-${tenantId}`,
      vertical: 'WARUNG_SEMBAKO',
      taxEntity: 'WP_OP',
      isPkp: false,
      npwp16: '0000000000000000',
      nitku22: '0000000000000000000000',
      address: 'Jl. ACID No. 1',
      receiptFooter: 'Terima kasih',
      cumulativeTurnoverPriorMonths: '0.0000',
      serviceChargeRate: '0.0000',
      activeModules: ['POS_BASIC', 'ACCOUNTING_FULL'],
      accountScope: 'REAL',
      ownerAccountId: 'cust-acid-1',
      settings: {
        autoPrintQrOrders: false,
        thermalPaperWidth: '58mm',
        qrisMdrRate: '0.0070',
      },
      createdAt: new Date().toISOString(),
    },
    branches: [],
    branchStocks: [],
    stockTransfers: [],
    suppliers: [],
    purchaseOrders: [],
    stockOpnameSessions: [],
    customFields: [],
    recipes: [],
    categories: [],
    products: [
      {
        id: 'prod-1',
        tenantId,
        categoryId: 'cat-1',
        sku: 'BRS-01',
        barcodeQr: '8991234567890',
        name: 'Beras 5kg',
        description: 'Beras medium 5kg',
        itemType: 'RETAIL_GOODS',
        unit: 'karung',
        sellingPrice: '75000.0000',
        costPriceAvg: '65000.0000',
        stockQty: '10.0000',
        minStockAlert: '2.0000',
        isLuxuryGoods: false,
        isTaxExempt: true,
        isAvailable: true,
        customAttributes: {},
        createdAt: new Date().toISOString(),
      },
    ],
    inventoryMovements: [],
    tables: [],
    orders: [],
    expenses: [],
    fixedAssets: [],
    accounts: [],
    journalEntries: [
      {
        id: 'je-1',
        tenantId,
        entryNumber: 'JRN-20260101-0001',
        entryDate: '2026-01-01',
        sourceModule: 'POS',
        sourceId: 'ord-1',
        description: 'Penjualan Tunai Beras',
        status: 'POSTED',
        reversedEntryId: null,
        createdAt: new Date().toISOString(),
        lines: [
          {
            id: 'ln-1',
            journalEntryId: 'je-1',
            accountId: 'acc-1101',
            accountCodeSnapshot: '1101',
            accountNameSnapshot: 'Kas Tunai',
            debit: '75000.0000',
            credit: '0.0000',
          },
          {
            id: 'ln-2',
            journalEntryId: 'je-1',
            accountId: 'acc-4101',
            accountCodeSnapshot: '4101',
            accountNameSnapshot: 'Pendapatan Penjualan',
            debit: '0.0000',
            credit: '75000.0000',
          },
        ],
      },
    ],
    boardingRooms: [],
    boardingTenants: [],
    boardingInvoices: [],
    agroBatches: [],
    cashierShifts: [],
    auditLogs: [],
    promotions: [],
    priceTiers: [],
    crmCustomers: [],
    staffAccounts: [],
    activityLogs: [],
  };
}

describe('Full ACID Transaction Manager', () => {
  it('CONSISTENCY: accepts balanced double-entry journals and rejects unbalanced Debit != Credit', () => {
    const validWs = buildMinimalWorkspace('tenant-consistency-ok');
    const ok = validateWorkspaceAcidInvariants(validWs);
    assert.equal(ok.valid, true);
    assert.equal(ok.errors.length, 0);

    const unbalancedWs = buildMinimalWorkspace('tenant-consistency-bad');
    unbalancedWs.journalEntries[0].lines[1].credit = '74000.0000'; // Rp1.000 imbalance!
    const fail = validateWorkspaceAcidInvariants(unbalancedWs);
    assert.equal(fail.valid, false);
    assert.match(fail.errors[0], /tidak seimbang/i);

    const singleLineWs = buildMinimalWorkspace('tenant-consistency-single');
    singleLineWs.journalEntries[0].lines = [singleLineWs.journalEntries[0].lines[0]];
    const failSingle = validateWorkspaceAcidInvariants(singleLineWs);
    assert.equal(failSingle.valid, false);
    assert.match(failSingle.errors[0], /minimal harus memiliki 2 baris/i);
  });

  it('ISOLATION: withTenantLock serializes concurrent writes for same tenant without lost updates', async () => {
    let counter = 0;
    const orderLog: number[] = [];

    await Promise.all(
      Array.from({ length: 8 }, (_, idx) =>
        withTenantLock('tenant-race-1', async () => {
          const snapshot = counter;
          await new Promise((r) => setTimeout(r, 8));
          counter = snapshot + 1;
          orderLog.push(idx);
        }),
      ),
    );

    assert.equal(counter, 8, 'All 8 concurrent mutations must preserve every increment');
    assert.deepEqual(orderLog, [0, 1, 2, 3, 4, 5, 6, 7], 'FIFO order must be preserved');
  });

  it('ISOLATION (OCC): prevents Cashier B from silently overwriting Cashier A via HTTP 409 VERSION_CONFLICT', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kasirakun-acid-occ-'));
    try {
      const db = new PartitionedTenantDatabase(tmpDir);
      const baseWs = buildMinimalWorkspace('tenant-occ-1');

      // Initial commit -> v1
      const commit1 = await commitWorkspaceAcid({
        tenantDb: db,
        scope: 'REAL',
        ownerAccountId: 'cust-acid-1',
        incomingWorkspace: baseWs,
        idempotencyKey: 'tx-init-1',
      });
      assert.equal(commit1.ok, true);
      if (!commit1.ok) return;
      assert.equal(commit1.workspaceVersion, 1);

      // Cashier A commits based on v1 -> succeeds as v2
      const cashierAWs = structuredClone(commit1.workspace);
      cashierAWs.products[0].stockQty = '9.0000';
      const commitA = await commitWorkspaceAcid({
        tenantDb: db,
        scope: 'REAL',
        ownerAccountId: 'cust-acid-1',
        incomingWorkspace: cashierAWs,
        expectedVersion: 1,
        idempotencyKey: 'tx-cashier-a',
      });
      assert.equal(commitA.ok, true);
      if (!commitA.ok) return;
      assert.equal(commitA.workspaceVersion, 2);

      // Cashier B still holds stale v1 -> MUST fail with 409 VERSION_CONFLICT and return latestWorkspace (v2)
      const cashierBWs = structuredClone(commit1.workspace);
      cashierBWs.products[0].stockQty = '8.0000';
      const commitB = await commitWorkspaceAcid({
        tenantDb: db,
        scope: 'REAL',
        ownerAccountId: 'cust-acid-1',
        incomingWorkspace: cashierBWs,
        expectedVersion: 1,
        idempotencyKey: 'tx-cashier-b',
      });
      assert.equal(commitB.ok, false);
      if (commitB.ok) return;
      assert.equal(commitB.status, 409);
      assert.equal(commitB.code, 'VERSION_CONFLICT');
      assert.equal(commitB.currentVersion, 2);
      assert.equal(commitB.latestWorkspace?.products[0].stockQty, '9.0000');

      // Disk MUST still contain Cashier A's committed stock (9.0000), untouched by Cashier B
      const persisted = db.findWorkspaceByTenantId('tenant-occ-1');
      assert.equal(persisted?.workspace.products[0].stockQty, '9.0000');
      assert.equal(persisted?.workspace.tenant.workspaceVersion, 2);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('ATOMICITY & IDEMPOTENCY: replays identical Idempotency-Key safely and rejects payload tampering with 409', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kasirakun-acid-idem-'));
    try {
      const db = new PartitionedTenantDatabase(tmpDir);
      const ws = buildMinimalWorkspace('tenant-idem-1');

      const first = await commitWorkspaceAcid({
        tenantDb: db,
        scope: 'REAL',
        ownerAccountId: 'cust-acid-1',
        incomingWorkspace: ws,
        idempotencyKey: 'pos-checkout-999',
      });
      assert.equal(first.ok, true);
      if (!first.ok) return;
      assert.equal(first.workspaceVersion, 1);
      assert.equal(first.idempotencyReplayed, false);

      // Exact network retry with same Idempotency-Key & same payload -> replayed cleanly, version stays 1
      const replay = await commitWorkspaceAcid({
        tenantDb: db,
        scope: 'REAL',
        ownerAccountId: 'cust-acid-1',
        incomingWorkspace: ws,
        expectedVersion: 0,
        idempotencyKey: 'pos-checkout-999',
      });
      assert.equal(replay.ok, true);
      if (!replay.ok) return;
      assert.equal(replay.idempotencyReplayed, true);
      assert.equal(replay.workspaceVersion, 1);

      // Reusing same Idempotency-Key with DIFFERENT payload -> blocked with 409 IDEMPOTENCY_KEY_CONFLICT
      const alteredWs = structuredClone(ws);
      alteredWs.products[0].sellingPrice = '99000.0000';
      const tampered = await commitWorkspaceAcid({
        tenantDb: db,
        scope: 'REAL',
        ownerAccountId: 'cust-acid-1',
        incomingWorkspace: alteredWs,
        idempotencyKey: 'pos-checkout-999',
      });
      assert.equal(tampered.ok, false);
      if (tampered.ok) return;
      assert.equal(tampered.status, 409);
      assert.equal(tampered.code, 'IDEMPOTENCY_KEY_CONFLICT');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('ATOMICITY & CONSISTENCY: rejects unbalanced journal commit with 422 without modifying stored data', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kasirakun-acid-422-'));
    try {
      const db = new PartitionedTenantDatabase(tmpDir);
      const ws = buildMinimalWorkspace('tenant-422-1');
      const init = await commitWorkspaceAcid({
        tenantDb: db,
        scope: 'REAL',
        ownerAccountId: 'cust-acid-1',
        incomingWorkspace: ws,
      });
      assert.equal(init.ok, true);

      const broken = structuredClone(ws);
      broken.journalEntries[0].lines[0].debit = '80000.0000';
      const rejected = await commitWorkspaceAcid({
        tenantDb: db,
        scope: 'REAL',
        ownerAccountId: 'cust-acid-1',
        incomingWorkspace: broken,
        expectedVersion: 1,
      });
      assert.equal(rejected.ok, false);
      if (rejected.ok) return;
      assert.equal(rejected.status, 422);
      assert.equal(rejected.code, 'INVARIANT_VIOLATION');

      // Persisted state remains untouched at v1 with balanced 75000
      const stored = db.findWorkspaceByTenantId('tenant-422-1');
      assert.equal(stored?.workspace.tenant.workspaceVersion, 1);
      assert.equal(stored?.workspace.journalEntries[0].lines[0].debit, '75000.0000');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('ACID Operation Matrix explicitly distinguishes STRICT_ACID vs NON_ACID operations', () => {
    const strictOps = ACID_OPERATION_MATRIX.filter((m) => m.acidLevel === 'STRICT_ACID');
    const nonAcidOps = ACID_OPERATION_MATRIX.filter((m) => m.acidLevel !== 'STRICT_ACID');
    assert.ok(strictOps.length >= 6);
    assert.ok(nonAcidOps.length >= 2);
  });
});
