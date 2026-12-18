import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createInitialWorkspaces } from '../../data/seedData.ts';
import {
  findVerifiedIndonesianBarcode,
  inferTaxonomyHintFromOpenFoodFacts,
  isSameBarcodeNumber,
  lookupBarcodeForAutofill,
  mapBarcodeHintToWorkspaceTaxonomy,
  normalizeQuantityLabel,
  saveLearnedBarcodeMapping,
} from './barcode-catalog-lookup.ts';
import { upgradeWorkspaceRetailPresetsIfNeeded } from './taxonomy-presets.ts';
import { listPendingMasterContributions } from '../offline/local-master-catalog.ts';

function getWarungWorkspace() {
  const raw = createInitialWorkspaces().find((w) => w.tenant.vertical === 'WARUNG_SEMBAKO');
  assert.ok(raw, 'Warung Sembako seed workspace must exist');
  return upgradeWorkspaceRetailPresetsIfNeeded(raw);
}

describe('Deterministic Factory Barcode Lookup & Taxonomy Mapper', () => {
  it('normalizes UPC-12 and EAN-13 leading-zero variants accurately', () => {
    assert.equal(isSameBarcodeNumber('089686010947', '0089686010947'), true);
    assert.equal(isSameBarcodeNumber('8996001600146', '8996001600146'), true);
    assert.equal(isSameBarcodeNumber('8996001600146', '8996001600269'), false);
  });

  it('normalizes raw package quantities into KasirAkun standard Indonesian units', () => {
    assert.deepEqual(normalizeQuantityLabel('350ml'), { sizeLabel: '350 ml', unitKind: 'ml' });
    assert.deepEqual(normalizeQuantityLabel('1.5 L'), { sizeLabel: '1.5 liter', unitKind: 'liter' });
    assert.deepEqual(normalizeQuantityLabel('85 g'), { sizeLabel: '85 gram', unitKind: 'gram' });
    assert.deepEqual(normalizeQuantityLabel('5 kg'), { sizeLabel: '5 kg', unitKind: 'kg' });
  });

  it('resolves verified Indonesian EAN-13 Teh Pucuk Harum directly to Warung Sembako cascading taxonomy', async () => {
    const ws = getWarungWorkspace();
    const res = await lookupBarcodeForAutofill({
      barcode: '8996001600146',
      workspace: ws,
    });

    assert.equal(res.found, true);
    assert.equal(res.source, 'VERIFIED_ID_REGISTRY');
    assert.equal(res.categoryName, 'Minuman Kemasan');
    assert.ok(res.categoryId, 'Matched workspace categoryId must be populated');
    assert.equal(res.productType, 'Teh & Minuman Siap Minum');
    assert.equal(res.brand, 'Teh Pucuk Harum');
    assert.equal(res.sizeLabel, '350 ml');
    assert.equal(res.unit, 'botol');
    assert.equal(res.name, 'Teh Pucuk Harum Jasmine 350 ml');
  });

  it('detects existing store duplicate barcode in Tier 0 before catalog autofill', async () => {
    const ws = getWarungWorkspace();
    // 089686010947 is Indomie Goreng Original in Warung Sembako seed
    const duplicate = await lookupBarcodeForAutofill({
      barcode: '0089686010947',
      workspace: ws,
    });
    assert.equal(duplicate.found, true);
    assert.equal(duplicate.source, 'STORE_EXISTING');
    assert.equal(duplicate.existingStoreProduct?.id, 'prod-w-mie');

    // Excluding self falls through to verified registry
    const selfExcluded = await lookupBarcodeForAutofill({
      barcode: '0089686010947',
      workspace: ws,
      excludeProductId: 'prod-w-mie',
    });
    assert.equal(selfExcluded.found, true);
    assert.equal(selfExcluded.source, 'VERIFIED_ID_REGISTRY');
    assert.equal(selfExcluded.brand, 'Indomie');
    assert.equal(selfExcluded.productType, 'Mie Instan');
  });

  it('maps live Open Food Facts payloads into structured Indonesian taxonomy without AI tokens', () => {
    const ws = getWarungWorkspace();
    const offWaterHint = inferTaxonomyHintFromOpenFoodFacts('8996001600269', {
      code: '8996001600269',
      productName: 'Air Mineral',
      brands: 'Le Minerale',
      quantity: '600 ml',
      categoriesTags: ['en:beverages', 'en:waters', 'en:mineral-waters'],
    });
    const mappedWater = mapBarcodeHintToWorkspaceTaxonomy(offWaterHint, ws);
    assert.equal(mappedWater.categoryName, 'Minuman Kemasan');
    assert.equal(mappedWater.productType, 'Air Mineral');
    assert.equal(mappedWater.brand, 'Le Minerale');
    assert.equal(mappedWater.sizeLabel, '600 ml');
    assert.equal(mappedWater.unit, 'botol');

    const offOilHint = inferTaxonomyHintFromOpenFoodFacts('8992761000001', {
      code: '8992761000001',
      productName: 'Bimoli Minyak Goreng Klasik',
      brands: 'Bimoli',
      quantity: '2 L',
      categoriesTags: ['en:fats', 'en:vegetable-oils', 'en:cooking-oils'],
    });
    const mappedOil = mapBarcodeHintToWorkspaceTaxonomy(offOilHint, ws);
    assert.equal(mappedOil.categoryName, 'Bahan Pokok');
    assert.equal(mappedOil.productType, 'Minyak Goreng');
    assert.equal(mappedOil.brand, 'Bimoli');
    assert.equal(mappedOil.sizeLabel, '2 liter');
    assert.equal(mappedOil.unit, 'pouch');

    const offRiceHint = inferTaxonomyHintFromOpenFoodFacts('8992761999999', {
      code: '8992761999999',
      productName: 'Beras Pandan Wangi',
      brands: 'Topi Koki',
      quantity: '5 kg',
      categoriesTags: ['en:rices'],
    });
    assert.equal(offRiceHint.isTaxExempt, true);
    assert.equal(offRiceHint.productType, 'Beras');
  });

  it('handles unknown/non-existent barcodes gracefully with found=false', async () => {
    const ws = getWarungWorkspace();
    const res = await lookupBarcodeForAutofill({
      barcode: '8999999999991',
      workspace: ws,
    });
    assert.equal(res.found, false);
    assert.equal(res.source, 'NONE');
  });

  it('recalls learned store barcodes from localStorage cache instantaneously', async () => {
    const store = new Map<string, string>();
    const prevWindow = (globalThis as Record<string, unknown>).window;
    (globalThis as Record<string, unknown>).window = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
      },
    };

    try {
      const ws = getWarungWorkspace();
      saveLearnedBarcodeMapping({
        barcode: '8998888777766',
        name: 'Kecap Bango Manis 275 ml',
        categoryName: 'Bumbu & Masakan',
        productType: 'Kecap & Saus Sambal',
        brand: 'Kecap Bango',
        sizeLabel: '275 ml',
        unit: 'botol',
        isTaxExempt: false,
      });

      const resolved = await lookupBarcodeForAutofill({
        barcode: '8998888777766',
        workspace: ws,
      });
      assert.equal(resolved.found, true);
      assert.equal(resolved.source, 'LEARNED_STORE_CACHE');
      assert.equal(resolved.categoryName, 'Bumbu & Masakan');
      assert.equal(resolved.productType, 'Kecap & Saus Sambal');
      assert.equal(resolved.brand, 'Kecap Bango');
      assert.equal(resolved.sizeLabel, '275 ml');
      assert.equal(resolved.unit, 'botol');
      assert.equal(resolved.name, 'Kecap Bango Manis 275 ml');
    } finally {
      if (prevWindow === undefined) {
        delete (globalThis as Record<string, unknown>).window;
      } else {
        (globalThis as Record<string, unknown>).window = prevWindow;
      }
    }
  });

  it('resolves Bear Brand 8992696404441 when not conflicting with store inventory', () => {
    const entry = findVerifiedIndonesianBarcode('8992696404441');
    assert.ok(entry);
    assert.equal(entry.brand, 'Bear Brand');
    assert.equal(entry.sizeLabel, '189 ml');
    assert.equal(entry.unit, 'kaleng');
  });

  it('resolves Kopiko 8996001321188 with complete variant and brand-first name, and preserves unseen variants automatically', async () => {
    const ws = getWarungWorkspace();
    const kopiko = await lookupBarcodeForAutofill({
      barcode: '8996001321188',
      workspace: ws,
    });
    assert.equal(kopiko.found, true);
    assert.equal(kopiko.brand, 'Kopiko');
    assert.equal(kopiko.variant, 'Coffee Candy');
    assert.equal(kopiko.sizeLabel, '5 gram');
    assert.equal(kopiko.unit, 'pcs');
    assert.equal(kopiko.name, 'Kopiko Coffee Candy 5 gram');

    // Unseen custom variant not in preset options must be kept verbatim and included in auto-built name
    const mappedCustom = mapBarcodeHintToWorkspaceTaxonomy(
      {
        barcode: '8996001321199',
        name: 'Kopiko 5 gram',
        categoryName: 'Camilan & Biskuit',
        productType: 'Permen & Es Krim',
        brand: 'Kopiko',
        variant: 'Kopi Susu Gula Aren',
        sizeLabel: '5 gram',
        unit: 'pcs',
        isTaxExempt: false,
        source: 'OPEN_FOOD_FACTS',
      },
      ws
    );
    assert.equal(mappedCustom.variant, 'Kopi Susu Gula Aren');
    assert.equal(mappedCustom.name, 'Kopiko Kopi Susu Gula Aren 5 gram');
  });

  it('never calls Neon Master Catalog lookup or contribute API during scan/save by default (even in REALTIME mode)', async () => {
    const store = new Map<string, string>();
    store.set('kasirakun_active_sync_mode_v1', 'REALTIME');
    const prevWindow = (globalThis as Record<string, unknown>).window;
    const prevFetch = globalThis.fetch;
    const calledUrls: string[] = [];

    (globalThis as Record<string, unknown>).window = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
      },
    };
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      calledUrls.push(url);
      return new Response(JSON.stringify({ found: false }), { status: 200 });
    }) as typeof fetch;

    try {
      const ws = getWarungWorkspace();
      const lookupRes = await lookupBarcodeForAutofill({
        barcode: '8994444555666',
        workspace: ws,
        authToken: 'dummy-token',
      });
      assert.equal(lookupRes.found, false);
      assert.equal(lookupRes.source, 'NONE');
      assert.equal(
        calledUrls.some((u) => u.includes('/api/catalog/master/lookup')),
        false,
        'Unknown barcode scan must NEVER hit Neon /api/catalog/master/lookup',
      );

      saveLearnedBarcodeMapping({
        barcode: '8994444555666',
        name: 'Kopi Tubruk Nusantara 165 gram',
        categoryName: 'Minuman Kemasan',
        productType: 'Kopi & Minuman Serbuk',
        brand: 'Kapal Api',
        sizeLabel: '165 gram',
        unit: 'bungkus',
        authToken: 'dummy-token',
      });

      assert.equal(
        calledUrls.some((u) => u.includes('/api/catalog/master/contribute')),
        false,
        'Saving new product must queue locally and NEVER wake Neon immediately unless immediateRemote=true',
      );

      // Wait a microtask tick for async queuePendingMasterContribution(payload) to persist
      await new Promise((r) => setTimeout(r, 20));
      const pendingList = await listPendingMasterContributions();
      const queued = pendingList.find((p) => p.barcode === '8994444555666');
      assert.equal(
        queued?.name,
        'Kopi Tubruk Nusantara 165 gram',
        'New barcoded product must be queued in pending contribution store for backup flush',
      );

      // Re-scanning locally resolves immediately with 0 network calls
      const beforeSecondScanCount = calledUrls.length;
      const reScan = await lookupBarcodeForAutofill({
        barcode: '8994444555666',
        workspace: ws,
        authToken: 'dummy-token',
      });
      assert.equal(reScan.found, true);
      assert.equal(reScan.source, 'LEARNED_STORE_CACHE');
      assert.equal(calledUrls.length, beforeSecondScanCount);
    } finally {
      globalThis.fetch = prevFetch;
      if (prevWindow === undefined) {
        delete (globalThis as Record<string, unknown>).window;
      } else {
        (globalThis as Record<string, unknown>).window = prevWindow;
      }
    }
  });
});
