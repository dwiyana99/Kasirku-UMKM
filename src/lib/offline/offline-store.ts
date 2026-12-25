/**
 * KasirAkun UMKM — Real Offline Persistence Store (IndexedDB v2 + localStorage fallback, 0 AI Tokens)
 *
 * Stores TWO durable object stores inside IndexedDB (`kasirakun_offline_db_v1`, version 2):
 * 1. `pending_workspaces` (keyPath: `tenantId`) — full TenantWorkspaceData snapshots so page
 *    reloads offline retain catalog, stocks, and journals seamlessly.
 * 2. `offline_transactions` (keyPath: `clientTxId`, indexes: `by_tenant`, `by_status`, `by_createdAt`) —
 *    per-transaction durable queue storing complete POS/QR orders, stock movements, and double-entry
 *    journals with retry metadata (`PENDING` | `SYNCING` | `SYNCED` | `FAILED`) until verified HTTP 200 OK.
 */

import type { TenantWorkspaceData } from '../../types/domain.ts';
import type {
  IndexedDbOfflineTransaction,
  OfflineTxRepository,
  OfflineTxSyncStatus,
} from './offline-sync-engine.ts';

export interface PendingWorkspaceSnapshot {
  tenantId: string;
  workspace: TenantWorkspaceData;
  savedAt: string;
  pendingTxCount: number;
  lastSyncError?: string | null;
}

export interface PendingMediaUploadRecord {
  id: string;
  tenantId: string;
  folder: 'products' | 'receipts' | 'landing' | 'logos' | 'proofs';
  fileName: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';
  byteLength: number;
  dataUrl: string;
  status: 'PENDING' | 'FAILED';
  retries: number;
  lastError?: string | null;
  createdAt: string;
}

const DB_NAME = 'kasirakun_offline_db_v1';
const DB_VERSION = 4;
const WORKSPACE_STORE_NAME = 'pending_workspaces';
const TX_STORE_NAME = 'offline_transactions';
export const MASTER_CATALOG_CACHE_STORE = 'master_catalog_cache';
export const PENDING_MASTER_CONTRIB_STORE = 'pending_master_contributions';
export const PENDING_MEDIA_STORE = 'pending_media_uploads';
const FALLBACK_KEY = 'kasirakun_pending_workspaces_fallback_v1';
const TX_FALLBACK_KEY = 'kasirakun_offline_tx_records_fallback_v2';
const MEDIA_FALLBACK_KEY = 'kasirakun_pending_media_uploads_fallback_v1';
const SNAPSHOT_EVENT = 'kasirakun-offline-snapshots-updated';
const TX_EVENT = 'kasirakun-offline-tx-updated';
const MEDIA_EVENT = 'kasirakun-offline-media-updated';

function emitSnapshotEvent(): void {
  if (
    typeof window !== 'undefined' &&
    typeof window.dispatchEvent === 'function' &&
    typeof CustomEvent === 'function'
  ) {
    window.dispatchEvent(new CustomEvent(SNAPSHOT_EVENT));
  }
}

function emitTxEvent(): void {
  if (
    typeof window !== 'undefined' &&
    typeof window.dispatchEvent === 'function' &&
    typeof CustomEvent === 'function'
  ) {
    window.dispatchEvent(new CustomEvent(TX_EVENT));
  }
}

