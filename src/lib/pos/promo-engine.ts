/**
 * KasirAkun UMKM — Pure Permanent, Scheduled, BXGY & Paket Bundling Promotion Engine
 *
 * Works across ALL subscription tiers (including LITE and BASIC) for every UMKM
 * vertical that supports promos/discounts (Warung Sembako, Retail, Toko Buah,
 * Bakery, Barbershop, Salon, SPA, Restoran, Kedai Kopi, Jasa, etc.).
 *
 * Uses Decimal.js exclusively for exact Rupiah precision (zero floating-point drift).
 */

import Decimal from 'decimal.js';
import type { Promotion, PromotionType } from '../../types/domain.ts';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export type PromotionScheduleStatus = 'ACTIVE' | 'SCHEDULED' | 'EXPIRED' | 'INACTIVE';

export interface PromoCartItemInput {
  productId?: string;
  qty: string;
  unitPrice: string;
}

export interface EvaluatedPromoForCart {
  promo: Promotion;
  scheduleStatus: PromotionScheduleStatus;
  isEligible: boolean;
  discountAmount: string; // NUMERIC(19,4)
  reasonText: string;
  typeLabel: string;
  shortBadge: string;
  periodLabel: string;
}

const ID_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

/**
 * Formats a Date or YYYY-MM-DD string into a normalized YYYY-MM-DD local date key.
 */
export function normalizeDateToYmd(input?: Date | string): string {
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      return formatLocalDateYmd(parsed);
    }
  }
  return formatLocalDateYmd(input instanceof Date ? input : new Date());
}

export function formatLocalDateYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatIndonesianShortDate(ymd?: string | null): string {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd.trim())) return '';
  const [y, m, d] = ymd.trim().split('-').map(Number);
  const monthLabel = ID_MONTHS[(m ?? 1) - 1] ?? '';
  return `${d} ${monthLabel} ${y}`;
}

export function isPromotionPermanent(
  promo: Pick<Promotion, 'isPermanent' | 'startDate' | 'endDate'>
): boolean {
  if (promo.isPermanent === true) return true;
  const start = promo.startDate?.trim() || '';
  const end = promo.endDate?.trim() || '';
  return !start && !end;
}

export function formatPromotionPeriodLabel(
  promo: Pick<Promotion, 'isPermanent' | 'startDate' | 'endDate'>
): string {
  if (isPromotionPermanent(promo)) return 'Permanen (Selamanya)';
  const start = promo.startDate?.trim() || '';
  const end = promo.endDate?.trim() || '';
  if (start && end) {
    if (start === end) return `Khusus ${formatIndonesianShortDate(start)}`;
    return `${formatIndonesianShortDate(start)} - ${formatIndonesianShortDate(end)}`;
  }
  if (start) return `Mulai ${formatIndonesianShortDate(start)}`;
  if (end) return `Berlaku s/d ${formatIndonesianShortDate(end)}`;
  return 'Permanen (Selamanya)';
}

export function getPromotionTypeLabel(promoType: PromotionType): string {
  switch (promoType) {
    case 'PERCENT':
      return 'Diskon Persen (%)';
    case 'FIXED':
      return 'Potongan Nominal (Rp)';
    case 'BUY_X_GET_Y':
      return 'Beli X Gratis Y';
    case 'COMBO':
      return 'Paket Bundling';
    default:
      return 'Promo';
  }
}

/**
 * Evaluates whether a promotion is currently active, scheduled for the future,
 * automatically expired past its endDate, or manually turned off.
 * Permanent promos ignore startDate/endDate and remain ACTIVE while isActive === true.
 */
export function getPromotionScheduleStatus(
  promo: Pick<Promotion, 'isActive' | 'isPermanent' | 'startDate' | 'endDate'>,
  nowDate?: Date | string
): PromotionScheduleStatus {
  if (!promo.isActive) return 'INACTIVE';
  if (promo.isPermanent === true) return 'ACTIVE';

  const todayYmd = normalizeDateToYmd(nowDate);
  const start = promo.startDate?.trim() || '';
  const end = promo.endDate?.trim() || '';

  if (start && /^\d{4}-\d{2}-\d{2}$/.test(start) && todayYmd < start) {
    return 'SCHEDULED';
  }
  if (end && /^\d{4}-\d{2}-\d{2}$/.test(end) && todayYmd > end) {
    return 'EXPIRED';
  }
  return 'ACTIVE';
}

export function isPromotionValidNow(
  promo: Pick<Promotion, 'isActive' | 'isPermanent' | 'startDate' | 'endDate'>,
  nowDate?: Date | string
): boolean {
  return getPromotionScheduleStatus(promo, nowDate) === 'ACTIVE';
}

