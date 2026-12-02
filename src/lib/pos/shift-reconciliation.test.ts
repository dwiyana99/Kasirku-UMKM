import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeLiveShiftReconciliation,
  isCashierShiftRecommendedForVertical,
  resolveCashierShiftModeEnabled,
} from './shift-reconciliation.ts';
import type { CashierShift, OperationalExpense, Order, Tenant } from '../../types/domain.ts';

function makeOrder(overrides: Partial<Order> & { id: string }): Order {
  const { id, ...rest } = overrides;
  const total = rest.grandTotal ?? '100000.0000';
  return {
    id,
    tenantId: 't-1',
    branchId: 'br-1',
    orderNumber: `ORD-${id}`,
    orderSource: 'POS_CASHIER',
    customerName: 'Pembeli Umum',
    tableId: null,
    items: [],
    subtotal: total,
    discountAmount: '0.0000',
    serviceCharge: '0.0000',
    taxType: 'NONE',
    dppNilaiLain: '0.0000',
    taxAmount: '0.0000',
    grandTotal: total,
    totalCogs: '0.0000',
    paymentStatus: 'PAID',
    kitchenStatus: 'SERVED',
    isReceiptPrinted: false,
    customAttributes: {},
    createdAt: '2026-11-30T09:00:00.000Z',
    payment: {
      id: `pay-${id}`,
      tenantId: 't-1',
      orderId: id,
      paymentMethod: 'CASH',
      amountPaid: total,
      mdrFee: '0.0000',
      gatewayRefId: null,
      paidAt: '2026-11-30T09:00:00.000Z',
    },
    ...rest,
  };
}

function makeExpense(overrides: Partial<OperationalExpense> & { id: string }): OperationalExpense {
  const { id, ...rest } = overrides;
  return {
    id,
    tenantId: 't-1',
    branchId: 'br-1',
    expenseAccountId: 'acc-6101',
    paymentAccountId: 'acc-1101',
    paymentAccountCode: '1101',
    expenseDate: '2026-11-30',
    description: 'Beli kantong plastik',
    amount: '15000.0000',
    withholdingTaxType: 'NONE',
    withholdingTaxAmount: '0.0000',
    customAttributes: {},
    createdAt: '2026-11-30T10:00:00.000Z',
    ...rest,
  };
}

