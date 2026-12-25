/**
 * KasirAkun UMKM — Owner Control Engine (0-Token, Strictly Decimal.js)
 *
 * Pure analytics for UMKM owners:
 * 1. Daily & Monthly Revenue Target Progress with automatic pace tracking.
 * 2. Approaching Expiry Stock & Lowest Product Margin Detection.
 * 3. Cashier Leakage Alerts (abnormal discounts, elevated returns/voids, negative shift cash variance).
 */

import Decimal from 'decimal.js';
import type {
  AuditLog,
  CashierShift,
  Order,
  Product,
  SalesReturnRecord,
} from '../../types/domain.ts';
import { resolveReportAnchorDate } from '../accounting/tier1-period-report.ts';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export type TargetPaceStatus =
  | 'BELUM_DIATUR'
  | 'TERCAPAI'
  | 'SESUAI_TARGET'
  | 'PERLU_DORONGAN';

export interface SingleTargetProgress {
  target: string; // NUMERIC(19,4)
  achieved: string; // NUMERIC(19,4)
  remaining: string; // NUMERIC(19,4)
  progressPct: number; // 0..999 (1 decimal place)
  clampedBarPct: number; // 0..100 for UI progress bar
  expectedPacePct?: number; // For monthly pace vs day-of-month
  status: TargetPaceStatus;
  orderCount: number;
}

export interface RevenueTargetProgressResult {
  anchorDateYmd: string;
  monthLabel: string;
  daily: SingleTargetProgress;
  monthly: SingleTargetProgress;
}

function toSafeDecimal(raw: string | number | null | undefined): Decimal {
  if (raw === null || raw === undefined) return new Decimal(0);
  const cleaned = String(raw).replace(/[^\d.-]/g, '').trim();
  if (!cleaned || cleaned === '-' || cleaned === '.') return new Decimal(0);
  try {
    return Decimal.max(new Decimal(0), new Decimal(cleaned));
  } catch {
    return new Decimal(0);
  }
}

function formatLocalYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatRpCompact(val: Decimal): string {
  const rounded = val.toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  const absStr = rounded.abs().toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return rounded.isNegative() ? `-Rp${absStr}` : `Rp${absStr}`;
}

export function computeRevenueTargetProgress(params: {
  orders: Order[];
  dailyTarget?: string | number | null;
  monthlyTarget?: string | number | null;
  referenceDate?: Date;
}): RevenueTargetProgressResult {
  const refNow = params.referenceDate ?? new Date();
  const anchor = resolveReportAnchorDate(params.orders, [], refNow);
  const anchorYmd = formatLocalYmd(anchor);
  const anchorYm = anchorYmd.slice(0, 7);

  const monthLabel = anchor.toLocaleDateString('id-ID', {
    month: 'long',
    year: 'numeric',
  });

  let dailyAchieved = new Decimal(0);
  let dailyOrderCount = 0;
  let monthlyAchieved = new Decimal(0);
  let monthlyOrderCount = 0;

  for (const ord of params.orders) {
    if (ord.paymentStatus !== 'PAID') continue;
    const ordDate = new Date(ord.createdAt);
    if (Number.isNaN(ordDate.getTime())) continue;
    const ordYmd = formatLocalYmd(ordDate);
    const grand = toSafeDecimal(ord.grandTotal);

    if (ordYmd.slice(0, 7) === anchorYm) {
      monthlyAchieved = monthlyAchieved.plus(grand);
      monthlyOrderCount += 1;
    }
    if (ordYmd === anchorYmd) {
      dailyAchieved = dailyAchieved.plus(grand);
      dailyOrderCount += 1;
    }
  }

  const dailyTargetDec = toSafeDecimal(params.dailyTarget);
  const monthlyTargetDec = toSafeDecimal(params.monthlyTarget);

  const buildDaily = (): SingleTargetProgress => {
    if (dailyTargetDec.lte(0)) {
      return {
        target: '0.0000',
        achieved: dailyAchieved.toFixed(4),
        remaining: '0.0000',
        progressPct: 0,
        clampedBarPct: 0,
        status: 'BELUM_DIATUR',
        orderCount: dailyOrderCount,
      };
    }
    const pct = dailyAchieved.div(dailyTargetDec).times(100).toDecimalPlaces(1).toNumber();
    const remaining = Decimal.max(new Decimal(0), dailyTargetDec.minus(dailyAchieved));
    const status: TargetPaceStatus =
      pct >= 100 ? 'TERCAPAI' : pct >= 60 ? 'SESUAI_TARGET' : 'PERLU_DORONGAN';
    return {
      target: dailyTargetDec.toFixed(4),
      achieved: dailyAchieved.toFixed(4),
      remaining: remaining.toFixed(4),
      progressPct: pct,
      clampedBarPct: Math.min(100, Math.max(0, pct)),
      status,
      orderCount: dailyOrderCount,
    };
  };

  const buildMonthly = (): SingleTargetProgress => {
    const daysInMonth = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0).getDate();
    const dayOfMonth = Math.max(1, anchor.getDate());
    const expectedPacePct = new Decimal(dayOfMonth)
      .div(daysInMonth)
      .times(100)
      .toDecimalPlaces(1)
      .toNumber();

    if (monthlyTargetDec.lte(0)) {
      return {
        target: '0.0000',
        achieved: monthlyAchieved.toFixed(4),
        remaining: '0.0000',
        progressPct: 0,
        clampedBarPct: 0,
        expectedPacePct,
        status: 'BELUM_DIATUR',
        orderCount: monthlyOrderCount,
      };
    }
    const pct = monthlyAchieved.div(monthlyTargetDec).times(100).toDecimalPlaces(1).toNumber();
    const remaining = Decimal.max(new Decimal(0), monthlyTargetDec.minus(monthlyAchieved));
    const status: TargetPaceStatus =
      pct >= 100
        ? 'TERCAPAI'
        : pct >= expectedPacePct * 0.85
        ? 'SESUAI_TARGET'
        : 'PERLU_DORONGAN';
    return {
      target: monthlyTargetDec.toFixed(4),
      achieved: monthlyAchieved.toFixed(4),
      remaining: remaining.toFixed(4),
      progressPct: pct,
      clampedBarPct: Math.min(100, Math.max(0, pct)),
      expectedPacePct,
      status,
      orderCount: monthlyOrderCount,
    };
  };

  return {
    anchorDateYmd: anchorYmd,
    monthLabel,
    daily: buildDaily(),
    monthly: buildMonthly(),
  };
}

