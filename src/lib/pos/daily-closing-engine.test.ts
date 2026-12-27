import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDailyClosingSummary,
  buildDailyClosingWaUrl,
  formatDailyClosingWhatsAppMessage,
} from './daily-closing-engine.ts';
import { createInitialWorkspaces } from '../../data/seedData.ts';
import type { CashierShift, OperationalExpense, Order } from '../../types/domain.ts';

test('buildDailyClosingSummary aggregates cash, QRIS, split, kasbon, expenses, and shift variance accurately', () => {
  const ws = createInitialWorkspaces()[0];
  const targetDateYmd = '2026-12-26';

  const orders: Order[] = [
    {
      id: 'o-1',
      tenantId: ws.tenant.id,
      orderNumber: 'INV-1',
      orderSource: 'POS_CASHIER',
      tableId: null,
      customerName: 'Andi',
      subtotal: '100000.0000',
      discountAmount: '10000.0000',
      loyaltyDiscountAmount: '5000.0000',
      serviceCharge: '0.0000',
      taxType: 'NONE',
      dppNilaiLain: '0.0000',
      taxAmount: '0.0000',
      grandTotal: '90000.0000',
      totalCogs: '50000.0000',
      paymentStatus: 'PAID',
      kitchenStatus: 'SERVED',
      isReceiptPrinted: true,
      items: [
        {
          id: 'oi-1',
          orderId: 'o-1',
          productId: 'p-1',
          itemNameSnapshot: 'Es Kopi Susu',
          qty: '3.0000',
          unitPrice: '30000.0000',
          unitCogs: '15000.0000',
        },
      ],
      payment: {
        id: 'pay-1',
        tenantId: ws.tenant.id,
        orderId: 'o-1',
        paymentMethod: 'SPLIT_CASH_QRIS',
        amountPaid: '90000.0000',
        mdrFee: '280.0000',
        cashPortion: '50000.0000',
        nonCashPortion: '40000.0000',
        gatewayRefId: null,
        paidAt: '2026-12-26T10:00:00.000Z',
      },
      customAttributes: {},
      createdAt: '2026-12-26T10:00:00.000Z',
    },
    {
      id: 'o-2',
      tenantId: ws.tenant.id,
      orderNumber: 'INV-2',
      orderSource: 'POS_CASHIER',
      tableId: null,
      customerName: 'Bu Rina',
      subtotal: '35000.0000',
      discountAmount: '0.0000',
      serviceCharge: '0.0000',
      taxType: 'NONE',
      dppNilaiLain: '0.0000',
      taxAmount: '0.0000',
      grandTotal: '35000.0000',
      totalCogs: '20000.0000',
      paymentStatus: 'UNPAID',
      kitchenStatus: 'SERVED',
      isReceiptPrinted: false,
      items: [],
      payment: {
        id: 'pay-2',
        tenantId: ws.tenant.id,
        orderId: 'o-2',
        paymentMethod: 'PAY_LATER',
        amountPaid: '35000.0000',
        mdrFee: '0.0000',
        gatewayRefId: null,
        paidAt: null,
      },
      customAttributes: {},
      createdAt: '2026-12-26T11:00:00.000Z',
    },
  ];

  const expenses: OperationalExpense[] = [
    {
      id: 'exp-1',
      tenantId: ws.tenant.id,
      expenseAccountId: 'acc-exp',
      paymentAccountId: 'acc-cash',
      paymentAccountCode: '1101',
      expenseDate: '2026-12-26',
      description: 'Beli es batu',
      amount: '15000.0000',
      withholdingTaxType: 'NONE',
      withholdingTaxAmount: '0.0000',
      customAttributes: {},
      createdAt: '2026-12-26T12:00:00.000Z',
    },
  ];

  const shifts: CashierShift[] = [
    {
      id: 'sh-1',
      tenantId: ws.tenant.id,
      cashierName: 'Kasir Dewi',
      cashierEmail: 'dewi@toko.id',
      openingCash: '200000.0000',
      expectedCash: '250000.0000',
      actualClosingCash: '248000.0000',
      cashVariance: '-2000.0000',
      status: 'CLOSED',
      openedAt: '2026-12-26T08:00:00.000Z',
      closedAt: '2026-12-26T17:00:00.000Z',
    },
  ];

  const summary = buildDailyClosingSummary({
    tenant: ws.tenant,
    orders,
    expenses,
    shifts,
    products: ws.products,
    targetDateYmd,
  });

  assert.equal(summary.paidOrderCount, 1);
  assert.equal(summary.kasbonOrderCount, 1);
  assert.equal(summary.netRevenue, '90000.0000');
  assert.equal(summary.cashReceived, '50000.0000');
  assert.equal(summary.qrisReceived, '40000.0000');
  assert.equal(summary.kasbonAddedToday, '35000.0000');
  assert.equal(summary.operationalExpensesToday, '15000.0000');
  assert.equal(summary.netCashDrawerEstimate, '35000.0000');
  assert.equal(summary.totalShiftVariance, '-2000.0000');
  assert.equal(summary.topProducts[0]?.name, 'Es Kopi Susu');

  const waMsg = formatDailyClosingWhatsAppMessage(summary);
  assert.ok(waMsg.includes('REKAP TUTUP HARIAN'));
  assert.ok(waMsg.includes('Rp90.000'));
  assert.ok(waMsg.includes('Kasir Dewi'));
  assert.ok(waMsg.includes('Es Kopi Susu'));

  const waUrl = buildDailyClosingWaUrl('0812-3456-7890', summary);
  assert.ok(waUrl.startsWith('https://wa.me/6281234567890?text='));
});
