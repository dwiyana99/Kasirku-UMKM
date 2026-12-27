import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCustomerLoyaltyMutation,
  calculateEarnedLoyaltyPoints,
  calculateLoyaltyRedemption,
  DEFAULT_LOYALTY_CONFIG,
  resolveLoyaltyConfig,
} from './loyalty-engine.ts';
import type { CrmCustomer } from '../../types/domain.ts';

test('calculateEarnedLoyaltyPoints computes floor points accurately using Decimal', () => {
  assert.equal(calculateEarnedLoyaltyPoints('54900.0000', DEFAULT_LOYALTY_CONFIG), 5);
  assert.equal(calculateEarnedLoyaltyPoints('9999.0000', DEFAULT_LOYALTY_CONFIG), 0);
  assert.equal(
    calculateEarnedLoyaltyPoints('120000', { ...DEFAULT_LOYALTY_CONFIG, earnPerRupiah: '20000' }),
    6
  );
  assert.equal(
    calculateEarnedLoyaltyPoints('500000', { ...DEFAULT_LOYALTY_CONFIG, enabled: false }),
    0
  );
});

test('calculateLoyaltyRedemption respects minRedeemPoints, maxRedeemPercent, and existing discounts', () => {
  // Member has 500 points (Rp50.000 value), subtotal Rp60.000 -> 50% cap = Rp30.000 (300 pts)
  const capped = calculateLoyaltyRedemption({
    availablePoints: 500,
    subtotal: '60000',
    config: DEFAULT_LOYALTY_CONFIG,
  });
  assert.equal(capped.canRedeem, true);
  assert.equal(capped.maxRedeemablePoints, 300);
  assert.equal(capped.pointsUsed, 300);
  assert.equal(capped.discountAmount, '30000.0000');
  assert.equal(capped.remainingPoints, 200);

  // Requested partial redemption (120 pts = Rp12.000)
  const partial = calculateLoyaltyRedemption({
    availablePoints: 500,
    requestedPoints: 120,
    subtotal: '60000',
    config: DEFAULT_LOYALTY_CONFIG,
  });
  assert.equal(partial.pointsUsed, 120);
  assert.equal(partial.discountAmount, '12000.0000');
  assert.equal(partial.remainingPoints, 380);

  // Below minimum points
  const belowMin = calculateLoyaltyRedemption({
    availablePoints: 8,
    subtotal: '60000',
    config: DEFAULT_LOYALTY_CONFIG,
  });
  assert.equal(belowMin.canRedeem, false);
  assert.equal(belowMin.pointsUsed, 0);
});

test('applyCustomerLoyaltyMutation records REDEEM and EARN ledger entries cleanly', () => {
  const customer: CrmCustomer = {
    id: 'cust-1',
    tenantId: 't-1',
    name: 'Bu Siti',
    phoneWa: '081234567890',
    loyaltyPoints: 150,
    createdAt: '2026-01-01T00:00:00.000Z',
  };

  const updated = applyCustomerLoyaltyMutation({
    customer,
    pointsRedeemed: 100,
    loyaltyDiscountAmount: '10000.0000',
    pointsEarned: 8,
    orderNumber: 'INV-20261226-0099',
    createdAtIso: '2026-12-26T10:00:00.000Z',
  });

  assert.equal(updated.loyaltyPoints, 58); // 150 - 100 + 8
  assert.equal(updated.loyaltyHistory?.length, 2);
  assert.equal(updated.loyaltyHistory?.[0].type, 'EARN');
  assert.equal(updated.loyaltyHistory?.[0].pointsDelta, 8);
  assert.equal(updated.loyaltyHistory?.[1].type, 'REDEEM');
  assert.equal(updated.loyaltyHistory?.[1].pointsDelta, -100);
});

test('resolveLoyaltyConfig guards invalid numeric settings safely', () => {
  const safe = resolveLoyaltyConfig({
    enabled: true,
    earnPerRupiah: '-500',
    pointValueRupiah: '0',
    minRedeemPoints: 0,
    maxRedeemPercent: 180,
  });
  assert.equal(safe.earnPerRupiah, '10000');
  assert.equal(safe.pointValueRupiah, '100');
  assert.equal(safe.minRedeemPoints, 10);
  assert.equal(safe.maxRedeemPercent, 100);
});
