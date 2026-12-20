import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import {
  applyWorkspaceDelta,
  buildWorkspaceDeltaPayload,
  encodeSyncBodyMaybeGzip,
  parseAndValidateBackupJson,
  VERCEL_SAFE_PAYLOAD_BYTES,
} from './workspace-delta-sync.ts';
import type { Order, TenantWorkspaceData } from '../../types/domain.ts';

function createSampleOrder(id: string, total = '25000'): Order {
  return {
    id,
    tenantId: 'tenant-1',
    orderNumber: `INV-${id}`,
    createdAt: '2026-04-01T10:00:00.000Z',
    mode: 'TAKEAWAY',
    customerName: 'Pelanggan Umum',
    items: [
      {
        productId: 'prod-1',
        productName: 'Kopi Susu Aren',
        sku: 'KSA-001',
        qty: '1',
        unitPrice: total,
        unitCost: '8000',
        lineTotal: total,
      },
    ],
    subtotal: total,
    discountAmount: '0',
    serviceChargeAmount: '0',
    taxType: 'PB1_10',
    taxRate: '0.1',
    taxAmount: '2500',
    grandTotal: String(Number(total) + 2500),
    totalCogs: '8000',
    paymentMethod: 'CASH',
    paymentStatus: 'PAID',
    kitchenStatus: 'SERVED',
  } as unknown as Order;
}

function createSampleWorkspace(orderCount = 2): TenantWorkspaceData {
  const orders: Order[] = [];
  for (let i = 1; i <= orderCount; i++) {
    orders.push(createSampleOrder(`ord-${i}`, String(15000 + i * 1000)));
  }
  return {
    tenant: {
      id: 'tenant-1',
      name: 'Kedai Kopi Nusantara',
      slug: 'kedai-kopi-nusantara',
      vertical: 'FNB_CAFE',
      accountScope: 'REAL',
      ownerAccountId: 'cust-1',
      workspaceVersion: 4,
      taxEntity: 'WP_OP_UMKM',
      isPkp: false,
      serviceChargeRate: '0',
      pb1Rate: '0.1',
      annualGrossTurnover: '120000000',
      thermalPaperWidth: '58mm',
      autoPrintQrOrders: false,
      qrisMdrRate: '0.007',
      settings: {
        syncPolicy: {
          mode: 'DAILY_SCHEDULED',
          dailyBackupHour: 22,
          dailyBackupMinute: 0,
          syncMasterCatalogOnLogin: true,
          lastAutoBackupAt: null,
        },
      },
    },
    categories: [{ id: 'cat-1', name: 'Minuman' }],
    products: [
      {
        id: 'prod-1',
        name: 'Kopi Susu Aren',
        sku: 'KSA-001',
        categoryId: 'cat-1',
        sellPrice: '25000',
        costPrice: '8000',
        stock: '50',
        unit: 'cup',
        isActive: true,
      },
    ],
    accounts: [
      { id: 'acc-1', code: '1101', name: 'Kas Tunai', category: 'ASSET', normalBalance: 'DEBIT' },
    ],
    orders,
    inventoryMovements: [
      {
        id: 'mov-1',
        productId: 'prod-1',
        movementType: 'OUT_SALE',
        qtyDelta: '-1',
        unitCost: '8000',
        reference: 'INV-ord-1',
        createdAt: '2026-04-01T10:00:00.000Z',
      },
    ],
    journalEntries: [
      {
        id: 'jr-1',
        tenantId: 'tenant-1',
        entryDate: '2026-04-01',
        reference: 'INV-ord-1',
        description: 'Penjualan Kopi',
        lines: [
          { accountId: 'acc-1', debit: '27500', credit: '0' },
        ],
        createdAt: '2026-04-01T10:00:00.000Z',
      },
    ],
    activityLogs: [],
  } as unknown as TenantWorkspaceData;
}

test('buildWorkspaceDeltaPayload + applyWorkspaceDelta sends only new/modified records and stamps lastAutoBackupAt', () => {
  const baseWs = createSampleWorkspace(50);
  const newOrder = createSampleOrder('ord-51', '42000');
  const updatedOrder1: Order = { ...baseWs.orders[0], customerName: 'Budi Santoso' };
  const nextWs: TenantWorkspaceData = {
    ...baseWs,
    orders: [newOrder, updatedOrder1, ...baseWs.orders.slice(1, 49)], // deleted ord-50
  };

  const backupStamp = '2026-04-01T22:05:00.000Z';
  const delta = buildWorkspaceDeltaPayload(baseWs, nextWs, { backupStampIso: backupStamp });

  assert.equal(delta.kind, 'DELTA_V1');
  assert.equal(delta.upsertedOrders.length, 2, 'only new ord-51 and modified ord-1 should be transmitted');
  assert.deepEqual(delta.deletedOrderIds, ['ord-50']);

  const merged = applyWorkspaceDelta(baseWs, delta);
  assert.equal(merged.orders.length, 50);
  assert.equal(merged.orders[0].id, 'ord-51');
  assert.equal(merged.orders.find((o) => o.id === 'ord-1')?.customerName, 'Budi Santoso');
  assert.equal(merged.orders.find((o) => o.id === 'ord-50'), undefined);
  assert.equal(merged.tenant.settings?.syncPolicy?.lastAutoBackupAt, backupStamp);

  // Idempotency check: applying same delta twice yields identical order count
  const mergedAgain = applyWorkspaceDelta(merged, delta);
  assert.equal(mergedAgain.orders.length, 50);
});