export function openOfflineDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(WORKSPACE_STORE_NAME)) {
          db.createObjectStore(WORKSPACE_STORE_NAME, { keyPath: 'tenantId' });
        }
        if (!db.objectStoreNames.contains(TX_STORE_NAME)) {
          const txStore = db.createObjectStore(TX_STORE_NAME, { keyPath: 'clientTxId' });
          txStore.createIndex('by_tenant', 'tenantId', { unique: false });
          txStore.createIndex('by_status', 'status', { unique: false });
          txStore.createIndex('by_createdAt', 'createdAt', { unique: false });
        }
        if (!db.objectStoreNames.contains(MASTER_CATALOG_CACHE_STORE)) {
          db.createObjectStore(MASTER_CATALOG_CACHE_STORE, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(PENDING_MASTER_CONTRIB_STORE)) {
          db.createObjectStore(PENDING_MASTER_CONTRIB_STORE, { keyPath: 'barcode' });
        }
        if (!db.objectStoreNames.contains(PENDING_MEDIA_STORE)) {
          const mediaStore = db.createObjectStore(PENDING_MEDIA_STORE, { keyPath: 'id' });
          mediaStore.createIndex('by_tenant', 'tenantId', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function readFallbackMap(): Record<string, PendingWorkspaceSnapshot> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(FALLBACK_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, PendingWorkspaceSnapshot>)
      : {};
  } catch {
    return {};
  }
}

function writeFallbackMap(map: Record<string, PendingWorkspaceSnapshot>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(FALLBACK_KEY, JSON.stringify(map));
  } catch {
    // Quota exceeded on fallback localStorage — IndexedDB remains primary store
  }
}

function readTxFallbackMap(): Record<string, IndexedDbOfflineTransaction> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(TX_FALLBACK_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, IndexedDbOfflineTransaction>)
      : {};
  } catch {
    return {};
  }
}

function writeTxFallbackMap(map: Record<string, IndexedDbOfflineTransaction>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TX_FALLBACK_KEY, JSON.stringify(map));
  } catch {
    // Quota exceeded on fallback
  }
}

// =========================================================================
// 1. WORKSPACE SNAPSHOT STORE
// =========================================================================

export async function savePendingWorkspaceSnapshot(
  tenantId: string,
  workspace: TenantWorkspaceData,
  options?: { incrementTxCount?: boolean; lastSyncError?: string | null }
): Promise<PendingWorkspaceSnapshot> {
  const existing = await getPendingWorkspaceSnapshot(tenantId);
  const record: PendingWorkspaceSnapshot = {
    tenantId,
    workspace,
    savedAt: new Date().toISOString(),
    pendingTxCount:
      (existing?.pendingTxCount ?? 0) + (options?.incrementTxCount ? 1 : existing ? 0 : 1),
    lastSyncError: options?.lastSyncError ?? existing?.lastSyncError ?? null,
  };

  const db = await openOfflineDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(WORKSPACE_STORE_NAME, 'readwrite');
        tx.objectStore(WORKSPACE_STORE_NAME).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
    db.close();
  } else {
    const map = readFallbackMap();
    map[tenantId] = record;
    writeFallbackMap(map);
  }

  emitSnapshotEvent();
  return record;
}

