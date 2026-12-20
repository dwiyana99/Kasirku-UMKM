/**
 * Pure domain logic for 7-day Demo Trial registration, username/email availability
 * checking, Google/Password account rules, and expiry gating.
 * Decoupled from Express & React so it can be unit-tested deterministically.
 */

import type { ManagedCustomerAccount, MasterAdminAccountSummary } from '../../types/domain.ts';

export const DEMO_TRIAL_DAYS = 7;

export const RESERVED_DEMO_USERNAMES = new Set([
  'admin',
  'administrator',
  'master',
  'masteradmin',
  'superadmin',
  'root',
  'system',
  'support',
  'kasirakun',
  'official',
  'billing',
  'owner',
  'demo',
  'api',
  'login',
  'register',
  'settings',
]);

export function normalizeDemoUsername(raw: string): string {
  return raw.trim().toLowerCase().replace(/^@+/, '');
}

export function validateDemoUsername(raw: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const normalized = normalizeDemoUsername(raw);
  if (!normalized) {
    return { valid: false, normalized, error: 'Username wajib diisi.' };
  }
  if (normalized.length < 3 || normalized.length > 30) {
    return {
      valid: false,
      normalized,
      error: 'Username harus terdiri dari 3 hingga 30 karakter.',
    };
  }
  if (!/^[a-z0-9][a-z0-9._-]{2,29}$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Username hanya boleh huruf kecil, angka, titik, strip, atau garis bawah tanpa spasi.',
    };
  }
  if (RESERVED_DEMO_USERNAMES.has(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Username ini dicadangkan oleh sistem. Gunakan username lain.',
    };
  }
  return { valid: true, normalized };
}

export function deriveDefaultUsernameFromEmail(
  email: string,
  isTaken: (candidate: string) => boolean,
): string {
  const local = email.trim().toLowerCase().split('@')[0] || 'pengguna';
  const cleaned = local.replace(/[^a-z0-9._-]/g, '').replace(/^[^a-z0-9]+/, '');
  const base = (cleaned.length >= 3 ? cleaned : `user${cleaned || 'demo'}`).slice(0, 24);
  if (!RESERVED_DEMO_USERNAMES.has(base) && !isTaken(base)) {
    return base;
  }
  for (let i = 2; i <= 999; i++) {
    const candidate = `${base.slice(0, 26)}${i}`;
    if (!RESERVED_DEMO_USERNAMES.has(candidate) && !isTaken(candidate)) {
      return candidate;
    }
  }
  return `demo_${Date.now().toString(36).slice(-6)}`;
}

export type EmailAvailabilityStatus =
  | 'EMPTY'
  | 'INVALID'
  | 'AVAILABLE'
  | 'MASTER_EXISTS'
  | 'REAL_EXISTS'
  | 'DEMO_ACTIVE'
  | 'DEMO_EXPIRED';

export type UsernameAvailabilityStatus = 'EMPTY' | 'INVALID' | 'AVAILABLE' | 'TAKEN';

export interface AvailabilityEvaluation {
  usernameStatus: UsernameAvailabilityStatus;
  usernameAvailable: boolean;
  usernameMessage: string;
  emailStatus: EmailAvailabilityStatus;
  emailAvailable: boolean;
  emailMessage: string;
  canRegister: boolean;
  suggestLogin: boolean;
  suggestBuyPlan: boolean;
  expiresAt?: string | null;
}

export interface EvaluateAvailabilityInput {
  username?: string;
  email?: string;
  nowMs?: number;
  findMasterByEmail: (emailNorm: string) => Pick<MasterAdminAccountSummary, 'id' | 'email'> | null;
  findCustomerByEmail: (
    emailNorm: string,
  ) => Pick<ManagedCustomerAccount, 'id' | 'email' | 'accountScope' | 'isDemoAccount' | 'demoExpiresAt'> | null;
  isUsernameTaken: (usernameNorm: string) => boolean;
  hasPostgresUserByEmail?: boolean;
}

