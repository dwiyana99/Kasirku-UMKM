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

/**
 * In-memory single-use WebAuthn challenge store with TTL expiration and strict replay protection.
 */
export class PasskeyChallengeStore {
  private readonly entries = new Map<string, StoredPasskeyChallenge>();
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

    // Cap pending challenges to prevent unbounded memory growth
    if (this.entries.size >= MAX_PENDING_CHALLENGES) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey) {
        this.entries.delete(oldestKey);
      }
    }

    const challengeId = crypto.randomBytes(24).toString('base64url');
    const record: StoredPasskeyChallenge = {
      challengeId,
      challenge: params.challenge,
      purpose: params.purpose,
      rpId: params.rpId,
      expectedOrigins: params.expectedOrigins,
      principalKey: params.principalKey,
      targetTab: params.targetTab,
      expiresAt: nowMs + this.ttlMs,
    };
    this.entries.set(challengeId, record);
    return record;
  }

  /**
   * Consumes a challenge atomically (single-use). Any second call with the same challengeId returns null.
   */
  public consume(
    challengeId: string,
    expectedPurpose: PasskeyChallengePurpose,
    nowMs = Date.now(),
  ): StoredPasskeyChallenge | null {
    if (!challengeId || typeof challengeId !== 'string') return null;
    const rec = this.entries.get(challengeId);
    if (!rec) return null;
    // Always delete immediately so failed or replayed attempts cannot reuse the challenge
    this.entries.delete(challengeId);
    if (rec.expiresAt <= nowMs) return null;
    if (rec.purpose !== expectedPurpose) return null;
    return rec;
  }

  public size(): number {
    return this.entries.size;
  }
}
