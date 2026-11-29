/**
 * KasirAkun UMKM — Smart Wholesale Pricing Engine (Harga Grosir Cerdas)
 *
 * Pure Decimal.js (NUMERIC 19,4) module shared across Add/Edit Product, Quick-Add Barcode,
 * and Promo/PriceTier forms for all retail & inventory-tracked UMKM verticals.
 *
 * Core invariant:
 *   Whenever retailPrice > costPrice, any suggested wholesale price MUST satisfy:
 *     costPrice < suggestedWholesale < retailPrice
 *   (cheaper than retail so buyers get real savings, yet strictly above purchase cost so
 *    the merchant never sells at a loss).
 */

import Decimal from 'decimal.js';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export type WholesaleValidationStatus =
  | 'EMPTY'
  | 'VALID'
  | 'BELOW_OR_EQUAL_COST'
  | 'ABOVE_OR_EQUAL_RETAIL'
  | 'INVALID_BASE';

export interface WholesaleUnitSuggestion {
  canSuggest: boolean;
  suggestedUnitPrice: string; // rounded integer string e.g. '900'
  costPrice: string;
  retailPrice: string;
  minQty: number;
  buyerSavingsPerUnit: string;
  buyerSavingsPct: string;
  sellerProfitPerUnit: string;
  sellerMarginPct: string;
  reason?: string;
}

export interface WholesalePackSuggestion {
  canSuggest: boolean;
  suggestedPackPrice: string;
  equivalentUnitPrice: string;
  packCostTotal: string;
  packRetailTotal: string;
  buyerSavingsPerPack: string;
  buyerSavingsPct: string;
  sellerProfitPerPack: string;
  sellerMarginPct: string;
  ratio: number;
}

export interface WholesalePriceEvaluation {
  status: WholesaleValidationStatus;
  wholesalePrice: string;
  buyerSavings: string;
  buyerSavingsPct: string;
  sellerProfit: string;
  sellerMarginPct: string;
  message: string;
}

function safeDec(value: string | number | null | undefined): Decimal {
  try {
    if (value === null || value === undefined || value === '') return new Decimal(0);
    const cleaned = typeof value === 'string' ? value.trim() : value;
    if (cleaned === '') return new Decimal(0);
    const d = new Decimal(cleaned);
    return d.isFinite() ? d : new Decimal(0);
  } catch {
    return new Decimal(0);
  }
}

/**
 * Picks a clean rounded Rupiah integer strictly inside (lowerBound, upperBound).
 * Adapts rounding steps to the price scale (Rp500 -> Rp100 -> Rp50 -> Rp10 -> Rp1)
 * so both Rp1.000 warung sachets (step Rp50 -> Rp900) and Rp75.000 rice sacks (step Rp500)
 * produce natural Indonesian retail prices without violating the strict safety bounds.
 */
export function roundStrictlyBetween(
  target: Decimal,
  lowerBound: Decimal,
  upperBound: Decimal
): Decimal | null {
  if (upperBound.lte(lowerBound.plus(1))) {
    // Only possible if there is room for an integer strictly between bounds
    const mid = lowerBound.plus(upperBound).div(2).floor();
    if (mid.gt(lowerBound) && mid.lt(upperBound)) return mid;
    return null;
  }

  const candidateSteps = upperBound.gt(20000)
    ? [500, 100, 50, 10, 5, 1]
    : upperBound.gt(2000)
    ? [100, 50, 10, 5, 1]
    : [50, 25, 10, 5, 1];

  for (const step of candidateSteps) {
    const stepDec = new Decimal(step);
    const rounded = target.div(stepDec).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).times(stepDec);
    if (rounded.gt(lowerBound) && rounded.lt(upperBound)) {
      return rounded;
    }
    const floored = target.div(stepDec).floor().times(stepDec);
    if (floored.gt(lowerBound) && floored.lt(upperBound)) {
      return floored;
    }
    const ceiled = target.div(stepDec).ceil().times(stepDec);
    if (ceiled.gt(lowerBound) && ceiled.lt(upperBound)) {
      return ceiled;
    }
  }

  const fallback = target.toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  if (fallback.gt(lowerBound) && fallback.lt(upperBound)) return fallback;
  const midpoint = lowerBound.plus(upperBound).div(2).floor();
  if (midpoint.gt(lowerBound) && midpoint.lt(upperBound)) return midpoint;
  return null;
}

/**
 * Share of retail margin given as buyer discount based on minimum wholesale quantity.
 * Larger commitment -> slightly deeper discount while still preserving merchant profit.
 */
function getSpreadDiscountShare(minQty: number): Decimal {
  if (minQty >= 20) return new Decimal('0.55');
  if (minQty >= 6) return new Decimal('0.45');
  return new Decimal('0.30');
}

/**
 * Computes a smart, profitable wholesale unit price suggestion given cost, retail price, and minQty.
 */
