import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildKasbonWaReminderUrl,
  computeNextTaxDeadline,
  computeOwnerEveningBrief,
  normalizeIndonesianWaDigits,
} from './owner-insights-engine.ts';
import type { TenantWorkspaceData } from '../../types/domain.ts';

function makeMinimalWorkspace(overrides: Partial<TenantWorkspaceData> = {}): TenantWorkspaceData {
  return {
    tenant: {
      id: 't-brief',
      name: 'Warung Sumber Rezeki',
      slug: 'warung-sumber-rezeki',
      vertical: 'WARUNG_SEMBAKO',
      taxEntity: 'WP_OP',
      isPkp: false,
      npwp16: '0000000000000000',
      nitku22: '0000000000000000000000',
      address: 'Jl. Merdeka No. 1',
      receiptFooter: 'Terima kasih',
      cumulativeTurnoverPriorMonths: '0.0000',
      serviceChargeRate: '0',
      activeModules: ['POS_CORE'],
      subscriptionPlan: 'PRO',
      activeAddOns: [],
      settings: {
        autoPrintQrOrders: false,
        thermalPaperWidth: '58mm',
        qrisMdrRate: '0.007',
      },
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    categories: [],
    products: [],
    tables: [],
    orders: [],
    accounts: [],
    journalEntries: [],
    expenses: [],
    fixedAssets: [],
    inventoryMovements: [],
    promos: [],
    crmCustomers: [],
    staffAccounts: [],
    staffAttendances: [],
    ...overrides,
  } as TenantWorkspaceData;
}

test('computeOwnerEveningBrief computes exact Today vs Yesterday net profit delta', () => {
  const now = new Date('2026-12-23T19:00:00+07:00');
  const ws = makeMinimalWorkspace({
    orders: [
      {
        id: 'o-today',
        tenantId: 't-brief',
        tableId: null,
        orderNumber: 'INV-001',
        orderSource: 'POS_CASHIER',
        customerName: 'Umum',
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
        createdAt: '2026-12-23T10:00:00+07:00',
      },
      {
        id: 'o-yest',
        tenantId: 't-brief',
        tableId: null,
        orderNumber: 'INV-000',
        orderSource: 'POS_CASHIER',
        customerName: 'Umum',
        paymentStatus: 'PAID',
        kitchenStatus: 'SERVED',
        taxType: 'NONE',
        subtotal: '400000.0000',
        discountAmount: '0.0000',
        serviceCharge: '0.0000',
        dppNilaiLain: '0.0000',
        taxAmount: '0.0000',
        grandTotal: '400000.0000',
        totalCogs: '250000.0000',
        isReceiptPrinted: false,
        customAttributes: {},
        items: [],
        createdAt: '2026-12-22T11:00:00+07:00',
      },
    ],
    expenses: [
      {
        id: 'e-today',
        tenantId: 't-brief',
        expenseAccountId: 'a1',
        paymentAccountId: 'a2',
        expenseDate: '2026-12-23',
        description: 'Es batu & plastik',
        amount: '20000.0000',
        withholdingTaxType: 'NONE',
        withholdingTaxAmount: '0.0000',
        customAttributes: {},
        createdAt: '2026-12-23T12:00:00+07:00',
      },
      {
        id: 'e-yest',
        tenantId: 't-brief',
        expenseAccountId: 'a1',
        paymentAccountId: 'a2',
        expenseDate: '2026-12-22',
        description: 'Bensin belanja',
        amount: '50000.0000',
        withholdingTaxType: 'NONE',
        withholdingTaxAmount: '0.0000',
        customAttributes: {},
        createdAt: '2026-12-22T12:00:00+07:00',
      },
    ],
  });

  // Today net profit = 500k - 300k - 20k = 180k
  // Yesterday net profit = 400k - 250k - 50k = 100k
  // Delta = +80k (+80.0%)
  const brief = computeOwnerEveningBrief({ workspace: ws, now });
  assert.equal(brief.todaySales, '500000.0000');
  assert.equal(brief.todayNetProfit, '180000.0000');
  assert.equal(brief.yesterdayNetProfit, '100000.0000');
  assert.equal(brief.profitDeltaAmount, '80000.0000');
  assert.equal(brief.profitDeltaPct, '80.0');
  assert.equal(brief.profitTrend, 'UP');
  assert.equal(brief.todayStaffPulse, null);
});

test('buildKasbonWaReminderUrl normalizes Indonesian numbers and encodes reminder text', () => {
  assert.equal(normalizeIndonesianWaDigits('0812-3456-7890'), '6281234567890');
  assert.equal(normalizeIndonesianWaDigits('+62 813 9999 0000'), '6281399990000');
  assert.equal(normalizeIndonesianWaDigits('123'), null);

  const url = buildKasbonWaReminderUrl({
    tenantName: 'Warung Sumber Rezeki',
    customerName: 'Pak Budi',
    phoneWa: '0812-3456-7890',
    balance: '350000.0000',
  });
  assert.ok(url?.startsWith('https://wa.me/6281234567890?text='));
  assert.ok(decodeURIComponent(url!).includes('Rp350.000'));
  assert.ok(decodeURIComponent(url!).includes('Pak Budi'));
});

test('computeNextTaxDeadline targets the 15th correctly before and after mid-month', () => {
  const before15 = computeNextTaxDeadline(new Date(2026, 11, 10)); // 10 Dec 2026 -> 15 Dec 2026 (5 days)
  assert.equal(before15.daysUntilTaxDue, 5);

  const after15 = computeNextTaxDeadline(new Date(2026, 11, 23)); // 23 Dec 2026 -> 15 Jan 2027 (23 days)
  assert.equal(after15.daysUntilTaxDue, 23);
});

test('computeOwnerEveningBrief includes conditional todayStaffPulse only when active staff exist', () => {
  const now = new Date('2026-12-23T18:00:00');
  const ws = makeMinimalWorkspace({
    staffAccounts: [
      {
        id: 'stf-1',
        tenantId: 't-brief',
        fullName: 'Rina',
        email: 'rina@toko.id',
        password: '••••••••',
        roleTitle: 'Kasir',
        permissions: ['POS_CASHIER'],
        isActive: true,
        createdAt: '2026-12-01T00:00:00.000Z',
      },
      {
        id: 'stf-2',
        tenantId: 't-brief',
        fullName: 'Hendra',
        email: 'hendra@toko.id',
        password: '••••••••',
        roleTitle: 'Gudang',
        permissions: ['INVENTORY_RESTOCK'],
        isActive: true,
        createdAt: '2026-12-01T00:00:00.000Z',
      },
    ],
    staffAttendances: [
      {
        id: 'att-1',
        tenantId: 't-brief',
        staffId: 'stf-1',
        staffName: 'Rina',
        roleTitle: 'Kasir',
        workDate: '2026-12-23',
        checkInAt: '2026-12-23T08:25:00.000Z',
        checkInMethod: 'FACE_RECOGNITION',
        status: 'TERLAMBAT',
        lateMinutes: 10,
        workMinutes: 540,
        overtimeMinutes: 60,
        overtimeApproved: true,
        createdAt: '2026-12-23T08:25:00.000Z',
        updatedAt: '2026-12-23T08:25:00.000Z',
      },
    ],
  });

  const brief = computeOwnerEveningBrief({ workspace: ws, now });
  assert.ok(brief.todayStaffPulse);
  assert.equal(brief.todayStaffPulse?.activeStaffCount, 2);
  assert.equal(brief.todayStaffPulse?.presentCount, 1);
  assert.equal(brief.todayStaffPulse?.lateCount, 1);
  assert.equal(brief.todayStaffPulse?.notCheckedInCount, 1);
  assert.equal(brief.todayStaffPulse?.approvedOvertimeMinutes, 60);
});
