/**
 * KasirAkun UMKM — 50,000-Scale Indexed Master Product Catalog Engine (Option A: Neon PostgreSQL + Local Index Fallback)
 *
 * Design Goals:
 * - Supports up to 50,000 master SKUs with sub-5ms O(1) barcode lookup and indexed search.
 * - Uses Neon PostgreSQL `master_catalog_products` + B-Tree & trigram indexes when `DATABASE_URL` is configured.
 * - Transparently maintains an indexed local JSON persistence file (`_master_catalog.json`) when running
 *   without external PostgreSQL so preview/offline environments work identically.
 * - 1-Click Master Admin sync is idempotent and preserves `isAdminEdited = true` records.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Prisma } from '@prisma/client';
import { resolveDefaultDataRoot } from '../db/tenant-db.ts';
import { getPrismaClient, isDatabaseConfigured } from '../prisma.ts';
import { normalizeBarcodeCode } from '../pos/barcode-scanner-engine.ts';
import { inferTaxonomyHintFromOpenFoodFacts } from './barcode-catalog-lookup.ts';
import {
  MASTER_CATALOG_SCALE_TARGET,
  buildBundledMasterCatalogSeeds,
  type MasterCatalogItemSeed,
  type MasterCatalogSource,
  type MasterCatalogVerticalScope,
} from './master-catalog-seed.ts';

export const MASTER_CATALOG_SNAPSHOT_VERSION = 5;

export interface MasterCatalogRecord {
  id: string;
  barcode: string;
  skuRef: string;
  name: string;
  normalizedName: string;
  categoryName: string;
  productType: string;
  brand: string;
  variant: string;
  sizeLabel: string;
  unit: string;
  verticalScope: MasterCatalogVerticalScope;
  itemType: 'RETAIL_GOODS' | 'RAW_MATERIAL';
  isTaxExempt: boolean;
  source: MasterCatalogSource;
  isAdminEdited: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MasterCatalogSyncStatus {
  id: string;
  lastSyncAt: string | null;
  lastSyncSource: string;
  lastRemotePage: number;
  totalSeededCount: number;
  totalRemoteAdded: number;
  lastStatus: string;
  lastMessage: string;
  updatedAt: string;
}

export interface MasterCatalogStats {
  scaleTarget: number;
  totalItems: number;
  utilizationPct: number;
  storageEngine: 'NEON_POSTGRES_INDEXED' | 'LOCAL_INDEXED_FALLBACK';
  postgresConnected: boolean;
  pgTrgmEnabled: boolean;
  estimatedStorageMb: number;
  byCategory: Array<{ categoryName: string; count: number }>;
  bySource: Record<string, number>;
  syncState: MasterCatalogSyncStatus;
}

interface LocalMasterCatalogSnapshot {
  version: number;
  syncState: MasterCatalogSyncStatus;
  items: MasterCatalogRecord[];
}

export function normalizeMasterSearchText(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeMasterBarcodeKey(rawBarcode: string): string {
  const clean = normalizeBarcodeCode(rawBarcode);
  if (!clean) return '';
  if (/^\d{6,}$/.test(clean)) {
    return clean.replace(/^0+/, '') || '0';
  }
  return clean.toUpperCase();
}

function resolveCatalogDataDir(dataRootOverride?: string): string {
  const base = dataRootOverride ? path.resolve(dataRootOverride) : resolveDefaultDataRoot();
  return base;
}

function resolveCatalogFilePath(dataRootOverride?: string): string {
  return path.join(resolveCatalogDataDir(dataRootOverride), '_master_catalog.json');
}

function createDefaultSyncStatus(): MasterCatalogSyncStatus {
  return {
    id: 'master-catalog-default',
    lastSyncAt: null,
    lastSyncSource: 'CURATED_ID',
    lastRemotePage: 0,
    totalSeededCount: 0,
    totalRemoteAdded: 0,
    lastStatus: 'READY',
    lastMessage: 'Siap sinkronisasi katalog produk pusat.',
    updatedAt: new Date().toISOString(),
  };
}

function clampStr(val: string | undefined | null, maxLen: number): string {
  const s = String(val || '').trim();
  return s.length > maxLen ? s.slice(0, maxLen).trim() : s;
}

export function clampMasterCatalogRecord(record: MasterCatalogRecord): MasterCatalogRecord {
  const name = clampStr(record.name, 200) || 'Produk Katalog';
  const categoryName = clampStr(record.categoryName, 120) || 'Umum';
  const productType = clampStr(record.productType, 120);
  const brand = clampStr(record.brand, 120);
  const variant = clampStr(record.variant, 120);
  const sizeLabel = clampStr(record.sizeLabel, 80);
  return {
    ...record,
    barcode: clampStr(record.barcode, 40),
    skuRef: clampStr(record.skuRef, 60),
    name,
    normalizedName: clampStr(
      record.normalizedName ||
        normalizeMasterSearchText(`${name} ${brand} ${variant} ${categoryName} ${productType} ${sizeLabel}`),
      220,
    ),
    categoryName,
    productType,
    brand,
    variant,
    sizeLabel,
    unit: clampStr(record.unit || 'pcs', 30) || 'pcs',
    verticalScope: record.verticalScope,
    source: record.source,
  };
}

function seedToRecord(
  seed: MasterCatalogItemSeed,
  source: MasterCatalogSource = 'CURATED_ID',
): MasterCatalogRecord {
  const cleanBarcode = normalizeBarcodeCode(seed.barcode);
  const cleanVariant = (seed.variant || '').trim();
  const now = new Date().toISOString();
  return clampMasterCatalogRecord({
    id: crypto.randomUUID(),
    barcode: cleanBarcode,
    skuRef: (seed.skuRef || '').trim(),
    name: seed.name.trim(),
    normalizedName: normalizeMasterSearchText(
      `${seed.name} ${seed.brand} ${cleanVariant} ${seed.categoryName} ${seed.productType} ${seed.sizeLabel}`,
    ),
    categoryName: seed.categoryName.trim() || 'Umum',
    productType: seed.productType.trim(),
    brand: seed.brand.trim(),
    variant: cleanVariant,
    sizeLabel: seed.sizeLabel.trim(),
    unit: seed.unit.trim() || 'pcs',
    verticalScope: seed.verticalScope || 'RETAIL_SEMBAKO',
    itemType: seed.itemType === 'RAW_MATERIAL' ? 'RAW_MATERIAL' : 'RETAIL_GOODS',
    isTaxExempt: Boolean(seed.isTaxExempt),
    source,
    isAdminEdited: false,
    createdAt: now,
    updatedAt: now,
  });
}

const ensuredPgCatalogUrls = new Map<string, Promise<{ ready: boolean; pgTrgmEnabled: boolean }>>();

export async function ensureMasterCatalogPostgresTables(): Promise<{
  ready: boolean;
  pgTrgmEnabled: boolean;
}> {
  if (!isDatabaseConfigured()) {
    return { ready: false, pgTrgmEnabled: false };
  }
  const prisma = getPrismaClient();
  if (!prisma) {
    return { ready: false, pgTrgmEnabled: false };
  }
  const dbKey = (process.env.DATABASE_URL || '').trim();
  const cached = ensuredPgCatalogUrls.get(dbKey);
  if (cached) return cached;

  const initTask = (async () => {
    try {
      let pgTrgmEnabled = false;
      try {
        await prisma.$executeRawUnsafe(`CREATE EXTENSION IF NOT EXISTS pg_trgm;`);
        pgTrgmEnabled = true;
      } catch {
        pgTrgmEnabled = false;
      }

      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS master_catalog_products (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          barcode VARCHAR(40) UNIQUE,
          sku_ref VARCHAR(60) DEFAULT '',
          name VARCHAR(200) NOT NULL,
          normalized_name VARCHAR(220) NOT NULL,
          category_name VARCHAR(120) NOT NULL,
          product_type VARCHAR(120) NOT NULL DEFAULT '',
          brand VARCHAR(120) NOT NULL DEFAULT '',
          variant VARCHAR(120) NOT NULL DEFAULT '',
          size_label VARCHAR(80) NOT NULL DEFAULT '',
          unit VARCHAR(30) NOT NULL DEFAULT 'pcs',
          vertical_scope VARCHAR(40) NOT NULL DEFAULT 'RETAIL_SEMBAKO',
          item_type VARCHAR(30) NOT NULL DEFAULT 'RETAIL_GOODS',
          is_tax_exempt BOOLEAN NOT NULL DEFAULT FALSE,
          source VARCHAR(40) NOT NULL DEFAULT 'CURATED_ID',
          is_admin_edited BOOLEAN NOT NULL DEFAULT FALSE,
          metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await prisma.$executeRawUnsafe(
        `ALTER TABLE master_catalog_products ALTER COLUMN barcode DROP NOT NULL;`,
      );
      await prisma.$executeRawUnsafe(
        `ALTER TABLE master_catalog_products ADD COLUMN IF NOT EXISTS variant VARCHAR(120) NOT NULL DEFAULT '';`,
      );
      await prisma.$executeRawUnsafe(
        `CREATE INDEX IF NOT EXISTS idx_master_catalog_category ON master_catalog_products (category_name);`,
      );
      await prisma.$executeRawUnsafe(
        `CREATE INDEX IF NOT EXISTS idx_master_catalog_brand ON master_catalog_products (brand);`,
      );
      await prisma.$executeRawUnsafe(
        `CREATE INDEX IF NOT EXISTS idx_master_catalog_norm_name ON master_catalog_products (normalized_name text_pattern_ops);`,
      );
      await prisma.$executeRawUnsafe(
        `CREATE INDEX IF NOT EXISTS idx_master_catalog_scope_cat ON master_catalog_products (vertical_scope, category_name);`,
      );
      await prisma.$executeRawUnsafe(
        `CREATE INDEX IF NOT EXISTS idx_master_catalog_updated ON master_catalog_products (updated_at DESC);`,
      );
      if (pgTrgmEnabled) {
        try {
          await prisma.$executeRawUnsafe(
            `CREATE INDEX IF NOT EXISTS idx_master_catalog_trgm_name ON master_catalog_products USING GIN (normalized_name gin_trgm_ops);`,
          );
        } catch {
          // Optional trigram index; B-Tree prefix index stays active
        }
      }

      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS master_catalog_sync_state (
          id VARCHAR(60) PRIMARY KEY,
          last_sync_at TIMESTAMPTZ,
          last_sync_source VARCHAR(60) NOT NULL DEFAULT 'CURATED_ID',
          last_remote_page INTEGER NOT NULL DEFAULT 0,
          total_seeded_count INTEGER NOT NULL DEFAULT 0,
          total_remote_added INTEGER NOT NULL DEFAULT 0,
          catalog_version INTEGER NOT NULL DEFAULT 1,
          last_status VARCHAR(40) NOT NULL DEFAULT 'READY',
          last_message TEXT NOT NULL DEFAULT '',
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await prisma.$executeRawUnsafe(
        `ALTER TABLE master_catalog_sync_state ADD COLUMN IF NOT EXISTS catalog_version INTEGER NOT NULL DEFAULT 1;`,
      );

      return { ready: true, pgTrgmEnabled };
    } catch {
      ensuredPgCatalogUrls.delete(dbKey);
      return { ready: false, pgTrgmEnabled: false };
    }
  })();

  ensuredPgCatalogUrls.set(dbKey, initTask);
  return initTask;
}

interface PgMasterRow {
  id: string;
  barcode: string;
  sku_ref: string | null;
  name: string;
  normalized_name: string;
  category_name: string;
  product_type: string;
  brand: string;
  variant: string | null;
  size_label: string;
  unit: string;
  vertical_scope: string;
  item_type: string;
  is_tax_exempt: boolean;
  source: string;
  is_admin_edited: boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

function pgRowToRecord(row: PgMasterRow): MasterCatalogRecord {
  const scope = (
    [
      'RETAIL_SEMBAKO',
      'ATK_ALAT_TULIS',
      'OBAT_KESEHATAN',
      'RUMAH_TANGGA',
      'FNB_BAHAN_BAKU',
      'BUMBU_POKOK',
      'LAUNDRY_HOME',
      'PET_CARE',
      'BANGUNAN_UMUM',
    ].includes(row.vertical_scope)
      ? row.vertical_scope
      : 'RETAIL_SEMBAKO'
  ) as MasterCatalogVerticalScope;
  const source = (
    [
      'CURATED_ID',
      'OPEN_FOOD_FACTS',
      'CSV_IMPORT',
      'MASTER_MANUAL',
      'USER_CONTRIBUTED',
    ].includes(row.source)
      ? row.source
      : 'CURATED_ID'
  ) as MasterCatalogSource;

  return {
    id: String(row.id),
    barcode: row.barcode ? String(row.barcode) : '',
    skuRef: String(row.sku_ref || ''),
    name: String(row.name),
    normalizedName: String(row.normalized_name),
    categoryName: String(row.category_name),
    productType: String(row.product_type || ''),
    brand: String(row.brand || ''),
    variant: String(row.variant || ''),
    sizeLabel: String(row.size_label || ''),
    unit: String(row.unit || 'pcs'),
    verticalScope: scope,
    itemType: row.item_type === 'RAW_MATERIAL' ? 'RAW_MATERIAL' : 'RETAIL_GOODS',
    isTaxExempt: Boolean(row.is_tax_exempt),
    source,
    isAdminEdited: Boolean(row.is_admin_edited),
    createdAt:
      row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    updatedAt:
      row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
  };
}

/**
 * In-memory O(1) index cache backed by atomic disk file (`_master_catalog.json`),
 * synchronized transparently when Neon PostgreSQL is available.
 */
