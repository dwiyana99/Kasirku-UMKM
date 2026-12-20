/**
 * KasirAkun UMKM — Local-First Master Catalog Bundle & Queued Contributions
 *
 * Designed specifically to minimize Neon PostgreSQL CU-hours:
 * - On login (once), downloads the Master Catalog bundle into IndexedDB only when `revision` changed.
 * - Barcode lookups & product searches check local IndexedDB + memory index first (0ms, 0 Neon queries).
 * - New barcoded items contributed by users are queued locally when in DAILY_SCHEDULED mode (or offline)
 *   and pushed in a single batch at daily backup hour.
 */

import { isSameBarcodeNumber, normalizeBarcodeCode } from '../pos/barcode-scanner-engine.ts';
import {
  MASTER_CATALOG_CACHE_STORE,
  PENDING_MASTER_CONTRIB_STORE,
  openOfflineDb,
} from './offline-store.ts';

export interface LocalMasterCatalogItem {
  id: string;
  barcode: string;
  skuRef?: string;
  name: string;
  categoryName: string;
  productType: string;
  brand: string;
  variant?: string;
  sizeLabel: string;
  unit: string;
  verticalScope: string;
  itemType: 'RETAIL_GOODS' | 'RAW_MATERIAL';
  isTaxExempt: boolean;
}

export interface LocalMasterCatalogBundle {
  id: 'default';
  revision: string;
  syncedAt: string;
  totalItems: number;
  items: LocalMasterCatalogItem[];
}

export interface PendingMasterContribution {
  barcode: string;
  name: string;
  categoryName: string;
  productType: string;
  brand: string;
  variant: string;
  sizeLabel: string;
  unit: string;
  isTaxExempt: boolean;
  queuedAt: string;
}

const MEMORY_CACHE_KEY = '__kasirakun_local_master_bundle_cache__';
const CONTRIB_FALLBACK_KEY = 'kasirakun_pending_master_contrib_v1';
const BUNDLE_META_STORAGE_KEY = 'kasirakun_local_master_meta_v1';
const LOCAL_MASTER_UPDATED_EVENT = 'kasirakun-local-master-catalog-updated';

let inMemoryBundle: LocalMasterCatalogBundle | null = null;
let inMemoryBarcodeMap: Map<string, LocalMasterCatalogItem> | null = null;

function normalizeKey(raw: string): string {
  const clean = normalizeBarcodeCode(raw);
  if (!clean) return '';
  if (/^\d{6,}$/.test(clean)) {
    return clean.replace(/^0+/, '') || '0';
  }
  return clean.toUpperCase();
}

function rebuildMemoryIndex(bundle: LocalMasterCatalogBundle | null): void {
  inMemoryBundle = bundle;
  if (!bundle) {
    inMemoryBarcodeMap = null;
    return;
  }
  const map = new Map<string, LocalMasterCatalogItem>();
  for (const item of bundle.items) {
    const k = normalizeKey(item.barcode);
    if (k) map.set(k, item);
  }
  inMemoryBarcodeMap = map;
}

function emitLocalCatalogUpdated(): void {
  if (
    typeof window !== 'undefined' &&
    typeof window.dispatchEvent === 'function' &&
    typeof CustomEvent === 'function'
  ) {
    window.dispatchEvent(new CustomEvent(LOCAL_MASTER_UPDATED_EVENT));
  }
}

export function subscribeLocalMasterCatalogUpdates(cb: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
    return () => {};
  }
  window.addEventListener(LOCAL_MASTER_UPDATED_EVENT, cb);
  return () => {
    if (typeof window.removeEventListener === 'function') {
      window.removeEventListener(LOCAL_MASTER_UPDATED_EVENT, cb);
    }
  };
}

