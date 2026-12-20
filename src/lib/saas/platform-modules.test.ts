import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_FROZEN_ADDON_CODES,
  getVisibleAddOnDefinitions,
  getVisibleHybridPlans,
  getVisiblePlanComparisonRows,
  isQrisDokuFrozen,
  isWhatsAppAutoFrozen,
  normalizeFrozenAddOnCodes,
  sanitizeSelectedAddOns,
} from './platform-modules.ts';

describe('Platform Global Module Freeze Controls', () => {
  it('freezes WhatsApp Otomatis and QRIS Dinamis/DOKU by default', () => {
    assert.equal(isWhatsAppAutoFrozen(DEFAULT_FROZEN_ADDON_CODES), true);
    assert.equal(isQrisDokuFrozen(DEFAULT_FROZEN_ADDON_CODES), true);
  });

  it('hides frozen add-ons from public catalog and strips them from checkout selections', () => {
    const visible = getVisibleAddOnDefinitions(DEFAULT_FROZEN_ADDON_CODES);
    const codes = visible.map((v) => v.code);
    assert.equal(codes.includes('ADDON_WA_FONNTE'), false);
    assert.equal(codes.includes('ADDON_NON_CASH_PAYMENT'), false);
    assert.equal(codes.includes('ADDON_THERMAL_RECEIPT'), true);

    const sanitized = sanitizeSelectedAddOns(
      ['ADDON_WA_FONNTE', 'ADDON_NON_CASH_PAYMENT', 'ADDON_THERMAL_RECEIPT', 'ADDON_RESTO_QR_KDS'],
      DEFAULT_FROZEN_ADDON_CODES
    );
    assert.deepEqual(sanitized, ['ADDON_THERMAL_RECEIPT', 'ADDON_RESTO_QR_KDS']);
  });

  it('removes frozen QRIS/DOKU and WA Fonnte lines from plan highlights and comparison matrix', () => {
    const plans = getVisibleHybridPlans(DEFAULT_FROZEN_ADDON_CODES);
    for (const plan of plans) {
      assert.equal(plan.includedAddOns.includes('ADDON_NON_CASH_PAYMENT'), false);
      assert.equal(plan.includedAddOns.includes('ADDON_WA_FONNTE'), false);
      assert.equal(plan.tagline.toLowerCase().includes('qris'), false);
      assert.equal(plan.tagline.toLowerCase().includes('doku'), false);
      for (const h of plan.highlights) {
        assert.equal(h.toLowerCase().includes('qris'), false, `Unexpected QRIS in highlight: ${h}`);
        assert.equal(h.toLowerCase().includes('doku'), false, `Unexpected DOKU in highlight: ${h}`);
        assert.equal(h.toLowerCase().includes('fonnte'), false, `Unexpected Fonnte in highlight: ${h}`);
      }
    }

    const rows = getVisiblePlanComparisonRows(DEFAULT_FROZEN_ADDON_CODES);
    for (const row of rows) {
      assert.equal(row.label.toLowerCase().includes('qris'), false);
      assert.equal(row.label.toLowerCase().includes('fonnte'), false);
    }
  });

  it('restores modules cleanly when Master Admin unfreezes them', () => {
    const activeAll = normalizeFrozenAddOnCodes([], false);
    assert.deepEqual(activeAll, []);
    assert.equal(isQrisDokuFrozen(activeAll), false);
    assert.equal(isWhatsAppAutoFrozen(activeAll), false);

    const visible = getVisibleAddOnDefinitions(activeAll);
    const codes = visible.map((v) => v.code);
    assert.equal(codes.includes('ADDON_WA_FONNTE'), true);
    assert.equal(codes.includes('ADDON_NON_CASH_PAYMENT'), true);

    const rows = getVisiblePlanComparisonRows(activeAll);
    assert.equal(rows.some((r) => r.label.toLowerCase().includes('qris')), true);
    assert.equal(rows.some((r) => r.label.toLowerCase().includes('whatsapp otomatis')), true);

    const taxFrozenRows = getVisiblePlanComparisonRows(['ADDON_TAX_CORETAX']);
    assert.equal(taxFrozenRows.some((r) => r.label.toLowerCase().includes('laporan pajak')), false);
  });

  it('ignores invalid codes during normalization', () => {
    const normalized = normalizeFrozenAddOnCodes(['ADDON_WA_FONNTE', 'INVALID_CODE', 123, 'ADDON_WA_FONNTE']);
    assert.deepEqual(normalized, ['ADDON_WA_FONNTE']);
  });
});
