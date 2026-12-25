/**
 * KasirAkun UMKM — Local-First Media Sync Queue Engine
 *
 * Holds compressed (<=200 KB) images and PDF proofs in IndexedDB (`pending_media_uploads`)
 * during offline or Mode Hemat Neon (`DAILY_SCHEDULED`) daytime operations.
 * During scheduled daily backup (00:00 WITA) or manual "Backup Sekarang", drains queued files
 * to Universal S3 Object Storage (`POST /api/upload`, 0 Neon PostgreSQL queries) and replaces
 * local DataURLs inside the tenant workspace with permanent S3 URLs before syncing JSON to DB.
 */

import type { TenantWorkspaceData } from '../../types/domain.ts';
import {
  deletePendingMediaUpload,
  listPendingMediaUploads,
  savePendingMediaUpload,
  type PendingMediaUploadRecord,
} from './offline-store.ts';

export interface MediaUploadTransportResult {
  ok: boolean;
  configured: boolean;
  url: string | null;
  error?: string;
}

export type MediaUploadTransportFn = (
  record: PendingMediaUploadRecord,
  authToken: string | null | undefined,
) => Promise<MediaUploadTransportResult>;

export interface FlushMediaUploadsResult {
  uploadedCount: number;
  failedCount: number;
  skippedUnconfigured: boolean;
  replacements: Map<string, string>;
}

/**
 * Default transport that sends a queued local media record via JSON base64 to `POST /api/upload`.
 * Works seamlessly across Web, PWA, and Android CapacitorHttp without multipart binary corruption.
 */
export async function defaultMediaUploadTransport(
  record: PendingMediaUploadRecord,
  authToken: string | null | undefined,
): Promise<MediaUploadTransportResult> {
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }

    const res = await fetch('/api/upload', {
      method: 'POST',
      headers,
      credentials: 'include',
      body: JSON.stringify({
        tenantId: record.tenantId,
        folder: record.folder,
        fileName: record.fileName,
        contentType: record.mimeType,
        dataBase64: record.dataUrl,
      }),
    });

    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      return {
        ok: false,
        configured: true,
        url: null,
        error: errBody.error || `HTTP ${res.status}`,
      };
    }

    const data = (await res.json()) as {
      ok?: boolean;
      configured?: boolean;
      url?: string | null;
      message?: string;
    };

    if (data.configured === false) {
      return {
        ok: false,
        configured: false,
        url: null,
        error: data.message,
      };
    }

    if (data.ok && data.url) {
      return {
        ok: true,
        configured: true,
        url: data.url,
      };
    }

    return {
      ok: false,
      configured: true,
      url: null,
      error: data.message || 'Unggahan ke Object Storage belum menghasilkan URL.',
    };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      url: null,
      error: err instanceof Error ? err.message : 'Koneksi ke Object Storage gagal.',
    };
  }
}

/**
 * Pure helper: replaces every matching local DataURL inside a TenantWorkspaceData snapshot
 * with its uploaded permanent S3 Object Storage URL before pushing the workspace delta to Neon DB.
 */
export function replaceWorkspaceMediaUrls(
  workspace: TenantWorkspaceData,
  replacements: Map<string, string>,
): { workspace: TenantWorkspaceData; replacedCount: number } {
  if (replacements.size === 0) {
    return { workspace, replacedCount: 0 };
  }

  let replacedCount = 0;
  const swap = (val?: string | null): string | undefined => {
    if (!val) return val ?? undefined;
    const hit = replacements.get(val);
    if (hit) {
      replacedCount += 1;
      return hit;
    }
    return val;
  };

  const nextProducts = (workspace.products ?? []).map((prod) => {
    const nextImg = swap(prod.imageUrl);
    const nextReceipt = swap(prod.purchaseReceiptImageUrl);
    if (nextImg === prod.imageUrl && nextReceipt === prod.purchaseReceiptImageUrl) {
      return prod;
    }
    return {
      ...prod,
      ...(nextImg !== undefined ? { imageUrl: nextImg } : {}),
      ...(nextReceipt !== undefined ? { purchaseReceiptImageUrl: nextReceipt } : {}),
    };
  });

  const nextMovements = (workspace.inventoryMovements ?? []).map((mov) => {
    const nextReceipt = swap(mov.receiptImageUrl);
    if (nextReceipt === mov.receiptImageUrl) return mov;
    return {
      ...mov,
      receiptImageUrl: nextReceipt,
    };
  });

  const nextLogoUrl = swap(workspace.tenant.logoUrl);

  if (replacedCount === 0) {
    return { workspace, replacedCount: 0 };
  }

  return {
    replacedCount,
    workspace: {
      ...workspace,
      tenant: {
        ...workspace.tenant,
        ...(nextLogoUrl !== undefined ? { logoUrl: nextLogoUrl } : {}),
      },
      products: nextProducts,
      inventoryMovements: nextMovements,
    },
  };
}

/**
 * Drains queued local-first media uploads for a tenant to Universal S3 Object Storage.
 * Returns a map of `localDataUrl -> remoteS3Url` so callers can swap references cleanly.
 */
export async function flushPendingMediaUploads(params: {
  tenantId: string;
  authToken?: string | null;
  transport?: MediaUploadTransportFn;
  listFn?: (tenantId?: string) => Promise<PendingMediaUploadRecord[]>;
  saveFn?: (record: PendingMediaUploadRecord) => Promise<void>;
  deleteFn?: (id: string) => Promise<void>;
}): Promise<FlushMediaUploadsResult> {
  const list = params.listFn ?? listPendingMediaUploads;
  const save = params.saveFn ?? savePendingMediaUpload;
  const del = params.deleteFn ?? deletePendingMediaUpload;
  const transport = params.transport ?? defaultMediaUploadTransport;

  const queue = await list(params.tenantId);
  const replacements = new Map<string, string>();
  let uploadedCount = 0;
  let failedCount = 0;
  let skippedUnconfigured = false;

  for (const item of queue) {
    const result = await transport(item, params.authToken);
    if (!result.configured) {
      // S3 not configured yet: stop draining cleanly and keep local dataUrl intact
      skippedUnconfigured = true;
      break;
    }
    if (result.ok && result.url) {
      replacements.set(item.dataUrl, result.url);
      await del(item.id);
      uploadedCount += 1;
    } else {
      failedCount += 1;
      await save({
        ...item,
        status: 'FAILED',
        retries: item.retries + 1,
        lastError: result.error || 'Gagal mengunggah ke Object Storage.',
      });
    }
  }

  return {
    uploadedCount,
    failedCount,
    skippedUnconfigured,
    replacements,
  };
}
