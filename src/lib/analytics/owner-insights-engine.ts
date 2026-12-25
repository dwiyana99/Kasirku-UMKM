/**
 * KasirAkun UMKM — Practical 0-Token Owner Insights & Operational Automation Engine
 * All monetary, margin, variance, and stock math strictly uses Decimal.js.
 * Covers:
 * 1. Top Selling, Highest Profit & Slow-Moving/Dead Stock Summary
 * 2. 1-Click Daily Cashier Closing + WhatsApp Owner Recap
 * 3. Vertical & Plan-Aware Due Date Reminders (Kasbon, PO Tempo, Sewa Kost)
 * 4. Bulk Repricing Strategy Preview (Markup % from HPP or Fixed Rp Delta)
 */

import Decimal from 'decimal.js';
import type {
  Category,
  OperationalExpense,
  Order,
  Product,
  TenantWorkspaceData,
} from '../../types/domain.ts';
import { tenantHasAddOn } from '../saas/hybrid-pricing.ts';
import { resolveReportAnchorDate } from '../accounting/tier1-period-report.ts';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export interface ProductPerformanceItem {
  productId: string;
  name: string;
  sku: string;
  unit: string;
  qtySold: string;
  revenue: string;
  grossProfit: string;
  stockQty: string;
  stockValue: string;
}

export interface ProductPerformanceSummary {
  topSelling: ProductPerformanceItem[];
  topProfitable: ProductPerformanceItem[];
  slowMoving: ProductPerformanceItem[];
}

export function computeProductPerformanceSummary(
  products: Product[],
  orders: Order[]
): ProductPerformanceSummary {
  const paidOrders = orders.filter((o) => o.paymentStatus === 'PAID');
  const statsMap = new Map<
    string,
    { qty: Decimal; revenue: Decimal; cost: Decimal; name: string }
  >();

  for (const order of paidOrders) {
    for (const item of order.items) {
      const qty = new Decimal(item.qty || '0');
      const unitPrice = new Decimal(item.unitPrice || '0');
      const rev = unitPrice.times(qty);
      const prod = products.find((p) => p.id === item.productId);
      const unitCost =
        item.unitCogs !== undefined && item.unitCogs !== ''
          ? new Decimal(item.unitCogs)
          : new Decimal(prod?.costPriceAvg || '0');
      const cost = unitCost.times(qty);

      const prev = statsMap.get(item.productId) ?? {
        qty: new Decimal(0),
        revenue: new Decimal(0),
        cost: new Decimal(0),
        name: item.itemNameSnapshot,
      };
      prev.qty = prev.qty.plus(qty);
      prev.revenue = prev.revenue.plus(rev);
      prev.cost = prev.cost.plus(cost);
      statsMap.set(item.productId, prev);
    }
  }

  const allMetrics: ProductPerformanceItem[] = products
    .filter((p) => p.isAvailable && p.itemType !== 'RAW_MATERIAL')
    .map((p) => {
      const stat = statsMap.get(p.id);
      const qtySold = stat?.qty ?? new Decimal(0);
      const revenue = stat?.revenue ?? new Decimal(0);
      const grossProfit = stat ? stat.revenue.minus(stat.cost) : new Decimal(0);
      const stockQty = new Decimal(p.stockQty || '0');
      const stockValue = stockQty.times(new Decimal(p.costPriceAvg || '0'));

      return {
        productId: p.id,
        name: p.name,
        sku: p.sku,
        unit: p.unit,
        qtySold: qtySold.toFixed(4),
        revenue: revenue.toFixed(4),
        grossProfit: grossProfit.toFixed(4),
        stockQty: stockQty.toFixed(4),
        stockValue: stockValue.toFixed(4),
      };
    });

  const topSelling = allMetrics
    .filter((m) => new Decimal(m.qtySold).gt(0))
    .sort((a, b) => new Decimal(b.qtySold).comparedTo(new Decimal(a.qtySold)))
    .slice(0, 3);

  const topProfitable = allMetrics
    .filter((m) => new Decimal(m.grossProfit).gt(0))
    .sort((a, b) => new Decimal(b.grossProfit).comparedTo(new Decimal(a.grossProfit)))
    .slice(0, 3);

  const slowMoving = allMetrics
    .filter((m) => new Decimal(m.stockQty).gt(0) && new Decimal(m.qtySold).eq(0))
    .sort((a, b) => new Decimal(b.stockValue).comparedTo(new Decimal(a.stockValue)))
    .slice(0, 4);

  return { topSelling, topProfitable, slowMoving };
}

