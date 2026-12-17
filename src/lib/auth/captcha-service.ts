/**
 * KasirAkun UMKM — Human Verification Engine (Simple Random-Code CAPTCHA + Optional Cloudflare Turnstile)
 *
 * - Default mode (zero external setup): Generates a 5-character human-friendly alphanumeric code
 *   rendered as a clean inline SVG data URL, paired with an HMAC-SHA256 signed stateless challenge token
 *   (safe for Vercel serverless & multi-instance deployments) and single-use replay protection.
 * - Optional Cloudflare Turnstile mode: Automatically activates when both `TURNSTILE_SITE_KEY` and
 *   `TURNSTILE_SECRET_KEY` are configured (via Vercel env or Master Admin Env Vault).
 * - Also mints short-lived single-use `humanTicket` tokens so Google OAuth & Passkey flows can verify
 *   human presence cleanly before initiating external/WebAuthn handshakes.
 */

import crypto from 'node:crypto';
import { getRuntimeSecretHex } from '../security/runtime-secret.ts';
import { isPlaceholderEnvValue } from '../configSync.ts';

const CAPTCHA_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const CAPTCHA_CODE_LENGTH = 5;
const CAPTCHA_TTL_MS = 5 * 60 * 1000; // 5 minutes
const HUMAN_TICKET_TTL_MS = 3 * 60 * 1000; // 3 minutes
const MAX_TRACKED_NONCES = 5000;

const consumedChallengeNonces = new Map<string, number>();
const failedChallengeAttempts = new Map<string, number>();
const consumedTicketNonces = new Map<string, number>();

export interface CodeCaptchaChallenge {
  challengeToken: string;
  svgDataUrl: string;
  expiresAt: string;
  /** Returned only for server-internal/unit-test verification — never expose in HTTP JSON responses */
  _codeForTestOnly: string;
}

export interface HumanVerificationResult {
  ok: boolean;
  mode?: 'turnstile' | 'code' | 'ticket';
  error?: string;
}

interface SignedCaptchaPayload {
  kind: 'code_captcha';
  nonce: string;
  answerHash: string;
  exp: number;
}

interface SignedHumanTicketPayload {
  kind: 'human_ticket';
  nonce: string;
  method: 'code' | 'turnstile';
  exp: number;
}

function pruneExpiredMap(map: Map<string, number>, now: number): void {
  if (map.size <= MAX_TRACKED_NONCES / 2) return;
  for (const [key, exp] of map.entries()) {
    if (exp <= now) {
      map.delete(key);
    }
  }
  while (map.size > MAX_TRACKED_NONCES) {
    const oldestKey = map.keys().next().value;
    if (oldestKey === undefined) break;
    map.delete(oldestKey);
  }
}

function getCaptchaSigningSecret(env: Record<string, string | undefined> = process.env): string {
  const stableSeed =
    (env.CAPTCHA_SECRET || '').trim() ||
    (env.BETTER_AUTH_SECRET || '').trim() ||
    (env.KASIRAKUN_DB_SESSION_SECRET || '').trim() ||
    (env.DATABASE_URL || '').trim();
  if (stableSeed && !isPlaceholderEnvValue(stableSeed)) {
    return crypto
      .createHmac('sha256', stableSeed)
      .update('kasirakun:human-captcha:v1', 'utf8')
      .digest('hex');
  }
  return getRuntimeSecretHex('human-captcha-v1');
}

function signPayload(payload: object): string {
  const b64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getCaptchaSigningSecret())
    .update(b64)
    .digest('base64url');
  return `${b64}.${sig}`;
}

function verifySignedPayload<T>(token: string): T | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [b64, sig] = parts;
  if (!b64 || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getCaptchaSigningSecret())
    .update(b64)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    return JSON.parse(Buffer.from(b64, 'base64url').toString('utf8')) as T;
  } catch {
    return null;
  }
}

function hashCaptchaAnswer(normalizedAnswer: string, nonce: string): string {
  return crypto
    .createHmac('sha256', getCaptchaSigningSecret())
    .update(`${nonce}:${normalizedAnswer}`)
    .digest('hex');
}

export function normalizeCaptchaInput(raw: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

export function getTurnstileSiteKey(env: Record<string, string | undefined> = process.env): string | null {
  const val = (env.TURNSTILE_SITE_KEY || '').trim();
  if (!val || isPlaceholderEnvValue(val)) return null;
  return val;
}

export function getTurnstileSecretKey(env: Record<string, string | undefined> = process.env): string | null {
  const val = (env.TURNSTILE_SECRET_KEY || '').trim();
  if (!val || isPlaceholderEnvValue(val)) return null;
  return val;
}

export function isTurnstileConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(getTurnstileSiteKey(env) && getTurnstileSecretKey(env));
}

