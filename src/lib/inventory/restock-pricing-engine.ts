/**
 * KasirAkun UMKM — Restock Costing (Moving Average) & Selling Price Adjustment Engine
 *
 * Pure Decimal.js (NUMERIC 19,4) engine shared across all inventory-tracked UMKM verticals
 * (Warung Sembako, Toko Retail, Toko Fashion, Toko Bangunan, Petshop, Bakery, Salon/Barbershop Retail, dll.).
 *
 * Accounting policy:
 * - Physical shelf dispatch follows FIFO/FEFO (older stock sold first to prevent expiry).
 * - Accounting COGS / HPP uses Weighted Moving Average (Rata-Rata Tertimbang), compliant with
 *   SAK EMKM & DJP tax rules, and avoids confusing two different prices for the same barcode at POS.
 */

import Decimal from 'decimal.js';
import type { InventoryMovement } from '../../types/domain.ts';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export type RestockCostTrend = 'UP' | 'DOWN' | 'SAME';

export interface LastPurchaseSnapshot {
  unitCost: string;
  createdAt: string;
  supplierName?: string;
}

export interface RestockPricingPreviewInput {
  currentStockQty: string;
  currentAvgCost: string;
  lastPurchaseUnitCost?: string | null;
  currentSellingPrice: string;
  currentSecondarySellingPrice?: string | null;
  secondaryUnitRatio?: number | null;
  addedBaseQty: string;
  newBaseUnitCost: string;
  proposedSellingPrice: string;
  proposedSecondarySellingPrice?: string | null;
  roundingStep?: number;
}

export interface RestockPricingPreview {
  currentStockQty: string;
  currentAvgCost: string;
  lastPurchaseUnitCost: string | null;
  currentSellingPrice: string;
  addedBaseQty: string;
  newBaseUnitCost: string;
  newStockQty: string;
  newAvgCost: string;
  totalPurchaseValue: string;
  costDeltaPerUnit: string;
  costDeltaPct: string;
  costTrend: RestockCostTrend;
  oldMarginPct: string;
  projectedMarginWithOldSellPct: string;
  newMarginPct: string;
  newProfitPerUnit: string;
  isLossRiskWithOldSell: boolean;
  isBelowNewAvgCost: boolean;
  isBelowNewBuyCost: boolean;
  targetMarginPct: string;
  recommendedSellingPriceFromAvg: string;
  recommendedSellingPriceFromLatest: string;
  recommendedSecondarySellingPrice: string | null;
  sellingPriceChanged: boolean;
  secondarySellingPriceChanged: boolean;
}

function safeDec(value: string | number | null | undefined, fallback = '0'): Decimal {
  try {
    const cleaned = String(value ?? '').trim();
    if (!cleaned) return new Decimal(fallback);
    const d = new Decimal(cleaned);
    return d.isFinite() ? d : new Decimal(fallback);
  } catch {
    return new Decimal(fallback);
  }
}

export function roundSellingPriceUp(rawPrice: Decimal, step = 500): Decimal {
  if (rawPrice.lte(0)) return new Decimal(0);
  if (step <= 0) return rawPrice.toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  const stepDec = new Decimal(step);
  return rawPrice.div(stepDec).ceil().times(stepDec);
}

/**
 * Finds the most recent IN_PURCHASE unit cost recorded for a product so owners can compare
 * against both Moving Average HPP and their last supplier purchase price.
 */
export function findLastPurchaseSnapshot(
  productId: string,
  movements: InventoryMovement[]
): LastPurchaseSnapshot | null {
  let latest: InventoryMovement | null = null;
  let latestTs = -Infinity;

  for (const m of movements) {
    if (m.productId !== productId || m.movementType !== 'IN_PURCHASE') continue;
    const cost = safeDec(m.unitCost);
    if (cost.lte(0)) continue;
    const ts = Date.parse(m.createdAt);
    const comparable = Number.isNaN(ts) ? 0 : ts;
    if (!latest || comparable >= latestTs) {
      latest = m;
      latestTs = comparable;
    }
  }

  if (!latest) return null;
  return {
    unitCost: safeDec(latest.unitCost).toFixed(4),
    createdAt: latest.createdAt,
    supplierName: latest.supplierName,
  };
}

export type RestockPurchaseMode = 'UNIT' | 'PACK';

export interface RestockPackPurchaseInput {
  mode: RestockPurchaseMode;
  /** Used when mode === 'UNIT' */
  unitQty?: string | number;
  unitCost?: string | number;
  /** Used when mode === 'PACK' (e.g. 2 dus * 40 pcs/dus @ Rp112.000/dus) */
  packCount?: string | number;
  unitsPerPack?: string | number;
  pricePerPack?: string | number;
}

