import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFmiSmiDmiOwnerReport,
  buildSalesTransactionReport,
  buildStockMovementReport,
  buildStockOpnameReport,
  buildTodayStockSummaryReport,
} from './owner-reports-engine';
import { resolveUniversalItemBarcode } from '../pdf/shelf-label-pdf';
import { buildEscPosBarcodeLabelCommands } from '../pos/bluetooth-escpos';
import type {
  Category,
  InventoryMovement,
  Order,
  Product,
  StockOpnameSession,
} from '../../types/domain';

const NOW = new Date('2026-12-25T10:00:00.000Z');

const SAMPLE_CATEGORIES: Category[] = [
  { id: 'cat-1', tenantId: 't1', name: 'Sembako', sortOrder: 1 },
  { id: 'cat-2', tenantId: 't1', name: 'Minuman', sortOrder: 2 },
];

const SAMPLE_PRODUCTS: Product[] = [
  {
    id: 'p1',
    tenantId: 't1',
    categoryId: 'cat-1',
    sku: 'BRS-001',
    barcodeQr: '8991234567890',
    name: 'Beras Pandan Wangi 5kg',
    itemType: 'RETAIL_GOODS',
    unit: 'sak',
    sellingPrice: '75000.0000',
    costPriceAvg: '62000.0000',
    stockQty: '10.0000',
    warehouseQty: '7.0000',
    shelfQty: '3.0000',
    minStockAlert: '4.0000',
    description: '',
    isLuxuryGoods: false,
    isTaxExempt: true,
    isAvailable: true,
    customAttributes: {},
    createdAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'p2',
    tenantId: 't1',
    categoryId: 'cat-2',
    sku: 'TEH-002',
    barcodeQr: '',
    name: 'Teh Tarik Racikan',
    itemType: 'RETAIL_GOODS',
    unit: 'btl',
    sellingPrice: '10000.0000',
    costPriceAvg: '6000.0000',
    stockQty: '2.0000',
    minStockAlert: '5.0000',
    description: '',
    isLuxuryGoods: false,
    isTaxExempt: false,
    isAvailable: true,
    customAttributes: {},
    createdAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'p3',
    tenantId: 't1',
    categoryId: 'cat-1',
    sku: 'KCP-003',
    barcodeQr: '',
    name: 'Kecap Manis Botol',
    itemType: 'RETAIL_GOODS',
    unit: 'btl',
    sellingPrice: '18000.0000',
    costPriceAvg: '14000.0000',
    stockQty: '0.0000',
    minStockAlert: '3.0000',
    description: '',
    isLuxuryGoods: false,
    isTaxExempt: false,
    isAvailable: true,
    customAttributes: {},
    createdAt: '2026-12-01T00:00:00.000Z',
  },
];

const SAMPLE_ORDERS: Order[] = [
  {
    id: 'o1',
    tenantId: 't1',
    orderNumber: 'INV-001',
    orderSource: 'POS_CASHIER',
    tableId: null,
    customerName: 'Umum',
    paymentStatus: 'PAID',
    kitchenStatus: 'SERVED',
    isReceiptPrinted: true,
    taxType: 'NONE',
    dppNilaiLain: '0.0000',
    totalCogs: '124000.0000',
    subtotal: '150000.0000',
    discountAmount: '0.0000',
    taxAmount: '0.0000',
    serviceCharge: '0.0000',
    grandTotal: '150000.0000',
    customAttributes: {},
    createdAt: '2026-12-25T08:00:00.000Z',
    items: [
      {
        id: 'oi1',
        orderId: 'o1',
        productId: 'p1',
        itemNameSnapshot: 'Beras Pandan Wangi 5kg',
        qty: '2.0000',
        unitPrice: '75000.0000',
        unitCogs: '62000.0000',
      },
    ],
    payment: {
      id: 'pay1',
      tenantId: 't1',
      orderId: 'o1',
      paymentMethod: 'QRIS_STATIC',
      amountPaid: '150000.0000',
      mdrFee: '0.0000',
      gatewayRefId: null,
      paidAt: '2026-12-25T08:00:00.000Z',
    },
  },
];

const SAMPLE_MOVEMENTS: InventoryMovement[] = [
  {
    id: 'm1',
    tenantId: 't1',
    productId: 'p1',
    movementType: 'IN_PURCHASE',
    qtyChange: '12.0000',
    unitCost: '62000.0000',
    referenceId: 'PO-001',
    actorName: 'Owner',
    notes: 'Kulakan pasar',
    createdAt: '2026-12-24T09:00:00.000Z',
  },
  {
    id: 'm2',
    tenantId: 't1',
    productId: 'p1',
    movementType: 'OUT_SALE',
    qtyChange: '-2.0000',
    unitCost: '62000.0000',
    referenceId: 'INV-001',
    actorName: 'Kasir',
    notes: 'Penjualan INV-001',
    createdAt: '2026-12-25T08:00:00.000Z',
  },
];

