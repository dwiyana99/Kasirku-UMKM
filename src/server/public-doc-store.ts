/**
 * Secure, Zod-validated Public Shareable Document Store for Zero-API WhatsApp Links (/dokumen/:token).
 * - Uses 144-bit cryptographically random URL-safe tokens (24 chars)
 * - Strictly validates & strips unexpected fields via Zod
 * - Enforces 30-day TTL, max document cap (2,000), and per-IP rate limiting
 * - Persists snapshots atomically to os.tmpdir() so links survive server restarts
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import type { StoredPublicShareDocument } from '../lib/whatsapp/shareable-wa-doc.ts';

const PUBLIC_DOC_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const MAX_STORED_DOCS = 2000;
const TOKEN_REGEX = /^[a-zA-Z0-9_-]{16,64}$/;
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

const docsMap = new Map<string, StoredPublicShareDocument>();
const ipRateBuckets = new Map<string, { count: number; resetAt: number }>();
let loadedFromDisk = false;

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
      if (item && typeof item.token === 'string' && TOKEN_REGEX.test(item.token)) {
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
  // Prune expired entries first
  for (const [key, item] of docsMap.entries()) {
    if (new Date(item.expiresAt).getTime() <= now) {
      docsMap.delete(key);
    }
  }
  // Evict oldest if cap exceeded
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

export function getStoredPublicDoc(token: string): StoredPublicShareDocument | null {
  loadStoreOnce();
  if (!TOKEN_REGEX.test(token)) return null;
  const doc = docsMap.get(token);
  if (!doc) return null;
  if (new Date(doc.expiresAt).getTime() <= Date.now()) {
    docsMap.delete(token);
    persistStoreBestEffort();
    return null;
  }
  return doc;
}
