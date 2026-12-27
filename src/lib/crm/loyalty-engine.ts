/**
 * KasirAkun UMKM — Program Poin Member & Tukar Poin Kasir (Pure Decimal.js Engine)
 * Berlaku umum untuk seluruh 25 jenis UMKM.
 */

import Decimal from 'decimal.js';
import type {
  CrmCustomer,
  LoyaltyLedgerEntry,
  LoyaltyProgramConfig,
} from '../../types/domain.ts';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export const DEFAULT_LOYALTY_CONFIG: LoyaltyProgramConfig = {
  enabled: true,
  earnPerRupiah: '10000',
  pointValueRupiah: '100',
  minRedeemPoints: 10,
  maxRedeemPercent: 50,
};

export function resolveLoyaltyConfig(
  config?: Partial<LoyaltyProgramConfig> | null
): LoyaltyProgramConfig {
  const earnPer = Number(config?.earnPerRupiah ?? DEFAULT_LOYALTY_CONFIG.earnPerRupiah);
  const pointVal = Number(config?.pointValueRupiah ?? DEFAULT_LOYALTY_CONFIG.pointValueRupiah);
  const minPts = Number(config?.minRedeemPoints ?? DEFAULT_LOYALTY_CONFIG.minRedeemPoints);
  const maxPct = Number(config?.maxRedeemPercent ?? DEFAULT_LOYALTY_CONFIG.maxRedeemPercent);

  return {
    enabled: config?.enabled ?? DEFAULT_LOYALTY_CONFIG.enabled,
    earnPerRupiah: Number.isFinite(earnPer) && earnPer > 0 ? String(Math.round(earnPer)) : '10000',
    pointValueRupiah:
      Number.isFinite(pointVal) && pointVal > 0 ? String(Math.round(pointVal)) : '100',
    minRedeemPoints: Number.isFinite(minPts) && minPts >= 1 ? Math.round(minPts) : 10,
    maxRedeemPercent:
      Number.isFinite(maxPct) && maxPct > 0 ? Math.min(100, Math.round(maxPct)) : 50,
  };
}

/**
 * Menghitung jumlah poin baru yang diperoleh pelanggan dari total pembayaran bersih.
 */
export function calculateEarnedLoyaltyPoints(
  netPaidAmount: string | number | Decimal,
  config?: Partial<LoyaltyProgramConfig> | null
): number {
  const cfg = resolveLoyaltyConfig(config);
  if (!cfg.enabled) return 0;

  const netDec =
    netPaidAmount instanceof Decimal
      ? netPaidAmount
      : new Decimal(String(netPaidAmount || '0').replace(/[^\d.-]/g, '') || '0');
  if (netDec.lte(0)) return 0;

  const earnUnit = new Decimal(cfg.earnPerRupiah);
  if (earnUnit.lte(0)) return 0;

  return netDec.div(earnUnit).floor().toNumber();
}

export interface LoyaltyRedemptionResult {
  canRedeem: boolean;
  reason?: string;
  availablePoints: number;
  maxRedeemablePoints: number;
  pointsUsed: number;
  discountAmount: string; // NUMERIC(19,4)
  remainingPoints: number;
}

/**
 * Menghitung batas penukaran poin member dan nilai diskon Rupiah yang aman
 * (tidak melebihi saldo poin, minimal tukar, dan batas % maksimal tagihan).
 */