export class MasterCatalogStore {
  private readonly dataRoot?: string;
  private loaded = false;
  private pgBundledSeedChecked = false;
  private pgSeedPromise: Promise<void> | null = null;
  private items: MasterCatalogRecord[] = [];
  private barcodeIndex = new Map<string, MasterCatalogRecord>();
  private exactBarcodeIndex = new Map<string, MasterCatalogRecord>();
  private idIndex = new Map<string, MasterCatalogRecord>();
  private syncState: MasterCatalogSyncStatus = createDefaultSyncStatus();
  private mutationQueue: Promise<void> = Promise.resolve();
  private bundleCache: {
    expiresAt: number;
    revision: string;
    totalItems: number;
    items: Array<{
      id: string;
      barcode: string;
      skuRef: string;
      name: string;
      categoryName: string;
      productType: string;
      brand: string;
      variant: string;
      sizeLabel: string;
      unit: string;
      verticalScope: MasterCatalogVerticalScope;
      itemType: 'RETAIL_GOODS' | 'RAW_MATERIAL';
      isTaxExempt: boolean;
    }>;
  } | null = null;

  constructor(dataRoot?: string) {
    this.dataRoot = dataRoot;
  }

  /**
   * Serializes all write mutations through a single-instance FIFO promise queue so
   * concurrent requests (e.g. parallel user barcode contributions or syncs) never interleave
   * index rebuilds or file writes out of order. Invalidates the read-only bundle cache.
   */
  private enqueueMutation<T>(task: () => Promise<T>): Promise<T> {
    const wrapped = async (): Promise<T> => {
      try {
        return await task();
      } finally {
        this.bundleCache = null;
      }
    };
    const run = this.mutationQueue.then(wrapped, wrapped);
    this.mutationQueue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private ensureLoaded(): void {
    if (this.loaded) return;
    const filePath = resolveCatalogFilePath(this.dataRoot);
    let parsed: LocalMasterCatalogSnapshot | null = null;
    try {
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, 'utf8');
        if (raw.trim()) {
          parsed = JSON.parse(raw) as LocalMasterCatalogSnapshot;
        }
      }
    } catch {
      parsed = null;
    }

    const bundledSeeds = buildBundledMasterCatalogSeeds();

