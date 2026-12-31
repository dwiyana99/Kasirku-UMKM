/**
 * Secure, Zod-validated Public Shareable Document Store for Zero-API WhatsApp Links (/dokumen/:token).
 *
 * Option 2 Zero-Neon persistence engineered for Vercel Serverless (stateless Lambda) + Local Dev:
 * 1. Upstash Redis REST (if configured) — 30-day TTL, ~20ms reads, short links, ZERO Neon DB wakeups.
 * 2. Signed Stateless Fallback Token (`s1.<deflate-base64url>.<hmac-sha256>`) — if Upstash is not
 *    configured or temporarily unreachable, the link remains 100% readable across cold starts &
 *    multiple serverless instances with ZERO Neon DB wakeups, authenticated via HMAC-SHA256 and
 *    strictly re-validated by Zod on every read.
 * 3. In-memory + os.tmpdir() cache for fast local development and single-instance speed.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { z } from 'zod';
import type { StoredPublicShareDocument } from '../lib/whatsapp/shareable-wa-doc.ts';

const PUBLIC_DOC_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const PUBLIC_DOC_TTL_SEC = 30 * 24 * 60 * 60;
const MAX_STORED_DOCS = 2000;
const SHORT_TOKEN_REGEX = /^[a-zA-Z0-9_-]{16,64}$/;
const STATELESS_TOKEN_REGEX = /^s1\.[a-zA-Z0-9_-]{16,8192}\.[a-zA-Z0-9_-]{16,64}$/;
const STORE_FILE_PATH = path.join(os.tmpdir(), 'kasirakun-public-docs-v1.json');

export const PublicShareDocumentInputSchema = z.object({
  docType: z.enum([
    'PURCHASE_ORDER',
    'SALES_RECEIPT',
    'KASBON_RECEIPT',
    'SALES_RETURN',
    'FINANCIAL_REPORT',
  ]),
  documentNumber: z.string().trim().min(1).max(80),
  title: z.string().trim().min(1).max(160),
  subtitle: z.string().trim().max(240).optional(),
  statusLabel: z.string().trim().max(60).optional(),
  issuedAt: z.string().trim().min(1).max(60),
  tenantName: z.string().trim().min(1).max(120),
  tenantAddress: z.string().trim().max(240).optional(),
  tenantPhoneWa: z.string().trim().max(32).optional(),
  recipientName: z.string().trim().max(120).optional(),
  recipientPhoneWa: z.string().trim().max(32).optional(),
  summaryNote: z.string().trim().max(600).optional(),
  kpis: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(80),
        value: z.string().trim().min(1).max(80),
        tone: z.enum(['default', 'positive', 'warning', 'danger']).optional(),
      })
    )
    .max(8),
  sections: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(120),
        headers: z.array(z.string().trim().max(60)).max(12),
        rows: z
          .array(
            z.object({
              cols: z.array(z.union([z.string().max(160), z.number().finite()])).max(12),
              bold: z.boolean().optional(),
            })
          )
          .max(200),
      })
    )
    .max(10),
  footerNote: z.string().trim().max(300).optional(),
});

const StoredPublicShareDocumentSchema = PublicShareDocumentInputSchema.extend({
  token: z.string().min(1).max(128).optional(),
  createdAt: z.string().min(1).max(60),
  expiresAt: z.string().min(1).max(60),
});

const docsMap = new Map<string, StoredPublicShareDocument>();
const ipRateBuckets = new Map<string, { count: number; resetAt: number }>();
let loadedFromDisk = false;

function getStatelessSigningKey(): Buffer {
  const secret =
    (process.env.PUBLIC_DOC_SIGNING_SECRET || '').trim() ||
    (process.env.SESSION_SECRET || '').trim() ||
    (process.env.AUTH_SECRET || '').trim() ||
    (process.env.DATABASE_URL || '').trim() ||
    'kasirakun-public-doc-readonly-v1';
  return crypto.createHash('sha256').update(`kasirakun-pubdoc-hmac:${secret}`).digest();
}

function getUpstashConfig(): { url: string; token: string } | null {
  const url = (process.env.UPSTASH_REDIS_REST_URL || '').trim().replace(/\/+$/, '');
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
  if (!url || !token || !url.startsWith('https://')) return null;
  return { url, token };
}

async function saveDocToUpstash(doc: StoredPublicShareDocument): Promise<boolean> {
  const cfg = getUpstashConfig();
  if (!cfg) return false;
  try {
    const key = `ka:pubdoc:${doc.token}`;
    const res = await fetch(`${cfg.url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify([['SET', key, JSON.stringify(doc), 'EX', PUBLIC_DOC_TTL_SEC]]),
      signal: AbortSignal.timeout(4000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function readDocFromUpstash(token: string): Promise<StoredPublicShareDocument | null> {
  const cfg = getUpstashConfig();
  if (!cfg) return null;
  try {
    const key = `ka:pubdoc:${token}`;
    const res = await fetch(`${cfg.url}/get/${encodeURIComponent(key)}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${cfg.token}` },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const body = (await res.json().catch(() => null)) as { result?: string | null } | null;
    if (!body?.result || typeof body.result !== 'string') return null;
    const parsed = StoredPublicShareDocumentSchema.safeParse(JSON.parse(body.result));
    if (!parsed.success) return null;
    return { ...parsed.data, token };
  } catch {
    return null;
  }
}

/**
 * Encodes a public read-only document snapshot into a compact, HMAC-signed stateless token
 * (`s1.<deflate-base64url>.<sig>`). Works across cold-started serverless instances with zero external DB.
 */
