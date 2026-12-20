/**
 * Master Product Catalog Hub & DB-First Lookup Routes
 *
 * - Authenticated tenant users & cashiers:
 *   GET  /api/catalog/master/lookup/:barcode
 *   GET  /api/catalog/master/search
 *   POST /api/catalog/master/contribute
 * - Master Admin only:
 *   GET    /api/master/catalog/stats
 *   GET    /api/master/catalog/items
 *   POST   /api/master/catalog/sync
 *   POST   /api/master/catalog/import
 *   POST   /api/master/catalog/items
 *   PATCH  /api/master/catalog/items/:id
 *   DELETE /api/master/catalog/items/:id
 */

import type express from 'express';
import zlib from 'node:zlib';
import { z } from 'zod';
import { getCurrentSession, type UnifiedCurrentSession } from '../lib/auth.ts';
import type { SignedSessionPayload } from '../lib/db/tenant-db.ts';
import { getMasterCatalogStore } from '../lib/catalog/master-catalog-db.ts';

const VERTICAL_SCOPE_ENUM = [
  'RETAIL_SEMBAKO',
  'ATK_ALAT_TULIS',
  'OBAT_KESEHATAN',
  'RUMAH_TANGGA',
  'FNB_BAHAN_BAKU',
  'BUMBU_POKOK',
  'LAUNDRY_HOME',
  'PET_CARE',
  'BANGUNAN_UMUM',
] as const;

const masterItemBodySchema = z.object({
  barcode: z.string().trim().min(4, 'Barcode/SKU minimal 4 karakter.').max(40),
  skuRef: z.string().trim().max(60).optional().default(''),
  name: z.string().trim().min(2, 'Nama produk minimal 2 karakter.').max(200),
  categoryName: z.string().trim().min(2, 'Kategori produk wajib diisi.').max(120),
  productType: z.string().trim().max(120).optional().default(''),
  brand: z.string().trim().max(120).optional().default(''),
  variant: z.string().trim().max(120).optional().default(''),
  sizeLabel: z.string().trim().max(80).optional().default(''),
  unit: z.string().trim().max(30).optional().default('pcs'),
  verticalScope: z.enum(VERTICAL_SCOPE_ENUM).optional().default('RETAIL_SEMBAKO'),
  itemType: z.enum(['RETAIL_GOODS', 'RAW_MATERIAL']).optional().default('RETAIL_GOODS'),
  isTaxExempt: z.boolean().optional().default(false),
});

const syncBodySchema = z.object({
  fetchOpenFoodFacts: z.boolean().optional().default(true),
  maxRemotePages: z.number().int().min(1).max(3).optional().default(1),
});

const bulkImportSchema = z.object({
  items: z.array(masterItemBodySchema).min(1).max(2000),
  source: z.enum(['CSV_IMPORT', 'CURATED_ID', 'MASTER_MANUAL']).optional().default('CSV_IMPORT'),
});

const contributeItemSchema = z.object({
  barcode: z
    .string()
    .trim()
    .min(6, 'Kode barcode minimal 6 karakter.')
    .max(40, 'Kode barcode maksimal 40 karakter.')
    .regex(/^[a-zA-Z0-9._-]{6,40}$/, 'Format barcode tidak valid.')
    .refine(
      (val) => !val.toUpperCase().startsWith('REF-'),
      'Kode referensi internal tidak dapat dikontribusikan ke barcode global.',
    ),
  name: z.string().trim().min(2, 'Nama produk minimal 2 karakter.').max(200),
  categoryName: z.string().trim().max(120).optional().default('Umum'),
  productType: z.string().trim().max(120).optional().default(''),
  brand: z.string().trim().max(120).optional().default(''),
  variant: z.string().trim().max(120).optional().default(''),
  sizeLabel: z.string().trim().max(80).optional().default(''),
  unit: z.string().trim().max(30).optional().default('pcs'),
  verticalScope: z.enum(VERTICAL_SCOPE_ENUM).optional(),
  isTaxExempt: z.boolean().optional().default(false),
});

export interface MountMasterCatalogRoutesDeps {
  extractSessionFromRequest: (req: express.Request) => SignedSessionPayload | null;
}

