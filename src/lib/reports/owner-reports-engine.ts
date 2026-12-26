/**
 * Pure Owner Decision-Making Reports Engine for KasirAkun UMKM.
 * Computes Decimal.js-exact data for:
 * 1. Laporan Penjualan & Transaksi
 * 2. Laporan Sisa Stok Hari Ini
 * 3. Laporan Pergerakan Barang (Masuk, Keluar, Sisa)
 * 4. Laporan FMI, SMI & DMI (Kecepatan Penjualan & Saran Restok/Promo)
 * 5. Laporan Stok Opname (Sistem vs Fisik & Selisih)
 */

import Decimal from 'decimal.js';
import {
  classifyInventoryMovementSpeed,
  resolveProductStockSplit,
  type InventorySpeedSummary,
} from '../inventory/warehouse-fmi-engine.ts';
import { formatMovementTypeIndonesian } from '../inventory/stock-card-engine.ts';
import type {
  Category,
  InventoryMovement,
  Order,
  Product,
  StockOpnameSession,
} from '../../types/domain.ts';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export type ReportPeriodFilter = 'TODAY' | '7D' | '30D' | 'MONTH' | 'ALL';

export function getPeriodRangeDates(
  period: ReportPeriodFilter,
  referenceNow = new Date()
): { startDate?: string; endDate?: string; label: string } {
  const end = new Date(referenceNow);
  const yyyy = end.getFullYear();
  const mm = String(end.getMonth() + 1).padStart(2, '0');
  const dd = String(end.getDate()).padStart(2, '0');
  const todayStr = `${yyyy}-${mm}-${dd}`;

  if (period === 'TODAY') {
    return { startDate: todayStr, endDate: todayStr, label: `Hari Ini (${todayStr})` };
  }
  if (period === '7D') {
    const start = new Date(end.getTime() - 6 * 86_400_000);
    const startStr = start.toISOString().slice(0, 10);
    return { startDate: startStr, endDate: todayStr, label: `7 Hari Terakhir (${startStr} s/d ${todayStr})` };
  }
  if (period === '30D') {
    const start = new Date(end.getTime() - 29 * 86_400_000);
    const startStr = start.toISOString().slice(0, 10);
    return { startDate: startStr, endDate: todayStr, label: `30 Hari Terakhir (${startStr} s/d ${todayStr})` };
  }
  if (period === 'MONTH') {
    const startStr = `${yyyy}-${mm}-01`;
    return { startDate: startStr, endDate: todayStr, label: `Bulan Berjalan (${startStr} s/d ${todayStr})` };
  }
  return { label: 'Semua Periode' };
}

function isDateWithinRange(isoDate: string, startDate?: string, endDate?: string): boolean {
  const dateKey = (isoDate || '').slice(0, 10);
  if (!dateKey) return true;
  if (startDate && dateKey < startDate) return false;
  if (endDate && dateKey > endDate) return false;
  return true;
}

// ============================================================================
// 1. LAPORAN PENJUALAN & TRANSAKSI
// ============================================================================
export interface SalesMethodBreakdown {
  methodKey: string;
  label: string;
  count: number;
  totalAmount: string;
}

export interface TopProductSaleRow {
  productId: string;
  productName: string;
  qtySold: string;
  revenue: string;
  estimatedProfit: string;
}

export interface SalesTransactionReport {
  periodLabel: string;
  totalOrders: number;
  paidOrdersCount: number;
  voidOrdersCount: number;
  grossSales: string;
  totalDiscount: string;
  totalTax: string;
  netSales: string;
  estimatedCogs: string;
  estimatedGrossProfit: string;
  averageTicket: string;
  paymentBreakdown: SalesMethodBreakdown[];
  topProducts: TopProductSaleRow[];
  orders: Order[];
}

