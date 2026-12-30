import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MASTER_ADMIN_CATALOG_CACHE_ID,
  MASTER_CATALOG_CACHE_MAX_AGE_MS,
  buildMasterCatalogQueryKey,
  isMasterAdminCatalogCacheValid,
  pruneCatalogCachePages,
  upsertMasterAdminCatalogCacheEntry,
} from './master-admin-catalog-cache.ts';
import type { MasterCatalogStats } from '../catalog/master-catalog-db.ts';

const SAMPLE_STATS: MasterCatalogStats = {
  totalItems: 9120,
  scaleTarget: 50000,
  utilizationPct: 18.2,
  estimatedStorageMb: 4.12,
  storageEngine: 'NEON_POSTGRES_INDEXED',
  postgresConnected: true,
  pgTrgmEnabled: true,
  byCategory: [
    { categoryName: 'Bahan Pokok', count: 3200 },
    { categoryName: 'Minuman', count: 2100 },
  ],
  bySource: { CSV_IMPORT: 9120 },
  syncState: {
    id: 'default',
    lastSyncAt: '2026-12-30T08:00:00.000Z',
    lastSyncSource: 'CSV_IMPORT',
    lastRemotePage: 1,
    totalSeededCount: 9120,
    totalRemoteAdded: 0,
    lastStatus: 'OK',
    lastMessage: 'Synced',
    updatedAt: '2026-12-30T08:00:00.000Z',
  },
};

describe('Master Admin Catalog IndexedDB Cache Helpers', () => {
  it('builds deterministic query keys trimming whitespace', () => {
    const k1 = buildMasterCatalogQueryKey({
      searchQuery: '  indomie  ',
      categoryFilter: 'ALL',
      sortBy: 'CATEGORY',
      pageSize: 20,
      page: 0,
    });
    const k2 = buildMasterCatalogQueryKey({
      searchQuery: 'indomie',
      categoryFilter: 'ALL',
      sortBy: 'CATEGORY',
      pageSize: 20,
      page: 0,
    });
    assert.equal(k1, k2);
    assert.equal(k1, 'indomie|ALL|CATEGORY|20|0');
  });

  it('prunes oldest pages when exceeding max persisted page count', () => {
    const pages: Record<string, { items: []; total: number; cachedAt: number }> = {};
    for (let i = 0; i < 14; i++) {
      pages[`q-${i}`] = { items: [], total: i, cachedAt: 1000 + i * 100 };
    }
    const pruned = pruneCatalogCachePages(pages, 10);
    assert.equal(Object.keys(pruned).length, 10);
    assert.ok('q-13' in pruned);
    assert.ok('q-4' in pruned);
    assert.ok(!('q-0' in pruned));
    assert.ok(!('q-3' in pruned));
  });

  it('upserts stats and page snapshots and validates expiration cleanly', () => {
    const now = Date.UTC(2026, 11, 30, 10, 0, 0);
    const entry = upsertMasterAdminCatalogCacheEntry({
      prev: null,
      stats: SAMPLE_STATS,
      queryKey: '|ALL|CATEGORY|20|0',
      pageData: { items: [], total: 9120, cachedAt: now },
      nowMs: now,
    });

    assert.equal(entry.id, MASTER_ADMIN_CATALOG_CACHE_ID);
    assert.equal(entry.stats?.totalItems, 9120);
    assert.equal(entry.pages['|ALL|CATEGORY|20|0']?.total, 9120);
    assert.equal(isMasterAdminCatalogCacheValid(entry, now + 1000), true);
    assert.equal(
      isMasterAdminCatalogCacheValid(entry, now + MASTER_CATALOG_CACHE_MAX_AGE_MS + 1),
      false,
    );
    assert.equal(isMasterAdminCatalogCacheValid({ id: 'wrong', pages: {}, updatedAt: now }), false);
  });
});