export function computeWholesaleUnitSuggestion(input: {
  costPrice: string | number;
  retailPrice: string | number;
  minQty: string | number;
}): WholesaleUnitSuggestion {
  const cost = Decimal.max(0, safeDec(input.costPrice));
  const retail = Decimal.max(0, safeDec(input.retailPrice));
  const parsedQty = Math.max(2, Math.floor(safeDec(input.minQty).toNumber() || 2));

  if (retail.lte(0)) {
    return {
      canSuggest: false,
      suggestedUnitPrice: '',
      costPrice: cost.toFixed(0),
      retailPrice: retail.toFixed(0),
      minQty: parsedQty,
      buyerSavingsPerUnit: '0',
      buyerSavingsPct: '0.0',
      sellerProfitPerUnit: '0',
      sellerMarginPct: '0.0',
      reason: 'Isi harga jual eceran terlebih dahulu untuk melihat saran harga grosir.',
    };
  }

  if (cost.gt(0) && retail.lte(cost)) {
    return {
      canSuggest: false,
      suggestedUnitPrice: '',
      costPrice: cost.toFixed(0),
      retailPrice: retail.toFixed(0),
      minQty: parsedQty,
      buyerSavingsPerUnit: '0',
      buyerSavingsPct: '0.0',
      sellerProfitPerUnit: '0',
      sellerMarginPct: '0.0',
      reason: 'Harga jual eceran harus lebih tinggi dari harga beli agar bisa diberi harga grosir.',
    };
  }

  let rawTarget: Decimal;
  if (cost.gt(0)) {
    const spread = retail.minus(cost);
    const buyerShare = getSpreadDiscountShare(parsedQty);
    rawTarget = retail.minus(spread.times(buyerShare));
  } else {
    // Cost not provided yet: suggest conservative 5%-10% discount off retail
    const pctOff = parsedQty >= 20 ? new Decimal('0.10') : parsedQty >= 6 ? new Decimal('0.08') : new Decimal('0.05');
    rawTarget = retail.times(new Decimal(1).minus(pctOff));
  }

  const lowerBound = cost.gt(0) ? cost : new Decimal(0);
  const rounded = roundStrictlyBetween(rawTarget, lowerBound, retail);
  if (!rounded) {
    return {
      canSuggest: false,
      suggestedUnitPrice: '',
      costPrice: cost.toFixed(0),
      retailPrice: retail.toFixed(0),
      minQty: parsedQty,
      buyerSavingsPerUnit: '0',
      buyerSavingsPct: '0.0',
      sellerProfitPerUnit: '0',
      sellerMarginPct: '0.0',
      reason: 'Selisih harga eceran dan harga beli terlalu tipis untuk harga grosir.',
    };
  }

  const savings = retail.minus(rounded);
  const savingsPct = savings.div(retail).times(100);
  const profit = cost.gt(0) ? rounded.minus(cost) : new Decimal(0);
  const marginPct = cost.gt(0) ? profit.div(cost).times(100) : new Decimal(0);

  return {
    canSuggest: true,
    suggestedUnitPrice: rounded.toFixed(0),
    costPrice: cost.toFixed(0),
    retailPrice: retail.toFixed(0),
    minQty: parsedQty,
    buyerSavingsPerUnit: savings.toFixed(0),
    buyerSavingsPct: savingsPct.toFixed(1),
    sellerProfitPerUnit: profit.toFixed(0),
    sellerMarginPct: marginPct.toFixed(1),
  };
}

/**
 * Computes a smart wholesale pack price (e.g. 1 dus = 40 pcs) strictly between
 * total pack purchase cost (cost * ratio) and total pack retail price (retail * ratio).
 */
