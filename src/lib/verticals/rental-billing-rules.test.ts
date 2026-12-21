import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyPaymentTiming,
  computeOptionalLateFee,
  normalizeOptionalDeposit,
} from './rental-billing-rules';

test('classifyPaymentTiming differentiates early payment vs overdue payment using color & label only', () => {
  // Case 1: Due Feb 1, paid early on Jan 30 (2 days before due)
  const early = classifyPaymentTiming('2026-02-01', '2026-01-30');
  assert.equal(early.state, 'DUE_SOON');
  assert.equal(early.overdueDays, 0);
  assert.equal(early.earlyDays, 2);
  assert.ok(early.buttonClass.includes('amber'));
  assert.ok(early.buttonLabel.includes('H-2'));

  // Case 2: Due Feb 1, paid well ahead on Jan 20 (12 days early)
  const wellEarly = classifyPaymentTiming('2026-02-01', '2026-01-20');
  assert.equal(wellEarly.state, 'EARLY_NORMAL');
  assert.equal(wellEarly.earlyDays, 12);
  assert.ok(wellEarly.buttonClass.includes('emerald'));
  assert.ok(wellEarly.buttonLabel.includes('Lebih Awal'));

  // Case 3: Due Feb 1, paid late on Feb 2 (1 day overdue)
  const late = classifyPaymentTiming('2026-02-01', '2026-02-02');
  assert.equal(late.state, 'OVERDUE');
  assert.equal(late.overdueDays, 1);
  assert.ok(late.buttonClass.includes('rose'));
  assert.ok(late.buttonLabel.includes('Telat 1 hr'));

  // Case 4: Due today
  const today = classifyPaymentTiming('2026-02-01', '2026-02-01');
  assert.equal(today.state, 'DUE_TODAY');
  assert.equal(today.overdueDays, 0);
});

test('normalizeOptionalDeposit treats blank, null, or negative values as 0 (strictly optional)', () => {
  assert.equal(normalizeOptionalDeposit(''), 0);
  assert.equal(normalizeOptionalDeposit(null), 0);
  assert.equal(normalizeOptionalDeposit(undefined), 0);
  assert.equal(normalizeOptionalDeposit('-50000'), 0);
  assert.equal(normalizeOptionalDeposit('500000'), 500000);
});

test('computeOptionalLateFee returns 0 unless manager explicitly enables late fee', () => {
  assert.equal(
    computeOptionalLateFee({ applyLateFee: false, overdueDays: 5, feePerDay: 25000 }),
    0
  );
  assert.equal(
    computeOptionalLateFee({ applyLateFee: true, overdueDays: 3, feePerDay: 25000 }),
    75000
  );
  assert.equal(
    computeOptionalLateFee({
      applyLateFee: true,
      overdueDays: 3,
      feePerDay: 25000,
      manualOverrideFee: 50000,
    }),
    50000
  );
});
