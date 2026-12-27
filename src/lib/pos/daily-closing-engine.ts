/**
 * KasirAkun UMKM — Rekap Tutup Harian 1-Klik untuk Owner (WhatsApp & PDF) + Audit Shift
 * Berlaku umum untuk seluruh 25 jenis UMKM. Pure Decimal.js computation.
 */

import Decimal from 'decimal.js';
import type {
  CashierShift,
  OperationalExpense,
  Order,
  Product,
  Tenant,
} from '../../types/domain.ts';
import { formatRupiah } from './checkout-service.ts';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export interface DailyClosingTopProduct {
  productId: string;
  name: string;
  qtySold: number;
  revenue: string; // NUMERIC(19,4)
}

export interface DailyClosingShiftItem {
  id: string;
  cashierName: string;
  status: 'OPEN' | 'CLOSED';
  openingCash: string;
  expectedCash: string;
  actualClosingCash: string | null;
  cashVariance: string;
  openedAt: string;
  closedAt: string | null;
}

export interface DailyClosingSummary {
  tenantName: string;
  dateYmd: string;
  dateLabel: string;
  paidOrderCount: number;
  voidOrderCount: number;
  kasbonOrderCount: number;
  grossSales: string; // subtotal before discounts
  totalDiscount: string;
  totalLoyaltyDiscount: string;
  totalTaxAndService: string;
  netRevenue: string; // sum grandTotal of PAID orders
  totalCogs: string;
  estimatedGrossProfit: string;
  cashReceived: string;
  qrisReceived: string;
  cardAndTransferReceived: string;
  kasbonAddedToday: string;
  operationalExpensesToday: string;
  netCashDrawerEstimate: string; // cashReceived - cashExpensesToday
  totalShiftVariance: string;
  shiftsToday: DailyClosingShiftItem[];
  topProducts: DailyClosingTopProduct[];
  lowStockProducts: Array<{ id: string; name: string; stockQty: string; unit: string }>;
}

