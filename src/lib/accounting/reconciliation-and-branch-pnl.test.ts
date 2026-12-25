import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeMonthlyBranchPnlComparison,
  computePartialPoReceivePlan,
  computeQrisBankReconciliation,
} from './reconciliation-and-branch-pnl.ts';
import type { Branch, OperationalExpense, Order, PurchaseOrder } from '../../types/domain.ts';

test('computePartialPoReceivePlan tracks partial receipts, caps over-receipt, and flips status to RECEIVED when done', () => {
  const po: PurchaseOrder = {
    id: 'po-1',
    tenantId: 't1',
    poNumber: 'PO-202612-001',
    supplierName: 'Distributor Beras',
    status: 'ORDERED',
    totalEstimatedCost: '2000000.0000',
    items: [
      {
        productId: 'p1',
        productNameSnapshot: 'Beras 5kg',
        orderedQty: '20.0000',
        receivedQty: '0.0000',
        unitCostEstimate: '70000.0000',
        lineTotal: '1400000.0000',
      },
      {
        productId: 'p2',
        productNameSnapshot: 'Minyak 2L',
        orderedQty: '20.0000',
        receivedQty: '0.0000',
        unitCostEstimate: '30000.0000',
        lineTotal: '600000.0000',
      },
    ],
    createdAt: '2026-12-23T08:00:00.000Z',
  };

  // Batch 1: Receive 12 Beras and 20 Minyak
  const batch1 = computePartialPoReceivePlan(po, [
    { productId: 'p1', receiveNowQty: '12' },
    { productId: 'p2', receiveNowQty: '25' }, // over-receive capped at 20
  ]);
  assert.equal(batch1.nextStatus, 'PARTIAL');
  assert.equal(batch1.items[0].receivedNowQty, '12.0000');
  assert.equal(batch1.items[0].remainingQty, '8.0000');
  assert.equal(batch1.items[1].receivedNowQty, '20.0000');
  assert.equal(batch1.items[1].remainingQty, '0.0000');
  // 12 * 70,000 + 20 * 30,000 = 840,000 + 600,000 = 1,440,000
  assert.equal(batch1.batchSubtotal, '1440000.0000');

  // Batch 2: Receive remaining 8 Beras
  const updatedPo: PurchaseOrder = {
    ...po,
    status: batch1.nextStatus,
    items: po.items.map((it, i) => ({ ...it, receivedQty: batch1.items[i].newTotalReceivedQty })),
  };
  const batch2 = computePartialPoReceivePlan(updatedPo, [
    { productId: 'p1', receiveNowQty: '8' },
    { productId: 'p2', receiveNowQty: '0' },
  ]);
  assert.equal(batch2.nextStatus, 'RECEIVED');
  assert.equal(batch2.totalRemainingQty, '0.0000');
  assert.equal(batch2.batchSubtotal, '560000.0000');
});

test('computeQrisBankReconciliation calculates MDR fee, net settlement, and bank variance accurately', () => {
  const orders: Order[] = [
    {
      id: 'o1',
      tenantId: 't1',
      tableId: null,
      orderNumber: 'INV-1',
      orderSource: 'POS_CASHIER',
      customerName: 'A',
      paymentStatus: 'PAID',
      kitchenStatus: 'SERVED',
      taxType: 'NONE',
      subtotal: '1000000.0000',
      discountAmount: '0.0000',
      serviceCharge: '0.0000',
      dppNilaiLain: '0.0000',
      taxAmount: '0.0000',
      grandTotal: '1000000.0000',
      totalCogs: '600000.0000',
      isReceiptPrinted: false,
      customAttributes: {},
      items: [],
      payment: {
        id: 'pay-1',
        tenantId: 't1',
        orderId: 'o1',
        paymentMethod: 'QRIS_DYNAMIC',
        amountPaid: '1000000.0000',
        mdrFee: '7000.0000',
        gatewayRefId: 'QR-001',
        paidAt: '2026-12-23T10:00:00.000Z',
      },
      createdAt: '2026-12-23T10:00:00.000Z',
    },
    {
      id: 'o2',
      tenantId: 't1',
      tableId: null,
      orderNumber: 'INV-2',
      orderSource: 'POS_CASHIER',
      customerName: 'B',
      paymentStatus: 'PAID',
      kitchenStatus: 'SERVED',
      taxType: 'NONE',
      subtotal: '500000.0000',
      discountAmount: '0.0000',
      serviceCharge: '0.0000',
      dppNilaiLain: '0.0000',
      taxAmount: '0.0000',
      grandTotal: '500000.0000',
      totalCogs: '300000.0000',
      isReceiptPrinted: false,
      customAttributes: {},
      items: [],
      payment: {
        id: 'pay-2',
        tenantId: 't1',
        orderId: 'o2',
        paymentMethod: 'BANK_TRANSFER',
        amountPaid: '500000.0000',
        mdrFee: '0.0000',
        gatewayRefId: 'TRF-001',
        paidAt: '2026-12-23T11:00:00.000Z',
      },
      createdAt: '2026-12-23T11:00:00.000Z',
    },
  ];

  // QRIS 1,000,000 * 0.7% MDR = 7,000 -> Net QRIS 993,000 + Transfer 500,000 = 1,493,000
  const matched = computeQrisBankReconciliation({
    orders,
    dateFromYmd: '2026-12-01',
    dateToYmd: '2026-12-31',
    qrisMdrRate: '0.007',
    actualBankMutationInput: '1493000',
  });
  assert.equal(matched.estimatedMdrFee, '7000.0000');
  assert.equal(matched.totalExpectedBankInflow, '1493000.0000');
  assert.equal(matched.status, 'MATCH');

  const shortage = computeQrisBankReconciliation({
    orders,
    dateFromYmd: '2026-12-01',
    dateToYmd: '2026-12-31',
    qrisMdrRate: '0.007',
    actualBankMutationInput: '1450000',
  });
  assert.equal(shortage.status, 'SHORTAGE');
  assert.equal(shortage.varianceAmount, '-43000.0000');
});

