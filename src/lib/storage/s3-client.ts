/**
 * Universal S3-Compatible Object Storage Adapter
 * Supports Neon Object Storage, Cloudflare R2, Biznet Gio NEO Object Storage, AWS S3, and MinIO.
 * Reads configuration dynamically from process.env so updates saved via Master Admin Env Vault
 * take effect immediately without rebuilding or restarting the server.
 */

import crypto from 'node:crypto';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const ALLOWED_UPLOAD_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
] as const;

export type AllowedImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];
export type AllowedUploadMimeType = (typeof ALLOWED_UPLOAD_MIME_TYPES)[number];
export type AllowedUploadExtension = 'jpg' | 'png' | 'webp' | 'pdf';

export const TARGET_COMPRESSED_IMAGE_BYTES = 200 * 1024; // 200 KB auto-compression target
export const MAX_S3_IMAGE_BYTES = 3 * 1024 * 1024; // 3 MB strict raw upload cap
export const MAX_S3_PDF_BYTES = 2 * 1024 * 1024; // 2 MB strict PDF proof cap

export const ALLOWED_UPLOAD_FOLDERS = [
  'products',
  'receipts',
  'landing',
  'logos',
  'proofs',
] as const;

export type AllowedUploadFolder = (typeof ALLOWED_UPLOAD_FOLDERS)[number];

export interface S3StorageConfig {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  publicUrl: string;
  forcePathStyle: boolean;
}

export interface UploadFileInput {
  buffer: Buffer;
  fileName?: string;
  contentType: string;
  folder: string;
  tenantId: string;
}

export interface UploadFileResult {
  ok: boolean;
  configured: boolean;
  url: string | null;
  key: string | null;
  storage: 's3' | 'unconfigured';
  message: string;
}

export interface FileValidationResult {
  valid: boolean;
  error?: string;
  normalizedMime?: AllowedUploadMimeType;
  extension?: AllowedUploadExtension;
}

const MIME_TO_EXT: Record<AllowedUploadMimeType, AllowedUploadExtension> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

function sanitizeSegment(raw: string, fallback: string, maxLen = 64): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLen);
  return cleaned || fallback;
}

/**
 * Resolves Object Storage config dynamically from process.env.
 * Prioritizes official Neon Object Storage AWS S3 env variables (`AWS_ENDPOINT_URL_S3`,
 * `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `S3_BUCKET` / `NEON_STORAGE_BUCKET`)
 * while preserving backward-compatible `S3_*` and `R2_*` aliases.
 */
export function resolveS3StorageConfig(env: NodeJS.ProcessEnv = process.env): S3StorageConfig | null {
  const r2AccountId = (env.R2_ACCOUNT_ID || '').trim();
  const endpoint = (
    env.AWS_ENDPOINT_URL_S3 ||
    env.S3_ENDPOINT ||
    (r2AccountId ? `https://${r2AccountId}.r2.cloudflarestorage.com` : '')
  ).trim();

  const region = (env.AWS_REGION || env.S3_REGION || 'ap-southeast-1').trim() || 'ap-southeast-1';
  const bucket = (env.S3_BUCKET || env.NEON_STORAGE_BUCKET || env.R2_BUCKET_NAME || '').trim();
  const accessKeyId = (
    env.AWS_ACCESS_KEY_ID ||
    env.S3_ACCESS_KEY_ID ||
    env.R2_ACCESS_KEY_ID ||
    ''
  ).trim();
  const secretAccessKey = (
    env.AWS_SECRET_ACCESS_KEY ||
    env.S3_SECRET_ACCESS_KEY ||
    env.R2_SECRET_ACCESS_KEY ||
    ''
  ).trim();
  const publicUrl = (env.S3_PUBLIC_URL || env.R2_PUBLIC_BASE_URL || '').trim().replace(/\/+$/, '');

  if (
    !endpoint ||
    !bucket ||
    !accessKeyId ||
    !secretAccessKey ||
    endpoint.includes('br-xxxx') ||
    accessKeyId === 'nak_live_xxxx' ||
    secretAccessKey === 'nsk_live_xxxx'
  ) {
    return null;
  }

  // Ensure endpoint is valid https:// or http:// (local MinIO) URL
  try {
    const parsed = new URL(endpoint);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
  } catch {
    return null;
  }

  // Neon Object Storage, Biznet Gio NEO, MinIO, and custom S3 gateways require path-style URLs
  const forcePathStyle =
    (env.S3_FORCE_PATH_STYLE || '').trim().toLowerCase() === 'true' ||
    endpoint.includes('.neon.tech') ||
    endpoint.includes('.neon.build') ||
    endpoint.includes('biznetgio') ||
    endpoint.includes('neos3') ||
    endpoint.includes('.neo.id') ||
    endpoint.includes('minio') ||
    endpoint.includes('localhost');

  return {
    endpoint,
    region,
    bucket,
    accessKeyId,
    secretAccessKey,
    publicUrl,
    forcePathStyle,
  };
}

