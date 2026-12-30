/**
 * Persistent IndexedDB cache for the Master Admin Product Catalog panel.
 *
 * Security & Scope:
 * - Caches ONLY shared public/reference product catalog data (barcodes, product names,
 *   categories, aggregate counts) — NEVER customer accounts, credentials, or tenant financial data.
 * - Stored in the existing `master_catalog_cache` IndexedDB object store under a dedicated key
 *   (`master_admin_panel_v1`), isolated from the POS barcode bundle (`default`).
 * - Enables instant next-day paint in Master Admin (stale-while-revalidate) instead of flashing `0`
 *   while Neon PostgreSQL wakes up from scale-to-zero.
 */

import type {
  MasterCatalogRecord,
  MasterCatalogStats,
} from '../catalog/master-catalog-db.ts';
import { MASTER_CATALOG_CACHE_STORE, openOfflineDb } from './offline-store.ts';

export const MASTER_ADMIN_CATALOG_CACHE_ID = 'master_admin_panel_v1';
export const MAX_PERSISTED_CATALOG_PAGES = 10;
export const MASTER_CATALOG_CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export interface CachedCatalogPage {
  items: MasterCatalogRecord[];
  total: number;
  cachedAt: number;
}

export interface MasterAdminCatalogCacheEntry {
  id: typeof MASTER_ADMIN_CATALOG_CACHE_ID;
  stats: MasterCatalogStats | null;
  pages: Record<string, CachedCatalogPage>;
  updatedAt: number;
}

export function buildMasterCatalogQueryKey(params: {
  searchQuery: string;
  categoryFilter: string;
  sortBy: string;
  pageSize: number;
  page: number;
}): string {
  return `${params.searchQuery.trim()}|${params.categoryFilter}|${params.sortBy}|${params.pageSize}|${params.page}`;
}

export function pruneCatalogCachePages(
  pages: Record<string, CachedCatalogPage>,
  maxPages = MAX_PERSISTED_CATALOG_PAGES,
): Record<string, CachedCatalogPage> {
  const entries = Object.entries(pages);
  if (entries.length <= maxPages) return { ...pages };
  entries.sort((a, b) => (b[1]?.cachedAt ?? 0) - (a[1]?.cachedAt ?? 0));
  return Object.fromEntries(entries.slice(0, Math.max(1, maxPages)));
}

export function upsertMasterAdminCatalogCacheEntry(params: {
  prev: MasterAdminCatalogCacheEntry | null;
  stats?: MasterCatalogStats | null;
  queryKey?: string;
  pageData?: CachedCatalogPage;
  nowMs?: number;
  maxPages?: number;
}): MasterAdminCatalogCacheEntry {
  const now = params.nowMs ?? Date.now();
  const basePages: Record<string, CachedCatalogPage> = params.prev?.pages
    ? { ...params.prev.pages }
    : {};
  if (params.queryKey && params.pageData) {
    basePages[params.queryKey] = params.pageData;
  }
  return {
    id: MASTER_ADMIN_CATALOG_CACHE_ID,
    stats: params.stats !== undefined ? params.stats : params.prev?.stats ?? null,
    pages: pruneCatalogCachePages(basePages, params.maxPages ?? MAX_PERSISTED_CATALOG_PAGES),
    updatedAt: now,
  };
}

export function isMasterAdminCatalogCacheValid(
  entry: unknown,
  nowMs = Date.now(),
  maxAgeMs = MASTER_CATALOG_CACHE_MAX_AGE_MS,
): entry is MasterAdminCatalogCacheEntry {
  if (!entry || typeof entry !== 'object') return false;
  const candidate = entry as Partial<MasterAdminCatalogCacheEntry>;
  if (candidate.id !== MASTER_ADMIN_CATALOG_CACHE_ID) return false;
  if (typeof candidate.updatedAt !== 'number' || !Number.isFinite(candidate.updatedAt)) {
    return false;
  }
  if (nowMs - candidate.updatedAt > maxAgeMs) return false;
  if (!candidate.pages || typeof candidate.pages !== 'object') return false;
  return true;
}

export async function readMasterAdminCatalogCache(): Promise<MasterAdminCatalogCacheEntry | null> {
  try {
    const db = await openOfflineDb();
    if (!db) return null;
    const raw = await new Promise<unknown>((resolve) => {
      try {
        const tx = db.transaction(MASTER_CATALOG_CACHE_STORE, 'readonly');
        const req = tx.objectStore(MASTER_CATALOG_CACHE_STORE).get(MASTER_ADMIN_CATALOG_CACHE_ID);
        req.onsuccess = () => resolve(req.result ?? null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    if (!isMasterAdminCatalogCacheValid(raw)) return null;
    return raw;
  } catch {
    return null;
  }
}

export async function writeMasterAdminCatalogCache(
  entry: MasterAdminCatalogCacheEntry,
): Promise<boolean> {
  try {
    const db = await openOfflineDb();
    if (!db) return false;
    return await new Promise<boolean>((resolve) => {
      try {
        const tx = db.transaction(MASTER_CATALOG_CACHE_STORE, 'readwrite');
        tx.objectStore(MASTER_CATALOG_CACHE_STORE).put(entry);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch {
        resolve(false);
      }
    });
  } catch {
    return false;
  }
}

export async function clearMasterAdminCatalogCache(): Promise<void> {
  try {
    const db = await openOfflineDb();
    if (!db) return;
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(MASTER_CATALOG_CACHE_STORE, 'readwrite');
        tx.objectStore(MASTER_CATALOG_CACHE_STORE).delete(MASTER_ADMIN_CATALOG_CACHE_ID);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  } catch {
    // non-fatal
  }
}
