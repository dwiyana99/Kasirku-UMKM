/**
 * KasirAkun UMKM — Browser WebAuthn / Passkey Client Helper
 * Wraps `@simplewebauthn/browser` with clean Indonesian error messages and capability detection.
 */

import {
  browserSupportsWebAuthn,
  platformAuthenticatorIsAvailable,
  startAuthentication,
  startRegistration,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser';
import type {
  AccountScope,
  ManagedCustomerAccount,
  StaffAccount,
  TenantWorkspaceData,
} from '../../types/domain.ts';
import type { PasskeyLoginTab, PublicPasskeySummary } from './passkey-service.ts';

export interface PasskeyCapability {
  supported: boolean;
  platformAuthenticator: boolean;
  isCrossOriginIframe: boolean;
  reason?: string;
}

export async function detectPasskeyCapability(): Promise<PasskeyCapability> {
  if (typeof window === 'undefined') {
    return { supported: false, platformAuthenticator: false, isCrossOriginIframe: false };
  }

  let isCrossOriginIframe = false;
  try {
    isCrossOriginIframe = window.self !== window.top && window.top?.location.origin !== window.location.origin;
  } catch {
    // Accessing window.top.location throws SecurityError when embedded cross-origin
    isCrossOriginIframe = true;
  }

  const supported = browserSupportsWebAuthn();
  if (!supported) {
    return {
      supported: false,
      platformAuthenticator: false,
      isCrossOriginIframe,
      reason: 'Browser atau perangkat ini belum mendukung WebAuthn / Passkey.',
    };
  }

  let platformAuthenticator = false;
  try {
    platformAuthenticator = await platformAuthenticatorIsAvailable();
  } catch {
    platformAuthenticator = false;
  }

  return {
    supported: true,
    platformAuthenticator,
    isCrossOriginIframe,
  };
}

export function translateWebAuthnError(err: unknown, mode: 'REGISTER' | 'LOGIN'): string {
  const name = err instanceof Error ? err.name : '';
  const msg = err instanceof Error ? err.message : '';
  const lower = msg.toLowerCase();

  if (name === 'NotAllowedError' || lower.includes('timed out') || lower.includes('not allowed')) {
    return mode === 'REGISTER'
      ? 'Pendaftaran sidik jari / Passkey dibatalkan atau waktu konfirmasi habis.'
      : 'Verifikasi sidik jari / Passkey dibatalkan atau tidak ditemukan di perangkat ini.';
  }
  if (name === 'InvalidStateError') {
    return 'Perangkat ini sudah pernah didaftarkan dengan Passkey untuk akun yang sama.';
  }
  if (
    name === 'SecurityError' ||
    lower.includes('publickey-credentials') ||
    lower.includes('iframe') ||
    lower.includes('relying party')
  ) {
    return 'Browser memblokir Passkey di jendela embed (iframe). Buka aplikasi di tab penuh atau PWA yang terpasang untuk memakai sidik jari.';
  }
  if (name === 'AbortError') {
    return 'Proses Passkey dibatalkan.';
  }
  if (msg && !lower.includes('failed to fetch')) {
    return msg;
  }
  return mode === 'REGISTER'
    ? 'Gagal mendaftarkan Passkey di perangkat ini.'
    : 'Gagal masuk dengan Passkey. Gunakan Google atau kata sandi Anda.';
}

export async function fetchMyPasskeys(
  token: string,
): Promise<{
  ok: boolean;
  passkeys: PublicPasskeySummary[];
  allowPasskeyLogin: boolean;
  storageMode: 'POSTGRES_SYNCED' | 'LOCAL_ONLY';
  error?: string;
}> {
  try {
    const res = await fetch('/api/auth/passkey/list', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    const data = (await res.json().catch(() => ({}))) as {
      passkeys?: PublicPasskeySummary[];
      allowPasskeyLogin?: boolean;
      storageMode?: 'POSTGRES_SYNCED' | 'LOCAL_ONLY';
      error?: string;
    };
    if (!res.ok) {
      return {
        ok: false,
        passkeys: [],
        allowPasskeyLogin: true,
        storageMode: 'LOCAL_ONLY',
        error: data.error || 'Gagal memuat daftar Passkey.',
      };
    }
    return {
      ok: true,
      passkeys: Array.isArray(data.passkeys) ? data.passkeys : [],
      allowPasskeyLogin: data.allowPasskeyLogin !== false,
      storageMode: data.storageMode === 'POSTGRES_SYNCED' ? 'POSTGRES_SYNCED' : 'LOCAL_ONLY',
    };
  } catch {
    return {
      ok: false,
      passkeys: [],
      allowPasskeyLogin: true,
      storageMode: 'LOCAL_ONLY',
      error: 'Tidak dapat terhubung ke server untuk memuat Passkey.',
    };
  }
}

export async function registerCurrentDevicePasskey(
  token: string,
  deviceLabel?: string,
): Promise<{
  ok: boolean;
  passkey?: PublicPasskeySummary;
  passkeys?: PublicPasskeySummary[];
  error?: string;
}> {
  if (!browserSupportsWebAuthn()) {
    return {
      ok: false,
      error: 'Browser ini belum mendukung Passkey / sidik jari WebAuthn.',
    };
  }

  try {
    const optRes = await fetch('/api/auth/passkey/register/options', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({}),
    });
    const optData = (await optRes.json().catch(() => ({}))) as {
      challengeId?: string;
      options?: PublicKeyCredentialCreationOptionsJSON;
      error?: string;
    };
    if (!optRes.ok || !optData.challengeId || !optData.options) {
      return {
        ok: false,
        error: optData.error || 'Gagal memulai pendaftaran Passkey di server.',
      };
    }

    const attestation = await startRegistration({ optionsJSON: optData.options });

    const verifyRes = await fetch('/api/auth/passkey/register/verify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        challengeId: optData.challengeId,
        response: attestation,
        deviceLabel: deviceLabel?.trim() || undefined,
      }),
    });
    const verifyData = (await verifyRes.json().catch(() => ({}))) as {
      ok?: boolean;
      passkey?: PublicPasskeySummary;
      passkeys?: PublicPasskeySummary[];
      error?: string;
    };
    if (!verifyRes.ok || !verifyData.ok) {
      return {
        ok: false,
        error: verifyData.error || 'Verifikasi Passkey ditolak oleh server.',
      };
    }

    return {
      ok: true,
      passkey: verifyData.passkey,
      passkeys: verifyData.passkeys ?? [],
    };
  } catch (err) {
    return {
      ok: false,
      error: translateWebAuthnError(err, 'REGISTER'),
    };
  }
}

