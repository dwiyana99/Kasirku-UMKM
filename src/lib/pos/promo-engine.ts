/**
 * KasirAkun UMKM — Pure Time-Limited & Product-Specific Promotion Engine
 *
 * Works across ALL subscription tiers (including LITE and BASIC) for every UMKM
 * vertical that supports promos/discounts (Toko Buah & Sayur, Toko Dupa & Sembahyang,
 * Bakery, Barbershop, Salon, SPA, Restoran, Kedai Kopi, Warung, Toko Retail, etc.).
 *
 * Uses Decimal.js exclusively for exact Rupiah precision (zero floating-point drift).
 */

import Decimal from 'decimal.js';
import type { Promotion } from '../../types/domain.ts';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export type PromotionScheduleStatus = 'ACTIVE' | 'SCHEDULED' | 'EXPIRED' | 'INACTIVE';

export interface PromoCartItemInput {
  productId?: string;
  qty: string;
  unitPrice: string;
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

export function formatPromotionPeriodLabel(promo: Pick<Promotion, 'startDate' | 'endDate'>): string {
  const start = promo.startDate?.trim() || '';
  const end = promo.endDate?.trim() || '';
  if (start && end) {
    if (start === end) return `Khusus ${formatIndonesianShortDate(start)}`;
    return `${formatIndonesianShortDate(start)} - ${formatIndonesianShortDate(end)}`;
  }
  if (start) return `Mulai ${formatIndonesianShortDate(start)}`;
  if (end) return `Berlaku s/d ${formatIndonesianShortDate(end)}`;
  return 'Berlaku selama promo aktif';
}

/**
 * Evaluates whether a promotion is currently active, scheduled for the future,
 * automatically expired past its endDate, or manually turned off.
 */
export function getPromotionScheduleStatus(
  promo: Pick<Promotion, 'isActive' | 'startDate' | 'endDate'>,
  nowDate?: Date | string
): PromotionScheduleStatus {
  if (!promo.isActive) return 'INACTIVE';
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
  promo: Pick<Promotion, 'isActive' | 'startDate' | 'endDate'>,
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

/**
 * Calculates exact Rupiah discount for a promotion, strictly enforcing:
 *  1) Active toggle + startDate/endDate time window
 *  2) Product-specific targeting (when applicableProductIds is non-empty)
 *  3) Minimum purchase threshold (against eligible subtotal)
 *  4) Exact Decimal.js math with ROUND_HALF_UP to integer Rupiah
 */
export function calculatePromotionDiscount(params: {
  promo: Promotion | null;
  subtotal: string;
  items: PromoCartItemInput[];
  nowDate?: Date | string;
}): string {
  const { promo, subtotal, items, nowDate } = params;
  if (!promo || !isPromotionValidNow(promo, nowDate)) return '0.0000';

  const scopedIds = promo.applicableProductIds?.filter(Boolean) ?? [];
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

  if (promo.promoType === 'FIXED' || promo.promoType === 'COMBO') {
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
  const rp = new Decimal(promo.discountValue || '0')
    .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
    .toNumber()
    .toLocaleString('id-ID');
  return `Potongan Rp${rp}`;
}
