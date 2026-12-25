/**
 * Pure Product Variant Matrix Engine (Ukuran / Warna / Rasa / Kemasan).
 * Generates Cartesian combinations, preserves existing SKUs/stocks on edits,
 * and computes exact Decimal.js parent stock synchronization.
 */
import Decimal from 'decimal.js';
import type { Product } from '../../types/domain.ts';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export interface VariantAttributeGroup {
  name: string; // e.g., "Ukuran", "Warna"
  values: string[]; // e.g., ["S", "M", "L"]
}

export interface ProductVariantItem {
  id: string;
  name: string; // e.g., "M / Hitam"
  attributes: Record<string, string>;
  sku: string;
  barcodeQr?: string;
  sellingPrice?: string;
  costPriceAvg?: string;
  stockQty: string;
}

function slugToken(val: string): string {
  const cleaned = val
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '')
    .slice(0, 4);
  return cleaned || 'VAR';
}

export function generateVariantCombinations(params: {
  groups: VariantAttributeGroup[];
  baseSku: string;
  baseSellingPrice: string;
  baseCostPrice: string;
  existingVariants?: ProductVariantItem[];
}): ProductVariantItem[] {
  const cleanGroups = params.groups
    .map((g) => ({
      name: g.name.trim(),
      values: Array.from(new Set(g.values.map((v) => v.trim()).filter(Boolean))),
    }))
    .filter((g) => g.name.length > 0 && g.values.length > 0);

  if (cleanGroups.length === 0) return [];

  const existingByName = new Map(
    (params.existingVariants ?? []).map((v) => [v.name.trim().toLowerCase(), v])
  );

  let combos: Array<Record<string, string>> = [{}];
  for (const group of cleanGroups) {
    const next: Array<Record<string, string>> = [];
    for (const combo of combos) {
      for (const val of group.values) {
        next.push({ ...combo, [group.name]: val });
      }
    }
    combos = next;
  }

  const baseSkuClean = (params.baseSku || 'PRD').trim().toUpperCase();
  const safePrice = new Decimal(params.baseSellingPrice || '0').toFixed(4);
  const safeCost = new Decimal(params.baseCostPrice || '0').toFixed(4);

  return combos.slice(0, 60).map((attrs, idx) => {
    const label = Object.values(attrs).join(' / ');
    const existing = existingByName.get(label.toLowerCase());
    if (existing) {
      return {
        ...existing,
        attributes: attrs,
        name: label,
      };
    }
    const suffix = Object.values(attrs).map(slugToken).join('-');
    return {
      id: `var-${Date.now()}-${idx}-${suffix.toLowerCase()}`,
      name: label,
      attributes: attrs,
      sku: `${baseSkuClean}-${suffix}`,
      barcodeQr: '',
      sellingPrice: safePrice,
      costPriceAvg: safeCost,
      stockQty: '0.0000',
    };
  });
}

export function computeTotalVariantStock(variants?: ProductVariantItem[]): string {
  if (!variants || variants.length === 0) return '0.0000';
  let sum = new Decimal(0);
  for (const v of variants) {
    const qty = new Decimal(v.stockQty || '0');
    if (qty.gt(0)) sum = sum.plus(qty);
  }
  return sum.toFixed(4);
}

export function getEffectiveVariantPrice(product: Product, variant?: ProductVariantItem | null): string {
  if (variant?.sellingPrice && new Decimal(variant.sellingPrice).gt(0)) {
    return new Decimal(variant.sellingPrice).toFixed(4);
  }
  return new Decimal(product.sellingPrice || '0').toFixed(4);
}

export function getEffectiveVariantCost(product: Product, variant?: ProductVariantItem | null): string {
  if (variant?.costPriceAvg && new Decimal(variant.costPriceAvg).gt(0)) {
    return new Decimal(variant.costPriceAvg).toFixed(4);
  }
  return new Decimal(product.costPriceAvg || '0').toFixed(4);
}

export function deductProductVariantStock(
  product: Product & { variantMatrix?: ProductVariantItem[] },
  variantId: string,
  qtyToDeduct: string | number
): {
  updatedVariants: ProductVariantItem[];
  updatedParentStock: string;
} {
  const variants = product.variantMatrix ?? [];
  const deductDec = new Decimal(qtyToDeduct || '0');
  const updatedVariants = variants.map((v) => {
    if (v.id !== variantId) return v;
    const nextQty = Decimal.max(new Decimal(0), new Decimal(v.stockQty || '0').minus(deductDec));
    return {
      ...v,
      stockQty: nextQty.toFixed(4),
    };
  });
  return {
    updatedVariants,
    updatedParentStock: computeTotalVariantStock(updatedVariants),
  };
}