/**
 * Checks if a specific product is covered by the given promotion.
 * Empty/undefined applicableProductIds means the promo applies to all items.
 */
export function isProductEligibleForPromotion(
  promo: Pick<Promotion, 'applicableProductIds'>,
  productId: string
): boolean {
  const scoped = promo.applicableProductIds?.filter(Boolean) ?? [];
  if (scoped.length === 0) return true;
  return scoped.includes(productId);
}

/**
 * Returns currently valid promotions that specifically target a given product
 * (for displaying crisp discount hints on POS product cards).
 */
export function getActiveTargetedPromotionsForProduct(
  promotions: Promotion[],
  productId: string,
  nowDate?: Date | string
): Promotion[] {
  return promotions.filter((p) => {
    if (!isPromotionValidNow(p, nowDate)) return false;
    const scoped = p.applicableProductIds?.filter(Boolean) ?? [];
    return scoped.length > 0 && scoped.includes(productId);
  });
}

function formatRpSimple(val: Decimal | string): string {
  const num = new Decimal(val || '0').toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();
  return `Rp${num.toLocaleString('id-ID')}`;
}

/**
 * Computes bundle set count & regular single-set price for a COMBO (Paket Bundling) promo.
 */
function evaluateComboBundle(
  promo: Promotion,
  items: PromoCartItemInput[]
): { bundleSets: number; missingCount: number; regularBundleUnitSum: Decimal } {
  const scopedIds = Array.from(new Set(promo.applicableProductIds?.filter(Boolean) ?? []));
  if (scopedIds.length < 2) {
    return { bundleSets: 1, missingCount: 0, regularBundleUnitSum: new Decimal(0) };
  }

  let minSets = Number.POSITIVE_INFINITY;
  let missingCount = 0;
  let regularBundleUnitSum = new Decimal(0);

  for (const pid of scopedIds) {
    const matched = items.filter((item) => item.productId === pid);
    const totalQty = matched.reduce(
      (sum, item) => sum.plus(new Decimal(item.qty || '0')),
      new Decimal(0)
    );
    const setsForItem = totalQty.floor().toNumber();
    if (setsForItem <= 0) {
      missingCount += 1;
      minSets = 0;
    } else {
      minSets = Math.min(minSets, setsForItem);
      const unitPrice = matched.reduce(
        (min, item) => Decimal.min(min, new Decimal(item.unitPrice || '0')),
        new Decimal(matched[0].unitPrice || '0')
      );
      regularBundleUnitSum = regularBundleUnitSum.plus(unitPrice);
    }
  }

  const bundleSets = Number.isFinite(minSets) ? Math.max(0, minSets) : 0;
  return { bundleSets, missingCount, regularBundleUnitSum };
}

/**
 * Calculates exact Rupiah discount for a promotion, strictly enforcing:
 *  1) Active toggle + Permanent / startDate-endDate time window
 *  2) Product-specific targeting (when applicableProductIds is non-empty)
 *  3) Minimum purchase threshold (against eligible subtotal)
 *  4) Exact Decimal.js math for PERCENT, FIXED, BUY_X_GET_Y, and COMBO (Paket Bundling)
 */