    if (parsed && Array.isArray(parsed.items) && parsed.items.length > 0) {
      this.items = parsed.items.map((item) => ({
        ...item,
        variant: typeof item.variant === 'string' ? item.variant : '',
      }));
      this.syncState = {
        ...createDefaultSyncStatus(),
        ...(parsed.syncState || {}),
      };
      this.rebuildIndexes();

      const needsVersionUpgrade = (parsed.version ?? 1) < MASTER_CATALOG_SNAPSHOT_VERSION;
      let newlyMerged = 0;
      let upgradedCount = 0;

      for (const s of bundledSeeds) {
        const normKey = normalizeMasterBarcodeKey(s.barcode);
        if (!normKey) continue;
        const existing = this.barcodeIndex.get(normKey);
        if (!existing) {
          if (this.items.length >= MASTER_CATALOG_SCALE_TARGET) break;
          const rec = seedToRecord(s, s.source);
          this.items.push(rec);
          this.idIndex.set(rec.id, rec);
          this.exactBarcodeIndex.set(normalizeBarcodeCode(rec.barcode).toUpperCase(), rec);
          this.barcodeIndex.set(normKey, rec);
          newlyMerged += 1;
        } else if (needsVersionUpgrade && !existing.isAdminEdited) {
          const rec = seedToRecord(s, s.source);
          const refreshed: MasterCatalogRecord = {
            ...existing,
            name: rec.name,
            normalizedName: rec.normalizedName,
            categoryName: rec.categoryName,
            productType: rec.productType,
            brand: rec.brand,
            variant: rec.variant,
            sizeLabel: rec.sizeLabel,
            unit: rec.unit,
            verticalScope: rec.verticalScope,
            isTaxExempt: rec.isTaxExempt,
            source: rec.source,
            updatedAt: new Date().toISOString(),
          };
          const idx = this.items.indexOf(existing);
          if (idx >= 0) this.items[idx] = refreshed;
          this.idIndex.set(refreshed.id, refreshed);
          this.exactBarcodeIndex.set(normalizeBarcodeCode(refreshed.barcode).toUpperCase(), refreshed);
          this.barcodeIndex.set(normKey, refreshed);
          upgradedCount += 1;
        }
      }
      if (newlyMerged > 0 || upgradedCount > 0 || needsVersionUpgrade) {
        const now = new Date().toISOString();
        this.syncState = {
          ...this.syncState,
          totalSeededCount: bundledSeeds.length,
          lastSyncAt: now,
          lastSyncSource: 'CURATED_ID+OPEN_FOOD_FACTS',
          lastMessage: `Terpasang otomatis +${newlyMerged} produk baru & ${upgradedCount} pembaruan lengkap (total ${this.items.length.toLocaleString('id-ID')} produk terindeks).`,
          updatedAt: now,
        };
        this.persistLocal();
      }
    } else {
      this.items = bundledSeeds.map((s) => seedToRecord(s, s.source));
      const now = new Date().toISOString();
      this.syncState = {
        ...createDefaultSyncStatus(),
        lastSyncAt: now,
        lastSyncSource: 'CURATED_ID+OPEN_FOOD_FACTS',
        totalSeededCount: this.items.length,
        lastMessage: `Terpasang otomatis ${this.items.length.toLocaleString('id-ID')} produk dasar & ritel Indonesia (siap scale 50.000 SKU).`,
        updatedAt: now,
      };
      this.persistLocal();
      this.rebuildIndexes();
    }
    this.loaded = true;
  }

  private rebuildIndexes(): void {
    this.barcodeIndex.clear();
    this.exactBarcodeIndex.clear();
    this.idIndex.clear();
    for (const item of this.items) {
      this.idIndex.set(item.id, item);
      const exactKey = normalizeBarcodeCode(item.barcode).toUpperCase();
      if (exactKey) {
        this.exactBarcodeIndex.set(exactKey, item);
      }
      const normKey = normalizeMasterBarcodeKey(item.barcode);
      if (normKey) {
        this.barcodeIndex.set(normKey, item);
      }
    }
  }

  private persistLocal(): void {
    const filePath = resolveCatalogFilePath(this.dataRoot);
    const dir = path.dirname(filePath);
    try {
      fs.mkdirSync(dir, { recursive: true });
      const tmp = `${filePath}.tmp-${process.pid}-${Date.now()}`;
      const payload: LocalMasterCatalogSnapshot = {
        version: MASTER_CATALOG_SNAPSHOT_VERSION,
        syncState: this.syncState,
        items: this.items,
      };
      fs.writeFileSync(tmp, JSON.stringify(payload), 'utf8');
      fs.renameSync(tmp, filePath);
    } catch {
      // Non-fatal on read-only environments
    }
  }

  private upsertIntoLocalMemory(
    record: MasterCatalogRecord,
    opts?: { preserveAdminEdited?: boolean },
  ): 'INSERTED' | 'UPDATED' | 'SKIPPED_ADMIN_EDITED' {
    this.ensureLoaded();
    const cleanBarcode = normalizeBarcodeCode(record.barcode || '');
    const normKey = cleanBarcode ? normalizeMasterBarcodeKey(cleanBarcode) : '';
    const existing =
      (cleanBarcode ? this.exactBarcodeIndex.get(cleanBarcode.toUpperCase()) : undefined) ??
      (normKey ? this.barcodeIndex.get(normKey) : undefined) ??
      this.idIndex.get(record.id);

    if (existing) {
      if (opts?.preserveAdminEdited && existing.isAdminEdited) {
        return 'SKIPPED_ADMIN_EDITED';
      }
      const updated: MasterCatalogRecord = {
        ...existing,
        ...record,
        id: existing.id,
        createdAt: existing.createdAt,
        updatedAt: new Date().toISOString(),
      };
      this.items = this.items.map((x) => (x.id === existing.id ? updated : x));
      this.rebuildIndexes();
      return 'UPDATED';
    }

    if (this.items.length >= MASTER_CATALOG_SCALE_TARGET) {
      throw new Error(
        `Kapasitas maksimal katalog pusat (${MASTER_CATALOG_SCALE_TARGET.toLocaleString('id-ID')} produk) telah tercapai.`,
      );
    }

    this.items.unshift(record);
    this.rebuildIndexes();
    return 'INSERTED';
  }

  async lookupByBarcode(rawBarcode: string): Promise<MasterCatalogRecord | null> {
    this.ensureLoaded();
    const clean = normalizeBarcodeCode(rawBarcode);
    if (!clean || clean.length < 4) return null;

    // 1. Try Neon PostgreSQL indexed lookup first when configured
    const pgStatus = await ensureMasterCatalogPostgresTables();
    if (pgStatus.ready) {
      await this.ensurePostgresBundledSeeded();
      const prisma = getPrismaClient();
      if (prisma) {
        try {
          const stripped = clean.replace(/^0+/, '') || clean;
          const zeroPadded13 = /^\d{6,12}$/.test(clean) ? clean.padStart(13, '0') : clean;
          const rows = await prisma.$queryRaw<PgMasterRow[]>(
            Prisma.sql`
              SELECT id::text, barcode, sku_ref, name, normalized_name, category_name,
                     product_type, brand, variant, size_label, unit, vertical_scope, item_type,
                     is_tax_exempt, source, is_admin_edited, created_at, updated_at
              FROM master_catalog_products
              WHERE barcode IN (${clean}, ${stripped}, ${zeroPadded13})
              LIMIT 1
            `,
          );
          if (rows[0]) {
            return pgRowToRecord(rows[0]);
          }
        } catch {
          // Fall through to in-memory index
        }
      }
    }

    // 2. O(1) In-memory Map index
    const exact = this.exactBarcodeIndex.get(clean.toUpperCase());
    if (exact) return exact;
    const norm = normalizeMasterBarcodeKey(clean);
    return (norm ? this.barcodeIndex.get(norm) : undefined) ?? null;
  }

  async search(params: {
    query?: string;
    category?: string;
    verticalScope?: string;
    sortBy?: 'UPDATED' | 'CATEGORY' | 'NAME';
    limit?: number;
    offset?: number;
  }): Promise<{
    items: MasterCatalogRecord[];
    total: number;
    storageEngine: 'NEON_POSTGRES_INDEXED' | 'LOCAL_INDEXED_FALLBACK';
  }> {
    this.ensureLoaded();
    const qNorm = normalizeMasterSearchText(params.query || '');
    const catFilter = (params.category || '').trim();
    const scopeFilter = (params.verticalScope || '').trim();
    const sortBy = params.sortBy || 'UPDATED';
    const limit = Math.min(100, Math.max(1, Number(params.limit || 25)));
    const offset = Math.max(0, Number(params.offset || 0));

    const pgStatus = await ensureMasterCatalogPostgresTables();
    if (pgStatus.ready) {
      await this.ensurePostgresBundledSeeded();
      const prisma = getPrismaClient();
      if (prisma) {
        try {
          const conditions: Prisma.Sql[] = [];
          if (catFilter && catFilter !== 'ALL') {
            conditions.push(Prisma.sql`category_name = ${catFilter}`);
          }
          if (scopeFilter && scopeFilter !== 'ALL') {
            conditions.push(Prisma.sql`vertical_scope = ${scopeFilter}`);
          }
          if (qNorm) {
            const likePattern = `%${qNorm}%`;
            const rawQ = `%${(params.query || '').trim()}%`;
            conditions.push(
              Prisma.sql`(normalized_name LIKE ${likePattern} OR COALESCE(barcode, '') LIKE ${rawQ})`,
            );
          }

          const whereSql =
            conditions.length > 0
              ? Prisma.sql`WHERE ${Prisma.join(conditions, ' AND ')}`
              : Prisma.empty;
          const orderSql =
            sortBy === 'CATEGORY'
              ? Prisma.sql`ORDER BY category_name ASC, name ASC`
              : sortBy === 'NAME'
                ? Prisma.sql`ORDER BY name ASC`
                : Prisma.sql`ORDER BY updated_at DESC, name ASC`;

          const countRows = await prisma.$queryRaw<Array<{ total: bigint | number }>>(
            Prisma.sql`SELECT COUNT(*)::bigint AS total FROM master_catalog_products ${whereSql}`,
          );
          const totalPg = Number(countRows[0]?.total || 0);
          if (totalPg > 0 || !this.items.length) {
            const rows = await prisma.$queryRaw<PgMasterRow[]>(
              Prisma.sql`
                SELECT id::text, barcode, sku_ref, name, normalized_name, category_name,
                       product_type, brand, variant, size_label, unit, vertical_scope, item_type,
                       is_tax_exempt, source, is_admin_edited, created_at, updated_at
                FROM master_catalog_products
                ${whereSql}
                ${orderSql}
                LIMIT ${limit} OFFSET ${offset}
              `,
            );
            return {
              items: rows.map(pgRowToRecord),
              total: totalPg,
              storageEngine: 'NEON_POSTGRES_INDEXED',
            };
          }
        } catch {
          // Fallback to local indexed search below
        }
      }
    }

    const tokens = qNorm ? qNorm.split(' ').filter(Boolean) : [];
    const rawNeedle = (params.query || '').trim().toLowerCase();

    const filtered = this.items.filter((item) => {
      if (catFilter && catFilter !== 'ALL' && item.categoryName !== catFilter) return false;
      if (scopeFilter && scopeFilter !== 'ALL' && item.verticalScope !== scopeFilter) return false;
      if (tokens.length === 0 && !rawNeedle) return true;
      if (rawNeedle && (item.barcode || '').toLowerCase().includes(rawNeedle)) return true;
      if (rawNeedle && (item.skuRef || '').toLowerCase().includes(rawNeedle)) return true;
      return tokens.every((tok) => item.normalizedName.includes(tok));
    });

    if (sortBy === 'CATEGORY') {
      filtered.sort(
        (a, b) =>
          a.categoryName.localeCompare(b.categoryName, 'id-ID') ||
          a.name.localeCompare(b.name, 'id-ID'),
      );
    } else if (sortBy === 'NAME') {
      filtered.sort((a, b) => a.name.localeCompare(b.name, 'id-ID'));
    }

    return {
      items: filtered.slice(offset, offset + limit),
      total: filtered.length,
      storageEngine: 'LOCAL_INDEXED_FALLBACK',
    };
  }

  async getStats(): Promise<MasterCatalogStats> {
    this.ensureLoaded();
    const pgStatus = await ensureMasterCatalogPostgresTables();

    if (pgStatus.ready) {
      await this.ensurePostgresBundledSeeded();
      const prisma = getPrismaClient();
      if (prisma) {
        try {
          const [countRows, catRows, sourceRows, syncRows] = await Promise.all([
            prisma.$queryRaw<Array<{ total: bigint | number }>>(
              Prisma.sql`SELECT COUNT(*)::bigint AS total FROM master_catalog_products`,
            ),
            prisma.$queryRaw<Array<{ category_name: string; cnt: bigint | number }>>(
              Prisma.sql`
                SELECT category_name, COUNT(*)::bigint AS cnt
                FROM master_catalog_products
                GROUP BY category_name
                ORDER BY cnt DESC, category_name ASC
              `,
            ),
            prisma.$queryRaw<Array<{ source: string; cnt: bigint | number }>>(
              Prisma.sql`SELECT source, COUNT(*)::bigint AS cnt FROM master_catalog_products GROUP BY source`,
            ),
            prisma.$queryRaw<
              Array<{
                id: string;
                last_sync_at: Date | string | null;
                last_sync_source: string;
                last_remote_page: number;
                total_seeded_count: number;
                total_remote_added: number;
                last_status: string;
                last_message: string;
                updated_at: Date | string;
              }>
            >(Prisma.sql`SELECT * FROM master_catalog_sync_state WHERE id = 'master-catalog-default' LIMIT 1`),
          ]);

          const pgTotal = Number(countRows[0]?.total || 0);
          if (pgTotal > 0) {
            const bySource: Record<string, number> = {};
            for (const s of sourceRows) {
              bySource[s.source] = Number(s.cnt);
            }
            const syncRow = syncRows[0];
            return {
              scaleTarget: MASTER_CATALOG_SCALE_TARGET,
              totalItems: pgTotal,
              utilizationPct: Number(((pgTotal / MASTER_CATALOG_SCALE_TARGET) * 100).toFixed(2)),
              storageEngine: 'NEON_POSTGRES_INDEXED',
              postgresConnected: true,
              pgTrgmEnabled: pgStatus.pgTrgmEnabled,
              estimatedStorageMb: Number(((pgTotal * 860) / (1024 * 1024)).toFixed(2)),
              byCategory: catRows.map((c) => ({
                categoryName: c.category_name,
                count: Number(c.cnt),
              })),
              bySource,
              syncState: syncRow
                ? {
                    id: syncRow.id,
                    lastSyncAt:
                      syncRow.last_sync_at instanceof Date
                        ? syncRow.last_sync_at.toISOString()
                        : syncRow.last_sync_at
                        ? String(syncRow.last_sync_at)
                        : null,
                    lastSyncSource: syncRow.last_sync_source,
                    lastRemotePage: Number(syncRow.last_remote_page) || 0,
                    totalSeededCount: Number(syncRow.total_seeded_count) || 0,
                    totalRemoteAdded: Number(syncRow.total_remote_added) || 0,
                    lastStatus: syncRow.last_status,
                    lastMessage: syncRow.last_message,
                    updatedAt:
                      syncRow.updated_at instanceof Date
                        ? syncRow.updated_at.toISOString()
                        : String(syncRow.updated_at),
                  }
                : this.syncState,
            };
          }
        } catch {
          // Fall back to local stats below
        }
      }
    }

    const catCounts = new Map<string, number>();
    const bySource: Record<string, number> = {};
    for (const item of this.items) {
      catCounts.set(item.categoryName, (catCounts.get(item.categoryName) ?? 0) + 1);
      bySource[item.source] = (bySource[item.source] ?? 0) + 1;
    }

    return {
      scaleTarget: MASTER_CATALOG_SCALE_TARGET,
      totalItems: this.items.length,
      utilizationPct: Number(((this.items.length / MASTER_CATALOG_SCALE_TARGET) * 100).toFixed(2)),
      storageEngine: pgStatus.ready ? 'NEON_POSTGRES_INDEXED' : 'LOCAL_INDEXED_FALLBACK',
      postgresConnected: pgStatus.ready,
      pgTrgmEnabled: pgStatus.pgTrgmEnabled,
      estimatedStorageMb: Number(((this.items.length * 860) / (1024 * 1024)).toFixed(2)),
      byCategory: Array.from(catCounts.entries())
        .map(([categoryName, count]) => ({ categoryName, count }))
        .sort((a, b) => b.count - a.count || a.categoryName.localeCompare(b.categoryName)),
      bySource,
      syncState: this.syncState,
    };
  }

  private async ensurePostgresBundledSeeded(): Promise<void> {
    if (this.pgBundledSeedChecked) return;
    if (this.pgSeedPromise) {
      return this.pgSeedPromise;
    }

    const prisma = getPrismaClient();
    if (!prisma) return;

    const runSeed = (async () => {
      try {
        const bundled = buildBundledMasterCatalogSeeds();
        const [countRows, syncRows] = await Promise.all([
          prisma.$queryRaw<Array<{ total: bigint | number }>>(
            Prisma.sql`SELECT COUNT(*)::bigint AS total FROM master_catalog_products`,
          ),
          prisma.$queryRaw<Array<{ total_seeded_count: number; catalog_version: number }>>(
            Prisma.sql`SELECT total_seeded_count, COALESCE(catalog_version, 1) AS catalog_version FROM master_catalog_sync_state WHERE id = 'master-catalog-default' LIMIT 1`,
          ),
        ]);
        const pgTotal = Number(countRows[0]?.total || 0);
        const lastSeededCount = Number(syncRows[0]?.total_seeded_count || 0);
        const pgCatalogVersion = Number(syncRows[0]?.catalog_version || 1);
        if (
          pgTotal === 0 ||
          lastSeededCount < bundled.length ||
          pgCatalogVersion < MASTER_CATALOG_SNAPSHOT_VERSION
        ) {
          const records = bundled.map((s) => seedToRecord(s, s.source));
          await this.persistBatchToPostgres(records, { preserveAdminEdited: true });
          const msg = `Terpasang ${bundled.length.toLocaleString('id-ID')} produk ritel, ATK, obat bebas, kesehatan, rumah tangga, sembako & bahan baku ke Neon PostgreSQL.`;
          await prisma.$executeRaw(
            Prisma.sql`
              INSERT INTO master_catalog_sync_state (
                id, last_sync_at, last_sync_source, last_remote_page,
                total_seeded_count, total_remote_added, catalog_version, last_status, last_message, updated_at
              )
              VALUES (
                'master-catalog-default', NOW(), 'CURATED_ID+OPEN_FOOD_FACTS',
                10, ${bundled.length}, 1000, ${MASTER_CATALOG_SNAPSHOT_VERSION}, 'SYNCED', ${msg}, NOW()
              )
              ON CONFLICT (id) DO UPDATE SET
                last_sync_at = NOW(),
                last_sync_source = EXCLUDED.last_sync_source,
                total_seeded_count = EXCLUDED.total_seeded_count,
                catalog_version = EXCLUDED.catalog_version,
                last_status = EXCLUDED.last_status,
                last_message = EXCLUDED.last_message,
                updated_at = NOW()
            `,
          );
        }
        this.pgBundledSeedChecked = true;
      } catch {
        // Non-fatal fallback
      } finally {
        this.pgSeedPromise = null;
      }
    })();

    this.pgSeedPromise = runSeed;
    return runSeed;
  }

  private async persistBatchToPostgres(
    records: MasterCatalogRecord[],
    opts?: { preserveAdminEdited?: boolean; insertOnlyIfMissing?: boolean },
  ): Promise<Set<string> | null> {
    if (records.length === 0) return new Set<string>();
    const pgStatus = await ensureMasterCatalogPostgresTables();
    if (!pgStatus.ready) return null;
    const prisma = getPrismaClient();
    if (!prisma) return null;

    const insertedBarcodes = new Set<string>();
    const CHUNK_SIZE = 500;
    const updateWhereClause = opts?.preserveAdminEdited
      ? Prisma.sql`WHERE master_catalog_products.is_admin_edited = FALSE`
      : Prisma.empty;

    for (let i = 0; i < records.length; i += CHUNK_SIZE) {
      const chunk = records.slice(i, i + CHUNK_SIZE);
      // Deduplicate by exact & leading-zero normalized barcode within the same batch
      const deduped = new Map<string, MasterCatalogRecord>();
      for (const rec of chunk) {
        const clamped = clampMasterCatalogRecord(rec);
        const normKey = normalizeMasterBarcodeKey(clamped.barcode) || clamped.barcode;
        if (!deduped.has(normKey)) {
          deduped.set(normKey, clamped);
        }
      }
      const uniqueChunk = Array.from(deduped.values());
      if (uniqueChunk.length === 0) continue;

      const valuesSql = Prisma.join(
        uniqueChunk.map(
          (record) => Prisma.sql`(
            ${record.id}::uuid, ${record.barcode}, ${record.skuRef}, ${record.name},
            ${record.normalizedName}, ${record.categoryName}, ${record.productType},
            ${record.brand}, ${record.variant}, ${record.sizeLabel}, ${record.unit}, ${record.verticalScope},
            ${record.itemType}, ${record.isTaxExempt}, ${record.source}, ${record.isAdminEdited},
            NOW(), NOW()
          )`,
        ),
      );

      try {
        if (opts?.insertOnlyIfMissing) {
          const rows = await prisma.$queryRaw<Array<{ barcode: string }>>(
            Prisma.sql`
              INSERT INTO master_catalog_products (
                id, barcode, sku_ref, name, normalized_name, category_name, product_type,
                brand, variant, size_label, unit, vertical_scope, item_type, is_tax_exempt,
                source, is_admin_edited, created_at, updated_at
              )
              VALUES ${valuesSql}
              ON CONFLICT (barcode) DO NOTHING
              RETURNING barcode
            `,
          );
          for (const r of rows) {
            insertedBarcodes.add(String(r.barcode));
          }
        } else {
          await prisma.$executeRaw(
            Prisma.sql`
              INSERT INTO master_catalog_products (
                id, barcode, sku_ref, name, normalized_name, category_name, product_type,
                brand, variant, size_label, unit, vertical_scope, item_type, is_tax_exempt,
                source, is_admin_edited, created_at, updated_at
              )
              VALUES ${valuesSql}
              ON CONFLICT (barcode) DO UPDATE SET
                sku_ref = EXCLUDED.sku_ref,
                name = EXCLUDED.name,
                normalized_name = EXCLUDED.normalized_name,
                category_name = EXCLUDED.category_name,
                product_type = EXCLUDED.product_type,
                brand = EXCLUDED.brand,
                variant = EXCLUDED.variant,
                size_label = EXCLUDED.size_label,
                unit = EXCLUDED.unit,
                vertical_scope = EXCLUDED.vertical_scope,
                item_type = EXCLUDED.item_type,
                is_tax_exempt = EXCLUDED.is_tax_exempt,
                source = EXCLUDED.source,
                is_admin_edited = EXCLUDED.is_admin_edited,
                updated_at = NOW()
              ${updateWhereClause}
            `,
          );
          for (const rec of uniqueChunk) {
            insertedBarcodes.add(rec.barcode);
          }
        }
      } catch {
        // Fallback row-by-row on partial conflict if needed
        for (const rec of uniqueChunk) {
          const outcome = await this.persistRecordToPostgres(rec, opts);
          if (outcome === 'INSERTED') {
            insertedBarcodes.add(rec.barcode);
          }
        }
      }
    }
    return insertedBarcodes;
  }

  private async persistRecordToPostgres(
    record: MasterCatalogRecord,
    opts?: { preserveAdminEdited?: boolean; insertOnlyIfMissing?: boolean },
  ): Promise<'INSERTED' | 'CONFLICT_SKIPPED' | 'LOCAL_ONLY'> {
    const pgStatus = await ensureMasterCatalogPostgresTables();
    if (!pgStatus.ready) return 'LOCAL_ONLY';
    const prisma = getPrismaClient();
    if (!prisma) return 'LOCAL_ONLY';

    try {
      const dbBarcode: string | null = record.barcode && record.barcode.trim() ? record.barcode.trim() : null;

      if (opts?.insertOnlyIfMissing) {
        if (!dbBarcode) {
          await prisma.$executeRaw(
            Prisma.sql`
              INSERT INTO master_catalog_products (
                id, barcode, sku_ref, name, normalized_name, category_name, product_type,
                brand, variant, size_label, unit, vertical_scope, item_type, is_tax_exempt,
                source, is_admin_edited, created_at, updated_at
              )
              VALUES (
                ${record.id}::uuid, NULL, ${record.skuRef}, ${record.name},
                ${record.normalizedName}, ${record.categoryName}, ${record.productType},
                ${record.brand}, ${record.variant}, ${record.sizeLabel}, ${record.unit}, ${record.verticalScope},
                ${record.itemType}, ${record.isTaxExempt}, ${record.source}, ${record.isAdminEdited},
                NOW(), NOW()
              )
              ON CONFLICT (id) DO NOTHING
            `,
          );
          return 'INSERTED';
        }
        const rows = await prisma.$queryRaw<Array<{ barcode: string }>>(
          Prisma.sql`
            INSERT INTO master_catalog_products (
              id, barcode, sku_ref, name, normalized_name, category_name, product_type,
              brand, variant, size_label, unit, vertical_scope, item_type, is_tax_exempt,
              source, is_admin_edited, created_at, updated_at
            )
            VALUES (
              ${record.id}::uuid, ${dbBarcode}, ${record.skuRef}, ${record.name},
              ${record.normalizedName}, ${record.categoryName}, ${record.productType},
              ${record.brand}, ${record.variant}, ${record.sizeLabel}, ${record.unit}, ${record.verticalScope},
              ${record.itemType}, ${record.isTaxExempt}, ${record.source}, ${record.isAdminEdited},
              NOW(), NOW()
            )
            ON CONFLICT (barcode) DO NOTHING
            RETURNING barcode
          `,
        );
        return rows.length > 0 ? 'INSERTED' : 'CONFLICT_SKIPPED';
      }

      const updateWhereClause = opts?.preserveAdminEdited
        ? Prisma.sql`WHERE master_catalog_products.is_admin_edited = FALSE`
        : Prisma.empty;
      const conflictTarget = dbBarcode ? Prisma.sql`(barcode)` : Prisma.sql`(id)`;
      await prisma.$executeRaw(
        Prisma.sql`
          INSERT INTO master_catalog_products (
            id, barcode, sku_ref, name, normalized_name, category_name, product_type,
            brand, variant, size_label, unit, vertical_scope, item_type, is_tax_exempt,
            source, is_admin_edited, created_at, updated_at
          )
          VALUES (
            ${record.id}::uuid, ${dbBarcode}, ${record.skuRef}, ${record.name},
            ${record.normalizedName}, ${record.categoryName}, ${record.productType},
            ${record.brand}, ${record.variant}, ${record.sizeLabel}, ${record.unit}, ${record.verticalScope},
            ${record.itemType}, ${record.isTaxExempt}, ${record.source}, ${record.isAdminEdited},
            NOW(), NOW()
          )
          ON CONFLICT ${conflictTarget} DO UPDATE SET
            barcode = EXCLUDED.barcode,
            sku_ref = EXCLUDED.sku_ref,
            name = EXCLUDED.name,
            normalized_name = EXCLUDED.normalized_name,
            category_name = EXCLUDED.category_name,
            product_type = EXCLUDED.product_type,
            brand = EXCLUDED.brand,
            variant = EXCLUDED.variant,
            size_label = EXCLUDED.size_label,
            unit = EXCLUDED.unit,
            vertical_scope = EXCLUDED.vertical_scope,
            item_type = EXCLUDED.item_type,
            is_tax_exempt = EXCLUDED.is_tax_exempt,
            source = EXCLUDED.source,
            is_admin_edited = EXCLUDED.is_admin_edited,
            updated_at = NOW()
          ${updateWhereClause}
        `,
      );
      return 'INSERTED';
    } catch {
      // Non-fatal in preview/offline mode
      return 'LOCAL_ONLY';
    }
  }

  async upsertItem(input: {
    id?: string;
    barcode?: string | null;
    skuRef?: string;
    name: string;
    categoryName: string;
    productType?: string;
    brand?: string;
    variant?: string;
    sizeLabel?: string;
    unit?: string;
    verticalScope?: MasterCatalogVerticalScope;
    itemType?: 'RETAIL_GOODS' | 'RAW_MATERIAL';
    isTaxExempt?: boolean;
    source?: MasterCatalogSource;
    isAdminEdited?: boolean;
  }): Promise<{ action: 'INSERTED' | 'UPDATED'; item: MasterCatalogRecord }> {
    return this.enqueueMutation(async () => {
      this.ensureLoaded();
      const rawBarcode = String(input.barcode ?? '').trim();
      const cleanBarcode = rawBarcode ? normalizeBarcodeCode(rawBarcode) : '';
      if (rawBarcode && cleanBarcode.length < 4) {
        throw new Error('Jika diisi, kode barcode minimal 4 karakter (atau kosongkan jika belum punya barcode).');
      }
      const cleanName = input.name.trim();
      if (!cleanName) {
        throw new Error('Nama produk master wajib diisi.');
      }

      const existing = input.id
        ? this.idIndex.get(input.id)
        : cleanBarcode
          ? await this.lookupByBarcode(cleanBarcode)
          : undefined;
      const cleanVariant = (input.variant ?? '').trim();
      const now = new Date().toISOString();

      const record: MasterCatalogRecord = {
        id: existing?.id || crypto.randomUUID(),
        barcode: cleanBarcode,
        skuRef: (input.skuRef ?? existing?.skuRef ?? '').trim(),
        name: cleanName,
        normalizedName: normalizeMasterSearchText(
          `${cleanName} ${input.brand ?? ''} ${cleanVariant} ${input.categoryName} ${input.productType ?? ''} ${input.sizeLabel ?? ''}`,
        ),
        categoryName: input.categoryName.trim() || 'Umum',
        productType: (input.productType ?? '').trim(),
        brand: (input.brand ?? '').trim(),
        variant: cleanVariant,
        sizeLabel: (input.sizeLabel ?? '').trim(),
        unit: (input.unit || 'pcs').trim(),
        verticalScope: input.verticalScope ?? existing?.verticalScope ?? 'RETAIL_SEMBAKO',
        itemType: input.itemType ?? existing?.itemType ?? 'RETAIL_GOODS',
        isTaxExempt: Boolean(input.isTaxExempt),
        source: input.source ?? existing?.source ?? 'MASTER_MANUAL',
        isAdminEdited: input.isAdminEdited ?? true,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };

      const clamped = clampMasterCatalogRecord(record);
      const action = this.upsertIntoLocalMemory(clamped);
      this.persistLocal();
      await this.persistRecordToPostgres(clamped);

      return {
        action: action === 'UPDATED' ? 'UPDATED' : 'INSERTED',
        item: clamped,
      };
    });
  }

  async contributeFromUser(input: {
    barcode: string;
    name: string;
    categoryName?: string;
    productType?: string;
    brand?: string;
    variant?: string;
    sizeLabel?: string;
    unit?: string;
    verticalScope?: MasterCatalogVerticalScope;
    isTaxExempt?: boolean;
  }): Promise<{ action: 'INSERTED' | 'ALREADY_EXISTS'; item: MasterCatalogRecord }> {
    return this.enqueueMutation(async () => {
      this.ensureLoaded();
      const cleanBarcode = normalizeBarcodeCode(input.barcode);
      if (!cleanBarcode || cleanBarcode.length < 6 || cleanBarcode.toUpperCase().startsWith('REF-')) {
        throw new Error('Barcode kontribusi minimal 6 karakter dan bukan kode REF internal.');
      }
      const cleanName = input.name.trim();
      if (cleanName.length < 2) {
        throw new Error('Nama barang wajib diisi minimal 2 karakter.');
      }

      const existing = await this.lookupByBarcode(cleanBarcode);
      if (existing) {
        return {
          action: 'ALREADY_EXISTS',
          item: existing,
        };
      }

      const categoryName = (input.categoryName || 'Umum').trim() || 'Umum';
      const productType = (input.productType || '').trim();
      const catLower = `${categoryName} ${productType}`.toLowerCase();
      const inferredScope: MasterCatalogVerticalScope =
        input.verticalScope ??
        (/hewan|kucing|anjing|pet/.test(catLower)
          ? 'PET_CARE'
          : /obat|p3k|vitamin|kesehatan|suplemen/.test(catLower)
          ? 'OBAT_KESEHATAN'
          : /atk|alat tulis|kertas|pulpen/.test(catLower)
          ? 'ATK_ALAT_TULIS'
          : /kebersihan|laundry|deterjen|cuci/.test(catLower)
          ? 'LAUNDRY_HOME'
          : /bumbu|masakan|bahan pokok|beras|gula|minyak|tepung/.test(catLower)
          ? 'BUMBU_POKOK'
          : /rumah|dapur|elektronik|lampu|baterai/.test(catLower)
          ? 'RUMAH_TANGGA'
          : /bangunan|material|pipa|cat/.test(catLower)
          ? 'BANGUNAN_UMUM'
          : 'RETAIL_SEMBAKO');

      const cleanVariant = (input.variant || '').trim();
      const cleanBrand = (input.brand || '').trim();
      const cleanSize = (input.sizeLabel || '').trim();
      const cleanUnit = (input.unit || 'pcs').trim() || 'pcs';
      const now = new Date().toISOString();

      const record: MasterCatalogRecord = {
        id: crypto.randomUUID(),
        barcode: cleanBarcode,
        skuRef: `USR-${cleanBarcode.slice(-6)}`,
        name: cleanName.slice(0, 195),
        normalizedName: normalizeMasterSearchText(
          `${cleanName} ${cleanBrand} ${cleanVariant} ${categoryName} ${productType} ${cleanSize}`,
        ),
        categoryName,
        productType,
        brand: cleanBrand,
        variant: cleanVariant,
        sizeLabel: cleanSize,
        unit: cleanUnit,
        verticalScope: inferredScope,
        itemType: 'RETAIL_GOODS',
        isTaxExempt: Boolean(input.isTaxExempt),
        source: 'USER_CONTRIBUTED',
        isAdminEdited: false,
        createdAt: now,
        updatedAt: now,
      };

      const clamped = clampMasterCatalogRecord(record);
      const pgOutcome = await this.persistRecordToPostgres(clamped, {
        preserveAdminEdited: true,
        insertOnlyIfMissing: true,
      });

      if (pgOutcome === 'CONFLICT_SKIPPED') {
        const racedExisting = await this.lookupByBarcode(cleanBarcode);
        if (racedExisting) {
          this.upsertIntoLocalMemory(racedExisting, { preserveAdminEdited: true });
          this.persistLocal();
          return {
            action: 'ALREADY_EXISTS',
            item: racedExisting,
          };
        }
      }

      this.upsertIntoLocalMemory(clamped, { preserveAdminEdited: true });
      this.persistLocal();

      return {
        action: 'INSERTED',
        item: clamped,
      };
    });
  }

  async exportBundle(sinceRevision?: string | null): Promise<{
    ok: boolean;
    upToDate: boolean;
    revision: string;
    totalItems: number;
    cached?: boolean;
    items: Array<{
      id: string;
      barcode: string;
      skuRef: string;
      name: string;
      categoryName: string;
      productType: string;
      brand: string;
      variant: string;
      sizeLabel: string;
      unit: string;
      verticalScope: MasterCatalogVerticalScope;
      itemType: 'RETAIL_GOODS' | 'RAW_MATERIAL';
      isTaxExempt: boolean;
    }>;
  }> {
    this.ensureLoaded();
    const cleanSince = String(sinceRevision || '').trim();
    const nowMs = Date.now();
    const BUNDLE_CACHE_TTL_MS = 5 * 60 * 1000;

    // Fast path: serve from warm memory cache without waking Neon PostgreSQL
    if (this.bundleCache && this.bundleCache.expiresAt > nowMs) {
      if (cleanSince && cleanSince === this.bundleCache.revision) {
        return {
          ok: true,
          upToDate: true,
          revision: this.bundleCache.revision,
          totalItems: this.bundleCache.totalItems,
          cached: true,
          items: [],
        };
      }
      return {
        ok: true,
        upToDate: false,
        revision: this.bundleCache.revision,
        totalItems: this.bundleCache.totalItems,
        cached: true,
        items: this.bundleCache.items,
      };
    }

    const pgStatus = await ensureMasterCatalogPostgresTables();

    if (pgStatus.ready) {
      await this.ensurePostgresBundledSeeded();
      const prisma = getPrismaClient();
      if (prisma) {
        try {
          const metaRows = await prisma.$queryRaw<
            Array<{ total: bigint | number; latest_at: Date | string | null }>
          >(
            Prisma.sql`SELECT COUNT(*)::bigint AS total, MAX(updated_at) AS latest_at FROM master_catalog_products`,
          );
          const total = Number(metaRows[0]?.total || 0);
          const latestIso = metaRows[0]?.latest_at
            ? metaRows[0].latest_at instanceof Date
              ? metaRows[0].latest_at.toISOString()
              : String(metaRows[0].latest_at)
            : this.syncState.updatedAt;
          const revision = `${MASTER_CATALOG_SNAPSHOT_VERSION}:${total}:${latestIso}`;
          if (cleanSince && cleanSince === revision) {
            return { ok: true, upToDate: true, revision, totalItems: total, items: [] };
          }

          if (total > 0) {
            const rows = await prisma.$queryRaw<PgMasterRow[]>(
              Prisma.sql`
                SELECT id::text, barcode, sku_ref, name, normalized_name, category_name,
                       product_type, brand, variant, size_label, unit, vertical_scope, item_type,
                       is_tax_exempt, source, is_admin_edited, created_at, updated_at
                FROM master_catalog_products
                ORDER BY updated_at DESC, name ASC
              `,
            );
            const mapped = rows.map((row) => {
              const rec = pgRowToRecord(row);
              return {
                id: rec.id,
                barcode: rec.barcode,
                skuRef: rec.skuRef,
                name: rec.name,
                categoryName: rec.categoryName,
                productType: rec.productType,
                brand: rec.brand,
                variant: rec.variant,
                sizeLabel: rec.sizeLabel,
                unit: rec.unit,
                verticalScope: rec.verticalScope,
                itemType: rec.itemType,
                isTaxExempt: rec.isTaxExempt,
              };
            });
            this.bundleCache = {
              expiresAt: nowMs + BUNDLE_CACHE_TTL_MS,
              revision,
              totalItems: mapped.length,
              items: mapped,
            };
            return {
              ok: true,
              upToDate: false,
              revision,
              totalItems: mapped.length,
              items: mapped,
            };
          }
        } catch {
          // Fall back to local memory bundle
        }
      }
    }

    const revision = `${MASTER_CATALOG_SNAPSHOT_VERSION}:${this.items.length}:${this.syncState.updatedAt}`;
    const items = this.items.map((rec) => ({
      id: rec.id,
      barcode: rec.barcode,
      skuRef: rec.skuRef,
      name: rec.name,
      categoryName: rec.categoryName,
      productType: rec.productType,
      brand: rec.brand,
      variant: rec.variant,
      sizeLabel: rec.sizeLabel,
      unit: rec.unit,
      verticalScope: rec.verticalScope,
      itemType: rec.itemType,
      isTaxExempt: rec.isTaxExempt,
    }));

    this.bundleCache = {
      expiresAt: nowMs + BUNDLE_CACHE_TTL_MS,
      revision,
      totalItems: items.length,
      items,
    };

    if (cleanSince && cleanSince === revision) {
      return {
        ok: true,
        upToDate: true,
        revision,
        totalItems: items.length,
        items: [],
      };
    }

    return {
      ok: true,
      upToDate: false,
      revision,
      totalItems: items.length,
      items,
    };
  }

  async contributeBatch(
    rows: Array<{
      barcode: string;
      name: string;
      categoryName?: string;
      productType?: string;
      brand?: string;
      variant?: string;
      sizeLabel?: string;
      unit?: string;
      verticalScope?: MasterCatalogVerticalScope;
      isTaxExempt?: boolean;
    }>,
  ): Promise<{ inserted: number; skipped: number }> {
    return this.enqueueMutation(async () => {
      this.ensureLoaded();
      let skipped = 0;
      const candidates: MasterCatalogRecord[] = [];
      const seenBatchKeys = new Set<string>();
      const now = new Date().toISOString();

      for (const input of rows) {
        const cleanBarcode = normalizeBarcodeCode(input.barcode || '');
        const cleanName = (input.name || '').trim();
        if (cleanBarcode.length < 6 || cleanBarcode.toUpperCase().startsWith('REF-') || !cleanName) {
          skipped += 1;
          continue;
        }
        const key = normalizeMasterBarcodeKey(cleanBarcode);
        if (
          !key ||
          seenBatchKeys.has(key) ||
          this.barcodeIndex.has(key) ||
          this.items.length + candidates.length >= MASTER_CATALOG_SCALE_TARGET
        ) {
          skipped += 1;
          continue;
        }
        seenBatchKeys.add(key);

        const categoryName = (input.categoryName || 'Umum').trim() || 'Umum';
        const productType = (input.productType || '').trim();
        const inferredScope: MasterCatalogVerticalScope =
          input.verticalScope ??
          (categoryName.toLowerCase().includes('obat') || categoryName.toLowerCase().includes('kesehatan')
            ? 'OBAT_KESEHATAN'
            : categoryName.toLowerCase().includes('atk') || categoryName.toLowerCase().includes('kertas')
            ? 'ATK_ALAT_TULIS'
            : categoryName.toLowerCase().includes('bangunan')
            ? 'BANGUNAN_UMUM'
            : categoryName.toLowerCase().includes('hewan') || categoryName.toLowerCase().includes('pet')
            ? 'PET_CARE'
            : categoryName.toLowerCase().includes('dapur') || categoryName.toLowerCase().includes('bahan')
            ? 'FNB_BAHAN_BAKU'
            : 'RETAIL_SEMBAKO');

        const cleanVariant = (input.variant || '').trim();
        const cleanBrand = (input.brand || '').trim();
        const cleanSize = (input.sizeLabel || '').trim();
        const cleanUnit = (input.unit || 'pcs').trim() || 'pcs';

        const record: MasterCatalogRecord = {
          id: crypto.randomUUID(),
          barcode: cleanBarcode,
          skuRef: `USR-${cleanBarcode.slice(-6)}`,
          name: cleanName.slice(0, 195),
          normalizedName: normalizeMasterSearchText(
            `${cleanName} ${cleanBrand} ${cleanVariant} ${categoryName} ${productType} ${cleanSize}`,
          ),
          categoryName,
          productType,
          brand: cleanBrand,
          variant: cleanVariant,
          sizeLabel: cleanSize,
          unit: cleanUnit,
          verticalScope: inferredScope,
          itemType: 'RETAIL_GOODS',
          isTaxExempt: Boolean(input.isTaxExempt),
          source: 'USER_CONTRIBUTED',
          isAdminEdited: false,
          createdAt: now,
          updatedAt: now,
        };
        candidates.push(clampMasterCatalogRecord(record));
      }

      if (candidates.length === 0) {
        return { inserted: 0, skipped };
      }

      // Check existing Neon PostgreSQL normalized keys (handles leading-zero variants + multi-instance races)
      let toInsert = candidates;
      const pgStatus = await ensureMasterCatalogPostgresTables();
      if (pgStatus.ready) {
        await this.ensurePostgresBundledSeeded();
        const prisma = getPrismaClient();
        if (prisma) {
          try {
            const candidateKeys = candidates.map((c) => normalizeMasterBarcodeKey(c.barcode) || c.barcode);
            const existingRows = await prisma.$queryRaw<Array<{ barcode: string }>>(
              Prisma.sql`
                SELECT barcode
                FROM master_catalog_products
                WHERE UPPER(COALESCE(NULLIF(LTRIM(barcode, '0'), ''), barcode)) IN (${Prisma.join(candidateKeys)})
              `,
            );
            const pgExistingKeys = new Set(
              existingRows.map((r) => normalizeMasterBarcodeKey(String(r.barcode))),
            );
            const filtered: MasterCatalogRecord[] = [];
            for (const c of candidates) {
              const k = normalizeMasterBarcodeKey(c.barcode);
              if (pgExistingKeys.has(k)) {
                skipped += 1;
              } else {
                filtered.push(c);
              }
            }
            toInsert = filtered;
          } catch {
            // Fall through cleanly to ON CONFLICT (barcode) DO NOTHING guard
          }
        }
      }

      let inserted = 0;
      if (toInsert.length > 0) {
        const pgInsertedBarcodes = await this.persistBatchToPostgres(toInsert, {
          preserveAdminEdited: true,
          insertOnlyIfMissing: true,
        });

        if (pgInsertedBarcodes !== null) {
          for (const rec of toInsert) {
            if (pgInsertedBarcodes.has(rec.barcode)) {
              this.upsertIntoLocalMemory(rec, { preserveAdminEdited: true });
              inserted += 1;
            } else {
              skipped += 1;
            }
          }
        } else {
          for (const rec of toInsert) {
            this.upsertIntoLocalMemory(rec, { preserveAdminEdited: true });
            inserted += 1;
          }
        }
      }

      if (inserted > 0) {
        this.syncState = {
          ...this.syncState,
          updatedAt: now,
        };
        this.persistLocal();
      }

      return { inserted, skipped };
    });
  }

  async deleteItem(id: string): Promise<boolean> {
    return this.enqueueMutation(async () => {
      this.ensureLoaded();
      const exists = this.idIndex.has(id);
      if (exists) {
        this.items = this.items.filter((x) => x.id !== id);
        this.rebuildIndexes();
        this.persistLocal();
      }
      const pgStatus = await ensureMasterCatalogPostgresTables();
      if (pgStatus.ready) {
        const prisma = getPrismaClient();
        if (prisma) {
          try {
            await prisma.$executeRaw(
              Prisma.sql`DELETE FROM master_catalog_products WHERE id = ${id}::uuid`,
            );
            return true;
          } catch {
            // keep local result
          }
        }
      }
      return exists;
    });
  }

  async bulkImportItems(
    rows: Array<{
      barcode?: string | null;
      skuRef?: string;
      name: string;
      categoryName: string;
      productType?: string;
      brand?: string;
      variant?: string;
      sizeLabel?: string;
      unit?: string;
      verticalScope?: MasterCatalogVerticalScope;
      itemType?: 'RETAIL_GOODS' | 'RAW_MATERIAL';
      isTaxExempt?: boolean;
    }>,
    source: MasterCatalogSource = 'CSV_IMPORT',
  ): Promise<{ inserted: number; updated: number; skipped: number; totalAfter: number }> {
    return this.enqueueMutation(async () => {
      this.ensureLoaded();
      let inserted = 0;
      let updated = 0;
      let skipped = 0;
      const pgBatch: MasterCatalogRecord[] = [];

      for (const row of rows) {
        const rawBarcode = String(row.barcode || '').trim();
        const cleanBarcode = rawBarcode ? normalizeBarcodeCode(rawBarcode) : '';
        const cleanName = (row.name || '').trim();
        if (!cleanName || (rawBarcode && cleanBarcode.length < 4)) {
          skipped += 1;
          continue;
        }
        if (
          this.items.length >= MASTER_CATALOG_SCALE_TARGET &&
          (!cleanBarcode || !this.barcodeIndex.has(normalizeMasterBarcodeKey(cleanBarcode)))
        ) {
          skipped += 1;
          continue;
        }
        const record = seedToRecord(
          {
            barcode: cleanBarcode,
            skuRef: row.skuRef || '',
            name: cleanName,
            categoryName: row.categoryName || 'Umum',
            productType: row.productType || '',
            brand: row.brand || '',
            variant: row.variant || '',
            sizeLabel: row.sizeLabel || '',
            unit: row.unit || 'pcs',
            verticalScope: row.verticalScope || 'RETAIL_SEMBAKO',
            itemType: row.itemType || 'RETAIL_GOODS',
            isTaxExempt: Boolean(row.isTaxExempt),
          },
          source,
        );
        const outcome = this.upsertIntoLocalMemory(record, { preserveAdminEdited: true });
        if (outcome === 'INSERTED') {
          inserted += 1;
          pgBatch.push(record);
        } else if (outcome === 'UPDATED') {
          updated += 1;
          pgBatch.push(record);
        } else {
          skipped += 1;
        }
      }

      await this.persistBatchToPostgres(pgBatch, { preserveAdminEdited: true });
      this.persistLocal();
      return {
        inserted,
        updated,
        skipped,
        totalAfter: this.items.length,
      };
    });
  }

  /**
   * 1-Click Master Catalog Sync:
   * - Fast batched upsert of all bundled Indonesian UMKM & Open Food Facts SKUs (preserving `isAdminEdited`).
   * - Fetches additional live Indonesian pages (100/page) from Open Food Facts (`world.openfoodfacts.org`)
   *   starting beyond pre-indexed snapshot pages, with 8.5s timeout + polite retry on HTTP 503.
   */
  async syncFromCenter(opts?: {
    fetchOpenFoodFacts?: boolean;
    maxRemotePages?: number;
  }): Promise<{
    ok: boolean;
    curatedInserted: number;
    curatedUpdated: number;
    remoteInserted: number;
    skippedAdminEdited: number;
    totalItems: number;
    storageEngine: 'NEON_POSTGRES_INDEXED' | 'LOCAL_INDEXED_FALLBACK';
    message: string;
    syncState: MasterCatalogSyncStatus;
  }> {
    return this.enqueueMutation(async () => {
      this.ensureLoaded();
      const seeds = buildBundledMasterCatalogSeeds();
      let curatedInserted = 0;
      let curatedUpdated = 0;
      let skippedAdminEdited = 0;
      const pgBatch: MasterCatalogRecord[] = [];

      for (const s of seeds) {
        const rec = seedToRecord(s, s.source);
        const outcome = this.upsertIntoLocalMemory(rec, { preserveAdminEdited: true });
        if (outcome === 'INSERTED') {
          curatedInserted += 1;
          pgBatch.push(rec);
        } else if (outcome === 'UPDATED') {
          curatedUpdated += 1;
          pgBatch.push(rec);
        } else {
          skippedAdminEdited += 1;
        }
      }

      await this.persistBatchToPostgres(pgBatch, { preserveAdminEdited: true });
      this.pgBundledSeedChecked = true;

      let remoteInserted = 0;
      let remoteAttempted = false;
      let remoteThrottled = false;
      let nextRemotePage =
        this.syncState.lastRemotePage && this.syncState.lastRemotePage >= 11
          ? this.syncState.lastRemotePage
          : 10;

      if (opts?.fetchOpenFoodFacts !== false && typeof fetch === 'function') {
        const pagesToPull = Math.min(3, Math.max(1, Number(opts?.maxRemotePages ?? 2)));
        const remotePgBatch: MasterCatalogRecord[] = [];

        for (let step = 0; step < pagesToPull; step++) {
          nextRemotePage = nextRemotePage >= 90 ? 11 : nextRemotePage + 1;
          remoteAttempted = true;
          try {
            const url = `https://world.openfoodfacts.org/cgi/search.pl?action=process&tagtype_0=countries&tag_contains_0=contains&tag_0=indonesia&fields=code,product_name,product_name_id,brands,quantity,categories_tags&json=1&page_size=100&page=${nextRemotePage}`;
            let resp = await fetch(url, {
              method: 'GET',
              headers: {
                Accept: 'application/json',
                'User-Agent': 'KasirAkunUMKM/1.0 (https://kasirakun.id)',
              },
              signal: AbortSignal.timeout(8500),
            });
            if (resp.status === 503 || resp.status === 429) {
              await new Promise((r) => setTimeout(r, 900));
              resp = await fetch(url, {
                method: 'GET',
                headers: {
                  Accept: 'application/json',
                  'User-Agent': 'KasirAkunUMKM/1.0 (https://kasirakun.id)',
                },
                signal: AbortSignal.timeout(8500),
              });
            }
            if (!resp.ok) {
              remoteThrottled = true;
              break;
            }

            const data = (await resp.json()) as {
              products?: Array<{
                code?: string;
                product_name?: string;
                product_name_id?: string;
                brands?: string;
                quantity?: string;
                categories_tags?: string[];
              }>;
            };
            const list = Array.isArray(data?.products) ? data.products : [];
            for (const p of list) {
              const rawCode = normalizeBarcodeCode(String(p.code || ''));
              const rawName = String(p.product_name_id || p.product_name || '')
                .replace(/[\t\r\n]+/g, ' ')
                .replace(/\s+/g, ' ')
                .trim();
              if (!/^\d{8,14}$/.test(rawCode) || rawName.length < 3) continue;

              const hint = inferTaxonomyHintFromOpenFoodFacts(rawCode, {
                code: rawCode,
                productName: rawName,
                brands: String(p.brands || ''),
                quantity: String(p.quantity || ''),
                categoriesTags: Array.isArray(p.categories_tags)
                  ? p.categories_tags.slice(0, 10).map(String)
                  : [],
              });
              const rec = seedToRecord(
                {
                  barcode: hint.barcode,
                  skuRef: `OFF-${hint.barcode.slice(-6)}`,
                  name: hint.name.slice(0, 195),
                  categoryName: hint.categoryName,
                  productType: hint.productType,
                  brand: hint.brand,
                  variant: hint.variant || '',
                  sizeLabel: hint.sizeLabel,
                  unit: hint.unit,
                  verticalScope:
                    hint.categoryName === 'Bumbu & Masakan' || hint.categoryName === 'Bahan Pokok'
                      ? 'BUMBU_POKOK'
                      : hint.categoryName === 'Kebersihan Rumah & Laundry'
                      ? 'LAUNDRY_HOME'
                      : 'RETAIL_SEMBAKO',
                  isTaxExempt: hint.isTaxExempt,
                },
                'OPEN_FOOD_FACTS',
              );
              const outcome = this.upsertIntoLocalMemory(rec, { preserveAdminEdited: true });
              if (outcome === 'INSERTED') {
                remoteInserted += 1;
                remotePgBatch.push(rec);
              } else if (outcome === 'SKIPPED_ADMIN_EDITED') {
                skippedAdminEdited += 1;
              }
            }
          } catch {
            remoteThrottled = true;
            break;
          }
        }

        if (remotePgBatch.length > 0) {
          await this.persistBatchToPostgres(remotePgBatch, {
            preserveAdminEdited: true,
            insertOnlyIfMissing: true,
          });
        }
      }

      const now = new Date().toISOString();
      const pgStatus = await ensureMasterCatalogPostgresTables();
      const storageEngine: 'NEON_POSTGRES_INDEXED' | 'LOCAL_INDEXED_FALLBACK' = pgStatus.ready
        ? 'NEON_POSTGRES_INDEXED'
        : 'LOCAL_INDEXED_FALLBACK';

      const message =
        remoteInserted > 0
          ? `Update katalog pusat berhasil: +${curatedInserted} kurasi baru, +${remoteInserted} produk Indonesia terbaru, total ${this.items.length.toLocaleString('id-ID')} produk terindeks.`
          : remoteAttempted && remoteThrottled
          ? `Sinkronisasi katalog pusat selesai (${curatedInserted} baru, ${curatedUpdated} diperbarui, total ${this.items.length.toLocaleString('id-ID')} produk). Server Open Food Facts sedang padat—coba klik lagi beberapa saat lagi atau gunakan Impor CSV.`
          : `Sinkronisasi katalog pusat selesai (${curatedInserted} baru, ${curatedUpdated} diperbarui, total ${this.items.length.toLocaleString('id-ID')} produk terindeks).`;

      this.syncState = {
        id: 'master-catalog-default',
        lastSyncAt: now,
        lastSyncSource: remoteInserted > 0 ? 'CURATED_ID+OPEN_FOOD_FACTS' : 'CURATED_ID',
        lastRemotePage: nextRemotePage,
        totalSeededCount: seeds.length,
        totalRemoteAdded: this.syncState.totalRemoteAdded + remoteInserted,
        lastStatus: 'SYNCED',
        lastMessage: message,
        updatedAt: now,
      };
      this.persistLocal();

      if (pgStatus.ready) {
        const prisma = getPrismaClient();
        if (prisma) {
          try {
            await prisma.$executeRaw(
              Prisma.sql`
                INSERT INTO master_catalog_sync_state (
                  id, last_sync_at, last_sync_source, last_remote_page,
                  total_seeded_count, total_remote_added, last_status, last_message, updated_at
                )
                VALUES (
                  'master-catalog-default', NOW(), ${this.syncState.lastSyncSource},
                  ${this.syncState.lastRemotePage}, ${this.syncState.totalSeededCount},
                  ${this.syncState.totalRemoteAdded}, 'SYNCED', ${message}, NOW()
                )
                ON CONFLICT (id) DO UPDATE SET
                  last_sync_at = NOW(),
                  last_sync_source = EXCLUDED.last_sync_source,
                  last_remote_page = EXCLUDED.last_remote_page,
                  total_seeded_count = EXCLUDED.total_seeded_count,
                  total_remote_added = EXCLUDED.total_remote_added,
                  last_status = EXCLUDED.last_status,
                  last_message = EXCLUDED.last_message,
                  updated_at = NOW()
              `,
            );
          } catch {
            // non-fatal
          }
        }
      }

      return {
        ok: true,
        curatedInserted,
        curatedUpdated,
        remoteInserted,
        skippedAdminEdited,
        totalItems: this.items.length,
        storageEngine,
        message,
        syncState: this.syncState,
      };
    });
  }
}

const storesByDataRoot = new Map<string, MasterCatalogStore>();

export function getMasterCatalogStore(dataRootOverride?: string): MasterCatalogStore {
  const key = path.resolve(dataRootOverride || resolveDefaultDataRoot());
  let store = storesByDataRoot.get(key);
  if (!store) {
    store = new MasterCatalogStore(key);
    storesByDataRoot.set(key, store);
  }
  return store;
}