export function mountMasterCatalogRoutes(
  app: express.Express,
  deps: MountMasterCatalogRoutesDeps,
): void {
  const { extractSessionFromRequest } = deps;

  const requireAuthSession = async (
    req: express.Request,
    res: express.Response,
  ): Promise<UnifiedCurrentSession | null> => {
    const session = await getCurrentSession(req, extractSessionFromRequest);
    if (!session) {
      res.status(401).json({ error: 'Silakan masuk terlebih dahulu untuk mengakses Katalog Pusat.' });
      return null;
    }
    return session;
  };

  const requireMasterSession = async (
    req: express.Request,
    res: express.Response,
  ): Promise<UnifiedCurrentSession | null> => {
    const session = await getCurrentSession(req, extractSessionFromRequest);
    if (!session) {
      res.status(401).json({ error: 'Autentikasi Master Admin diperlukan.' });
      return null;
    }
    if (session.role !== 'MASTER_ADMIN') {
      res.status(403).json({ error: 'Hanya Master Admin yang berwenang mengelola Katalog Pusat.' });
      return null;
    }
    return session;
  };

  // User/POS DB-First Barcode Lookup
  app.get('/api/catalog/master/lookup/:barcode', async (req, res) => {
    const session = await requireAuthSession(req, res);
    if (!session) return;

    const rawBarcode = String(req.params.barcode || '').trim();
    if (!/^[a-zA-Z0-9._-]{4,40}$/.test(rawBarcode)) {
      return res.status(400).json({
        found: false,
        error: 'Format kode barcode atau SKU tidak valid.',
      });
    }

    const store = getMasterCatalogStore();
    const hit = await store.lookupByBarcode(rawBarcode);
    if (!hit) {
      return res.status(200).json({ found: false, barcode: rawBarcode });
    }
    return res.status(200).json({
      found: true,
      barcode: hit.barcode,
      source: 'MASTER_CATALOG_DB',
      product: hit,
    });
  });

  // User/POS Search in Master Catalog (Name, Brand, Category, Ingredients, Spices)
  app.get('/api/catalog/master/search', async (req, res) => {
    const session = await requireAuthSession(req, res);
    if (!session) return;

    const query = String(req.query.q || '').trim().slice(0, 120);
    const category = String(req.query.category || '').trim().slice(0, 120);
    const verticalScope = String(req.query.verticalScope || '').trim().slice(0, 40);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit || 20)));
    const offset = Math.max(0, Number(req.query.offset || 0));

    const store = getMasterCatalogStore();
    const result = await store.search({ query, category, verticalScope, limit, offset });
    return res.status(200).json(result);
  });

  // User/POS Single-Pull Master Catalog Bundle (ETag + Gzip compressed for Local IndexedDB Cache)
  app.get('/api/catalog/master/bundle', async (req, res) => {
    const session = await requireAuthSession(req, res);
    if (!session) return;

    const sinceRevision = String(req.query.sinceRevision || '').trim() || null;
    const store = getMasterCatalogStore();
    const bundle = await store.exportBundle(sinceRevision);
    const etag = `W/"${bundle.revision}"`;

    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'private, max-age=300, stale-while-revalidate=3600');
    res.setHeader('Vary', 'Accept-Encoding, Authorization');

    const ifNoneMatch = String(req.headers['if-none-match'] || '').trim();
    if (ifNoneMatch && ifNoneMatch === etag) {
      return res.status(304).end();
    }

    const jsonStr = JSON.stringify(bundle);
    const acceptEncoding = String(req.headers['accept-encoding'] || '').toLowerCase();
    if (acceptEncoding.includes('gzip') && jsonStr.length >= 16_384) {
      const gzipped = zlib.gzipSync(Buffer.from(jsonStr, 'utf8'));
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Encoding', 'gzip');
      return res.status(200).send(gzipped);
    }

    return res.status(200).json(bundle);
  });

  // User/POS Batch Auto-Contribution (flushed in 1 request during daily backup)
  app.post('/api/catalog/master/contribute-batch', async (req, res) => {
    const session = await requireAuthSession(req, res);
    if (!session) return;

    const batchSchema = z.object({
      items: z.array(contributeItemSchema).max(200),
    });
    const parsed = batchSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({
        ok: false,
        error: parsed.error.issues[0]?.message || 'Payload kontribusi batch tidak valid.',
      });
    }

    const store = getMasterCatalogStore();
    const result = await store.contributeBatch(parsed.data.items);
    return res.status(200).json({
      ok: true,
      inserted: result.inserted,
      skipped: result.skipped,
    });
  });

  // User/POS Auto-Contribution: Persist newly added barcoded items to Master Catalog (non-destructive)
  app.post('/api/catalog/master/contribute', async (req, res) => {
    const session = await requireAuthSession(req, res);
    if (!session) return;

    const parsed = contributeItemSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({
        ok: false,
        error: parsed.error.issues[0]?.message || 'Data kontribusi barang tidak valid.',
      });
    }

    try {
      const store = getMasterCatalogStore();
      const saved = await store.contributeFromUser(parsed.data);
      return res.status(saved.action === 'INSERTED' ? 201 : 200).json({
        ok: true,
        action: saved.action,
        item: saved.item,
      });
    } catch (err) {
      return res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Gagal berkontribusi ke Katalog Pusat.',
      });
    }
  });

  // Master Admin Stats & Capacity
  app.get('/api/master/catalog/stats', async (req, res) => {
    const session = await requireMasterSession(req, res);
    if (!session) return;

    const store = getMasterCatalogStore();
    const stats = await store.getStats();
    return res.status(200).json(stats);
  });

  // Master Admin Paginated List / Filter
  app.get('/api/master/catalog/items', async (req, res) => {
    const session = await requireMasterSession(req, res);
    if (!session) return;

    const query = String(req.query.q || '').trim().slice(0, 120);
    const category = String(req.query.category || '').trim().slice(0, 120);
    const verticalScope = String(req.query.verticalScope || '').trim().slice(0, 40);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 25)));
    const offset = Math.max(0, Number(req.query.offset || 0));

    const store = getMasterCatalogStore();
    const result = await store.search({ query, category, verticalScope, limit, offset });
    return res.status(200).json(result);
  });

  // Master Admin 1-Click Sync from Center
  app.post('/api/master/catalog/sync', async (req, res) => {
    const session = await requireMasterSession(req, res);
    if (!session) return;

    const parsed = syncBodySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: 'Parameter sinkronisasi tidak valid.' });
    }

    const store = getMasterCatalogStore();
    const syncResult = await store.syncFromCenter(parsed.data);
    const stats = await store.getStats();
    return res.status(200).json({
      ...syncResult,
      stats,
    });
  });

  // Master Admin Bulk Import (JSON / Parsed CSV)
  app.post('/api/master/catalog/import', async (req, res) => {
    const session = await requireMasterSession(req, res);
    if (!session) return;

    const parsed = bulkImportSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Data impor katalog tidak valid. Pastikan barcode dan nama barang terisi.',
        details: parsed.error.flatten().fieldErrors,
      });
    }

    const store = getMasterCatalogStore();
    const outcome = await store.bulkImportItems(parsed.data.items, parsed.data.source);
    const stats = await store.getStats();
    return res.status(200).json({
      ok: true,
      ...outcome,
      stats,
    });
  });

  // Master Admin Create/Upsert Item
  app.post('/api/master/catalog/items', async (req, res) => {
    const session = await requireMasterSession(req, res);
    if (!session) return;

    const parsed = masterItemBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Data produk master tidak valid.',
      });
    }

    try {
      const store = getMasterCatalogStore();
      const saved = await store.upsertItem({
        ...parsed.data,
        source: 'MASTER_MANUAL',
        isAdminEdited: true,
      });
      const stats = await store.getStats();
      return res.status(saved.action === 'INSERTED' ? 201 : 200).json({
        ok: true,
        action: saved.action,
        item: saved.item,
        stats,
      });
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menyimpan produk master.',
      });
    }
  });

  // Master Admin Update Item
  app.patch('/api/master/catalog/items/:id', async (req, res) => {
    const session = await requireMasterSession(req, res);
    if (!session) return;

    const id = String(req.params.id || '').trim();
    const parsed = masterItemBodySchema.safeParse(req.body);
    if (!id || !parsed.success) {
      return res.status(400).json({
        error: parsed.success ? 'ID produk tidak valid.' : parsed.error.issues[0]?.message || 'Data tidak valid.',
      });
    }

    try {
      const store = getMasterCatalogStore();
      const saved = await store.upsertItem({
        id,
        ...parsed.data,
        source: 'MASTER_MANUAL',
        isAdminEdited: true,
      });
      return res.status(200).json({
        ok: true,
        item: saved.item,
      });
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal memperbarui produk master.',
      });
    }
  });

  // Master Admin Delete Item
  app.delete('/api/master/catalog/items/:id', async (req, res) => {
    const session = await requireMasterSession(req, res);
    if (!session) return;

    const id = String(req.params.id || '').trim();
    if (!id) {
      return res.status(400).json({ error: 'ID produk wajib diisi.' });
    }

    const store = getMasterCatalogStore();
    const deleted = await store.deleteItem(id);
    if (!deleted) {
      return res.status(404).json({ error: 'Produk tidak ditemukan di Katalog Pusat.' });
    }
    const stats = await store.getStats();
    return res.status(200).json({ ok: true, deletedId: id, stats });
  });
}