export async function revokeMyPasskey(
  token: string,
  credentialId: string,
): Promise<{ ok: boolean; passkeys?: PublicPasskeySummary[]; error?: string }> {
  try {
    const res = await fetch(`/api/auth/passkey/${encodeURIComponent(credentialId)}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      passkeys?: PublicPasskeySummary[];
      error?: string;
    };
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || 'Gagal menghapus Passkey.' };
    }
    return { ok: true, passkeys: data.passkeys ?? [] };
  } catch {
    return { ok: false, error: 'Gagal menghubungi server untuk mencabut Passkey.' };
  }
}

export interface PasskeyLoginServerPayload {
  authenticated?: boolean;
  role?: 'MASTER_ADMIN' | 'CUSTOMER' | 'STAFF';
  accountScope?: AccountScope;
  email?: string;
  username?: string;
  fullName?: string;
  phone?: string;
  idleTimeoutMinutes?: number;
  token?: string;
  customers?: ManagedCustomerAccount[];
  customer?: ManagedCustomerAccount;
  staff?: StaffAccount;
  ownerAccount?: ManagedCustomerAccount | null;
  workspaces?: TenantWorkspaceData[];
  error?: string;
}

export async function authenticateWithPasskey(params?: {
  targetTab?: PasskeyLoginTab;
  identifier?: string;
}): Promise<{ ok: boolean; data?: PasskeyLoginServerPayload; error?: string }> {
  if (!browserSupportsWebAuthn()) {
    return {
      ok: false,
      error: 'Browser atau perangkat ini belum mendukung login Passkey / sidik jari.',
    };
  }

  try {
    const optRes = await fetch('/api/auth/passkey/login/options', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...(params?.targetTab ? { targetTab: params.targetTab } : {}),
        identifier: params?.identifier?.trim() || undefined,
      }),
    });
    const optData = (await optRes.json().catch(() => ({}))) as {
      challengeId?: string;
      options?: PublicKeyCredentialRequestOptionsJSON;
      error?: string;
    };
    if (!optRes.ok || !optData.challengeId || !optData.options) {
      return {
        ok: false,
        error: optData.error || 'Gagal menyiapkan verifikasi Passkey di server.',
      };
    }

    const assertion = await startAuthentication({ optionsJSON: optData.options });

    const verifyRes = await fetch('/api/auth/passkey/login/verify', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        challengeId: optData.challengeId,
        ...(params?.targetTab ? { targetTab: params.targetTab } : {}),
        response: assertion,
      }),
    });
    const data = (await verifyRes.json().catch(() => ({}))) as PasskeyLoginServerPayload;
    if (!verifyRes.ok || !data.authenticated || !data.token) {
      return {
        ok: false,
        error: data.error || 'Verifikasi Passkey gagal. Silakan coba lagi.',
      };
    }

    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: translateWebAuthnError(err, 'LOGIN'),
    };
  }
}

export interface MasterPasskeyRecord extends PublicPasskeySummary {
  principalId: string;
  principalRole: 'MASTER_ADMIN' | 'CUSTOMER' | 'STAFF';
  accountScope: AccountScope;
  email: string;
  username?: string;
  fullName: string;
  rpId: string;
  counter: number;
}

export interface MasterPasskeysResponse {
  ok: boolean;
  passkeys: MasterPasskeyRecord[];
  storageMode: 'POSTGRES_SYNCED' | 'LOCAL_ONLY';
  pgPasskeyCount: number | null;
  deletedCount?: number;
  message?: string;
  error?: string;
}

export async function fetchMasterPasskeys(token: string): Promise<MasterPasskeysResponse> {
  try {
    const res = await fetch('/api/master/passkeys', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    const data = (await res.json().catch(() => ({}))) as Partial<MasterPasskeysResponse>;
    if (!res.ok) {
      return {
        ok: false,
        passkeys: [],
        storageMode: 'LOCAL_ONLY',
        pgPasskeyCount: null,
        error: data.error || 'Gagal memuat daftar Passkey perangkat.',
      };
    }
    return {
      ok: true,
      passkeys: Array.isArray(data.passkeys) ? data.passkeys : [],
      storageMode: data.storageMode === 'POSTGRES_SYNCED' ? 'POSTGRES_SYNCED' : 'LOCAL_ONLY',
      pgPasskeyCount: typeof data.pgPasskeyCount === 'number' ? data.pgPasskeyCount : null,
    };
  } catch {
    return {
      ok: false,
      passkeys: [],
      storageMode: 'LOCAL_ONLY',
      pgPasskeyCount: null,
      error: 'Gagal terhubung ke server untuk memuat Passkey.',
    };
  }
}

export async function bulkDeleteMasterPasskeys(
  token: string,
  payload: { credentialIds?: string[]; scope?: 'DEMO' | 'SIMULATION' | 'REAL' | 'MASTER' },
): Promise<MasterPasskeysResponse> {
  try {
    const res = await fetch('/api/master/passkeys/bulk-delete', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as Partial<MasterPasskeysResponse>;
    if (!res.ok) {
      return {
        ok: false,
        passkeys: [],
        storageMode: 'LOCAL_ONLY',
        pgPasskeyCount: null,
        error: data.error || 'Gagal menghapus Passkey secara massal.',
      };
    }
    return {
      ok: true,
      passkeys: Array.isArray(data.passkeys) ? data.passkeys : [],
      storageMode: data.storageMode === 'POSTGRES_SYNCED' ? 'POSTGRES_SYNCED' : 'LOCAL_ONLY',
      pgPasskeyCount: typeof data.pgPasskeyCount === 'number' ? data.pgPasskeyCount : null,
      deletedCount: data.deletedCount ?? 0,
      message: data.message,
    };
  } catch {
    return {
      ok: false,
      passkeys: [],
      storageMode: 'LOCAL_ONLY',
      pgPasskeyCount: null,
      error: 'Gagal menghubungi server saat menghapus Passkey.',
    };
  }
}