export async function getPendingWorkspaceSnapshot(
  tenantId: string
): Promise<PendingWorkspaceSnapshot | null> {
  const db = await openOfflineDb();
  if (db) {
    const result = await new Promise<PendingWorkspaceSnapshot | null>((resolve) => {
      try {
        const tx = db.transaction(WORKSPACE_STORE_NAME, 'readonly');
        const req = tx.objectStore(WORKSPACE_STORE_NAME).get(tenantId);
        req.onsuccess = () =>
          resolve((req.result as PendingWorkspaceSnapshot | undefined) ?? null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    db.close();
    return result;
  }
  const map = readFallbackMap();
  return map[tenantId] ?? null;
}

export async function listPendingWorkspaceSnapshots(): Promise<PendingWorkspaceSnapshot[]> {
  const db = await openOfflineDb();
  if (db) {
    const result = await new Promise<PendingWorkspaceSnapshot[]>((resolve) => {
      try {
        const tx = db.transaction(WORKSPACE_STORE_NAME, 'readonly');
        const req = tx.objectStore(WORKSPACE_STORE_NAME).getAll();
        req.onsuccess = () => resolve((req.result as PendingWorkspaceSnapshot[]) ?? []);
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });
    db.close();
    return result;
  }
  return Object.values(readFallbackMap());
}

export async function deletePendingWorkspaceSnapshot(tenantId: string): Promise<void> {
  const db = await openOfflineDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(WORKSPACE_STORE_NAME, 'readwrite');
        tx.objectStore(WORKSPACE_STORE_NAME).delete(tenantId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
    db.close();
  } else {
    const map = readFallbackMap();
    if (map[tenantId]) {
      delete map[tenantId];
      writeFallbackMap(map);
    }
  }
  emitSnapshotEvent();
}

export function subscribeOfflineSnapshots(callback: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
    return () => {};
  }
  window.addEventListener(SNAPSHOT_EVENT, callback);
  return () => {
    if (typeof window.removeEventListener === 'function') {
      window.removeEventListener(SNAPSHOT_EVENT, callback);
    }
  };
}

// =========================================================================
// 2. PER-TRANSACTION INDEXEDDB STORE (`offline_transactions`)
// =========================================================================

export async function saveOfflineTransactionRecord(
  record: IndexedDbOfflineTransaction
): Promise<void> {
  const db = await openOfflineDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(TX_STORE_NAME, 'readwrite');
        tx.objectStore(TX_STORE_NAME).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
    db.close();
  } else {
    const map = readTxFallbackMap();
    map[record.clientTxId] = record;
    writeTxFallbackMap(map);
  }
  emitTxEvent();
}

export async function listOfflineTransactionRecords(options?: {
  tenantId?: string;
  statuses?: OfflineTxSyncStatus[];
}): Promise<IndexedDbOfflineTransaction[]> {
  let all: IndexedDbOfflineTransaction[] = [];
  const db = await openOfflineDb();
  if (db) {
    all = await new Promise<IndexedDbOfflineTransaction[]>((resolve) => {
      try {
        const tx = db.transaction(TX_STORE_NAME, 'readonly');
        const req = tx.objectStore(TX_STORE_NAME).getAll();
        req.onsuccess = () => resolve((req.result as IndexedDbOfflineTransaction[]) ?? []);
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });
    db.close();
  } else {
    all = Object.values(readTxFallbackMap());
  }

  return all
    .filter((item) => {
      if (options?.tenantId && item.tenantId !== options.tenantId) return false;
      if (options?.statuses && options.statuses.length > 0 && !options.statuses.includes(item.status)) {
        return false;
      }
      return true;
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function deleteOfflineTransactionRecord(clientTxId: string): Promise<void> {
  const db = await openOfflineDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(TX_STORE_NAME, 'readwrite');
        tx.objectStore(TX_STORE_NAME).delete(clientTxId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
    db.close();
  } else {
    const map = readTxFallbackMap();
    if (map[clientTxId]) {
      delete map[clientTxId];
      writeTxFallbackMap(map);
    }
  }
  emitTxEvent();
}

export async function clearSyncedOfflineTransactionRecords(): Promise<void> {
  const synced = await listOfflineTransactionRecords({ statuses: ['SYNCED'] });
  for (const item of synced) {
    await deleteOfflineTransactionRecord(item.clientTxId);
  }
}

export function subscribeOfflineTransactions(callback: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
    return () => {};
  }
  window.addEventListener(TX_EVENT, callback);
  return () => {
    if (typeof window.removeEventListener === 'function') {
      window.removeEventListener(TX_EVENT, callback);
    }
  };
}

export function createIndexedDbOfflineTxRepository(): OfflineTxRepository {
  return {
    listByStatuses: (statuses) => listOfflineTransactionRecords({ statuses }),
    put: (record) => saveOfflineTransactionRecord(record),
    delete: (clientTxId) => deleteOfflineTransactionRecord(clientTxId),
  };
}

/**
 * Pure merge helper: when hydrating workspaces from server, prefer a locally saved
 * unsynced offline snapshot if it has newer orders or journal entries so offline sales
 * survive page reloads until server sync confirms HTTP 200 OK.
 */
export function mergeServerWorkspacesWithPendingSnapshots(
  serverWorkspaces: TenantWorkspaceData[],
  pendingSnapshots: PendingWorkspaceSnapshot[]
): TenantWorkspaceData[] {
  if (pendingSnapshots.length === 0) return serverWorkspaces;
  const pendingMap = new Map(pendingSnapshots.map((s) => [s.tenantId, s]));
  return serverWorkspaces.map((serverWs) => {
    const pending = pendingMap.get(serverWs.tenant.id);
    if (!pending) return serverWs;
    const localOrders = pending.workspace.orders?.length ?? 0;
    const serverOrders = serverWs.orders?.length ?? 0;
    const localJournals = pending.workspace.journalEntries?.length ?? 0;
    const serverJournals = serverWs.journalEntries?.length ?? 0;
    if (localOrders >= serverOrders && localJournals >= serverJournals) {
      return pending.workspace;
    }
    return serverWs;
  });
}

// =========================================================================
// 3. LOCAL-FIRST MEDIA UPLOAD QUEUE (`pending_media_uploads`) & PERSISTENCE
// =========================================================================

function emitMediaEvent(): void {
  if (
    typeof window !== 'undefined' &&
    typeof window.dispatchEvent === 'function' &&
    typeof CustomEvent === 'function'
  ) {
    window.dispatchEvent(new CustomEvent(MEDIA_EVENT));
  }
}

function readMediaFallbackMap(): Record<string, PendingMediaUploadRecord> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(MEDIA_FALLBACK_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, PendingMediaUploadRecord>)
      : {};
  } catch {
    return {};
  }
}

function writeMediaFallbackMap(map: Record<string, PendingMediaUploadRecord>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MEDIA_FALLBACK_KEY, JSON.stringify(map));
  } catch {
    // Quota exceeded on fallback — IndexedDB remains primary store
  }
}

export async function savePendingMediaUpload(
  record: PendingMediaUploadRecord
): Promise<void> {
  const db = await openOfflineDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(PENDING_MEDIA_STORE, 'readwrite');
        tx.objectStore(PENDING_MEDIA_STORE).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
    db.close();
  } else {
    const map = readMediaFallbackMap();
    map[record.id] = record;
    writeMediaFallbackMap(map);
  }
  emitMediaEvent();
}

export async function listPendingMediaUploads(
  tenantId?: string
): Promise<PendingMediaUploadRecord[]> {
  let all: PendingMediaUploadRecord[] = [];
  const db = await openOfflineDb();
  if (db) {
    all = await new Promise<PendingMediaUploadRecord[]>((resolve) => {
      try {
        const tx = db.transaction(PENDING_MEDIA_STORE, 'readonly');
        const req = tx.objectStore(PENDING_MEDIA_STORE).getAll();
        req.onsuccess = () => resolve((req.result as PendingMediaUploadRecord[]) ?? []);
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });
    db.close();
  } else {
    all = Object.values(readMediaFallbackMap());
  }

  return all
    .filter((item) => (!tenantId ? true : item.tenantId === tenantId))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function deletePendingMediaUpload(id: string): Promise<void> {
  const db = await openOfflineDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(PENDING_MEDIA_STORE, 'readwrite');
        tx.objectStore(PENDING_MEDIA_STORE).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
    db.close();
  } else {
    const map = readMediaFallbackMap();
    if (map[id]) {
      delete map[id];
      writeMediaFallbackMap(map);
    }
  }
  emitMediaEvent();
}

export function subscribePendingMediaUploads(callback: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
    return () => {};
  }
  window.addEventListener(MEDIA_EVENT, callback);
  return () => {
    if (typeof window.removeEventListener === 'function') {
      window.removeEventListener(MEDIA_EVENT, callback);
    }
  };
}

/**
 * Requests durable browser/PWA storage (`navigator.storage.persist()`) so IndexedDB
 * snapshots, offline transactions, and pending media queues are protected from eviction.
 */
export async function requestPersistentBrowserStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined') return false;
  try {
    const storage = navigator.storage;
    if (!storage || typeof storage.persist !== 'function') return false;
    if (typeof storage.persisted === 'function') {
      const already = await storage.persisted();
      if (already) return true;
    }
    return await storage.persist();
  } catch {
    return false;
  }
}