export function getLocalMasterCatalogMetaFast(): {
  revision: string | null;
  syncedAt: string | null;
  totalItems: number;
} {
  if (inMemoryBundle) {
    return {
      revision: inMemoryBundle.revision,
      syncedAt: inMemoryBundle.syncedAt,
      totalItems: inMemoryBundle.totalItems,
    };
  }
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = window.localStorage.getItem(BUNDLE_META_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          revision?: string;
          syncedAt?: string;
          totalItems?: number;
        };
        return {
          revision: parsed.revision ?? null,
          syncedAt: parsed.syncedAt ?? null,
          totalItems: Number(parsed.totalItems ?? 0),
        };
      }
    } catch {
      // ignore
    }
  }
  return { revision: null, syncedAt: null, totalItems: 0 };
}

export async function saveLocalMasterCatalogBundle(
  bundle: LocalMasterCatalogBundle
): Promise<void> {
  rebuildMemoryIndex(bundle);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(
        BUNDLE_META_STORAGE_KEY,
        JSON.stringify({
          revision: bundle.revision,
          syncedAt: bundle.syncedAt,
          totalItems: bundle.items.length,
        })
      );
    } catch {
      // ignore
    }
  }

  const db = await openOfflineDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(MASTER_CATALOG_CACHE_STORE, 'readwrite');
        tx.objectStore(MASTER_CATALOG_CACHE_STORE).put(bundle);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
    db.close();
  } else if (typeof globalThis !== 'undefined') {
    (globalThis as Record<string, unknown>)[MEMORY_CACHE_KEY] = bundle;
  }
  emitLocalCatalogUpdated();
}

