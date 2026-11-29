import test from 'node:test';
import assert from 'node:assert/strict';
import Decimal from 'decimal.js';
import {
  computePosCartLineMetrics,
  convertRestockPackToBase,
  createHeldCartSnapshot,
  formatDualUnitStock,
  getProductMultiUnitConfig,
  verticalSupportsMultiUnit,
} from './warung-ops-engine.ts';
import { processOrderCheckout } from './checkout-service.ts';
import { createInitialWorkspaces } from '../../data/seedData.ts';
import type { Product } from '../../types/domain.ts';

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'prod-indomie',
    tenantId: 'tenant-warung',
    categoryId: 'cat-1',
    sku: 'SMB-004',
    barcodeQr: '089686010947',
    name: 'Indomie Goreng Original',
    description: 'Mie instan goreng',
    itemType: 'RETAIL_GOODS',
    unit: 'pcs',
    secondaryUnit: 'dus',
    secondaryUnitRatio: '40',
    secondaryUnitSellingPrice: '118000.0000',
    sellingPrice: '3500.0000',
    costPriceAvg: '2600.0000',
    stockQty: '125.0000',
    minStockAlert: '40.0000',
    isLuxuryGoods: false,
    isTaxExempt: false,
    isAvailable: true,
    customAttributes: {},
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

test('getProductMultiUnitConfig extracts custom pack price and falls back to base*ratio', () => {
  const custom = getProductMultiUnitConfig(makeProduct());
  assert.equal(custom.enabled, true);
  assert.equal(custom.ratio, 40);
  assert.equal(custom.packSellingPrice.toFixed(0), '118000');
  assert.equal(custom.hasCustomPackPrice, true);

  const fallback = getProductMultiUnitConfig(makeProduct({ secondaryUnitSellingPrice: undefined }));
  assert.equal(fallback.enabled, true);
  assert.equal(fallback.packSellingPrice.toFixed(0), '140000'); // 3500 * 40
  assert.equal(fallback.hasCustomPackPrice, false);

  const disabled = getProductMultiUnitConfig(makeProduct({ secondaryUnit: '', secondaryUnitRatio: '' }));
  assert.equal(disabled.enabled, false);
  assert.equal(disabled.ratio, 1);
});

test('formatDualUnitStock renders exact dus + remainder breakdown', () => {
  const prod = makeProduct({ stockQty: '125.0000' });
  assert.equal(formatDualUnitStock(prod).combined, '125 pcs (3 dus + 5 pcs)');
  assert.equal(formatDualUnitStock(prod, 120).combined, '120 pcs (3 dus)');
  assert.equal(formatDualUnitStock(prod, 25).combined, '25 pcs');
  assert.equal(formatDualUnitStock(prod, 25).packBreakdown, null);
});

test('convertRestockPackToBase converts kulakan dus into exact base qty and HPP per pcs', () => {
  const res = convertRestockPackToBase({
    inputQty: '2',
    inputUnitPrice: '104000',
    mode: 'PACK',
    ratio: 40,
  });
  assert.equal(res.addedBaseQty, '80.0000');
  assert.equal(res.baseUnitCost, '2600.0000');
  assert.equal(res.totalPurchaseValue, '208000.0000');
  assert.equal(res.multiplier, 40);

  // Base mode leaves qty and price untouched
  const base = convertRestockPackToBase({
    inputQty: '15',
    inputUnitPrice: '2600',
    mode: 'BASE',
    ratio: 40,
  });
  assert.equal(base.addedBaseQty, '15.0000');
  assert.equal(base.baseUnitCost, '2600.0000');
  assert.equal(base.totalPurchaseValue, '39000.0000');
});

test('computePosCartLineMetrics computes pack price, base deduction, and wholesale tiers', () => {
  const prod = makeProduct();
  const packLine = computePosCartLineMetrics({
    product: prod,
    qty: 2,
    unitMode: 'PACK',
  });
  assert.equal(packLine.isPackMode, true);
  assert.equal(packLine.unitLabel, 'dus');
  assert.equal(packLine.packMultiplier, 40);
  assert.equal(packLine.baseQtyDeducted, 80);
  assert.equal(packLine.effectiveUnitPrice, '118000.0000');
  assert.equal(packLine.lineSubtotal.toFixed(0), '236000');

  const baseLine = computePosCartLineMetrics({
    product: prod,
    qty: 5,
    unitMode: 'BASE',
  });
  assert.equal(baseLine.isPackMode, false);
  assert.equal(baseLine.unitLabel, 'pcs');
  assert.equal(baseLine.baseQtyDeducted, 5);
  assert.equal(baseLine.lineSubtotal.toFixed(0), '17500');
});