function normalizePaymentLabel(method?: string): { key: string; label: string } {
  const upper = String(method || 'CASH').toUpperCase();
  if (upper === 'CASH') return { key: 'CASH', label: 'Tunai' };
  if (upper === 'QRIS_STATIC' || upper === 'QRIS_DYNAMIC' || upper === 'QRIS') {
    return { key: 'QRIS', label: 'QRIS' };
  }
  if (upper === 'SPLIT_CASH_QRIS') return { key: 'SPLIT', label: 'Campur (Tunai + QRIS)' };
  if (upper === 'BANK_TRANSFER' || upper === 'TRANSFER') return { key: 'TRANSFER', label: 'Transfer Bank' };
  if (upper === 'PAY_LATER' || upper === 'TEMPO') return { key: 'TEMPO', label: 'Kasbon / Tempo' };
  if (upper === 'DEBIT_CARD' || upper === 'EDC') return { key: 'CARD', label: 'Kartu Debit/Kredit' };
  return { key: 'OTHER', label: 'Lainnya' };
}

export function buildSalesTransactionReport(params: {
  orders: Order[];
  products: Product[];
  period?: ReportPeriodFilter;
  referenceNow?: Date;
}): SalesTransactionReport {
  const { orders, products, period = '30D', referenceNow = new Date() } = params;
  const range = getPeriodRangeDates(period, referenceNow);
  const filtered = orders
    .filter((o) => isDateWithinRange(o.createdAt, range.startDate, range.endDate))
    .slice()
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const prodCostMap = new Map(products.map((p) => [p.id, new Decimal(p.costPriceAvg || '0')]));

  let grossSales = new Decimal(0);
  let totalDiscount = new Decimal(0);
  let totalTax = new Decimal(0);
  let netSales = new Decimal(0);
  let estimatedCogs = new Decimal(0);
  let paidCount = 0;
  let voidCount = 0;

  const methodAgg = new Map<string, { label: string; count: number; total: Decimal }>();
  const productAgg = new Map<
    string,
    { productName: string; qty: Decimal; revenue: Decimal; cogs: Decimal }
  >();

  for (const order of filtered) {
    if (order.paymentStatus === 'VOID') {
      voidCount += 1;
      continue;
    }
    if (order.paymentStatus === 'PAID') {
      paidCount += 1;
    }

    const sub = new Decimal(order.subtotal || '0');
    const disc = new Decimal(order.discountAmount || '0');
    const tax = new Decimal(order.taxAmount || '0');
    const grand = new Decimal(order.grandTotal || '0');

    grossSales = grossSales.plus(sub);
    totalDiscount = totalDiscount.plus(disc);
    totalTax = totalTax.plus(tax);
    netSales = netSales.plus(grand);

    const pm = normalizePaymentLabel(order.payment?.paymentMethod);
    const existingMethod = methodAgg.get(pm.key) ?? {
      label: pm.label,
      count: 0,
      total: new Decimal(0),
    };
    existingMethod.count += 1;
    existingMethod.total = existingMethod.total.plus(grand);
    methodAgg.set(pm.key, existingMethod);

    for (const item of order.items ?? []) {
      const qty = new Decimal(item.qty || '0');
      const rev = qty.times(new Decimal(item.unitPrice || '0'));
      const unitCost =
        item.unitCogs && new Decimal(item.unitCogs).gt(0)
          ? new Decimal(item.unitCogs)
          : prodCostMap.get(item.productId) ?? new Decimal(0);
      const itemCogs = qty.times(unitCost);
      estimatedCogs = estimatedCogs.plus(itemCogs);

      const pKey = item.productId || item.itemNameSnapshot;
      const cur = productAgg.get(pKey) ?? {
        productName: item.itemNameSnapshot || 'Produk',
        qty: new Decimal(0),
        revenue: new Decimal(0),
        cogs: new Decimal(0),
      };
      cur.qty = cur.qty.plus(qty);
      cur.revenue = cur.revenue.plus(rev);
      cur.cogs = cur.cogs.plus(itemCogs);
      productAgg.set(pKey, cur);
    }
  }

  const activeCount = filtered.length - voidCount;
  const averageTicket = activeCount > 0 ? netSales.div(activeCount) : new Decimal(0);
  const estimatedGrossProfit = netSales.minus(totalTax).minus(estimatedCogs);

  const paymentBreakdown: SalesMethodBreakdown[] = Array.from(methodAgg.entries())
    .map(([methodKey, val]) => ({
      methodKey,
      label: val.label,
      count: val.count,
      totalAmount: val.total.toFixed(4),
    }))
    .sort((a, b) => new Decimal(b.totalAmount).comparedTo(new Decimal(a.totalAmount)));

  const topProducts: TopProductSaleRow[] = Array.from(productAgg.entries())
    .map(([productId, val]) => ({
      productId,
      productName: val.productName,
      qtySold: val.qty.toFixed(2),
      revenue: val.revenue.toFixed(4),
      estimatedProfit: val.revenue.minus(val.cogs).toFixed(4),
    }))
    .sort((a, b) => new Decimal(b.revenue).comparedTo(new Decimal(a.revenue)));

  return {
    periodLabel: range.label,
    totalOrders: filtered.length,
    paidOrdersCount: paidCount,
    voidOrdersCount: voidCount,
    grossSales: grossSales.toFixed(4),
    totalDiscount: totalDiscount.toFixed(4),
    totalTax: totalTax.toFixed(4),
    netSales: netSales.toFixed(4),
    estimatedCogs: estimatedCogs.toFixed(4),
    estimatedGrossProfit: estimatedGrossProfit.toFixed(4),
    averageTicket: averageTicket.toFixed(4),
    paymentBreakdown,
    topProducts,
    orders: filtered,
  };
}

