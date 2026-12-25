/**
 * KasirAkun UMKM — Pergudangan Pro Engine
 * 1. Sisa Stok Gudang (warehouseQty) vs Stok di Rak (shelfQty) split & transfer
 * 2. Klasifikasi Pergerakan Barang:
 *    - FMI (Fast Moving Items / Barang Cepat Laku)
 *    - SMI (Slow Moving Items / Barang Gerak Lambat)
 *    - DMI (Dead Moving Items / Stok Mati / Tidak Terjual)
 *
 * Strictly uses Decimal.js (NUMERIC(19, 4)) — zero floating-point arithmetic.
 */

import Decimal from 'decimal.js';
import type { Order, Product } from '../../types/domain.ts';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export type InventorySpeedClass = 'FMI' | 'SMI' | 'DMI';

export interface ProductStockSplit {
  totalQty: string;
  warehouseQty: string;
  shelfQty: string;
  shelfRatioPct: number;
  needsShelfRefill: boolean;
}

export interface ShelfTransferResult {
  warehouseQty: string;
  shelfQty: string;
  totalQty: string;
  transferredQty: string;
  direction: 'TO_SHELF' | 'TO_WAREHOUSE';
}

export interface ProductMovementSpeedItem {
  productId: string;
  sku: string;
  name: string;
  unit: string;
  totalQty: string;
  warehouseQty: string;
  shelfQty: string;
  costPriceAvg: string;
  sellingPrice: string;
  stockValue: string;
  unitsSold: string;
  revenueGenerated: string;
  dailyVelocity: string;
  daysOfStockRemaining: number | null; // null = infinite / zero velocity
  classification: InventorySpeedClass;
  classificationLabel: string;
  shortLabel: string;
  recommendation: string;
}

export interface InventorySpeedSummary {
  lookbackDays: number;
  totalTrackedItems: number;
  fmiCount: number;
  smiCount: number;
  dmiCount: number;
  fmiStockValue: string;
  smiStockValue: string;
  dmiStockValue: string;
  totalWarehouseUnits: string;
  totalShelfUnits: string;
  items: ProductMovementSpeedItem[];
}

/**
 * Resolves a product's total stock into Sisa Stok Gudang (warehouseQty) and Stok di Rak (shelfQty).
 * Backward compatible: if a legacy product has stockQty > 0 without explicit warehouseQty/shelfQty,
 * defaults to keeping min(stockQty, max(minStockAlert, 30% of stock)) on shelf and the rest in warehouse
 * (or 100% on shelf for small stocks <= 5).
 */