export function isS3StorageConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return resolveS3StorageConfig(env) !== null;
}

/**
 * Inspects file magic bytes to verify the actual binary payload matches
 * JPEG, PNG, or WebP — preventing disguised file uploads.
 */
export function detectImageMimeFromMagicBytes(buffer: Buffer): AllowedImageMimeType | null {
  if (!buffer || buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  // WebP: RIFF....WEBP
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return 'image/webp';
  }

  return null;
}

/**
 * Inspects binary magic bytes for supported uploads: JPEG, PNG, WebP, or PDF (`%PDF-`).
 * Prevents disguised scripts or renamed executable uploads.
 */
export function detectUploadMimeFromMagicBytes(buffer: Buffer): AllowedUploadMimeType | null {
  const imageMime = detectImageMimeFromMagicBytes(buffer);
  if (imageMime) return imageMime;
  if (!buffer || buffer.length < 5) return null;

  // PDF: %PDF- (25 50 44 46 2D)
  if (
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46 &&
    buffer[4] === 0x2d
  ) {
    return 'application/pdf';
  }

  return null;
}

/**
 * Validates MIME type, binary magic bytes, and size limits (JPG/PNG/WebP/PDF).
 */
export function validateUploadFile(params: {
  buffer: Buffer;
  contentType: string;
  maxBytes?: number;
}): FileValidationResult {
  if (!params.buffer || params.buffer.length === 0) {
    return { valid: false, error: 'File kosong atau tidak terbaca.' };
  }

  const normalizedDeclared = params.contentType.trim().toLowerCase().split(';')[0];
  const declared = normalizedDeclared === 'image/jpg' ? 'image/jpeg' : normalizedDeclared;

  if (!ALLOWED_UPLOAD_MIME_TYPES.includes(declared as AllowedUploadMimeType)) {
    return {
      valid: false,
      error: 'Format file tidak didukung. Gunakan JPG, PNG, WebP, atau PDF.',
    };
  }

  const defaultLimit = declared === 'application/pdf' ? MAX_S3_PDF_BYTES : MAX_S3_IMAGE_BYTES;
  const maxBytes = params.maxBytes ?? defaultLimit;

  if (params.buffer.length > maxBytes) {
    const maxMb = (maxBytes / (1024 * 1024)).toFixed(0);
    return {
      valid: false,
      error:
        declared === 'application/pdf'
          ? `Ukuran file PDF melebihi batas maksimal ${maxMb} MB.`
          : `Ukuran file melebihi batas maksimal ${maxMb} MB. Kompres gambar terlebih dahulu.`,
    };
  }

  const detectedMime = detectUploadMimeFromMagicBytes(params.buffer);
  if (!detectedMime) {
    return {
      valid: false,
      error: 'Isi file bukan gambar JPG/PNG/WebP atau dokumen PDF yang valid.',
    };
  }

  // Prevent uploading a valid image disguised as PDF or vice versa
  if (declared === 'application/pdf' && detectedMime !== 'application/pdf') {
    return { valid: false, error: 'Isi file bukan dokumen PDF yang valid.' };
  }
  if (declared !== 'application/pdf' && detectedMime === 'application/pdf') {
    return { valid: false, error: 'Isi file tidak cocok dengan format gambar yang dipilih.' };
  }

  return {
    valid: true,
    normalizedMime: detectedMime,
    extension: MIME_TO_EXT[detectedMime],
  };
}

/**
 * Builds a collision-resistant, path-traversal-proof object key partitioned by tenantId.
 * Format: `${safeTenantId}/${safeFolder}/${timestamp}-${random}.${ext}`
 */
export function buildTenantObjectKey(params: {
  tenantId: string;
  folder: string;
  extension: AllowedUploadExtension;
  nowMs?: number;
  randomHex?: string;
}): string {
  const safeTenantId = sanitizeSegment(params.tenantId, 'tenant-default', 64);
  const rawFolder = sanitizeSegment(params.folder, 'products', 32);
  const safeFolder = ALLOWED_UPLOAD_FOLDERS.includes(rawFolder as AllowedUploadFolder)
    ? rawFolder
    : 'products';
  const timestamp = params.nowMs ?? Date.now();
  const random = params.randomHex ?? crypto.randomBytes(6).toString('hex');
  return `${safeTenantId}/${safeFolder}/${timestamp}-${random}.${params.extension}`;
}

export function buildPublicObjectUrl(config: S3StorageConfig, key: string): string {
  if (config.publicUrl) {
    return `${config.publicUrl}/${key}`;
  }
  const cleanEndpoint = config.endpoint.replace(/\/+$/, '');
  return `${cleanEndpoint}/${encodeURIComponent(config.bucket)}/${key}`;
}

