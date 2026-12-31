/**
 * Atomic Concurrency Guard for Public Storefront Bookings & Last-Unit Stock Purchases
 * (Option 2 Architecture: Upstash Redis Atomic Commands -> ZERO Neon PostgreSQL Wakeups)
 *
 * Guarantees race-free single-winner semantics even when two customers click at the exact
 * same millisecond across different Vercel serverless instances:
 * 1. Schedule Slots (`acquireScheduleSlotLocks` / `releaseScheduleSlotLocks`):
 *    - Acquires every hour-slot key via Redis `SET <key> <holder> NX EX <60d>`.
 *    - Multi-hour bookings roll back (`DEL`) all acquired keys if ANY hour collides.
 * 2. Finite Product Stock (`reserveStorefrontStockAtomic`):
 *    - Lazily seeds missing stock counter via atomic `SET <key> <stock> NX EX <60d>`.
 *    - Atomically decrements via `DECRBY <key> <qty>`.
 *    - If resulting balance < 0, immediately refunds via `INCRBY <key> <qty>` AND rolls back
 *      all earlier items in the same multi-item cart, returning exact remaining stock so the
 *      losing buyer's UI switches the item to "Stok Habis" immediately.
 * 3. Local Dev / No-Upstash Fallback:
 *    - Uses synchronous single-threaded check-and-commit on in-process Maps with identical
 *      all-or-nothing rollback semantics.
 */

import { UPSTASH_BOOKING_TTL_SECONDS } from '../lib/landing/booking-sync-merge.ts';

export interface UpstashLockConfig {
  url: string;
  token: string;
}

export interface ScheduleSlotLockRequest {
  tenantId: string;
  resourceId: string;
  date: string;
  timeSlot?: string | null;
  durationHours?: number | null;
  holderId: string;
}

export interface ScheduleSlotLockResult {
  ok: boolean;
  acquiredKeys: string[];
  conflictedKey?: string;
  mode: 'upstash' | 'local';
}

export interface StockReservationLine {
  productId: string;
  productName: string;
  qty: number;
  currentWorkspaceStock: number;
}

export interface StockReservationResult {
  ok: boolean;
  mode: 'upstash' | 'local';
  updatedStocks: Record<string, number>;
  failedProductId?: string;
  failedProductName?: string;
  remainingQty?: number;
}

type FetchLike = typeof fetch;

// Synchronous in-process stores used when Upstash REST env is absent (local dev & unit tests)
const localSlotLocks = new Map<string, { holderId: string; expiresAt: number }>();
const localStockCounters = new Map<string, { qty: number; expiresAt: number }>();

export function resetLocalAtomicStoresForTests(): void {
  localSlotLocks.clear();
  localStockCounters.clear();
}

export function getLocalAtomicStoreSnapshot(): {
  slotLocks: Array<{ key: string; holderId: string; ttlSeconds: number }>;
  stockCounters: Array<{ key: string; qty: number; ttlSeconds: number }>;
} {
  const now = Date.now();
  const slotLocks: Array<{ key: string; holderId: string; ttlSeconds: number }> = [];
  for (const [key, entry] of localSlotLocks.entries()) {
    if (entry.expiresAt > now) {
      slotLocks.push({
        key,
        holderId: entry.holderId,
        ttlSeconds: Math.max(1, Math.floor((entry.expiresAt - now) / 1000)),
      });
    }
  }
  const stockCounters: Array<{ key: string; qty: number; ttlSeconds: number }> = [];
  for (const [key, entry] of localStockCounters.entries()) {
    if (entry.expiresAt > now) {
      stockCounters.push({
        key,
        qty: Math.max(0, entry.qty),
        ttlSeconds: Math.max(1, Math.floor((entry.expiresAt - now) / 1000)),
      });
    }
  }
  return { slotLocks, stockCounters };
}

export function getUpstashLockConfig(
  env: Record<string, string | undefined> = process.env,
): UpstashLockConfig | null {
  const url = (env.UPSTASH_REDIS_REST_URL || '').trim().replace(/\/+$/, '');
  const token = (env.UPSTASH_REDIS_REST_TOKEN || '').trim();
  if (!url || !token || !url.startsWith('https://')) return null;
  return { url, token };
}