export interface DailyClosingSummary {
  dateLabel: string;
  orderCount: number;
  totalSales: string;
  cashSales: string;
  nonCashSales: string;
  cashExpenses: string;
  expectedCashInDrawer: string;
  openingCash: string;
  actualCashCounted: string;
  cashVariance: string;
  varianceStatus: 'MATCH' | 'SURPLUS' | 'SHORTAGE';
  whatsappMessage: string;
}

function formatRpSimple(val: Decimal): string {
  const rounded = val.toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  const absStr = rounded.abs().toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return rounded.isNegative() ? `-Rp${absStr}` : `Rp${absStr}`;
}

export function computeDailyClosingSummary(params: {
  tenantName: string;
  orders: Order[];
  expenses: OperationalExpense[];
  openingCash?: string | number;
  actualCashCounted: string | number;
  referenceDate?: Date;
}): DailyClosingSummary {
  const { tenantName, orders, expenses, referenceDate } = params;
  const anchor = resolveReportAnchorDate(orders, expenses, referenceDate);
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

  let orderCount = 0;
  let totalSales = new Decimal(0);
  let cashSales = new Decimal(0);
  let nonCashSales = new Decimal(0);

  for (const o of orders) {
    if (o.paymentStatus !== 'PAID') continue;
    const ts = new Date(o.createdAt).getTime();
    if (Number.isNaN(ts) || ts < startMs || ts > endMs) continue;
    orderCount += 1;
    const grand = new Decimal(o.grandTotal || '0');
    totalSales = totalSales.plus(grand);
    const method = o.payment?.paymentMethod ?? 'CASH';
    if (method === 'CASH') {
      cashSales = cashSales.plus(grand);
    } else {
      nonCashSales = nonCashSales.plus(grand);
    }
  }

  let cashExpenses = new Decimal(0);
  for (const e of expenses) {
    const ts = new Date(e.expenseDate).getTime();
    if (Number.isNaN(ts) || ts < startMs || ts > endMs) continue;
    cashExpenses = cashExpenses.plus(new Decimal(e.amount || '0'));
  }

  const openingCash = new Decimal(
    String(params.openingCash || '0').replace(/[^\d.-]/g, '') || '0'
  );
  const actualCash = new Decimal(
    String(params.actualCashCounted || '0').replace(/[^\d.-]/g, '') || '0'
  );
  const expectedCash = openingCash.plus(cashSales).minus(cashExpenses);
  const variance = actualCash.minus(expectedCash);

  const varianceStatus: 'MATCH' | 'SURPLUS' | 'SHORTAGE' = variance.eq(0)
    ? 'MATCH'
    : variance.gt(0)
    ? 'SURPLUS'
    : 'SHORTAGE';

  const dateLabel = anchor.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  const statusText =
    varianceStatus === 'MATCH'
      ? 'PAS (Cocok 100%)'
      : varianceStatus === 'SURPLUS'
      ? `LEBIH ${formatRpSimple(variance)}`
      : `KURANG ${formatRpSimple(variance.abs())}`;

  const whatsappMessage = [
    `*REKAP TUTUP KASIR HARIAN*`,
    `${tenantName}`,
    `Tanggal: ${dateLabel}`,
    `--------------------------------`,
    `Jumlah Transaksi: ${orderCount} struk`,
    `Total Penjualan: ${formatRpSimple(totalSales)}`,
    `- Tunai: ${formatRpSimple(cashSales)}`,
    `- Non-Tunai: ${formatRpSimple(nonCashSales)}`,
    `Pengeluaran Hari Ini: ${formatRpSimple(cashExpenses)}`,
    `--------------------------------`,
    `Modal Awal Laci: ${formatRpSimple(openingCash)}`,
    `Kas Seharusnya di Laci: ${formatRpSimple(expectedCash)}`,
    `Uang Fisik Dihitung: ${formatRpSimple(actualCash)}`,
    `Selisih Laci: ${statusText}`,
  ].join('\n');

  return {
    dateLabel,
    orderCount,
    totalSales: totalSales.toFixed(4),
    cashSales: cashSales.toFixed(4),
    nonCashSales: nonCashSales.toFixed(4),
    cashExpenses: cashExpenses.toFixed(4),
    expectedCashInDrawer: expectedCash.toFixed(4),
    openingCash: openingCash.toFixed(4),
    actualCashCounted: actualCash.toFixed(4),
    cashVariance: variance.toFixed(4),
    varianceStatus,
    whatsappMessage,
  };
}

