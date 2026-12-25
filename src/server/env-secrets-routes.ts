/**
 * Master Admin Encrypted Environment API & Secret Key Manager
 * - Stores Master Admin-managed API keys & secrets encrypted with AES-256-GCM in `.data/db/_env_secrets.enc.json`.
 * - Auto-hydrates saved secrets directly into `process.env` on server boot and immediately after every save/delete.
 * - Never returns plaintext secrets back to the browser — strictly returns masked previews (`maskSecretKey`).
 * - Supports both standard integration presets (with step-by-step Indonesian guides) and unlimited custom env keys.
 */

import path from 'node:path';
import type express from 'express';
import { z } from 'zod';
import {
  decryptLocalVaultSecret,
  decryptNeonVaultSecret,
  encryptLocalVaultSecret,
  encryptNeonVaultSecret,
  maskSecretKey,
} from '../lib/payments/crypto.ts';
import {
  buildEnvironmentDiagnosticReport,
  HOST_SPECIFIC_ENV_KEYS,
  isPlaceholderEnvValue,
  type DiagnosticLayerEntry,
} from '../lib/configSync.ts';
import { resetBetterAuthCache } from '../lib/auth.ts';
import { getPrismaClient, resetPrismaClientCache } from '../lib/prisma.ts';
import { resetS3ClientCache } from '../lib/storage/s3-client.ts';
import type { SignedSessionPayload } from '../lib/db/tenant-db.ts';
import { evaluateEnvVerification } from '../lib/security/env-verification.ts';
import { recordSystemActivityLog } from '../lib/security/system-activity-log.ts';
import {
  fetchAblyLiveStats,
  isAblyRealtimeConfigured,
  resetAblyStatsCache,
} from './ably-realtime.ts';

export type EnvSecretCategory =
  | 'AUTH_SSO'
  | 'DATABASE_STORAGE'
  | 'PAYMENT_GATEWAY'
  | 'WHATSAPP_AI'
  | 'SECURITY_CUSTOM';

export interface EnvSecretCatalogItem {
  key: string;
  label: string;
  category: EnvSecretCategory;
  serviceName: string;
  isSecret: boolean;
  placeholder: string;
  description: string;
  portalUrl: string;
  guideSteps: string[];
}

export interface StoredEncryptedSecretRecord {
  key: string;
  encryptedValue: string;
  label?: string;
  category?: EnvSecretCategory;
  serviceName?: string;
  description?: string;
  isSecret?: boolean;
  isCustom?: boolean;
  updatedAt: string;
  updatedBy: string;
}

export interface MasterEnvSecretSummary {
  key: string;
  label: string;
  category: EnvSecretCategory;
  serviceName: string;
  isSecret: boolean;
  isCustom: boolean;
  placeholder: string;
  description: string;
  portalUrl: string;
  guideSteps: string[];
  configured: boolean;
  source: 'MASTER_VAULT' | 'SERVER_ENV' | 'NOT_SET';
  maskedPreview: string | null;
  syncedToRuntime: boolean;
  updatedAt: string | null;
  updatedBy: string | null;
}

