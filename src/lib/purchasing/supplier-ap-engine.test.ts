import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { PurchaseOrder } from '../../types/domain.ts';
import {
  evaluatePurchaseOrderAp,
  summarizeSupplierApPortfolio,
} from './supplier-ap-engine.ts';

function makePo(overrides: Partial<PurchaseOrder>): PurchaseOrder {
  return {
    id: 'po-1',
    tenantId: 't-1',
    poNumber: 'PO-2026-001',
    supplierName: 'PT Distributor Sembako',
    paymentType: 'TEMPO_HUTANG',
    status: 'RECEIVED',
    totalEstimatedCost: '2000000.0000',
    landedCostShipping: '50000.0000',
    paidAmount: '0.0000',
    dueDate: '2026-06-10',
    items: [],
    createdAt: '2026-06-01T08:00:00.000Z',
    ...overrides,
  };
}

describe('Supplier AP Aging & Portfolio Engine', () => {
  it('classifies overdue, due soon, upcoming, and settled tempo POs accurately', () => {
    const overdue = evaluatePurchaseOrderAp(
      makePo({ id: 'po-late', dueDate: '2026-06-05', paidAmount: '500000.0000' }),
      '2026-06-10'
    );
    assert.equal(overdue.agingStatus, 'TERLAMBAT');
    assert.equal(overdue.remainingAmount, '1550000.0000');
    assert.equal(overdue.statusLabel, 'Lewat 5 hari');

    const dueSoon = evaluatePurchaseOrderAp(
      makePo({ id: 'po-soon', dueDate: '2026-06-14', paidAmount: '0.0000' }),
      '2026-06-10'
    );
    assert.equal(dueSoon.agingStatus, 'JATUH_TEMPO_SEGERA');
    assert.equal(dueSoon.statusLabel, 'Jatuh tempo H-4');

    const settled = evaluatePurchaseOrderAp(
      makePo({ id: 'po-paid', paidAmount: '2050000.0000' }),
      '2026-06-10'
    );
    assert.equal(settled.agingStatus, 'LUNAS');
    assert.equal(settled.remainingAmount, '0.0000');
  });

  it('summarizes active AP portfolio and ignores DRAFT/ORDERED/CANCELLED/TUNAI POs', () => {
    const orders: PurchaseOrder[] = [
      makePo({ id: 'po-late', dueDate: '2026-06-05', paidAmount: '550000.0000' }), // rem 1,500,000 overdue
      makePo({ id: 'po-soon', dueDate: '2026-06-12', paidAmount: '0.0000' }), // rem 2,050,000 dueSoon
      makePo({ id: 'po-settled', paidAmount: '2050000.0000' }), // lunas
      makePo({ id: 'po-draft', status: 'ORDERED', dueDate: '2026-06-01' }), // ignored until received
      makePo({ id: 'po-cash', paymentType: 'TUNAI', dueDate: '2026-06-01' }), // ignored
    ];

    const summary = summarizeSupplierApPortfolio(orders, '2026-06-10');
    assert.equal(summary.totalOutstandingDebt, '3550000.0000');
    assert.equal(summary.overdueDebt, '1500000.0000');
    assert.equal(summary.dueSoonDebt, '2050000.0000');
    assert.equal(summary.unpaidPoCount, 2);
    assert.equal(summary.overduePoCount, 1);
    assert.equal(summary.dueSoonPoCount, 1);
    assert.equal(summary.settledTempoPoCount, 1);
  });
});