export interface RestockPackPurchaseResult {
  mode: RestockPurchaseMode;
  isValid: boolean;
  /** Total base units added to inventory (e.g. 80 pcs) */
  totalBaseQty: string;
  /** Automatic purchase cost per base unit (e.g. Rp2.800/pcs) */
  baseUnitCost: string;
  /** Exact total purchase invoice amount (packCount * pricePerPack or unitQty * unitCost) */
  totalPurchaseValue: string;
  packCount: string;
  unitsPerPack: string;
  pricePerPack: string;
}

/**
 * Converts either a direct unit purchase (Satuan) or a bulk box/carton purchase (Per Dus)
 * into exact base-unit stock addition and per-unit purchase cost with Decimal.js precision.
 */
export function computeRestockPackPurchase(
  input: RestockPackPurchaseInput
): RestockPackPurchaseResult {
  if (input.mode === 'PACK') {
    const packs = Decimal.max(0, safeDec(input.packCount));
    const perPack = Decimal.max(0, safeDec(input.unitsPerPack));
    const packPrice = Decimal.max(0, safeDec(input.pricePerPack));

    const totalBaseQty = packs.times(perPack).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
    const baseUnitCost = perPack.gt(0)
      ? packPrice.div(perPack).toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
      : new Decimal(0);
    const totalPurchaseValue = packs.times(packPrice).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);

    return {
      mode: 'PACK',
      isValid: packs.gt(0) && perPack.gt(0) && packPrice.gte(0),
      totalBaseQty: totalBaseQty.toFixed(4),
      baseUnitCost: baseUnitCost.toFixed(4),
      totalPurchaseValue: totalPurchaseValue.toFixed(4),
      packCount: packs.toFixed(4),
      unitsPerPack: perPack.toFixed(4),
      pricePerPack: packPrice.toFixed(4),
    };
  }

  const qty = Decimal.max(0, safeDec(input.unitQty));
  const cost = Decimal.max(0, safeDec(input.unitCost));
  const totalPurchaseValue = qty.times(cost).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);

  return {
    mode: 'UNIT',
    isValid: qty.gt(0) && cost.gte(0),
    totalBaseQty: qty.toFixed(4),
    baseUnitCost: cost.toFixed(4),
    totalPurchaseValue: totalPurchaseValue.toFixed(4),
    packCount: '0.0000',
    unitsPerPack: '0.0000',
    pricePerPack: '0.0000',
  };
}

/**
 * Computes exact Moving Average HPP preview, margin impact, loss warnings,
 * and 1-click selling price recommendations during restock/kulakan.
 */