export function evaluateAccountAvailability(
  input: EvaluateAvailabilityInput,
): AvailabilityEvaluation {
  const nowMs = input.nowMs ?? Date.now();
  const rawUsername = (input.username ?? '').trim();
  const rawEmail = (input.email ?? '').trim().toLowerCase();

  let usernameStatus: UsernameAvailabilityStatus = 'EMPTY';
  let usernameAvailable = true;
  let usernameMessage = '';

  if (rawUsername) {
    const check = validateDemoUsername(rawUsername);
    if (!check.valid) {
      usernameStatus = 'INVALID';
      usernameAvailable = false;
      usernameMessage = check.error || 'Format username tidak valid.';
    } else if (input.isUsernameTaken(check.normalized)) {
      usernameStatus = 'TAKEN';
      usernameAvailable = false;
      usernameMessage = `Username @${check.normalized} sudah digunakan. Silakan pilih username lain atau masuk melalui Login.`;
    } else {
      usernameStatus = 'AVAILABLE';
      usernameAvailable = true;
      usernameMessage = `Username @${check.normalized} tersedia.`;
    }
  }

  let emailStatus: EmailAvailabilityStatus = 'EMPTY';
  let emailAvailable = true;
  let emailMessage = '';
  let suggestLogin = false;
  let suggestBuyPlan = false;
  let expiresAt: string | null = null;

  if (rawEmail) {
    const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail);
    if (!validEmail) {
      emailStatus = 'INVALID';
      emailAvailable = false;
      emailMessage = 'Format email belum valid.';
    } else if (input.findMasterByEmail(rawEmail)) {
      emailStatus = 'MASTER_EXISTS';
      emailAvailable = false;
      suggestLogin = true;
      emailMessage = 'Email ini terdaftar sebagai akun Master Admin. Masuk langsung melalui halaman Login.';
    } else {
      const cust = input.findCustomerByEmail(rawEmail);
      if (cust) {
        const isDemo = cust.accountScope === 'DEMO' || Boolean(cust.isDemoAccount);
        if (!isDemo) {
          emailStatus = 'REAL_EXISTS';
          emailAvailable = false;
          suggestLogin = true;
          emailMessage = 'Email ini sudah terdaftar sebagai akun usaha aktif. Silakan masuk melalui Login.';
        } else {
          expiresAt = cust.demoExpiresAt ?? null;
          const expired = Boolean(expiresAt && Date.parse(expiresAt) <= nowMs);
          if (expired) {
            emailStatus = 'DEMO_EXPIRED';
            emailAvailable = false;
            suggestBuyPlan = true;
            emailMessage =
              'Masa uji coba 7 hari untuk email ini sudah habis. Silakan pilih dan beli paket langganan.';
          } else {
            emailStatus = 'DEMO_ACTIVE';
            emailAvailable = false;
            suggestLogin = true;
            emailMessage =
              'Email ini sudah memiliki akun demo aktif. Silakan Login (Google / Username) atau gunakan Lupa Kata Sandi.';
          }
        }
      } else if (input.hasPostgresUserByEmail) {
        emailStatus = 'REAL_EXISTS';
        emailAvailable = false;
        suggestLogin = true;
        emailMessage = 'Email ini sudah terdaftar di database. Silakan masuk melalui halaman Login.';
      } else {
        emailStatus = 'AVAILABLE';
        emailAvailable = true;
        emailMessage = 'Email tersedia untuk akun uji coba 7 hari.';
      }
    }
  }

  const canRegister =
    (usernameStatus === 'EMPTY' || usernameAvailable) &&
    (emailStatus === 'EMPTY' || emailAvailable) &&
    !(usernameStatus === 'EMPTY' && emailStatus === 'EMPTY');

  return {
    usernameStatus,
    usernameAvailable,
    usernameMessage,
    emailStatus,
    emailAvailable,
    emailMessage,
    canRegister,
    suggestLogin: suggestLogin || usernameStatus === 'TAKEN',
    suggestBuyPlan,
    expiresAt,
  };
}

export function isDemoTrialExpired(
  customer: Pick<ManagedCustomerAccount, 'accountScope' | 'isDemoAccount' | 'demoExpiresAt'> | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  if (!customer) return false;
  const isDemo = customer.accountScope === 'DEMO' || Boolean(customer.isDemoAccount);
  if (!isDemo || !customer.demoExpiresAt) return false;
  const expMs = Date.parse(customer.demoExpiresAt);
  return Number.isFinite(expMs) && expMs <= nowMs;
}

export function computeNewTrialExpiryIso(
  durationDays: number = DEMO_TRIAL_DAYS,
  baseNowMs: number = Date.now(),
): string {
  const safeDays = Math.max(1, Math.min(30, Math.round(durationDays)));
  return new Date(baseNowMs + safeDays * 24 * 60 * 60 * 1000).toISOString();
}