// =========================================================================
// 2. APPROACHING EXPIRY & LOWEST MARGIN PRODUCTS
// =========================================================================

export type ExpirySeverity = 'EXPIRED' | 'CRITICAL_7D' | 'WARNING_30D';

export interface ExpiringProductItem {
  productId: string;
  sku: string;
  name: string;
  unit: string;
  expiryDate: string; // YYYY-MM-DD
  daysRemaining: number;
  severity: ExpirySeverity;
  stockQty: string;
  stockValueAtRisk: string; // NUMERIC(19,4)
}

export interface LowMarginProductItem {
  productId: string;
  sku: string;
  name: string;
  unit: string;
  sellingPrice: string;
  costPriceAvg: string;
  unitProfit: string;
  marginPct: number;
  severity: 'RUGI' | 'TIPIS';
}

export interface ProductHealthReport {
  expiringItems: ExpiringProductItem[];
  expiredCount: number;
  critical7dCount: number;
  warning30dCount: number;
  totalExpiryValueAtRisk: string;
  lowMarginItems: LowMarginProductItem[];
  lossMakingCount: number;
  thinMarginCount: number;
  trackedExpiryProductCount: number;
}

function extractProductExpiryYmd(product: Product): string | null {
  const candidates = [
    product.expiryDate,
    product.customAttributes?.expiryDate,
    product.customAttributes?.expiredDate,
    product.customAttributes?.tanggalKadaluarsa,
    product.customAttributes?.expDate,
  ];
  for (const raw of candidates) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
      return trimmed.slice(0, 10);
    }
  }
  return null;
}

