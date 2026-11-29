import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeWholesalePackSuggestion,
  computeWholesaleUnitSuggestion,
  evaluateWholesalePrice,
} from './wholesale-pricing-engine.ts';

describe('Smart Wholesale Pricing Engine (Harga Grosir Cerdas)', () => {
  it('suggests Rp900 for Rp1.000 retail / Rp800 cost at minQty 10 (strictly between cost and retail)', () => {
    const res = computeWholesaleUnitSuggestion({
      costPrice: '800',
      retailPrice: '1000',
      minQty: 10,
    });
    assert.equal(res.canSuggest, true);
    assert.equal(res.suggestedUnitPrice, '900');
    assert.ok(Number(res.suggestedUnitPrice) > 800, 'Wholesale must be above purchase cost');
    assert.ok(Number(res.suggestedUnitPrice) < 1000, 'Wholesale must be cheaper than retail');
    assert.equal(res.buyerSavingsPerUnit, '100');
    assert.equal(res.sellerProfitPerUnit, '100');
  });

  it('adapts rounding smoothly for thin-margin items (cost 950, retail 1000)', () => {
    const res = computeWholesaleUnitSuggestion({
      costPrice: '950',
      retailPrice: '1000',
      minQty: 10,
    });
    assert.equal(res.canSuggest, true);
    const val = Number(res.suggestedUnitPrice);
    assert.ok(val > 950 && val < 1000, `Expected strictly between 950 and 1000, got ${val}`);
  });

  it('refuses suggestion when retail <= cost', () => {
    const res = computeWholesaleUnitSuggestion({
      costPrice: '1000',
      retailPrice: '1000',
      minQty: 6,
    });
    assert.equal(res.canSuggest, false);
    assert.equal(res.suggestedUnitPrice, '');
  });

  it('computes safe pack wholesale suggestion strictly between pack cost and pack retail', () => {
    const res = computeWholesalePackSuggestion({
      costPrice: '800',
      retailPrice: '1000',
      ratio: 40,
    });
    assert.equal(res.canSuggest, true);
    const packVal = Number(res.suggestedPackPrice);
    assert.ok(packVal > 32000, `Pack wholesale (${packVal}) must exceed pack cost (32000)`);
    assert.ok(packVal < 40000, `Pack wholesale (${packVal}) must be below pack retail (40000)`);
    assert.equal(res.packCostTotal, '32000');
    assert.equal(res.packRetailTotal, '40000');
  });

  it('flags BELOW_OR_EQUAL_COST and ABOVE_OR_EQUAL_RETAIL cleanly on manual edits', () => {
    const belowCost = evaluateWholesalePrice({
      costPrice: '800',
      retailPrice: '1000',
      wholesalePrice: '800',
    });
    assert.equal(belowCost.status, 'BELOW_OR_EQUAL_COST');

    const aboveRetail = evaluateWholesalePrice({
      costPrice: '800',
      retailPrice: '1000',
      wholesalePrice: '1000',
    });
    assert.equal(aboveRetail.status, 'ABOVE_OR_EQUAL_RETAIL');

    const valid = evaluateWholesalePrice({
      costPrice: '800',
      retailPrice: '1000',
      wholesalePrice: '900',
    });
    assert.equal(valid.status, 'VALID');
    assert.equal(valid.buyerSavings, '100');
    assert.equal(valid.sellerProfit, '100');
  });
});
