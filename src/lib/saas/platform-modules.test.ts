import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_FROZEN_ADDON_CODES,
  getVisibleAddOnDefinitions,
  getVisibleHybridPlans,
  getVisiblePlanComparisonRows,
  isAddOnRelevantForVertical,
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
    assert.equal(codes.includes('ADDON_EXTRA_WAREHOUSE'), true);

    const sanitized = sanitizeSelectedAddOns(
      ['ADDON_WA_FONNTE', 'ADDON_NON_CASH_PAYMENT', 'ADDON_EXTRA_WAREHOUSE', 'ADDON_RESTO_QR_KDS'],
      DEFAULT_FROZEN_ADDON_CODES
    );
    assert.deepEqual(sanitized, ['ADDON_EXTRA_WAREHOUSE', 'ADDON_RESTO_QR_KDS']);
  });

  it('removes frozen QRIS Dinamis/DOKU and WA Fonnte lines from plan highlights and comparison matrix', () => {
    const plans = getVisibleHybridPlans(DEFAULT_FROZEN_ADDON_CODES);
    assert.equal(plans.length, 2);
    for (const plan of plans) {
      assert.equal(plan.includedAddOns.includes('ADDON_NON_CASH_PAYMENT'), false);
      assert.equal(plan.includedAddOns.includes('ADDON_WA_FONNTE'), false);
      assert.equal(plan.tagline.toLowerCase().includes('doku'), false);
      for (const h of plan.highlights) {
        assert.equal(h.toLowerCase().includes('qris dinamis'), false, `Unexpected QRIS Dinamis in highlight: ${h}`);
        assert.equal(h.toLowerCase().includes('doku'), false, `Unexpected DOKU in highlight: ${h}`);
        assert.equal(h.toLowerCase().includes('fonnte'), false, `Unexpected Fonnte in highlight: ${h}`);
      }
    }

    const rows = getVisiblePlanComparisonRows(DEFAULT_FROZEN_ADDON_CODES);
    for (const row of rows) {
      assert.equal(row.label.toLowerCase().includes('qris dinamis'), false);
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
    assert.equal(rows.some((r) => r.label.toLowerCase().includes('qris dinamis')), true);
    assert.equal(rows.some((r) => r.label.toLowerCase().includes('whatsapp otomatis')), true);

    const taxFrozenRows = getVisiblePlanComparisonRows(['ADDON_TAX_CORETAX']);
    assert.equal(taxFrozenRows.some((r) => r.label.toLowerCase().includes('pajak pro')), false);
  });

  it('ignores invalid codes during normalization', () => {
    const normalized = normalizeFrozenAddOnCodes(['ADDON_WA_FONNTE', 'INVALID_CODE', 123, 'ADDON_WA_FONNTE']);
    assert.deepEqual(normalized, ['ADDON_WA_FONNTE']);
  });

  it('filters modular add-ons per UMKM business vertical cleanly', () => {
    // Kost & Kontrakan / Freelance / Rental Kendaraan: no QR KDS, no Warehouse, no PO/Inventory Pro
    for (const vertical of ['KOST_KONTRAKAN', 'FREELANCE', 'RENTAL_KENDARAAN', 'HOMESTAY_VILLA', 'SEWA_GARASI'] as const) {
      const codes = getVisibleAddOnDefinitions(DEFAULT_FROZEN_ADDON_CODES, vertical).map((a) => a.code);
      assert.equal(codes.includes('ADDON_RESTO_QR_KDS'), false, `${vertical} must not see QR KDS`);
      assert.equal(codes.includes('ADDON_EXTRA_WAREHOUSE'), false, `${vertical} must not see Extra Warehouse`);
      assert.equal(codes.includes('ADDON_INVENTORY_PRO'), false, `${vertical} must not see Inventory Pro`);
      assert.equal(codes.includes('ADDON_PURCHASE_ORDER'), false, `${vertical} must not see PO`);
      assert.equal(codes.includes('ADDON_ACCOUNTING_PRO'), true, `${vertical} keeps Accounting Pro`);
      assert.equal(codes.includes('ADDON_TAX_CORETAX'), true, `${vertical} keeps Tax Pro`);
    }

    // Barbershop & Laundry: no QR KDS and no Extra Warehouse
    for (const vertical of ['BARBERSHOP', 'LAUNDRY', 'SALON_KECANTIKAN'] as const) {
      assert.equal(isAddOnRelevantForVertical('ADDON_RESTO_QR_KDS', vertical), false);
      assert.equal(isAddOnRelevantForVertical('ADDON_EXTRA_WAREHOUSE', vertical), false);
    }

    // Warung Sembako: sees Warehouse & Inventory, does NOT see QR KDS
    const sembakoCodes = getVisibleAddOnDefinitions(DEFAULT_FROZEN_ADDON_CODES, 'WARUNG_SEMBAKO').map((a) => a.code);
    assert.equal(sembakoCodes.includes('ADDON_RESTO_QR_KDS'), false);
    assert.equal(sembakoCodes.includes('ADDON_EXTRA_WAREHOUSE'), true);

    // Restoran: sees QR KDS & Extra Warehouse
    const restoCodes = getVisibleAddOnDefinitions(DEFAULT_FROZEN_ADDON_CODES, 'RESTORAN').map((a) => a.code);
    assert.equal(restoCodes.includes('ADDON_RESTO_QR_KDS'), true);
    assert.equal(restoCodes.includes('ADDON_EXTRA_WAREHOUSE'), true);

    // Sanitize strips irrelevant add-ons when switching vertical
    const sanitizedForKost = sanitizeSelectedAddOns(
      ['ADDON_RESTO_QR_KDS', 'ADDON_EXTRA_WAREHOUSE', 'ADDON_ACCOUNTING_PRO'],
      DEFAULT_FROZEN_ADDON_CODES,
      'KOST_KONTRAKAN'
    );
    assert.deepEqual(sanitizedForKost, ['ADDON_ACCOUNTING_PRO']);
  });
});