export function analyzeProductExpiryAndMargins(params: {
  products: Product[];
  referenceDate?: Date;
  expiryWindowDays?: number;
  lowMarginThresholdPct?: number;
  maxLowMarginItems?: number;
}): ProductHealthReport {
  const refNow = params.referenceDate ?? new Date();
  const todayUtcMs = Date.UTC(refNow.getFullYear(), refNow.getMonth(), refNow.getDate());
  const windowDays = params.expiryWindowDays ?? 30;
  const lowMarginThreshold = params.lowMarginThresholdPct ?? 15;
  const maxLowMargin = params.maxLowMarginItems ?? 6;

  const expiringItems: ExpiringProductItem[] = [];
  const lowMarginCandidates: LowMarginProductItem[] = [];
  let trackedExpiryProductCount = 0;
  let totalExpiryRisk = new Decimal(0);

  for (const p of params.products) {
    if (!p.isAvailable) continue;

    // 1. Expiry detection (only for stock-bearing items with positive stock or explicitly tracked)
    const expYmd = extractProductExpiryYmd(p);
    if (expYmd) {
      trackedExpiryProductCount += 1;
      const [yy, mm, dd] = expYmd.split('-').map(Number);
      const expUtcMs = Date.UTC(yy, mm - 1, dd);
      const daysRemaining = Math.floor((expUtcMs - todayUtcMs) / 86_400_000);
      const stockDec = toSafeDecimal(p.stockQty);

      if (daysRemaining <= windowDays && stockDec.gt(0)) {
        const severity: ExpirySeverity =
          daysRemaining < 0 ? 'EXPIRED' : daysRemaining <= 7 ? 'CRITICAL_7D' : 'WARNING_30D';
        const costDec = toSafeDecimal(p.costPriceAvg);
        const valueAtRisk = stockDec.times(costDec).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
        totalExpiryRisk = totalExpiryRisk.plus(valueAtRisk);
        expiringItems.push({
          productId: p.id,
          sku: p.sku,
          name: p.name,
          unit: p.unit,
          expiryDate: expYmd,
          daysRemaining,
          severity,
          stockQty: stockDec.toFixed(4),
          stockValueAtRisk: valueAtRisk.toFixed(4),
        });
      }
    }

    // 2. Margin detection (sellable items with sellingPrice > 0 and costPriceAvg > 0)
    if (p.itemType === 'RAW_MATERIAL') continue;
    const sellDec = toSafeDecimal(p.sellingPrice);
    const costDec = toSafeDecimal(p.costPriceAvg);
    if (sellDec.gt(0) && costDec.gt(0)) {
      const unitProfit = sellDec.minus(costDec);
      const marginPct = unitProfit.div(sellDec).times(100).toDecimalPlaces(1).toNumber();
      if (marginPct < lowMarginThreshold) {
        lowMarginCandidates.push({
          productId: p.id,
          sku: p.sku,
          name: p.name,
          unit: p.unit,
          sellingPrice: sellDec.toFixed(4),
          costPriceAvg: costDec.toFixed(4),
          unitProfit: unitProfit.toFixed(4),
          marginPct,
          severity: unitProfit.lte(0) ? 'RUGI' : 'TIPIS',
        });
      }
    }
  }

  expiringItems.sort((a, b) => a.daysRemaining - b.daysRemaining);
  lowMarginCandidates.sort((a, b) => a.marginPct - b.marginPct);

  return {
    expiringItems,
    expiredCount: expiringItems.filter((i) => i.severity === 'EXPIRED').length,
    critical7dCount: expiringItems.filter((i) => i.severity === 'CRITICAL_7D').length,
    warning30dCount: expiringItems.filter((i) => i.severity === 'WARNING_30D').length,
    totalExpiryValueAtRisk: totalExpiryRisk.toFixed(4),
    lowMarginItems: lowMarginCandidates.slice(0, maxLowMargin),
    lossMakingCount: lowMarginCandidates.filter((i) => i.severity === 'RUGI').length,
    thinMarginCount: lowMarginCandidates.filter((i) => i.severity === 'TIPIS').length,
    trackedExpiryProductCount,
  };
}

// =========================================================================
// 3. CASHIER LEAKAGE ALERTS (DISKON, RETUR/VOID, SELISIH KAS SHIFT)
// =========================================================================

export type LeakageCategory = 'DISKON' | 'RETUR_VOID' | 'SELISIH_KAS';

export interface CashierLeakageAlert {
  id: string;
  severity: 'HIGH' | 'MEDIUM';
  category: LeakageCategory;
  title: string;
  detail: string;
  metricValue: string;
  actionLabel: string;
  actionRoute: string;
}

