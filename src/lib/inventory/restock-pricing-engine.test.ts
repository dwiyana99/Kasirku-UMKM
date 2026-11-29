import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { InventoryMovement } from '../../types/domain.ts';
import {
  computeRestockPackPurchase,
  computeRestockPricingPreview,
  findLastPurchaseSnapshot,
} from './restock-pricing-engine.ts';
import {
  computeMarginPctFromSellingPrice,
  computeSimpleMarginPrice,
  evaluateSellingPriceAgainstCost,
} from '../catalog/pricing-simulator.ts';

describe('Restock Moving Average Costing & Selling Price Adjustment Engine', () => {
  it('calculates exact Moving Average HPP and flags loss risk when supplier price exceeds old selling price', () => {
    // Warung Sembako scenario:
    // Old stock: 5 pouch @ Rp32.000, old sell price: Rp35.000 (margin 9.4%)
    // New kulakan: 10 pouch @ Rp37.000 -> new Moving Avg HPP = (160.000 + 370.000) / 15 = Rp35.333,3333
    const preview = computeRestockPricingPreview({
      currentStockQty: '5',
      currentAvgCost: '32000',
      lastPurchaseUnitCost: '32000',
      currentSellingPrice: '35000',
      addedBaseQty: '10',
      newBaseUnitCost: '37000',
      proposedSellingPrice: '35000',
    });

    assert.equal(preview.newStockQty, '15.0000');
    assert.equal(preview.newAvgCost, '35333.3333');
    assert.equal(preview.costTrend, 'UP');
    assert.equal(preview.costDeltaPerUnit, '5000.0000');
    assert.equal(preview.oldMarginPct, '9.4');
    assert.equal(preview.isLossRiskWithOldSell, true);
    assert.equal(preview.isBelowNewAvgCost, true);
    assert.equal(preview.isBelowNewBuyCost, true);
    assert.equal(preview.sellingPriceChanged, false);

    // Preserving old 9.4% margin:
    // From Moving Average (35.333,33 * 1.094 = 38.654,67 -> rounded up Rp500 = Rp39.000)
    assert.equal(preview.recommendedSellingPriceFromAvg, '39000.0000');
    // From Latest Buy Cost (37.000 * 1.094 = 40.478 -> rounded up Rp500 = Rp40.500)
    assert.equal(preview.recommendedSellingPriceFromLatest, '40500.0000');
  });

  it('tracks margin recovery when owner adjusts selling price and calculates proportional pack price', () => {
    const preview = computeRestockPricingPreview({
      currentStockQty: '5',
      currentAvgCost: '32000',
      currentSellingPrice: '35000',
      currentSecondarySellingPrice: '205000', // 6 pouch/dus (~97.6% of 6*35000)
      secondaryUnitRatio: 6,
      addedBaseQty: '12',
      newBaseUnitCost: '36000',
      proposedSellingPrice: '39500',
      proposedSecondarySellingPrice: '230000',
    });

    assert.equal(preview.sellingPriceChanged, true);
    assert.equal(preview.secondarySellingPriceChanged, true);
    assert.equal(preview.isBelowNewAvgCost, false);
    assert.equal(preview.isBelowNewBuyCost, false);
    assert.ok(Number(preview.newProfitPerUnit) > 4000);
    assert.ok(preview.recommendedSecondarySellingPrice !== null);
    assert.ok(Number(preview.recommendedSecondarySellingPrice) >= 225000);
  });

  it('detects cost decrease trend and improved margin when supplier lowers price', () => {
    const preview = computeRestockPricingPreview({
      currentStockQty: '10',
      currentAvgCost: '15000',
      currentSellingPrice: '18000',
      addedBaseQty: '10',
      newBaseUnitCost: '13000',
      proposedSellingPrice: '18000',
    });

    assert.equal(preview.newAvgCost, '14000.0000');
    assert.equal(preview.costTrend, 'DOWN');
    assert.equal(preview.isLossRiskWithOldSell, false);
    assert.equal(preview.oldMarginPct, '20.0');
    assert.equal(preview.projectedMarginWithOldSellPct, '28.6');
  });

  it('finds most recent IN_PURCHASE snapshot for a product', () => {
    const movements: InventoryMovement[] = [
      {
        id: 'm1',
        tenantId: 't1',
        productId: 'p1',
        movementType: 'IN_PURCHASE',
        qtyChange: '10',
        unitCost: '30000.0000',
        referenceId: null,
        supplierName: 'Agen Lama',
        createdAt: '2026-11-01T08:00:00.000Z',
      },
      {
        id: 'm2',
        tenantId: 't1',
        productId: 'p1',
        movementType: 'OUT_SALE',
        qtyChange: '-2',
        unitCost: '30000.0000',
        referenceId: null,
        createdAt: '2026-11-15T08:00:00.000Z',
      },
      {
        id: 'm3',
        tenantId: 't1',
        productId: 'p1',
        movementType: 'IN_PURCHASE',
        qtyChange: '12',
        unitCost: '33500.0000',
        referenceId: null,
        supplierName: 'Agen Baru',
        createdAt: '2026-11-20T08:00:00.000Z',
      },
    ];

    const latest = findLastPurchaseSnapshot('p1', movements);
    assert.equal(latest?.unitCost, '33500.0000');
    assert.equal(latest?.supplierName, 'Agen Baru');
    assert.equal(findLastPurchaseSnapshot('p-missing', movements), null);
  });

  it('converts per-dus supplier purchase (2 dus x 40 pcs @ Rp112.000/dus) into exact per-pcs cost and total', () => {
    const packCalc = computeRestockPackPurchase({
      mode: 'PACK',
      packCount: '2',
      unitsPerPack: '40',
      pricePerPack: '112000',
    });

    assert.equal(packCalc.isValid, true);
    assert.equal(packCalc.totalBaseQty, '80.0000');
    assert.equal(packCalc.baseUnitCost, '2800.0000');
    assert.equal(packCalc.totalPurchaseValue, '224000.0000');

    // Non-terminating decimal check (e.g. 1 dus isi 24 botol @ Rp100.000)
    const unevenPack = computeRestockPackPurchase({
      mode: 'PACK',
      packCount: '1',
      unitsPerPack: '24',
      pricePerPack: '100000',
    });
    assert.equal(unevenPack.isValid, true);
    assert.equal(unevenPack.totalBaseQty, '24.0000');
    assert.equal(unevenPack.baseUnitCost, '4166.6667');
    assert.equal(unevenPack.totalPurchaseValue, '100000.0000');

    // Unit mode passthrough
    const unitCalc = computeRestockPackPurchase({
      mode: 'UNIT',
      unitQty: '15',
      unitCost: '3000',
    });
    assert.equal(unitCalc.isValid, true);
    assert.equal(unitCalc.totalBaseQty, '15.0000');
    assert.equal(unitCalc.baseUnitCost, '3000.0000');
    assert.equal(unitCalc.totalPurchaseValue, '45000.0000');
  });

  it('evaluates unified selling price against purchase cost bidirectionally and warns when below cost', () => {
    // Suggested from 15% margin on Rp22.000 rounded up Rp500 = Rp25.500
    const suggested = computeSimpleMarginPrice('22000', '15', 500);
    assert.equal(suggested.recommendedPrice, '25500.0000');

    // Seller enters custom price Rp25.000 -> computes exact 13.6% margin
    assert.equal(computeMarginPctFromSellingPrice('22000', '25000'), '13.6');
    const prof = evaluateSellingPriceAgainstCost({ costPrice: '22000', sellingPrice: '25000' });
    assert.equal(prof.status, 'PROFITABLE');
    assert.equal(prof.profitPerUnit, '3000.0000');
    assert.equal(prof.marginPct, '13.6');
    assert.equal(prof.isBelowCost, false);

    // Seller enters price below cost -> must trigger BELOW_COST warning
    const below = evaluateSellingPriceAgainstCost({ costPrice: '22000', sellingPrice: '20000' });
    assert.equal(below.status, 'BELOW_COST');
    assert.equal(below.isBelowCost, true);
    assert.equal(below.profitPerUnit, '-2000.0000');

    // Seller enters price equal to cost -> EQUAL_COST warning
    const eq = evaluateSellingPriceAgainstCost({ costPrice: '22000', sellingPrice: '22000' });
    assert.equal(eq.status, 'EQUAL_COST');
    assert.equal(eq.isLossOrBreakEven, true);
  });
});