function randomInt(min: number, maxInclusive: number): number {
  return crypto.randomInt(min, maxInclusive + 1);
}

export function renderCaptchaSvgDataUrl(code: string): string {
  const width = 168;
  const height = 48;
  const chars = code.split('');
  const palette = ['#1c1917', '#065f46', '#292524', '#047857', '#44403c'];

  const lines: string[] = [];
  for (let i = 0; i < 3; i += 1) {
    const x1 = randomInt(4, 28);
    const y1 = randomInt(8, height - 8);
    const cx = randomInt(54, width - 54);
    const cy = randomInt(4, height - 4);
    const x2 = randomInt(width - 28, width - 4);
    const y2 = randomInt(8, height - 8);
    const stroke = i % 2 === 0 ? '#d6d3d1' : '#a7f3d0';
    lines.push(
      `<path d="M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}" fill="none" stroke="${stroke}" stroke-width="1.4" opacity="0.85" />`
    );
  }

  const dots: string[] = [];
  for (let i = 0; i < 14; i += 1) {
    const cx = randomInt(8, width - 8);
    const cy = randomInt(6, height - 6);
    const r = randomInt(1, 2);
    dots.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="#d6d3d1" opacity="0.7" />`);
  }

  const glyphs = chars.map((ch, idx) => {
    const x = 22 + idx * 29 + randomInt(-2, 2);
    const y = 33 + randomInt(-3, 3);
    const rot = randomInt(-13, 13);
    const fill = palette[idx % palette.length];
    const fontSize = randomInt(23, 26);
    return `<text x="${x}" y="${y}" fill="${fill}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="${fontSize}" font-weight="700" letter-spacing="1" transform="rotate(${rot} ${x} ${y})">${ch}</text>`;
  });

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Kode verifikasi keamanan">`,
    `<rect width="${width}" height="${height}" rx="8" fill="#fafaf9" stroke="#e7e5e4" stroke-width="1" />`,
    ...dots,
    ...lines,
    ...glyphs,
    `</svg>`,
  ].join('');

  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
}

export function generateCodeCaptchaChallenge(now = Date.now()): CodeCaptchaChallenge {
  let code = '';
  for (let i = 0; i < CAPTCHA_CODE_LENGTH; i += 1) {
    code += CAPTCHA_ALPHABET[crypto.randomInt(0, CAPTCHA_ALPHABET.length)];
  }
  const nonce = crypto.randomBytes(12).toString('hex');
  const exp = now + CAPTCHA_TTL_MS;
  const payload: SignedCaptchaPayload = {
    kind: 'code_captcha',
    nonce,
    answerHash: hashCaptchaAnswer(code, nonce),
    exp,
  };
  return {
    challengeToken: signPayload(payload),
    svgDataUrl: renderCaptchaSvgDataUrl(code),
    expiresAt: new Date(exp).toISOString(),
    _codeForTestOnly: code,
  };
}

export function verifyCodeCaptchaAnswer(
  challengeToken: string,
  userAnswer: string,
  now = Date.now()
): HumanVerificationResult {
  pruneExpiredMap(consumedChallengeNonces, now);

  const normalized = normalizeCaptchaInput(userAnswer);
  if (!challengeToken || !normalized) {
    return {
      ok: false,
      error: 'Masukkan kode verifikasi keamanan terlebih dahulu.',
    };
  }

  const payload = verifySignedPayload<SignedCaptchaPayload>(challengeToken);
  if (!payload || payload.kind !== 'code_captcha' || !payload.nonce || !payload.answerHash) {
    return {
      ok: false,
      error: 'Token kode verifikasi tidak valid. Silakan muat ulang kode baru.',
    };
  }

  if (payload.exp <= now) {
    return {
      ok: false,
      error: 'Kode verifikasi sudah kedaluwarsa. Silakan masukkan kode yang baru.',
    };
  }

  if (consumedChallengeNonces.has(payload.nonce)) {
    return {
      ok: false,
      error: 'Kode verifikasi ini sudah digunakan. Silakan masukkan kode baru.',
    };
  }

  const attempts = failedChallengeAttempts.get(payload.nonce) ?? 0;
  if (attempts >= 5) {
    consumedChallengeNonces.set(payload.nonce, payload.exp);
    failedChallengeAttempts.delete(payload.nonce);
    return {
      ok: false,
      error: 'Terlalu banyak percobaan kode salah. Kode baru telah dibuat.',
    };
  }

  const expectedHash = Buffer.from(payload.answerHash, 'utf8');
  const actualHash = Buffer.from(hashCaptchaAnswer(normalized, payload.nonce), 'utf8');

  if (expectedHash.length !== actualHash.length || !crypto.timingSafeEqual(expectedHash, actualHash)) {
    failedChallengeAttempts.set(payload.nonce, attempts + 1);
    return {
      ok: false,
      error: 'Kode verifikasi tidak cocok. Periksa kembali huruf/angka yang tertera.',
    };
  }

  consumedChallengeNonces.set(payload.nonce, payload.exp);
  failedChallengeAttempts.delete(payload.nonce);
  return { ok: true, mode: 'code' };
}