export function detectCashierLeakageAlerts(params: {
  orders: Order[];
  salesReturns?: SalesReturnRecord[];
  cashierShifts?: CashierShift[];
  auditLogs?: AuditLog[];
  referenceDate?: Date;
  highDiscountRatioPct?: number;
}): CashierLeakageAlert[] {
  const refNow = params.referenceDate ?? new Date();
  const anchor = resolveReportAnchorDate(params.orders, [], refNow);
  const sevenDaysAgoMs = anchor.getTime() - 7 * 86_400_000;
  const thirtyDaysAgoMs = anchor.getTime() - 30 * 86_400_000;
  const discountThresholdPct = params.highDiscountRatioPct ?? 20;

  const alerts: CashierLeakageAlert[] = [];

  // A. Abnormal manual discounts (>= 20% of subtotal and >= Rp10.000 in last 30 days)
  const highDiscountOrders: Array<{ order: Order; pct: number; discDec: Decimal }> = [];
  for (const ord of params.orders) {
    if (ord.paymentStatus !== 'PAID') continue;
    const ts = new Date(ord.createdAt).getTime();
    if (Number.isNaN(ts) || ts < thirtyDaysAgoMs) continue;
    const subDec = toSafeDecimal(ord.subtotal);
    const discDec = toSafeDecimal(ord.discountAmount);
    if (subDec.lte(0) || discDec.lt(10000)) continue;
    const pct = discDec.div(subDec).times(100).toDecimalPlaces(1).toNumber();
    if (pct >= discountThresholdPct) {
      highDiscountOrders.push({ order: ord, pct, discDec });
    }
  }

  if (highDiscountOrders.length > 0) {
    highDiscountOrders.sort((a, b) => b.pct - a.pct);
    const worst = highDiscountOrders[0];
    const totalHighDisc = highDiscountOrders.reduce(
      (sum, item) => sum.plus(item.discDec),
      new Decimal(0)
    );
    alerts.push({
      id: `leak-discount-${worst.order.id}`,
      severity: highDiscountOrders.length >= 2 || worst.pct >= 35 ? 'HIGH' : 'MEDIUM',
      category: 'DISKON',
      title: `Diskon Tidak Wajar pada ${highDiscountOrders.length} Transaksi`,
      detail: `Nota ${worst.order.orderNumber} mendapat diskon ${worst.pct}% (${formatRpCompact(worst.discDec)}). Total diskon besar 30 hari terakhir: ${formatRpCompact(totalHighDisc)}.`,
      metricValue: `${worst.pct}%`,
      actionLabel: 'Cek Riwayat Transaksi',
      actionRoute: '/transactions',
    });
  }

  // B. Elevated recent returns or void orders (last 7 days)
  const recentReturns = (params.salesReturns ?? []).filter((ret) => {
    const ts = new Date(ret.createdAt).getTime();
    return !Number.isNaN(ts) && ts >= sevenDaysAgoMs;
  });
  const recentOrders = params.orders.filter((ord) => {
    const ts = new Date(ord.createdAt).getTime();
    return !Number.isNaN(ts) && ts >= sevenDaysAgoMs;
  });
  const recentVoidCount = recentOrders.filter((o) => o.paymentStatus === 'VOID').length;
  const combinedIncidents = recentReturns.length + recentVoidCount;
  const incidentRatioPct =
    recentOrders.length > 0
      ? new Decimal(combinedIncidents).div(recentOrders.length).times(100).toDecimalPlaces(1).toNumber()
      : 0;

  if (combinedIncidents >= 2 || (recentOrders.length >= 5 && incidentRatioPct >= 10)) {
    const totalRefund = recentReturns.reduce(
      (sum, r) => sum.plus(toSafeDecimal(r.totalRefundAmount)),
      new Decimal(0)
    );
    alerts.push({
      id: 'leak-returns-voids-7d',
      severity: combinedIncidents >= 3 || incidentRatioPct >= 15 ? 'HIGH' : 'MEDIUM',
      category: 'RETUR_VOID',
      title: `Retur & Pembatalan Meningkat (${combinedIncidents}x dalam 7 Hari)`,
      detail: `Tercatat ${recentReturns.length} retur (${formatRpCompact(totalRefund)}) dan ${recentVoidCount} nota dibatalkan. Pastikan barang retur kembali ke rak atau gudang.`,
      metricValue: `${combinedIncidents}x`,
      actionLabel: 'Periksa Retur Penjualan',
      actionRoute: '/sales-returns',
    });
  }

  // C. Negative shift cash variance (any closed shift with shortage < 0)
  const shortageShifts = (params.cashierShifts ?? []).filter((sh) => {
    if (sh.status !== 'CLOSED') return false;
    const variance = new Decimal(sh.cashVariance || '0');
    return variance.lt(0);
  });

  if (shortageShifts.length > 0) {
    const totalShortage = shortageShifts.reduce(
      (sum, sh) => sum.plus(new Decimal(sh.cashVariance || '0').abs()),
      new Decimal(0)
    );
    const latest = shortageShifts[0];
    alerts.push({
      id: `leak-shift-shortage-${latest.id}`,
      severity: shortageShifts.length >= 2 || totalShortage.gte(50000) ? 'HIGH' : 'MEDIUM',
      category: 'SELISIH_KAS',
      title: `Selisih Kas Laci Kurang (${shortageShifts.length} Shift)`,
      detail: `Total selisih minus ${formatRpCompact(totalShortage)}, terakhir pada shift ${latest.cashierName}. Cocokkan uang fisik dan bukti pengeluaran tunai.`,
      metricValue: `-${formatRpCompact(totalShortage)}`,
      actionLabel: 'Cek Log Aktivitas',
      actionRoute: '/activity-log',
    });
  }

  return alerts;
}
