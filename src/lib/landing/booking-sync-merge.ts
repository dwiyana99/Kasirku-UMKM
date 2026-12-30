/**
 * Pure deterministic merge helper for Option 2 Hybrid Booking Storage:
 * Merges public storefront bookings across:
 *   1. Upstash Redis locker (`ka:pubbookings:<tenantId>`, 60d TTL, max 300 items, 0 Neon wakeup)
 *   2. Local server memory/JSON buffer
 *   3. Neon PostgreSQL `workspace.publicBookings` (persisted on scheduled/manual backup)
 *
 * Conflict resolution rules:
 * - Same booking ID: prefer the record with the newer `updatedAt ?? createdAt`; if equal,
 *   prefer terminal/processed statuses (`CONFIRMED` / `CANCELLED`) over `NEW` so owner
 *   actions are never overwritten by stale caches.
 * - Sorted newest-first by `createdAt` and capped at `maxItems` (default 300) to keep
 *   Upstash & Neon workspace snapshots compact and well below Vercel's 4.5 MB payload ceiling.
 */
import type { PublicStorefrontBookingRecord } from '../../types/domain.ts';

export const DEFAULT_MAX_STOREFRONT_BOOKINGS = 300;
export const UPSTASH_BOOKING_TTL_SECONDS = 60 * 24 * 60 * 60; // 60 days

const STATUS_PRIORITY: Record<PublicStorefrontBookingRecord['status'], number> = {
  NEW: 1,
  CONFIRMED: 2,
  CANCELLED: 3,
};

function getRecordTimestampMs(rec: PublicStorefrontBookingRecord): number {
  const raw = rec.updatedAt || rec.createdAt;
  const ts = Date.parse(raw);
  return Number.isFinite(ts) ? ts : 0;
}

export function pickNewerBookingRecord(
  a: PublicStorefrontBookingRecord,
  b: PublicStorefrontBookingRecord,
): PublicStorefrontBookingRecord {
  const tsA = getRecordTimestampMs(a);
  const tsB = getRecordTimestampMs(b);
  if (tsB > tsA) return b;
  if (tsA > tsB) return a;
  // Same timestamp: prefer owner-processed status over NEW
  if ((STATUS_PRIORITY[b.status] ?? 0) > (STATUS_PRIORITY[a.status] ?? 0)) {
    return b;
  }
  return a;
}

export function mergeStorefrontBookingLists(params: {
  tenantId: string;
  lists: Array<PublicStorefrontBookingRecord[] | undefined | null>;
  maxItems?: number;
}): PublicStorefrontBookingRecord[] {
  const { tenantId, lists, maxItems = DEFAULT_MAX_STOREFRONT_BOOKINGS } = params;
  const byId = new Map<string, PublicStorefrontBookingRecord>();

  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (!item?.id || item.tenantId !== tenantId) continue;
      const existing = byId.get(item.id);
      if (!existing) {
        byId.set(item.id, item);
      } else {
        byId.set(item.id, pickNewerBookingRecord(existing, item));
      }
    }
  }

  return Array.from(byId.values())
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, Math.max(1, maxItems));
}