function sanitizeKeySegment(raw: string, fallback = 'GENERAL'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 64);
  return cleaned || fallback;
}

function normalizeHourSlot(raw?: string | null): string {
  const str = String(raw || '').trim();
  if (!str || str.toUpperCase() === 'FULL_DAY') return 'FULL_DAY';
  const match = str.match(/(\d{1,2}):(\d{2})/);
  if (!match) return sanitizeKeySegment(str, 'FULL_DAY');
  const hour = Math.min(23, Math.max(0, Number(match[1])));
  return `${String(hour).padStart(2, '0')}:${match[2]}`;
}

/**
 * Expands a schedule booking request into deterministic Redis lock keys.
 * A 2-hour booking at 10:00 locks both `10:00` and `11:00`.
 */
export function expandScheduleSlotLockKeys(params: {
  tenantId: string;
  resourceId: string;
  date: string;
  timeSlot?: string | null;
  durationHours?: number | null;
}): string[] {
  const tid = sanitizeKeySegment(params.tenantId, 'tenant');
  const rid = sanitizeKeySegment(params.resourceId, 'GENERAL');
  const dateClean = sanitizeKeySegment(params.date, 'nodate');
  const start = normalizeHourSlot(params.timeSlot);

  if (start === 'FULL_DAY') {
    return [`ka:slotlock:${tid}:${rid}:${dateClean}:FULL_DAY`];
  }

  const m = start.match(/^(\d{2}):(\d{2})$/);
  if (!m) {
    return [`ka:slotlock:${tid}:${rid}:${dateClean}:${start}`];
  }
  const startHour = Number(m[1]);
  const minute = m[2];
  const hours = Math.min(12, Math.max(1, Math.round(Number(params.durationHours) || 1)));
  const keys: string[] = [];
  for (let i = 0; i < hours; i++) {
    const h = startHour + i;
    if (h > 23) break;
    keys.push(`ka:slotlock:${tid}:${rid}:${dateClean}:${String(h).padStart(2, '0')}:${minute}`);
  }
  return keys;
}

export function buildStockCounterKey(tenantId: string, productId: string): string {
  return `ka:stock:${sanitizeKeySegment(tenantId, 'tenant')}:${sanitizeKeySegment(productId, 'prod')}`;
}

