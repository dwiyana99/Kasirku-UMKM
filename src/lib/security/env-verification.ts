/**
 * Pure Env Variable & Service Readiness Evaluator for KasirAkun UMKM.
 *
 * Security guarantees:
 * - Never returns raw secret values; only boolean status, masked preview, and source.
 * - Designed for zero-DB inspection by default (never wakes Neon unless explicitly requested).
 */

import { isPlaceholderEnvValue } from '../configSync.ts';

export type EnvCheckServiceId =
  | 'SSE_UPSTASH'
  | 'NEON_DB'
  | 'OBJECT_STORAGE'
  | 'AUTH_GOOGLE'
  | 'DOKU_QRIS'
  | 'WA_FONNTE'
  | 'SECURITY_BOT';

export type EnvKeyState = 'ACTIVE' | 'PLACEHOLDER' | 'MISSING';

export interface EnvVarCheckItem {
  key: string;
  label: string;
  required: boolean;
  isSecret: boolean;
  state: EnvKeyState;
  source: 'SERVER_ENV' | 'NEON_VAULT' | 'LOCAL_VAULT' | 'NONE';
  maskedPreview: string;
  note: string;
}

export interface EnvServiceCheckGroup {
  id: EnvCheckServiceId;
  title: string;
  description: string;
  wakesNeonDb: boolean;
  status: 'READY' | 'PARTIAL' | 'MISSING' | 'OPTIONAL_OFF';
  statusLabel: string;
  readyCount: number;
  totalCount: number;
  requiredReadyCount: number;
  requiredTotalCount: number;
  keys: EnvVarCheckItem[];
  liveTest?: {
    tested: boolean;
    ok: boolean;
    latencyMs: number | null;
    summary: string;
    checkedAt: string;
  };
  actionHint: string;
}

export interface EnvVerificationSummary {
  totalKeys: number;
  activeKeys: number;
  placeholderKeys: number;
  missingKeys: number;
  requiredTotal: number;
  requiredActive: number;
  sseUpstashConfigured: boolean;
  neonDatabaseConfigured: boolean;
  objectStorageConfigured: boolean;
  googleOAuthConfigured: boolean;
  dokuConfigured: boolean;
  fonnteConfigured: boolean;
  turnstileConfigured: boolean;
}

export interface EnvVerificationReport {
  checkedAt: string;
  runtimeEnvironment: 'VERCEL_PRODUCTION' | 'VERCEL_PREVIEW' | 'LOCAL_OR_SANDBOX';
  runtimeLabel: string;
  host: string;
  betterAuthUrl: string;
  betterAuthUrlMatchesHost: boolean;
  neonDbWokenDuringCheck: boolean;
  summary: EnvVerificationSummary;
  groups: EnvServiceCheckGroup[];
  quickUrls: {
    sseStreamTest: string;
    authDiagnostics: string;
    healthEndpoint: string;
  };
}

interface EnvKeySpec {
  key: string;
  label: string;
  group: EnvCheckServiceId;
  required: boolean;
  isSecret: boolean;
  validateValue?: (val: string) => string | null;
}

