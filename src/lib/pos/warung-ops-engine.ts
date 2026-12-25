/**
 * KasirAkun UMKM — Warung & Retail POS Operations Engine
 * Pure, decoupled logic for:
 *  1) Multi-Satuan (Kulakan Dus/Karung/Pak <-> Jual Eceran Pcs/Kg/Bungkus)
 *  2) Tahan Transaksi / Antrean Pembeli (Held POS Carts Queue)
 *  3) Shared UMKM vertical capability detection
 */

import Decimal from 'decimal.js';
import type { BusinessVertical, PriceTier, Product } from '../../types/domain.ts';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export type CartUnitMode = 'BASE' | 'PACK';

export interface ProductMultiUnitConfig {
  enabled: boolean;
  baseUnit: string;
  secondaryUnit: string;
  ratio: number;
  baseSellingPrice: Decimal;
  packSellingPrice: Decimal;
  hasCustomPackPrice: boolean;
}

/**
 * Physical-goods and inventory-driven UMKM verticals that benefit from Multi-Satuan
 * (e.g., buy per dus/sak/bal/karton, sell per pcs/kg/pouch or per dus).
 */
export function verticalSupportsMultiUnit(vertical: BusinessVertical): boolean {
  const supported: BusinessVertical[] = [
    'WARUNG_SEMBAKO',
    'TOKO_RETAIL',
    'TOKO_FASHION',
    'TOKO_BANGUNAN',
    'TOKO_BUAH_SAYUR',
    'TOKO_DUPA_SEMBAHYANG',
    'TOKO_FROZEN_FOOD',
    'PET_SHOP',
    'KEDAI_MAKAN',
    'BAKERY_CATERING',
    'PETERNAKAN_PERTANIAN',
    'MANUFAKTUR_KECIL',
  ];
  return supported.includes(vertical);
}

/**
 * Extracts validated multi-unit configuration from a Product.
 * Returns enabled=false when secondaryUnit is absent or ratio <= 1.
 */
export function getProductMultiUnitConfig(product: Product): ProductMultiUnitConfig {
  const baseUnit = (product.unit || 'pcs').trim();
  const baseSellingPrice = new Decimal(product.sellingPrice || '0');
  const rawSecUnit = (product.secondaryUnit || '').trim();
  const parsedRatio = Number(product.secondaryUnitRatio || 0);
  const validRatio = Number.isFinite(parsedRatio) && parsedRatio > 1 ? Math.floor(parsedRatio) : 0;

  if (!rawSecUnit || validRatio <= 1) {
    return {
      enabled: false,
      baseUnit,
      secondaryUnit: '',
      ratio: 1,
      baseSellingPrice,
      packSellingPrice: baseSellingPrice,
      hasCustomPackPrice: false,
    };
  }

  const rawCustomPack = product.secondaryUnitSellingPrice;
  const customPackDec =
    rawCustomPack !== undefined && rawCustomPack !== '' && Number(rawCustomPack) > 0
      ? new Decimal(rawCustomPack)
      : null;

  return {
    enabled: true,
    baseUnit,
    secondaryUnit: rawSecUnit,
    ratio: validRatio,
    baseSellingPrice,
    packSellingPrice: customPackDec ?? baseSellingPrice.times(validRatio),
    hasCustomPackPrice: customPackDec !== null,
  };
}

/**
 * Formats base stock alongside its secondary pack breakdown when multi-unit is enabled.
 * Example: 120 pcs with 1 dus = 40 pcs -> "120 pcs (3 dus)"
 * Example: 125 pcs with 1 dus = 40 pcs -> "125 pcs (3 dus + 5 pcs)"
 * Example: 10 pcs with 1 dus = 40 pcs -> "10 pcs"
 */