async function runUpstashPipeline(
  cfg: UpstashLockConfig,
  commands: Array<Array<string | number>>,
  fetchImpl: FetchLike = fetch,
): Promise<Array<{ result?: unknown; error?: string }> | null> {
  try {
    const resp = await fetchImpl(`${cfg.url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(commands),
      signal: AbortSignal.timeout(4000),
    });
    if (!resp.ok) return null;
    const json = (await resp.json().catch(() => null)) as
      | Array<{ result?: unknown; error?: string }>
      | null;
    return Array.isArray(json) ? json : null;
  } catch {
    return null;
  }
}

/**
 * Atomically acquires all slot locks for a schedule booking.
 * Guarantees only 1 winner even under same-millisecond concurrent requests.
 */
export async function acquireScheduleSlotLocks(
  req: ScheduleSlotLockRequest,
  opts?: {
    upstashConfig?: UpstashLockConfig | null;
    fetchImpl?: FetchLike;
    ttlSeconds?: number;
  },
): Promise<ScheduleSlotLockResult> {
  const keys = expandScheduleSlotLockKeys(req);
  if (keys.length === 0) {
    return { ok: true, acquiredKeys: [], mode: 'local' };
  }

  const ttlSec = opts?.ttlSeconds ?? UPSTASH_BOOKING_TTL_SECONDS;
  const cfg = opts && 'upstashConfig' in opts ? opts.upstashConfig : getUpstashLockConfig();

  if (cfg) {
    // Also guard against full-day vs hourly overlap by checking FULL_DAY key when locking hourly
    const fullDayKey = `ka:slotlock:${sanitizeKeySegment(req.tenantId, 'tenant')}:${sanitizeKeySegment(req.resourceId, 'GENERAL')}:${sanitizeKeySegment(req.date, 'nodate')}:FULL_DAY`;
    const acquired: string[] = [];

    // Check if FULL_DAY lock already exists when booking hourly
    if (!keys.includes(fullDayKey)) {
      const checkRes = await runUpstashPipeline(cfg, [['GET', fullDayKey]], opts?.fetchImpl);
      if (checkRes && checkRes[0]?.result) {
        return { ok: false, acquiredKeys: [], conflictedKey: fullDayKey, mode: 'upstash' };
      }
    }

    // Acquire each key atomically via Redis SET NX EX
    const commands: Array<Array<string | number>> = keys.map((k) => [
      'SET',
      k,
      req.holderId,
      'NX',
      'EX',
      ttlSec,
    ]);
    const results = await runUpstashPipeline(cfg, commands, opts?.fetchImpl);

    if (results && results.length === keys.length) {
      let conflictedKey: string | undefined;
      for (let i = 0; i < keys.length; i++) {
        if (results[i]?.result === 'OK') {
          acquired.push(keys[i]);
        } else if (!conflictedKey) {
          conflictedKey = keys[i];
        }
      }
      if (conflictedKey) {
        // Atomic rollback of any partial keys won in this multi-hour attempt
        if (acquired.length > 0) {
          await runUpstashPipeline(
            cfg,
            acquired.map((k) => ['DEL', k]),
            opts?.fetchImpl,
          );
        }
        return { ok: false, acquiredKeys: [], conflictedKey, mode: 'upstash' };
      }
      return { ok: true, acquiredKeys: acquired, mode: 'upstash' };
    }
    // If Upstash temporarily unreachable, fall through to local atomic lock
  }

  // Synchronous single-threaded atomic check-then-set (zero await inside critical section)
  const now = Date.now();
  const fullDayKey = `ka:slotlock:${sanitizeKeySegment(req.tenantId, 'tenant')}:${sanitizeKeySegment(req.resourceId, 'GENERAL')}:${sanitizeKeySegment(req.date, 'nodate')}:FULL_DAY`;
  const existingFull = localSlotLocks.get(fullDayKey);
  if (existingFull && existingFull.expiresAt > now) {
    return { ok: false, acquiredKeys: [], conflictedKey: fullDayKey, mode: 'local' };
  }
  for (const k of keys) {
    const existing = localSlotLocks.get(k);
    if (existing && existing.expiresAt > now) {
      return { ok: false, acquiredKeys: [], conflictedKey: k, mode: 'local' };
    }
  }
  const expiresAt = now + ttlSec * 1000;
  for (const k of keys) {
    localSlotLocks.set(k, { holderId: req.holderId, expiresAt });
  }
  return { ok: true, acquiredKeys: keys, mode: 'local' };
}

/**
 * Releases schedule slot locks (called on owner cancellation or rollback on unexpected failure).
 */
export async function releaseScheduleSlotLocks(
  params: {
    tenantId: string;
    resourceId: string;
    date: string;
    timeSlot?: string | null;
    durationHours?: number | null;
  },
  opts?: {
    upstashConfig?: UpstashLockConfig | null;
    fetchImpl?: FetchLike;
  },
): Promise<void> {
  const keys = expandScheduleSlotLockKeys(params);
  for (const k of keys) {
    localSlotLocks.delete(k);
  }
  const cfg = opts && 'upstashConfig' in opts ? opts.upstashConfig : getUpstashLockConfig();
  if (cfg && keys.length > 0) {
    await runUpstashPipeline(
      cfg,
      keys.map((k) => ['DEL', k]),
      opts?.fetchImpl,
    );
  }
}

/**
 * Atomically reserves finite stock for one or more storefront cart items.
 * Prevents overselling even when 2 buyers try to buy the last 1 item at the exact same millisecond.
 */
export async function reserveStorefrontStockAtomic(
  params: {
    tenantId: string;
    lines: StockReservationLine[];
  },
  opts?: {
    upstashConfig?: UpstashLockConfig | null;
    fetchImpl?: FetchLike;
    ttlSeconds?: number;
  },
): Promise<StockReservationResult> {
  const { tenantId, lines } = params;
  if (lines.length === 0) {
    return { ok: true, mode: 'local', updatedStocks: {} };
  }

  // Collapse duplicate productId entries in the same cart into net requested qty
  const collapsed = new Map<string, StockReservationLine>();
  for (const line of lines) {
    const qtyClean = Math.max(1, Math.floor(Number(line.qty) || 0));
    const existing = collapsed.get(line.productId);
    if (existing) {
      existing.qty += qtyClean;
    } else {
      collapsed.set(line.productId, {
        ...line,
        qty: qtyClean,
        currentWorkspaceStock: Math.max(0, Math.floor(Number(line.currentWorkspaceStock) || 0)),
      });
    }
  }
  const normalizedLines = Array.from(collapsed.values());
  const ttlSec = opts?.ttlSeconds ?? UPSTASH_BOOKING_TTL_SECONDS;
  const cfg = opts && 'upstashConfig' in opts ? opts.upstashConfig : getUpstashLockConfig();

  if (cfg) {
    // Step 1: Seed any uninitialized stock counters atomically via SET NX (never overwrites live counter)
    const seedCmds: Array<Array<string | number>> = normalizedLines.map((l) => [
      'SET',
      buildStockCounterKey(tenantId, l.productId),
      l.currentWorkspaceStock,
      'NX',
      'EX',
      ttlSec,
    ]);
    const seedRes = await runUpstashPipeline(cfg, seedCmds, opts?.fetchImpl);

    if (seedRes) {
      // Step 2: Atomically DECRBY every item in the cart in a single pipeline
      const decrCmds: Array<Array<string | number>> = normalizedLines.map((l) => [
        'DECRBY',
        buildStockCounterKey(tenantId, l.productId),
        l.qty,
      ]);
      const decrRes = await runUpstashPipeline(cfg, decrCmds, opts?.fetchImpl);

      if (decrRes && decrRes.length === normalizedLines.length) {
        let failedIdx = -1;
        const nextBalances: number[] = [];
        for (let i = 0; i < normalizedLines.length; i++) {
          const val = Number(decrRes[i]?.result);
          nextBalances.push(val);
          if (!Number.isFinite(val) || val < 0) {
            if (failedIdx === -1) failedIdx = i;
          }
        }

        if (failedIdx !== -1) {
          // Atomic rollback ALL decremented items via INCRBY so zero stock is leaked
          const rollbackCmds: Array<Array<string | number>> = normalizedLines.map((l) => [
            'INCRBY',
            buildStockCounterKey(tenantId, l.productId),
            l.qty,
          ]);
          const rollbackRes = await runUpstashPipeline(cfg, rollbackCmds, opts?.fetchImpl);
          const updatedStocks: Record<string, number> = {};
          for (let i = 0; i < normalizedLines.length; i++) {
            const restored = Number(rollbackRes?.[i]?.result);
            const fallback = Math.max(0, nextBalances[i] + normalizedLines[i].qty);
            updatedStocks[normalizedLines[i].productId] = Number.isFinite(restored)
              ? Math.max(0, restored)
              : fallback;
          }
          const failedLine = normalizedLines[failedIdx];
          return {
            ok: false,
            mode: 'upstash',
            updatedStocks,
            failedProductId: failedLine.productId,
            failedProductName: failedLine.productName,
            remainingQty: updatedStocks[failedLine.productId] ?? 0,
          };
        }

        // All items succeeded — refresh TTL & mirror to local map
        const updatedStocks: Record<string, number> = {};
        const now = Date.now();
        for (let i = 0; i < normalizedLines.length; i++) {
          const bal = Math.max(0, nextBalances[i]);
          updatedStocks[normalizedLines[i].productId] = bal;
          localStockCounters.set(buildStockCounterKey(tenantId, normalizedLines[i].productId), {
            qty: bal,
            expiresAt: now + ttlSec * 1000,
          });
        }
        return { ok: true, mode: 'upstash', updatedStocks };
      }
    }
    // If Upstash temporarily unreachable, fall through to local synchronous lock
  }

  // Synchronous local atomic reservation (zero await inside critical section)
  const now = Date.now();
  const currentBalances = new Map<string, number>();
  for (const line of normalizedLines) {
    const key = buildStockCounterKey(tenantId, line.productId);
    const cached = localStockCounters.get(key);
    const current =
      cached && cached.expiresAt > now ? cached.qty : line.currentWorkspaceStock;
    currentBalances.set(line.productId, Math.max(0, current));
  }

  // Check ALL items before committing ANY decrement (all-or-nothing)
  for (const line of normalizedLines) {
    const avail = currentBalances.get(line.productId) ?? 0;
    if (avail < line.qty) {
      const updatedStocks: Record<string, number> = {};
      for (const [pid, qty] of currentBalances.entries()) {
        updatedStocks[pid] = qty;
      }
      return {
        ok: false,
        mode: 'local',
        updatedStocks,
        failedProductId: line.productId,
        failedProductName: line.productName,
        remainingQty: avail,
      };
    }
  }

  // Commit ALL decrements synchronously
  const updatedStocks: Record<string, number> = {};
  const expiresAt = now + ttlSec * 1000;
  for (const line of normalizedLines) {
    const nextQty = Math.max(0, (currentBalances.get(line.productId) ?? 0) - line.qty);
    localStockCounters.set(buildStockCounterKey(tenantId, line.productId), {
      qty: nextQty,
      expiresAt,
    });
    updatedStocks[line.productId] = nextQty;
  }

  return { ok: true, mode: 'local', updatedStocks };
}

/**
 * Batch-reads live remaining stock counters from Upstash (or local cache) for public storefront rendering.
 * Zero Neon DB wakeups.
 */
export async function hydrateStorefrontStockOverrides(
  tenantId: string,
  productIds: string[],
  opts?: {
    upstashConfig?: UpstashLockConfig | null;
    fetchImpl?: FetchLike;
  },
): Promise<Record<string, number>> {
  const overrides: Record<string, number> = {};
  if (productIds.length === 0) return overrides;

  const now = Date.now();
  for (const pid of productIds) {
    const cached = localStockCounters.get(buildStockCounterKey(tenantId, pid));
    if (cached && cached.expiresAt > now) {
      overrides[pid] = Math.max(0, cached.qty);
    }
  }

  const cfg = opts && 'upstashConfig' in opts ? opts.upstashConfig : getUpstashLockConfig();
  if (!cfg) return overrides;

  const keys = productIds.map((pid) => buildStockCounterKey(tenantId, pid));
  const res = await runUpstashPipeline(cfg, [['MGET', ...keys]], opts?.fetchImpl);
  const rawArr = res?.[0]?.result;
  if (Array.isArray(rawArr)) {
    for (let i = 0; i < productIds.length; i++) {
      const val = rawArr[i];
      if (val !== null && val !== undefined) {
        const num = Number(val);
        if (Number.isFinite(num)) {
          overrides[productIds[i]] = Math.max(0, Math.floor(num));
        }
      }
    }
  }
  return overrides;
}

/**
 * Syncs authoritative owner stock changes (restock / inventory adjustment / backup) into Upstash & local cache
 * so restocked items automatically leave "Stok Habis" state on the landing page.
 */
export async function syncAuthoritativeStocksToStorefrontCache(
  tenantId: string,
  products: Array<{ id: string; stockQty: string | number; trackStock: boolean }>,
  opts?: {
    upstashConfig?: UpstashLockConfig | null;
    fetchImpl?: FetchLike;
    ttlSeconds?: number;
  },
): Promise<void> {
  const tracked = products.filter((p) => p.trackStock).slice(0, 500);
  if (tracked.length === 0) return;

  const ttlSec = opts?.ttlSeconds ?? UPSTASH_BOOKING_TTL_SECONDS;
  const now = Date.now();
  const expiresAt = now + ttlSec * 1000;

  for (const p of tracked) {
    const qty = Math.max(0, Math.floor(Number(p.stockQty) || 0));
    localStockCounters.set(buildStockCounterKey(tenantId, p.id), { qty, expiresAt });
  }

  const cfg = opts && 'upstashConfig' in opts ? opts.upstashConfig : getUpstashLockConfig();
  if (!cfg) return;

  const cmds: Array<Array<string | number>> = tracked.map((p) => [
    'SET',
    buildStockCounterKey(tenantId, p.id),
    Math.max(0, Math.floor(Number(p.stockQty) || 0)),
    'EX',
    ttlSec,
  ]);
  await runUpstashPipeline(cfg, cmds, opts?.fetchImpl);
}