export function calculatePromotionDiscount(params: {
  promo: Promotion | null;
  subtotal: string;
  items: PromoCartItemInput[];
  nowDate?: Date | string;
}): string {
  const { promo, subtotal, items, nowDate } = params;
  if (!promo || !isPromotionValidNow(promo, nowDate)) return '0.0000';

  const scopedIds = Array.from(new Set(promo.applicableProductIds?.filter(Boolean) ?? []));
  const isProductScoped = scopedIds.length > 0;

  const eligibleItems = isProductScoped
    ? items.filter((item) => Boolean(item.productId) && scopedIds.includes(item.productId!))
    : items;

  if (isProductScoped && eligibleItems.length === 0) {
    return '0.0000';
  }

  const eligibleSubtotal = isProductScoped
    ? eligibleItems.reduce(
        (sum, item) =>
          sum.plus(new Decimal(item.unitPrice || '0').times(new Decimal(item.qty || '0'))),
        new Decimal(0)
      )
    : new Decimal(subtotal || '0');

  const minBuy = new Decimal(promo.minPurchase || '0');
  if (eligibleSubtotal.lte(0) || eligibleSubtotal.lt(minBuy)) {
    return '0.0000';
  }

  if (promo.promoType === 'PERCENT') {
    const pct = Decimal.min(
      new Decimal(100),
      Decimal.max(new Decimal(0), new Decimal(promo.discountValue || '0'))
    );
    return eligibleSubtotal
      .times(pct)
      .div(100)
      .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
      .toFixed(4);
  }

  if (promo.promoType === 'FIXED') {
    return Decimal.min(
      eligibleSubtotal,
      Decimal.max(new Decimal(0), new Decimal(promo.discountValue || '0'))
    )
      .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
      .toFixed(4);
  }

  if (promo.promoType === 'COMBO') {
    const bundlePriceDec = new Decimal(promo.bundlePrice || '0');
    if (scopedIds.length >= 2) {
      const { bundleSets, regularBundleUnitSum } = evaluateComboBundle(promo, items);
      if (bundleSets <= 0) return '0.0000';
      if (bundlePriceDec.gt(0)) {
        const savingsPerSet = Decimal.max(
          new Decimal(0),
          regularBundleUnitSum.minus(bundlePriceDec)
        );
        return Decimal.min(eligibleSubtotal, savingsPerSet.times(bundleSets))
          .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
          .toFixed(4);
      }
      const fixedPerSet = Decimal.max(new Decimal(0), new Decimal(promo.discountValue || '0'));
      return Decimal.min(eligibleSubtotal, fixedPerSet.times(bundleSets))
        .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
        .toFixed(4);
    }
    return Decimal.min(
      eligibleSubtotal,
      Decimal.max(new Decimal(0), new Decimal(promo.discountValue || '0'))
    )
      .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
      .toFixed(4);
  }

  if (promo.promoType === 'BUY_X_GET_Y') {
    const buyQty = Math.max(1, promo.buyQty ?? 2);
    const getQty = Math.max(1, promo.getQty ?? 1);
    const totalQty = eligibleItems.reduce(
      (sum, item) => sum.plus(new Decimal(item.qty || '0')),
      new Decimal(0)
    );
    const groupSize = buyQty + getQty;
    const freeUnits = totalQty.div(groupSize).floor().times(getQty);
    if (freeUnits.lte(0) || eligibleItems.length === 0) return '0.0000';

    const cheapestUnit = eligibleItems.reduce(
      (min, item) => Decimal.min(min, new Decimal(item.unitPrice || '0')),
      new Decimal(eligibleItems[0].unitPrice || '0')
    );
    return Decimal.min(eligibleSubtotal, freeUnits.times(cheapestUnit))
      .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
      .toFixed(4);
  }

  return '0.0000';
}

/**
 * Evaluates all currently active promotions against the current POS cart so cashiers can
 * browse the full Promo List with live eligibility, savings, and missing-condition hints.
 */
export function evaluateAllPromotionsForCart(params: {
  promotions: Promotion[];
  subtotal: string;
  items: PromoCartItemInput[];
  nowDate?: Date | string;
}): EvaluatedPromoForCart[] {
  const { promotions, subtotal, items, nowDate } = params;
  const results: EvaluatedPromoForCart[] = [];

  for (const promo of promotions) {
    const scheduleStatus = getPromotionScheduleStatus(promo, nowDate);
    if (scheduleStatus !== 'ACTIVE') continue;

    const discountAmount = calculatePromotionDiscount({ promo, subtotal, items, nowDate });
    const discDec = new Decimal(discountAmount);
    const isEligible = discDec.gt(0);

    const scopedIds = Array.from(new Set(promo.applicableProductIds?.filter(Boolean) ?? []));
    const isProductScoped = scopedIds.length > 0;
    const eligibleItems = isProductScoped
      ? items.filter((item) => Boolean(item.productId) && scopedIds.includes(item.productId!))
      : items;
    const eligibleSubtotal = isProductScoped
      ? eligibleItems.reduce(
          (sum, item) =>
            sum.plus(new Decimal(item.unitPrice || '0').times(new Decimal(item.qty || '0'))),
          new Decimal(0)
        )
      : new Decimal(subtotal || '0');
    const minBuy = new Decimal(promo.minPurchase || '0');

    let reasonText = '';
    if (isEligible) {
      reasonText = `Siap dipakai · Hemat ${formatRpSimple(discDec)}`;
    } else if (items.length === 0) {
      reasonText = 'Tambahkan produk ke keranjang untuk menghitung potongan';
    } else if (promo.promoType === 'COMBO' && scopedIds.length >= 2) {
      const { missingCount, bundleSets } = evaluateComboBundle(promo, items);
      if (missingCount > 0) {
        reasonText = `Kurang ${missingCount} produk paket bundling di keranjang`;
      } else if (bundleSets > 0) {
        reasonText = 'Harga paket lebih tinggi/sama dari harga normal keranjang';
      } else {
        reasonText = `Lengkapi semua ${scopedIds.length} produk paket di keranjang`;
      }
    } else if (isProductScoped && eligibleItems.length === 0) {
      reasonText = `Berlaku khusus ${scopedIds.length} produk tertentu`;
    } else if (promo.promoType === 'BUY_X_GET_Y') {
      const buyQty = Math.max(1, promo.buyQty ?? 2);
      const getQty = Math.max(1, promo.getQty ?? 1);
      const needed = buyQty + getQty;
      const currentQty = eligibleItems.reduce(
        (sum, item) => sum.plus(new Decimal(item.qty || '0')),
        new Decimal(0)
      );
      const shortage = Math.max(1, Math.ceil(needed - currentQty.toNumber()));
      reasonText = `Tambah ${shortage} item lagi (minimal ${needed} pcs untuk Beli ${buyQty} Gratis ${getQty})`;
    } else if (minBuy.gt(0) && eligibleSubtotal.lt(minBuy)) {
      const shortage = minBuy.minus(eligibleSubtotal);
      reasonText = `Kurang ${formatRpSimple(shortage)} dari min. belanja ${formatRpSimple(minBuy)}`;
    } else {
      reasonText = 'Belum memenuhi syarat promo';
    }

    results.push({
      promo,
      scheduleStatus,
      isEligible,
      discountAmount,
      reasonText,
      typeLabel: getPromotionTypeLabel(promo.promoType),
      shortBadge: formatPromotionShortBadge(promo),
      periodLabel: formatPromotionPeriodLabel(promo),
    });
  }

  return results.sort((a, b) => {
    if (a.isEligible !== b.isEligible) return a.isEligible ? -1 : 1;
    const diff = new Decimal(b.discountAmount).minus(new Decimal(a.discountAmount));
    if (!diff.isZero()) return diff.gt(0) ? 1 : -1;
    return a.promo.name.localeCompare(b.promo.name);
  });
}