export function encodeStatelessPublicDocToken(
  doc: Omit<StoredPublicShareDocument, 'token'>
): string | null {
  try {
    const json = JSON.stringify(doc);
    const compressed = zlib.deflateRawSync(Buffer.from(json, 'utf8'), { level: 9 });
    const b64 = compressed.toString('base64url');
    if (b64.length > 7800) {
      return null;
    }
    const sig = crypto
      .createHmac('sha256', getStatelessSigningKey())
      .update(b64)
      .digest('base64url')
      .slice(0, 24);
    return `s1.${b64}.${sig}`;
  } catch {
    return null;
  }
}

export function decodeStatelessPublicDocToken(token: string): StoredPublicShareDocument | null {
  if (!STATELESS_TOKEN_REGEX.test(token)) return null;
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 's1') return null;
  const [, b64, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getStatelessSigningKey())
    .update(b64)
    .digest('base64url')
    .slice(0, 24);

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const inflated = zlib.inflateRawSync(Buffer.from(b64, 'base64url'), {
      maxOutputLength: 128 * 1024,
    });
    const rawObj = JSON.parse(inflated.toString('utf8'));
    const parsed = StoredPublicShareDocumentSchema.safeParse(rawObj);
    if (!parsed.success) return null;
    if (new Date(parsed.data.expiresAt).getTime() <= Date.now()) {
      return null;
    }
    return {
      ...parsed.data,
      token,
    };
  } catch {
    return null;
  }
}

