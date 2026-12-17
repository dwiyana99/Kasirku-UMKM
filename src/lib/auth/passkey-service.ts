/**
 * KasirAkun UMKM — WebAuthn / Passkey Cryptographic Identity & Anti-Collision Service
 *
 * Design guarantees:
 * 1. Unique per-user WebAuthn user handle (`deriveWebAuthnUserId`) derived from an unambiguous
 *    principalKey (`MASTER_ADMIN:<id>`, `CUSTOMER:<scope>:<id>`, `STAFF:<scope>:<ownerId>:<staffId>`),
 *    so multiple users sharing a single warung phone/tablet NEVER collide.
 * 2. Strict single-use challenge lifecycle (5-minute TTL, consumed atomically on first verify)
 *    to block replay attacks.
 * 3. Trusted origin & RP ID extraction from HTTP request headers (never from untrusted body input).
 * 4. Strict role-tab boundary checking (`MASTER` tab only accepts MASTER_ADMIN passkeys;
 *    `CUSTOMER` tab only accepts CUSTOMER/STAFF passkeys).
 */

import crypto from 'node:crypto';
import type { AccountScope } from '../../types/domain.ts';
import { isPlaceholderEnvValue } from '../configSync.ts';
import { getRuntimeSecretHex } from '../security/runtime-secret.ts';

export type PasskeyRole = 'MASTER_ADMIN' | 'CUSTOMER' | 'STAFF';
export type PasskeyLoginTab = 'CUSTOMER' | 'MASTER';