export interface DueReminderItem {
  id: string;
  kind: 'KASBON' | 'PO_SUPPLIER' | 'KOST_BILL';
  title: string;
  detail: string;
  amount: string;
  route: string;
  ctaLabel: string;
  tone: 'amber' | 'rose' | 'stone';
}

/**
 * Generates vertical- and plan-aware due reminders without cluttering irrelevant plans.
 */
export function computeDueReminders(workspace: TenantWorkspaceData): DueReminderItem[] {
  const reminders: DueReminderItem[] = [];
  const { tenant } = workspace;
  const hasPo = tenantHasAddOn(tenant, 'ADDON_PURCHASE_ORDER');
  const hasCrm = tenantHasAddOn(tenant, 'ADDON_PROMO_CRM');

  // 1. Customer Kasbon / Piutang (ONLY if CRM add-on/plan active)
  if (hasCrm) {
    const debtors = (workspace.crmCustomers ?? []).filter((c) =>
      new Decimal(c.receivableBalance || '0').gt(0)
    );
    if (debtors.length > 0) {
      const totalKasbon = debtors.reduce(
        (acc, c) => acc.plus(new Decimal(c.receivableBalance || '0')),
        new Decimal(0)
      );
      reminders.push({
        id: 'rem-kasbon',
        kind: 'KASBON',
        title: `${debtors.length} pelanggan punya tagihan kasbon`,
        detail: `Total piutang belum dibayar ${formatRpSimple(totalKasbon)}. Kirim pengingat WA dari Manajemen CRM.`,
        amount: totalKasbon.toFixed(4),
        route: '/crm',
        ctaLabel: 'Buka CRM',
        tone: 'amber',
      });
    }
  }

  // 2. Unpaid Supplier PO (ONLY if tenant has ADDON_PURCHASE_ORDER)
  if (hasPo) {
    const unpaidPos = (workspace.purchaseOrders ?? []).filter(
      (po) =>
        po.status !== 'CANCELLED' &&
        po.paymentType === 'TEMPO_HUTANG'
    );
    let totalRemainingDebt = new Decimal(0);
    for (const po of unpaidPos) {
      const total = new Decimal(po.totalEstimatedCost || '0');
      const paid = new Decimal(po.amountPaid ?? po.paidAmount ?? '0');
      const rem = Decimal.max(0, total.minus(paid));
      totalRemainingDebt = totalRemainingDebt.plus(rem);
    }

    if (totalRemainingDebt.gt(0)) {
      reminders.push({
        id: 'rem-po-tempo',
        kind: 'PO_SUPPLIER',
        title: 'Ada hutang tempo ke supplier',
        detail: `Sisa tagihan kulakan tempo tercatat ${formatRpSimple(totalRemainingDebt)}. Cek tanggal jatuh tempo di daftar PO.`,
        amount: totalRemainingDebt.toFixed(4),
        route: '/procurement',
        ctaLabel: 'Cek PO',
        tone: 'rose',
      });
    }
  }

  // 3. Kost Rent Bills & Upcoming Due Dates (ONLY for KOST_KONTRAKAN vertical)
  if (tenant.vertical === 'KOST_KONTRAKAN') {
    const unpaidInvoices = (workspace.boardingInvoices ?? []).filter(
      (inv) => inv.paymentStatus === 'UNPAID' || inv.paymentStatus === 'OVERDUE'
    );
    if (unpaidInvoices.length > 0) {
      const totalRent = unpaidInvoices.reduce(
        (acc, inv) => acc.plus(new Decimal(inv.totalAmount || '0')),
        new Decimal(0)
      );
      const overdueCount = unpaidInvoices.filter((inv) => inv.paymentStatus === 'OVERDUE').length;
      reminders.push({
        id: 'rem-kost-bills',
        kind: 'KOST_BILL',
        title:
          overdueCount > 0
            ? `${unpaidInvoices.length} tagihan sewa kamar belum lunas (${overdueCount} terlambat)`
            : `${unpaidInvoices.length} tagihan sewa kamar menunggu pembayaran`,
        detail: `Total tagihan berjalan ${formatRpSimple(totalRent)}. Kirim pengingat WhatsApp langsung dari menu Kamar & Tagihan Kost.`,
        amount: totalRent.toFixed(4),
        route: '/kost',
        ctaLabel: 'Lihat Tagihan',
        tone: overdueCount > 0 ? 'rose' : 'amber',
      });
    }

    // Also alert if any active Kost tenant has nextDueDate <= 7 days ahead (even before invoice generated)
    const todayStart = new Date();
    const todayUtc = Date.UTC(
      todayStart.getFullYear(),
      todayStart.getMonth(),
      todayStart.getDate()
    );
    const dueSoonTenants = (workspace.boardingTenants ?? []).filter((t) => {
      if (!t.isActive || !t.nextDueDate) return false;
      const m = t.nextDueDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (!m) return false;
      const dueUtc = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
      const diffDays = Math.round((dueUtc - todayUtc) / 86_400_000);
      return diffDays >= 0 && diffDays <= 7;
    });
    if (dueSoonTenants.length > 0) {
      reminders.push({
        id: 'rem-kost-upcoming',
        kind: 'KOST_BILL',
        title: `${dueSoonTenants.length} penghuni kost jatuh tempo dalam 7 hari`,
        detail: `Segera siapkan tagihan atau kirim pengingat WhatsApp ke penghuni sebelum tanggal jatuh tempo.`,
        amount: '0.0000',
        route: '/kost',
        ctaLabel: 'Cek Jatuh Tempo',
        tone: 'amber',
      });
    }
  }

  // 4. Sewa Garasi Due Slots (ONLY for SEWA_GARASI vertical)
  if (tenant.vertical === 'SEWA_GARASI') {
    const dueSlots = (workspace.verticalOps?.garageSlots ?? []).filter(
      (s) => s.status === 'TERISI' && s.paymentStatus !== 'LUNAS'
    );
    if (dueSlots.length > 0) {
      const totalGarage = dueSlots.reduce(
        (acc, s) => acc.plus(new Decimal(s.monthlyRate || '0')),
        new Decimal(0)
      );
      reminders.push({
        id: 'rem-garasi-due',
        kind: 'KOST_BILL',
        title: `${dueSlots.length} slot garasi jatuh tempo bulan ini`,
        detail: `Total sewa belum lunas ${formatRpSimple(totalGarage)}. Kirim pengingat WhatsApp dari menu Slot Garasi.`,
        amount: totalGarage.toFixed(4),
        route: '/operations',
        ctaLabel: 'Buka Slot Garasi',
        tone: 'amber',
      });
    }
  }

  // 5. Bimbel / Kursus / Gym Unpaid SPP Bills (ONLY for BIMBEL_KURSUS_GYM vertical)
  if (tenant.vertical === 'BIMBEL_KURSUS_GYM') {
    const unpaidSpp = (workspace.verticalOps?.academyInvoices ?? []).filter(
      (b) => b.status !== 'PAID'
    );
    if (unpaidSpp.length > 0) {
      const totalSpp = unpaidSpp.reduce(
        (acc, b) => acc.plus(new Decimal(b.amount || '0')),
        new Decimal(0)
      );
      reminders.push({
        id: 'rem-bimbel-spp',
        kind: 'KOST_BILL',
        title: `${unpaidSpp.length} tagihan SPP / iuran member belum lunas`,
        detail: `Total iuran tertunda ${formatRpSimple(totalSpp)}. Kirim pengingat ke orang tua/member dari menu SPP & Kelas.`,
        amount: totalSpp.toFixed(4),
        route: '/operations',
        ctaLabel: 'Lihat Tagihan SPP',
        tone: 'amber',
      });
    }
  }

  return reminders;
}