function loadStoreOnce(): void {
  if (loadedFromDisk) return;
  loadedFromDisk = true;
  try {
    if (!fs.existsSync(STORE_FILE_PATH)) return;
    const raw = fs.readFileSync(STORE_FILE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as StoredPublicShareDocument[];
    if (!Array.isArray(parsed)) return;
    const now = Date.now();
    for (const item of parsed) {
      if (item && typeof item.token === 'string' && SHORT_TOKEN_REGEX.test(item.token)) {
        const exp = new Date(item.expiresAt).getTime();
        if (!Number.isNaN(exp) && exp > now) {
          docsMap.set(item.token, item);
        }
      }
    }
  } catch {
    // non-fatal; start with empty in-memory map
  }
}

function persistStoreBestEffort(): void {
  try {
    const arr = Array.from(docsMap.values());
    const tmpFile = `${STORE_FILE_PATH}.${process.pid}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(arr), 'utf8');
    fs.renameSync(tmpFile, STORE_FILE_PATH);
  } catch {
    // non-fatal in read-only or ephemeral FS
  }
}

export function clearInMemoryPublicDocCacheForTests(): void {
  docsMap.clear();
  loadedFromDisk = true;
}

export function checkPublicDocRateLimit(ipKey: string, maxPerMinute: number): boolean {
  const now = Date.now();
  const bucket = ipRateBuckets.get(ipKey);
  if (!bucket || bucket.resetAt <= now) {
    ipRateBuckets.set(ipKey, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (bucket.count >= maxPerMinute) {
    return false;
  }
  bucket.count += 1;
  return true;
}

export function createStoredPublicDoc(rawInput: unknown): {
  ok: true;
  doc: StoredPublicShareDocument;
} | {
  ok: false;
  error: string;
} {
  loadStoreOnce();
  const parsed = PublicShareDocumentInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: 'Format dokumen tidak valid atau melebihi batas ukuran yang diizinkan.',
    };
  }

  const now = Date.now();
  for (const [key, item] of docsMap.entries()) {
    if (new Date(item.expiresAt).getTime() <= now) {
      docsMap.delete(key);
    }
  }
  if (docsMap.size >= MAX_STORED_DOCS) {
    const oldestKey = docsMap.keys().next().value;
    if (oldestKey) docsMap.delete(oldestKey);
  }

  const token = crypto.randomBytes(18).toString('base64url');
  const doc: StoredPublicShareDocument = {
    ...parsed.data,
    token,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + PUBLIC_DOC_TTL_MS).toISOString(),
  };

  docsMap.set(token, doc);
  persistStoreBestEffort();
  return { ok: true, doc };
}

/**
 * Option 2 Zero-Neon Durable Async Creator for production Vercel serverless deployments:
 * 1) Primary: Upstash Redis REST (30-day TTL, short link `/dokumen/<token>`, ZERO Neon DB wakeups).
 * 2) Secondary (when Upstash isn't configured or temporarily unreachable): automatically upgrades
 *    the token to a tamper-proof HMAC-SHA256 signed stateless token (`s1.<deflate>.<sig>`),
 *    still with ZERO Neon DB wakeups and 100% immune to Vercel cold starts.
 * 3) Local dev fallback: in-memory + os.tmpdir() cache.
 *
 * By design, creating or viewing WhatsApp receipt links NEVER wakes Neon PostgreSQL.
 */
export async function createStoredPublicDocDurable(rawInput: unknown): Promise<{
  ok: true;
  doc: StoredPublicShareDocument;
  storageTier: 'upstash' | 'stateless_signed' | 'local';
} | {
  ok: false;
  error: string;
}> {
  const base = createStoredPublicDoc(rawInput);
  if (!base.ok) return base;

  const doc = base.doc;
  const savedUpstash = await saveDocToUpstash(doc);
  if (savedUpstash) {
    return { ok: true, doc, storageTier: 'upstash' };
  }

  // Upstash not configured or unreachable -> use HMAC-signed stateless token (ZERO Neon wakeup!)
  const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
  const { token: _shortToken, ...docBody } = doc;
  const statelessToken = encodeStatelessPublicDocToken(docBody);
  if (statelessToken && (isServerless || !fs.existsSync(STORE_FILE_PATH))) {
    const statelessDoc: StoredPublicShareDocument = {
      ...doc,
      token: statelessToken,
    };
    return { ok: true, doc: statelessDoc, storageTier: 'stateless_signed' };
  }

  return { ok: true, doc, storageTier: 'local' };
}

export function getStoredPublicDoc(token: string): StoredPublicShareDocument | null {
  if (STATELESS_TOKEN_REGEX.test(token)) {
    return decodeStatelessPublicDocToken(token);
  }
  loadStoreOnce();
  if (!SHORT_TOKEN_REGEX.test(token)) return null;
  const doc = docsMap.get(token);
  if (!doc) return null;
  if (new Date(doc.expiresAt).getTime() <= Date.now()) {
    docsMap.delete(token);
    persistStoreBestEffort();
    return null;
  }
  return doc;
}

export async function getStoredPublicDocDurable(
  token: string
): Promise<StoredPublicShareDocument | null> {
  const clean = String(token || '').trim();
  if (!clean) return null;

  // 1. Stateless signed token (instant, zero network/DB latency, immune to cold starts)
  if (clean.startsWith('s1.')) {
    return decodeStatelessPublicDocToken(clean);
  }

  // 2. Local in-memory / tmp cache hit
  const localHit = getStoredPublicDoc(clean);
  if (localHit) return localHit;

  if (!SHORT_TOKEN_REGEX.test(clean)) return null;

  // 3. Upstash Redis lookup (ZERO Neon DB wakeup)
  const upstashHit = await readDocFromUpstash(clean);
  if (upstashHit) {
    if (new Date(upstashHit.expiresAt).getTime() > Date.now()) {
      docsMap.set(clean, upstashHit);
      return upstashHit;
    }
    return null;
  }

  return null;
}

export function getLocalPublicDocsSummary(): Array<{
  tokenPrefix: string;
  docType: string;
  documentNumber: string;
  tenantName: string;
  ttlSeconds: number;
}> {
  loadStoreOnce();
  const now = Date.now();
  const items: Array<{
    tokenPrefix: string;
    docType: string;
    documentNumber: string;
    tenantName: string;
    ttlSeconds: number;
  }> = [];
  for (const [token, doc] of docsMap.entries()) {
    const exp = Date.parse(doc.expiresAt);
    if (!Number.isFinite(exp) || exp <= now) continue;
    items.push({
      tokenPrefix: `${token.slice(0, 8)}...`,
      docType: doc.docType,
      documentNumber: doc.documentNumber,
      tenantName: doc.tenantName,
      ttlSeconds: Math.max(1, Math.floor((exp - now) / 1000)),
    });
  }
  return items.slice(0, 50);
}