test('computeMonthlyBranchPnlComparison compares multi-branch sales, COGS, expenses, and net profit', () => {
  const branches: Branch[] = [
    {
      id: 'b1',
      tenantId: 't1',
      code: 'BDG',
      name: 'Cabang Bandung',
      branchType: 'OUTLET',
      address: 'Jl. Asia Afrika',
      phone: '0811111111',
      nitku22: '0000000000000000000001',
      isDefault: true,
      isActive: true,
      createdAt: '2026-01-01',
    },
    {
      id: 'b2',
      tenantId: 't1',
      code: 'JKT',
      name: 'Cabang Jakarta',
      branchType: 'OUTLET',
      address: 'Jl. Sudirman',
      phone: '0822222222',
      nitku22: '0000000000000000000002',
      isDefault: false,
      isActive: true,
      createdAt: '2026-01-01',
    },
  ];
  const orders: Order[] = [
    {
      id: 'o1', tenantId: 't1', branchId: 'b1', tableId: null, orderNumber: 'INV-1',
      orderSource: 'POS_CASHIER', customerName: 'Umum', paymentStatus: 'PAID', kitchenStatus: 'SERVED',
      taxType: 'NONE', subtotal: '1000000.0000', discountAmount: '0.0000', serviceCharge: '0.0000',
      dppNilaiLain: '0.0000', taxAmount: '0.0000', grandTotal: '1000000.0000', totalCogs: '600000.0000',
      isReceiptPrinted: false, customAttributes: {}, items: [], createdAt: '2026-12-10T10:00:00Z',
    },
    {
      id: 'o2', tenantId: 't1', branchId: 'b2', tableId: null, orderNumber: 'INV-2',
      orderSource: 'POS_CASHIER', customerName: 'Umum', paymentStatus: 'PAID', kitchenStatus: 'SERVED',
      taxType: 'NONE', subtotal: '2000000.0000', discountAmount: '0.0000', serviceCharge: '0.0000',
      dppNilaiLain: '0.0000', taxAmount: '0.0000', grandTotal: '2000000.0000', totalCogs: '1100000.0000',
      isReceiptPrinted: false, customAttributes: {}, items: [], createdAt: '2026-12-12T10:00:00Z',
    },
  ];
  const expenses: OperationalExpense[] = [
    {
      id: 'e1', tenantId: 't1', branchId: 'b1', expenseAccountId: 'a1', paymentAccountId: 'a2',
      expenseDate: '2026-12-11', description: 'Listrik BDG', amount: '100000.0000',
      withholdingTaxType: 'NONE', withholdingTaxAmount: '0.0000', customAttributes: {}, createdAt: '2026-12-11',
    },
    {
      id: 'e2', tenantId: 't1', branchId: 'b2', expenseAccountId: 'a1', paymentAccountId: 'a2',
      expenseDate: '2026-12-15', description: 'Sewa JKT', amount: '200000.0000',
      withholdingTaxType: 'NONE', withholdingTaxAmount: '0.0000', customAttributes: {}, createdAt: '2026-12-15',
    },
  ];

  const rep = computeMonthlyBranchPnlComparison({
    branches,
    orders,
    expenses,
    periodMonth: '2026-12',
  });
  // JKT net profit = 2,000,000 - 1,100,000 - 200,000 = 700,000 (ranked first)
  // BDG net profit = 1,000,000 - 600,000 - 100,000 = 300,000 (ranked second)
  assert.equal(rep.rows[0].branchCode, 'JKT');
  assert.equal(rep.rows[0].netProfit, '700000.0000');
  assert.equal(rep.rows[1].branchCode, 'BDG');
  assert.equal(rep.rows[1].netProfit, '300000.0000');
  assert.equal(rep.totals.netProfit, '1000000.0000');
});
