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

test('computePosCartLineMetrics applies Eceran vs Grosir qty tiers cleanly (e.g. 20 bungkus rokok / slop)', () => {
  const rokok = makeProduct({
    id: 'prod-rokok',
    name: 'Rokok Filter 12',
    unit: 'bungkus',
    secondaryUnit: undefined,
    secondaryUnitRatio: undefined,
    secondaryUnitSellingPrice: undefined,
    sellingPrice: '25000.0000',
    costPriceAvg: '22000.0000',
  });
  const tiers = [
    {
      id: 'pt-slop',
      tenantId: 'tenant-warung',
      productId: 'prod-rokok',
      minQty: '20.0000',
      tierPrice: '23500.0000',
      label: 'Grosir >= 20',
    },
  ];

  // Below 20 bungkus -> Eceran price
  const eceran = computePosCartLineMetrics({
    product: rokok,
    qty: 5,
    unitMode: 'BASE',
    priceTiers: tiers,
  });
  assert.equal(eceran.isPackMode, false);
  assert.equal(eceran.isWholesaleApplied, false);
  assert.equal(eceran.unitLabel, 'bungkus');
  assert.equal(eceran.effectiveUnitPrice, '25000.0000');
  assert.equal(eceran.lineSubtotal.toFixed(0), '125000');

  // 20 bungkus (1 slop) -> Grosir price automatically applied
  const grosir = computePosCartLineMetrics({
    product: rokok,
    qty: 20,
    unitMode: 'BASE',
    priceTiers: tiers,
  });
  assert.equal(grosir.isPackMode, false);
  assert.equal(grosir.isWholesaleApplied, true);
  assert.equal(grosir.unitLabel, 'bungkus');
  assert.equal(grosir.baseQtyDeducted, 20);
  assert.equal(grosir.effectiveUnitPrice, '23500.0000');
  assert.equal(grosir.lineSubtotal.toFixed(0), '470000');
});

test('Warung Sembako seed products have no per-dus/box secondaryUnit and wholesale checkout balances double-entry journals', () => {
  const workspaces = createInitialWorkspaces();
  const warung = workspaces.find((w) => w.tenant.vertical === 'WARUNG_SEMBAKO');
  assert.ok(warung, 'Warung Sembako seed workspace must exist');

  for (const prod of warung.products) {
    assert.equal(
      prod.secondaryUnit,
      undefined,
      `Product "${prod.name}" must not define secondaryUnit dus/box for retail UMKM`
    );
  }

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
        qty: 20,
        unitPriceOverride: '3000.0000',
      },
    ],
    orderSource: 'POS_CASHIER',
    paymentMethod: 'CASH',
    customerName: 'Bu Ani',
    journalSeqStart: 99,
  });

  // 1) Stock deducted by exact 20 base pcs
  const updatedIndomie = result.updatedProducts.find((p) => p.id === indomie.id);
  assert.ok(updatedIndomie);
  assert.equal(new Decimal(updatedIndomie.stockQty).toFixed(4), stockBefore.minus(20).toFixed(4));

  // 2) Inventory movement recorded as -20.0000 pcs at base costPriceAvg
  assert.equal(result.newInventoryMovements.length, 1);
  assert.equal(result.newInventoryMovements[0].qtyChange, '-20.0000');
  assert.equal(result.newInventoryMovements[0].unitCost, indomie.costPriceAvg);

  // 3) Order subtotal matches 20 * Rp3.000 = Rp60.000
  assert.equal(result.order.subtotal, '60000.0000');
  assert.equal(result.order.items[0].unitCogs, new Decimal(indomie.costPriceAvg).toFixed(4));

  // 4) Double-entry invariant: SUM(debit) === SUM(credit) for every generated journal entry
  assert.ok(result.newJournalEntries.length >= 1);
  for (const je of result.newJournalEntries) {
    const sumDebit = je.lines.reduce((acc, l) => acc.plus(new Decimal(l.debit)), new Decimal(0));
    const sumCredit = je.lines.reduce((acc, l) => acc.plus(new Decimal(l.credit)), new Decimal(0));
    assert.equal(sumDebit.toFixed(4), sumCredit.toFixed(4), `Journal ${je.entryNumber} must balance`);
    assert.ok(sumDebit.gt(0));
  }
});

test('createHeldCartSnapshot captures customer label and base unit cleanly', () => {
  const prod = makeProduct({ secondaryUnit: undefined, secondaryUnitRatio: undefined });
  const snap = createHeldCartSnapshot({
    items: [{ product: prod, qty: 20, notes: '', unitMode: 'BASE' }],
    customerName: 'Bu Rina',
    discountInput: '5000',
    totalAmount: '55000.0000',
    existingCount: 0,
    nowIso: '2026-11-28T01:00:00.000Z',
  });
  assert.equal(snap.label, 'Bu Rina');
  assert.equal(snap.items[0].unitMode, 'BASE');
  assert.equal(snap.items[0].unitLabel, 'pcs');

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