test('encodeSyncBodyMaybeGzip compresses multi-MB workspace by >80% (well below Vercel 4.5 MB limit)', async () => {
  // Simulate a large workspace (~3.5 MB raw JSON) with thousands of orders
  const hugeWs = createSampleWorkspace(6000);
  const encoded = await encodeSyncBodyMaybeGzip({ workspace: hugeWs });

  assert.ok(encoded.rawBytes > 2_000_000, `Expected >2 MB raw payload, got ${encoded.rawBytes}`);
  assert.equal(encoded.isGzip, true);
  assert.ok(
    encoded.wireBytes < encoded.rawBytes * 0.2,
    `Expected >80% compression, got ${encoded.wireBytes} / ${encoded.rawBytes}`,
  );
  assert.ok(
    encoded.wireBytes < VERCEL_SAFE_PAYLOAD_BYTES,
    `Expected wire payload under Vercel safe limit (${VERCEL_SAFE_PAYLOAD_BYTES}), got ${encoded.wireBytes}`,
  );

  // Verify server-side zlib.gunzipSync decodes it cleanly back to identical JSON
  const decompressed = zlib.gunzipSync(Buffer.from(encoded.body as Uint8Array)).toString('utf8');
  const parsed = JSON.parse(decompressed) as { workspace: TenantWorkspaceData };
  assert.equal(parsed.workspace.orders.length, 6000);
});

test('parseAndValidateBackupJson validates backup files and rebinds tenant isolation fields safely', () => {
  const sourceWs = createSampleWorkspace(3);
  const wrappedJson = JSON.stringify({
    exportedAt: '2026-04-01T15:00:00.000Z',
    tenantId: 'old-tenant-999',
    tenantName: 'Kedai Kopi Lama',
    workspace: sourceWs,
  });

  const parsed = parseAndValidateBackupJson(wrappedJson, {
    tenantId: 'active-tenant-abc',
    accountScope: 'REAL',
    ownerAccountId: 'owner-xyz',
    slug: 'kedai-aktif',
  });

  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.productCount, 1);
    assert.equal(parsed.orderCount, 3);
    assert.equal(parsed.journalCount, 1);
    assert.equal(parsed.accountCount, 1);
    assert.equal(parsed.workspace.tenant.id, 'active-tenant-abc');
    assert.equal(parsed.workspace.tenant.ownerAccountId, 'owner-xyz');
    assert.equal(parsed.workspace.orders[0].tenantId, 'active-tenant-abc');
    assert.equal(parsed.workspace.journalEntries[0].tenantId, 'active-tenant-abc');
  }

  // Reject invalid JSON
  const badJson = parseAndValidateBackupJson('{not valid json', { tenantId: 'active-tenant-abc' });
  assert.equal(badJson.ok, false);

  // Reject missing required arrays
  const missingOrders = parseAndValidateBackupJson(
    JSON.stringify({ tenant: { name: 'Toko' }, products: [], accounts: [] }),
    { tenantId: 'active-tenant-abc' },
  );
  assert.equal(missingOrders.ok, false);
});

test('encodeSyncBodyMaybeGzip base64_envelope mode produces CapacitorHttp-safe JSON string that gunzips cleanly', async () => {
  const hugeWs = createSampleWorkspace(1200);
  const encoded = await encodeSyncBodyMaybeGzip(
    { workspace: hugeWs },
    { transportMode: 'base64_envelope' },
  );

  assert.equal(encoded.isGzip, false, 'base64_envelope must not require binary Content-Encoding: gzip header');
  assert.equal(encoded.isBase64Envelope, true, 'base64_envelope flag must be true');
  assert.equal(typeof encoded.body, 'string', 'base64_envelope must emit a UTF-8 JSON string for CapacitorHttp');
  assert.ok(encoded.wireBytes < encoded.rawBytes * 0.35, 'base64_envelope must still shrink payload significantly');

  const envelope = JSON.parse(encoded.body as string) as { __gzipBase64?: string };
  assert.ok(typeof envelope.__gzipBase64 === 'string' && envelope.__gzipBase64.length > 0);

  const decoded = JSON.parse(
    zlib.gunzipSync(Buffer.from(envelope.__gzipBase64, 'base64')).toString('utf8'),
  ) as { workspace: TenantWorkspaceData };
  assert.equal(decoded.workspace.orders.length, 1200);
});