export const STANDARD_ENV_CATALOG: EnvSecretCatalogItem[] = [
  {
    key: 'DATABASE_URL',
    label: 'Neon PostgreSQL Pooled URL (Runtime Vercel)',
    category: 'DATABASE_STORAGE',
    serviceName: 'Neon PostgreSQL',
    isSecret: true,
    placeholder: 'postgresql://neondb_owner:password@ep-xxx-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require',
    description:
      'Connection string PostgreSQL Pooled (-pooler) dari Neon Console. Wajib untuk koneksi utama aplikasi & Better Auth di Vercel Serverless.',
    portalUrl: 'https://console.neon.tech',
    guideSteps: [
      'Masuk ke console.neon.tech, buat proyek baru di region Asia Pacific (Singapore / ap-southeast-1).',
      'Buka menu Connect / Connection Details lalu pastikan opsi Pooled connection AKTIF (ada -pooler pada host).',
      'Salin URI lengkap hingga ?sslmode=require lalu masukkan di Vercel Environment Variables dengan nama DATABASE_URL.',
    ],
  },
  {
    key: 'DIRECT_URL',
    label: 'Neon PostgreSQL Direct URL (Migrasi Skema Prisma)',
    category: 'DATABASE_STORAGE',
    serviceName: 'Neon PostgreSQL',
    isSecret: true,
    placeholder: 'postgresql://neondb_owner:password@ep-xxx.ap-southeast-1.aws.neon.tech/neondb?sslmode=require',
    description:
      'Connection string langsung (tanpa -pooler) yang otomatis dipakai Vercel saat Deploy untuk membuat seluruh tabel aplikasi dan Better Auth di Neon tanpa terminal.',
    portalUrl: 'https://console.neon.tech',
    guideSteps: [
      'Di Neon Console > Connect, MATIKAN opsi Pooled connection (atau salin DATABASE_URL_UNPOOLED bila memakai integrasi Neon di Vercel).',
      'Salin URI tanpa -pooler lalu simpan sebagai DIRECT_URL di Vercel Environment Variables. Tabel database akan otomatis dibuat saat Vercel selesai build.',
    ],
  },
  {
    key: 'AWS_ENDPOINT_URL_S3',
    label: 'Neon Object Storage Endpoint S3',
    category: 'DATABASE_STORAGE',
    serviceName: 'Neon Object Storage',
    isSecret: false,
    placeholder: 'https://br-xxxx.storage.c-1.ap-southeast-1.aws.neon.tech',
    description:
      'Endpoint S3 resmi branch Neon Object Storage untuk penyimpanan permanen foto produk, logo usaha, dan bukti bayar di Vercel.',
    portalUrl: 'https://console.neon.tech',
    guideSteps: [
      'Buka proyek Neon Anda di browser > pilih branch main > buka menu Object Storage.',
      'Salin nilai AWS_ENDPOINT_URL_S3 (format https://br-xxxx.storage...aws.neon.tech).',
      'Aplikasi otomatis mengaktifkan mode path-style dan checksum S3 sesuai standar resmi Neon Object Storage.',
    ],
  },
  {
    key: 'AWS_REGION',
    label: 'Neon Object Storage Region',
    category: 'DATABASE_STORAGE',
    serviceName: 'Neon Object Storage',
    isSecret: false,
    placeholder: 'ap-southeast-1',
    description: 'Kode region AWS tempat proyek & bucket Neon Object Storage Anda berada.',
    portalUrl: 'https://console.neon.tech',
    guideSteps: [
      'Cocokkan dengan region proyek Neon Anda (misal ap-southeast-1 untuk Singapore atau us-east-2).',
      'Tempel nilai AWS_REGION yang sama seperti pada tab Object Storage di Neon Console.',
    ],
  },
  {
    key: 'AWS_ACCESS_KEY_ID',
    label: 'Neon Object Storage Access Key ID',
    category: 'DATABASE_STORAGE',
    serviceName: 'Neon Object Storage',
    isSecret: true,
    placeholder: 'nak_live_xxxxxxxxxxxxxxxx',
    description: 'Access Key ID kredensial S3 dari Neon Object Storage untuk mengunggah file dari endpoint `/api/upload`.',
    portalUrl: 'https://console.neon.tech',
    guideSteps: [
      'Di Neon Console > Object Storage > Credentials, buat atau salin Access Key ID (diawali nak_live_...).',
      'Simpan di Vercel Environment Variables dengan nama AWS_ACCESS_KEY_ID.',
    ],
  },
  {
    key: 'AWS_SECRET_ACCESS_KEY',
    label: 'Neon Object Storage Secret Access Key',
    category: 'DATABASE_STORAGE',
    serviceName: 'Neon Object Storage',
    isSecret: true,
    placeholder: 'nsk_live_xxxxxxxxxxxxxxxxxxxxxxxx',
    description: 'Secret Access Key pasangan AWS_ACCESS_KEY_ID dari Neon Object Storage (khusus server, tidak pernah dikirim ke browser).',
    portalUrl: 'https://console.neon.tech',
    guideSteps: [
      'Salin Secret Access Key (diawali nsk_live_...) saat membuat kredensial di Neon Object Storage.',
      'Simpan di Vercel Environment Variables dengan nama AWS_SECRET_ACCESS_KEY.',
    ],
  },
  {
    key: 'S3_BUCKET',
    label: 'Nama Bucket Neon Object Storage',
    category: 'DATABASE_STORAGE',
    serviceName: 'Neon Object Storage',
    isSecret: false,
    placeholder: 'kasirakun-assets',
    description: 'Nama bucket di Neon Object Storage untuk menampung aset gambar yang otomatis dipartisi per tenant (`tenantId/folder/file`).',
    portalUrl: 'https://console.neon.tech',
    guideSteps: [
      'Di Neon Console > Object Storage, klik Create Bucket lalu beri nama huruf kecil (contoh: kasirakun-assets).',
      'Masukkan nama bucket persis sama ke variabel S3_BUCKET di Vercel.',
    ],
  },
  {
    key: 'BETTER_AUTH_SECRET',
    label: 'Better Auth Master Secret (64 Hex)',
    category: 'AUTH_SSO',
    serviceName: 'Better Auth (Neon)',
    isSecret: true,
    placeholder: 'Kunci acak minimal 32 karakter dari https://generate-secret.vercel.app/32',
    description:
      'Kunci rahasia utama Better Auth di Neon. Otomatis juga menurunkan kunci sesi API Vercel, enkripsi AES-256 DOKU, dan verifikasi webhook.',
    portalUrl: 'https://generate-secret.vercel.app/32',
    guideSteps: [
      'Buka https://generate-secret.vercel.app/32 di tab browser baru lalu salin teks acak yang muncul (tanpa perlu terminal).',
      'Tempel 1 kunci ini di Vercel Environment Variables sebagai BETTER_AUTH_SECRET. Tidak perlu membuat banyak secret terpisah.',
    ],
  },
  {
    key: 'BETTER_AUTH_URL',
    label: 'URL Aplikasi Produksi Vercel (Better Auth)',
    category: 'AUTH_SSO',
    serviceName: 'Better Auth (Neon)',
    isSecret: false,
    placeholder: 'https://kasirakun-umkm.vercel.app',
    description: 'URL HTTPS publik aplikasi Vercel Anda tanpa garis miring akhir untuk origin dan cookie sesi Better Auth di Neon.',
    portalUrl: 'https://vercel.com/dashboard',
    guideSteps: [
      'Setelah deploy pertama di Vercel, salin domain produksi Anda (contoh: https://kasirakun-umkm.vercel.app atau https://kasirakun.id).',
      'Isi ke BETTER_AUTH_URL tanpa tanda / di belakang, lalu Redeploy Vercel.',
    ],
  },
  {
    key: 'MASTER_ADMIN_EMAIL',
    label: 'Email Login Master Admin',
    category: 'AUTH_SSO',
    serviceName: 'Better Auth (Neon)',
    isSecret: false,
    placeholder: 'master@kasirakun.id',
    description: 'Email akun Master Admin pemilik platform yang otomatis dibuat & disinkronkan ke database Neon.',
    portalUrl: '',
    guideSteps: [
      'Masukkan email utama Anda sebagai pemilik platform KasirAkun UMKM.',
      'Email ini otomatis mendapat hak Super Admin di Better Auth Neon dan Konsol Master.',
    ],
  },
  {
    key: 'MASTER_ADMIN_GOOGLE_EMAIL',
    label: 'Email Gmail Login Google Master Admin (Opsional)',
    category: 'AUTH_SSO',
    serviceName: 'Better Auth (Neon)',
    isSecret: false,
    placeholder: 'dwiyana99@gmail.com',
    description:
      'Alamat akun Gmail pribadi yang diizinkan langsung masuk sebagai Master Admin saat menekan tombol Masuk dengan Google. Jika kosong, otomatis memakai dwiyana99@gmail.com.',
    portalUrl: '',
    guideSteps: [
      'Isi dengan alamat Gmail pribadi pemilik platform (contoh: dwiyana99@gmail.com).',
      'Pastikan GOOGLE_CLIENT_ID dan GOOGLE_CLIENT_SECRET sudah terisi agar tombol Masuk dengan Google aktif.',
    ],
  },
  {
    key: 'MASTER_ADMIN_PASSWORD',
    label: 'Kata Sandi Login Master Admin',
    category: 'AUTH_SSO',
    serviceName: 'Better Auth (Neon)',
    isSecret: true,
    placeholder: 'PasswordKuatMaster2026!',
    description: 'Kata sandi awal akun Master Admin saat server Vercel menyala pertama kali.',
    portalUrl: '',
    guideSteps: [
      'Gunakan kombinasi minimal 10 karakter (huruf besar, kecil, angka, dan simbol).',
      'Simpan di Vercel Environment Variables agar tidak memakai kata sandi bawaan demo.',
    ],
  },
  {
    key: 'DOKU_CLIENT_ID',
    label: 'DOKU Client-Id (Akun Master Admin)',
    category: 'PAYMENT_GATEWAY',
    serviceName: 'DOKU QRIS Dinamis',
    isSecret: false,
    placeholder: 'BRN-0248-xxxxxxxx (Sandbox / Production)',
    description:
      'Client-Id resmi dari DOKU Back Office untuk membuat QRIS Dinamis dan memvalidasi notifikasi pembayaran otomatis.',
    portalUrl: 'https://dashboard.doku.com',
    guideSteps: [
      'Masuk ke dashboard.doku.com (DOKU Back Office), pilih mode Sandbox (uji coba) atau Production (live).',
      'Buka menu Integration > Credentials lalu salin Client-Id (diawali BRN-... atau MCH-...).',
      'Pastikan metode pembayaran QRIS sudah aktif di DOKU Back Office, lalu isi Notification URL dengan: https://DOMAIN-VERCEL-ANDA/api/webhooks/payment/doku/master (otomatis memvalidasi pembelian paket langganan KasirAkun UMKM sekaligus QRIS kasir Master).',
    ],
  },
  {
    key: 'DOKU_SECRET_KEY',
    label: 'DOKU Secret Key (Akun Master Admin)',
    category: 'PAYMENT_GATEWAY',
    serviceName: 'DOKU QRIS Dinamis',
    isSecret: true,
    placeholder: 'SK-xxxxxxxxxxxxxxxxxxxxxxxx',
    description: 'Pasangan Secret Key DOKU untuk menandatangani request QRIS Dinamis dan memverifikasi signature HMAC-SHA256 webhook DOKU.',
    portalUrl: 'https://dashboard.doku.com',
    guideSteps: [
      'Di dashboard.doku.com > Integration > Credentials, salin Secret Key (diawali SK-...) pada mode yang sama dengan Client-Id.',
      'Simpan bersama DOKU_CLIENT_ID di Vercel Environment Variables atau Brankas Master Admin.',
    ],
  },
  {
    key: 'DOKU_ENVIRONMENT',
    label: 'Mode Lingkungan DOKU (SANDBOX / PRODUCTION)',
    category: 'PAYMENT_GATEWAY',
    serviceName: 'DOKU QRIS Dinamis',
    isSecret: false,
    placeholder: 'SANDBOX atau PRODUCTION',
    description: 'Menentukan endpoint DOKU yang dipakai saat memakai kredensial platform: SANDBOX (api-sandbox.doku.com) atau PRODUCTION (api.doku.com).',
    portalUrl: 'https://dashboard.doku.com',
    guideSteps: [
      'Isi SANDBOX saat masih uji coba, atau ganti ke PRODUCTION setelah KYB DOKU disetujui dan metode QRIS aktif.',
    ],
  },
  {
    key: 'FONNTE_TOKEN',
    label: 'Fonnte WhatsApp Device Token',
    category: 'WHATSAPP_AI',
    serviceName: 'Fonnte WhatsApp',
    isSecret: true,
    placeholder: 'Token perangkat dari md.fonnte.com',
    description:
      'Token perangkat WhatsApp Fonnte untuk mengirim struk transaksi, pengingat tagihan, dan notifikasi otomatis (kode negara otomatis 62).',
    portalUrl: 'https://md.fonnte.com',
    guideSteps: [
      'Login ke md.fonnte.com lalu buka menu Device > Add Device dan hubungkan nomor WhatsApp bisnis Anda dengan scan QR.',
      'Klik tombol Token pada perangkat yang berstatus Connected, salin tokennya, lalu tempel ke FONNTE_TOKEN di Vercel.',
    ],
  },
  {
    key: 'GOOGLE_CLIENT_ID',
    label: 'Google OAuth Client ID (Login Google Master & User Baru)',
    category: 'AUTH_SSO',
    serviceName: 'Google OAuth (Better Auth)',
    isSecret: false,
    placeholder: '1234567890-xxxx.apps.googleusercontent.com',
    description:
      'Client ID dari Google Cloud Console untuk mengaktifkan tombol Masuk/Daftar dengan Google bagi Master Admin (dwiyana99@gmail.com) maupun pendaftar UMKM baru.',
    portalUrl: 'https://console.cloud.google.com/apis/credentials',
    guideSteps: [
      'Buka console.cloud.google.com/apis/credentials, buat OAuth consent screen (External), lalu Create Credentials > OAuth client ID (Web application).',
      'Pada Authorized redirect URIs, tambahkan: https://DOMAIN-VERCEL-ANDA/api/auth/callback/google (dan domain custom / AI Studio bila dipakai).',
      'Salin Client ID berakhiran .apps.googleusercontent.com ke Vercel Environment Variables.',
    ],
  },
  {
    key: 'GOOGLE_CLIENT_SECRET',
    label: 'Google OAuth Client Secret (Login Google)',
    category: 'AUTH_SSO',
    serviceName: 'Google OAuth (Better Auth)',
    isSecret: true,
    placeholder: 'GOCSPX-xxxxxxxxxxxxxxxxxxxxxxxx',
    description:
      'Client Secret pasangan GOOGLE_CLIENT_ID dari Google Cloud Console (khusus server Better Auth, tidak pernah dikirim ke browser).',
    portalUrl: 'https://console.cloud.google.com/apis/credentials',
    guideSteps: [
      'Salin Client Secret (diawali GOCSPX-...) tepat di bawah Client ID pada Google Cloud Console.',
      'Simpan di Vercel Environment Variables sebagai GOOGLE_CLIENT_SECRET lalu Redeploy.',
    ],
  },
  {
    key: 'TURNSTILE_SITE_KEY',
    label: 'Cloudflare Turnstile Site Key (Opsional Anti-Bot Login)',
    category: 'SECURITY_CUSTOM',
    serviceName: 'Cloudflare Turnstile',
    isSecret: false,
    placeholder: '0x4AAAAAAAxxxxxxxxxxxxxxxx',
    description:
      'Opsional: bila diisi bersama TURNSTILE_SECRET_KEY, halaman login otomatis memakai Cloudflare Turnstile. Bila kosong, otomatis memakai CAPTCHA kode acak bawaan tanpa konfigurasi.',
    portalUrl: 'https://dash.cloudflare.com/?to=/:account/turnstile',
    guideSteps: [
      'Masuk ke Cloudflare Dashboard > menu Turnstile > klik Add Widget.',
      'Tambahkan domain aplikasi Anda (misal nama-app.vercel.app dan localhost untuk uji coba), pilih mode Managed.',
      'Salin Site Key lalu simpan sebagai TURNSTILE_SITE_KEY di Vercel atau Brankas Master Admin.',
    ],
  },
  {
    key: 'TURNSTILE_SECRET_KEY',
    label: 'Cloudflare Turnstile Secret Key (Verifikasi Server)',
    category: 'SECURITY_CUSTOM',
    serviceName: 'Cloudflare Turnstile',
    isSecret: true,
    placeholder: '0x4AAAAAAAxxxxxxxxxxxxxxxxxxxxxxxx',
    description:
      'Secret Key pasangan TURNSTILE_SITE_KEY untuk memverifikasi token Cloudflare Turnstile secara aman di server sebelum proses login dijalankan.',
    portalUrl: 'https://dash.cloudflare.com/?to=/:account/turnstile',
    guideSteps: [
      'Salin Secret Key tepat di bawah Site Key pada halaman widget Turnstile Cloudflare.',
      'Simpan di Vercel Environment Variables sebagai TURNSTILE_SECRET_KEY (tidak pernah dikirim ke browser).',
    ],
  },
  {
    key: 'ABLY_API_KEY',
    label: 'Ably API Key (Realtime Push Utama — 6 Juta Pesan/Bln Gratis)',
    category: 'SECURITY_CUSTOM',
    serviceName: 'Ably Free Push',
    isSecret: true,
    placeholder: 'appId.keyId:secretKey',
    description:
      'Engine realtime utama (0 query Neon DB) untuk sinkronisasi live Kasir, HP Owner, Dapur (KDS), Layar Pelanggan, dan QR Meja. Aktif otomatis hanya jika ≥ 2 perangkat UMKM online.',
    portalUrl: 'https://ably.com/signup',
    guideSteps: [
      'Daftar akun gratis di ably.com/signup lalu pilih paket Free (6 juta pesan/bulan, 200 koneksi simultan).',
      'Buat aplikasi baru (misal: kasirakun-umkm) lalu buka tab API Keys.',
      'Salin Root API Key (format appId.keyId:secretKey) yang memiliki izin Publish, Subscribe, History, dan Stats.',
      'Tempel di Vercel Environment Variables sebagai ABLY_API_KEY lalu klik Redeploy (atau simpan di brankas ini).',
    ],
  },
  {
    key: 'UPSTASH_REDIS_REST_URL',
    label: 'Upstash Redis REST URL (Cadangan Opsional jika Ably Kosong)',
    category: 'SECURITY_CUSTOM',
    serviceName: 'Upstash Redis (Cadangan)',
    isSecret: false,
    placeholder: 'https://xxxx.upstash.io',
    description:
      'Cadangan opsional: hanya dipakai otomatis jika ABLY_API_KEY belum diisi. Jika sudah memakai Ably, variabel ini boleh dikosongkan.',
    portalUrl: 'https://console.upstash.com',
    guideSteps: [
      'Opsional saja jika Anda tidak menggunakan Ably Free Push.',
      'Buka tab REST API di console.upstash.com lalu salin UPSTASH_REDIS_REST_URL dan UPSTASH_REDIS_REST_TOKEN.',
    ],
  },
  {
    key: 'UPSTASH_REDIS_REST_TOKEN',
    label: 'Upstash Redis REST Token (Cadangan Opsional)',
    category: 'SECURITY_CUSTOM',
    serviceName: 'Upstash Redis (Cadangan)',
    isSecret: true,
    placeholder: 'AXxxAAxxxxxxxxxxxxxxxxxxxxxxxx',
    description:
      'Token cadangan Upstash Redis. Tidak dibutuhkan apabila ABLY_API_KEY sudah aktif.',
    portalUrl: 'https://console.upstash.com',
    guideSteps: [
      'Opsional: hanya diperlukan bila memakai Upstash Redis sebagai cadangan pengganti Ably.',
    ],
  },
];