export function getLocalDateYmd(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function toLocalYmdFromIso(iso: string | null | undefined): string {
  if (!iso) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso.slice(0, 10);
  return getLocalDateYmd(parsed);
}

export function buildDailyClosingSummary(params: {
  tenant: Tenant;
  orders: Order[];
  expenses: OperationalExpense[];
  shifts: CashierShift[];
  products: Product[];
  targetDateYmd?: string;
}): DailyClosingSummary {
  const targetYmd = params.targetDateYmd || getLocalDateYmd();
  const parsedDate = new Date(`${targetYmd}T12:00:00`);
  const dateLabel = Number.isNaN(parsedDate.getTime())
    ? targetYmd
    : parsedDate.toLocaleDateString('id-ID', {
        weekday: 'long',
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      });

  const ordersToday = params.orders.filter(
    (o) => toLocalYmdFromIso(o.createdAt) === targetYmd
  );

  let paidOrderCount = 0;
  let voidOrderCount = 0;
  let kasbonOrderCount = 0;
  let grossSales = new Decimal(0);
  let totalDiscount = new Decimal(0);
  let totalLoyaltyDiscount = new Decimal(0);
  let totalTaxAndService = new Decimal(0);
  let netRevenue = new Decimal(0);
  let totalCogs = new Decimal(0);

  let cashReceived = new Decimal(0);
  let qrisReceived = new Decimal(0);
  let cardAndTransferReceived = new Decimal(0);
  let kasbonAddedToday = new Decimal(0);

  const productMap = new Map<string, { name: string; qty: number; revenue: Decimal }>();

  for (const order of ordersToday) {
    if (order.paymentStatus === 'VOID') {
      voidOrderCount += 1;
      continue;
    }

    if (order.paymentStatus === 'UNPAID' && order.payment?.paymentMethod === 'PAY_LATER') {
      kasbonOrderCount += 1;
      kasbonAddedToday = kasbonAddedToday.plus(new Decimal(order.grandTotal || '0'));
      continue;
    }

    if (order.paymentStatus !== 'PAID') continue;

    paidOrderCount += 1;
    grossSales = grossSales.plus(new Decimal(order.subtotal || '0'));
    totalDiscount = totalDiscount.plus(new Decimal(order.discountAmount || '0'));
    totalLoyaltyDiscount = totalLoyaltyDiscount.plus(
      new Decimal(order.loyaltyDiscountAmount || '0')
    );
    totalTaxAndService = totalTaxAndService
      .plus(new Decimal(order.taxAmount || '0'))
      .plus(new Decimal(order.serviceCharge || '0'));
    netRevenue = netRevenue.plus(new Decimal(order.grandTotal || '0'));
    totalCogs = totalCogs.plus(new Decimal(order.totalCogs || '0'));

    const method = order.payment?.paymentMethod;
    const paidAmt = new Decimal(order.payment?.amountPaid || order.grandTotal || '0');
    if (method === 'CASH') {
      cashReceived = cashReceived.plus(paidAmt);
    } else if (method === 'SPLIT_CASH_QRIS') {
      const cashPart = new Decimal(order.payment?.cashPortion || '0');
      const qrisPart = order.payment?.nonCashPortion
        ? new Decimal(order.payment.nonCashPortion)
        : Decimal.max(0, paidAmt.minus(cashPart));
      cashReceived = cashReceived.plus(cashPart);
      qrisReceived = qrisReceived.plus(qrisPart);
    } else if (
      method === 'QRIS_DYNAMIC' ||
      method === 'QRIS_STATIC' ||
      method === 'EWALLET_DANA' ||
      method === 'EWALLET_GOPAY' ||
      method === 'EWALLET_OVO' ||
      method === 'EWALLET_SHOPEEPAY'
    ) {
      qrisReceived = qrisReceived.plus(paidAmt);
    } else {
      cardAndTransferReceived = cardAndTransferReceived.plus(paidAmt);
    }

    for (const item of order.items) {
      const qtyNum = Number(item.qty || 0);
      const lineRev = new Decimal(item.unitPrice || '0').times(qtyNum);
      const existing = productMap.get(item.productId);
      if (existing) {
        existing.qty += qtyNum;
        existing.revenue = existing.revenue.plus(lineRev);
      } else {
        productMap.set(item.productId, {
          name: item.itemNameSnapshot,
          qty: qtyNum,
          revenue: lineRev,
        });
      }
    }
  }

  const expensesToday = params.expenses.filter(
    (e) => toLocalYmdFromIso(e.expenseDate || e.createdAt) === targetYmd
  );
  const operationalExpensesToday = expensesToday.reduce(
    (acc, e) => acc.plus(new Decimal(e.amount || '0')),
    new Decimal(0)
  );
  const cashExpensesToday = expensesToday
    .filter((e) => !e.paymentAccountCode || e.paymentAccountCode === '1101')
    .reduce((acc, e) => acc.plus(new Decimal(e.amount || '0')), new Decimal(0));

  const shiftsTodayRaw = params.shifts.filter(
    (s) =>
      toLocalYmdFromIso(s.openedAt) === targetYmd ||
      (s.closedAt ? toLocalYmdFromIso(s.closedAt) === targetYmd : false)
  );
  const shiftsToday: DailyClosingShiftItem[] = shiftsTodayRaw.map((s) => ({
    id: s.id,
    cashierName: s.cashierName,
    status: s.status,
    openingCash: s.openingCash || '0.0000',
    expectedCash: s.expectedCash || '0.0000',
    actualClosingCash: s.actualClosingCash ?? null,
    cashVariance: s.cashVariance || '0.0000',
    openedAt: s.openedAt,
    closedAt: s.closedAt ?? null,
  }));

  const totalShiftVariance = shiftsToday.reduce(
    (acc, s) => acc.plus(new Decimal(s.cashVariance || '0')),
    new Decimal(0)
  );

  const topProducts: DailyClosingTopProduct[] = Array.from(productMap.entries())
    .map(([productId, v]) => ({
      productId,
      name: v.name,
      qtySold: v.qty,
      revenue: v.revenue.toFixed(4),
    }))
    .sort((a, b) => new Decimal(b.revenue).comparedTo(new Decimal(a.revenue)))
    .slice(0, 5);

  const lowStockProducts = params.products
    .filter((p) => {
      if (p.itemType === 'SERVICE_FREELANCE') return false;
      const stock = new Decimal(p.stockQty || '0');
      const minAlert = new Decimal(p.minStockAlert || '0');
      return minAlert.gt(0) && stock.lte(minAlert);
    })
    .slice(0, 8)
    .map((p) => ({
      id: p.id,
      name: p.name,
      stockQty: p.stockQty,
      unit: p.unit,
    }));

  const estimatedGrossProfit = netRevenue.minus(totalTaxAndService).minus(totalCogs);
  const netCashDrawerEstimate = cashReceived.minus(cashExpensesToday);

  return {
    tenantName: params.tenant.name,
    dateYmd: targetYmd,
    dateLabel,
    paidOrderCount,
    voidOrderCount,
    kasbonOrderCount,
    grossSales: grossSales.toFixed(4),
    totalDiscount: totalDiscount.toFixed(4),
    totalLoyaltyDiscount: totalLoyaltyDiscount.toFixed(4),
    totalTaxAndService: totalTaxAndService.toFixed(4),
    netRevenue: netRevenue.toFixed(4),
    totalCogs: totalCogs.toFixed(4),
    estimatedGrossProfit: estimatedGrossProfit.toFixed(4),
    cashReceived: cashReceived.toFixed(4),
    qrisReceived: qrisReceived.toFixed(4),
    cardAndTransferReceived: cardAndTransferReceived.toFixed(4),
    kasbonAddedToday: kasbonAddedToday.toFixed(4),
    operationalExpensesToday: operationalExpensesToday.toFixed(4),
    netCashDrawerEstimate: netCashDrawerEstimate.toFixed(4),
    totalShiftVariance: totalShiftVariance.toFixed(4),
    shiftsToday,
    topProducts,
    lowStockProducts,
  };
}

export function formatDailyClosingWhatsAppMessage(summary: DailyClosingSummary): string {
  const lines: string[] = [
    `*REKAP TUTUP HARIAN — ${summary.tenantName}*`,
    `Tanggal: ${summary.dateLabel}`,
    '--------------------------------',
    `Transaksi Lunas: ${summary.paidOrderCount} struk`,
    `Omzet Bersih: ${formatRupiah(summary.netRevenue)}`,
    `Est. Laba Kotor: ${formatRupiah(summary.estimatedGrossProfit)}`,
  ];

  if (new Decimal(summary.totalDiscount).gt(0)) {
    lines.push(`Total Diskon & Promo: -${formatRupiah(summary.totalDiscount)}`);
  }
  if (new Decimal(summary.totalLoyaltyDiscount).gt(0)) {
    lines.push(`Tukar Poin Member: -${formatRupiah(summary.totalLoyaltyDiscount)}`);
  }

  lines.push(
    '',
    '*Rincian Penerimaan:*',
    `- Tunai: ${formatRupiah(summary.cashReceived)}`,
    `- QRIS / E-Wallet: ${formatRupiah(summary.qrisReceived)}`,
    `- Kartu / Transfer: ${formatRupiah(summary.cardAndTransferReceived)}`
  );

  if (summary.kasbonOrderCount > 0) {
    lines.push(
      `- Kasbon Baru (${summary.kasbonOrderCount} nota): ${formatRupiah(summary.kasbonAddedToday)}`
    );
  }

  lines.push(
    '',
    '*Kas & Pengeluaran:*',
    `- Pengeluaran Hari Ini: ${formatRupiah(summary.operationalExpensesToday)}`,
    `- Est. Kas Tunai Bersih Laci: ${formatRupiah(summary.netCashDrawerEstimate)}`
  );

  if (summary.shiftsToday.length > 0) {
    lines.push('', '*Audit Shift Kasir:*');
    for (const s of summary.shiftsToday) {
      const varianceDec = new Decimal(s.cashVariance || '0');
      const varianceTag =
        s.status === 'OPEN'
          ? 'Masih berjalan'
          : varianceDec.isZero()
            ? 'Cocok (Rp0)'
            : `${varianceDec.gt(0) ? 'Lebih +' : 'Kurang '}${formatRupiah(varianceDec)}`;
      lines.push(`- ${s.cashierName}: ${varianceTag}`);
    }
  }

  if (summary.topProducts.length > 0) {
    lines.push('', '*Produk / Menu Terlaris:*');
    summary.topProducts.forEach((p, idx) => {
      lines.push(`${idx + 1}. ${p.name} (${p.qtySold}x) — ${formatRupiah(p.revenue)}`);
    });
  }

  if (summary.lowStockProducts.length > 0) {
    lines.push('', '*Peringatan Stok Menipis:*');
    summary.lowStockProducts.slice(0, 5).forEach((p) => {
      lines.push(`- ${p.name}: sisa ${Number(p.stockQty)} ${p.unit}`);
    });
  }

  lines.push('', 'Dikirim otomatis dari KasirAkun UMKM.');
  return lines.join('\n');
}

export function normalizeWaPhoneId(rawPhone: string): string {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('62')) return digits;
  return `62${digits}`;
}

export function buildDailyClosingWaUrl(
  ownerPhoneWa: string,
  summary: DailyClosingSummary
): string {
  const normalized = normalizeWaPhoneId(ownerPhoneWa);
  const text = encodeURIComponent(formatDailyClosingWhatsAppMessage(summary));
  return normalized ? `https://wa.me/${normalized}?text=${text}` : `https://wa.me/?text=${text}`;
}