const SAMPLE_OPNAME: StockOpnameSession[] = [
  {
    id: 'so-1',
    tenantId: 't1',
    branchId: 'br-1',
    branchName: 'Toko Utama',
    sessionNumber: 'SO-2026-001',
    isBlindCount: true,
    status: 'APPROVED',
    totalVarianceValue: '-62000.0000',
    createdBy: 'Owner',
    createdAt: '2026-12-25T07:00:00.000Z',
    approvedAt: '2026-12-25T07:30:00.000Z',
    items: [
      {
        id: 'soi-1',
        productId: 'p1',
        productNameSnapshot: 'Beras Pandan Wangi 5kg',
        productName: 'Beras Pandan Wangi 5kg',
        sku: 'BRS-001',
        unit: 'sak',
        systemQtySnapshot: '11.0000',
        physicalQty: '10.0000',
        varianceQty: '-1.0000',
        unitCostSnapshot: '62000.0000',
        varianceValue: '-62000.0000',
      },
      {
        id: 'soi-2',
        productId: 'p2',
        productNameSnapshot: 'Teh Tarik Racikan',
        productName: 'Teh Tarik Racikan',
        sku: 'TEH-002',
        unit: 'btl',
        systemQtySnapshot: '2.0000',
        physicalQty: '2.0000',
        varianceQty: '0.0000',
        unitCostSnapshot: '6000.0000',
        varianceValue: '0.0000',
      },
    ],
  },
];

test('buildTodayStockSummaryReport accurately counts HABIS, MENIPIS, AMAN and exact Decimal inventory value', () => {
  const rep = buildTodayStockSummaryReport({
    products: SAMPLE_PRODUCTS,
    categories: SAMPLE_CATEGORIES,
    referenceNow: NOW,
  });

  assert.equal(rep.totalSkus, 3);
  assert.equal(rep.outOfStockCount, 1); // p3
  assert.equal(rep.lowStockCount, 1); // p2
  assert.equal(rep.healthyCount, 1); // p1
  // 10 * 62000 + 2 * 6000 + 0 * 14000 = 632000
  assert.equal(rep.totalInventoryValue, '632000.0000');
  assert.equal(rep.rows[0].status, 'HABIS');
  assert.equal(rep.rows[1].status, 'MENIPIS');
  assert.equal(rep.rows[2].status, 'AMAN');
});

test('buildSalesTransactionReport computes exact gross sales, COGS, profit, and payment breakdown', () => {
  const rep = buildSalesTransactionReport({
    orders: SAMPLE_ORDERS,
    products: SAMPLE_PRODUCTS,
    period: 'TODAY',
    referenceNow: NOW,
  });

  assert.equal(rep.paidOrdersCount, 1);
  assert.equal(rep.netSales, '150000.0000');
  assert.equal(rep.estimatedCogs, '124000.0000');
  assert.equal(rep.estimatedGrossProfit, '26000.0000');
  assert.equal(rep.paymentBreakdown[0].methodKey, 'QRIS');
  assert.equal(rep.topProducts[0].productId, 'p1');
});

test('buildStockMovementReport tracks exact qtyIn, qtyOut, and net change', () => {
  const rep = buildStockMovementReport({
    products: SAMPLE_PRODUCTS,
    inventoryMovements: SAMPLE_MOVEMENTS,
    period: '30D',
    referenceNow: NOW,
  });

  assert.equal(rep.totalEvents, 2);
  assert.equal(rep.totalQtyIn, '12.00');
  assert.equal(rep.totalQtyOut, '2.00');
  assert.equal(rep.netQtyChange, '10.00');
});

test('buildStockOpnameReport summarizes shortages, matches, and variance value', () => {
  const rep = buildStockOpnameReport({ sessions: SAMPLE_OPNAME });
  assert.equal(rep.totalSessions, 1);
  assert.equal(rep.approvedSessions, 1);
  assert.equal(rep.shortageCount, 1);
  assert.equal(rep.matchedCount, 1);
  assert.equal(rep.netVarianceValue, '-62000.0000');
});

test('buildFmiSmiDmiOwnerReport classifies products into FMI/SMI/DMI cleanly', () => {
  const rep = buildFmiSmiDmiOwnerReport({
    products: SAMPLE_PRODUCTS,
    orders: SAMPLE_ORDERS,
    lookbackDays: 30,
    referenceNow: NOW,
  });
  assert.equal(rep.items.length, 3);
  assert.equal(rep.fmiCount + rep.smiCount + rep.dmiCount, 3);
});

test('resolveUniversalItemBarcode keeps factory barcode and generates deterministic EAN-13 custom barcode for non-barcode items', () => {
  const factory = resolveUniversalItemBarcode(SAMPLE_PRODUCTS[0], 0);
  assert.equal(factory.isCustomGenerated, false);
  assert.equal(factory.code, '8991234567890');
  assert.equal(factory.isEan13, true);

  const custom1 = resolveUniversalItemBarcode(SAMPLE_PRODUCTS[1], 1);
  const custom2 = resolveUniversalItemBarcode(SAMPLE_PRODUCTS[1], 1);
  assert.equal(custom1.isCustomGenerated, true);
  assert.equal(custom1.isEan13, true);
  assert.equal(custom1.code.length, 13);
  assert.equal(custom1.code, custom2.code, 'Custom barcode must be deterministic across renders');

  const escPosBytes = buildEscPosBarcodeLabelCommands('Warung Uji', [
    {
      name: SAMPLE_PRODUCTS[1].name,
      priceLabel: 'Rp10.000',
      unitLabel: 'btl',
      barcode: custom1.code,
      mode: 'ITEM_TAG',
      copies: 2,
    },
  ]);
  assert.ok(escPosBytes.byteLength > 40, 'ESC/POS barcode command buffer must be non-empty');
});