export function formatDualUnitStock(
  product: Product,
  stockQtyOverride?: number | string | Decimal
): {
  baseText: string;
  packBreakdown: string | null;
  combined: string;
} {
  const cfg = getProductMultiUnitConfig(product);
  const stockDec =
    stockQtyOverride !== undefined
      ? stockQtyOverride instanceof Decimal
        ? stockQtyOverride
        : new Decimal(stockQtyOverride || '0')
      : new Decimal(product.stockQty || '0');
  const clamped = Decimal.max(0, stockDec);
  const displayBase = clamped.isInteger() ? clamped.toFixed(0) : clamped.toDecimalPlaces(2).toString();
  const baseText = `${displayBase} ${cfg.baseUnit}`;

  if (!cfg.enabled) {
    return { baseText, packBreakdown: null, combined: baseText };
  }

  const wholePacks = clamped.div(cfg.ratio).floor();
  const remainder = clamped.minus(wholePacks.times(cfg.ratio));

  if (wholePacks.lte(0)) {
    return { baseText, packBreakdown: null, combined: baseText };
  }

  const remText = remainder.isInteger()
    ? remainder.toFixed(0)
    : remainder.toDecimalPlaces(2).toString();
  const packBreakdown = remainder.gt(0)
    ? `${wholePacks.toFixed(0)} ${cfg.secondaryUnit} + ${remText} ${cfg.baseUnit}`
    : `${wholePacks.toFixed(0)} ${cfg.secondaryUnit}`;

  return {
    baseText,
    packBreakdown,
    combined: `${baseText} (${packBreakdown})`,
  };
}

export interface RestockConversionResult {
  addedBaseQty: string; // NUMERIC(19,4)
  baseUnitCost: string; // NUMERIC(19,4)
  totalPurchaseValue: string; // NUMERIC(19,4)
  multiplier: number;
}

/**
 * Converts a purchase / kulakan restock entry into base inventory units & exact per-base-unit cost.
 * Guarantees addedBaseQty * baseUnitCost === inputQty * inputUnitPrice (exact Decimal arithmetic).
 */
export function convertRestockPackToBase(params: {
  inputQty: string | number;
  inputUnitPrice: string | number;
  mode: CartUnitMode;
  ratio: number;
}): RestockConversionResult {
  const qty = new Decimal(params.inputQty || '0');
  const price = new Decimal(params.inputUnitPrice || '0');
  const multiplier =
    params.mode === 'PACK' && Number.isFinite(params.ratio) && params.ratio > 1
      ? Math.floor(params.ratio)
      : 1;

  if (qty.lte(0) || price.lt(0)) {
    return {
      addedBaseQty: '0.0000',
      baseUnitCost: '0.0000',
      totalPurchaseValue: '0.0000',
      multiplier,
    };
  }

  const addedBaseQty = qty.times(multiplier);
  const totalPurchaseValue = qty.times(price);
  const baseUnitCost = price.div(multiplier);

  return {
    addedBaseQty: addedBaseQty.toFixed(4),
    baseUnitCost: baseUnitCost.toFixed(4),
    totalPurchaseValue: totalPurchaseValue.toFixed(4),
    multiplier,
  };
}

export interface PosCartLineMetrics {
  unitMode: CartUnitMode;
  unitLabel: string;
  packMultiplier: number;
  baseQtyDeducted: number;
  effectiveUnitPrice: string; // NUMERIC(19,4)
  lineSubtotal: Decimal;
  isWholesaleApplied: boolean;
  isPackMode: boolean;
}

/**
 * Computes effective price, subtotal, unit label, and base-unit stock deduction for a POS cart row.
 * Supports both Multi-Satuan (PACK mode) and wholesale PriceTier discounts (BASE mode).
 */
