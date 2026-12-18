import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import express from 'express';
import {
  decodeHtmlEntities,
  extractWebSearchCandidatesFromBarcodeListHtml,
  extractWebSearchCandidatesFromDdgHtml,
  extractWebSearchCandidatesFromGoogleHtml,
  parseWebSnippetsToProduct,
  resolveBarcodeFromWebFallback,
} from './web-barcode-fallback.ts';
import { inferTaxonomyHintFromOpenFoodFacts } from './barcode-catalog-lookup.ts';
import { getMasterCatalogStore } from './master-catalog-db.ts';
import { mountMasterCatalogRoutes } from '../../server/master-catalog-routes.ts';
import { signSessionToken, verifySessionToken } from '../db/tenant-db.ts';

describe('Zero-AI Web/Google Barcode Fallback & Shared Master Catalog Contribution', () => {
  it('decodes HTML entities and extracts clean product snippets from DDG, Google, and Barcode-List HTML', () => {
    assert.equal(decodeHtmlEntities('Frisian Flag &amp; Susu 370g &#39;Gold&#39;'), "Frisian Flag & Susu 370g 'Gold'");

    const ddgHtml = `
      <div class="result__body">
        <a class="result__a" href="https://example.com">Jual Frisian Flag Kental Manis Putih 370g (8992753101207) | Tokopedia</a>
        <a class="result__snippet" href="https://example.com">Merek: Frisian Flag · Susu kental manis kaleng 370 gram.</a>
      </div>
      <div class="clear"></div>
    `;
    const ddgSnippets = extractWebSearchCandidatesFromDdgHtml(ddgHtml);
    assert.equal(ddgSnippets.length, 1);
    const parsedDdg = parseWebSnippetsToProduct('8992753101207', ddgSnippets);
    assert.ok(parsedDdg);
    assert.equal(parsedDdg.brands, 'Frisian Flag');
    assert.equal(parsedDdg.quantity, '370 gram');
    assert.ok(parsedDdg.productName.includes('Frisian Flag Kental Manis Putih'));

    const googleHtml = `
      <div><h3>Panadol Regular 10 Kaplet (Biru) - 8992695100207 - Redmed</h3>
      <span>Obat sakit kepala dan demam 1 strip 10 kaplet merek Panadol.</span></div>
    `;
    const googleSnippets = extractWebSearchCandidatesFromGoogleHtml(googleHtml);
    assert.equal(googleSnippets.length, 1);
    const parsedGoogle = parseWebSnippetsToProduct('8992695100207', googleSnippets);
    assert.ok(parsedGoogle);
    assert.equal(parsedGoogle.brands, 'Panadol');
    assert.equal(parsedGoogle.quantity, '10 kaplet');

    const blHtml = `<meta name="description" content="Barcode: 8999908000200 - Bodrex Tablet Sakit Kepala">`;
    const blSnippets = extractWebSearchCandidatesFromBarcodeListHtml(blHtml, '8999908000200');
    assert.equal(blSnippets.length, 1);
    assert.equal(blSnippets[0].title, 'Bodrex Tablet Sakit Kepala');
  });

  it('queries Open*Facts in parallel and returns OPEN_BEAUTY_FACTS without touching web search when found', async () => {
    const calledUrls: string[] = [];
    const mockFetch = (async (input: string | URL | Request) => {
      const url = String(input);
      calledUrls.push(url);
      if (url.includes('world.openbeautyfacts.org')) {
        return new Response(
          JSON.stringify({
            status: 1,
            product: {
              code: '8999999706111',
              product_name: 'Pepsodent Pasta Gigi Putih',
              brands: 'Pepsodent',
              quantity: '25 g',
              categories_tags: ['en:toothpastes'],
            },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ status: 0 }), { status: 404 });
    }) as typeof fetch;

    const result = await resolveBarcodeFromWebFallback('8999999706111', { fetchImpl: mockFetch });
    assert.equal(result.found, true);
    assert.equal(result.source, 'OPEN_BEAUTY_FACTS');
    assert.equal(result.product?.brands, 'Pepsodent');
    assert.equal(calledUrls.some((u) => u.includes('google.com')), false);
  });

  it('skips UPCitemdb HTTP 429 and falls through to Web/Google search fallback (0 AI tokens)', async () => {
    const mockFetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('openfoodfacts') || url.includes('openbeautyfacts') || url.includes('openproductsfacts') || url.includes('openpetfoodfacts')) {
        return new Response(JSON.stringify({ status: 0 }), { status: 404 });
      }
      if (url.includes('api.upcitemdb.com')) {
        return new Response(JSON.stringify({ code: 'EXCEED_LIMIT' }), { status: 429 });
      }
      if (url.includes('google.com/search')) {
        // Simulate Google JS challenge
        return new Response('<html><body>Please click here if you are not redirected enablejs</body></html>', { status: 200 });
      }
      if (url.includes('html.duckduckgo.com')) {
        return new Response(
          `<div class="result__body">
             <a class="result__a" href="#">Beli Bodrex Obat Sakit Kepala 4 Tablet 8999908000200 | Shopee Indonesia</a>
             <a class="result__snippet" href="#">Merek: Bodrex - Harga strip 4 tablet</a>
           </div><div class="clear"></div>`,
          { status: 200 },
        );
      }
      return new Response('', { status: 404 });
    }) as typeof fetch;

    const result = await resolveBarcodeFromWebFallback('8999908000200', { fetchImpl: mockFetch });
    assert.equal(result.found, true);
    assert.equal(result.source, 'GOOGLE_WEB_SEARCH');
    assert.equal(result.product?.brands, 'Bodrex');
    assert.equal(result.product?.quantity, '4 tablet');

    const hint = inferTaxonomyHintFromOpenFoodFacts(
      result.barcode,
      result.product!,
      'GOOGLE_WEB_SEARCH',
    );
    assert.equal(hint.categoryName, 'Obat Bebas & P3K');
    assert.equal(hint.productType, 'Obat Demam, Sakit Kepala & Nyeri');
  });

  it('rejects non-numeric barcodes cleanly without outbound requests', async () => {
    let called = false;
    const mockFetch = (async () => {
      called = true;
      return new Response('', { status: 500 });
    }) as typeof fetch;

    const invalid = await resolveBarcodeFromWebFallback('REF-CUSTOM-123', { fetchImpl: mockFetch });
    assert.equal(invalid.found, false);
    assert.equal(invalid.source, 'NONE');
    assert.equal(called, false);
  });

  it('correctly classifies personal care & baby products without false food/drink matches', () => {
    const nivea = inferTaxonomyHintFromOpenFoodFacts(
      '8999777000110',
      {
        code: '8999777000110',
        productName: 'Nivea EB night nourish Vit E super food 190 ml',
        brands: '',
        quantity: '190 ml',
        categoriesTags: [],
      },
      'OPEN_BEAUTY_FACTS',
    );
    assert.equal(nivea.categoryName, 'Perawatan Tubuh & Kosmetik');
    assert.equal(nivea.brand, 'Nivea');
    assert.notEqual(nivea.productType, 'Air Mineral');

    const cussons = inferTaxonomyHintFromOpenFoodFacts(
      '8998103010854',
      {
        code: '8998103010854',
        productName: 'Cusson milk bath 400 ml',
        brands: 'Cussons',
        quantity: '400 ml',
        categoriesTags: [],
      },
      'OPEN_BEAUTY_FACTS',
    );
    assert.equal(cussons.categoryName, 'Kebutuhan Bayi & Anak');
    assert.notEqual(cussons.productType, 'Susu UHT & Steril');

    const rokok = inferTaxonomyHintFromOpenFoodFacts(
      '8999909096004',
      {
        code: '8999909096004',
        productName: 'Sampoerna A Mild 16 Batang',
        brands: 'Sampoerna',
        quantity: '16 batang',
        categoriesTags: [],
      },
      'GOOGLE_WEB_SEARCH',
    );
    assert.equal(rokok.categoryName, 'Gas, Galon & Obat Harian');
    assert.equal(rokok.productType, 'Rokok, Korek Api & Lilin');
    assert.equal(rokok.unit, 'bungkus');

    const atk = inferTaxonomyHintFromOpenFoodFacts(
      '4970129727514',
      {
        code: '4970129727514',
        productName: 'Spidol Whiteboard Snowman BG-12 Hitam',
        brands: 'Snowman',
        quantity: '1 pcs',
        categoriesTags: [],
      },
      'GOOGLE_WEB_SEARCH',
    );
    assert.equal(atk.categoryName, 'Kertas & ATK');
    assert.equal(atk.productType, 'Pulpen, Pensil & Spidol');
    assert.equal(atk.brand, 'Snowman');

    const led = inferTaxonomyHintFromOpenFoodFacts(
      '8718696822883',
      {
        code: '8718696822883',
        productName: 'Philips LED Bulb MyCare 8W Putih',
        brands: 'Philips',
        quantity: '1 pcs',
        categoriesTags: [],
      },
      'GOOGLE_WEB_SEARCH',
    );
    assert.equal(led.categoryName, 'Elektronik Harian & Aksesoris HP');
    assert.equal(led.productType, 'Baterai & Lampu LED');
  });

  describe('Shared Master Catalog Auto-Contribution API (/api/catalog/master/contribute)', () => {
    let tmpDir: string;
    let prevDataRoot: string | undefined;

    beforeEach(() => {
      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kasirakun-contrib-'));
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

    it('saves user-added barcoded products for cross-tenant reuse without overwriting admin/curated entries', async () => {
      const store = getMasterCatalogStore(tmpDir);
      await store.getStats();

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

      const userAToken = signSessionToken({
        role: 'CUSTOMER',
        accountScope: 'REAL',
        ownerAccountId: 'user-a',
        email: 'tokoa@umkm.id',
        allowedTenantIds: ['t-a'],
        issuedAt: Date.now(),
      });

      const userBToken = signSessionToken({
        role: 'CUSTOMER',
        accountScope: 'REAL',
        ownerAccountId: 'user-b',
        email: 'tokob@umkm.id',
        allowedTenantIds: ['t-b'],
        issuedAt: Date.now(),
      });

      try {
        // 1. Rejects unauthenticated contribution
        const unauthRes = await fetch(`${baseUrl}/api/catalog/master/contribute`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ barcode: '8997777111222', name: 'Snack Unauth' }),
        });
        assert.equal(unauthRes.status, 401);

        // 2. Rejects internal REF- codes
        const refRes = await fetch(`${baseUrl}/api/catalog/master/contribute`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${userAToken}`,
          },
          body: JSON.stringify({ barcode: 'REF-LOCAL-01', name: 'Gula Curah Lokal' }),
        });
        assert.equal(refRes.status, 400);

        // 3. User A adds a genuinely new barcoded product -> stored as USER_CONTRIBUTED (201)
        const contribRes = await fetch(`${baseUrl}/api/catalog/master/contribute`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${userAToken}`,
          },
          body: JSON.stringify({
            barcode: '8997777111222',
            name: 'Keripik Tempe Malang Pedas 100 gram',
            categoryName: 'Camilan & Biskuit',
            productType: 'Keripik & Snack Gurih',
            brand: 'Tempe Malang',
            variant: 'Pedas',
            sizeLabel: '100 gram',
            unit: 'pcs',
            isTaxExempt: false,
          }),
        });
        assert.equal(contribRes.status, 201);
        const contribJson = (await contribRes.json()) as {
          ok: boolean;
          action: string;
          item: { source: string; name: string };
        };
        assert.equal(contribJson.ok, true);
        assert.equal(contribJson.action, 'INSERTED');
        assert.equal(contribJson.item.source, 'USER_CONTRIBUTED');

        // 4. User B immediately gets autofill when scanning 8997777111222
        const lookupRes = await fetch(`${baseUrl}/api/catalog/master/lookup/8997777111222`, {
          headers: { Authorization: `Bearer ${userBToken}` },
        });
        assert.equal(lookupRes.status, 200);
        const lookupJson = (await lookupRes.json()) as {
          found: boolean;
          product?: { name: string; brand: string; variant: string; source: string };
        };
        assert.equal(lookupJson.found, true);
        assert.equal(lookupJson.product?.name, 'Keripik Tempe Malang Pedas 100 gram');
        assert.equal(lookupJson.product?.brand, 'Tempe Malang');
        assert.equal(lookupJson.product?.variant, 'Pedas');
        assert.equal(lookupJson.product?.source, 'USER_CONTRIBUTED');

        // 5. Attempting to contribute over an existing curated product does NOT overwrite it
        const existingRes = await fetch(`${baseUrl}/api/catalog/master/contribute`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${userBToken}`,
          },
          body: JSON.stringify({
            barcode: '8996001321188',
            name: 'Kopiko Hijacked Name',
            categoryName: 'Umum',
          }),
        });
        assert.equal(existingRes.status, 200);
        const existingJson = (await existingRes.json()) as {
          action: string;
          item: { name: string; source: string };
        };
        assert.equal(existingJson.action, 'ALREADY_EXISTS');
        assert.equal(existingJson.item.name, 'Kopiko Coffee Candy 5 gram');
        assert.equal(existingJson.item.source, 'CURATED_ID');

        // 6. Concurrent submissions of the same barcode (including leading-zero variants) serialize safely without duplicates or overwrites
        const parallelResults = await Promise.all([
          store.contributeFromUser({
            barcode: '8991234567890',
            name: 'Produk Pertama Masuk',
            categoryName: 'Bahan Pokok',
          }),
          store.contributeFromUser({
            barcode: '08991234567890',
            name: 'Produk Kedua Duplikat Leading Zero',
            categoryName: 'Bahan Pokok',
          }),
          store.contributeFromUser({
            barcode: '8991234567890',
            name: 'Produk Ketiga Duplikat Persis',
            categoryName: 'Bahan Pokok',
          }),
        ]);
        const insertedCount = parallelResults.filter((r) => r.action === 'INSERTED').length;
        const alreadyExistsCount = parallelResults.filter((r) => r.action === 'ALREADY_EXISTS').length;
        assert.equal(insertedCount, 1);
        assert.equal(alreadyExistsCount, 2);

        const batchParallel = await Promise.all([
          store.contributeBatch([
            { barcode: '8995550001112', name: 'Garam Dapur Halus 250 gram', categoryName: 'Bumbu & Masakan' },
            { barcode: '8991234567890', name: 'Should Be Skipped Already Present', categoryName: 'Bahan Pokok' },
          ]),
          store.contributeBatch([
            { barcode: '08995550001112', name: 'Duplicate Leading Zero In Batch', categoryName: 'Bumbu & Masakan' },
            { barcode: '8995550002228', name: 'Gula Pasir Kemasan 1 kg', categoryName: 'Bahan Pokok' },
          ]),
        ]);
        const totalBatchInserted = batchParallel.reduce((s, r) => s + r.inserted, 0);
        const totalBatchSkipped = batchParallel.reduce((s, r) => s + r.skipped, 0);
        assert.equal(totalBatchInserted, 2);
        assert.equal(totalBatchSkipped, 2);

        const winner = await store.lookupByBarcode('8995550001112');
        assert.equal(winner?.name, 'Garam Dapur Halus 250 gram');
      } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    });
  });
});
