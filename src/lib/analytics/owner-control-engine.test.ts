import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeProductExpiryAndMargins,
  computeRevenueTargetProgress,
  detectCashierLeakageAlerts,
} from './owner-control-engine.ts';
import type { CashierShift, Order, Product, SalesReturnRecord } from '../../types/domain.ts';

function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: overrides.id ?? 'ord-1',
    tenantId: 'ten-1',
    orderNumber: overrides.orderNumber ?? 'INV-001',
    orderSource: 'POS_CASHIER',
    tableId: null,
    customerName: 'Pelanggan',
    subtotal: overrides.subtotal ?? '100000.0000',
    discountAmount: overrides.discountAmount ?? '0.0000',
    serviceCharge: '0.0000',
    taxType: 'NONE',
    dppNilaiLain: '0.0000',
    taxAmount: '0.0000',
    grandTotal: overrides.grandTotal ?? '100000.0000',
    totalCogs: '60000.0000',
    paymentStatus: overrides.paymentStatus ?? 'PAID',
    kitchenStatus: 'SERVED',
    isReceiptPrinted: false,
    items: [],
    customAttributes: {},
    createdAt: overrides.createdAt ?? '2026-04-15T10:00:00.000Z',
  };
}

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: overrides.id ?? 'prod-1',
    tenantId: 'ten-1',
    categoryId: null,
    sku: overrides.sku ?? 'SKU-001',
    barcodeQr: '89910001',
    name: overrides.name ?? 'Susu UHT 1L',
    description: '',
    itemType: overrides.itemType ?? 'RETAIL_GOODS',
    unit: 'pcs',
    sellingPrice: overrides.sellingPrice ?? '20000.0000',
    costPriceAvg: overrides.costPriceAvg ?? '15000.0000',
    stockQty: overrides.stockQty ?? '10.0000',
    minStockAlert: '2.0000',
    isLuxuryGoods: false,
    isTaxExempt: false,
    isAvailable: overrides.isAvailable ?? true,
    expiryDate: overrides.expiryDate,
    customAttributes: overrides.customAttributes ?? {},
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