describe('Cashier Shift & Daily Cash/QRIS Reconciliation Engine', () => {
  it('hides shift mode by default for non-counter verticals and shows for retail/F&B', () => {
    assert.equal(isCashierShiftRecommendedForVertical('WARUNG_SEMBAKO'), true);
    assert.equal(isCashierShiftRecommendedForVertical('TOKO_RETAIL'), true);
    assert.equal(isCashierShiftRecommendedForVertical('RESTORAN'), true);
    assert.equal(isCashierShiftRecommendedForVertical('BARBERSHOP'), true);

    assert.equal(isCashierShiftRecommendedForVertical('FREELANCE'), false);
    assert.equal(isCashierShiftRecommendedForVertical('KOST_KONTRAKAN'), false);
    assert.equal(isCashierShiftRecommendedForVertical('HOMESTAY_VILLA'), false);
    assert.equal(isCashierShiftRecommendedForVertical('RENTAL_KENDARAAN'), false);
    assert.equal(isCashierShiftRecommendedForVertical('SEWA_GARASI'), false);
    assert.equal(isCashierShiftRecommendedForVertical('MANUFAKTUR_KECIL'), false);
  });

  it('respects explicit enableCashierShiftMode override per tenant', () => {
    const soloWarung: Pick<Tenant, 'vertical' | 'settings'> = {
      vertical: 'WARUNG_SEMBAKO',
      settings: {
        autoPrintQrOrders: false,
        thermalPaperWidth: '58mm',
        qrisMdrRate: '0.007',
        enableCashierShiftMode: false,
      },
    };
    assert.equal(resolveCashierShiftModeEnabled(soloWarung), false);

    const freelanceWithDrawer: Pick<Tenant, 'vertical' | 'settings'> = {
      vertical: 'FREELANCE',
      settings: {
        autoPrintQrOrders: false,
        thermalPaperWidth: '58mm',
        qrisMdrRate: '0.007',
        enableCashierShiftMode: true,
      },
    };
    assert.equal(resolveCashierShiftModeEnabled(freelanceWithDrawer), true);
  });

  it('syncs Tunai, QRIS Dinamis (DOKU), cash expenses, and computes PAS/LEBIH/KURANG for an active shift', () => {
    const activeShift: CashierShift = {
      id: 'shift-1',
      tenantId: 't-1',
      branchId: 'br-1',
      cashierName: 'Siti Kasir',
      cashierEmail: 'kasir@warung.id',
      openingCash: '200000.0000',
      expectedCash: '200000.0000',
      status: 'OPEN',
      openedAt: '2026-11-30T08:00:00.000Z',
    };

    const orders: Order[] = [
      // Before shift opened -> excluded
      makeOrder({ id: 'old', grandTotal: '90000.0000', createdAt: '2026-11-30T07:30:00.000Z' }),
      // Voided -> excluded
      makeOrder({
        id: 'voided',
        grandTotal: '50000.0000',
        paymentStatus: 'VOID',
        createdAt: '2026-11-30T08:30:00.000Z',
      }),
      // Unpaid open bill -> excluded
      makeOrder({
        id: 'openbill',
        grandTotal: '75000.0000',
        paymentStatus: 'UNPAID',
        createdAt: '2026-11-30T08:45:00.000Z',
      }),
      // Other branch -> excluded
      makeOrder({
        id: 'other-br',
        branchId: 'br-2',
        grandTotal: '40000.0000',
        createdAt: '2026-11-30T09:00:00.000Z',
      }),
      // Valid CASH orders during shift: 120.000 + 80.000 = 200.000
      makeOrder({
        id: 'cash-1',
        grandTotal: '120000.0000',
        createdAt: '2026-11-30T09:15:00.000Z',
      }),
      makeOrder({
        id: 'cash-2',
        grandTotal: '80000.0000',
        createdAt: '2026-11-30T10:15:00.000Z',
      }),
      // Valid QRIS_DYNAMIC (DOKU) order during shift: 150.000 (does NOT enter physical cash drawer)
      makeOrder({
        id: 'qris-1',
        grandTotal: '150000.0000',
        createdAt: '2026-11-30T11:00:00.000Z',
        payment: {
          id: 'pay-qris-1',
          tenantId: 't-1',
          orderId: 'qris-1',
          paymentMethod: 'QRIS_DYNAMIC',
          amountPaid: '150000.0000',
          mdrFee: '1050.0000',
          gatewayRefId: 'DOKU-QR-001',
          paidAt: '2026-11-30T11:00:00.000Z',
        },
      }),
    ];

    const expenses: OperationalExpense[] = [
      // Cash drawer expense -> deducted (25.000)
      makeExpense({
        id: 'exp-cash',
        amount: '25000.0000',
        paymentAccountCode: '1101',
        createdAt: '2026-11-30T11:30:00.000Z',
      }),
      // Bank expense -> does NOT reduce physical drawer cash
      makeExpense({
        id: 'exp-bank',
        amount: '100000.0000',
        paymentAccountCode: '1102',
        createdAt: '2026-11-30T11:45:00.000Z',
      }),
    ];

    // Expected drawer = 200.000 (modal) + 200.000 (tunai) - 25.000 (biaya tunai) = 375.000
    const pasResult = computeLiveShiftReconciliation({
      tenantName: 'Warung Makmur Jaya',
      shift: activeShift,
      orders,
      expenses,
      actualCashCounted: '375000',
    });

    assert.equal(pasResult.mode, 'ACTIVE_SHIFT');
    assert.equal(pasResult.orderCount, 3);
    assert.equal(pasResult.cashOrderCount, 2);
    assert.equal(pasResult.qrisOrderCount, 1);
    assert.equal(pasResult.totalSales, '350000.0000');
    assert.equal(pasResult.cashSales, '200000.0000');
    assert.equal(pasResult.qrisSales, '150000.0000');
    assert.equal(pasResult.totalNonCashSales, '150000.0000');
    assert.equal(pasResult.cashExpenses, '25000.0000');
    assert.equal(pasResult.expectedCashInDrawer, '375000.0000');
    assert.equal(pasResult.cashVariance, '0.0000');
    assert.equal(pasResult.varianceStatus, 'PAS');
    assert.match(pasResult.whatsappMessage, /QRIS Dinamis DOKU/);

    const surplusResult = computeLiveShiftReconciliation({
      tenantName: 'Warung Makmur Jaya',
      shift: activeShift,
      orders,
      expenses,
      actualCashCounted: '390000',
    });
    assert.equal(surplusResult.varianceStatus, 'LEBIH');
    assert.equal(surplusResult.cashVariance, '15000.0000');

    const shortageResult = computeLiveShiftReconciliation({
      tenantName: 'Warung Makmur Jaya',
      shift: activeShift,
      orders,
      expenses,
      actualCashCounted: '365000',
    });
    assert.equal(shortageResult.varianceStatus, 'KURANG');
    assert.equal(shortageResult.cashVariance, '-10000.0000');
  });

  it('supports simple daily summary mode when no shift is open', () => {
    const orders: Order[] = [
      makeOrder({
        id: 'd-1',
        grandTotal: '50000.0000',
        createdAt: '2026-11-30T10:00:00.000Z',
      }),
      makeOrder({
        id: 'd-2',
        grandTotal: '75000.0000',
        createdAt: '2026-11-30T12:00:00.000Z',
        payment: {
          id: 'pay-d-2',
          tenantId: 't-1',
          orderId: 'd-2',
          paymentMethod: 'QRIS_DYNAMIC',
          amountPaid: '75000.0000',
          mdrFee: '525.0000',
          gatewayRefId: 'DOKU-QR-999',
          paidAt: '2026-11-30T12:00:00.000Z',
        },
      }),
    ];

    const summary = computeLiveShiftReconciliation({
      tenantName: 'Desain Studio Solo',
      shift: null,
      orders,
      expenses: [],
      referenceDate: new Date('2026-11-30T15:00:00.000Z'),
    });

    assert.equal(summary.mode, 'DAILY_SUMMARY');
    assert.equal(summary.openingCash, '0.0000');
    assert.equal(summary.cashSales, '50000.0000');
    assert.equal(summary.qrisSales, '75000.0000');
    assert.equal(summary.totalSales, '125000.0000');
    assert.equal(summary.expectedCashInDrawer, '50000.0000');
    assert.equal(summary.varianceStatus, 'PAS');
  });
});