export function computePosCartLineMetrics(params: {
  product: Product;
  qty: number;
  unitMode: CartUnitMode;
  priceTiers?: PriceTier[];
}): PosCartLineMetrics {
  const { product, qty, priceTiers = [] } = params;
  const cfg = getProductMultiUnitConfig(product);
  const safeQty = Number.isFinite(qty) && qty > 0 ? qty : 1;

  if (params.unitMode === 'PACK' && cfg.enabled) {
    const lineSubtotal = cfg.packSellingPrice.times(safeQty);
    return {
      unitMode: 'PACK',
      unitLabel: cfg.secondaryUnit,
      packMultiplier: cfg.ratio,
      baseQtyDeducted: safeQty * cfg.ratio,
      effectiveUnitPrice: cfg.packSellingPrice.toFixed(4),
      lineSubtotal,
      isWholesaleApplied: cfg.hasCustomPackPrice,
      isPackMode: true,
    };
  }

  // BASE unit mode: check wholesale PriceTier rules if any
  const applicableTiers = priceTiers
    .filter((t) => t.productId === product.id && Number(t.minQty) <= safeQty)
    .sort((a, b) => Number(b.minQty) - Number(a.minQty));

  const tierPrice = applicableTiers.length > 0 ? new Decimal(applicableTiers[0].tierPrice) : null;
  const effectiveDec = tierPrice ?? cfg.baseSellingPrice;

  return {
    unitMode: 'BASE',
    unitLabel: cfg.baseUnit,
    packMultiplier: 1,
    baseQtyDeducted: safeQty,
    effectiveUnitPrice: effectiveDec.toFixed(4),
    lineSubtotal: effectiveDec.times(safeQty),
    isWholesaleApplied: tierPrice !== null && tierPrice.lt(cfg.baseSellingPrice),
    isPackMode: false,
  };
}

// ---------------------------------------------------------------------------
// Saran 4: Tahan Transaksi / Antrean Pembeli (Held POS Carts)
// ---------------------------------------------------------------------------

export interface HeldCartItemSnapshot {
  productId: string;
  productName: string;
  qty: number;
  notes: string;
  unitMode: CartUnitMode;
  unitLabel: string;
}

export interface HeldPosCart {
  id: string;
  label: string;
  customerName: string;
  discountInput: string;
  items: HeldCartItemSnapshot[];
  totalAmount: string;
  heldAtIso: string;
}

const HELD_CARTS_STORAGE_PREFIX = 'kasirakun_pos_held_carts_v1_';

export function createHeldCartSnapshot(params: {
  items: Array<{
    product: Product;
    qty: number;
    notes: string;
    unitMode: CartUnitMode;
  }>;
  customerName: string;
  discountInput: string;
  totalAmount: string;
  existingCount: number;
  nowIso?: string;
}): HeldPosCart {
  const nowIso = params.nowIso || new Date().toISOString();
  const cleanCustomer = params.customerName.trim();
  const label = cleanCustomer || `Antrean #${params.existingCount + 1}`;

  return {
    id: `hold-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    label,
    customerName: cleanCustomer,
    discountInput: params.discountInput,
    items: params.items.map((item) => {
      const cfg = getProductMultiUnitConfig(item.product);
      const isPack = item.unitMode === 'PACK' && cfg.enabled;
      return {
        productId: item.product.id,
        productName: item.product.name,
        qty: item.qty,
        notes: item.notes,
        unitMode: isPack ? 'PACK' : 'BASE',
        unitLabel: isPack ? cfg.secondaryUnit : cfg.baseUnit,
      };
    }),
    totalAmount: params.totalAmount,
    heldAtIso: nowIso,
  };
}

export function loadHeldCarts(tenantId: string): HeldPosCart[] {
  if (typeof window === 'undefined' || !tenantId) return [];
  try {
    const raw = window.localStorage.getItem(`${HELD_CARTS_STORAGE_PREFIX}${tenantId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is HeldPosCart =>
        Boolean(entry && typeof entry.id === 'string' && Array.isArray(entry.items))
    );
  } catch {
    return [];
  }
}

export function saveHeldCarts(tenantId: string, carts: HeldPosCart[]): void {
  if (typeof window === 'undefined' || !tenantId) return;
  try {
    const key = `${HELD_CARTS_STORAGE_PREFIX}${tenantId}`;
    if (carts.length === 0) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, JSON.stringify(carts));
    }
  } catch {
    // Ignore storage quota errors in restricted browsers
  }
}
