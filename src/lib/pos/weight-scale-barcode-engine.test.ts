import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Product } from '../../types/domain.ts';
import {
  computeEan13CheckDigit,
  computePricePer100Gram,
  computeWeightedSubtotal,
  encodeEan13Modules,
  generateScaleWeightBarcode,
  generateShelfPluBarcode,
  isValidEan13Checksum,
  parsePluWeightShorthand,
  parseScaleWeightBarcode,
  resolvePosBarcodeInput,
} from './weight-scale-barcode-engine.ts';

function makeProduct(overrides: Partial<Product>): Product {
  return {
    id: overrides.id ?? 'prod-1',
    tenantId: 'tenant-buah',
    categoryId: 'cat-1',
    sku: overrides.sku ?? 'BUAH-101',
    barcodeQr: overrides.barcodeQr ?? '',
    pluCode: overrides.pluCode,
    name: overrides.name ?? 'Mangga Harum Manis',
    description: '',
    itemType: 'RETAIL_GOODS',
    unit: overrides.unit ?? 'kg',
    sellingPrice: overrides.sellingPrice ?? '28000.0000',
    costPriceAvg: '19000.0000',
    stockQty: '30.0000',
    minStockAlert: '5.0000',
    isLuxuryGoods: false,
    isTaxExempt: true,
    isAvailable: true,
    customAttributes: {},
    createdAt: '2026-12-01T00:00:00.000Z',
  };
}

describe('Weight Scale Barcode, Shelf Label & PLU Engine', () => {
  it('generates and validates 13-digit EAN-13 scale weight barcodes (DIGI/CAS standard)', () => {
    const code = generateScaleWeightBarcode('101', 650, '20');
    assert.equal(code.length, 13);
    assert.ok(code.startsWith('200010100650'));
    assert.equal(isValidEan13Checksum(code), true);
    assert.equal(computeEan13CheckDigit(code.slice(0, 12)), code[12]);

    const parsed = parseScaleWeightBarcode(code);
    assert.ok(parsed);
    assert.equal(parsed.pluNormalized, '101');
    assert.equal(parsed.weightGrams, 650);
    assert.equal(parsed.weightKg, 0.65);
    assert.equal(parsed.checksumValid, true);
  });

  it('does not misclassify normal 899 Indonesian factory EAN-13 barcodes as scale stickers', () => {
    assert.equal(parseScaleWeightBarcode('8993175534011'), null);
  });

  it('resolves scale-printed barcode directly into product + exact weight in kg', () => {
    const products = [
      makeProduct({ id: 'p-mangga', pluCode: '101', name: 'Mangga Harum Manis', unit: 'kg' }),
      makeProduct({ id: 'p-nugget', barcodeQr: '8993175534011', name: 'Chicken Nugget 450g', unit: 'pack' }),
    ];

    const scaleBarcode = generateScaleWeightBarcode('101', 1250, '20');
    const resolved = resolvePosBarcodeInput({
      products,
      rawCode: scaleBarcode,
      promptWeightForShelfItems: true,
    });
    assert.equal(resolved.kind, 'SCALE_BARCODE_AUTO_WEIGHT');
    if (resolved.kind === 'SCALE_BARCODE_AUTO_WEIGHT') {
      assert.equal(resolved.product.id, 'p-mangga');
      assert.equal(resolved.weightGrams, 1250);
      assert.equal(resolved.weightKg, 1.25);
    }
  });

  it('resolves shelf/rack PLU barcode on weight items into SHELF_BARCODE_NEEDS_WEIGHT prompt', () => {
    const shelfBarcode = generateShelfPluBarcode('103', '21');
    const products = [
      makeProduct({
        id: 'p-apel',
        pluCode: '103',
        barcodeQr: shelfBarcode,
        name: 'Apel Fuji Premium',
        unit: 'kg',
        sellingPrice: '48000.0000',
      }),
    ];

    const resolved = resolvePosBarcodeInput({
      products,
      rawCode: shelfBarcode,
      promptWeightForShelfItems: true,
    });
    assert.equal(resolved.kind, 'SHELF_BARCODE_NEEDS_WEIGHT');
    if (resolved.kind === 'SHELF_BARCODE_NEEDS_WEIGHT') {
      assert.equal(resolved.product.id, 'p-apel');
    }
  });

  it('resolves factory packaged barcode directly as STANDARD_PRODUCT without weight prompt', () => {
    const products = [
      makeProduct({
        id: 'p-nugget',
        sku: 'FRZ-001',
        barcodeQr: '8993175534011',
        name: 'Chicken Nugget Crispy 450g',
        unit: 'pack',
        sellingPrice: '42000.0000',
      }),
    ];
    const resolved = resolvePosBarcodeInput({
      products,
      rawCode: '8993175534011',
      promptWeightForShelfItems: true,
    });
    assert.equal(resolved.kind, 'STANDARD_PRODUCT');
    if (resolved.kind === 'STANDARD_PRODUCT') {
      assert.equal(resolved.product.id, 'p-nugget');
    }
  });

  it('parses fast cashier PLU*weight shorthand in grams and kg', () => {
    const grams = parsePluWeightShorthand('101*650');
    assert.ok(grams);
    assert.equal(grams.pluOrCode, '101');
    assert.equal(grams.weightGrams, 650);
    assert.equal(grams.weightKg, 0.65);

    const kilos = parsePluWeightShorthand('101*1,25');
    assert.ok(kilos);
    assert.equal(kilos.weightGrams, 1250);
    assert.equal(kilos.weightKg, 1.25);

    const explicitGram = parsePluWeightShorthand('105*150g');
    assert.ok(explicitGram);
    assert.equal(explicitGram.weightGrams, 150);
    assert.equal(explicitGram.weightKg, 0.15);
  });

  it('computes exact price per 100g and weighted subtotal using Decimal.js', () => {
    assert.equal(computePricePer100Gram('28000'), '2800');
    assert.equal(computePricePer100Gram('56000'), '5600');

    const res = computeWeightedSubtotal({
      pricePerKg: '28000',
      weightValue: '350',
      inputUnit: 'gram',
    });
    assert.equal(res.weightGrams, 350);
    assert.equal(res.weightKg, 0.35);
    assert.equal(res.subtotalRp, '9800');
  });

  it('encodes valid 95-module EAN-13 bit pattern for scannable SVG shelf/scale labels', () => {
    const barcode = generateScaleWeightBarcode('101', 500, '20');
    const modules = encodeEan13Modules(barcode);
    assert.ok(modules);
    assert.equal(modules.length, 95);
    assert.ok(modules.startsWith('101'));
    assert.ok(modules.endsWith('101'));
  });
});