export type BulkRepriceMode = 'MARKUP_FROM_HPP' | 'ADD_FIXED_RP' | 'PCT_CURRENT_PRICE';

export interface BulkRepriceStrategy {
  categoryIdFilter: string; // 'ALL' or categoryId
  mode: BulkRepriceMode;
  value: string | number;
  roundingStep: 0 | 100 | 500 | 1000;
}

export interface BulkRepricePreviewRow {
  productId: string;
  name: string;
  categoryName: string;
  costPrice: string;
  currentPrice: string;
  newPrice: string;
  deltaAmount: string;
  marginPctAfter: string;
}

function roundUp(val: Decimal, step: 0 | 100 | 500 | 1000): Decimal {
  if (!step || step <= 0) return val.toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  return val.div(step).ceil().times(step);
}

export function computeBulkRepricingPreview(
  products: Product[],
  categories: Category[],
  strategy: BulkRepriceStrategy
): BulkRepricePreviewRow[] {
  const cleanVal = String(strategy.value || '0').replace(/[^\d.-]/g, '') || '0';
  const paramVal = new Decimal(cleanVal);
  const catMap = new Map(categories.map((c) => [c.id, c.name]));

  return products
    .filter(
      (p) =>
        p.isAvailable &&
        p.itemType !== 'RAW_MATERIAL' &&
        (strategy.categoryIdFilter === 'ALL' || p.categoryId === strategy.categoryIdFilter)
    )
    .map((p) => {
      const hpp = new Decimal(p.costPriceAvg || '0');
      const curr = new Decimal(p.sellingPrice || '0');
      let rawNew = curr;

      if (strategy.mode === 'MARKUP_FROM_HPP') {
        const base = hpp.gt(0) ? hpp : curr;
        rawNew = base.times(new Decimal(1).plus(paramVal.div(100)));
      } else if (strategy.mode === 'ADD_FIXED_RP') {
        rawNew = Decimal.max(0, curr.plus(paramVal));
      } else {
        rawNew = Decimal.max(0, curr.times(new Decimal(1).plus(paramVal.div(100))));
      }

      const newPrice = roundUp(rawNew, strategy.roundingStep);
      const delta = newPrice.minus(curr);
      const marginAfter = newPrice.gt(0)
        ? newPrice.minus(hpp).div(newPrice).times(100)
        : new Decimal(0);

      return {
        productId: p.id,
        name: p.name,
        categoryName: (p.categoryId && catMap.get(p.categoryId)) || 'Umum',
        costPrice: hpp.toFixed(4),
        currentPrice: curr.toFixed(4),
        newPrice: newPrice.toFixed(4),
        deltaAmount: delta.toFixed(4),
        marginPctAfter: marginAfter.toFixed(1),
      };
    });
}

