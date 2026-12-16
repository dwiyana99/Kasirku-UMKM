import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findInLocalMasterCatalogItems,
  lookupLocalMasterCatalogByBarcode,
  saveLocalMasterCatalogBundle,
  searchLocalMasterCatalogItems,
  type LocalMasterCatalogItem,
} from './local-master-catalog.ts';

const SAMPLE_ITEMS: LocalMasterCatalogItem[] = [
  {
    id: 'm1',
    barcode: '8992696404441',
    skuRef: 'SMB-002',
    name: 'Minyak Goreng Bimoli Pouch 2L',
    categoryName: 'Bahan Pokok',
    productType: 'Minyak Goreng',
    brand: 'Bimoli',
    variant: 'Klasik',
    sizeLabel: '2 liter',
    unit: 'pouch',
    verticalScope: 'RETAIL_SEMBAKO',
    itemType: 'RETAIL_GOODS',
    isTaxExempt: false,
  },
  {
    id: 'm2',
    barcode: '089686010947',
    skuRef: 'SMB-004',
    name: 'Indomie Goreng Original 85g',
    categoryName: 'Mie & Makanan Instan',
    productType: 'Mie Instan',
    brand: 'Indomie',
    variant: 'Goreng Original',
    sizeLabel: '85 gr',
    unit: 'pcs',
    verticalScope: 'RETAIL_SEMBAKO',
    itemType: 'RETAIL_GOODS',
    isTaxExempt: false,
  },
];

test('findInLocalMasterCatalogItems matches normalized EAN/UPC barcodes and SKU refs offline', () => {
  const hit1 = findInLocalMasterCatalogItems(SAMPLE_ITEMS, '8992696404441');
  assert.equal(hit1?.name, 'Minyak Goreng Bimoli Pouch 2L');

  // Leading-zero tolerant match (089686010947 vs 89686010947)
  const hit2 = findInLocalMasterCatalogItems(SAMPLE_ITEMS, '89686010947');
  assert.equal(hit2?.name, 'Indomie Goreng Original 85g');

  // SKU match
  const hit3 = findInLocalMasterCatalogItems(SAMPLE_ITEMS, 'SMB-002');
  assert.equal(hit3?.barcode, '8992696404441');

  assert.equal(findInLocalMasterCatalogItems(SAMPLE_ITEMS, '9999999999999'), null);
});

test('searchLocalMasterCatalogItems filters multi-token queries and categories locally', () => {
  const res = searchLocalMasterCatalogItems(SAMPLE_ITEMS, {
    query: 'bimoli 2',
    category: 'Bahan Pokok',
  });
  assert.equal(res.length, 1);
  assert.equal(res[0].barcode, '8992696404441');
});

test('saveLocalMasterCatalogBundle hydrates in-memory index for 0ms lookupLocalMasterCatalogByBarcode', async () => {
  await saveLocalMasterCatalogBundle({
    id: 'default',
    revision: '4:2:test',
    syncedAt: '2026-12-15T10:00:00.000Z',
    totalItems: SAMPLE_ITEMS.length,
    items: SAMPLE_ITEMS,
  });

  const hit = await lookupLocalMasterCatalogByBarcode('89686010947');
  assert.equal(hit?.brand, 'Indomie');
});
