/**
 * KasirAkun UMKM — Delta Workspace Sync, Gzip Compression & Backup JSON Validator
 *
 * Solves two critical Vercel + Neon production constraints:
 * 1. Vercel Serverless 4.5 MB HTTP payload limit:
 *    - Compresses sync payloads with native `CompressionStream('gzip')` (80%–88% smaller).
 *    - Computes incremental deltas for append-heavy arrays (`orders`, `inventoryMovements`,
 *      `journalEntries`, `activityLogs`) so daily backups transmit only new/changed rows.
 * 2. Eliminates Neon double/triple writes:
 *    - Bundles offline transactions + workspace snapshot/delta + `lastAutoBackupAt` into a
 *      single atomic server write.
 */

import type {
  ActivityLogEntry,
  InventoryMovement,
  JournalEntry,
  Order,
  TenantWorkspaceData,
} from '../../types/domain.ts';

/** Safe wire ceiling kept well below Vercel's 4.5 MB hard Serverless Function body limit. */
export const VERCEL_SAFE_PAYLOAD_BYTES = 2_800_000;

export interface WorkspaceDeltaPayload {
  kind: 'DELTA_V1';
  tenantId: string;
  baseVersion: number | null;
  backupStampIso?: string | null;
  /** Non-append-heavy workspace fields (tenant settings, products, categories, accounts, staff, etc.) */
  corePatch: Omit<
    TenantWorkspaceData,
    'orders' | 'inventoryMovements' | 'journalEntries' | 'activityLogs'
  >;
  /** Upserted (new or modified) append-heavy records */
  upsertedOrders: Order[];
  upsertedInventoryMovements: InventoryMovement[];
  upsertedJournalEntries: JournalEntry[];
  upsertedActivityLogs: ActivityLogEntry[];
  /** Optional IDs explicitly deleted since base snapshot */
  deletedOrderIds?: string[];
  deletedMovementIds?: string[];
  deletedJournalIds?: string[];
  deletedActivityLogIds?: string[];
}

function stableRecordSignature(rec: unknown): string {
  try {
    return JSON.stringify(rec);
  } catch {
    return '';
  }
}

function diffCollectionById<T extends { id: string }>(
  baseItems: T[] | undefined,
  nextItems: T[] | undefined,
): { upserted: T[]; deletedIds: string[] } {
  const prevMap = new Map<string, string>();
  for (const item of baseItems ?? []) {
    if (item?.id) prevMap.set(item.id, stableRecordSignature(item));
  }

  const nextIds = new Set<string>();
  const upserted: T[] = [];
  for (const item of nextItems ?? []) {
    if (!item?.id) continue;
    nextIds.add(item.id);
    const prevSig = prevMap.get(item.id);
    if (prevSig === undefined || prevSig !== stableRecordSignature(item)) {
      upserted.push(item);
    }
  }

  const deletedIds: string[] = [];
  for (const id of prevMap.keys()) {
    if (!nextIds.has(id)) {
      deletedIds.push(id);
    }
  }

  return { upserted, deletedIds };
}

function mergeCollectionById<T extends { id: string }>(
  existingItems: T[] | undefined,
  upsertedItems: T[] | undefined,
  deletedIds?: string[],
): T[] {
  const delSet = new Set(deletedIds ?? []);
  const upsertedMap = new Map<string, T>();
  for (const item of upsertedItems ?? []) {
    if (item?.id) upsertedMap.set(item.id, item);
  }

  const result: T[] = [];
  const seen = new Set<string>();

  // Put newly inserted items first (matching newest-first app order) while updating existing in-place
  const existingIds = new Set((existingItems ?? []).map((x) => x.id));
  for (const item of upsertedItems ?? []) {
    if (item?.id && !existingIds.has(item.id) && !delSet.has(item.id)) {
      result.push(item);
      seen.add(item.id);
    }
  }

  for (const existing of existingItems ?? []) {
    if (!existing?.id || delSet.has(existing.id) || seen.has(existing.id)) continue;
    const replacement = upsertedMap.get(existing.id);
    result.push(replacement ?? existing);
    seen.add(existing.id);
  }

  return result;
}