// ============================================================================
// OWNER EVENING BRIEF ENGINE (0-TOKEN, PURE DECIMAL.JS)
// ============================================================================

export interface KasbonDebtorQuickItem {
  customerId: string;
  name: string;
  phoneWa: string;
  balance: string;
  waUrl: string | null;
}

export interface OwnerEveningBrief {
  anchorDateYmd: string;
  todaySales: string;
  todayOrderCount: number;
  todayNetProfit: string;
  yesterdaySales: string;
  yesterdayNetProfit: string;
  profitDeltaAmount: string;
  profitDeltaPct: string | null;
  profitTrend: 'UP' | 'DOWN' | 'FLAT' | 'NEW';
  totalKasbonOutstanding: string;
  kasbonDebtorCount: number;
  topKasbonDebtors: KasbonDebtorQuickItem[];
  nextTaxDueLabel: string;
  daysUntilTaxDue: number;
  todayStaffPulse: {
    activeStaffCount: number;
    presentCount: number;
    lateCount: number;
    notCheckedInCount: number;
    approvedOvertimeMinutes: number;
  } | null;
}

export function normalizeIndonesianWaDigits(rawPhone: string): string | null {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (digits.length < 9) return null;
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('62')) return digits;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

export function buildKasbonWaReminderUrl(params: {
  tenantName: string;
  customerName: string;
  phoneWa: string;
  balance: string;
}): string | null {
  const intl = normalizeIndonesianWaDigits(params.phoneWa);
  if (!intl) return null;
  const formattedAmt = formatRpSimple(new Decimal(params.balance || '0'));
  const text = [
    `Halo Kak ${params.customerName},`,
    `Izin mengingatkan catatan kasbon/tagihan di *${params.tenantName}* sebesar *${formattedAmt}*.`,
    `Bila sudah berkenan melunasi atau mencicil, silakan balas pesan ini ya Kak. Terima kasih banyak.`,
  ].join('\n');
  return `https://wa.me/${intl}?text=${encodeURIComponent(text)}`;
}

