/**
 * Client-side product, receipt, proof, and landing media upload helper.
 * - Supports JPEG, PNG, WebP (auto-compressed <= 200 KB BEFORE uploading or queueing)
 *   and optional PDF proofs (`application/pdf`, max 2 MB).
 * - In `DAILY_SCHEDULED` ("Mode Hemat Neon") or when offline, queues compressed media
 *   in local IndexedDB (`pending_media_uploads`) so zero network calls occur during
 *   daytime POS operations; files are pushed to Universal S3 Object Storage automatically
 *   during scheduled daily backup (00:00 WITA) or manual "Backup Sekarang".
 * - When uploading immediately online, sends the already-compressed <= 200 KB file to
 *   `POST /api/upload` (0 Neon PostgreSQL queries) and falls back cleanly to IndexedDB
 *   local queue if Object Storage is not configured or unreachable.
 */

import { savePendingMediaUpload } from '../offline/offline-store.ts';

export const TARGET_COMPRESSED_IMAGE_BYTES = 200 * 1024; // 200 KB target per image
export const MAX_UPLOAD_BYTES = 3 * 1024 * 1024; // 3 MB strict raw image cap
export const MAX_PDF_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB strict PDF proof cap

export const CLIENT_ALLOWED_IMAGE_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
] as const;

export const CLIENT_ALLOWED_PROOF_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'application/pdf',
] as const;

export type ClientUploadFolder = 'products' | 'receipts' | 'landing' | 'logos' | 'proofs';

export interface S3UploadFallbackOptions {
  tenantId?: string;
  folder?: ClientUploadFolder;
  authToken?: string | null;
  maxDim?: number;
  quality?: number;
  /** Target compressed byte size for images (default: 200 KB). */
  targetMaxBytes?: number;
  /** Allow PDF document upload (e.g., purchase receipts or payment proofs). */
  allowPdf?: boolean;
  /**
   * When true (Mode Hemat Neon / DAILY_SCHEDULED), keeps compressed media locally in IndexedDB
   * and defers Object Storage push until the scheduled backup (00:00 WITA) or "Backup Sekarang".
   */
  deferUntilBackup?: boolean;
}

export interface UploadedMediaResult {
  url: string;
  storage: 's3' | 'local_queued' | 'local_compressed';
  byteLength: number;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';
}

export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return dataUrl.length;
  const base64 = dataUrl.slice(commaIdx + 1);
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

export function isPdfMediaSource(url?: string | null): boolean {
  if (!url) return false;
  const trimmed = url.trim().toLowerCase();
  return (
    trimmed.startsWith('data:application/pdf') ||
    trimmed.endsWith('.pdf') ||
    trimmed.includes('.pdf?')
  );
}

export function validateClientImageFile(
  file: File,
  options?: { allowPdf?: boolean },
): void {
  const mime = (file.type || '').toLowerCase();
  const isPdf = mime === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');

  if (isPdf) {
    if (!options?.allowPdf) {
      throw new Error('Format file harus berupa gambar JPG, PNG, atau WebP.');
    }
    if (file.size > MAX_PDF_UPLOAD_BYTES) {
      throw new Error('Ukuran file PDF terlalu besar. Maksimal 2 MB.');
    }
    return;
  }

  if (!CLIENT_ALLOWED_IMAGE_TYPES.includes(mime as (typeof CLIENT_ALLOWED_IMAGE_TYPES)[number])) {
    throw new Error(
      options?.allowPdf
        ? 'Format file harus berupa JPG, PNG, WebP, atau PDF.'
        : 'Format file harus berupa gambar JPG, PNG, atau WebP.',
    );
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('Ukuran file terlalu besar. Maksimal 3 MB.');
  }
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file dari perangkat.'));
    reader.onload = () => {
      const rawDataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawDataUrl) {
        reject(new Error('Hasil pembacaan file kosong.'));
        return;
      }
      resolve(rawDataUrl);
    };
    reader.readAsDataURL(file);
  });
}

