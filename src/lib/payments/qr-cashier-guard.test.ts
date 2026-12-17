import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeIndonesianWhatsApp } from './qr-cashier-guard.ts';

test('normalizeIndonesianWhatsApp accepts 08..., 628..., and +62 8... formats', () => {
  const r1 = normalizeIndonesianWhatsApp('0812-3456-7890');
  assert.equal(r1.ok, true);
  if (r1.ok) {
    assert.equal(r1.normalized, '6281234567890');
    assert.equal(r1.display, '081234567890');
    assert.equal(r1.masked, '0812••••7890');
  }

  const r2 = normalizeIndonesianWhatsApp('+62 813 9988 7766');
  assert.equal(r2.ok, true);
  if (r2.ok) {
    assert.equal(r2.normalized, '6281399887766');
  }
});

test('normalizeIndonesianWhatsApp rejects empty, non-Indonesian, or too-short numbers', () => {
  assert.equal(normalizeIndonesianWhatsApp('').ok, false);
  assert.equal(normalizeIndonesianWhatsApp('0215551234').ok, false);
  assert.equal(normalizeIndonesianWhatsApp('081234').ok, false);
  assert.equal(normalizeIndonesianWhatsApp('081234567890123456').ok, false);
});