export function calculateLoyaltyRedemption(params: {
  availablePoints: number;
  requestedPoints?: number | null;
  subtotal: string | number | Decimal;
  existingDiscount?: string | number | Decimal;
  config?: Partial<LoyaltyProgramConfig> | null;
}): LoyaltyRedemptionResult {
  const cfg = resolveLoyaltyConfig(params.config);
  const available = Math.max(0, Math.floor(Number(params.availablePoints) || 0));

  const baseZero: LoyaltyRedemptionResult = {
    canRedeem: false,
    availablePoints: available,
    maxRedeemablePoints: 0,
    pointsUsed: 0,
    discountAmount: '0.0000',
    remainingPoints: available,
  };

  if (!cfg.enabled) {
    return { ...baseZero, reason: 'Program poin member sedang nonaktif.' };
  }

  const subtotalDec =
    params.subtotal instanceof Decimal
      ? params.subtotal
      : new Decimal(String(params.subtotal || '0').replace(/[^\d.-]/g, '') || '0');
  const existingDiscDec =
    params.existingDiscount instanceof Decimal
      ? params.existingDiscount
      : new Decimal(String(params.existingDiscount || '0').replace(/[^\d.-]/g, '') || '0');

  const remainingBillable = Decimal.max(0, subtotalDec.minus(existingDiscDec));
  if (remainingBillable.lte(0)) {
    return { ...baseZero, reason: 'Tagihan sudah Rp0.' };
  }

  if (available < cfg.minRedeemPoints) {
    return {
      ...baseZero,
      reason: `Minimal penukaran ${cfg.minRedeemPoints} poin (saldo saat ini ${available} poin).`,
    };
  }

  const pointValue = new Decimal(cfg.pointValueRupiah);
  const maxDiscountByPct = subtotalDec
    .times(new Decimal(cfg.maxRedeemPercent))
    .div(100)
    .toDecimalPlaces(0, Decimal.ROUND_FLOOR);
  const maxAllowedRupiah = Decimal.min(remainingBillable, maxDiscountByPct);
  const maxPointsByBill = maxAllowedRupiah.div(pointValue).floor().toNumber();
  const maxRedeemablePoints = Math.min(available, Math.max(0, maxPointsByBill));

  if (maxRedeemablePoints < cfg.minRedeemPoints) {
    return {
      ...baseZero,
      maxRedeemablePoints,
      reason: `Nilai transaksi belum cukup untuk minimal tukar ${cfg.minRedeemPoints} poin (maks ${cfg.maxRedeemPercent}% subtotal).`,
    };
  }

  const desired =
    params.requestedPoints === undefined || params.requestedPoints === null
      ? maxRedeemablePoints
      : Math.floor(Number(params.requestedPoints) || 0);

  if (desired <= 0) {
    return {
      canRedeem: true,
      availablePoints: available,
      maxRedeemablePoints,
      pointsUsed: 0,
      discountAmount: '0.0000',
      remainingPoints: available,
    };
  }

  const clampedPoints = Math.min(maxRedeemablePoints, Math.max(0, desired));
  if (clampedPoints < cfg.minRedeemPoints) {
    return {
      ...baseZero,
      canRedeem: true,
      maxRedeemablePoints,
      reason: `Minimal penukaran adalah ${cfg.minRedeemPoints} poin.`,
    };
  }

  const discountDec = new Decimal(clampedPoints).times(pointValue).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);

  return {
    canRedeem: true,
    availablePoints: available,
    maxRedeemablePoints,
    pointsUsed: clampedPoints,
    discountAmount: discountDec.toFixed(4),
    remainingPoints: available - clampedPoints,
  };
}

/**
 * Memperbarui saldo poin & riwayat buku besar poin pelanggan setelah transaksi lunas.
 */
export function applyCustomerLoyaltyMutation(params: {
  customer: CrmCustomer;
  pointsRedeemed: number;
  loyaltyDiscountAmount: string;
  pointsEarned: number;
  orderNumber: string;
  createdAtIso: string;
}): CrmCustomer {
  const { customer, orderNumber, createdAtIso } = params;
  const redeemed = Math.max(0, Math.floor(params.pointsRedeemed || 0));
  const earned = Math.max(0, Math.floor(params.pointsEarned || 0));

  let runningBalance = Math.max(0, Math.floor(customer.loyaltyPoints || 0));
  const nextEntries: LoyaltyLedgerEntry[] = [];

  if (redeemed > 0) {
    const actualRedeemed = Math.min(runningBalance, redeemed);
    runningBalance -= actualRedeemed;
    nextEntries.push({
      id: `loy-red-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: 'REDEEM',
      pointsDelta: -actualRedeemed,
      balanceAfter: runningBalance,
      discountValue: new Decimal(params.loyaltyDiscountAmount || '0').toFixed(4),
      orderNumber,
      note: `Tukar ${actualRedeemed} poin pada transaksi ${orderNumber}`,
      createdAt: createdAtIso,
    });
  }

  if (earned > 0) {
    runningBalance += earned;
    nextEntries.push({
      id: `loy-earn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: 'EARN',
      pointsDelta: earned,
      balanceAfter: runningBalance,
      orderNumber,
      note: `Bonus ${earned} poin dari belanja ${orderNumber}`,
      createdAt: createdAtIso,
    });
  }

  if (nextEntries.length === 0) return customer;

  return {
    ...customer,
    loyaltyPoints: runningBalance,
    loyaltyHistory: [...nextEntries.reverse(), ...(customer.loyaltyHistory ?? [])].slice(0, 50),
  };
}