export const ENV_CHECK_KEY_SPECS: EnvKeySpec[] = [
  // 1. Ably Free Push (Utama) & Upstash Redis (Opsional Fallback) — Real-Time Tanpa Bangunkan Neon
  {
    key: 'ABLY_API_KEY',
    label: 'Ably API Key (Realtime Push 6 Juta Pesan/Bln)',
    group: 'SSE_UPSTASH',
    required: false,
    isSecret: true,
    validateValue: (v) =>
      v.includes('.') && v.includes(':') && v.length >= 20
        ? null
        : 'Format harus appId.keyId:secretKey (salin dari Dashboard Ably -> API Keys).',
  },
  {
    key: 'UPSTASH_REDIS_REST_URL',
    label: 'URL REST Upstash Redis (Cadangan Opsional)',
    group: 'SSE_UPSTASH',
    required: false,
    isSecret: false,
    validateValue: (v) =>
      v.startsWith('https://') || v.startsWith('http://')
        ? null
        : 'Harus diawali https:// (salin dari Upstash Console -> tab REST API).',
  },
  {
    key: 'UPSTASH_REDIS_REST_TOKEN',
    label: 'Token REST Upstash Redis (Cadangan Opsional)',
    group: 'SSE_UPSTASH',
    required: false,
    isSecret: true,
    validateValue: (v) => (v.length >= 12 ? null : 'Token tampak terlalu pendek, pastikan salin lengkap.'),
  },

  // 2. Neon PostgreSQL
  {
    key: 'DATABASE_URL',
    label: 'Database Pooled URL (-pooler)',
    group: 'NEON_DB',
    required: true,
    isSecret: true,
    validateValue: (v) =>
      v.startsWith('postgres://') || v.startsWith('postgresql://')
        ? null
        : 'Harus diawali postgresql:// dari Neon Console.',
  },
  {
    key: 'DIRECT_URL',
    label: 'Database Direct URL (tanpa -pooler)',
    group: 'NEON_DB',
    required: true,
    isSecret: true,
    validateValue: (v) =>
      v.startsWith('postgres://') || v.startsWith('postgresql://')
        ? null
        : 'Harus diawali postgresql:// (matikan pooling saat menyalin di Neon).',
  },

  // 3. Neon Object Storage / S3
  {
    key: 'AWS_ENDPOINT_URL_S3',
    label: 'Endpoint S3 / Neon Storage',
    group: 'OBJECT_STORAGE',
    required: false,
    isSecret: false,
    validateValue: (v) =>
      v.startsWith('https://') || v.startsWith('http://') ? null : 'Harus berupa URL https:// yang valid.',
  },
  { key: 'AWS_REGION', label: 'Region Storage', group: 'OBJECT_STORAGE', required: false, isSecret: false },
  { key: 'AWS_ACCESS_KEY_ID', label: 'Access Key ID', group: 'OBJECT_STORAGE', required: false, isSecret: true },
  { key: 'AWS_SECRET_ACCESS_KEY', label: 'Secret Access Key', group: 'OBJECT_STORAGE', required: false, isSecret: true },
  { key: 'S3_BUCKET', label: 'Nama Bucket Storage', group: 'OBJECT_STORAGE', required: false, isSecret: false },

  // 4. Login, Better Auth & Google OAuth
  {
    key: 'BETTER_AUTH_SECRET',
    label: 'Kunci Keamanan Sesi Utama',
    group: 'AUTH_GOOGLE',
    required: true,
    isSecret: true,
    validateValue: (v) => (v.length >= 16 ? null : 'Minimal 16 karakter acak (disarankan 32+ karakter).'),
  },
  {
    key: 'BETTER_AUTH_URL',
    label: 'Alamat Domain Aplikasi (HTTPS)',
    group: 'AUTH_GOOGLE',
    required: true,
    isSecret: false,
    validateValue: (v) =>
      v.startsWith('https://') || v.startsWith('http://')
        ? null
        : 'Harus diawali https:// tanpa tanda / di belakang.',
  },
  { key: 'MASTER_ADMIN_EMAIL', label: 'Email Master Admin', group: 'AUTH_GOOGLE', required: true, isSecret: false },
  { key: 'MASTER_ADMIN_PASSWORD', label: 'Sandi Master Admin', group: 'AUTH_GOOGLE', required: true, isSecret: true },
  {
    key: 'MASTER_ADMIN_GOOGLE_EMAIL',
    label: 'Email Gmail Master Admin',
    group: 'AUTH_GOOGLE',
    required: false,
    isSecret: false,
  },
  { key: 'GOOGLE_CLIENT_ID', label: 'Google OAuth Client ID', group: 'AUTH_GOOGLE', required: false, isSecret: false },
  {
    key: 'GOOGLE_CLIENT_SECRET',
    label: 'Google OAuth Client Secret',
    group: 'AUTH_GOOGLE',
    required: false,
    isSecret: true,
  },

  // 5. Pembayaran DOKU QRIS
  { key: 'DOKU_CLIENT_ID', label: 'DOKU Client ID', group: 'DOKU_QRIS', required: false, isSecret: false },
  { key: 'DOKU_SECRET_KEY', label: 'DOKU Secret Key', group: 'DOKU_QRIS', required: false, isSecret: true },
  { key: 'DOKU_ENVIRONMENT', label: 'Mode DOKU (SANDBOX/PRODUCTION)', group: 'DOKU_QRIS', required: false, isSecret: false },

  // 6. WhatsApp Fonnte
  { key: 'FONNTE_TOKEN', label: 'Token Perangkat WA Fonnte', group: 'WA_FONNTE', required: false, isSecret: true },

  // 7. Keamanan Anti-Bot Turnstile
  { key: 'TURNSTILE_SITE_KEY', label: 'Cloudflare Turnstile Site Key', group: 'SECURITY_BOT', required: false, isSecret: false },
  {
    key: 'TURNSTILE_SECRET_KEY',
    label: 'Cloudflare Turnstile Secret Key',
    group: 'SECURITY_BOT',
    required: false,
    isSecret: true,
  },
];