/**
 * Computes exact ad-hoc cashier manual discount in Rupiah from either FIXED (Rp) or PERCENT (%) mode.
 */
export function calculateManualPosDiscount(params: {
  subtotalAfterPromo: string;
  mode: 'FIXED' | 'PERCENT';
  value: string;
}): string {
  const base = Decimal.max(new Decimal(0), new Decimal(params.subtotalAfterPromo || '0'));
  const rawStr = (params.value || '').trim();
  if (!rawStr || !/^\d+(\.\d+)?$/.test(rawStr) || base.lte(0)) {
    return '0.0000';
  }
  const valDec = new Decimal(rawStr);
  if (valDec.lte(0)) return '0.0000';

  if (params.mode === 'PERCENT') {
    const clampedPct = Decimal.min(new Decimal(100), valDec);
    return base
      .times(clampedPct)
      .div(100)
      .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
      .toFixed(4);
  }
  return Decimal.min(base, valDec).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed(4);
}

/**
 * Picks the best currently-valid `autoApply` promotion for the cart
 * (highest Rupiah savings > 0). Returns null if none match.
 */
export function findBestAutoApplicablePromotion(params: {
  promotions: Promotion[];
  subtotal: string;
  items: PromoCartItemInput[];
  nowDate?: Date | string;
}): { promo: Promotion; discountAmount: string } | null {
  let best: { promo: Promotion; discountAmount: string; discDec: Decimal } | null = null;

  for (const promo of params.promotions) {
    if (!promo.autoApply) continue;
    if (!isPromotionValidNow(promo, params.nowDate)) continue;
    const discStr = calculatePromotionDiscount({
      promo,
      subtotal: params.subtotal,
      items: params.items,
      nowDate: params.nowDate,
    });
    const discDec = new Decimal(discStr);
    if (discDec.gt(0) && (!best || discDec.gt(best.discDec))) {
      best = { promo, discountAmount: discStr, discDec };
    }
  }

  return best ? { promo: best.promo, discountAmount: best.discountAmount } : null;
}

export function formatPromotionShortBadge(promo: Promotion): string {
  if (promo.promoType === 'PERCENT') {
    const pct = new Decimal(promo.discountValue || '0').toDecimalPlaces(0).toString();
    return `Diskon ${pct}%`;
  }
  if (promo.promoType === 'BUY_X_GET_Y') {
    return `Beli ${promo.buyQty ?? 2} Gratis ${promo.getQty ?? 1}`;
  }
  if (promo.promoType === 'COMBO') {
    const bp = new Decimal(promo.bundlePrice || '0');
    if (bp.gt(0)) {
      return `Paket ${formatRpSimple(bp)}`;
    }
    return `Bundling -${formatRpSimple(promo.discountValue || '0')}`;
  }
  return `Potongan ${formatRpSimple(promo.discountValue || '0')}`;
}
