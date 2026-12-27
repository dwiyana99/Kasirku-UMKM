import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCashflowRadar,
  computeMultiBranchComparison,
} from './cashflow-radar-engine.ts';

const NOW_MS = Date.parse('2026-06-15T10:00:00.000Z');

describe('Owner Cashflow Radar & Multi-Branch Engine', () => {
  it('computes net projected cash, receivables, supplier AP, and sorts urgent items', () => {
    const summary = computeCashflowRadar(
      {
        tenant: { vertical: 'WARUNG_SEMBAKO' } as never,
        crmCustomers: [
          { id: 'c1', name: 'Bu Siti', phoneWa: '08123', receivableBalance: '350000.0000' } as never,
          { id: 'c2', name: 'Pak Budi', receivableBalance: '0.0000' } as never,
        ],
        purchaseOrders: [
          {
            id: 'po1',
            poNumber: 'PO-001',
            supplierName: 'CV Sumber Pangan',
            status: 'RECEIVED',
            paymentType: 'TEMPO_HUTANG',
            totalEstimatedCost: '1200000.0000',
            paidAmount: '200000.0000',
            dueDate: '2026-06-10',
          } as never,
        ],
        boardingInvoices: [],
        verticalOps: undefined,
      },
      '500000.0000',
      NOW_MS
    );

    assert.equal(summary.currentCashAndBank, '500000.0000');
    assert.equal(summary.totalReceivables, '350000.0000');
    assert.equal(summary.receivablesCount, 1);
    assert.equal(summary.totalSupplierPayables, '1000000.0000');
    assert.equal(summary.overduePayablesCount, 1);
    // 500,000 + 350,000 - 1,000,000 = -150,000 -> WASPADA
    assert.equal(summary.projectedNetCash, '-150000.0000');
    assert.equal(summary.healthStatus, 'WASPADA');
    assert.equal(summary.urgentItems[0].id, 'ap-po1');
    assert.equal(summary.urgentItems[0].urgency, 'OVERDUE');
  });

  it('includes unpaid Kost invoices for KOST_KONTRAKAN and marks healthy cash as SEHAT', () => {
    const summary = computeCashflowRadar(
      {
        tenant: { vertical: 'KOST_KONTRAKAN' } as never,
        customers: [],
        purchaseOrders: [],
        boardingInvoices: [
          {
            id: 'bi-1',
            periodMonth: '2026-06',
            dueDate: '2026-06-18',
            totalAmount: '1000000.0000',
            paymentStatus: 'UNPAID',
          } as never,
        ],
        verticalOps: undefined,
      },
      '8000000.0000',
      NOW_MS
    );

    assert.equal(summary.totalReceivables, '1000000.0000');
    assert.equal(summary.projectedNetCash, '9000000.0000');
    assert.equal(summary.healthStatus, 'SEHAT');
    assert.equal(summary.urgentItems[0].targetPath, '/kost');
    assert.equal(summary.urgentItems[0].urgency, 'DUE_SOON');
  });

  it('compares multi-branch revenue & gross profit and returns empty for 1-branch UMKM', () => {
    const single = computeMultiBranchComparison({
      branches: [{ id: 'b1', name: 'Pusat', code: 'PST' } as never],
      orders: [],
    });
    assert.equal(single.length, 0);

    const multi = computeMultiBranchComparison({
      branches: [
        { id: 'b1', name: 'Cabang Denpasar', code: 'DPS' } as never,
        { id: 'b2', name: 'Cabang Canggu', code: 'CGU' } as never,
      ],
      orders: [
        { branchId: 'b1', paymentStatus: 'PAID', grandTotal: '600000.0000', totalCogs: '250000.0000' } as never,
        { branchId: 'b2', paymentStatus: 'PAID', grandTotal: '1400000.0000', totalCogs: '600000.0000' } as never,
        { branchId: 'b2', paymentStatus: 'VOID', grandTotal: '500000.0000', totalCogs: '200000.0000' } as never,
      ],
    });

    assert.equal(multi.length, 2);
    assert.equal(multi[0].branchId, 'b2');
    assert.equal(multi[0].grossRevenue, '1400000.0000');
    assert.equal(multi[0].grossProfit, '800000.0000');
    assert.equal(multi[0].revenueSharePct, 70);
    assert.equal(multi[1].branchId, 'b1');
    assert.equal(multi[1].revenueSharePct, 30);
  });
});
