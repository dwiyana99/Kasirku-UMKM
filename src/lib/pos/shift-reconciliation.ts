/**
 * KasirAkun UMKM — Pure Cashier Shift & Daily Cash/QRIS Reconciliation Engine
 * 100% Zero AI Tokens — Strictly Decimal.js (NUMERIC(19,4))
 *
 * Responsibilities:
 * 1. Determine smart default visibility of Buka/Tutup Shift Kasir per business vertical
 *    while respecting explicit owner preference (tenant.settings.enableCashierShiftMode).
 * 2. Live-synchronize system sales (Tunai vs QRIS Dinamis DOKU vs Non-Tunai lainnya) and
 *    cash operational expenses with the active shift (or daily summary when shift mode is off).
 * 3. Compute exact expected drawer cash and real-time Pas / Lebih / Kurang variance.
 */

import Decimal from 'decimal.js';
import type {
  BusinessVertical,
  CashierShift,
  OperationalExpense,
  Order,
  Tenant,
} from '../../types/domain.ts';
import { resolveReportAnchorDate } from '../accounting/tier1-period-report.ts';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

/**
 * Verticals that normally operate via direct invoices, room/unit bookings, or solo work
 * without a physical retail cashier drawer. Shift UI is hidden by default for these verticals,
 * while remaining optionally toggleable in Settings if needed.
 */
export const NON_COUNTER_SHIFT_VERTICALS: ReadonlySet<BusinessVertical> = new Set([
  'FREELANCE',
  'KOST_KONTRAKAN',
  'HOMESTAY_VILLA',
  'RENTAL_KENDARAAN',
  'SEWA_GARASI',
  'BIMBEL_KURSUS_GYM',
  'PETERNAKAN_PERTANIAN',
  'MANUFAKTUR_KECIL',
]);

export function isCashierShiftRecommendedForVertical(vertical: BusinessVertical): boolean {
  return !NON_COUNTER_SHIFT_VERTICALS.has(vertical);
}

export function resolveCashierShiftModeEnabled(
  tenant: Pick<Tenant, 'vertical' | 'settings'>
): boolean {
  if (typeof tenant.settings?.enableCashierShiftMode === 'boolean') {
    return tenant.settings.enableCashierShiftMode;
  }
  return isCashierShiftRecommendedForVertical(tenant.vertical);
}

export type ShiftVarianceStatus = 'PAS' | 'LEBIH' | 'KURANG';

export interface LiveShiftReconciliationResult {
  mode: 'ACTIVE_SHIFT' | 'DAILY_SUMMARY';
  shiftId: string | null;
  cashierName: string | null;
  openedAtLabel: string | null;
  dateLabel: string;
  orderCount: number;
  cashOrderCount: number;
  qrisOrderCount: number;
  otherNonCashOrderCount: number;
  totalSales: string;
  cashSales: string;
  qrisSales: string;
  otherNonCashSales: string;
  totalNonCashSales: string;
  cashExpenses: string;
  openingCash: string;
  expectedCashInDrawer: string;
  actualCashCounted: string;
  hasActualInput: boolean;
  cashVariance: string;
  varianceStatus: ShiftVarianceStatus;
  whatsappMessage: string;
}

function sanitizeDecimalInput(raw: string | number | null | undefined, fallback = '0'): Decimal {
  if (raw === null || raw === undefined) return new Decimal(fallback);
  const cleaned = String(raw).replace(/[^\d.-]/g, '').trim();
  if (!cleaned || cleaned === '-' || cleaned === '.') return new Decimal(fallback);
  try {
    return Decimal.max(new Decimal(0), new Decimal(cleaned));
  } catch {
    return new Decimal(fallback);
  }
}

function formatRpSimple(val: Decimal): string {
  const rounded = val.toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  const absStr = rounded.abs().toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return rounded.isNegative() ? `-Rp${absStr}` : `Rp${absStr}`;
}