export function resolveProductStockSplit(product: Pick<Product, 'stockQty' | 'warehouseQty' | 'shelfQty' | 'minStockAlert'>): ProductStockSplit {
  const total = Decimal.max(new Decimal(0), new Decimal(product.stockQty || '0'));
  const hasExplicit =
    product.warehouseQty !== undefined &&
    product.shelfQty !== undefined &&
    product.warehouseQty !== '' &&
    product.shelfQty !== '';

  let warehouse: Decimal;
  let shelf: Decimal;

  if (hasExplicit) {
    warehouse = Decimal.max(new Decimal(0), new Decimal(product.warehouseQty || '0'));
    shelf = Decimal.max(new Decimal(0), new Decimal(product.shelfQty || '0'));
    const sum = warehouse.plus(shelf);
    if (!sum.equals(total)) {
      // Reconcile drift gracefully while preserving shelf as display stock
      if (total.gt(sum)) {
        warehouse = warehouse.plus(total.minus(sum));
      } else {
        const deficit = sum.minus(total);
        if (warehouse.gte(deficit)) {
          warehouse = warehouse.minus(deficit);
        } else {
          const rem = deficit.minus(warehouse);
          warehouse = new Decimal(0);
          shelf = Decimal.max(new Decimal(0), shelf.minus(rem));
        }
      }
    }
  } else if (total.lte(5)) {
    shelf = total;
    warehouse = new Decimal(0);
  } else {
    const minAlert = new Decimal(product.minStockAlert || '0');
    const suggestedShelf = Decimal.max(
      minAlert.gt(0) ? minAlert : new Decimal(5),
      total.times('0.35').toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
    );
    shelf = Decimal.min(total, suggestedShelf);
    warehouse = Decimal.max(new Decimal(0), total.minus(shelf));
  }

  const shelfRatioPct = total.gt(0)
    ? shelf.div(total).times(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber()
    : 0;
  const minAlertDec = new Decimal(product.minStockAlert || '0');
  const needsShelfRefill =
    warehouse.gt(0) && (shelf.lte(minAlertDec.gt(0) ? minAlertDec : new Decimal(3)) || shelf.lte(0));

  return {
    totalQty: total.toFixed(4),
    warehouseQty: warehouse.toFixed(4),
    shelfQty: shelf.toFixed(4),
    shelfRatioPct,
    needsShelfRefill,
  };
}

/**
 * Transfers stock cleanly between Gudang (warehouseQty) and Rak Pajangan (shelfQty)
 * without altering total stockQty or moving average cost.
 */
export function transferWarehouseAndShelf(params: {
  product: Pick<Product, 'stockQty' | 'warehouseQty' | 'shelfQty' | 'minStockAlert' | 'name'>;
  qty: string | number;
  direction: 'TO_SHELF' | 'TO_WAREHOUSE';
}): ShelfTransferResult {
  const split = resolveProductStockSplit(params.product);
  const transferQty = new Decimal(params.qty || '0');
  if (!transferQty.isFinite() || transferQty.lte(0)) {
    throw new Error('Jumlah pindah stok harus lebih besar dari 0.');
  }

  let warehouse = new Decimal(split.warehouseQty);
  let shelf = new Decimal(split.shelfQty);

  if (params.direction === 'TO_SHELF') {
    if (transferQty.gt(warehouse)) {
      throw new Error(
        `Stok di gudang untuk ${params.product.name} tidak mencukupi (tersedia ${warehouse.toDecimalPlaces(2).toString()}).`
      );
    }
    warehouse = warehouse.minus(transferQty);
    shelf = shelf.plus(transferQty);
  } else {
    if (transferQty.gt(shelf)) {
      throw new Error(
        `Stok di rak untuk ${params.product.name} tidak mencukupi (tersedia ${shelf.toDecimalPlaces(2).toString()}).`
      );
    }
    shelf = shelf.minus(transferQty);
    warehouse = warehouse.plus(transferQty);
  }

  const total = warehouse.plus(shelf);
  return {
    warehouseQty: warehouse.toFixed(4),
    shelfQty: shelf.toFixed(4),
    totalQty: total.toFixed(4),
    transferredQty: transferQty.toFixed(4),
    direction: params.direction,
  };
}

/**
 * Updates warehouseQty & shelfQty cleanly when total stock changes from POS sale or restock.
 * - Positive delta (restock/purchase): goes to preferredBucket (default 'WAREHOUSE').
 * - Negative delta (POS sale/usage): deducts from shelf first, then overflows to warehouse.
 */
export function applyStockDeltaToSplit(params: {
  product: Pick<Product, 'stockQty' | 'warehouseQty' | 'shelfQty' | 'minStockAlert'>;
  delta: string | number;
  preferredAddBucket?: 'WAREHOUSE' | 'SHELF';
}): { stockQty: string; warehouseQty: string; shelfQty: string } {
  const split = resolveProductStockSplit(params.product);
  let warehouse = new Decimal(split.warehouseQty);
  let shelf = new Decimal(split.shelfQty);
  const deltaDec = new Decimal(params.delta || '0');

  if (deltaDec.gt(0)) {
    if (params.preferredAddBucket === 'SHELF') {
      shelf = shelf.plus(deltaDec);
    } else {
      warehouse = warehouse.plus(deltaDec);
    }
  } else if (deltaDec.lt(0)) {
    const outQty = deltaDec.abs();
    if (shelf.gte(outQty)) {
      shelf = shelf.minus(outQty);
    } else {
      const remainder = outQty.minus(shelf);
      shelf = new Decimal(0);
      warehouse = Decimal.max(new Decimal(0), warehouse.minus(remainder));
    }
  }

  const total = warehouse.plus(shelf);
  return {
    stockQty: total.toFixed(4),
    warehouseQty: warehouse.toFixed(4),
    shelfQty: shelf.toFixed(4),
  };
}

/**
 * Classifies inventory products into:
 * - FMI (Fast Moving Items / Barang Cepat Laku)
 * - SMI (Slow Moving Items / Barang Gerak Lambat)
 * - DMI (Dead Moving Items / Stok Mati / Tidak Terjual)
 */
export function classifyInventoryMovementSpeed(params: {
  products: Product[];
  orders: Order[];
  lookbackDays?: number;
  nowIso?: string;
}): InventorySpeedSummary {
  const lookbackDays = Math.max(1, params.lookbackDays ?? 30);
  const nowMs = params.nowIso ? Date.parse(params.nowIso) : Date.now();
  const cutoffMs = nowMs - lookbackDays * 24 * 60 * 60 * 1000;

  const trackedProducts = params.products.filter(
    (p) => p.itemType !== 'SERVICE_FREELANCE'
  );

  // Aggregate units sold & revenue per product within lookback period
  const soldMap = new Map<string, { qty: Decimal; revenue: Decimal }>();
  for (const ord of params.orders) {
    if (ord.paymentStatus === 'VOID') continue;
    const ordMs = Date.parse(ord.createdAt);
    if (Number.isFinite(ordMs) && ordMs < cutoffMs) continue;
    for (const item of ord.items) {
      const prev = soldMap.get(item.productId) ?? { qty: new Decimal(0), revenue: new Decimal(0) };
      const q = new Decimal(item.qty || '0');
      const rev = q.times(new Decimal(item.unitPrice || '0'));
      soldMap.set(item.productId, {
        qty: prev.qty.plus(q),
        revenue: prev.revenue.plus(rev),
      });
    }
  }

  const rawRows = trackedProducts.map((p) => {
    const split = resolveProductStockSplit(p);
    const sold = soldMap.get(p.id) ?? { qty: new Decimal(0), revenue: new Decimal(0) };
    const totalQtyDec = new Decimal(split.totalQty);
    const costDec = new Decimal(p.costPriceAvg || '0');
    const stockValueDec = totalQtyDec.times(costDec);
    const dailyVelocityDec = sold.qty.div(lookbackDays);
    const daysRemaining =
      dailyVelocityDec.gt(0) && totalQtyDec.gt(0)
        ? totalQtyDec.div(dailyVelocityDec).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber()
        : dailyVelocityDec.gt(0)
        ? 0
        : null;

    return {
      product: p,
      split,
      soldQty: sold.qty,
      revenue: sold.revenue,
      stockValue: stockValueDec,
      dailyVelocity: dailyVelocityDec,
      daysRemaining,
    };
  });

  // Determine FMI threshold using dynamic Pareto / top velocity among selling items
  const sellingRows = rawRows.filter((r) => r.soldQty.gt(0)).sort((a, b) => b.soldQty.comparedTo(a.soldQty));
  const totalUnitsSoldAll = sellingRows.reduce((s, r) => s.plus(r.soldQty), new Decimal(0));
  const avgSoldAmongActive =
    sellingRows.length > 0 ? totalUnitsSoldAll.div(sellingRows.length) : new Decimal(0);
  // FMI = items selling at or above average active velocity AND at least 3 units in window (or top cumulative 65%)
  const fmiProductIds = new Set<string>();
  if (sellingRows.length > 0) {
    let cumUnits = new Decimal(0);
    const paretoCutoff = totalUnitsSoldAll.times('0.65');
    for (const row of sellingRows) {
      if (
        row.soldQty.gte(Decimal.max(avgSoldAmongActive, new Decimal(3))) ||
        (cumUnits.lt(paretoCutoff) && row.soldQty.gte(2))
      ) {
        fmiProductIds.add(row.product.id);
      }
      cumUnits = cumUnits.plus(row.soldQty);
    }
    // Always mark the top #1 selling product as FMI if it sold >= 2 units
    if (fmiProductIds.size === 0 && sellingRows[0].soldQty.gte(2)) {
      fmiProductIds.add(sellingRows[0].product.id);
    }
  }

  let fmiCount = 0;
  let smiCount = 0;
  let dmiCount = 0;
  let fmiStockValue = new Decimal(0);
  let smiStockValue = new Decimal(0);
  let dmiStockValue = new Decimal(0);
  let totalWarehouseUnits = new Decimal(0);
  let totalShelfUnits = new Decimal(0);

  const items: ProductMovementSpeedItem[] = rawRows.map((row) => {
    totalWarehouseUnits = totalWarehouseUnits.plus(new Decimal(row.split.warehouseQty));
    totalShelfUnits = totalShelfUnits.plus(new Decimal(row.split.shelfQty));

    let classification: InventorySpeedClass;
    let classificationLabel: string;
    let shortLabel: string;
    let recommendation: string;

    if (row.soldQty.lte(0)) {
      classification = 'DMI';
      classificationLabel = 'Stok Mati (DMI)';
      shortLabel = 'DMI';
      dmiCount += 1;
      dmiStockValue = dmiStockValue.plus(row.stockValue);
      recommendation = new Decimal(row.split.totalQty).gt(0)
        ? 'Belum ada penjualan. Buat promo diskon terbatas atau paket hemat, dan tunda belanja ulang.'
        : 'Stok kosong dan belum ada transaksi baru.';
    } else if (fmiProductIds.has(row.product.id)) {
      classification = 'FMI';
      classificationLabel = 'Cepat Laku (FMI)';
      shortLabel = 'FMI';
      fmiCount += 1;
      fmiStockValue = fmiStockValue.plus(row.stockValue);
      if (row.split.needsShelfRefill) {
        recommendation = 'Laris! Segera pindahkan stok dari gudang ke rak agar tidak kehilangan penjualan.';
      } else if (row.daysRemaining !== null && row.daysRemaining <= 7) {
        recommendation = `Laris! Perkiraan habis ${row.daysRemaining} hari lagi. Segera siapkan belanja ulang.`;
      } else {
        recommendation = 'Pertahankan ketersediaan di rak depan dan jaga stok pengaman di gudang.';
      }
    } else {
      classification = 'SMI';
      classificationLabel = 'Gerak Lambat (SMI)';
      shortLabel = 'SMI';
      smiCount += 1;
      smiStockValue = smiStockValue.plus(row.stockValue);
      recommendation =
        row.daysRemaining !== null && row.daysRemaining > 60
          ? 'Perputaran lambat dengan stok menumpuk. Kurangi jumlah belanja berikutnya atau pasang promo.'
          : 'Terjual rutin namun santai. Belanja secukupnya sesuai kebutuhan rak.';
    }

    return {
      productId: row.product.id,
      sku: row.product.sku,
      name: row.product.name,
      unit: row.product.unit,
      totalQty: row.split.totalQty,
      warehouseQty: row.split.warehouseQty,
      shelfQty: row.split.shelfQty,
      costPriceAvg: new Decimal(row.product.costPriceAvg || '0').toFixed(4),
      sellingPrice: new Decimal(row.product.sellingPrice || '0').toFixed(4),
      stockValue: row.stockValue.toFixed(4),
      unitsSold: row.soldQty.toFixed(4),
      revenueGenerated: row.revenue.toFixed(4),
      dailyVelocity: row.dailyVelocity.toFixed(4),
      daysOfStockRemaining: row.daysRemaining,
      classification,
      classificationLabel,
      shortLabel,
      recommendation,
    };
  });

  // Sort: FMI first (by unitsSold desc), then SMI (by unitsSold desc), then DMI (by stockValue desc)
  const classRank: Record<InventorySpeedClass, number> = { FMI: 0, SMI: 1, DMI: 2 };
  items.sort((a, b) => {
    const rankDiff = classRank[a.classification] - classRank[b.classification];
    if (rankDiff !== 0) return rankDiff;
    if (a.classification === 'DMI') {
      return new Decimal(b.stockValue).comparedTo(new Decimal(a.stockValue));
    }
    return new Decimal(b.unitsSold).comparedTo(new Decimal(a.unitsSold));
  });

  return {
    lookbackDays,
    totalTrackedItems: items.length,
    fmiCount,
    smiCount,
    dmiCount,
    fmiStockValue: fmiStockValue.toFixed(4),
    smiStockValue: smiStockValue.toFixed(4),
    dmiStockValue: dmiStockValue.toFixed(4),
    totalWarehouseUnits: totalWarehouseUnits.toFixed(4),
    totalShelfUnits: totalShelfUnits.toFixed(4),
    items,
  };
}
