import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeMaintenanceExpiryIso,
  evaluateMaintenanceStatus,
  getMaintenancePlanOption,
  isPubliclyPurchasableBillingCycle,
  LIFETIME_MAINTENANCE_BENEFITS,
  LIFETIME_MAINTENANCE_PLANS,
  sanitizeCustomMenuSlug,
} from './lifetime-maintenance.ts';

test('LIFETIME_MAINTENANCE_PLANS enforce exact Rp 20rb / Rp 100rb / Rp 175rb pricing and durations', () => {
  assert.equal(LIFETIME_MAINTENANCE_PLANS.length, 3);
  assert.equal(getMaintenancePlanOption('MONTHLY').price, 20_000);
  assert.equal(getMaintenancePlanOption('MONTHLY').durationDays, 30);
  assert.equal(getMaintenancePlanOption('SEMIANNUAL').price, 100_000);
  assert.equal(getMaintenancePlanOption('SEMIANNUAL').durationDays, 180);
  assert.equal(getMaintenancePlanOption('ANNUAL').price, 175_000);
  assert.equal(getMaintenancePlanOption('ANNUAL').durationDays, 365);
  assert.ok(LIFETIME_MAINTENANCE_BENEFITS.length >= 4);
});

test('computeMaintenanceExpiryIso extends from existing expiry when still active and evaluates status cleanly', () => {
  const t0 = Date.parse('2026-01-01T00:00:00.000Z');
  const first = computeMaintenanceExpiryIso('MONTHLY', null, t0);
  assert.equal(first.amount, 20_000);
  assert.equal(first.expiresAt, '2026-01-31T00:00:00.000Z');

  // Extending mid-cycle stacks on top of existing expiry date
  const tMid = Date.parse('2026-01-16T00:00:00.000Z');
  const extended = computeMaintenanceExpiryIso('SEMIANNUAL', first.expiresAt, tMid);
  assert.equal(extended.amount, 100_000);
  assert.equal(Date.parse(extended.expiresAt), Date.parse(first.expiresAt) + 180 * 86_400_000);

  const activeEval = evaluateMaintenanceStatus(
    {
      customerId: 'c1',
      tenantId: 't1',
      planCode: 'SEMIANNUAL',
      status: 'ACTIVE',
      startedAt: extended.startedAt,
      expiresAt: extended.expiresAt,
      lastPaidAmount: 100_000,
      updatedBy: 'master@kasirakun.id',
      updatedAt: extended.startedAt,
    },
    tMid,
  );
  assert.equal(activeEval.isActive, true);
  assert.equal(activeEval.effectiveStatus, 'ACTIVE');
  assert.equal(activeEval.daysRemaining, 195);

  // Expired after expiresAt
  const expiredEval = evaluateMaintenanceStatus(
    {
      customerId: 'c1',
      tenantId: 't1',
      planCode: 'MONTHLY',
      status: 'ACTIVE',
      startedAt: first.startedAt,
      expiresAt: first.expiresAt,
      lastPaidAmount: 20_000,
      updatedBy: 'master@kasirakun.id',
      updatedAt: first.startedAt,
    },
    Date.parse('2026-02-02T00:00:00.000Z'),
  );
  assert.equal(expiredEval.isActive, false);
  assert.equal(expiredEval.effectiveStatus, 'EXPIRED');
});

test('isPubliclyPurchasableBillingCycle blocks LIFETIME from self-service purchase', () => {
  assert.equal(isPubliclyPurchasableBillingCycle('MONTHLY'), true);
  assert.equal(isPubliclyPurchasableBillingCycle('ANNUAL'), true);
  assert.equal(isPubliclyPurchasableBillingCycle('LIFETIME'), false);
  assert.equal(sanitizeCustomMenuSlug('Rekap Komisi Sales #1!'), 'rekap-komisi-sales-1');
});