export function issueHumanVerifiedTicket(
  method: 'code' | 'turnstile',
  now = Date.now()
): { ticket: string; expiresAt: string } {
  const nonce = crypto.randomBytes(12).toString('hex');
  const exp = now + HUMAN_TICKET_TTL_MS;
  const payload: SignedHumanTicketPayload = {
    kind: 'human_ticket',
    nonce,
    method,
    exp,
  };
  return {
    ticket: signPayload(payload),
    expiresAt: new Date(exp).toISOString(),
  };
}

export function verifyHumanVerifiedTicket(
  ticket: string,
  now = Date.now()
): HumanVerificationResult {
  pruneExpiredMap(consumedTicketNonces, now);
  if (!ticket) {
    return { ok: false, error: 'Verifikasi keamanan belum selesai.' };
  }
  const payload = verifySignedPayload<SignedHumanTicketPayload>(ticket);
  if (!payload || payload.kind !== 'human_ticket' || !payload.nonce) {
    return { ok: false, error: 'Tiket verifikasi keamanan tidak valid.' };
  }
  if (payload.exp <= now) {
    return { ok: false, error: 'Verifikasi keamanan telah kedaluwarsa. Silakan ulangi verifikasi.' };
  }
  if (consumedTicketNonces.has(payload.nonce)) {
    return { ok: false, error: 'Tiket verifikasi keamanan sudah digunakan. Silakan ulangi.' };
  }
  consumedTicketNonces.set(payload.nonce, payload.exp);
  return { ok: true, mode: 'ticket' };
}

export async function verifyTurnstileToken(
  token: string,
  remoteIp?: string,
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch
): Promise<HumanVerificationResult> {
  const secretKey = getTurnstileSecretKey(env);
  if (!secretKey) {
    return { ok: false, error: 'Cloudflare Turnstile belum dikonfigurasi di server.' };
  }
  const trimmed = String(token || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'Selesaikan verifikasi Cloudflare Turnstile terlebih dahulu.' };
  }

  try {
    const form = new URLSearchParams();
    form.set('secret', secretKey);
    form.set('response', trimmed);
    if (remoteIp) form.set('remoteip', remoteIp);

    const response = await fetchImpl('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    });
    if (!response.ok) {
      return { ok: false, error: 'Gagal menghubungi server verifikasi Cloudflare Turnstile.' };
    }
    const data = (await response.json()) as { success?: boolean; 'error-codes'?: string[] };
    if (data.success) {
      return { ok: true, mode: 'turnstile' };
    }
    return {
      ok: false,
      error: 'Verifikasi Cloudflare Turnstile tidak valid atau kedaluwarsa. Silakan centang ulang.',
    };
  } catch {
    return {
      ok: false,
      error: 'Koneksi ke Cloudflare Turnstile gagal. Gunakan kode verifikasi cadangan.',
    };
  }
}

export interface HumanChallengeRequestPayload {
  captchaChallengeToken?: string;
  captchaAnswer?: string;
  turnstileToken?: string;
  humanTicket?: string;
}

export async function verifyHumanChallengePayload(
  payload: HumanChallengeRequestPayload,
  options?: {
    remoteIp?: string;
    env?: Record<string, string | undefined>;
    fetchImpl?: typeof fetch;
  }
): Promise<HumanVerificationResult> {
  const env = options?.env ?? process.env;

  // 1. Pre-verified single-use ticket (from /api/auth/captcha/verify)
  if (payload.humanTicket) {
    return verifyHumanVerifiedTicket(payload.humanTicket);
  }

  // 2. Cloudflare Turnstile token when configured
  if (payload.turnstileToken && isTurnstileConfigured(env)) {
    return verifyTurnstileToken(payload.turnstileToken, options?.remoteIp, env, options?.fetchImpl);
  }

  // 3. Simple random-code CAPTCHA (default mode, and automatic offline/network fallback for Turnstile)
  if (payload.captchaChallengeToken || payload.captchaAnswer) {
    return verifyCodeCaptchaAnswer(
      payload.captchaChallengeToken || '',
      payload.captchaAnswer || ''
    );
  }

  if (isTurnstileConfigured(env)) {
    return {
      ok: false,
      error: 'Selesaikan verifikasi Cloudflare Turnstile atau masukkan kode keamanan terlebih dahulu.',
    };
  }

  return {
    ok: false,
    error: 'Masukkan kode verifikasi keamanan terlebih dahulu sebelum masuk.',
  };
}