const GROUP_META: Record<
  EnvCheckServiceId,
  { title: string; description: string; wakesNeonDb: boolean; missingHint: string }
> = {
  SSE_UPSTASH: {
    title: 'Komunikasi Antar Perangkat (Ably Free Push & SSE)',
    description:
      'Menghubungkan Kasir, HP Owner, Layar Pelanggan, Layar Dapur (KDS), dan QR Meja secara real-time di Vercel tanpa membangunkan database Neon.',
    wakesNeonDb: false,
    missingHint:
      'Isi ABLY_API_KEY (gratis 6 juta pesan/bulan dari ably.com) di Vercel Environment Variables lalu klik Redeploy agar sinkronisasi real-time antarperangkat aktif penuh.',
  },
  NEON_DB: {
    title: 'Database Utama (Neon PostgreSQL)',
    description:
      'Menyimpan data usaha, transaksi backup harian, katalog produk pusat, log 7 hari, dan akun pengguna secara permanen.',
    wakesNeonDb: true,
    missingHint:
      'Salin DATABASE_URL (dengan -pooler) dan DIRECT_URL (tanpa -pooler) dari Neon Console ke Vercel Environment Variables lalu Redeploy.',
  },
  OBJECT_STORAGE: {
    title: 'Penyimpanan File & Arsip Log (Neon Object Storage / S3)',
    description:
      'Menyimpan logo toko, foto produk, bukti pembayaran, dan arsip log aktivitas sistem agar tidak membebani database.',
    wakesNeonDb: false,
    missingHint:
      'Buat bucket di Neon Object Storage lalu lengkapi 5 variabel S3 (AWS_ENDPOINT_URL_S3, AWS_REGION, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, S3_BUCKET).',
  },
  AUTH_GOOGLE: {
    title: 'Keamanan Login, Sesi & Masuk dengan Google',
    description:
      'Mengatur sandi Master Admin, kunci sesi aman, kecocokan domain HTTPS, serta tombol Masuk dengan Google 1-klik.',
    wakesNeonDb: false,
    missingHint:
      'Pastikan BETTER_AUTH_SECRET, BETTER_AUTH_URL (sama persis dengan domain Vercel), dan kredensial Google OAuth terisi lalu Redeploy.',
  },
  DOKU_QRIS: {
    title: 'Pembayaran Non-Tunai (DOKU QRIS Dinamis)',
    description:
      'Membuat QRIS dinamis otomatis dan menerima konfirmasi lunas pembayaran pelanggan secara instan.',
    wakesNeonDb: false,
    missingHint:
      'Opsional untuk jualan tunai. Isi DOKU_CLIENT_ID, DOKU_SECRET_KEY, dan DOKU_ENVIRONMENT jika ingin mengaktifkan QRIS Dinamis otomatis.',
  },
  WA_FONNTE: {
    title: 'WhatsApp Otomatis (Fonnte Gateway)',
    description:
      'Mengirim kode OTP masuk 6 angka, nota transaksi, serta pengingat tagihan sewa/kost langsung ke WhatsApp pelanggan.',
    wakesNeonDb: false,
    missingHint:
      'Opsional. Jika belum diisi, pengiriman struk tetap bisa lewat tombol Bagikan WA gratis dan OTP berjalan di mode pratinjau langsung.',
  },
  SECURITY_BOT: {
    title: 'Pelindung Anti-Bot (Cloudflare Turnstile)',
    description:
      'Melindungi halaman login dari percobaan masuk otomatis massal. Jika kosong, aplikasi otomatis memakai kode keamanan bawaan.',
    wakesNeonDb: false,
    missingHint:
      'Opsional. Saat kosong, aplikasi tetap aman karena otomatis memakai Kode Verifikasi Keamanan bawaan.',
  },
};