function dataUrlToBlob(dataUrl: string, fallbackMime: string): Blob {
  const [header, b64] = dataUrl.split(',');
  const mimeMatch = header?.match(/data:([^;]+);base64/);
  const mime = mimeMatch?.[1] || fallbackMime;
  const binary = atob(b64 || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

/**
 * Compresses an uploaded JPG/PNG/WebP image iteratively on canvas so the output
 * fits cleanly under `targetMaxBytes` (default 200 KB) while keeping text/menu photos legible.
 */
export function processUploadedImageFile(
  file: File,
  maxDim = 960,
  quality = 0.82,
  targetMaxBytes = TARGET_COMPRESSED_IMAGE_BYTES,
): Promise<string> {
  return new Promise((resolve, reject) => {
    try {
      validateClientImageFile(file);
    } catch (err) {
      reject(err instanceof Error ? err : new Error('File gambar tidak valid.'));
      return;
    }

    readFileAsDataUrl(file)
      .then((rawDataUrl) => {
        const img = new Image();
        img.onerror = () => resolve(rawDataUrl);
        img.onload = () => {
          try {
            const natW = img.naturalWidth || img.width || maxDim;
            const natH = img.naturalHeight || img.height || maxDim;
            const scaleFactors = [1, 0.8, 0.64, 0.5];
            const qualitySteps = [
              quality,
              Math.min(quality, 0.72),
              Math.min(quality, 0.6),
              Math.min(quality, 0.48),
              Math.min(quality, 0.38),
            ];

            let bestDataUrl = rawDataUrl;
            let bestBytes = estimateDataUrlBytes(rawDataUrl);

            for (const scale of scaleFactors) {
              const stepMaxDim = Math.max(320, Math.round(maxDim * scale));
              let width = natW;
              let height = natH;
              if (width > stepMaxDim || height > stepMaxDim) {
                if (width >= height) {
                  height = Math.max(1, Math.round((height * stepMaxDim) / width));
                  width = stepMaxDim;
                } else {
                  width = Math.max(1, Math.round((width * stepMaxDim) / height));
                  height = stepMaxDim;
                }
              }

              const canvas = document.createElement('canvas');
              canvas.width = width;
              canvas.height = height;
              const ctx = canvas.getContext('2d');
              if (!ctx) break;
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(0, 0, width, height);
              ctx.drawImage(img, 0, 0, width, height);

              for (const q of qualitySteps) {
                const candidate = canvas.toDataURL('image/jpeg', q);
                const candidateBytes = estimateDataUrlBytes(candidate);
                if (candidateBytes < bestBytes) {
                  bestDataUrl = candidate;
                  bestBytes = candidateBytes;
                }
                if (candidateBytes <= targetMaxBytes) {
                  resolve(candidate);
                  return;
                }
              }
            }

            resolve(bestDataUrl);
          } catch {
            resolve(rawDataUrl);
          }
        };
        img.src = rawDataUrl;
      })
      .catch(reject);
  });
}

async function queueMediaLocallyInIndexedDb(params: {
  tenantId: string;
  folder: ClientUploadFolder;
  fileName: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';
  dataUrl: string;
  byteLength: number;
}): Promise<void> {
  const id = `media-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  await savePendingMediaUpload({
    id,
    tenantId: params.tenantId,
    folder: params.folder,
    fileName: params.fileName,
    mimeType: params.mimeType,
    byteLength: params.byteLength,
    dataUrl: params.dataUrl,
    status: 'PENDING',
    retries: 0,
    lastError: null,
    createdAt: new Date().toISOString(),
  });
}

/**
 * Compresses images to <= 200 KB (or validates PDF <= 2 MB), then:
 * - If `deferUntilBackup` is true or device is offline: saves to IndexedDB `pending_media_uploads`
 *   so it pushes automatically to Object Storage during scheduled daily backup (00:00 WITA).
 * - Otherwise attempts direct upload to Universal S3 via `POST /api/upload` (0 Neon DB queries),
 *   falling back to IndexedDB queue if S3 is not yet configured or network fails.
 */
export async function uploadImageWithS3Fallback(
  file: File,
  options: S3UploadFallbackOptions = {},
): Promise<UploadedMediaResult> {
  const allowPdf = Boolean(options.allowPdf);
  validateClientImageFile(file, { allowPdf });

  const isPdf =
    (file.type || '').toLowerCase() === 'application/pdf' ||
    file.name.toLowerCase().endsWith('.pdf');
  const targetMaxBytes = options.targetMaxBytes ?? TARGET_COMPRESSED_IMAGE_BYTES;
  const tenantId = (options.tenantId || '').trim();
  const folder: ClientUploadFolder = options.folder || 'products';

  // Step 1: Always compress images to <= 200 KB (or read PDF safely) on device first
  const preparedDataUrl = isPdf
    ? await readFileAsDataUrl(file)
    : await processUploadedImageFile(
        file,
        options.maxDim ?? 960,
        options.quality ?? 0.82,
        targetMaxBytes,
      );
  const preparedMime: 'image/jpeg' | 'application/pdf' = isPdf
    ? 'application/pdf'
    : 'image/jpeg';
  const preparedBytes = estimateDataUrlBytes(preparedDataUrl);
  const normalizedName = isPdf
    ? file.name.replace(/\.pdf$/i, '') + '.pdf'
    : file.name.replace(/\.(png|jpe?g|webp)$/i, '') + '.jpg';

  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
  const shouldDefer = Boolean(options.deferUntilBackup) || !isOnline;

  // Step 2: If Mode Hemat Neon (deferred) or offline -> store in IndexedDB queue (0 network calls)
  if (shouldDefer) {
    if (tenantId) {
      await queueMediaLocallyInIndexedDb({
        tenantId,
        folder,
        fileName: normalizedName,
        mimeType: preparedMime,
        dataUrl: preparedDataUrl,
        byteLength: preparedBytes,
      });
      return {
        url: preparedDataUrl,
        storage: 'local_queued',
        byteLength: preparedBytes,
        mimeType: preparedMime,
      };
    }
    return {
      url: preparedDataUrl,
      storage: 'local_compressed',
      byteLength: preparedBytes,
      mimeType: preparedMime,
    };
  }

  // Step 3: Upload compact <=200KB blob (or PDF) to Universal S3 via POST /api/upload (0 Neon DB queries)
  if (tenantId) {
    try {
      const uploadBlob = dataUrlToBlob(preparedDataUrl, preparedMime);
      const formData = new FormData();
      formData.append('file', uploadBlob, normalizedName);
      formData.append('tenantId', tenantId);
      formData.append('folder', folder);

      const headers: Record<string, string> = {};
      if (options.authToken) {
        headers.Authorization = `Bearer ${options.authToken}`;
      }

      const res = await fetch('/api/upload', {
        method: 'POST',
        headers,
        credentials: 'include',
        body: formData,
      });

      if (res.ok) {
        const data = (await res.json()) as {
          ok?: boolean;
          configured?: boolean;
          url?: string | null;
        };
        if (data.ok && data.configured && data.url) {
          return {
            url: data.url,
            storage: 's3',
            byteLength: preparedBytes,
            mimeType: preparedMime,
          };
        }
      } else if (res.status === 400) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || 'Format atau ukuran file tidak sesuai ketentuan.');
      }
    } catch (err) {
      if (
        err instanceof Error &&
        (err.message.includes('Format') ||
          err.message.includes('Ukuran file') ||
          err.message.includes('maksimal'))
      ) {
        throw err;
      }
    }

    // S3 unconfigured or transient failure -> queue cleanly in IndexedDB for next backup sync
    await queueMediaLocallyInIndexedDb({
      tenantId,
      folder,
      fileName: normalizedName,
      mimeType: preparedMime,
      dataUrl: preparedDataUrl,
      byteLength: preparedBytes,
    });
    return {
      url: preparedDataUrl,
      storage: 'local_queued',
      byteLength: preparedBytes,
      mimeType: preparedMime,
    };
  }

  return {
    url: preparedDataUrl,
    storage: 'local_compressed',
    byteLength: preparedBytes,
    mimeType: preparedMime,
  };
}
