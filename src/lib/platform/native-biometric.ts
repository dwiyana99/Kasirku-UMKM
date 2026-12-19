/**
 * KasirAkun UMKM — Android Native Biometric (Fingerprint / BiometricPrompt) Helper
 *
 * Uses `@capgo/capacitor-native-biometric` (v7) at runtime inside Capacitor Android APKs
 * and Play Store AAB builds without adding native plugin imports to web bundles.
 *
 * Security model:
 * - Only the server-issued HMAC Bearer session token is stored inside the hardware-backed
 *   Android Keystore (via `NativeBiometric.setCredentials`). Raw passwords are NEVER stored.
 * - `localStorage` holds ONLY non-sensitive UI metadata (label, email, role, enabledAt)
 *   so the login screen knows whether to display the enrolled account hint.
 * - Every biometric unlock still verifies the token against the live backend before entering
 *   the app; expired or revoked tokens automatically delete the stale keystore entry.
 */

import { isNativeCapacitorPlatform } from './mobile-fetch-bridge.ts';

export const NATIVE_BIOMETRIC_KEYSTORE_SERVER = 'id.kasirakun.umkm.session';
export const NATIVE_BIOMETRIC_META_KEY = 'kasirakun_native_biometric_meta_v1';

export type NativeBiometricRole = 'MASTER_ADMIN' | 'CUSTOMER' | 'STAFF';

export interface NativeBiometricMeta {
  enabled: boolean;
  email: string;
  fullName: string;
  role: NativeBiometricRole;
  deviceLabel: string;
  enabledAt: string;
}

export interface NativeBiometricStatus {
  supported: boolean;
  enrolled: boolean;
  reason?: string;
  meta: NativeBiometricMeta | null;
}

interface NativeBiometricPluginLike {
  isAvailable?: () => Promise<{ isAvailable?: boolean; biometryType?: number; errorCode?: number }>;
  verifyIdentity?: (options?: {
    reason?: string;
    title?: string;
    subtitle?: string;
    description?: string;
    useFallback?: boolean;
    maxAttempts?: number;
  }) => Promise<void>;
  setCredentials?: (options: {
    server: string;
    username: string;
    password: string;
  }) => Promise<void>;
  getCredentials?: (options: {
    server: string;
  }) => Promise<{ username?: string; password?: string }>;
  deleteCredentials?: (options: { server: string }) => Promise<void>;
}

function getNativeBiometricPlugin(): NativeBiometricPluginLike | null {
  if (typeof window === 'undefined') return null;
  const cap = (
    window as unknown as {
      Capacitor?: { Plugins?: { NativeBiometric?: NativeBiometricPluginLike } };
    }
  ).Capacitor;
  const plugin = cap?.Plugins?.NativeBiometric;
  return plugin && typeof plugin === 'object' ? plugin : null;
}

function getStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function readNativeBiometricMeta(storage?: Storage | null): NativeBiometricMeta | null {
  const store = storage ?? getStorage();
  if (!store) return null;
  try {
    const raw = store.getItem(NATIVE_BIOMETRIC_META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<NativeBiometricMeta> | null;
    if (
      !parsed ||
      parsed.enabled !== true ||
      typeof parsed.email !== 'string' ||
      !parsed.email.trim() ||
      (parsed.role !== 'MASTER_ADMIN' && parsed.role !== 'CUSTOMER' && parsed.role !== 'STAFF')
    ) {
      return null;
    }
    return {
      enabled: true,
      email: parsed.email.trim().toLowerCase(),
      fullName: typeof parsed.fullName === 'string' && parsed.fullName.trim() ? parsed.fullName.trim() : parsed.email.trim(),
      role: parsed.role,
      deviceLabel:
        typeof parsed.deviceLabel === 'string' && parsed.deviceLabel.trim()
          ? parsed.deviceLabel.trim().slice(0, 80)
          : 'HP Android Ini',
      enabledAt: typeof parsed.enabledAt === 'string' ? parsed.enabledAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function writeNativeBiometricMeta(
  meta: NativeBiometricMeta,
  storage?: Storage | null,
): void {
  const store = storage ?? getStorage();
  if (!store) return;
  try {
    const sanitized: NativeBiometricMeta = {
      enabled: true,
      email: meta.email.trim().toLowerCase(),
      fullName: meta.fullName.trim() || meta.email.trim(),
      role: meta.role,
      deviceLabel: meta.deviceLabel.replace(/[<>]/g, '').trim().slice(0, 80) || 'HP Android Ini',
      enabledAt: meta.enabledAt || new Date().toISOString(),
    };
    store.setItem(NATIVE_BIOMETRIC_META_KEY, JSON.stringify(sanitized));
  } catch {
    // ignore storage quota errors
  }
}

export function removeNativeBiometricMeta(storage?: Storage | null): void {
  const store = storage ?? getStorage();
  if (!store) return;
  try {
    store.removeItem(NATIVE_BIOMETRIC_META_KEY);
  } catch {
    // ignore
  }
}

export function translateNativeBiometricError(err: unknown, mode: 'ENABLE' | 'UNLOCK'): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  const lower = raw.toLowerCase();

  if (
    lower.includes('cancel') ||
    lower.includes('user canceled') ||
    lower.includes('dismissed') ||
    lower.includes('negative button')
  ) {
    return mode === 'ENABLE'
      ? 'Aktivasi sidik jari dibatalkan.'
      : 'Verifikasi sidik jari dibatalkan.';
  }
  if (lower.includes('lockout') || lower.includes('too many attempts')) {
    return 'Terlalu banyak percobaan gagal. Coba lagi sebentar atau masuk dengan kata sandi.';
  }
  if (lower.includes('not enrolled') || lower.includes('no biometric') || lower.includes('none enrolled')) {
    return 'Belum ada sidik jari yang terdaftar di Pengaturan HP Anda.';
  }
  if (lower.includes('no hardware') || lower.includes('unavailable')) {
    return 'Perangkat ini belum memiliki sensor sidik jari yang aktif.';
  }
  return mode === 'ENABLE'
    ? 'Gagal mengaktifkan sidik jari di perangkat ini.'
    : 'Gagal membuka sesi dengan sidik jari. Silakan masuk dengan kata sandi atau Google.';
}

export async function detectNativeBiometricStatus(): Promise<NativeBiometricStatus> {
  if (!isNativeCapacitorPlatform()) {
    return { supported: false, enrolled: false, meta: null };
  }
  const meta = readNativeBiometricMeta();
  const plugin = getNativeBiometricPlugin();
  if (!plugin || typeof plugin.isAvailable !== 'function') {
    return {
      supported: false,
      enrolled: false,
      meta: null,
      reason: 'Fitur sidik jari native membutuhkan APK versi terbaru yang sudah mendukung sensor biometrik.',
    };
  }

  try {
    const avail = await plugin.isAvailable();
    if (!avail?.isAvailable) {
      return {
        supported: false,
        enrolled: false,
        meta: null,
        reason: 'Sensor sidik jari tidak tersedia atau belum diaktifkan di Pengaturan HP Anda.',
      };
    }
    return {
      supported: true,
      enrolled: Boolean(meta),
      meta,
    };
  } catch {
    return {
      supported: false,
      enrolled: false,
      meta: null,
      reason: 'Sensor sidik jari perangkat tidak dapat diakses saat ini.',
    };
  }
}

export async function enableNativeBiometricUnlock(params: {
  token: string;
  email: string;
  fullName: string;
  role: NativeBiometricRole;
  deviceLabel?: string;
}): Promise<{ ok: boolean; meta?: NativeBiometricMeta; error?: string }> {
  const plugin = getNativeBiometricPlugin();
  if (
    !plugin ||
    typeof plugin.isAvailable !== 'function' ||
    typeof plugin.verifyIdentity !== 'function' ||
    typeof plugin.setCredentials !== 'function'
  ) {
    return {
      ok: false,
      error: 'Plugin sidik jari Android belum tersedia di build APK ini.',
    };
  }

  const emailClean = params.email.trim().toLowerCase();
  if (!params.token.trim() || !emailClean) {
    return { ok: false, error: 'Sesi aktif tidak valid untuk mengaktifkan sidik jari.' };
  }

  try {
    const avail = await plugin.isAvailable();
    if (!avail?.isAvailable) {
      return {
        ok: false,
        error: 'Pastikan sidik jari atau kunci layar sudah aktif di Pengaturan HP Android Anda.',
      };
    }

    await plugin.verifyIdentity({
      title: 'Aktifkan Sidik Jari',
      subtitle: 'KasirAkun UMKM',
      description: `Konfirmasi sidik jari untuk akun ${emailClean}`,
      reason: 'Aktifkan akses cepat dengan sidik jari di perangkat ini',
      useFallback: true,
      maxAttempts: 3,
    });

    await plugin.setCredentials({
      server: NATIVE_BIOMETRIC_KEYSTORE_SERVER,
      username: emailClean,
      password: params.token,
    });

    const meta: NativeBiometricMeta = {
      enabled: true,
      email: emailClean,
      fullName: params.fullName.trim() || emailClean,
      role: params.role,
      deviceLabel: params.deviceLabel?.trim() || 'HP Android Ini',
      enabledAt: new Date().toISOString(),
    };
    writeNativeBiometricMeta(meta);
    return { ok: true, meta };
  } catch (err) {
    return {
      ok: false,
      error: translateNativeBiometricError(err, 'ENABLE'),
    };
  }
}

export async function unlockNativeBiometricSession(): Promise<{
  ok: boolean;
  token?: string;
  meta?: NativeBiometricMeta;
  error?: string;
}> {
  const plugin = getNativeBiometricPlugin();
  if (
    !plugin ||
    typeof plugin.isAvailable !== 'function' ||
    typeof plugin.verifyIdentity !== 'function' ||
    typeof plugin.getCredentials !== 'function'
  ) {
    return {
      ok: false,
      error: 'Plugin sidik jari Android belum tersedia di build APK ini.',
    };
  }

  const meta = readNativeBiometricMeta();
  if (!meta) {
    return {
      ok: false,
      error: 'Sidik jari belum diaktifkan di HP ini. Masuk dulu pakai Username/Password atau Google, lalu aktifkan Sidik Jari di menu Akun.',
    };
  }

  try {
    const avail = await plugin.isAvailable();
    if (!avail?.isAvailable) {
      return {
        ok: false,
        error: 'Sensor sidik jari tidak aktif di HP ini. Masuk dengan Username/Password atau Google.',
      };
    }

    await plugin.verifyIdentity({
      title: 'Masuk ke KasirAkun UMKM',
      subtitle: meta.email,
      description: 'Tempelkan sidik jari untuk membuka akun Anda',
      reason: 'Verifikasi identitas untuk masuk ke KasirAkun UMKM',
      useFallback: true,
      maxAttempts: 3,
    });

    const creds = await plugin.getCredentials({
      server: NATIVE_BIOMETRIC_KEYSTORE_SERVER,
    });
    const token = creds?.password?.trim();
    if (!token) {
      removeNativeBiometricMeta();
      return {
        ok: false,
        error: 'Data sesi sidik jari tidak ditemukan. Silakan masuk ulang pakai kata sandi atau Google.',
      };
    }

    return { ok: true, token, meta };
  } catch (err) {
    return {
      ok: false,
      error: translateNativeBiometricError(err, 'UNLOCK'),
    };
  }
}

export async function clearNativeBiometricUnlock(): Promise<void> {
  removeNativeBiometricMeta();
  const plugin = getNativeBiometricPlugin();
  if (plugin && typeof plugin.deleteCredentials === 'function') {
    try {
      await plugin.deleteCredentials({ server: NATIVE_BIOMETRIC_KEYSTORE_SERVER });
    } catch {
      // Ignore if keystore entry was already removed
    }
  }
}