export function computeWholesalePackSuggestion(input: {
  costPrice: string | number;
  retailPrice: string | number;
  ratio: string | number;
}): WholesalePackSuggestion {
  const ratio = Math.floor(safeDec(input.ratio).toNumber() || 0);
  const cost = Decimal.max(0, safeDec(input.costPrice));
  const retail = Decimal.max(0, safeDec(input.retailPrice));

  if (ratio < 2 || retail.lte(0) || (cost.gt(0) && retail.lte(cost))) {
    return {
      canSuggest: false,
      suggestedPackPrice: '',
      equivalentUnitPrice: '',
      packCostTotal: cost.times(Math.max(0, ratio)).toFixed(0),
      packRetailTotal: retail.times(Math.max(0, ratio)).toFixed(0),
      buyerSavingsPerPack: '0',
      buyerSavingsPct: '0.0',
      sellerProfitPerPack: '0',
      sellerMarginPct: '0.0',
      ratio,
    };
  }

  const packCost = cost.times(ratio);
  const packRetail = retail.times(ratio);
  const unitRec = computeWholesaleUnitSuggestion({
    costPrice: cost.toString(),
    retailPrice: retail.toString(),
    minQty: ratio,
  });

  const rawPackTarget = unitRec.canSuggest
    ? new Decimal(unitRec.suggestedUnitPrice).times(ratio)
    : packCost.gt(0)
    ? packRetail.minus(packRetail.minus(packCost).times(getSpreadDiscountShare(ratio)))
    : packRetail.times('0.92');

  const roundedPack = roundStrictlyBetween(rawPackTarget, packCost, packRetail);
  if (!roundedPack) {
    return {
      canSuggest: false,
      suggestedPackPrice: '',
      equivalentUnitPrice: '',
      packCostTotal: packCost.toFixed(0),
      packRetailTotal: packRetail.toFixed(0),
      buyerSavingsPerPack: '0',
      buyerSavingsPct: '0.0',
      sellerProfitPerPack: '0',
      sellerMarginPct: '0.0',
      ratio,
    };
  }

  const savings = packRetail.minus(roundedPack);
  const savingsPct = savings.div(packRetail).times(100);
  const profit = packCost.gt(0) ? roundedPack.minus(packCost) : new Decimal(0);
  const marginPct = packCost.gt(0) ? profit.div(packCost).times(100) : new Decimal(0);
  const equivUnit = roundedPack.div(ratio).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);

  return {
    canSuggest: true,
    suggestedPackPrice: roundedPack.toFixed(0),
    equivalentUnitPrice: equivUnit.toFixed(0),
    packCostTotal: packCost.toFixed(0),
    packRetailTotal: packRetail.toFixed(0),
    buyerSavingsPerPack: savings.toFixed(0),
    buyerSavingsPct: savingsPct.toFixed(1),
    sellerProfitPerPack: profit.toFixed(0),
    sellerMarginPct: marginPct.toFixed(1),
    ratio,
  };
}

function formatIdrInt(val: Decimal): string {
  const rounded = val.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed(0);
  return `Rp${rounded.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
}

/**
 * Evaluates a merchant-entered wholesale price (unit or pack) against purchase cost and retail price.
 */
export function evaluateWholesalePrice(input: {
  costPrice: string | number;
  retailPrice: string | number;
  wholesalePrice: string | number;
}): WholesalePriceEvaluation {
  const cost = Decimal.max(0, safeDec(input.costPrice));
  const retail = Decimal.max(0, safeDec(input.retailPrice));
  const wholesale = safeDec(input.wholesalePrice);

  if (wholesale.lte(0)) {
    return {
      status: 'EMPTY',
      wholesalePrice: '0',
      buyerSavings: '0',
      buyerSavingsPct: '0.0',
      sellerProfit: '0',
      sellerMarginPct: '0.0',
      message: '',
    };
  }

  if (retail.lte(0)) {
    return {
      status: 'INVALID_BASE',
      wholesalePrice: wholesale.toFixed(0),
      buyerSavings: '0',
      buyerSavingsPct: '0.0',
      sellerProfit: '0',
      sellerMarginPct: '0.0',
      message: 'Isi harga jual eceran terlebih dahulu.',
    };
  }

  const savings = retail.minus(wholesale);
  const savingsPct = savings.div(retail).times(100);
  const profit = cost.gt(0) ? wholesale.minus(cost) : new Decimal(0);
  const marginPct = cost.gt(0) ? profit.div(cost).times(100) : new Decimal(0);

  if (cost.gt(0) && wholesale.lte(cost)) {
    return {
      status: 'BELOW_OR_EQUAL_COST',
      wholesalePrice: wholesale.toFixed(0),
      buyerSavings: savings.toFixed(0),
      buyerSavingsPct: savingsPct.toFixed(1),
      sellerProfit: profit.toFixed(0),
      sellerMarginPct: marginPct.toFixed(1),
      message: `Harga grosir tidak boleh di bawah atau sama dengan harga beli (${formatIdrInt(cost)}).`,
    };
  }

  if (wholesale.gte(retail)) {
    return {
      status: 'ABOVE_OR_EQUAL_RETAIL',
      wholesalePrice: wholesale.toFixed(0),
      buyerSavings: savings.toFixed(0),
      buyerSavingsPct: savingsPct.toFixed(1),
      sellerProfit: profit.toFixed(0),
      sellerMarginPct: marginPct.toFixed(1),
      message: `Harga grosir harus lebih murah dari harga eceran (${formatIdrInt(retail)}).`,
    };
  }

  return {
    status: 'VALID',
    wholesalePrice: wholesale.toFixed(0),
    buyerSavings: savings.toFixed(0),
    buyerSavingsPct: savingsPct.toFixed(1),
    sellerProfit: profit.toFixed(0),
    sellerMarginPct: marginPct.toFixed(1),
    message: cost.gt(0)
      ? `Pembeli hemat ${formatIdrInt(savings)} (${savingsPct.toFixed(1)}%) · Laba grosir ${formatIdrInt(profit)} (${marginPct.toFixed(1)}%)`
      : `Pembeli hemat ${formatIdrInt(savings)} (${savingsPct.toFixed(1)}%) dari harga eceran.`,
  };
}
