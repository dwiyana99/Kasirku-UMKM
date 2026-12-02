/**
 * Server-side Barcode Metadata Proxy (`GET /api/barcode/lookup/:barcode`)
 *
 * Queries Open Food Facts public product API v2 deterministically (0 AI tokens)
 * with strict numeric EAN/UPC validation (preventing SSRF/path injection),
 * in-memory TTL caching, and graceful offline fallback.
 */

import type express from 'express';
import type { RemoteBarcodeApiResponse } from '../lib/catalog/barcode-catalog-lookup.ts';

interface CachedLookupEntry {
  expiresAt: number;
  response: RemoteBarcodeApiResponse;
}

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const NEGATIVE_CACHE_TTL_MS = 15 * 60 * 1000;
const MAX_CACHE_ENTRIES = 500;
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
      const apiUrl = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(rawBarcode)}.json?fields=code,product_name,product_name_id,brands,quantity,categories_tags`;
      const upstream = await fetch(apiUrl, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'KasirAkunUMKM/1.0 (https://kasirakun.id)',
        },
        signal: AbortSignal.timeout(3500),
      });

      if (!upstream.ok) {
        return res.status(200).json({
          found: false,
          barcode: rawBarcode,
          source: 'NONE',
        } satisfies RemoteBarcodeApiResponse);
      }

      const json = (await upstream.json()) as {
        status?: number;
        code?: string;
        product?: {
          code?: string;
          product_name?: string;
          product_name_id?: string;
          brands?: string;
          quantity?: string;
          categories_tags?: string[];
        };
      };

      const productName = String(
        json?.product?.product_name_id || json?.product?.product_name || ''
      ).trim();

      if (json?.status !== 1 || !productName) {
        const missPayload: RemoteBarcodeApiResponse = {
          found: false,
          barcode: rawBarcode,
          source: 'NONE',
        };
        lookupCache.set(rawBarcode, {
          expiresAt: now + NEGATIVE_CACHE_TTL_MS,
          response: missPayload,
        });
        pruneCacheIfNeeded();
        return res.status(200).json(missPayload);
      }

      const hitPayload: RemoteBarcodeApiResponse = {
        found: true,
        barcode: rawBarcode,
        source: 'OPEN_FOOD_FACTS',
        product: {
          code: String(json.product?.code || rawBarcode),
          productName,
          brands: String(json.product?.brands || '').trim(),
          quantity: String(json.product?.quantity || '').trim(),
          categoriesTags: Array.isArray(json.product?.categories_tags)
            ? json.product!.categories_tags.slice(0, 12).map(String)
            : [],
        },
      };

      lookupCache.set(rawBarcode, {
        expiresAt: now + CACHE_TTL_MS,
        response: hitPayload,
      });
      pruneCacheIfNeeded();
      return res.status(200).json(hitPayload);
    } catch {
      return res.status(200).json({
        found: false,
        barcode: rawBarcode,
        source: 'NONE',
      } satisfies RemoteBarcodeApiResponse);
    }
  });
}