/**
 * Builds an incremental delta payload by comparing the last server-acknowledged snapshot
 * (`baseWorkspace`) with the current local workspace (`nextWorkspace`).
 */
export function buildWorkspaceDeltaPayload(
  baseWorkspace: TenantWorkspaceData,
  nextWorkspace: TenantWorkspaceData,
  options?: { backupStampIso?: string | null },
): WorkspaceDeltaPayload {
  const {
    orders: nextOrders,
    inventoryMovements: nextMovements,
    journalEntries: nextJournals,
    activityLogs: nextLogs,
    ...corePatch
  } = nextWorkspace;

  const ordersDiff = diffCollectionById(baseWorkspace.orders, nextOrders);
  const movDiff = diffCollectionById(baseWorkspace.inventoryMovements, nextMovements);
  const journalDiff = diffCollectionById(baseWorkspace.journalEntries, nextJournals);
  const logDiff = diffCollectionById(baseWorkspace.activityLogs, nextLogs);

  return {
    kind: 'DELTA_V1',
    tenantId: nextWorkspace.tenant.id,
    baseVersion:
      typeof baseWorkspace.tenant.workspaceVersion === 'number'
        ? baseWorkspace.tenant.workspaceVersion
        : null,
    backupStampIso: options?.backupStampIso ?? null,
    corePatch,
    upsertedOrders: ordersDiff.upserted,
    upsertedInventoryMovements: movDiff.upserted,
    upsertedJournalEntries: journalDiff.upserted,
    upsertedActivityLogs: logDiff.upserted,
    ...(ordersDiff.deletedIds.length > 0 ? { deletedOrderIds: ordersDiff.deletedIds } : {}),
    ...(movDiff.deletedIds.length > 0 ? { deletedMovementIds: movDiff.deletedIds } : {}),
    ...(journalDiff.deletedIds.length > 0 ? { deletedJournalIds: journalDiff.deletedIds } : {}),
    ...(logDiff.deletedIds.length > 0 ? { deletedActivityLogIds: logDiff.deletedIds } : {}),
  };
}

/**
 * Applies an incremental `WorkspaceDeltaPayload` idempotently onto an existing server workspace.
 */
