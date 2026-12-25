/**
 * Pure Monthly Accounting Period Lock & Recurring Monthly Expense Engine.
 * Prevents accidental backdated edits into closed tax/reporting periods and
 * provides 1-click Indonesian UMKM monthly bill scheduling.
 */
import Decimal from 'decimal.js';
import type {
  Account,
  CashierShift,
  ClosedAccountingPeriod,
  OperationalExpense,
  Order,
  RecurringExpenseTemplate,
} from '../../types/domain.ts';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export function extractMonthKey(dateIso: string): string {
  const trimmed = (dateIso || '').trim();
  if (/^\d{4}-\d{2}/.test(trimmed)) return trimmed.slice(0, 7);
  const dt = new Date(trimmed);
  if (Number.isNaN(dt.getTime())) return new Date().toISOString().slice(0, 7);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

export function formatMonthKeyIndo(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  return new Date(y, m - 1, 1).toLocaleDateString('id-ID', {
    month: 'long',
    year: 'numeric',
  });
}

export function isDateInLockedPeriod(
  dateIso: string,
  closedPeriods?: ClosedAccountingPeriod[]
): { locked: boolean; period?: ClosedAccountingPeriod; message?: string } {
  if (!closedPeriods || closedPeriods.length === 0) return { locked: false };
  const targetMonth = extractMonthKey(dateIso);
  const found = closedPeriods.find((p) => p.monthKey === targetMonth);
  if (!found) return { locked: false };
  return {
    locked: true,
    period: found,
    message: `Periode ${formatMonthKeyIndo(targetMonth)} sudah dikunci (Tutup Buku). Buka kunci di menu Laporan Keuangan jika perlu penyesuaian.`,
  };
}

export interface MonthlyClosingChecklistItem {
  id: string;
  label: string;
  done: boolean;
  detail: string;
}

export interface MonthlyClosingReadiness {
  monthKey: string;
  monthLabel: string;
  isLocked: boolean;
  paidOrderCount: number;
  monthRevenue: string;
  monthExpense: string;
  estimatedNetProfit: string;
  openShiftCount: number;
  unpaidRecurringCount: number;
  checklist: MonthlyClosingChecklistItem[];
}

export function evaluateMonthlyClosingReadiness(params: {
  monthKey: string;
  orders: Order[];
  expenses: OperationalExpense[];
  cashierShifts?: CashierShift[];
  recurringExpenses?: RecurringExpenseTemplate[];
  closedPeriods?: ClosedAccountingPeriod[];
}): MonthlyClosingReadiness {
  const {
    monthKey,
    orders,
    expenses,
    cashierShifts = [],
    recurringExpenses = [],
    closedPeriods = [],
  } = params;

  const isLocked = closedPeriods.some((p) => p.monthKey === monthKey);
  const monthOrders = orders.filter(
    (o) => o.paymentStatus === 'PAID' && extractMonthKey(o.createdAt) === monthKey
  );
  const monthExpenses = expenses.filter((e) => extractMonthKey(e.expenseDate) === monthKey);

  let rev = new Decimal(0);
  let cogs = new Decimal(0);
  for (const o of monthOrders) {
    rev = rev.plus(new Decimal(o.grandTotal || '0'));
    cogs = cogs.plus(new Decimal(o.totalCogs || '0'));
  }

  let expTotal = new Decimal(0);
  for (const e of monthExpenses) {
    expTotal = expTotal.plus(new Decimal(e.amount || '0'));
  }

  const openShiftCount = cashierShifts.filter((s) => s.status === 'OPEN').length;
  const activeRecurring = recurringExpenses.filter((r) => r.isActive);
  const unpaidRecurringCount = activeRecurring.filter((r) => r.lastPaidMonth !== monthKey).length;

  const checklist: MonthlyClosingChecklistItem[] = [
    {
      id: 'shifts_closed',
      label: 'Semua shift laci kasir sudah ditutup',
      done: openShiftCount === 0,
      detail:
        openShiftCount === 0
          ? 'Tidak ada shift kasir menggantung.'
          : `${openShiftCount} shift kasir masih terbuka.`,
    },
    {
      id: 'recurring_paid',
      label: 'Pengeluaran rutin bulanan sudah dicatat',
      done: unpaidRecurringCount === 0,
      detail:
        activeRecurring.length === 0
          ? 'Belum ada jadwal biaya rutin (opsional).'
          : unpaidRecurringCount === 0
          ? `Seluruh ${activeRecurring.length} tagihan rutin bulan ini tercatat.`
          : `${unpaidRecurringCount} tagihan rutin belum dicatat bulan ini.`,
    },
    {
      id: 'sales_present',
      label: 'Transaksi penjualan periode tersedia',
      done: monthOrders.length > 0,
      detail:
        monthOrders.length > 0
          ? `${monthOrders.length} nota lunas tercatat pada periode ini.`
          : 'Belum ada nota lunas pada bulan terpilih.',
    },
  ];

  return {
    monthKey,
    monthLabel: formatMonthKeyIndo(monthKey),
    isLocked,
    paidOrderCount: monthOrders.length,
    monthRevenue: rev.toFixed(4),
    monthExpense: expTotal.toFixed(4),
    estimatedNetProfit: rev.minus(cogs).minus(expTotal).toFixed(4),
    openShiftCount,
    unpaidRecurringCount,
    checklist,
  };
}

export function buildStarterRecurringExpenses(params: {
  tenantId: string;
  accounts: Account[];
}): RecurringExpenseTemplate[] {
  const { tenantId, accounts } = params;
  const expAccounts = accounts.filter((a) => a.category === 'EXPENSE' && a.code.startsWith('6'));
  const cashAcc = accounts.find((a) => a.code === '1101') ?? accounts[0];
  const bankAcc = accounts.find((a) => a.code === '1102') ?? cashAcc;

  const findAcc = (keywords: string[]) =>
    expAccounts.find((a) =>
      keywords.some((kw) => a.name.toLowerCase().includes(kw))
    )?.id ?? expAccounts[0]?.id ?? '';

  const nowIso = new Date().toISOString();
  const basePay = bankAcc?.id ?? cashAcc?.id ?? '';

  return [
    {
      id: `rec-listrik-${tenantId}`,
      tenantId,
      name: 'Tagihan Listrik PLN Toko',
      expenseAccountId: findAcc(['listrik', 'utilitas', 'air']),
      paymentAccountId: basePay,
      amount: '450000.0000',
      dueDayOfMonth: 15,
      lastPaidMonth: null,
      isActive: true,
      notes: 'Token / pascabayar listrik operasional',
      createdAt: nowIso,
    },
    {
      id: `rec-wifi-${tenantId}`,
      tenantId,
      name: 'Internet & Wi-Fi Kasir',
      expenseAccountId: findAcc(['internet', 'komunikasi', 'utilitas']),
      paymentAccountId: basePay,
      amount: '320000.0000',
      dueDayOfMonth: 20,
      lastPaidMonth: null,
      isActive: true,
      notes: 'Koneksi internet toko & kasir',
      createdAt: nowIso,
    },
    {
      id: `rec-sewa-${tenantId}`,
      tenantId,
      name: 'Sewa Tempat / Ruko Bulanan',
      expenseAccountId: findAcc(['sewa', 'tempat']),
      paymentAccountId: basePay,
      amount: '2500000.0000',
      dueDayOfMonth: 5,
      lastPaidMonth: null,
      isActive: true,
      notes: 'Alokasi sewa tempat usaha bulanan',
      createdAt: nowIso,
    },
  ].filter((r) => r.expenseAccountId && r.paymentAccountId);
}