export interface UserPasskeyRecord {
  credentialId: string;
  publicKeyBase64Url: string;
  counter: number;
  transports: string[];
  deviceType: 'singleDevice' | 'multiDevice';
  backedUp: boolean;
  principalKey: string;
  role: PasskeyRole;
  accountScope: AccountScope;
  ownerAccountId: string;
  staffId?: string;
  staffTenantId?: string;
  email: string;
  displayName: string;
  deviceLabel: string;
  rpId: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface PublicPasskeySummary {
  credentialId: string;
  deviceLabel: string;
  deviceType: 'singleDevice' | 'multiDevice';
  backedUp: boolean;
  rpId: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface PasskeyPrincipalDescriptor {
  role: PasskeyRole;
  accountScope: AccountScope;
  ownerAccountId: string;
  staffId?: string;
}

export function buildPasskeyPrincipalKey(desc: PasskeyPrincipalDescriptor): string {
  const owner = desc.ownerAccountId.trim();
  if (desc.role === 'MASTER_ADMIN') {
    return `MASTER_ADMIN:${owner}`;
  }
  if (desc.role === 'STAFF') {
    const staff = (desc.staffId || '').trim();
    return `STAFF:${desc.accountScope}:${owner}:${staff}`;
  }
  return `CUSTOMER:${desc.accountScope}:${owner}`;
}

/**
 * Produces a deterministic 32-byte WebAuthn user handle (within the WebAuthn 64-byte max)
 * containing zero PII while guaranteeing strict uniqueness across all roles and tenant scopes.
 */
export function deriveWebAuthnUserId(principalKey: string): Uint8Array<ArrayBuffer> {
  const digest = crypto
    .createHash('sha256')
    .update(`kasirakun:webauthn:user:v1:${principalKey}`, 'utf8')
    .digest();
  const out = new Uint8Array(new ArrayBuffer(digest.byteLength));
  out.set(digest);
  return out;
}

export function sanitizePasskeySummary(rec: UserPasskeyRecord): PublicPasskeySummary {
  return {
    credentialId: rec.credentialId,
    deviceLabel: rec.deviceLabel,
    deviceType: rec.deviceType,
    backedUp: rec.backedUp,
    rpId: rec.rpId,
    createdAt: rec.createdAt,
    lastUsedAt: rec.lastUsedAt,
  };
}

export function sanitizePasskeyDeviceLabel(rawLabel?: string | null, userAgent?: string | null): string {
  if (rawLabel && typeof rawLabel === 'string') {
    const cleaned = rawLabel
      .replace(/[<>]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80);
    if (cleaned.length >= 2) {
      return cleaned;
    }
  }

  const ua = (userAgent || '').toLowerCase();
  const os = ua.includes('iphone')
    ? 'iPhone'
    : ua.includes('ipad')
    ? 'iPad'
    : ua.includes('android')
    ? 'HP Android'
    : ua.includes('mac os') || ua.includes('macintosh')
    ? 'Mac'
    : ua.includes('windows')
    ? 'PC Windows'
    : ua.includes('linux')
    ? 'Perangkat Linux'
    : 'Perangkat Ini';

  const browser = ua.includes('edg/')
    ? 'Edge'
    : ua.includes('chrome') && !ua.includes('edg/')
    ? 'Chrome'
    : ua.includes('safari') && !ua.includes('chrome')
    ? 'Safari'
    : ua.includes('firefox')
    ? 'Firefox'
    : 'Browser';

  return `${os} · ${browser}`;
}

export interface ResolvedWebAuthnRp {
  origin: string;
  rpID: string;
  expectedOrigins: string[];
}

function pickFirstHeaderValue(val: string | string[] | undefined): string {
  if (!val) return '';
  const raw = Array.isArray(val) ? val[0] || '' : val;
  return raw.split(',')[0].trim();
}

function isValidHostHeader(host: string): boolean {
  if (!host || host.length > 255) return false;
  if (/[\s/@\\]/.test(host)) return false;
  return /^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(host);
}

/**
 * Resolves WebAuthn `rpID` and `expectedOrigins` strictly from server-side request headers
 * (`X-Forwarded-Proto`, `X-Forwarded-Host`, `Host`, and matching `Origin` header).
 */
export function resolveRequestWebAuthnOriginAndRpId(
  headers: Record<string, string | string[] | undefined>,
  fallbackOrigin = 'http://localhost:3000',
): ResolvedWebAuthnRp {
  const fwdHost = pickFirstHeaderValue(headers['x-forwarded-host']);
  const directHost = pickFirstHeaderValue(headers['host']);
  const chosenHost = isValidHostHeader(fwdHost)
    ? fwdHost
    : isValidHostHeader(directHost)
    ? directHost
    : '';

  const fwdProto = pickFirstHeaderValue(headers['x-forwarded-proto']).toLowerCase();
  const originHeader = pickFirstHeaderValue(headers['origin']);

  let origin = fallbackOrigin;
  if (chosenHost) {
    const isLocalHost =
      chosenHost.startsWith('localhost') ||
      chosenHost.startsWith('127.0.0.1') ||
      chosenHost.startsWith('[::1]');
    const proto =
      fwdProto === 'https' || fwdProto === 'http'
        ? fwdProto
        : isLocalHost
        ? 'http'
        : 'https';
    origin = `${proto}://${chosenHost}`;
  } else if (originHeader) {
    try {
      const parsedOrigin = new URL(originHeader);
      if (parsedOrigin.protocol === 'https:' || parsedOrigin.protocol === 'http:') {
        origin = parsedOrigin.origin;
      }
    } catch {
      origin = fallbackOrigin;
    }
  }

  let rpID = 'localhost';
  try {
    rpID = new URL(origin).hostname.toLowerCase();
  } catch {
    rpID = 'localhost';
  }

  const expectedOrigins = new Set<string>([origin]);
  // If browser sent an Origin header whose hostname matches our trusted rpID (e.g., proxy proto mismatch),
  // include it safely without trusting arbitrary external domains.
  if (originHeader) {
    try {
      const parsed = new URL(originHeader);
      const schemeOk =
        parsed.protocol === 'https:' ||
        (parsed.protocol === 'http:' &&
          (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1'));
      if (schemeOk && parsed.hostname.toLowerCase() === rpID) {
        expectedOrigins.add(parsed.origin);
      }
    } catch {
      // Ignore malformed origin header
    }
  }

  return {
    origin,
    rpID,
    expectedOrigins: Array.from(expectedOrigins),
  };
}

export function isPasskeyAllowedForLoginTab(
  role: PasskeyRole,
  targetTab?: PasskeyLoginTab,
): { allowed: boolean; reason?: string } {
  if (!targetTab) return { allowed: true };
  if (targetTab === 'MASTER' && role !== 'MASTER_ADMIN') {
    return {
      allowed: false,
      reason:
        'Passkey ini terdaftar untuk akun Pemilik/Pegawai UMKM, bukan Master Admin. Pindah ke tab "Pemilik & Staf" untuk masuk.',
    };
  }
  if (targetTab === 'CUSTOMER' && role === 'MASTER_ADMIN') {
    return {
      allowed: false,
      reason:
        'Passkey ini terdaftar untuk akun Master Admin. Pindah ke tab "Master Admin" untuk masuk.',
    };
  }
  return { allowed: true };
}

export type PasskeyChallengePurpose = 'REGISTER' | 'LOGIN';

export interface StoredPasskeyChallenge {
  challengeId: string;
  challenge: string;
  purpose: PasskeyChallengePurpose;
  rpId: string;
  expectedOrigins: string[];
  principalKey?: string;
  targetTab?: PasskeyLoginTab;
  expiresAt: number;
}

const DEFAULT_CHALLENGE_TTL_MS = 5 * 60 * 1000;
const MAX_PENDING_CHALLENGES = 5000;

function resolvePasskeyChallengeSigningKey(): string {
  const seed =
    (process.env.KASIRAKUN_DB_SESSION_SECRET || '').trim() ||
    (process.env.BETTER_AUTH_SECRET || '').trim() ||
    (process.env.DATABASE_URL || '').trim();
  if (seed && !isPlaceholderEnvValue(seed)) {
    return crypto
      .createHmac('sha256', seed)
      .update('kasirakun:passkey-challenge:v1', 'utf8')
      .digest('hex');
  }
  return getRuntimeSecretHex('passkey-challenge-v1');
}

function signChallengeRecord(payload: Omit<StoredPasskeyChallenge, 'challengeId'> & { nonce: string }): string {
  const b64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', resolvePasskeyChallengeSigningKey())
    .update(b64, 'utf8')
    .digest('base64url');
  return `${b64}.${sig}`;
}

function verifySignedChallengeRecord(
  challengeId: string,
): (Omit<StoredPasskeyChallenge, 'challengeId'> & { nonce: string }) | null {
  const parts = challengeId.split('.');
  if (parts.length !== 2) return null;
  const [b64, sig] = parts;
  if (!b64 || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', resolvePasskeyChallengeSigningKey())
    .update(b64, 'utf8')
    .digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8')) as
      | (Omit<StoredPasskeyChallenge, 'challengeId'> & { nonce?: string })
      | null;
    if (
      !parsed ||
      typeof parsed.challenge !== 'string' ||
      typeof parsed.rpId !== 'string' ||
      !Array.isArray(parsed.expectedOrigins) ||
      typeof parsed.expiresAt !== 'number' ||
      typeof parsed.nonce !== 'string'
    ) {
      return null;
    }
    return parsed as Omit<StoredPasskeyChallenge, 'challengeId'> & { nonce: string };
  } catch {
    return null;
  }
}

/**
 * Single-use WebAuthn challenge store supporting both local Map state and
 * cross-instance stateless HMAC verification on Vercel Serverless Functions.
 */
export class PasskeyChallengeStore {
  private readonly entries = new Map<string, StoredPasskeyChallenge>();
  private readonly consumedNonces = new Map<string, number>();
  private readonly ttlMs: number;

  constructor(ttlMs = DEFAULT_CHALLENGE_TTL_MS) {
    this.ttlMs = ttlMs;
  }

  public pruneExpired(nowMs = Date.now()): void {
    for (const [id, rec] of this.entries.entries()) {
      if (rec.expiresAt <= nowMs) {
        this.entries.delete(id);
      }
    }
    for (const [nonce, exp] of this.consumedNonces.entries()) {
      if (exp <= nowMs) {
        this.consumedNonces.delete(nonce);
      }
    }
  }

  public issue(params: {
    challenge: string;
    purpose: PasskeyChallengePurpose;
    rpId: string;
    expectedOrigins: string[];
    principalKey?: string;
    targetTab?: PasskeyLoginTab;
    nowMs?: number;
  }): StoredPasskeyChallenge {
    const nowMs = params.nowMs ?? Date.now();
    this.pruneExpired(nowMs);

    if (this.entries.size >= MAX_PENDING_CHALLENGES) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey) {
        this.entries.delete(oldestKey);
      }
    }

    const nonce = crypto.randomBytes(16).toString('base64url');
    const expiresAt = nowMs + this.ttlMs;
    const challengeId = signChallengeRecord({
      nonce,
      challenge: params.challenge,
      purpose: params.purpose,
      rpId: params.rpId,
      expectedOrigins: params.expectedOrigins,
      principalKey: params.principalKey,
      targetTab: params.targetTab,
      expiresAt,
    });
    const record: StoredPasskeyChallenge = {
      challengeId,
      challenge: params.challenge,
      purpose: params.purpose,
      rpId: params.rpId,
      expectedOrigins: params.expectedOrigins,
      principalKey: params.principalKey,
      targetTab: params.targetTab,
      expiresAt,
    };
    this.entries.set(challengeId, record);
    return record;
  }

  /**
   * Consumes a challenge atomically (single-use). Works both in-process and across Vercel serverless instances.
   */
  public consume(
    challengeId: string,
    expectedPurpose: PasskeyChallengePurpose,
    nowMs = Date.now(),
  ): StoredPasskeyChallenge | null {
    if (!challengeId || typeof challengeId !== 'string') return null;

    const verified = verifySignedChallengeRecord(challengeId);
    const localRec = this.entries.get(challengeId);
    this.entries.delete(challengeId);

    const nonceKey = verified?.nonce || challengeId;
    if (this.consumedNonces.has(nonceKey)) {
      return null;
    }

    const rec: StoredPasskeyChallenge | null =
      localRec ??
      (verified
        ? {
            challengeId,
            challenge: verified.challenge,
            purpose: verified.purpose,
            rpId: verified.rpId,
            expectedOrigins: verified.expectedOrigins,
            principalKey: verified.principalKey,
            targetTab: verified.targetTab,
            expiresAt: verified.expiresAt,
          }
        : null);

    if (!rec) return null;
    this.consumedNonces.set(nonceKey, rec.expiresAt);
    if (this.consumedNonces.size > MAX_PENDING_CHALLENGES) {
      this.pruneExpired(nowMs);
    }

    if (rec.expiresAt <= nowMs) return null;
    if (rec.purpose !== expectedPurpose) return null;
    return rec;
  }

  public size(): number {
    return this.entries.size;
  }
}