export function computeRestockPricingPreview(
  input: RestockPricingPreviewInput
): RestockPricingPreview {
  const curQty = Decimal.max(new Decimal(0), safeDec(input.currentStockQty));
  const curAvg = Decimal.max(new Decimal(0), safeDec(input.currentAvgCost));
  const curSell = Decimal.max(new Decimal(0), safeDec(input.currentSellingPrice));
  const addQty = Decimal.max(new Decimal(0), safeDec(input.addedBaseQty));
  const buyCost = Decimal.max(new Decimal(0), safeDec(input.newBaseUnitCost));
  const propSell = Decimal.max(new Decimal(0), safeDec(input.proposedSellingPrice));
  const roundingStep = input.roundingStep ?? 500;

  const totalPurchaseValue = addQty.times(buyCost).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  const newStockQty = curQty.plus(addQty);
  const newAvgCost = newStockQty.gt(0)
    ? curQty.times(curAvg).plus(totalPurchaseValue).div(newStockQty).toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
    : buyCost.toDecimalPlaces(4, Decimal.ROUND_HALF_UP);

  // Compare new purchase cost vs previous HPP average
  const costDeltaPerUnit = buyCost.minus(curAvg);
  const costDeltaPct = curAvg.gt(0)
    ? costDeltaPerUnit.div(curAvg).times(100).toDecimalPlaces(1, Decimal.ROUND_HALF_UP)
    : new Decimal(0);

  let costTrend: RestockCostTrend = 'SAME';
  if (costDeltaPerUnit.gt(new Decimal('0.5'))) costTrend = 'UP';
  else if (costDeltaPerUnit.lt(new Decimal('-0.5'))) costTrend = 'DOWN';

  // Margins (markup over cost — natural & intuitive for Indonesian UMKM owners)
  const oldMarginPct = curAvg.gt(0)
    ? curSell.minus(curAvg).div(curAvg).times(100).toDecimalPlaces(1, Decimal.ROUND_HALF_UP)
    : new Decimal(0);

  const projectedMarginWithOldSellPct = newAvgCost.gt(0)
    ? curSell.minus(newAvgCost).div(newAvgCost).times(100).toDecimalPlaces(1, Decimal.ROUND_HALF_UP)
    : new Decimal(0);

  const newProfitPerUnit = propSell.minus(newAvgCost);
  const newMarginPct = newAvgCost.gt(0)
    ? newProfitPerUnit.div(newAvgCost).times(100).toDecimalPlaces(1, Decimal.ROUND_HALF_UP)
    : new Decimal(0);

  const isLossRiskWithOldSell =
    curSell.gt(0) &&
    ((newAvgCost.gt(0) && curSell.lte(newAvgCost)) || (buyCost.gt(0) && curSell.lte(buyCost)));

  const isBelowNewAvgCost = newAvgCost.gt(0) && propSell.lte(newAvgCost);
  const isBelowNewBuyCost = buyCost.gt(0) && propSell.lte(buyCost);

  // Target margin preserves existing markup % (clamped reasonably), defaulting to 15% if unknown/loss
  const targetMargin = oldMarginPct.gt(0) ? oldMarginPct : new Decimal(15);
  const multiplier = new Decimal(1).plus(targetMargin.div(100));

  const recommendedFromAvg = roundSellingPriceUp(newAvgCost.times(multiplier), roundingStep);
  const recommendedFromLatest = roundSellingPriceUp(buyCost.times(multiplier), roundingStep);

  // Multi-unit secondary pack recommendation (preserves wholesale ratio/discount if previously set)
  const ratio = input.secondaryUnitRatio && input.secondaryUnitRatio > 1 ? input.secondaryUnitRatio : null;
  const curSecSell = safeDec(input.currentSecondarySellingPrice);
  const propSecSell = safeDec(input.proposedSecondarySellingPrice);
  let recommendedSecondarySellingPrice: string | null = null;
  if (ratio) {
    // If previous pack had a wholesale discount factor vs (curSell * ratio), preserve it cleanly
    let discountFactor = new Decimal('0.97');
    if (curSell.gt(0) && curSecSell.gt(0)) {
      const observed = curSecSell.div(curSell.times(ratio));
      if (observed.gt(new Decimal('0.5')) && observed.lte(new Decimal('1.05'))) {
        discountFactor = observed;
      }
    }
    const baseForPack = propSell.gt(0) ? propSell : recommendedFromAvg;
    const rawPack = baseForPack.times(ratio).times(discountFactor);
    recommendedSecondarySellingPrice = roundSellingPriceUp(rawPack, roundingStep).toFixed(4);
  }

  const sellingPriceChanged = !propSell.toDecimalPlaces(0).eq(curSell.toDecimalPlaces(0));
  const secondarySellingPriceChanged =
    Boolean(ratio) &&
    propSecSell.gt(0) &&
    !propSecSell.toDecimalPlaces(0).eq(curSecSell.toDecimalPlaces(0));

  return {
    currentStockQty: curQty.toFixed(4),
    currentAvgCost: curAvg.toFixed(4),
    lastPurchaseUnitCost:
      input.lastPurchaseUnitCost && safeDec(input.lastPurchaseUnitCost).gt(0)
        ? safeDec(input.lastPurchaseUnitCost).toFixed(4)
        : null,
    currentSellingPrice: curSell.toFixed(4),
    addedBaseQty: addQty.toFixed(4),
    newBaseUnitCost: buyCost.toFixed(4),
    newStockQty: newStockQty.toFixed(4),
    newAvgCost: newAvgCost.toFixed(4),
    totalPurchaseValue: totalPurchaseValue.toFixed(4),
    costDeltaPerUnit: costDeltaPerUnit.toFixed(4),
    costDeltaPct: costDeltaPct.toFixed(1),
    costTrend,
    oldMarginPct: oldMarginPct.toFixed(1),
    projectedMarginWithOldSellPct: projectedMarginWithOldSellPct.toFixed(1),
    newMarginPct: newMarginPct.toFixed(1),
    newProfitPerUnit: newProfitPerUnit.toFixed(4),
    isLossRiskWithOldSell,
    isBelowNewAvgCost,
    isBelowNewBuyCost,
    targetMarginPct: targetMargin.toFixed(1),
    recommendedSellingPriceFromAvg: recommendedFromAvg.toFixed(4),
    recommendedSellingPriceFromLatest: recommendedFromLatest.toFixed(4),
    recommendedSecondarySellingPrice,
    sellingPriceChanged,
    secondarySellingPriceChanged,
  };
}