export function applyWorkspaceDelta(
  existing: TenantWorkspaceData,
  delta: WorkspaceDeltaPayload,
): TenantWorkspaceData {
  const mergedOrders = mergeCollectionById(
    existing.orders,
    delta.upsertedOrders,
    delta.deletedOrderIds,
  );
  const mergedMovements = mergeCollectionById(
    existing.inventoryMovements,
    delta.upsertedInventoryMovements,
    delta.deletedMovementIds,
  );
  const mergedJournals = mergeCollectionById(
    existing.journalEntries,
    delta.upsertedJournalEntries,
    delta.deletedJournalIds,
  );
  const mergedLogs = mergeCollectionById(
    existing.activityLogs ?? [],
    delta.upsertedActivityLogs,
    delta.deletedActivityLogIds,
  );

  const nextTenant = {
    ...existing.tenant,
    ...delta.corePatch.tenant,
    id: existing.tenant.id,
    ...(delta.backupStampIso
      ? {
          settings: {
            ...existing.tenant.settings,
            ...delta.corePatch.tenant.settings,
            syncPolicy: {
              mode:
                delta.corePatch.tenant.settings?.syncPolicy?.mode ??
                existing.tenant.settings?.syncPolicy?.mode ??
                'DAILY_SCHEDULED',
              dailyBackupHour:
                delta.corePatch.tenant.settings?.syncPolicy?.dailyBackupHour ??
                existing.tenant.settings?.syncPolicy?.dailyBackupHour ??
                0,
              dailyBackupMinute:
                delta.corePatch.tenant.settings?.syncPolicy?.dailyBackupMinute ??
                existing.tenant.settings?.syncPolicy?.dailyBackupMinute ??
                0,
              timezone:
                delta.corePatch.tenant.settings?.syncPolicy?.timezone ??
                existing.tenant.settings?.syncPolicy?.timezone ??
                'Asia/Makassar',
              syncMasterCatalogOnLogin:
                delta.corePatch.tenant.settings?.syncPolicy?.syncMasterCatalogOnLogin ??
                existing.tenant.settings?.syncPolicy?.syncMasterCatalogOnLogin ??
                true,
              lastAutoBackupAt: delta.backupStampIso,
              lastMasterCatalogRevision:
                delta.corePatch.tenant.settings?.syncPolicy?.lastMasterCatalogRevision ??
                existing.tenant.settings?.syncPolicy?.lastMasterCatalogRevision ??
                null,
              lastMasterCatalogSyncAt:
                delta.corePatch.tenant.settings?.syncPolicy?.lastMasterCatalogSyncAt ??
                existing.tenant.settings?.syncPolicy?.lastMasterCatalogSyncAt ??
                null,
            },
          },
        }
      : {}),
  };

  return {
    ...existing,
    ...delta.corePatch,
    tenant: nextTenant,
    orders: mergedOrders,
    inventoryMovements: mergedMovements,
    journalEntries: mergedJournals,
    activityLogs: mergedLogs,
  };
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

/**
 * Compresses a JSON string using Web `CompressionStream('gzip')` when available.
 * Keeps payloads well below Vercel's 4.5 MB Serverless Function limit (typically 72–88% smaller).
 * - `binary` (Web/PWA): sends raw `Uint8Array` with `Content-Encoding: gzip`.
 * - `base64_envelope` (Android CapacitorHttp): wraps gzip bytes inside `{"__gzipBase64":"..."}`
 *   JSON string so Capacitor's native HTTP bridge never corrupts binary Uint8Array payloads.
 */
export async function encodeSyncBodyMaybeGzip(
  payload: unknown,
  options?: { transportMode?: 'binary' | 'base64_envelope'; disableCompression?: boolean },
): Promise<{
  body: string | Uint8Array;
  isGzip: boolean;
  isBase64Envelope: boolean;
  rawBytes: number;
  wireBytes: number;
}> {
  const json = JSON.stringify(payload);
  const rawBytes =
    typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(json).byteLength : json.length;

  if (options?.disableCompression) {
    return {
      body: json,
      isGzip: false,
      isBase64Envelope: false,
      rawBytes,
      wireBytes: rawBytes,
    };
  }

  // Compress any payload >= 16 KB when CompressionStream is supported
  const CompressionStreamCtor =
    typeof globalThis !== 'undefined'
      ? (globalThis as unknown as { CompressionStream?: new (format: string) => TransformStream<Uint8Array, Uint8Array> }).CompressionStream
      : undefined;

  if (rawBytes >= 16_384 && typeof CompressionStreamCtor === 'function') {
    try {
      const encoded = new TextEncoder().encode(json);
      const stream = new Blob([encoded]).stream().pipeThrough(new CompressionStreamCtor('gzip'));
      const compressedBuf = await new Response(stream).arrayBuffer();
      const compressedBytes = new Uint8Array(compressedBuf);

      if (options?.transportMode === 'base64_envelope') {
        const envelope = JSON.stringify({ __gzipBase64: uint8ArrayToBase64(compressedBytes) });
        const envelopeBytes =
          typeof TextEncoder !== 'undefined'
            ? new TextEncoder().encode(envelope).byteLength
            : envelope.length;
        if (envelopeBytes > 0 && envelopeBytes < rawBytes) {
          return {
            body: envelope,
            isGzip: false,
            isBase64Envelope: true,
            rawBytes,
            wireBytes: envelopeBytes,
          };
        }
      } else if (compressedBytes.byteLength > 0 && compressedBytes.byteLength < rawBytes) {
        return {
          body: compressedBytes,
          isGzip: true,
          isBase64Envelope: false,
          rawBytes,
          wireBytes: compressedBytes.byteLength,
        };
      }
    } catch {
      // Fallback safely to uncompressed JSON
    }
  }

  return {
    body: json,
    isGzip: false,
    isBase64Envelope: false,
    rawBytes,
    wireBytes: rawBytes,
  };
}

export interface ParsedBackupFileSummary {
  ok: true;
  exportedAt: string | null;
  sourceTenantId: string;
  sourceTenantName: string;
  vertical: string;
  productCount: number;
  orderCount: number;
  journalCount: number;
  accountCount: number;
  workspace: TenantWorkspaceData;
}

export interface ParsedBackupFileError {
  ok: false;
  error: string;
}

/**
 * Parses and strictly validates a `.json` local backup file before restoring into an active workspace.
 * Supports both wrapped format `{ exportedAt, tenantId, tenantName, workspace }` and raw `TenantWorkspaceData`.
 * Preserves the active store's `tenant.id`, `accountScope`, and `ownerAccountId` so restoring never
 * breaks tenant ownership or authorization boundaries.
 */
export function parseAndValidateBackupJson(
  rawText: string,
  targetWorkspaceMeta: {
    tenantId: string;
    accountScope?: TenantWorkspaceData['tenant']['accountScope'];
    ownerAccountId?: string;
    slug?: string;
  },
): ParsedBackupFileSummary | ParsedBackupFileError {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'File backup kosong.' };
  }
  if (trimmed.length > 25_000_000) {
    return { ok: false, error: 'Ukuran file backup terlalu besar (maksimal 25 MB).' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { ok: false, error: 'Format file bukan JSON yang valid. Pastikan memilih file backup (.json) dari KasirAkun.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Struktur file backup tidak dikenali.' };
  }

  const root = parsed as Record<string, unknown>;
  const exportedAt = typeof root.exportedAt === 'string' ? root.exportedAt : null;
  const candidate =
    root.workspace && typeof root.workspace === 'object' && !Array.isArray(root.workspace)
      ? (root.workspace as Partial<TenantWorkspaceData>)
      : (root as Partial<TenantWorkspaceData>);

  if (!candidate.tenant || typeof candidate.tenant !== 'object' || !candidate.tenant.name) {
    return { ok: false, error: 'Data profil usaha (tenant) tidak ditemukan di dalam file backup.' };
  }
  if (!Array.isArray(candidate.products)) {
    return { ok: false, error: 'Daftar produk tidak valid di dalam file backup.' };
  }
  if (!Array.isArray(candidate.accounts)) {
    return { ok: false, error: 'Daftar akun pembukuan (COA) tidak valid di dalam file backup.' };
  }
  if (!Array.isArray(candidate.orders)) {
    return { ok: false, error: 'Daftar transaksi tidak valid di dalam file backup.' };
  }
  if (!Array.isArray(candidate.journalEntries)) {
    return { ok: false, error: 'Daftar jurnal akuntansi tidak valid di dalam file backup.' };
  }

  const sourceTenantId = String(candidate.tenant.id || root.tenantId || '');
  const sourceTenantName = String(candidate.tenant.name || root.tenantName || 'Usaha UMKM');

  // Rebind tenant identity safely to the active authenticated workspace so tenant isolation holds
  const sanitizedWorkspace: TenantWorkspaceData = {
    ...(candidate as TenantWorkspaceData),
    tenant: {
      ...candidate.tenant,
      id: targetWorkspaceMeta.tenantId,
      slug: targetWorkspaceMeta.slug || candidate.tenant.slug,
      accountScope: targetWorkspaceMeta.accountScope ?? candidate.tenant.accountScope,
      ownerAccountId: targetWorkspaceMeta.ownerAccountId ?? candidate.tenant.ownerAccountId,
    },
    categories: Array.isArray(candidate.categories) ? candidate.categories : [],
    inventoryMovements: Array.isArray(candidate.inventoryMovements)
      ? candidate.inventoryMovements
      : [],
    orders: candidate.orders.map((ord) => ({
      ...ord,
      tenantId: targetWorkspaceMeta.tenantId,
    })),
    journalEntries: candidate.journalEntries.map((jr) => ({
      ...jr,
      tenantId: targetWorkspaceMeta.tenantId,
    })),
  };

  return {
    ok: true,
    exportedAt,
    sourceTenantId,
    sourceTenantName,
    vertical: String(candidate.tenant.vertical || 'UMKM'),
    productCount: sanitizedWorkspace.products.length,
    orderCount: sanitizedWorkspace.orders.length,
    journalCount: sanitizedWorkspace.journalEntries.length,
    accountCount: sanitizedWorkspace.accounts.length,
    workspace: sanitizedWorkspace,
  };
}