// ============================================================================
// 2. LAPORAN SISA STOK HARI INI
// ============================================================================
export type StockHealthStatus = 'HABIS' | 'MENIPIS' | 'AMAN';

export interface TodayStockSummaryRow {
  productId: string;
  sku: string;
  name: string;
  categoryName: string;
  unit: string;
  warehouseQty: string;
  shelfQty: string;
  totalQty: string;
  minStockAlert: string;
  costPriceAvg: string;
  sellingPrice: string;
  inventoryValue: string;
  status: StockHealthStatus;
  expiryDate?: string;
}

export interface TodayStockSummaryReport {
  asOfDate: string;
  totalSkus: number;
  totalUnits: string;
  totalInventoryValue: string;
  outOfStockCount: number;
  lowStockCount: number;
  healthyCount: number;
  rows: TodayStockSummaryRow[];
}

export function buildTodayStockSummaryReport(params: {
  products: Product[];
  categories?: Category[];
  referenceNow?: Date;
}): TodayStockSummaryReport {
  const { products, categories = [], referenceNow = new Date() } = params;
  const catMap = new Map(categories.map((c) => [c.id, c.name]));

  const tracked = products.filter((p) => p.itemType !== 'SERVICE_FREELANCE');
  let totalUnits = new Decimal(0);
  let totalInventoryValue = new Decimal(0);
  let outOfStockCount = 0;
  let lowStockCount = 0;
  let healthyCount = 0;

  const rows: TodayStockSummaryRow[] = tracked.map((prod) => {
    const split = resolveProductStockSplit(prod);
    const totalDec = new Decimal(split.totalQty || '0');
    const minDec = new Decimal(prod.minStockAlert || '0');
    const costDec = new Decimal(prod.costPriceAvg || '0');
    const valDec = totalDec.times(costDec);

    let status: StockHealthStatus = 'AMAN';
    if (totalDec.lte(0)) {
      status = 'HABIS';
      outOfStockCount += 1;
    } else if (totalDec.lte(minDec)) {
      status = 'MENIPIS';
      lowStockCount += 1;
    } else {
      healthyCount += 1;
    }

    totalUnits = totalUnits.plus(totalDec);
    totalInventoryValue = totalInventoryValue.plus(valDec);

    return {
      productId: prod.id,
      sku: prod.sku,
      name: prod.name,
      categoryName: (prod.categoryId && catMap.get(prod.categoryId)) || 'Umum',
      unit: prod.unit,
      warehouseQty: new Decimal(split.warehouseQty).toFixed(2),
      shelfQty: new Decimal(split.shelfQty).toFixed(2),
      totalQty: totalDec.toFixed(2),
      minStockAlert: minDec.toFixed(2),
      costPriceAvg: costDec.toFixed(4),
      sellingPrice: new Decimal(prod.sellingPrice || '0').toFixed(4),
      inventoryValue: valDec.toFixed(4),
      status,
      expiryDate: prod.expiryDate,
    };
  });

  // Sort urgent first (HABIS -> MENIPIS -> AMAN), then alphabetical
  const rank: Record<StockHealthStatus, number> = { HABIS: 0, MENIPIS: 1, AMAN: 2 };
  rows.sort((a, b) => rank[a.status] - rank[b.status] || a.name.localeCompare(b.name, 'id-ID'));

  return {
    asOfDate: referenceNow.toISOString().slice(0, 10),
    totalSkus: rows.length,
    totalUnits: totalUnits.toFixed(2),
    totalInventoryValue: totalInventoryValue.toFixed(4),
    outOfStockCount,
    lowStockCount,
    healthyCount,
    rows,
  };
}