test('processOrderCheckout deducts exact base pcs stock & balances double-entry journal when selling 1 dus', () => {
  const workspaces = createInitialWorkspaces();
  const warung = workspaces.find((w) => w.tenant.vertical === 'WARUNG_SEMBAKO');
  assert.ok(warung, 'Warung Sembako seed workspace must exist');

  const indomie = warung.products.find((p) => p.id === 'prod-w-mie');
  assert.ok(indomie, 'Indomie seed product must exist');
  const stockBefore = new Decimal(indomie.stockQty);

  const result = processOrderCheckout({
    tenant: warung.tenant,
    products: warung.products,
    recipes: warung.recipes,
    accounts: warung.accounts,
    cart: [
      {
        productId: indomie.id,
        qty: 1,
        unitPriceOverride: '118000.0000',
        packMultiplier: 40,
        displayUnit: 'dus',
      },
    ],
    orderSource: 'POS_CASHIER',
    paymentMethod: 'CASH',
    customerName: 'Bu Ani',
    journalSeqStart: 99,
  });

  // 1) Stock deducted by 40 base pcs
  const updatedIndomie = result.updatedProducts.find((p) => p.id === indomie.id);
  assert.ok(updatedIndomie);
  assert.equal(new Decimal(updatedIndomie.stockQty).toFixed(4), stockBefore.minus(40).toFixed(4));

  // 2) Inventory movement recorded as -40.0000 pcs at base costPriceAvg
  assert.equal(result.newInventoryMovements.length, 1);
  assert.equal(result.newInventoryMovements[0].qtyChange, '-40.0000');
  assert.equal(result.newInventoryMovements[0].unitCost, indomie.costPriceAvg);

  // 3) Order item snapshot shows pack description and Rp118.000 subtotal
  assert.equal(result.order.subtotal, '118000.0000');
  assert.match(result.order.items[0].itemNameSnapshot, /dus isi 40 pcs/i);
  assert.equal(result.order.items[0].unitCogs, new Decimal(indomie.costPriceAvg).times(40).toFixed(4));

  // 4) Double-entry invariant: SUM(debit) === SUM(credit) for every generated journal entry
  assert.ok(result.newJournalEntries.length >= 1);
  for (const je of result.newJournalEntries) {
    const sumDebit = je.lines.reduce((acc, l) => acc.plus(new Decimal(l.debit)), new Decimal(0));
    const sumCredit = je.lines.reduce((acc, l) => acc.plus(new Decimal(l.credit)), new Decimal(0));
    assert.equal(sumDebit.toFixed(4), sumCredit.toFixed(4), `Journal ${je.entryNumber} must balance`);
    assert.ok(sumDebit.gt(0));
  }
});

test('createHeldCartSnapshot captures customer label, unit modes, and multi-vertical eligibility', () => {
  const prod = makeProduct();
  const snap = createHeldCartSnapshot({
    items: [{ product: prod, qty: 2, notes: '', unitMode: 'PACK' }],
    customerName: 'Bu Rina',
    discountInput: '5000',
    totalAmount: '231000.0000',
    existingCount: 0,
    nowIso: '2026-11-28T01:00:00.000Z',
  });
  assert.equal(snap.label, 'Bu Rina');
  assert.equal(snap.items[0].unitMode, 'PACK');
  assert.equal(snap.items[0].unitLabel, 'dus');

  const anonSnap = createHeldCartSnapshot({
    items: [{ product: prod, qty: 3, notes: '', unitMode: 'BASE' }],
    customerName: '',
    discountInput: '0',
    totalAmount: '10500.0000',
    existingCount: 2,
  });
  assert.equal(anonSnap.label, 'Antrean #3');
  assert.equal(anonSnap.items[0].unitLabel, 'pcs');

  assert.equal(verticalSupportsMultiUnit('WARUNG_SEMBAKO'), true);
  assert.equal(verticalSupportsMultiUnit('TOKO_RETAIL'), true);
  assert.equal(verticalSupportsMultiUnit('TOKO_BANGUNAN'), true);
  assert.equal(verticalSupportsMultiUnit('FREELANCE'), false);
});
