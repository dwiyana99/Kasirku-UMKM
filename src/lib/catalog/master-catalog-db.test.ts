import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import express from 'express';
import {
  MasterCatalogStore,
  clampMasterCatalogRecord,
  getMasterCatalogStore,
  normalizeMasterBarcodeKey,
} from './master-catalog-db.ts';
import {
  MASTER_CATALOG_SCALE_TARGET,
  buildBundledMasterCatalogSeeds,
} from './master-catalog-seed.ts';
import {
  lookupBarcodeForAutofill,
  mapMasterCatalogHitToAutofill,
} from './barcode-catalog-lookup.ts';
import { createInitialWorkspaces } from '../../data/seedData.ts';
import { mountMasterCatalogRoutes } from '../../server/master-catalog-routes.ts';
import { signSessionToken, verifySessionToken } from '../db/tenant-db.ts';

describe('MasterCatalogStore (50,000-Scale Indexed Master Catalog)', () => {
  let tmpDir: string;
  let prevDataRoot: string | undefined;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kasirakun-master-cat-'));
    prevDataRoot = process.env.KASIRAKUN_DATA_ROOT;
    process.env.KASIRAKUN_DATA_ROOT = tmpDir;
  });

  afterEach(() => {
    if (prevDataRoot === undefined) {
      delete process.env.KASIRAKUN_DATA_ROOT;
    } else {
      process.env.KASIRAKUN_DATA_ROOT = prevDataRoot;
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('auto-seeds full Indonesian retail catalog (sembako, ATK, obat bebas, kesehatan, rumah tangga, bumbu & bahan baku) with O(1) lookup', async () => {
    const store = new MasterCatalogStore(tmpDir);
    const stats = await store.getStats();

    assert.equal(stats.scaleTarget, MASTER_CATALOG_SCALE_TARGET);
    assert.equal(stats.scaleTarget, 50_000);
    assert.ok(stats.totalItems >= 1230, `Expected at least 1,230 bundled SKUs, got ${stats.totalItems}`);

    // Exact EAN-13 lookup
    const indomie = await store.lookupByBarcode('8996001600146');
    assert.ok(indomie, 'Expected curated EAN 8996001600146 to exist');

    // Leading-zero EAN variant resolves identically via normalized index
    const zeroPrefixed = await store.lookupByBarcode('08996001600146');
    assert.ok(zeroPrefixed);
    assert.equal(zeroPrefixed.id, indomie.id);
    assert.equal(normalizeMasterBarcodeKey('008996001600146'), normalizeMasterBarcodeKey('8996001600146'));

    // Kopiko 8996001321188 includes complete category, type, brand, variant, size & unit
    const kopiko = await store.lookupByBarcode('8996001321188');
    assert.ok(kopiko, 'Expected Kopiko EAN 8996001321188 in master catalog');
    assert.equal(kopiko.brand, 'Kopiko');
    assert.equal(kopiko.variant, 'Coffee Candy');
    assert.equal(kopiko.sizeLabel, '5 gram');
    assert.equal(kopiko.unit, 'pcs');
    assert.equal(kopiko.name, 'Kopiko Coffee Candy 5 gram');

    // Multi-token search across ATK, Obat Bebas, Kesehatan, Rumah Tangga, Bumbu & Bahan Baku
    const bumbuHits = await store.search({ query: 'saori tiram', limit: 10 });
    assert.ok(bumbuHits.items.length >= 1, 'Expected Saori search hit');

    const bahanHits = await store.search({ query: 'kopi arabika', limit: 10 });
    assert.ok(bahanHits.items.length >= 1, 'Expected raw coffee beans hit');

    const atkHits = await store.search({ query: 'pulpen standard', limit: 10 });
    assert.ok(atkHits.items.length >= 1, 'Expected ATK Pulpen Standard hit');
    assert.equal(atkHits.items[0].categoryName, 'Kertas & ATK');

    const hvsHits = await store.search({ query: 'kertas hvs sidu', limit: 10 });
    assert.ok(hvsHits.items.length >= 1, 'Expected ATK Kertas HVS SiDU hit');

    const obatHits = await store.search({ query: 'panadol', limit: 10 });
    assert.ok(obatHits.items.length >= 1, 'Expected OTC Panadol hit');
    assert.equal(obatHits.items[0].categoryName, 'Obat Bebas & P3K');

    const healthHits = await store.search({ query: 'enervon', limit: 10 });
    assert.ok(healthHits.items.length >= 1, 'Expected Vitamin Enervon-C hit');

    const maskerHits = await store.search({ query: 'masker medis', limit: 10 });
    assert.ok(maskerHits.items.length >= 1, 'Expected Masker Medis hit');

    const rumahHits = await store.search({ query: 'lampu led philips', limit: 10 });
    assert.ok(rumahHits.items.length >= 1, 'Expected Lampu LED Philips hit');

    const sapuHits = await store.search({ query: 'sapu ijuk', limit: 10 });
    assert.ok(sapuHits.items.length >= 1, 'Expected Sapu Ijuk hit');

    // Store autofill mapping onto TOKO_RETAIL and WARUNG_SEMBAKO resolves categories & specs cleanly
    const workspaces = createInitialWorkspaces();
    const retailWs = workspaces.find((w) => w.tenant.vertical === 'TOKO_RETAIL')!;
    const warungWs = workspaces.find((w) => w.tenant.vertical === 'WARUNG_SEMBAKO')!;

    const mappedAtk = mapMasterCatalogHitToAutofill(atkHits.items[0], retailWs);
    assert.equal(mappedAtk.categoryId, 'cat-rtl-atk');
    assert.equal(mappedAtk.brand, 'Standard');

    const mappedObatRetail = mapMasterCatalogHitToAutofill(obatHits.items[0], retailWs);
    assert.equal(mappedObatRetail.categoryId, 'cat-rtl-obat');

    const mappedObatWarung = mapMasterCatalogHitToAutofill(obatHits.items[0], warungWs);
    assert.ok(mappedObatWarung.categoryId, 'Expected OTC medicine to map cleanly onto WARUNG_SEMBAKO');

    // Verified Cigarette barcodes (Sampoerna, Gudang Garam, Djarum, Dji Sam Soe, Marlboro)
    const sampoerna = await store.lookupByBarcode('8999909096004');
    assert.ok(sampoerna, 'Expected Sampoerna A Mild 16 barcode 8999909096004');
    assert.equal(sampoerna.categoryName, 'Gas, Galon & Obat Harian');
    assert.equal(sampoerna.productType, 'Rokok, Korek Api & Lilin');
    assert.equal(sampoerna.brand, 'Sampoerna Mild');
    assert.equal(sampoerna.unit, 'bungkus');

    const suryaKaleng = await store.lookupByBarcode('8998989110501');
    assert.ok(suryaKaleng, 'Expected Gudang Garam Surya Kaleng 50 barcode');
    assert.equal(suryaKaleng.categoryName, 'Gas, Galon & Obat Harian');
    assert.equal(suryaKaleng.productType, 'Rokok, Korek Api & Lilin');
    assert.equal(suryaKaleng.unit, 'kaleng');

    const djarumSuper = await store.lookupByBarcode('8991906101026');
    assert.ok(djarumSuper, 'Expected Djarum Super 16 barcode 8991906101026');
    assert.equal(djarumSuper.brand, 'Djarum Super');

    const djiSamSoeSp = await store.lookupByBarcode('8999909028999');
    assert.ok(djiSamSoeSp);
    assert.equal(djiSamSoeSp.productType, 'Rokok, Korek Api & Lilin');

    // Verified ATK barcodes (SiDU, PaperOne, Standard AE7, Snowman, Joyko, Kenko)
    const siduA4 = await store.lookupByBarcode('8991389291078');
    assert.ok(siduA4, 'Expected SiDU A4 70gsm barcode 8991389291078');
    assert.equal(siduA4.categoryName, 'Kertas & ATK');
    assert.equal(siduA4.brand, 'Sinar Dunia (SiDU)');
    assert.equal(siduA4.unit, 'rim');

    const paperOne = await store.lookupByBarcode('8993242596955');
    assert.ok(paperOne, 'Expected PaperOne A4 70gsm override');
    assert.equal(paperOne.categoryName, 'Kertas & ATK');

    const ae7 = await store.lookupByBarcode('8995026900804');
    assert.ok(ae7, 'Expected Pulpen Standard AE7 barcode 8995026900804');
    assert.equal(ae7.categoryName, 'Kertas & ATK');
    assert.equal(ae7.brand, 'Standard');

    const joykoCalc = await store.lookupByBarcode('8993988047407');
    assert.ok(joykoCalc);
    assert.equal(joykoCalc.categoryName, 'Kertas & ATK');

    // Verified retail & OTC additions
    const philipsLed = await store.lookupByBarcode('8718696822883');
    assert.ok(philipsLed, 'Expected Philips LED 8W barcode');
    assert.equal(philipsLed.categoryName, 'Elektronik Harian & Aksesoris HP');

    const betadine = await store.lookupByBarcode('8992843100608');
    assert.ok(betadine);
    assert.equal(betadine.categoryName, 'Obat Bebas & P3K');
  });

  it('runs 1-click idempotent sync while preserving admin-edited products', async () => {
    const store = new MasterCatalogStore(tmpDir);

    const created = await store.upsertItem({
      barcode: '8999999123457',
      name: 'Minyak Goreng Curah Spesial 1L',
      categoryName: 'Bahan Pokok',
      brand: 'Berkah Pangan',
      sizeLabel: '1 Liter',
      unit: 'liter',
      verticalScope: 'BUMBU_POKOK',
      isTaxExempt: true,
      isAdminEdited: true,
    });
    assert.equal(created.action, 'INSERTED');

    // Edit an existing curated SKU & mark isAdminEdited = true
    const saoriSearch = await store.search({ query: 'saori', limit: 5 });
    const target = saoriSearch.items[0];
    assert.ok(target);
    await store.upsertItem({
      id: target.id,
      barcode: target.barcode,
      name: 'Saori Saus Tiram Custom Admin Edition',
      categoryName: target.categoryName,
      brand: target.brand,
      sizeLabel: target.sizeLabel,
      unit: target.unit,
      isAdminEdited: true,
    });

    const syncRes = await store.syncFromCenter({ fetchOpenFoodFacts: false });
    assert.equal(syncRes.ok, true);
    assert.ok(syncRes.skippedAdminEdited >= 1, 'Admin-edited item must not be overwritten by 1-click sync');

    const afterSync = await store.lookupByBarcode(target.barcode);
    assert.equal(afterSync?.name, 'Saori Saus Tiram Custom Admin Edition');
  });

  it('imports bulk CSV items, filters invalid entries, and updates stats cleanly', async () => {
    const store = new MasterCatalogStore(tmpDir);
    const before = (await store.getStats()).totalItems;

    const bulk = await store.bulkImportItems([
      {
        barcode: '8991234567893',
        name: 'Kerupuk Udang Sidoarjo 250g',
        categoryName: 'Makanan Ringan',
        brand: 'Sidoarjo Jaya',
        sizeLabel: '250g',
        unit: 'pcs',
      },
      {
        barcode: '12', // invalid short barcode
        name: 'Invalid Too Short',
        categoryName: 'Umum',
      },
      {
        barcode: 'REF-REMPAH-009',
        name: 'Kapulaga Putih Bubuk 100g',
        categoryName: 'Bumbu & Masakan',
        brand: 'Rempah Nusantara',
        sizeLabel: '100g',
        unit: 'pcs',
        verticalScope: 'BUMBU_POKOK',
        itemType: 'RAW_MATERIAL',
        isTaxExempt: true,
      },
    ]);

    assert.equal(bulk.inserted, 2);
    assert.equal(bulk.skipped, 1);
    assert.equal(bulk.totalAfter, before + 2);

    const rempah = await store.lookupByBarcode('REF-REMPAH-009');
    assert.ok(rempah);
    assert.equal(rempah.itemType, 'RAW_MATERIAL');
    assert.equal(rempah.isTaxExempt, true);
  });

  it('resolves DB-first lookup via API before falling back to manual entry for unknown barcodes', async () => {
    const store = getMasterCatalogStore(tmpDir);
    await store.upsertItem({
      barcode: '8994444555661',
      name: 'Nusantara Rasa Kecap Manis Pedas 275ml',
      categoryName: 'Bumbu & Masakan',
      productType: 'Kecap Manis',
      brand: 'Nusantara Rasa',
      variant: 'Manis Pedas',
      sizeLabel: '275ml',
      unit: 'botol',
      verticalScope: 'BUMBU_POKOK',
    });

    const app = express();
    app.use(express.json());
    mountMasterCatalogRoutes(app, {
      extractSessionFromRequest: (req) => {
        const auth = String(req.headers.authorization || '');
        if (!auth.startsWith('Bearer ')) return null;
        return verifySessionToken(auth.slice(7).trim());
      },
    });

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    const token = signSessionToken({
      role: 'CUSTOMER',
      accountScope: 'DEMO',
      ownerAccountId: 'cust-test',
      email: 'owner@test.id',
      allowedTenantIds: ['t-test'],
      issuedAt: Date.now(),
    });

    try {
      const hitRes = await fetch(`${baseUrl}/api/catalog/master/lookup/8994444555661`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(hitRes.status, 200);
      const hitJson = (await hitRes.json()) as {
        found: boolean;
        product?: Parameters<typeof mapMasterCatalogHitToAutofill>[0];
      };
      assert.equal(hitJson.found, true);
      assert.equal(hitJson.product?.name, 'Nusantara Rasa Kecap Manis Pedas 275ml');
      assert.equal(hitJson.product?.variant, 'Manis Pedas');

      const sampleWorkspace = createInitialWorkspaces()[0];
      const mapped = mapMasterCatalogHitToAutofill(hitJson.product!, sampleWorkspace);
      assert.equal(mapped.found, true);
      assert.equal(mapped.source, 'MASTER_CATALOG_DB');
      assert.equal(mapped.variant, 'Manis Pedas');
      assert.equal(mapped.name, 'Nusantara Rasa Kecap Manis Pedas 275ml');

      // Unknown unbarcoded/new code falls back cleanly to manual entry without fabricating fake barcodes
      const unknown = await lookupBarcodeForAutofill({
        barcode: '8990000999881',
        workspace: sampleWorkspace,
      });
      assert.equal(unknown.found, false);
      assert.equal(unknown.source, 'NONE');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('keeps all bundled seeds and clamped records safely within PostgreSQL column limits', () => {
    const seeds = buildBundledMasterCatalogSeeds();
    assert.ok(seeds.length >= 2400, `Expected full bundled catalog (>= 2400), got ${seeds.length}`);
    assert.equal(
      seeds.some((s) => s.barcode === '9786022504085'),
      false,
      'Corrupted OpenFoodFacts spam entry 9786022504085 must not remain in bundled seeds',
    );

    for (const s of seeds) {
      assert.ok(s.barcode.length <= 40, `Barcode too long: ${s.barcode}`);
      assert.ok((s.skuRef || '').length <= 60, `skuRef too long: ${s.barcode}`);
      assert.ok(s.name.length <= 200, `name too long: ${s.barcode}`);
      assert.ok(s.categoryName.length <= 120, `categoryName too long: ${s.barcode}`);
      assert.ok(s.productType.length <= 120, `productType too long: ${s.barcode}`);
      assert.ok(s.brand.length <= 120, `brand too long: ${s.barcode}`);
      assert.ok((s.variant || '').length <= 120, `variant too long: ${s.barcode}`);
      assert.ok(s.sizeLabel.length <= 80, `sizeLabel too long: ${s.barcode}`);
      assert.ok(s.unit.length <= 30, `unit too long: ${s.barcode}`);
    }

    const now = new Date().toISOString();
    const clamped = clampMasterCatalogRecord({
      id: 'test-clamp-id',
      barcode: '8'.repeat(60),
      skuRef: 'S'.repeat(80),
      name: 'N'.repeat(260),
      normalizedName: 'n'.repeat(300),
      categoryName: 'C'.repeat(160),
      productType: 'P'.repeat(150),
      brand: 'B'.repeat(150),
      variant: 'V'.repeat(150),
      sizeLabel: 'Z'.repeat(280),
      unit: 'U'.repeat(50),
      verticalScope: 'RETAIL_SEMBAKO',
      itemType: 'RETAIL_GOODS',
      isTaxExempt: false,
      source: 'USER_CONTRIBUTED',
      isAdminEdited: false,
      createdAt: now,
      updatedAt: now,
    });

    assert.equal(clamped.barcode.length, 40);
    assert.equal(clamped.skuRef.length, 60);
    assert.equal(clamped.name.length, 200);
    assert.equal(clamped.normalizedName.length, 220);
    assert.equal(clamped.categoryName.length, 120);
    assert.equal(clamped.productType.length, 120);
    assert.equal(clamped.brand.length, 120);
    assert.equal(clamped.variant.length, 120);
    assert.equal(clamped.sizeLabel.length, 80);
    assert.equal(clamped.unit.length, 30);
  });
});