export function maskEnvPreview(rawValue: string, isSecret: boolean): string {
  const val = rawValue.trim();
  if (!val) return 'Belum diisi';
  if (!isSecret) {
    if (val.length <= 36) return val;
    return `${val.slice(0, 24)}...${val.slice(-8)}`;
  }
  if (val.length <= 8) return '••••••••';
  return `${val.slice(0, 4)}••••${val.slice(-4)}`;
}

export function evaluateEnvVerification(params: {
  env: Record<string, string | undefined>;
  neonVaultKeys?: Set<string>;
  localVaultKeys?: Set<string>;
  host?: string;
  origin?: string;
  neonDbWokenDuringCheck?: boolean;
}): EnvVerificationReport {
  const env = params.env;
  const neonKeys = params.neonVaultKeys ?? new Set<string>();
  const localKeys = params.localVaultKeys ?? new Set<string>();

  const host = (params.host || '').trim() || 'localhost:3000';
  const origin =
    (params.origin || '').trim().replace(/\/+$/, '') ||
    (host.includes('localhost') || host.startsWith('127.') ? `http://${host}` : `https://${host}`);

  const vercelEnvRaw = (env.VERCEL_ENV || '').trim().toLowerCase();
  const runtimeEnvironment: EnvVerificationReport['runtimeEnvironment'] =
    vercelEnvRaw === 'production'
      ? 'VERCEL_PRODUCTION'
      : env.VERCEL
        ? 'VERCEL_PREVIEW'
        : 'LOCAL_OR_SANDBOX';
  const runtimeLabel =
    runtimeEnvironment === 'VERCEL_PRODUCTION'
      ? 'Vercel Produksi'
      : runtimeEnvironment === 'VERCEL_PREVIEW'
        ? 'Vercel Preview'
        : 'Server Pengembangan / Sandbox';

  const evaluatedItems: Array<EnvVarCheckItem & { group: EnvCheckServiceId }> = ENV_CHECK_KEY_SPECS.map((spec) => {
    const raw = (env[spec.key] || '').trim();
    const isPlaceholder = raw.length > 0 && isPlaceholderEnvValue(raw);
    const validationErr = raw.length > 0 && !isPlaceholder && spec.validateValue ? spec.validateValue(raw) : null;

    let state: EnvKeyState = 'MISSING';
    if (raw.length > 0 && !isPlaceholder && !validationErr) {
      state = 'ACTIVE';
    } else if (isPlaceholder || validationErr) {
      state = 'PLACEHOLDER';
    }

    let source: EnvVarCheckItem['source'] = 'NONE';
    if (raw.length > 0) {
      source = 'SERVER_ENV';
    } else if (neonKeys.has(spec.key)) {
      source = 'NEON_VAULT';
    } else if (localKeys.has(spec.key)) {
      source = 'LOCAL_VAULT';
    }

    const note =
      state === 'ACTIVE'
        ? 'Aktif dan terbaca di server saat ini.'
        : validationErr
          ? validationErr
          : isPlaceholder
            ? 'Masih berupa teks contoh, perlu diganti nilai asli.'
            : spec.required
              ? 'Wajib diisi agar fitur utama berjalan penuh.'
              : 'Opsional (belum diisi).';

    return {
      group: spec.group,
      key: spec.key,
      label: spec.label,
      required: spec.required,
      isSecret: spec.isSecret,
      state,
      source,
      maskedPreview: state === 'MISSING' ? 'Belum diisi' : maskEnvPreview(raw, spec.isSecret),
      note,
    };
  });

  const groupOrder: EnvCheckServiceId[] = [
    'SSE_UPSTASH',
    'NEON_DB',
    'OBJECT_STORAGE',
    'AUTH_GOOGLE',
    'DOKU_QRIS',
    'WA_FONNTE',
    'SECURITY_BOT',
  ];

  const groups: EnvServiceCheckGroup[] = groupOrder.map((groupId) => {
    const meta = GROUP_META[groupId];
    const items = evaluatedItems.filter((it) => it.group === groupId);
    const readyCount = items.filter((it) => it.state === 'ACTIVE').length;
    const requiredItems = items.filter((it) => it.required);
    const requiredReadyCount = requiredItems.filter((it) => it.state === 'ACTIVE').length;

    const activeKeySet = new Set(items.filter((it) => it.state === 'ACTIVE').map((it) => it.key));
    const isRealtimeProviderReady =
      groupId === 'SSE_UPSTASH' &&
      (activeKeySet.has('ABLY_API_KEY') ||
        (activeKeySet.has('UPSTASH_REDIS_REST_URL') && activeKeySet.has('UPSTASH_REDIS_REST_TOKEN')));

    let status: EnvServiceCheckGroup['status'];
    let statusLabel: string;
    if (readyCount === items.length || isRealtimeProviderReady) {
      status = 'READY';
      statusLabel = activeKeySet.has('ABLY_API_KEY')
        ? 'Aktif (Ably Free Push)'
        : 'Aktif Lengkap';
    } else if (requiredItems.length > 0 && requiredReadyCount === requiredItems.length && readyCount > 0) {
      status = 'READY';
      statusLabel = 'Aktif (Inti Siap)';
    } else if (readyCount > 0) {
      status = 'PARTIAL';
      statusLabel = 'Sebagian Terisi';
    } else if (requiredItems.length === 0) {
      status = 'OPTIONAL_OFF';
      statusLabel = 'Belum Diaktifkan';
    } else {
      status = 'MISSING';
      statusLabel = 'Perlu Diisi';
    }

    const actionHint =
      status === 'READY'
        ? 'Semua variabel inti sudah terbaca di server ini.'
        : meta.missingHint;

    return {
      id: groupId,
      title: meta.title,
      description: meta.description,
      wakesNeonDb: meta.wakesNeonDb,
      status,
      statusLabel,
      readyCount,
      totalCount: items.length,
      requiredReadyCount,
      requiredTotalCount: requiredItems.length,
      keys: items.map(({ group: _g, ...rest }) => rest),
      actionHint,
    };
  });

  const activeByKey = new Set(evaluatedItems.filter((it) => it.state === 'ACTIVE').map((it) => it.key));
  const betterAuthUrl = (env.BETTER_AUTH_URL || '').trim().replace(/\/+$/, '');
  let betterAuthUrlMatchesHost = false;
  if (betterAuthUrl) {
    try {
      betterAuthUrlMatchesHost = new URL(betterAuthUrl).host.toLowerCase() === host.toLowerCase();
    } catch {
      betterAuthUrlMatchesHost = false;
    }
  }

  return {
    checkedAt: new Date().toISOString(),
    runtimeEnvironment,
    runtimeLabel,
    host,
    betterAuthUrl,
    betterAuthUrlMatchesHost,
    neonDbWokenDuringCheck: Boolean(params.neonDbWokenDuringCheck),
    summary: {
      totalKeys: evaluatedItems.length,
      activeKeys: evaluatedItems.filter((it) => it.state === 'ACTIVE').length,
      placeholderKeys: evaluatedItems.filter((it) => it.state === 'PLACEHOLDER').length,
      missingKeys: evaluatedItems.filter((it) => it.state === 'MISSING').length,
      requiredTotal: evaluatedItems.filter((it) => it.required).length,
      requiredActive: evaluatedItems.filter((it) => it.required && it.state === 'ACTIVE').length,
      sseUpstashConfigured:
        activeByKey.has('ABLY_API_KEY') ||
        (activeByKey.has('UPSTASH_REDIS_REST_URL') && activeByKey.has('UPSTASH_REDIS_REST_TOKEN')),
      neonDatabaseConfigured: activeByKey.has('DATABASE_URL'),
      objectStorageConfigured:
        activeByKey.has('AWS_ENDPOINT_URL_S3') &&
        activeByKey.has('AWS_ACCESS_KEY_ID') &&
        activeByKey.has('AWS_SECRET_ACCESS_KEY') &&
        activeByKey.has('S3_BUCKET'),
      googleOAuthConfigured:
        activeByKey.has('GOOGLE_CLIENT_ID') && activeByKey.has('GOOGLE_CLIENT_SECRET'),
      dokuConfigured: activeByKey.has('DOKU_CLIENT_ID') && activeByKey.has('DOKU_SECRET_KEY'),
      fonnteConfigured: activeByKey.has('FONNTE_TOKEN'),
      turnstileConfigured:
        activeByKey.has('TURNSTILE_SITE_KEY') && activeByKey.has('TURNSTILE_SECRET_KEY'),
    },
    groups,
    quickUrls: {
      sseStreamTest: `${origin}/api/realtime/events?channel=display:cek-koneksi`,
      authDiagnostics: `${origin}/api/auth/diagnostics`,
      healthEndpoint: `${origin}/api/health`,
    },
  };
}