describe('Owner Control Engine (Targets, Expiry/Margin, Cashier Leakage)', () => {
  it('computes daily and monthly revenue target progress accurately with Decimal.js', () => {
    const refDate = new Date(2026, 3, 15, 14, 0, 0); // 15 April 2026
    const orders: Order[] = [
      makeOrder({ id: 'o1', grandTotal: '300000.0000', createdAt: new Date(2026, 3, 15, 9, 0).toISOString() }),
      makeOrder({ id: 'o2', grandTotal: '250000.0000', createdAt: new Date(2026, 3, 15, 11, 0).toISOString() }),
      makeOrder({ id: 'o3', grandTotal: '450000.0000', createdAt: new Date(2026, 3, 10, 10, 0).toISOString() }),
      makeOrder({ id: 'o4', grandTotal: '999999.0000', paymentStatus: 'VOID', createdAt: new Date(2026, 3, 15, 12, 0).toISOString() }),
    ];

    const progress = computeRevenueTargetProgress({
      orders,
      dailyTarget: '500000',
      monthlyTarget: '2000000',
      referenceDate: refDate,
    });

    assert.equal(progress.daily.achieved, '550000.0000');
    assert.equal(progress.daily.progressPct, 110);
    assert.equal(progress.daily.clampedBarPct, 100);
    assert.equal(progress.daily.remaining, '0.0000');
    assert.equal(progress.daily.status, 'TERCAPAI');

    assert.equal(progress.monthly.achieved, '1000000.0000');
    assert.equal(progress.monthly.progressPct, 50);
    assert.equal(progress.monthly.remaining, '1000000.0000');
    assert.equal(progress.monthly.status, 'SESUAI_TARGET');
  });

  it('detects expired, critical 7-day, 30-day warning stock and lowest-margin / loss-making products', () => {
    const refDate = new Date(2026, 3, 15, 12, 0, 0); // 2026-04-15
    const products: Product[] = [
      makeProduct({
        id: 'p-exp',
        name: 'Roti Tawar',
        expiryDate: '2026-04-13', // -2 days -> EXPIRED
        stockQty: '4.0000',
        costPriceAvg: '10000.0000',
        sellingPrice: '15000.0000',
      }),
      makeProduct({
        id: 'p-crit',
        name: 'Susu Segar',
        expiryDate: '2026-04-20', // +5 days -> CRITICAL_7D
        stockQty: '5.0000',
        costPriceAvg: '18000.0000',
        sellingPrice: '17000.0000', // RUGI (-5.9%)
      }),
      makeProduct({
        id: 'p-warn',
        name: 'Yogurt Cup',
        customAttributes: { expiryDate: '2026-05-05' }, // +20 days -> WARNING_30D
        stockQty: '6.0000',
        costPriceAvg: '9000.0000',
        sellingPrice: '10000.0000', // 10% TIPIS
      }),
      makeProduct({
        id: 'p-ok',
        name: 'Beras 5kg',
        expiryDate: '2026-12-31',
        stockQty: '20.0000',
        costPriceAvg: '55000.0000',
        sellingPrice: '75000.0000', // 26.7% healthy
      }),
    ];

    const health = analyzeProductExpiryAndMargins({ products, referenceDate: refDate });
    assert.equal(health.expiredCount, 1);
    assert.equal(health.critical7dCount, 1);
    assert.equal(health.warning30dCount, 1);
    assert.equal(health.expiringItems.length, 3);
    assert.equal(health.expiringItems[0].productId, 'p-exp');
    assert.equal(health.totalExpiryValueAtRisk, '184000.0000'); // 4*10k + 5*18k + 6*9k

    assert.equal(health.lossMakingCount, 1);
    assert.equal(health.thinMarginCount, 1);
    assert.equal(health.lowMarginItems.length, 2);
    assert.equal(health.lowMarginItems[0].productId, 'p-crit');
    assert.equal(health.lowMarginItems[0].severity, 'RUGI');
    assert.equal(health.lowMarginItems[1].productId, 'p-warn');
    assert.equal(health.lowMarginItems[1].severity, 'TIPIS');
  });

  it('detects cashier leakage alerts for abnormal discounts, elevated returns/voids, and negative shift variance', () => {
    const refDate = new Date(2026, 3, 15, 18, 0, 0);
    const orders: Order[] = [
      makeOrder({
        id: 'o-disc',
        orderNumber: 'INV-DISC-1',
        subtotal: '200000.0000',
        discountAmount: '60000.0000', // 30% discount
        grandTotal: '140000.0000',
        createdAt: new Date(2026, 3, 15, 10, 0).toISOString(),
      }),
      makeOrder({
        id: 'o-void',
        paymentStatus: 'VOID',
        createdAt: new Date(2026, 3, 14, 15, 0).toISOString(),
      }),
    ];
    const returns: SalesReturnRecord[] = [
      {
        id: 'ret-1',
        tenantId: 'ten-1',
        returnNumber: 'RET-001',
        orderId: 'o-disc',
        orderNumber: 'INV-DISC-1',
        customerName: 'Budi',
        reason: 'BARANG_RUSAK',
        refundAccountCode: '1101',
        subtotalRefund: '50000.0000',
        taxReversed: '0.0000',
        totalRefundAmount: '50000.0000',
        totalCogsRestored: '30000.0000',
        journalEntryId: 'je-1',
        items: [],
        processedByName: 'Kasir A',
        createdAt: new Date(2026, 3, 15, 11, 0).toISOString(),
      },
    ];
    const shifts: CashierShift[] = [
      {
        id: 'sh-1',
        tenantId: 'ten-1',
        cashierName: 'Kasir A',
        cashierEmail: 'kasir@toko.id',
        openingCash: '200000.0000',
        expectedCash: '500000.0000',
        actualClosingCash: '440000.0000',
        cashVariance: '-60000.0000',
        status: 'CLOSED',
        openedAt: new Date(2026, 3, 14, 8, 0).toISOString(),
        closedAt: new Date(2026, 3, 14, 20, 0).toISOString(),
      },
    ];

    const alerts = detectCashierLeakageAlerts({
      orders,
      salesReturns: returns,
      cashierShifts: shifts,
      referenceDate: refDate,
    });

    assert.equal(alerts.length, 3);
    assert.ok(alerts.some((a) => a.category === 'DISKON'));
    assert.ok(alerts.some((a) => a.category === 'RETUR_VOID'));
    assert.ok(alerts.some((a) => a.category === 'SELISIH_KAS' && a.severity === 'HIGH'));
  });
});