const saveEnvSecretSchema = z.object({
  key: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[A-Z][A-Z0-9_]*$/, 'Nama key wajib HURUF KAPITAL, angka, dan garis bawah (contoh: DOKU_CLIENT_ID).'),
  value: z.string().trim().min(1, 'Nilai API / Secret Key tidak boleh kosong.').max(4000),
  label: z.string().trim().max(120).optional(),
  category: z.enum(['AUTH_SSO', 'DATABASE_STORAGE', 'PAYMENT_GATEWAY', 'WHATSAPP_AI', 'SECURITY_CUSTOM']).optional(),
  serviceName: z.string().trim().max(80).optional(),
  description: z.string().trim().max(300).optional(),
  isSecret: z.boolean().optional(),
});

interface MountEnvSecretsDeps {
  DATA_ROOT: string;
  extractSessionFromRequest: (req: express.Request) => SignedSessionPayload | null;
  loadJsonFile: <T>(filePath: string, fallback: T) => T;
  saveJsonFile: (filePath: string, data: unknown) => void;
}

const HOST_SPECIFIC_KEYS = HOST_SPECIFIC_ENV_KEYS;

export function parseBulkEnvText(
  rawText: string,
): Array<{ key: string; value: string }> {
  const entries: Array<{ key: string; value: string }> = [];
  for (const rawLine of rawText.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const withoutExport = trimmed.startsWith('export ')
      ? trimmed.slice('export '.length).trim()
      : trimmed;
    const eqIdx = withoutExport.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = withoutExport.slice(0, eqIdx).trim().toUpperCase();
    if (!/^[A-Z][A-Z0-9_]*$/.test(key) || key.length > 80) continue;
    let val = withoutExport.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"') && val.length >= 2) ||
      (val.startsWith("'") && val.endsWith("'") && val.length >= 2)
    ) {
      val = val.slice(1, -1);
    }
    if (!val || isPlaceholderEnvValue(val)) continue;
    entries.push({ key, value: val });
  }
  return entries;
}

