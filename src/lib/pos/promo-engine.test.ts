import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculatePromotionDiscount,
  findBestAutoApplicablePromotion,
  formatPromotionPeriodLabel,
  getActiveTargetedPromotionsForProduct,
  getPromotionScheduleStatus,
  isPromotionValidNow,
} from './promo-engine.ts';
import type { Promotion } from '../../types/domain.ts';

const basePromo: Promotion = {
  id: 'promo-1',
  tenantId: 't1',
  code: 'BUAH15',
  name: 'Promo Buah Akhir Pekan',
  promoType: 'PERCENT',
  discountValue: '15.0000',
  minPurchase: '0.0000',
  applicableProductIds: ['prod-mangga', 'prod-jeruk'],
  startDate: '2026-12-20',
  endDate: '2026-12-25',
  autoApply: true,
  isActive: true,
  createdAt: '2026-12-19T08:00:00.000Z',
};

test('getPromotionScheduleStatus distinguishes ACTIVE, SCHEDULED, EXPIRED, and INACTIVE', () => {
  assert.equal(getPromotionScheduleStatus(basePromo, '2026-12-19'), 'SCHEDULED');
  assert.equal(getPromotionScheduleStatus(basePromo, '2026-12-20'), 'ACTIVE');
  assert.equal(getPromotionScheduleStatus(basePromo, '2026-12-25'), 'ACTIVE');
  assert.equal(getPromotionScheduleStatus(basePromo, '2026-12-26'), 'EXPIRED');
  assert.equal(
    getPromotionScheduleStatus({ ...basePromo, isActive: false }, '2026-12-22'),
    'INACTIVE'
  );
  assert.equal(isPromotionValidNow(basePromo, '2026-12-22'), true);
  assert.equal(isPromotionValidNow(basePromo, '2026-12-26'), false);
});

test('Product-specific PERCENT promo applies ONLY to targeted items and ignores non-eligible items', () => {
  const disc = calculatePromotionDiscount({
    promo: basePromo,
    subtotal: '100000.0000',
    nowDate: '2026-12-22',
    items: [
      { productId: 'prod-mangga', qty: '1.5', unitPrice: '28000.0000' }, // 42.000 eligible
      { productId: 'prod-bayam', qty: '4', unitPrice: '5000.0000' }, // 20.000 NOT eligible
    ],
  });
  // 15% of 42.000 = 6.300
  assert.equal(disc, '6300.0000');
});

test('Product-specific promo returns 0 when cart contains none of the targeted products', () => {
  const disc = calculatePromotionDiscount({
    promo: basePromo,
    subtotal: '50000.0000',
    nowDate: '2026-12-22',
    items: [{ productId: 'prod-bayam', qty: '10', unitPrice: '5000.0000' }],
  });
  assert.equal(disc, '0.0000');
});

test('Expired or scheduled promo always returns 0 discount even if isActive is true', () => {
  const expiredDisc = calculatePromotionDiscount({
    promo: basePromo,
    subtotal: '56000.0000',
    nowDate: '2026-12-26',
    items: [{ productId: 'prod-mangga', qty: '2', unitPrice: '28000.0000' }],
  });
  const futureDisc = calculatePromotionDiscount({
    promo: basePromo,
    subtotal: '56000.0000',
    nowDate: '2026-12-18',
    items: [{ productId: 'prod-mangga', qty: '2', unitPrice: '28000.0000' }],
  });
  assert.equal(expiredDisc, '0.0000');
  assert.equal(futureDisc, '0.0000');
});

test('Product-specific FIXED promo checks minPurchase strictly on eligible items subtotal', () => {
  const fixedPromo: Promotion = {
    ...basePromo,
    id: 'promo-dupa-fixed',
    code: 'ALTAR15RB',
    promoType: 'FIXED',
    discountValue: '15000.0000',
    minPurchase: '100000.0000',
    applicableProductIds: ['prod-bokor'],
  };
  // Total cart = 120.000, but bokor eligible subtotal is only 80.000 -> does not meet 100.000 min
  const belowMin = calculatePromotionDiscount({
    promo: fixedPromo,
    subtotal: '120000.0000',
    nowDate: '2026-12-22',
    items: [
      { productId: 'prod-bokor', qty: '1', unitPrice: '80000.0000' },
      { productId: 'prod-dupa', qty: '2', unitPrice: '20000.0000' },
    ],
  });
  assert.equal(belowMin, '0.0000');

  const meetsMin = calculatePromotionDiscount({
    promo: fixedPromo,
    subtotal: '145000.0000',
    nowDate: '2026-12-22',
    items: [{ productId: 'prod-bokor', qty: '1', unitPrice: '145000.0000' }],
  });
  assert.equal(meetsMin, '15000.0000');
});

test('findBestAutoApplicablePromotion picks highest active auto-apply promo and skips manual/expired ones', () => {
  const smallAuto: Promotion = {
    ...basePromo,
    id: 'p-small',
    discountValue: '5.0000',
    autoApply: true,
  };
  const bigAuto: Promotion = {
    ...basePromo,
    id: 'p-big',
    discountValue: '20.0000',
    autoApply: true,
  };
  const hugeManual: Promotion = {
    ...basePromo,
    id: 'p-manual',
    discountValue: '50.0000',
    autoApply: false,
  };
  const expiredAuto: Promotion = {
    ...basePromo,
    id: 'p-expired',
    discountValue: '40.0000',
    endDate: '2026-12-20',
    autoApply: true,
  };

  const best = findBestAutoApplicablePromotion({
    promotions: [smallAuto, bigAuto, hugeManual, expiredAuto],
    subtotal: '100000.0000',
    nowDate: '2026-12-22',
    items: [{ productId: 'prod-mangga', qty: '2', unitPrice: '50000.0000' }],
  });

  assert.ok(best);
  assert.equal(best.promo.id, 'p-big');
  assert.equal(best.discountAmount, '20000.0000');
});

test('getActiveTargetedPromotionsForProduct & formatPromotionPeriodLabel return crisp UI strings', () => {
  const targeted = getActiveTargetedPromotionsForProduct([basePromo], 'prod-mangga', '2026-12-22');
  assert.equal(targeted.length, 1);
  assert.equal(getActiveTargetedPromotionsForProduct([basePromo], 'prod-bayam', '2026-12-22').length, 0);
  assert.equal(formatPromotionPeriodLabel(basePromo), '20 Des 2026 - 25 Des 2026');
  assert.equal(
    formatPromotionPeriodLabel({ startDate: '2026-12-22', endDate: '2026-12-22' }),
    'Khusus 22 Des 2026'
  );
  assert.equal(formatPromotionPeriodLabel({}), 'Berlaku selama promo aktif');
});