let cachedClientKey = '';
let cachedS3Client: S3Client | null = null;

function getOrCreateS3Client(config: S3StorageConfig): S3Client {
  const fingerprint = `${config.endpoint}|${config.region}|${config.accessKeyId}|${config.secretAccessKey.slice(-6)}|${config.forcePathStyle}`;
  if (cachedS3Client && cachedClientKey === fingerprint) {
    return cachedS3Client;
  }
  cachedS3Client = new S3Client({
    region: config.region,
    endpoint: config.endpoint,
    forcePathStyle: config.forcePathStyle,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });
  cachedClientKey = fingerprint;
  return cachedS3Client;
}

export function resetS3ClientCache(): void {
  cachedClientKey = '';
  cachedS3Client = null;
}

/**
 * Uploads an image buffer to Neon Object Storage (S3-compatible).
 * Returns a clean unconfigured response instead of throwing if Neon Object Storage env keys have not been configured yet.
 */
export async function uploadFileToStorage(
  input: UploadFileInput,
  env: NodeJS.ProcessEnv = process.env,
): Promise<UploadFileResult> {
  const validation = validateUploadFile({
    buffer: input.buffer,
    contentType: input.contentType,
  });
  if (!validation.valid || !validation.normalizedMime || !validation.extension) {
    throw new Error(validation.error || 'Validasi file gambar gagal.');
  }

  const config = resolveS3StorageConfig(env);
  if (!config) {
    return {
      ok: false,
      configured: false,
      url: null,
      key: null,
      storage: 'unconfigured',
      message:
        'Neon Object Storage belum dikonfigurasi. Lengkapi AWS_ENDPOINT_URL_S3, AWS_REGION, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, dan S3_BUCKET di Vercel atau Master Admin > Pengaturan API.',
    };
  }

  const key = buildTenantObjectKey({
    tenantId: input.tenantId,
    folder: input.folder,
    extension: validation.extension,
  });

  const client = getOrCreateS3Client(config);
  await client.send(
    new PutObjectCommand({
      Bucket: config.bucket,
      Key: key,
      Body: input.buffer,
      ContentType: validation.normalizedMime,
      CacheControl: 'public, max-age=31536000, immutable',
    }),
  );

  const url = buildPublicObjectUrl(config, key);
  return {
    ok: true,
    configured: true,
    url,
    key,
    storage: 's3',
    message: 'Gambar berhasil diunggah ke Object Storage.',
  };
}

export interface UploadArchiveInput {
  buffer: Buffer;
  fileName: string;
  contentType: 'application/json' | 'text/csv';
  folder?: string;
}

const MAX_ARCHIVE_BYTES = 15 * 1024 * 1024; // 15 MB cap for system log exports

/**
 * Uploads a JSON or CSV system log archive to Neon Object Storage (S3-compatible).
 */
export async function uploadArchiveToStorage(
  input: UploadArchiveInput,
  env: NodeJS.ProcessEnv = process.env,
): Promise<UploadFileResult> {
  if (!input.buffer || input.buffer.length === 0) {
    throw new Error('File arsip log kosong.');
  }
  if (input.buffer.length > MAX_ARCHIVE_BYTES) {
    throw new Error('Ukuran arsip log melebihi batas maksimal 15 MB.');
  }

  const config = resolveS3StorageConfig(env);
  if (!config) {
    return {
      ok: false,
      configured: false,
      url: null,
      key: null,
      storage: 'unconfigured',
      message:
        'Neon Object Storage belum aktif. Lengkapi kunci S3 / Neon Object Storage di Master Admin > Pengaturan API agar salinan log bisa disimpan ke Object Storage.',
    };
  }

  const safeFolder = sanitizeSegment(input.folder || 'system-logs', 'system-logs', 40);
  const safeName = sanitizeSegment(
    input.fileName.replace(/\.(json|csv)$/i, ''),
    'kasirakun-log',
    80,
  );
  const ext = input.contentType === 'text/csv' ? 'csv' : 'json';
  const datePrefix = new Date().toISOString().slice(0, 10);
  const key = `${safeFolder}/${datePrefix}/${Date.now()}-${safeName}.${ext}`;

  const client = getOrCreateS3Client(config);
  await client.send(
    new PutObjectCommand({
      Bucket: config.bucket,
      Key: key,
      Body: input.buffer,
      ContentType: input.contentType,
      CacheControl: 'private, max-age=86400',
    }),
  );

  const url = buildPublicObjectUrl(config, key);
  return {
    ok: true,
    configured: true,
    url,
    key,
    storage: 's3',
    message: 'Salinan log sistem berhasil disimpan ke Neon Object Storage.',
  };
}

