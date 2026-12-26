import test from 'node:test';
import assert from 'node:assert/strict';
import Decimal from 'decimal.js';
import {
  calculateManualPosDiscount,
  calculatePromotionDiscount,
  evaluateAllPromotionsForCart,
  findBestAutoApplicablePromotion,
  formatPromotionPeriodLabel,
  formatPromotionShortBadge,
  getActiveTargetedPromotionsForProduct,
  getPromotionScheduleStatus,
  isPromotionPermanent,
  isPromotionValidNow,
} from './promo-engine.ts';
import { processOrderCheckout } from './checkout-service.ts';
import { createInitialWorkspaces } from '../../data/seedData.ts';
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

test('getPromotionScheduleStatus distinguishes ACTIVE, SCHEDULED, EXPIRED, INACTIVE, and PERMANENT', () => {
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

  const permanentPromo: Promotion = {
    ...basePromo,
    id: 'promo-perm',
    isPermanent: true,
    startDate: undefined,
    endDate: undefined,
  };
  assert.equal(isPromotionPermanent(permanentPromo), true);
  assert.equal(getPromotionScheduleStatus(permanentPromo, '2035-01-01'), 'ACTIVE');
  assert.equal(formatPromotionPeriodLabel(permanentPromo), 'Permanen (Selamanya)');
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

test('BUY_X_GET_Y (Beli 2 Gratis 1) calculates exact free units for permanent promo', () => {
  const bxgyPromo: Promotion = {
    id: 'promo-b2g1',
    tenantId: 't1',
    code: 'B2G1MIE',
    name: 'Beli 2 Gratis 1 Mie Instan',
    promoType: 'BUY_X_GET_Y',
    discountValue: '0.0000',
    minPurchase: '0.0000',
    buyQty: 2,
    getQty: 1,
    applicableProductIds: ['prod-mie'],
    isPermanent: true,
    autoApply: true,
    isActive: true,
    createdAt: '2026-12-25T00:00:00.000Z',
  };

  // Only 2 pcs -> needs 3 pcs (2 paid + 1 free)
  assert.equal(
    calculatePromotionDiscount({
      promo: bxgyPromo,
      subtotal: '7000.0000',
      items: [{ productId: 'prod-mie', qty: '2', unitPrice: '3500.0000' }],
    }),
    '0.0000'
  );
  // 3 pcs -> 1 pc free = Rp3.500
  assert.equal(
    calculatePromotionDiscount({
      promo: bxgyPromo,
      subtotal: '10500.0000',
      items: [{ productId: 'prod-mie', qty: '3', unitPrice: '3500.0000' }],
    }),
    '3500.0000'
  );
  // 6 pcs -> 2 pcs free = Rp7.000
  assert.equal(
    calculatePromotionDiscount({
      promo: bxgyPromo,
      subtotal: '21000.0000',
      items: [{ productId: 'prod-mie', qty: '6', unitPrice: '3500.0000' }],
    }),
    '7000.0000'
  );
});

test('COMBO Paket Bundling computes exact savings only when ALL bundle products are in cart', () => {
  const bundlePromo: Promotion = {
    id: 'promo-bundle',
    tenantId: 't1',
    code: 'PAKETSEMBAKO',
    name: 'Paket Hemat Minyak + Gula',
    promoType: 'COMBO',
    discountValue: '4000.0000',
    bundlePrice: '32000.0000', // Normal: 19.000 + 17.000 = 36.000 -> Hemat 4.000 / paket
    minPurchase: '0.0000',
    applicableProductIds: ['prod-minyak', 'prod-gula'],
    isPermanent: true,
    autoApply: true,
    isActive: true,
    createdAt: '2026-12-25T00:00:00.000Z',
  };

  // Missing gula -> 0
  assert.equal(
    calculatePromotionDiscount({
      promo: bundlePromo,
      subtotal: '19000.0000',
      items: [{ productId: 'prod-minyak', qty: '1', unitPrice: '19000.0000' }],
    }),
    '0.0000'
  );

  // 1 full bundle set -> hemat Rp4.000
  assert.equal(
    calculatePromotionDiscount({
      promo: bundlePromo,
      subtotal: '36000.0000',
      items: [
        { productId: 'prod-minyak', qty: '1', unitPrice: '19000.0000' },
        { productId: 'prod-gula', qty: '1', unitPrice: '17000.0000' },
      ],
    }),
    '4000.0000'
  );

  // 2 minyak + 3 gula -> 2 complete bundle sets -> hemat Rp8.000
  assert.equal(
    calculatePromotionDiscount({
      promo: bundlePromo,
      subtotal: '89000.0000',
      items: [
        { productId: 'prod-minyak', qty: '2', unitPrice: '19000.0000' },
        { productId: 'prod-gula', qty: '3', unitPrice: '17000.0000' },
      ],
    }),
    '8000.0000'
  );

  assert.equal(formatPromotionShortBadge(bundlePromo), 'Paket Rp32.000');
});

test('evaluateAllPromotionsForCart ranks eligible promos first and provides missing-item hints', () => {
  const bundlePromo: Promotion = {
    id: 'p-combo',
    tenantId: 't1',
    code: 'BUNDLE1',
    name: 'Paket Kopi + Roti',
    promoType: 'COMBO',
    discountValue: '5000.0000',
    bundlePrice: '25000.0000',
    minPurchase: '0.0000',
    applicableProductIds: ['p-kopi', 'p-roti'],
    isPermanent: true,
    autoApply: true,
    isActive: true,
    createdAt: '2026-12-25T00:00:00.000Z',
  };
  const pctPromo: Promotion = {
    id: 'p-pct',
    tenantId: 't1',
    code: 'HEMAT10',
    name: 'Diskon 10% Semua Menu',
    promoType: 'PERCENT',
    discountValue: '10.0000',
    minPurchase: '0.0000',
    isPermanent: true,
    autoApply: false,
    isActive: true,
    createdAt: '2026-12-25T00:00:00.000Z',
  };

  const evaluated = evaluateAllPromotionsForCart({
    promotions: [bundlePromo, pctPromo],
    subtotal: '20000.0000',
    items: [{ productId: 'p-kopi', qty: '1', unitPrice: '20000.0000' }],
  });

  assert.equal(evaluated.length, 2);
  assert.equal(evaluated[0].promo.id, 'p-pct');
  assert.equal(evaluated[0].isEligible, true);
  assert.equal(evaluated[0].discountAmount, '2000.0000');
  assert.equal(evaluated[1].promo.id, 'p-combo');
  assert.equal(evaluated[1].isEligible, false);
  assert.match(evaluated[1].reasonText, /Kurang 1 produk paket bundling/i);
});

test('calculateManualPosDiscount computes exact FIXED Rp and PERCENT % ad-hoc cashier discounts', () => {
  assert.equal(
    calculateManualPosDiscount({
      subtotalAfterPromo: '50000.0000',
      mode: 'PERCENT',
      value: '10',
    }),
    '5000.0000'
  );
  assert.equal(
    calculateManualPosDiscount({
      subtotalAfterPromo: '50000.0000',
      mode: 'FIXED',
      value: '7500',
    }),
    '7500.0000'
  );
  // Clamps to subtotalAfterPromo
  assert.equal(
    calculateManualPosDiscount({
      subtotalAfterPromo: '12000.0000',
      mode: 'FIXED',
      value: '50000',
    }),
    '12000.0000'
  );
});

test('processOrderCheckout with PAY_LATER records UNPAID Kasbon and balanced Dr 1104 Piutang journal', () => {
  const workspaces = createInitialWorkspaces();
  const warungWs = workspaces.find((w) => w.tenant.vertical === 'WARUNG_SEMBAKO');
  assert.ok(warungWs, 'Warung Sembako demo workspace must exist');
  const firstProduct = warungWs.products.find((p) => Number(p.stockQty) >= 2 && p.itemType !== 'RAW_MATERIAL');
  assert.ok(firstProduct, 'Sellable product with stock must exist');

  const res = processOrderCheckout({
    tenant: warungWs.tenant,
    products: warungWs.products,
    recipes: warungWs.recipes,
    accounts: warungWs.accounts,
    cart: [{ productId: firstProduct.id, qty: 2 }],
    orderSource: 'POS_CASHIER',
    paymentMethod: 'PAY_LATER',
    customerName: 'Pak Budi Tetangga',
    journalSeqStart: 100,
  });

  assert.equal(res.order.paymentStatus, 'UNPAID');
  assert.equal(res.payment?.paymentMethod, 'PAY_LATER');
  assert.equal(res.payment?.amountPaid, '0.0000');
  assert.equal(res.payment?.mdrFee, '0.0000');
  assert.equal(res.payment?.paidAt, null);

  // Verify double-entry journal balances and debits 1104 (Piutang Usaha / Kasbon)
  assert.ok(res.newJournalEntries.length >= 1);
  const saleEntry = res.newJournalEntries[0];
  const debit1104 = saleEntry.lines.find((l) => l.accountCodeSnapshot === '1104' && new Decimal(l.debit).gt(0));
  assert.ok(debit1104, 'PAY_LATER must debit account 1104 (Piutang Usaha)');
  assert.equal(debit1104.debit, res.order.grandTotal);

  for (const je of res.newJournalEntries) {
    const sumDr = je.lines.reduce((acc, l) => acc.plus(new Decimal(l.debit)), new Decimal(0));
    const sumCr = je.lines.reduce((acc, l) => acc.plus(new Decimal(l.credit)), new Decimal(0));
    assert.equal(sumDr.toFixed(4), sumCr.toFixed(4), `Journal ${je.entryNumber} must be balanced`);
  }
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
  assert.equal(formatPromotionPeriodLabel({}), 'Permanen (Selamanya)');
});