export function computeLiveShiftReconciliation(params: {
  tenantName: string;
  shift?: CashierShift | null;
  orders: Order[];
  expenses: OperationalExpense[];
  fallbackOpeningCash?: string | number;
  actualCashCounted?: string | number | null;
  referenceDate?: Date;
}): LiveShiftReconciliationResult {
  const activeShift = params.shift && params.shift.status === 'OPEN' ? params.shift : null;
  const now = params.referenceDate ?? new Date();

  let orderCount = 0;
  let cashOrderCount = 0;
  let qrisOrderCount = 0;
  let otherNonCashOrderCount = 0;
  let totalSales = new Decimal(0);
  let cashSales = new Decimal(0);
  let qrisSales = new Decimal(0);
  let otherNonCashSales = new Decimal(0);
  let cashExpenses = new Decimal(0);

  let dateLabel = '';
  let openedAtLabel: string | null = null;
  let openingCash = new Decimal(0);

  if (activeShift) {
    const openedDate = new Date(activeShift.openedAt);
    const shiftOpenMs = Number.isNaN(openedDate.getTime()) ? 0 : openedDate.getTime();
    const shiftOpenDateIso = activeShift.openedAt.slice(0, 10);

    openingCash = sanitizeDecimalInput(activeShift.openingCash, '0');
    openedAtLabel = Number.isNaN(openedDate.getTime())
      ? activeShift.openedAt.slice(11, 16)
      : openedDate.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    dateLabel = (Number.isNaN(openedDate.getTime()) ? now : openedDate).toLocaleDateString(
      'id-ID',
      {
        weekday: 'long',
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      }
    );

    for (const o of params.orders) {
      if (o.paymentStatus !== 'PAID') continue;
      if (activeShift.branchId && o.branchId && o.branchId !== activeShift.branchId) continue;
      const ts = new Date(o.createdAt).getTime();
      if (Number.isNaN(ts) || ts < shiftOpenMs) continue;

      orderCount += 1;
      const grand = new Decimal(o.grandTotal || '0');
      totalSales = totalSales.plus(grand);

      const method = o.payment?.paymentMethod ?? 'CASH';
      if (method === 'CASH') {
        cashOrderCount += 1;
        cashSales = cashSales.plus(grand);
      } else if (method === 'SPLIT_CASH_QRIS') {
        const cashPart = new Decimal(o.payment?.cashPortion || '0');
        const nonCashPart = o.payment?.nonCashPortion
          ? new Decimal(o.payment.nonCashPortion)
          : Decimal.max(new Decimal(0), grand.minus(cashPart));
        if (cashPart.gt(0)) {
          cashOrderCount += 1;
          cashSales = cashSales.plus(cashPart);
        }
        if (nonCashPart.gt(0)) {
          otherNonCashOrderCount += 1;
          otherNonCashSales = otherNonCashSales.plus(nonCashPart);
        }
      } else if (method === 'QRIS_DYNAMIC') {
        qrisOrderCount += 1;
        qrisSales = qrisSales.plus(grand);
      } else {
        otherNonCashOrderCount += 1;
        otherNonCashSales = otherNonCashSales.plus(grand);
      }
    }

    for (const e of params.expenses) {
      if (activeShift.branchId && e.branchId && e.branchId !== activeShift.branchId) continue;
      // Only physical cash drawer expenses (account 1101 or unspecified) reduce drawer cash
      if (e.paymentAccountCode && e.paymentAccountCode !== '1101') continue;

      if (e.createdAt) {
        const expCreatedMs = new Date(e.createdAt).getTime();
        if (!Number.isNaN(expCreatedMs)) {
          if (expCreatedMs < shiftOpenMs) continue;
        } else if (e.expenseDate.slice(0, 10) < shiftOpenDateIso) {
          continue;
        }
      } else if (e.expenseDate.slice(0, 10) < shiftOpenDateIso) {
        continue;
      }

      cashExpenses = cashExpenses.plus(new Decimal(e.amount || '0'));
    }
  } else {
    const anchor = resolveReportAnchorDate(params.orders, params.expenses, now);
    const startMs = new Date(
      anchor.getFullYear(),
      anchor.getMonth(),
      anchor.getDate(),
      0,
      0,
      0,
      0
    ).getTime();
    const endMs = new Date(
      anchor.getFullYear(),
      anchor.getMonth(),
      anchor.getDate(),
      23,
      59,
      59,
      999
    ).getTime();

    openingCash = sanitizeDecimalInput(params.fallbackOpeningCash, '0');
    dateLabel = anchor.toLocaleDateString('id-ID', {
      weekday: 'long',
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });

    for (const o of params.orders) {
      if (o.paymentStatus !== 'PAID') continue;
      const ts = new Date(o.createdAt).getTime();
      if (Number.isNaN(ts) || ts < startMs || ts > endMs) continue;

      orderCount += 1;
      const grand = new Decimal(o.grandTotal || '0');
      totalSales = totalSales.plus(grand);

      const method = o.payment?.paymentMethod ?? 'CASH';
      if (method === 'CASH') {
        cashOrderCount += 1;
        cashSales = cashSales.plus(grand);
      } else if (method === 'SPLIT_CASH_QRIS') {
        const cashPart = new Decimal(o.payment?.cashPortion || '0');
        const nonCashPart = o.payment?.nonCashPortion
          ? new Decimal(o.payment.nonCashPortion)
          : Decimal.max(new Decimal(0), grand.minus(cashPart));
        if (cashPart.gt(0)) {
          cashOrderCount += 1;
          cashSales = cashSales.plus(cashPart);
        }
        if (nonCashPart.gt(0)) {
          otherNonCashOrderCount += 1;
          otherNonCashSales = otherNonCashSales.plus(nonCashPart);
        }
      } else if (method === 'QRIS_DYNAMIC') {
        qrisOrderCount += 1;
        qrisSales = qrisSales.plus(grand);
      } else {
        otherNonCashOrderCount += 1;
        otherNonCashSales = otherNonCashSales.plus(grand);
      }
    }

    for (const e of params.expenses) {
      if (e.paymentAccountCode && e.paymentAccountCode !== '1101') continue;
      const ts = new Date(e.expenseDate).getTime();
      if (Number.isNaN(ts) || ts < startMs || ts > endMs) continue;
      cashExpenses = cashExpenses.plus(new Decimal(e.amount || '0'));
    }
  }

  const totalNonCashSales = qrisSales.plus(otherNonCashSales);
  const expectedCash = openingCash.plus(cashSales).minus(cashExpenses);

  const hasActualInput =
    params.actualCashCounted !== null &&
    params.actualCashCounted !== undefined &&
    String(params.actualCashCounted).trim() !== '';

  const actualCash = hasActualInput
    ? sanitizeDecimalInput(params.actualCashCounted, '0')
    : expectedCash;

  const variance = actualCash.minus(expectedCash).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  const varianceStatus: ShiftVarianceStatus = variance.eq(0)
    ? 'PAS'
    : variance.gt(0)
    ? 'LEBIH'
    : 'KURANG';

  const statusText =
    varianceStatus === 'PAS'
      ? 'PAS (Cocok 100%)'
      : varianceStatus === 'LEBIH'
      ? `LEBIH +${formatRpSimple(variance)}`
      : `KURANG -${formatRpSimple(variance.abs())}`;

  const messageLines = [
    activeShift ? '*REKAP TUTUP SHIFT KASIR*' : '*REKAP PENJUALAN HARIAN*',
    params.tenantName,
    `Tanggal: ${dateLabel}`,
    ...(activeShift
      ? [`Kasir: ${activeShift.cashierName} (Buka ${openedAtLabel ?? '-'})`]
      : []),
    '--------------------------------',
    `Total Transaksi: ${orderCount} struk`,
    `Total Penjualan Sistem: ${formatRpSimple(totalSales)}`,
    `- Tunai Masuk Laci (${cashOrderCount}x): ${formatRpSimple(cashSales)}`,
    `- QRIS Dinamis DOKU (${qrisOrderCount}x): ${formatRpSimple(qrisSales)}`,
    ...(otherNonCashSales.gt(0)
      ? [`- Non-Tunai Lainnya (${otherNonCashOrderCount}x): ${formatRpSimple(otherNonCashSales)}`]
      : []),
    `Pengeluaran Tunai: ${formatRpSimple(cashExpenses)}`,
    '--------------------------------',
    `Modal Awal Laci: ${formatRpSimple(openingCash)}`,
    `Kas Seharusnya di Laci: ${formatRpSimple(expectedCash)}`,
    `Uang Fisik Dihitung: ${formatRpSimple(actualCash)}`,
    `Selisih Laci: ${statusText}`,
  ];

  return {
    mode: activeShift ? 'ACTIVE_SHIFT' : 'DAILY_SUMMARY',
    shiftId: activeShift?.id ?? null,
    cashierName: activeShift?.cashierName ?? null,
    openedAtLabel,
    dateLabel,
    orderCount,
    cashOrderCount,
    qrisOrderCount,
    otherNonCashOrderCount,
    totalSales: totalSales.toFixed(4),
    cashSales: cashSales.toFixed(4),
    qrisSales: qrisSales.toFixed(4),
    otherNonCashSales: otherNonCashSales.toFixed(4),
    totalNonCashSales: totalNonCashSales.toFixed(4),
    cashExpenses: cashExpenses.toFixed(4),
    openingCash: openingCash.toFixed(4),
    expectedCashInDrawer: expectedCash.toFixed(4),
    actualCashCounted: actualCash.toFixed(4),
    hasActualInput,
    cashVariance: variance.toFixed(4),
    varianceStatus,
    whatsappMessage: messageLines.join('\n'),
  };
}