export async function loadLocalMasterCatalogBundle(): Promise<LocalMasterCatalogBundle | null> {
  if (inMemoryBundle) return inMemoryBundle;

  const db = await openOfflineDb();
  if (db) {
    const result = await new Promise<LocalMasterCatalogBundle | null>((resolve) => {
      try {
        const tx = db.transaction(MASTER_CATALOG_CACHE_STORE, 'readonly');
        const req = tx.objectStore(MASTER_CATALOG_CACHE_STORE).get('default');
        req.onsuccess = () =>
          resolve((req.result as LocalMasterCatalogBundle | undefined) ?? null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    db.close();
    if (result) {
      rebuildMemoryIndex(result);
      return result;
    }
  } else if (typeof globalThis !== 'undefined') {
    const fallback = (globalThis as Record<string, unknown>)[MEMORY_CACHE_KEY] as
      | LocalMasterCatalogBundle
      | undefined;
    if (fallback) {
      rebuildMemoryIndex(fallback);
      return fallback;
    }
  }
  return null;
}

/**
 * Pure O(1)/linear helper to find a barcode inside an array or pre-indexed local catalog bundle.
 */
export function findInLocalMasterCatalogItems(
  items: LocalMasterCatalogItem[],
  rawBarcode: string
): LocalMasterCatalogItem | null {
  const clean = normalizeBarcodeCode(rawBarcode);
  if (clean.length < 4) return null;
  for (const item of items) {
    if (isSameBarcodeNumber(item.barcode, clean)) return item;
    if (item.skuRef && item.skuRef.trim().toUpperCase() === clean.toUpperCase()) return item;
  }
  return null;
}

export function searchLocalMasterCatalogItems(
  items: LocalMasterCatalogItem[],
  params: { query: string; category?: string; verticalScope?: string; limit?: number }
): LocalMasterCatalogItem[] {
  const q = params.query.trim().toLowerCase();
  const cat = (params.category || '').trim().toLowerCase();
  const scope = (params.verticalScope || '').trim().toUpperCase();
  const limit = Math.min(50, Math.max(1, params.limit ?? 15));

  const tokens = q.split(/\s+/).filter(Boolean);
  const hits: LocalMasterCatalogItem[] = [];
  for (const item of items) {
    if (cat && item.categoryName.toLowerCase() !== cat) continue;
    if (scope && item.verticalScope.toUpperCase() !== scope) continue;
    if (tokens.length > 0) {
      const hay = `${item.barcode} ${item.skuRef || ''} ${item.name} ${item.brand} ${item.categoryName} ${item.productType} ${item.variant || ''} ${item.sizeLabel}`.toLowerCase();
      let allMatch = true;
      for (const t of tokens) {
        if (!hay.includes(t)) {
          allMatch = false;
          break;
        }
      }
      if (!allMatch) continue;
    }
    hits.push(item);
    if (hits.length >= limit) break;
  }
  return hits;
}

export async function lookupLocalMasterCatalogByBarcode(
  rawBarcode: string
): Promise<LocalMasterCatalogItem | null> {
  const clean = normalizeBarcodeCode(rawBarcode);
  if (clean.length < 4) return null;

  if (!inMemoryBundle) {
    await loadLocalMasterCatalogBundle();
  }
  if (inMemoryBarcodeMap) {
    const key = normalizeKey(clean);
    const direct = key ? inMemoryBarcodeMap.get(key) : undefined;
    if (direct) return direct;
  }
  if (inMemoryBundle) {
    return findInLocalMasterCatalogItems(inMemoryBundle.items, clean);
  }
  return null;
}

export async function searchLocalMasterCatalog(params: {
  query: string;
  category?: string;
  verticalScope?: string;
  limit?: number;
}): Promise<LocalMasterCatalogItem[]> {
  if (!inMemoryBundle) {
    await loadLocalMasterCatalogBundle();
  }
  if (!inMemoryBundle || inMemoryBundle.items.length === 0) return [];
  return searchLocalMasterCatalogItems(inMemoryBundle.items, params);
}

function readContribFallback(): Record<string, PendingMasterContribution> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(CONTRIB_FALLBACK_KEY);
    return raw ? (JSON.parse(raw) as Record<string, PendingMasterContribution>) : {};
  } catch {
    return {};
  }
}

function writeContribFallback(map: Record<string, PendingMasterContribution>): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(CONTRIB_FALLBACK_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export async function queuePendingMasterContribution(
  entry: Omit<PendingMasterContribution, 'queuedAt'>
): Promise<void> {
  const clean = normalizeBarcodeCode(entry.barcode);
  if (clean.length < 6 || clean.toUpperCase().startsWith('REF-') || !entry.name.trim()) return;

  const record: PendingMasterContribution = {
    ...entry,
    barcode: clean,
    queuedAt: new Date().toISOString(),
  };

  // Also inject immediately into local in-memory/IndexedDB catalog bundle so subsequent scans resolve locally!
  if (inMemoryBundle && inMemoryBarcodeMap) {
    const key = normalizeKey(clean);
    if (key && !inMemoryBarcodeMap.has(key)) {
      const localItem: LocalMasterCatalogItem = {
        id: `local-${clean}`,
        barcode: clean,
        skuRef: '',
        name: record.name,
        categoryName: record.categoryName || 'Umum',
        productType: record.productType || '',
        brand: record.brand || '',
        variant: record.variant || '',
        sizeLabel: record.sizeLabel || '',
        unit: record.unit || 'pcs',
        verticalScope: 'RETAIL_SEMBAKO',
        itemType: 'RETAIL_GOODS',
        isTaxExempt: record.isTaxExempt,
      };
      inMemoryBarcodeMap.set(key, localItem);
      inMemoryBundle.items.push(localItem);
      inMemoryBundle.totalItems = inMemoryBundle.items.length;
    }
  }

  const db = await openOfflineDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(PENDING_MASTER_CONTRIB_STORE, 'readwrite');
        tx.objectStore(PENDING_MASTER_CONTRIB_STORE).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
    db.close();
  } else {
    const map = readContribFallback();
    map[clean] = record;
    writeContribFallback(map);
  }
  emitLocalCatalogUpdated();
}

export async function listPendingMasterContributions(): Promise<PendingMasterContribution[]> {
  const db = await openOfflineDb();
  if (db) {
    const rows = await new Promise<PendingMasterContribution[]>((resolve) => {
      try {
        const tx = db.transaction(PENDING_MASTER_CONTRIB_STORE, 'readonly');
        const req = tx.objectStore(PENDING_MASTER_CONTRIB_STORE).getAll();
        req.onsuccess = () => resolve((req.result as PendingMasterContribution[]) ?? []);
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });
    db.close();
    return rows;
  }
  return Object.values(readContribFallback());
}

export async function clearPendingMasterContributions(barcodes: string[]): Promise<void> {
  if (barcodes.length === 0) return;
  const db = await openOfflineDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(PENDING_MASTER_CONTRIB_STORE, 'readwrite');
        const store = tx.objectStore(PENDING_MASTER_CONTRIB_STORE);
        for (const bc of barcodes) {
          store.delete(bc);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
    db.close();
  } else {
    const map = readContribFallback();
    for (const bc of barcodes) {
      delete map[bc];
    }
    writeContribFallback(map);
  }
  emitLocalCatalogUpdated();
}

export async function syncLocalMasterCatalogBundleIfNeeded(params: {
  authToken?: string | null;
  force?: boolean;
}): Promise<{
  ok: boolean;
  upToDate: boolean;
  revision: string | null;
  totalItems: number;
}> {
  if (!params.authToken || typeof fetch !== 'function') {
    const meta = getLocalMasterCatalogMetaFast();
    return { ok: false, upToDate: false, revision: meta.revision, totalItems: meta.totalItems };
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const meta = getLocalMasterCatalogMetaFast();
    return { ok: false, upToDate: false, revision: meta.revision, totalItems: meta.totalItems };
  }

  const existing = await loadLocalMasterCatalogBundle();
  const currentRev = !params.force ? existing?.revision || getLocalMasterCatalogMetaFast().revision : null;
  const qs = currentRev ? `?sinceRevision=${encodeURIComponent(currentRev)}` : '';

  try {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      Authorization: `Bearer ${params.authToken}`,
    };
    if (currentRev) {
      headers['If-None-Match'] = `W/"${currentRev}"`;
    }
    const res = await fetch(`/api/catalog/master/bundle${qs}`, {
      method: 'GET',
      headers,
    });
    if (res.status === 304 && existing) {
      return {
        ok: true,
        upToDate: true,
        revision: currentRev ?? existing.revision,
        totalItems: existing.items.length,
      };
    }
    if (!res.ok) {
      return {
        ok: false,
        upToDate: false,
        revision: existing?.revision ?? null,
        totalItems: existing?.totalItems ?? 0,
      };
    }
    const data = (await res.json()) as {
      ok?: boolean;
      upToDate?: boolean;
      revision?: string;
      totalItems?: number;
      items?: LocalMasterCatalogItem[];
    };
    if (data.upToDate && existing) {
      return {
        ok: true,
        upToDate: true,
        revision: data.revision ?? existing.revision,
        totalItems: existing.items.length,
      };
    }
    if (Array.isArray(data.items) && data.revision) {
      const bundle: LocalMasterCatalogBundle = {
        id: 'default',
        revision: data.revision,
        syncedAt: new Date().toISOString(),
        totalItems: data.items.length,
        items: data.items,
      };
      await saveLocalMasterCatalogBundle(bundle);
      return {
        ok: true,
        upToDate: false,
        revision: bundle.revision,
        totalItems: bundle.items.length,
      };
    }
    return {
      ok: false,
      upToDate: false,
      revision: existing?.revision ?? null,
      totalItems: existing?.totalItems ?? 0,
    };
  } catch {
    return {
      ok: false,
      upToDate: false,
      revision: existing?.revision ?? null,
      totalItems: existing?.totalItems ?? 0,
    };
  }
}

export async function flushPendingMasterContributions(authToken?: string | null): Promise<{
  ok: boolean;
  flushedCount: number;
}> {
  if (!authToken || typeof fetch !== 'function') {
    return { ok: false, flushedCount: 0 };
  }
  const pending = await listPendingMasterContributions();
  if (pending.length === 0) {
    return { ok: true, flushedCount: 0 };
  }

  let flushedCount = 0;
  try {
    for (let i = 0; i < pending.length; i += 200) {
      const chunk = pending.slice(i, i + 200);
      const res = await fetch('/api/catalog/master/contribute-batch', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          items: chunk,
        }),
      });
      if (!res.ok) {
        return { ok: false, flushedCount };
      }
      const processed = chunk.map((p) => p.barcode);
      await clearPendingMasterContributions(processed);
      flushedCount += processed.length;
    }
    return { ok: true, flushedCount };
  } catch {
    return { ok: false, flushedCount };
  }
}