// ============================================================================
// 3. LAPORAN PERGERAKAN BARANG (KELUAR-MASUK SEMUA / PER ITEM)
// ============================================================================
export interface StockMovementLedgerRow {
  id: string;
  createdAt: string;
  productId: string;
  productName: string;
  sku: string;
  unit: string;
  movementType: InventoryMovement['movementType'];
  activityLabel: string;
  qtyIn: string;
  qtyOut: string;
  qtyNet: string;
  currentStockSnapshot: string;
  actorName: string;
  notes: string;
}

export interface StockMovementReport {
  periodLabel: string;
  totalEvents: number;
  totalQtyIn: string;
  totalQtyOut: string;
  netQtyChange: string;
  rows: StockMovementLedgerRow[];
}

export function buildStockMovementReport(params: {
  products: Product[];
  inventoryMovements: InventoryMovement[];
  productIdFilter?: string;
  period?: ReportPeriodFilter;
  referenceNow?: Date;
}): StockMovementReport {
  const {
    products,
    inventoryMovements,
    productIdFilter,
    period = '30D',
    referenceNow = new Date(),
  } = params;
  const range = getPeriodRangeDates(period, referenceNow);
  const prodMap = new Map(products.map((p) => [p.id, p]));

  const filtered = inventoryMovements
    .filter((m) => {
      if (productIdFilter && m.productId !== productIdFilter) return false;
      return isDateWithinRange(m.createdAt, range.startDate, range.endDate);
    })
    .slice()
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  let totalIn = new Decimal(0);
  let totalOut = new Decimal(0);

  const rows: StockMovementLedgerRow[] = filtered.map((m) => {
    const prod = prodMap.get(m.productId);
    const delta = new Decimal(m.qtyChange || '0');
    const qIn = delta.gt(0) ? delta : new Decimal(0);
    const qOut = delta.lt(0) ? delta.abs() : new Decimal(0);
    totalIn = totalIn.plus(qIn);
    totalOut = totalOut.plus(qOut);

    return {
      id: m.id,
      createdAt: m.createdAt,
      productId: m.productId,
      productName: prod?.name ?? 'Barang Dihapus',
      sku: prod?.sku ?? '-',
      unit: prod?.unit ?? 'pcs',
      movementType: m.movementType,
      activityLabel: formatMovementTypeIndonesian(m.movementType),
      qtyIn: qIn.toFixed(2),
      qtyOut: qOut.toFixed(2),
      qtyNet: delta.toFixed(2),
      currentStockSnapshot: new Decimal(prod?.stockQty || '0').toFixed(2),
      actorName: m.actorName || 'Sistem',
      notes: m.notes || '-',
    };
  });

  return {
    periodLabel: range.label,
    totalEvents: rows.length,
    totalQtyIn: totalIn.toFixed(2),
    totalQtyOut: totalOut.toFixed(2),
    netQtyChange: totalIn.minus(totalOut).toFixed(2),
    rows,
  };
}

