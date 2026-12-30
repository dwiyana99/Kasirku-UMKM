import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MOTION_DURATION,
  STAGGER_MAX_DELAY_SEC,
  STAGGER_STEP_SEC,
  computeStaggerDelaySec,
  formatIndonesianNumberCompact,
  getAsymmetricTransition,
  resolveMotionVariant,
  tokenizeRollingDisplay,
} from './motion-system';

test('enter durations stay within 150-250ms and exit is strictly faster than enter', () => {
  assert.ok(MOTION_DURATION.enter >= 0.15 && MOTION_DURATION.enter <= 0.25);
  assert.ok(MOTION_DURATION.sheetEnter >= 0.15 && MOTION_DURATION.sheetEnter <= 0.25);
  assert.ok(MOTION_DURATION.exit < MOTION_DURATION.enter);
  assert.ok(MOTION_DURATION.fastExit < MOTION_DURATION.enter);

  const normal = getAsymmetricTransition(false);
  assert.ok(normal.exitDurationSec < normal.enterDurationSec);
});

test('stagger delay uses 30-50ms per item and caps gracefully for long lists', () => {
  assert.ok(STAGGER_STEP_SEC >= 0.03 && STAGGER_STEP_SEC <= 0.05);
  assert.equal(computeStaggerDelaySec(0), 0);
  const step1 = computeStaggerDelaySec(1);
  assert.ok(step1 >= 0.03 && step1 <= 0.05);
  assert.equal(computeStaggerDelaySec(50), STAGGER_MAX_DELAY_SEC);
});

test('reduced motion replaces large spatial motion with pure opacity fade', () => {
  const normalSheet = resolveMotionVariant('sheet', false);
  assert.ok((normalSheet.initial.y ?? 0) > 0);

  const reducedSheet = resolveMotionVariant('sheet', true);
  assert.deepEqual(reducedSheet.initial, { opacity: 0 });
  assert.deepEqual(reducedSheet.animate, { opacity: 1 });
  assert.deepEqual(reducedSheet.exit, { opacity: 0 });

  const reducedModal = resolveMotionVariant('modal', true);
  assert.equal('scale' in reducedModal.initial, false);
  assert.equal('y' in reducedModal.initial, false);
});

test('rolling display tokenizer preserves currency formatting and right-aligned digit keys', () => {
  const tokens = tokenizeRollingDisplay('Rp78.000');
  assert.equal(tokens[0].kind, 'static');
  assert.equal(tokens[0].char, 'R');
  assert.equal(tokens[1].kind, 'static');
  assert.equal(tokens[1].char, 'p');

  const digitTokens = tokens.filter((t) => t.kind === 'digit');
  assert.deepEqual(
    digitTokens.map((t) => t.digitValue),
    [7, 8, 0, 0, 0]
  );

  // Right-most digit keeps key "d-0" regardless of total string length
  const shorter = tokenizeRollingDisplay('Rp5.000');
  assert.equal(shorter[shorter.length - 1].key, tokens[tokens.length - 1].key);

  assert.equal(formatIndonesianNumberCompact(49000, 'Rp'), 'Rp49.000');
  assert.equal(formatIndonesianNumberCompact(-15000, 'Rp'), '-Rp15.000');
});