export interface MountedEnvSecretsHandle {
  ensureSynced: (actorEmail?: string, force?: boolean) => Promise<{
    neonConnected: boolean;
    pulledKeys: string[];
    pushedKeys: string[];
  }>;
}

export function mountMasterEnvSecretsRoutes(
  app: express.Express,
  deps: MountEnvSecretsDeps,
): MountedEnvSecretsHandle {
  const { DATA_ROOT, extractSessionFromRequest, loadJsonFile, saveJsonFile } = deps;
  const VAULT_FILE = path.join(DATA_ROOT, '_env_secrets.enc.json');

  const readVault = (): Record<string, StoredEncryptedSecretRecord> => {
    return loadJsonFile<Record<string, StoredEncryptedSecretRecord>>(VAULT_FILE, {});
  };

  const writeVault = (vault: Record<string, StoredEncryptedSecretRecord>): void => {
    saveJsonFile(VAULT_FILE, vault);
  };

  const decryptVaultRecord = (
    rec: StoredEncryptedSecretRecord,
  ): { plain: string; usedFallbackKey: boolean } => {
    const res = decryptLocalVaultSecret(rec.encryptedValue);
    return { plain: res.plaintext, usedFallbackKey: res.needsReencrypt };
  };

  const reencryptVaultWithCurrentKey = (
    vault: Record<string, StoredEncryptedSecretRecord>,
    plainEntries: Array<[string, string]>,
  ): boolean => {
    let dirty = false;
    for (const [k, plain] of plainEntries) {
      const rec = vault[k];
      if (!rec || !plain) continue;
      rec.encryptedValue = encryptLocalVaultSecret(plain);
      dirty = true;
    }
    return dirty;
  };

  const hydrateAllIntoRuntimeEnv = (): { syncedKeys: string[]; failedKeys: string[] } => {
    const vault = readVault();
    const syncedKeys: string[] = [];
    const failedKeys: string[] = [];
    const decryptedEntries: Array<[string, string, boolean]> = [];

    for (const [key, rec] of Object.entries(vault)) {
      try {
        const { plain, usedFallbackKey } = decryptVaultRecord(rec);
        if (plain && !isPlaceholderEnvValue(plain)) {
          decryptedEntries.push([key, plain, usedFallbackKey]);
          syncedKeys.push(key);
        }
      } catch {
        failedKeys.push(key);
      }
    }

    for (const [key, plain] of decryptedEntries) {
      if (!process.env[key] || isPlaceholderEnvValue(process.env[key] || '')) {
        process.env[key] = plain;
      } else if (vault[key]) {
        process.env[key] = plain;
      }
    }

    // Migrate any records previously encrypted with dynamic key back to stable local vault key
    const toMigrate = decryptedEntries
      .filter(([, , needsReencrypt]) => needsReencrypt)
      .map(([k, p]) => [k, p] as [string, string]);
    if (toMigrate.length > 0 && reencryptVaultWithCurrentKey(vault, toMigrate)) {
      writeVault(vault);
    }

    return { syncedKeys, failedKeys };
  };

  let lastNeonSyncAt = 0;
  let inFlightNeonSync: Promise<{
    neonConnected: boolean;
    pulledKeys: string[];
    pushedKeys: string[];
  }> | null = null;

  // Sync encrypted shared secrets between local vault / Vercel process.env and Neon PostgreSQL
  const syncVaultWithNeonPostgres = async (
    actorEmail = 'system-sync',
  ): Promise<{ neonConnected: boolean; pulledKeys: string[]; pushedKeys: string[] }> => {
    const prisma = getPrismaClient();
    const activeDbUrl = (process.env.DATABASE_URL || '').trim();
    if (!prisma || !activeDbUrl) {
      return { neonConnected: false, pulledKeys: [], pushedKeys: [] };
    }

    const pulledKeys: string[] = [];
    const pushedKeys: string[] = [];

    try {
      const neonRows = await prisma.masterEnvVaultItem.findMany();
      const neonMap = new Map(neonRows.map((row) => [row.key, row]));
      const vault = readVault();
      let vaultDirty = false;
      let authOrStorageChanged = false;

      // 1. Pull shared secrets stored in Neon into runtime + local vault (never overwrite host-specific BETTER_AUTH_URL)
      for (const row of neonRows) {
        if (HOST_SPECIFIC_KEYS.has(row.key)) continue;
        try {
          const { plaintext } = decryptNeonVaultSecret(row.encryptedValue, activeDbUrl);
          if (!plaintext || isPlaceholderEnvValue(plaintext)) continue;

          const localVaultRec = vault[row.key];
          let localReadable = false;
          if (localVaultRec) {
            try {
              localReadable = Boolean(decryptVaultRecord(localVaultRec).plain);
            } catch {
              localReadable = false;
            }
          }
          const neonUpdatedMs = row.updatedAt.getTime();
          const localUpdatedMs = localVaultRec?.updatedAt
            ? new Date(localVaultRec.updatedAt).getTime()
            : 0;

          // On Vercel, OS process.env is authoritative; in AI Studio / local, pull whenever missing, unreadable, or newer
          const hasAuthoritativeVercelEnv = Boolean(
            process.env.VERCEL &&
              process.env[row.key] &&
              !isPlaceholderEnvValue(process.env[row.key] || ''),
          );

          if (!hasAuthoritativeVercelEnv && (!localVaultRec || !localReadable || neonUpdatedMs > localUpdatedMs)) {
            const meta = (row.metaJson && typeof row.metaJson === 'object'
              ? row.metaJson
              : {}) as Record<string, unknown>;
            const preset = STANDARD_ENV_CATALOG.find((item) => item.key === row.key);
            vault[row.key] = {
              key: row.key,
              encryptedValue: encryptLocalVaultSecret(plaintext),
              label: typeof meta.label === 'string' ? meta.label : preset?.label || row.key,
              category:
                typeof meta.category === 'string'
                  ? (meta.category as EnvSecretCategory)
                  : preset?.category || 'SECURITY_CUSTOM',
              serviceName:
                typeof meta.serviceName === 'string'
                  ? meta.serviceName
                  : preset?.serviceName || 'Custom Environment Key',
              description:
                typeof meta.description === 'string' ? meta.description : preset?.description || '',
              isSecret:
                typeof meta.isSecret === 'boolean' ? meta.isSecret : preset?.isSecret ?? true,
              isCustom: !preset,
              updatedAt: row.updatedAt.toISOString(),
              updatedBy: row.updatedBy || 'neon-sync',
            };
            vaultDirty = true;

            if (process.env[row.key] !== plaintext) {
              process.env[row.key] = plaintext;
              pulledKeys.push(row.key);
              authOrStorageChanged = true;
            }
          }
        } catch {
          // Ignore rows that cannot be decrypted with current Neon/secret key
        }
      }

      if (vaultDirty) {
        writeVault(vault);
      }

      // 2. Push local/Vercel process.env or local vault entries into Neon so AI Studio & Vercel share one truth
      const pushCandidates = new Map<
        string,
        {
          plain: string;
          label?: string;
          category?: EnvSecretCategory;
          serviceName?: string;
          description?: string;
          isSecret?: boolean;
          updatedBy: string;
          updatedAtMs: number;
        }
      >();

      for (const preset of STANDARD_ENV_CATALOG) {
        if (HOST_SPECIFIC_KEYS.has(preset.key)) continue;
        const envVal = (process.env[preset.key] || '').trim();
        if (envVal && !isPlaceholderEnvValue(envVal)) {
          pushCandidates.set(preset.key, {
            plain: envVal,
            label: preset.label,
            category: preset.category,
            serviceName: preset.serviceName,
            description: preset.description,
            isSecret: preset.isSecret,
            updatedBy: process.env.VERCEL ? 'vercel-runtime' : actorEmail,
            updatedAtMs: Date.now(),
          });
        }
      }

      for (const [k, rec] of Object.entries(vault)) {
        if (HOST_SPECIFIC_KEYS.has(k)) continue;
        try {
          const { plain } = decryptVaultRecord(rec);
          if (plain && !isPlaceholderEnvValue(plain)) {
            pushCandidates.set(k, {
              plain,
              label: rec.label,
              category: rec.category,
              serviceName: rec.serviceName,
              description: rec.description,
              isSecret: rec.isSecret,
              updatedBy: rec.updatedBy || actorEmail,
              updatedAtMs: rec.updatedAt ? new Date(rec.updatedAt).getTime() : Date.now(),
            });
          }
        } catch {
          // Skip unreadable vault record
        }
      }

      for (const [key, candidate] of pushCandidates.entries()) {
        const existingNeon = neonMap.get(key);
        let shouldUpsert = !existingNeon;
        if (existingNeon) {
          let existingPlain = '';
          let usedFallback = false;
          try {
            const dec = decryptNeonVaultSecret(existingNeon.encryptedValue, activeDbUrl);
            existingPlain = dec.plaintext;
            usedFallback = dec.usedFallbackKey;
          } catch {
            existingPlain = '';
          }
          const existingMs = existingNeon.updatedAt.getTime();
          if (
            !existingPlain ||
            usedFallback ||
            (existingPlain !== candidate.plain && candidate.updatedAtMs > existingMs)
          ) {
            shouldUpsert = true;
          }
        }

        if (shouldUpsert) {
          const encrypted = encryptNeonVaultSecret(candidate.plain, activeDbUrl);
          await prisma.masterEnvVaultItem.upsert({
            where: { key },
            create: {
              key,
              encryptedValue: encrypted,
              metaJson: {
                label: candidate.label || key,
                category: candidate.category || 'SECURITY_CUSTOM',
                serviceName: candidate.serviceName || 'KasirAkun Env',
                description: candidate.description || '',
                isSecret: candidate.isSecret ?? true,
              },
              updatedBy: candidate.updatedBy,
            },
            update: {
              encryptedValue: encrypted,
              metaJson: {
                label: candidate.label || key,
                category: candidate.category || 'SECURITY_CUSTOM',
                serviceName: candidate.serviceName || 'KasirAkun Env',
                description: candidate.description || '',
                isSecret: candidate.isSecret ?? true,
              },
              updatedBy: candidate.updatedBy,
            },
          });
          pushedKeys.push(key);
        }
      }

      if (authOrStorageChanged) {
        resetBetterAuthCache();
        resetS3ClientCache();
        resetAblyStatsCache();
      }

      lastNeonSyncAt = Date.now();
      return { neonConnected: true, pulledKeys, pushedKeys };
    } catch {
      return { neonConnected: false, pulledKeys: [], pushedKeys: [] };
    }
  };

  const ensureSynced = async (
    actorEmail = 'auto-sync',
    force = false,
  ): Promise<{ neonConnected: boolean; pulledKeys: string[]; pushedKeys: string[] }> => {
    if (!force && lastNeonSyncAt > 0 && Date.now() - lastNeonSyncAt < 60_000) {
      return { neonConnected: Boolean(getPrismaClient()), pulledKeys: [], pushedKeys: [] };
    }
    if (!inFlightNeonSync) {
      inFlightNeonSync = syncVaultWithNeonPostgres(actorEmail).finally(() => {
        inFlightNeonSync = null;
      });
    }
    return inFlightNeonSync;
  };

  // Immediately hydrate saved encrypted keys into process.env on server startup
  // Skip unconditional Neon query on Vercel cold boots so zero-DB endpoints (CAPTCHA, /api/ping, SSE)
  // never waste CU-hours waking PostgreSQL unnecessarily.
  hydrateAllIntoRuntimeEnv();
  if (!process.env.VERCEL) {
    void ensureSynced('boot-sync', true);
  }

  const buildSummaries = (): MasterEnvSecretSummary[] => {
    const vault = readVault();
    const standardKeys = new Set(STANDARD_ENV_CATALOG.map((item) => item.key));
    const list: MasterEnvSecretSummary[] = [];
    const fallbackToHeal: Array<[string, string]> = [];

    for (const preset of STANDARD_ENV_CATALOG) {
      const vaultRec = vault[preset.key];
      let runtimeVal = process.env[preset.key] || '';
      let source: MasterEnvSecretSummary['source'] = 'NOT_SET';
      if (vaultRec) {
        try {
          const { plain, usedFallbackKey } = decryptVaultRecord(vaultRec);
          if (plain && !isPlaceholderEnvValue(plain)) {
            runtimeVal = plain;
            source = 'MASTER_VAULT';
            if (usedFallbackKey) {
              fallbackToHeal.push([preset.key, plain]);
            }
          }
        } catch {
          // Fall back safely to SERVER_ENV below if runtime env var is already active
        }
      }
      if (source === 'NOT_SET' && runtimeVal && !isPlaceholderEnvValue(runtimeVal)) {
        source = 'SERVER_ENV';
      }

      const configured = source !== 'NOT_SET';
      const maskedPreview = configured
        ? preset.isSecret
          ? maskSecretKey(runtimeVal)
          : runtimeVal
        : null;

      list.push({
        key: preset.key,
        label: preset.label,
        category: preset.category,
        serviceName: preset.serviceName,
        isSecret: preset.isSecret,
        isCustom: false,
        placeholder: preset.placeholder,
        description: preset.description,
        portalUrl: preset.portalUrl,
        guideSteps: preset.guideSteps,
        configured,
        source,
        maskedPreview,
        syncedToRuntime: configured && Boolean(process.env[preset.key]),
        updatedAt: vaultRec?.updatedAt ?? null,
        updatedBy: vaultRec?.updatedBy ?? null,
      });
    }

    // Append custom Master Admin env keys
    for (const [key, rec] of Object.entries(vault)) {
      if (standardKeys.has(key)) continue;
      let plain = '';
      try {
        const dec = decryptVaultRecord(rec);
        plain = dec.plain ?? '';
        if (dec.usedFallbackKey && plain) {
          fallbackToHeal.push([key, plain]);
        }
      } catch {
        plain = process.env[key] || '';
      }
      const isSecret = rec.isSecret ?? true;
      const configured = Boolean(plain) && !isPlaceholderEnvValue(plain);
      list.push({
        key,
        label: rec.label || key,
        category: rec.category || 'SECURITY_CUSTOM',
        serviceName: rec.serviceName || 'Custom Environment Key',
        isSecret,
        isCustom: true,
        placeholder: 'Nilai environment / secret key custom',
        description:
          rec.description ||
          'Variabel environment custom yang ditambahkan oleh Master Admin dan langsung tersinkron ke runtime server.',
        portalUrl: '',
        guideSteps: [
          'Variabel custom ini langsung tersedia di runtime server (process.env.' + key + ') begitu disimpan.',
          'Anda dapat memperbarui nilainya kapan saja tanpa perlu mengedit kode atau restart manual.',
        ],
        configured,
        source: configured ? 'MASTER_VAULT' : 'NOT_SET',
        maskedPreview: configured ? (isSecret ? maskSecretKey(plain) : plain) : null,
        syncedToRuntime: configured && Boolean(process.env[key]),
        updatedAt: rec.updatedAt,
        updatedBy: rec.updatedBy,
      });
    }

    if (fallbackToHeal.length > 0 && reencryptVaultWithCurrentKey(vault, fallbackToHeal)) {
      writeVault(vault);
    }

    return list;
  };

  // GET /api/master/env-secrets — Sync with Neon shared vault then return masked status & Indonesian setup guides
  app.get('/api/master/env-secrets', async (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session || session.role !== 'MASTER_ADMIN') {
      return res.status(403).json({ error: 'Hanya Master Admin yang dapat mengakses brankas API & Secret Key.' });
    }
    const syncInfo = await syncVaultWithNeonPostgres(session.email);
    const items = buildSummaries();
    const configuredCount = items.filter((i) => i.configured).length;
    return res.status(200).json({
      items,
      stats: {
        totalKeys: items.length,
        configuredCount,
        syncedCount: items.filter((i) => i.syncedToRuntime).length,
        customCount: items.filter((i) => i.isCustom).length,
      },
      neonVaultSync: syncInfo,
      lastCheckedAt: new Date().toISOString(),
    });
  });

  // GET /api/master/env-secrets/diagnostic — Transparent side-by-side comparison across Runtime, Neon Vault, and Local Vault
  app.get('/api/master/env-secrets/diagnostic', async (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session || session.role !== 'MASTER_ADMIN') {
      return res.status(403).json({
        error: 'Hanya Master Admin yang dapat menjalankan Environment Diagnostic.',
      });
    }

    const vault = readVault();
    const localVaultEntries: Record<string, DiagnosticLayerEntry> = {};
    for (const [k, rec] of Object.entries(vault)) {
      try {
        const { plain } = decryptVaultRecord(rec);
        if (plain && !isPlaceholderEnvValue(plain)) {
          localVaultEntries[k] = {
            value: plain,
            updatedAt: rec.updatedAt,
            updatedBy: rec.updatedBy,
          };
        }
      } catch {
        // Ignore unreadable entries
      }
    }

    const neonVaultEntries: Record<string, DiagnosticLayerEntry> = {};
    let neonConnected = false;
    const prisma = getPrismaClient();
    const activeDbUrl = (process.env.DATABASE_URL || '').trim();
    if (prisma && activeDbUrl && !isPlaceholderEnvValue(activeDbUrl)) {
      try {
        const neonRows = await prisma.masterEnvVaultItem.findMany();
        neonConnected = true;
        for (const row of neonRows) {
          try {
            const { plaintext } = decryptNeonVaultSecret(row.encryptedValue, activeDbUrl);
            if (plaintext && !isPlaceholderEnvValue(plaintext)) {
              neonVaultEntries[row.key] = {
                value: plaintext,
                updatedAt: row.updatedAt.toISOString(),
                updatedBy: row.updatedBy,
              };
            }
          } catch {
            // Skip rows with incompatible cipher
          }
        }
      } catch {
        neonConnected = false;
      }
    }

    const standardSet = new Set(STANDARD_ENV_CATALOG.map((c) => c.key));
    const descriptors = [
      ...STANDARD_ENV_CATALOG.map((c) => ({
        key: c.key,
        label: c.label,
        serviceName: c.serviceName,
        category: c.category,
        isSecret: c.isSecret,
      })),
      ...Array.from(
        new Set([...Object.keys(localVaultEntries), ...Object.keys(neonVaultEntries)]),
      )
        .filter((k) => !standardSet.has(k))
        .map((k) => ({
          key: k,
          label: vault[k]?.label || k,
          serviceName: vault[k]?.serviceName || 'Custom Key',
          category: vault[k]?.category || 'SECURITY_CUSTOM',
          isSecret: vault[k]?.isSecret ?? true,
        })),
    ];

    const requestHost =
      (typeof req.headers['x-forwarded-host'] === 'string'
        ? req.headers['x-forwarded-host'].split(',')[0].trim()
        : '') ||
      (typeof req.headers.host === 'string' ? req.headers.host : '');

    const report = buildEnvironmentDiagnosticReport({
      descriptors,
      runtimeEnv: process.env,
      neonVaultEntries,
      localVaultEntries,
      neonConnected,
      requestHost,
    });

    return res.status(200).json(report);
  });

  // PUT /api/master/env-secrets — Save/update standard or custom key, encrypt AES-256-GCM, and auto-sync to process.env + Neon
  app.put('/api/master/env-secrets', async (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session || session.role !== 'MASTER_ADMIN') {
      return res.status(403).json({ error: 'Hanya Master Admin yang berwenang menyimpan Environment API & Secret Key.' });
    }
    const parsed = saveEnvSecretSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Format Environment Key tidak valid.',
        details: parsed.error.flatten(),
      });
    }

    const { key, value, label, category, serviceName, description, isSecret } = parsed.data;
    const preset = STANDARD_ENV_CATALOG.find((item) => item.key === key);
    const vault = readVault();
    const nowIso = new Date().toISOString();

    // Immediate live auto-sync to active Node.js runtime process.env
    process.env[key] = value;

    vault[key] = {
      key,
      encryptedValue: encryptLocalVaultSecret(value),
      label: label || preset?.label || key,
      category: category || preset?.category || 'SECURITY_CUSTOM',
      serviceName: serviceName || preset?.serviceName || 'Custom Environment Key',
      description: description || preset?.description || '',
      isSecret: isSecret ?? preset?.isSecret ?? true,
      isCustom: !preset,
      updatedAt: nowIso,
      updatedBy: session.email,
    };

    writeVault(vault);
    resetBetterAuthCache();
    resetS3ClientCache();
        resetAblyStatsCache();
    if (key === 'DATABASE_URL' || key === 'DIRECT_URL') {
      resetPrismaClientCache();
    }

    const syncInfo = await ensureSynced(session.email, true);
    const items = buildSummaries();
    const savedItem = items.find((i) => i.key === key);
    return res.status(200).json({
      ok: true,
      message: syncInfo.neonConnected
        ? syncInfo.pulledKeys.length > 0
          ? `${key} tersimpan & terhubung ke Neon PostgreSQL. ${syncInfo.pulledKeys.length} variabel lain dari Vercel otomatis ditarik dan aktif di server ini!`
          : `${key} berhasil dienkripsi (AES-256-GCM), aktif di server ini, dan tersinkron ke Neon PostgreSQL.`
        : `${key} berhasil dienkripsi (AES-256-GCM) dan langsung tersinkron otomatis ke runtime server.`,
      item: savedItem,
      items,
      neonVaultSync: syncInfo,
      stats: {
        totalKeys: items.length,
        configuredCount: items.filter((i) => i.configured).length,
        syncedCount: items.filter((i) => i.syncedToRuntime).length,
        customCount: items.filter((i) => i.isCustom).length,
      },
    });
  });

  // POST /api/master/env-secrets/bulk-import — 1-click import from Vercel .env copy-paste
  app.post('/api/master/env-secrets/bulk-import', async (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session || session.role !== 'MASTER_ADMIN') {
      return res.status(403).json({ error: 'Hanya Master Admin yang berwenang mengimpor Environment Variables.' });
    }
    const rawEnvText = typeof req.body?.rawEnvText === 'string' ? req.body.rawEnvText : '';
    const parsedEntries = parseBulkEnvText(rawEnvText);
    if (parsedEntries.length === 0) {
      return res.status(400).json({
        error: 'Tidak ditemukan baris KEY=VALUE yang valid. Tempel isi .env atau variabel Vercel Anda.',
      });
    }

    const vault = readVault();
    const nowIso = new Date().toISOString();

    // Decrypt existing keys first in case BETTER_AUTH_SECRET is among imported entries
    const existingPlains = new Map<string, string>();
    for (const [k, rec] of Object.entries(vault)) {
      try {
        const { plain } = decryptVaultRecord(rec);
        if (plain) existingPlains.set(k, plain);
      } catch {
        // ignore
      }
    }

    // Apply imported plain values to process.env first (BETTER_AUTH_SECRET included)
    const importedKeys: string[] = [];
    for (const { key, value } of parsedEntries) {
      process.env[key] = value;
      existingPlains.set(key, value);
      importedKeys.push(key);
    }

    // Re-encrypt all entries consistently with the stable local vault key
    for (const [key, plainVal] of existingPlains.entries()) {
      const preset = STANDARD_ENV_CATALOG.find((item) => item.key === key);
      const prev = vault[key];
      vault[key] = {
        key,
        encryptedValue: encryptLocalVaultSecret(plainVal),
        label: prev?.label || preset?.label || key,
        category: prev?.category || preset?.category || 'SECURITY_CUSTOM',
        serviceName: prev?.serviceName || preset?.serviceName || 'Custom Environment Key',
        description: prev?.description || preset?.description || '',
        isSecret: prev?.isSecret ?? preset?.isSecret ?? true,
        isCustom: !preset,
        updatedAt: importedKeys.includes(key) ? nowIso : prev?.updatedAt || nowIso,
        updatedBy: importedKeys.includes(key) ? session.email : prev?.updatedBy || session.email,
      };
    }

    writeVault(vault);
    resetBetterAuthCache();
    resetS3ClientCache();
        resetAblyStatsCache();
    resetPrismaClientCache();

    const syncInfo = await ensureSynced(session.email, true);
    const items = buildSummaries();
    return res.status(200).json({
      ok: true,
      importedKeys,
      neonVaultSync: syncInfo,
      message: `${importedKeys.length} variabel berhasil diimpor, dienkripsi, dan disinkronkan (${importedKeys.join(', ')}).`,
      items,
      stats: {
        totalKeys: items.length,
        configuredCount: items.filter((i) => i.configured).length,
        syncedCount: items.filter((i) => i.syncedToRuntime).length,
        customCount: items.filter((i) => i.isCustom).length,
      },
    });
  });

  // DELETE /api/master/env-secrets/:key — Remove key from encrypted vault & Neon & clear from runtime process.env
  app.delete('/api/master/env-secrets/:key', async (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session || session.role !== 'MASTER_ADMIN') {
      return res.status(403).json({ error: 'Hanya Master Admin yang berwenang menghapus Secret Key.' });
    }
    const targetKey = String(req.params.key || '').trim().toUpperCase();
    const vault = readVault();
    if (vault[targetKey]) {
      delete vault[targetKey];
      writeVault(vault);
    }
    delete process.env[targetKey];
    const prisma = getPrismaClient();
    if (prisma) {
      try {
        await prisma.masterEnvVaultItem.deleteMany({ where: { key: targetKey } });
      } catch {
        // ignore if table not created yet
      }
    }
    resetBetterAuthCache();
    resetS3ClientCache();
        resetAblyStatsCache();
    if (targetKey === 'DATABASE_URL' || targetKey === 'DIRECT_URL') {
      resetPrismaClientCache();
    }

    const items = buildSummaries();
    return res.status(200).json({
      ok: true,
      message: `${targetKey} telah dihapus dari brankas terenkripsi dan dilepas dari runtime aktif.`,
      items,
      stats: {
        totalKeys: items.length,
        configuredCount: items.filter((i) => i.configured).length,
        syncedCount: items.filter((i) => i.syncedToRuntime).length,
        customCount: items.filter((i) => i.isCustom).length,
      },
    });
  });

  // POST /api/master/env-secrets/sync — Force re-hydrate all encrypted vault keys to process.env + Neon two-way sync
  app.post('/api/master/env-secrets/sync', async (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session || session.role !== 'MASTER_ADMIN') {
      return res.status(403).json({ error: 'Hanya Master Admin yang berwenang menjalankan sinkronisasi.' });
    }
    const result = hydrateAllIntoRuntimeEnv();
    const syncInfo = await ensureSynced(session.email, true);
    resetBetterAuthCache();
    resetS3ClientCache();
        resetAblyStatsCache();
    resetPrismaClientCache();
    const items = buildSummaries();
    const activeCount = items.filter((i) => i.configured).length;
    return res.status(200).json({
      ok: true,
      message: syncInfo.neonConnected
        ? `Sinkronisasi 2-arah Neon selesai: ${activeCount} variabel aktif (${syncInfo.pulledKeys.length} ditarik dari Neon/Vercel, ${syncInfo.pushedKeys.length} dikirim ke Neon).`
        : result.syncedKeys.length > 0
        ? `${result.syncedKeys.length} kunci API & secret berhasil disinkronisasi ulang ke runtime server dan siap langsung dipakai.`
        : 'Sinkronisasi selesai. Tempel DATABASE_URL Neon dari Vercel di bawah lalu simpan agar seluruh variabel Vercel otomatis ditarik.',
      syncedKeys: result.syncedKeys,
      failedKeys: result.failedKeys,
      neonVaultSync: syncInfo,
      items,
      stats: {
        totalKeys: items.length,
        configuredCount: activeCount,
        syncedCount: items.filter((i) => i.syncedToRuntime).length,
        customCount: items.filter((i) => i.isCustom).length,
      },
    });
  });

  // POST /api/master/env-secrets/export-backup — Authenticated Master Admin encrypted-vault .env backup download
  app.post('/api/master/env-secrets/export-backup', async (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session || session.role !== 'MASTER_ADMIN') {
      return res.status(403).json({
        error: 'Hanya Master Admin yang berwenang mengunduh backup Environment Variables.',
      });
    }
    if (req.body?.confirmMasterBackup !== true) {
      return res.status(400).json({
        error: 'Konfirmasi keamanan diperlukan sebelum mengunduh salinan .env.',
      });
    }

    await ensureSynced(session.email, false);
    const vault = readVault();
    const collected = new Map<string, string>();

    // Collect active values for all catalog keys (vault overrides process.env if present)
    for (const preset of STANDARD_ENV_CATALOG) {
      let value = (process.env[preset.key] || '').trim();
      const rec = vault[preset.key];
      if (rec) {
        try {
          const { plain } = decryptVaultRecord(rec);
          if (plain && !isPlaceholderEnvValue(plain)) {
            value = plain.trim();
          }
        } catch {
          // keep runtime value
        }
      }
      if (value && !isPlaceholderEnvValue(value)) {
        collected.set(preset.key, value);
      }
    }

    // Include any custom keys stored in the Master Vault
    for (const [key, rec] of Object.entries(vault)) {
      if (collected.has(key)) continue;
      try {
        const { plain } = decryptVaultRecord(rec);
        if (plain && !isPlaceholderEnvValue(plain)) {
          collected.set(key, plain.trim());
        }
      } catch {
        // skip unreadable record
      }
    }

    const exportedAt = new Date().toISOString();
    const lines: string[] = [
      `# KasirAkun UMKM - Backup Environment Variables (Master Admin)`,
      `# Diekspor pada: ${exportedAt}`,
      `# PERINGATAN: File ini berisi rahasia produksi. Simpan di password manager / tempat pribadi dan jangan dibagikan ke publik.`,
      ``,
    ];

    for (const [k, v] of collected.entries()) {
      const escaped = v.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, '\\n');
      lines.push(`${k}="${escaped}"`);
    }

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    return res.status(200).json({
      ok: true,
      exportedAt,
      keyCount: collected.size,
      fileName: `kasirakun-env-backup-${exportedAt.slice(0, 10)}.env`,
      envContent: lines.join('\n') + '\n',
    });
  });

  // POST /api/master/env-secrets/verify-live — Check all 22 Env vars + real Upstash Redis ping (0 Neon DB queries by default)
  app.post('/api/master/env-secrets/verify-live', async (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session || session.role !== 'MASTER_ADMIN') {
      return res.status(403).json({
        error: 'Hanya Master Admin yang berwenang menjalankan pengecekan Environment Variables.',
      });
    }

    const includeDbPing = Boolean(req.body?.includeDbPing);
    const localVault = readVault();
    const localVaultKeys = new Set<string>(Object.keys(localVault));

    const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000').trim();
    const proto = String(
      req.headers['x-forwarded-proto'] || (rawHost.includes('localhost') || rawHost.startsWith('127.') ? 'http' : 'https'),
    )
      .split(',')[0]
      .trim();
    const origin = `${proto}://${rawHost}`;

    const report = evaluateEnvVerification({
      env: process.env,
      localVaultKeys,
      host: rawHost,
      origin,
      neonDbWokenDuringCheck: includeDbPing,
    });

    const nowIso = new Date().toISOString();

    // 1. Live Ably Free Push Ping (Primary) or Upstash Redis Fallback (NEVER wakes Neon DB)
    const sseGroup = report.groups.find((g) => g.id === 'SSE_UPSTASH');
    if (sseGroup) {
      if (isAblyRealtimeConfigured()) {
        const ablyStats = await fetchAblyLiveStats({ forceRefresh: true });
        const isOk = ablyStats.status === 'CONNECTED';
        sseGroup.liveTest = {
          tested: true,
          ok: isOk,
          latencyMs: ablyStats.latencyMs,
          summary: isOk
            ? `Terhubung nyata ke Ably Free Push (${ablyStats.latencyMs ?? 0} ms). Sisa kuota bulan ini: ${ablyStats.monthlyMessagesRemaining.toLocaleString('id-ID')} / 6.000.000 pesan (0 query Neon DB).`
            : ablyStats.errorMessage || 'Gagal terhubung ke Ably REST API. Periksa kembali ABLY_API_KEY di Vercel.',
          checkedAt: nowIso,
        };
        if (!isOk) {
          sseGroup.status = 'PARTIAL';
          sseGroup.statusLabel = ablyStats.status === 'AUTH_ERROR' ? 'API Key Ditolak' : 'Gagal Terhubung';
          sseGroup.actionHint =
            'ABLY_API_KEY terbaca, tetapi koneksi ke rest.ably.io gagal. Pastikan menyalin Root API Key lengkap (appId.keyId:secret) lalu Redeploy.';
        }
      } else if (report.summary.sseUpstashConfigured) {
        const upstashUrl = (process.env.UPSTASH_REDIS_REST_URL || '').trim().replace(/\/+$/, '');
        const upstashToken = (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
        const startedAt = Date.now();
        try {
          const pingRes = await fetch(`${upstashUrl}/ping`, {
            method: 'GET',
            headers: { Authorization: `Bearer ${upstashToken}` },
            signal: AbortSignal.timeout(4000),
          });
          const latencyMs = Date.now() - startedAt;
          const pingJson = (await pingRes.json().catch(() => ({}))) as { result?: unknown; error?: string };
          const isPong = pingRes.ok && String(pingJson.result || '').toUpperCase() === 'PONG';
          sseGroup.liveTest = {
            tested: true,
            ok: isPong,
            latencyMs,
            summary: isPong
              ? `Terhubung ke cadangan Upstash Redis (PONG · ${latencyMs} ms). Disarankan beralih ke ABLY_API_KEY untuk kuota 6 juta pesan/bulan gratis.`
              : `Upstash menolak koneksi (HTTP ${pingRes.status}${pingJson.error ? `: ${pingJson.error}` : ''}).`,
            checkedAt: nowIso,
          };
          if (!isPong) {
            sseGroup.status = 'PARTIAL';
            sseGroup.statusLabel = 'Kunci Tidak Valid';
            sseGroup.actionHint =
              'Ping Upstash gagal. Anda bisa langsung beralih ke ABLY_API_KEY (gratis 6 juta pesan/bulan) atau periksa ulang REST URL & Token Upstash.';
          }
        } catch (err) {
          sseGroup.liveTest = {
            tested: true,
            ok: false,
            latencyMs: Date.now() - startedAt,
            summary: `Gagal menjangkau server Upstash: ${err instanceof Error ? err.message : 'Timeout jaringan'}.`,
            checkedAt: nowIso,
          };
          sseGroup.status = 'PARTIAL';
          sseGroup.statusLabel = 'Gagal Terhubung';
        }
      } else {
        sseGroup.liveTest = {
          tested: false,
          ok: false,
          latencyMs: null,
          summary:
            'ABLY_API_KEY belum diisi. SSE tetap jalan pada server yang sama, namun di Vercel multi-instance disarankan memasang ABLY_API_KEY (gratis 6 juta pesan/bulan).',
          checkedAt: nowIso,
        };
      }
    }

    // 2. Auth & Domain live validation (0 Neon DB queries)
    const authGroup = report.groups.find((g) => g.id === 'AUTH_GOOGLE');
    if (authGroup) {
      const domainNote = !report.betterAuthUrl
        ? 'BETTER_AUTH_URL belum diisi.'
        : report.betterAuthUrlMatchesHost
          ? `Domain cocok dengan server aktif (${rawHost}).`
          : `BETTER_AUTH_URL (${report.betterAuthUrl}) berbeda dengan domain saat ini (${origin}).`;
      authGroup.liveTest = {
        tested: true,
        ok: Boolean(report.betterAuthUrlMatchesHost && authGroup.requiredReadyCount === authGroup.requiredTotalCount),
        latencyMs: 0,
        summary: `${domainNote} Login Google: ${report.summary.googleOAuthConfigured ? 'Aktif' : 'Belum diisi'}.`,
        checkedAt: nowIso,
      };
    }

    // 3. Optional Live Neon PostgreSQL Ping (ONLY when explicitly requested)
    const neonGroup = report.groups.find((g) => g.id === 'NEON_DB');
    if (neonGroup) {
      if (includeDbPing) {
        const prisma = getPrismaClient();
        if (!prisma || !report.summary.neonDatabaseConfigured) {
          neonGroup.liveTest = {
            tested: true,
            ok: false,
            latencyMs: null,
            summary: 'DATABASE_URL belum aktif di server ini sehingga ping database tidak bisa dijalankan.',
            checkedAt: nowIso,
          };
        } else {
          const startedAt = Date.now();
          try {
            await prisma.$queryRaw`SELECT 1`;
            const latencyMs = Date.now() - startedAt;
            neonGroup.liveTest = {
              tested: true,
              ok: true,
              latencyMs,
              summary: `Koneksi database Neon PostgreSQL sukses merespons (${latencyMs} ms).`,
              checkedAt: nowIso,
            };
          } catch (err) {
            neonGroup.liveTest = {
              tested: true,
              ok: false,
              latencyMs: Date.now() - startedAt,
              summary: `Gagal terhubung ke Neon PostgreSQL: ${err instanceof Error ? err.message : 'Koneksi ditolak'}.`,
              checkedAt: nowIso,
            };
            neonGroup.status = 'PARTIAL';
            neonGroup.statusLabel = 'Koneksi Gagal';
          }
        }
      } else {
        neonGroup.liveTest = {
          tested: false,
          ok: report.summary.neonDatabaseConfigured,
          latencyMs: null,
          summary: report.summary.neonDatabaseConfigured
            ? 'Variabel Neon terbaca. Database sengaja TIDAK dibangunkan pada cek cepat ini (hemat kuota Neon).'
            : 'DATABASE_URL belum diisi di server ini.',
          checkedAt: nowIso,
        };
      }
    }

    recordSystemActivityLog({
      category: 'MASTER_ACTION',
      action: 'ENV_LIVE_CHECK',
      actorRole: 'MASTER_ADMIN',
      actorEmail: session.email,
      actorName: session.email,
      status: 'SUCCESS',
      summary: `Pengecekan status Env & SSE selesai (${report.summary.activeKeys}/${report.summary.totalKeys} aktif, Upstash: ${report.summary.sseUpstashConfigured ? 'aktif' : 'kosong'}, Ping Neon DB: ${includeDbPing ? 'ya' : 'tidak'}).`,
      ipAddress: String(req.headers['x-forwarded-for'] || req.ip || 'unknown').split(',')[0].trim(),
      userAgent: String(req.headers['user-agent'] || '').slice(0, 240),
      metadata: {
        activeKeys: report.summary.activeKeys,
        totalKeys: report.summary.totalKeys,
        sseUpstashConfigured: report.summary.sseUpstashConfigured,
        includeDbPing,
      },
    });

    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ ok: true, report });
  });

  return { ensureSynced };
}
