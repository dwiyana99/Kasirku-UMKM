import test from 'node:test';
import assert from 'node:assert/strict';
import { computeStaffPerformance } from './staff-performance-engine';
import type { ActivityLogEntry, Order, StaffAccount } from '../../types/domain';

const staffList: StaffAccount[] = [
  {
    id: 'st-1',
    tenantId: 't-1',
    fullName: 'Rina Kasir',
    email: 'rina@warung.id',
    password: '••••••••',
    roleTitle: 'Kasir Shift Pagi',
    permissions: ['POS_CASHIER'],
    isActive: true,
    createdAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 'st-2',
    tenantId: 't-1',
    fullName: 'Budi Kapster',
    email: 'budi@warung.id',
    password: '••••••••',
    roleTitle: 'Kapster Senior',
    permissions: ['POS_CASHIER'],
    isActive: true,
    createdAt: '2026-01-01T00:00:00Z',
  },
];

function makeOrder(partial: Partial<Order>): Order {
  return {
    id: partial.id ?? 'ord-1',
    tenantId: 't-1',
    orderNumber: partial.orderNumber ?? 'INV-001',
    orderSource: 'POS_CASHIER',
    tableId: null,
    customerName: 'Pelanggan Umum',
    subtotal: partial.grandTotal ?? '100000.0000',
    discountAmount: partial.discountAmount ?? '0.0000',
    serviceCharge: '0.0000',
    taxType: 'NONE',
    dppNilaiLain: '0.0000',
    taxAmount: '0.0000',
    grandTotal: partial.grandTotal ?? '100000.0000',
    totalCogs: '50000.0000',
    paymentStatus: partial.paymentStatus ?? 'PAID',
    kitchenStatus: 'SERVED',
    isReceiptPrinted: true,
    items: [],
    customAttributes: {},
    createdAt: partial.createdAt ?? '2026-06-15T10:00:00Z',
    cashierEmail: partial.cashierEmail,
    stylistName: partial.stylistName,
    stylistCommissionAmount: partial.stylistCommissionAmount,
  };
}

test('computeStaffPerformance aggregates per-staff omzet, average basket, void count, and estimated commission', () => {
  const orders: Order[] = [
    makeOrder({
      id: 'o1',
      cashierEmail: 'rina@warung.id',
      grandTotal: '250000.0000',
      discountAmount: '10000.0000',
      paymentStatus: 'PAID',
    }),
    makeOrder({
      id: 'o2',
      cashierEmail: 'rina@warung.id',
      grandTotal: '150000.0000',
      paymentStatus: 'PAID',
    }),
    makeOrder({
      id: 'o3',
      cashierEmail: 'rina@warung.id',
      grandTotal: '50000.0000',
      paymentStatus: 'VOID',
    }),
    makeOrder({
      id: 'o4',
      stylistName: 'Budi Kapster',
      grandTotal: '100000.0000',
      stylistCommissionAmount: '15000.0000',
      paymentStatus: 'PAID',
    }),
  ];

  const logs: ActivityLogEntry[] = [
    {
      id: 'log-1',
      tenantId: 't-1',
      actorName: 'Rina Kasir',
      actorEmail: 'rina@warung.id',
      actorRole: 'STAFF',
      actionType: 'VOID_ORDER',
      summary: 'Void nota INV-003',
      createdAt: '2026-06-15T11:00:00Z',
    },
  ];

  const summary = computeStaffPerformance({
    orders,
    staffAccounts: staffList,
    activityLogs: logs,
    ownerEmail: 'owner@warung.id',
    ownerName: 'Pak Budi Pemilik',
    commissionRatePct: 2.5,
    dateRangeDays: 30,
    referenceDate: new Date('2026-06-20T00:00:00Z'),
  });

  assert.equal(summary.totalPaidOrders, 3);
  assert.equal(summary.totalVoidCount, 1);
  assert.equal(summary.totalGrossSales, '500000.0000');
  assert.equal(summary.topPerformerName, 'Rina Kasir');

  const rina = summary.rows.find((r) => r.actorEmail === 'rina@warung.id')!;
  assert.equal(rina.paidOrderCount, 2);
  assert.equal(rina.grossSales, '400000.0000');
  assert.equal(rina.avgBasket, '200000.0000');
  assert.equal(rina.discountGiven, '10000.0000');
  assert.equal(rina.voidCount, 1);
  assert.equal(rina.estimatedCommission, '10000.0000'); // 2.5% of 400,000
  assert.equal(rina.salesSharePct, 80);

  const budi = summary.rows.find((r) => r.actorEmail === 'budi@warung.id')!;
  assert.equal(budi.paidOrderCount, 1);
  assert.equal(budi.usesExplicitCommission, true);
  assert.equal(budi.estimatedCommission, '15000.0000');
  assert.equal(budi.salesSharePct, 20);
  assert.equal(summary.totalEstimatedCommission, '25000.0000');
});

test('computeStaffPerformance respects dateRangeDays filter and attributes unlabelled orders to owner', () => {
  const orders: Order[] = [
    makeOrder({
      id: 'old-order',
      grandTotal: '900000.0000',
      createdAt: '2026-01-01T10:00:00Z',
    }),
    makeOrder({
      id: 'recent-order',
      grandTotal: '120000.0000',
      createdAt: '2026-06-18T10:00:00Z',
    }),
  ];

  const summary7d = computeStaffPerformance({
    orders,
    staffAccounts: [],
    ownerEmail: 'owner@toko.id',
    ownerName: 'Ibu Sari',
    commissionRatePct: 5,
    dateRangeDays: 7,
    referenceDate: new Date('2026-06-20T00:00:00Z'),
  });

  assert.equal(summary7d.totalPaidOrders, 1);
  assert.equal(summary7d.totalGrossSales, '120000.0000');
  assert.equal(summary7d.rows[0].actorName, 'Ibu Sari');
  assert.equal(summary7d.rows[0].isOwner, true);
  assert.equal(summary7d.rows[0].estimatedCommission, '6000.0000');
});