export function computeNextTaxDeadline(now: Date = new Date()): {
  nextTaxDueLabel: string;
  daysUntilTaxDue: number;
} {
  const year = now.getFullYear();
  const month = now.getMonth();
  const day = now.getDate();

  // PPh Final UMKM 0,5% disetor paling lambat tanggal 15 bulan berikutnya
  const dueDate =
    day <= 15
      ? new Date(year, month, 15, 23, 59, 59)
      : new Date(year, month + 1, 15, 23, 59, 59);

  const todayUtc = Date.UTC(year, month, day);
  const dueUtc = Date.UTC(dueDate.getFullYear(), dueDate.getMonth(), dueDate.getDate());
  const daysUntilTaxDue = Math.max(0, Math.round((dueUtc - todayUtc) / 86_400_000));
  const nextTaxDueLabel = dueDate.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  return { nextTaxDueLabel, daysUntilTaxDue };
}

function toLocalYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function computeOwnerEveningBrief(params: {
  workspace: TenantWorkspaceData;
  activeBranchId?: string;
  now?: Date;
}): OwnerEveningBrief {
  const { workspace, activeBranchId = 'ALL' } = params;
  const now = params.now ?? new Date();
  const orders =
    activeBranchId === 'ALL'
      ? workspace.orders
      : workspace.orders.filter((o) => !o.branchId || o.branchId === activeBranchId);
  const expenses =
    activeBranchId === 'ALL'
      ? workspace.expenses
      : workspace.expenses.filter((e) => !e.branchId || e.branchId === activeBranchId);

  const anchor = resolveReportAnchorDate(orders, expenses, now);
  const anchorYmd = toLocalYmd(anchor);
  const yesterday = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() - 1);
  const yesterdayYmd = toLocalYmd(yesterday);

  let todaySales = new Decimal(0);
  let todayCogs = new Decimal(0);
  let todayOrderCount = 0;
  let yesterdaySales = new Decimal(0);
  let yesterdayCogs = new Decimal(0);

  for (const o of orders) {
    if (o.paymentStatus !== 'PAID') continue;
    const d = new Date(o.createdAt);
    if (Number.isNaN(d.getTime())) continue;
    const ymd = toLocalYmd(d);
    if (ymd === anchorYmd) {
      todayOrderCount += 1;
      todaySales = todaySales.plus(new Decimal(o.grandTotal || '0'));
      todayCogs = todayCogs.plus(new Decimal(o.totalCogs || '0'));
    } else if (ymd === yesterdayYmd) {
      yesterdaySales = yesterdaySales.plus(new Decimal(o.grandTotal || '0'));
      yesterdayCogs = yesterdayCogs.plus(new Decimal(o.totalCogs || '0'));
    }
  }

  let todayExp = new Decimal(0);
  let yesterdayExp = new Decimal(0);
  for (const e of expenses) {
    const raw = (e.expenseDate || '').slice(0, 10);
    if (raw === anchorYmd) {
      todayExp = todayExp.plus(new Decimal(e.amount || '0'));
    } else if (raw === yesterdayYmd) {
      yesterdayExp = yesterdayExp.plus(new Decimal(e.amount || '0'));
    }
  }

  const todayNetProfit = todaySales.minus(todayCogs).minus(todayExp);
  const yesterdayNetProfit = yesterdaySales.minus(yesterdayCogs).minus(yesterdayExp);
  const profitDeltaAmount = todayNetProfit.minus(yesterdayNetProfit);

  let profitDeltaPct: string | null = null;
  let profitTrend: 'UP' | 'DOWN' | 'FLAT' | 'NEW' = 'FLAT';

  if (yesterdayNetProfit.eq(0)) {
    if (todayNetProfit.gt(0)) {
      profitTrend = 'NEW';
    } else if (todayNetProfit.lt(0)) {
      profitTrend = 'DOWN';
    } else {
      profitTrend = 'FLAT';
    }
  } else {
    const pct = profitDeltaAmount.div(yesterdayNetProfit.abs()).times(100);
    profitDeltaPct = pct.toFixed(1);
    profitTrend = profitDeltaAmount.gt(0)
      ? 'UP'
      : profitDeltaAmount.lt(0)
      ? 'DOWN'
      : 'FLAT';
  }

  // Kasbon / Piutang customers with 1-click WA links
  const debtors = (workspace.crmCustomers ?? [])
    .filter((c) => new Decimal(c.receivableBalance || '0').gt(0))
    .sort((a, b) =>
      new Decimal(b.receivableBalance || '0').comparedTo(new Decimal(a.receivableBalance || '0'))
    );

  const totalKasbonOutstanding = debtors.reduce(
    (sum, c) => sum.plus(new Decimal(c.receivableBalance || '0')),
    new Decimal(0)
  );

  const topKasbonDebtors: KasbonDebtorQuickItem[] = debtors.slice(0, 4).map((c) => ({
    customerId: c.id,
    name: c.name,
    phoneWa: c.phoneWa || '',
    balance: new Decimal(c.receivableBalance || '0').toFixed(4),
    waUrl: buildKasbonWaReminderUrl({
      tenantName: workspace.tenant.name,
      customerName: c.name,
      phoneWa: c.phoneWa || '',
      balance: c.receivableBalance || '0',
    }),
  }));

  // Tax deadline (15th)
  const { nextTaxDueLabel, daysUntilTaxDue } = computeNextTaxDeadline(now);

  // Conditional Today Staff Pulse (only when owner has added active staff)
  const activeStaff = (workspace.staffAccounts ?? []).filter((s) => s.isActive);
  let todayStaffPulse: OwnerEveningBrief['todayStaffPulse'] = null;
  if (activeStaff.length > 0) {
    const todayYmd = toLocalYmd(now);
    const todayRecs = (workspace.staffAttendances ?? []).filter(
      (a) => a.workDate === todayYmd
    );
    const presentIds = new Set<string>();
    let lateCount = 0;
    let approvedOvertimeMinutes = 0;

    for (const r of todayRecs) {
      if (r.status === 'HADIR' || r.status === 'TERLAMBAT' || r.status === 'LEMBUR') {
        presentIds.add(r.staffId);
      }
      if (r.status === 'TERLAMBAT' || (r.lateMinutes ?? 0) > 0) {
        lateCount += 1;
      }
      if (r.overtimeApproved && (r.overtimeMinutes ?? 0) > 0) {
        approvedOvertimeMinutes += r.overtimeMinutes;
      }
    }

    todayStaffPulse = {
      activeStaffCount: activeStaff.length,
      presentCount: presentIds.size,
      lateCount,
      notCheckedInCount: Math.max(0, activeStaff.length - presentIds.size),
      approvedOvertimeMinutes,
    };
  }

  return {
    anchorDateYmd: anchorYmd,
    todaySales: todaySales.toFixed(4),
    todayOrderCount,
    todayNetProfit: todayNetProfit.toFixed(4),
    yesterdaySales: yesterdaySales.toFixed(4),
    yesterdayNetProfit: yesterdayNetProfit.toFixed(4),
    profitDeltaAmount: profitDeltaAmount.toFixed(4),
    profitDeltaPct,
    profitTrend,
    totalKasbonOutstanding: totalKasbonOutstanding.toFixed(4),
    kasbonDebtorCount: debtors.length,
    topKasbonDebtors,
    nextTaxDueLabel,
    daysUntilTaxDue,
    todayStaffPulse,
  };
}