// ============================================================================
// 4. LAPORAN FMI, SMI & DMI
// ============================================================================
export function buildFmiSmiDmiOwnerReport(params: {
  products: Product[];
  orders: Order[];
  lookbackDays?: number;
  referenceNow?: Date;
}): InventorySpeedSummary {
  return classifyInventoryMovementSpeed({
    products: params.products,
    orders: params.orders,
    lookbackDays: params.lookbackDays ?? 30,
    nowIso: params.referenceNow ? params.referenceNow.toISOString() : undefined,
  });
}

// ============================================================================
// 5. LAPORAN STOK OPNAME
// ============================================================================
export interface StockOpnameReportRow {
  sessionId: string;
  sessionNumber: string;
  branchName: string;
  sessionDate: string;
  status: StockOpnameSession['status'];
  productId: string;
  productName: string;
  sku: string;
  unit: string;
  systemQty: string;
  physicalQty: string;
  varianceQty: string;
  varianceValue: string;
}

export interface StockOpnameOwnerReport {
  totalSessions: number;
  approvedSessions: number;
  totalItemsChecked: number;
  matchedCount: number;
  shortageCount: number;
  surplusCount: number;
  netVarianceValue: string;
  rows: StockOpnameReportRow[];
}

export function buildStockOpnameReport(params: {
  sessions: StockOpnameSession[];
  sessionIdFilter?: string;
}): StockOpnameOwnerReport {
  const { sessions, sessionIdFilter } = params;
  const filteredSessions = sessions
    .filter((s) => !sessionIdFilter || s.id === sessionIdFilter)
    .slice()
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  let matchedCount = 0;
  let shortageCount = 0;
  let surplusCount = 0;
  let netVarianceValue = new Decimal(0);
  const rows: StockOpnameReportRow[] = [];

  for (const session of filteredSessions) {
    for (const item of session.items) {
      const varQty = new Decimal(item.varianceQty || '0');
      const varVal = new Decimal(item.varianceValue || '0');
      if (varQty.eq(0)) matchedCount += 1;
      else if (varQty.lt(0)) shortageCount += 1;
      else surplusCount += 1;
      netVarianceValue = netVarianceValue.plus(varVal);

      rows.push({
        sessionId: session.id,
        sessionNumber: session.sessionNumber,
        branchName: session.branchName || 'Toko Utama',
        sessionDate: (session.approvedAt || session.createdAt).slice(0, 10),
        status: session.status,
        productId: item.productId,
        productName: item.productName || item.productNameSnapshot || 'Produk',
        sku: item.sku || item.skuSnapshot || '-',
        unit: item.unit || item.unitSnapshot || 'pcs',
        systemQty: new Decimal(item.systemQtySnapshot || '0').toFixed(2),
        physicalQty: new Decimal(item.physicalQty || '0').toFixed(2),
        varianceQty: varQty.toFixed(2),
        varianceValue: varVal.toFixed(4),
      });
    }
  }

  return {
    totalSessions: filteredSessions.length,
    approvedSessions: filteredSessions.filter((s) => s.status === 'APPROVED').length,
    totalItemsChecked: rows.length,
    matchedCount,
    shortageCount,
    surplusCount,
    netVarianceValue: netVarianceValue.toFixed(4),
    rows,
  };
}
