/**
 * Server-side Zero-AI Barcode Metadata Proxy (`GET /api/barcode/lookup/:barcode`)
 *
 * Queries Open Food Facts, Open Beauty Facts, Open Products Facts, Open Pet Food Facts,
 * UPCitemdb, and public Web/Google Search deterministically (0 AI tokens)
 * with strict numeric EAN/UPC validation (preventing SSRF/path injection),
 * in-memory TTL caching, and graceful offline fallback.
 */

import type express from 'express';
import {
  resolveBarcodeFromWebFallback,
  type RemoteBarcodeLookupResult,
} from '../lib/catalog/web-barcode-fallback.ts';

interface CachedLookupEntry {
  expiresAt: number;
  response: RemoteBarcodeLookupResult;
}

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const NEGATIVE_CACHE_TTL_MS = 15 * 60 * 1000;
const MAX_CACHE_ENTRIES = 1000;
const lookupCache = new Map<string, CachedLookupEntry>();

function pruneCacheIfNeeded() {
  if (lookupCache.size <= MAX_CACHE_ENTRIES) return;
  const excess = lookupCache.size - MAX_CACHE_ENTRIES;
  let removed = 0;
  for (const key of lookupCache.keys()) {
    lookupCache.delete(key);
    removed += 1;
    if (removed >= excess) break;
  }
}

export function mountBarcodeLookupRoutes(app: express.Express): void {
  app.get('/api/barcode/lookup/:barcode', async (req, res) => {
    const rawBarcode = String(req.params.barcode || '').trim();
    if (!/^\d{6,14}$/.test(rawBarcode)) {
      return res.status(400).json({
        found: false,
        barcode: rawBarcode,
        source: 'NONE',
        error: 'Format barcode tidak valid (wajib 6-14 digit angka).',
      });
    }

    const now = Date.now();
    const cached = lookupCache.get(rawBarcode);
    if (cached && cached.expiresAt > now) {
      return res.status(200).json(cached.response);
    }

    try {
      const result = await resolveBarcodeFromWebFallback(rawBarcode);
      lookupCache.set(rawBarcode, {
        expiresAt: now + (result.found ? CACHE_TTL_MS : NEGATIVE_CACHE_TTL_MS),
        response: result,
      });
      pruneCacheIfNeeded();
      return res.status(200).json(result);
    } catch {
      return res.status(200).json({
        found: false,
        barcode: rawBarcode,
        source: 'NONE',
      } satisfies RemoteBarcodeLookupResult);
    }
  });
}
