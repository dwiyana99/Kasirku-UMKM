import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MAX_STOREFRONT_BOOKINGS,
  UPSTASH_BOOKING_TTL_SECONDS,
  mergeStorefrontBookingLists,
  pickNewerBookingRecord,
} from './booking-sync-merge.ts';
import type { PublicStorefrontBookingRecord } from '../../types/domain.ts';

function makeBooking(
  overrides: Partial<PublicStorefrontBookingRecord> & { id: string },
): PublicStorefrontBookingRecord {
  return {
    bookingCode: 'BK-AA11BB',
    tenantId: 't-kost-1',
    tenantSlug: 'kost-melati',
    vertical: 'KOST_KONTRAKAN',
    bookingType: 'KOST_INQUIRY',
    customerName: 'Budi Santoso',
    customerPhoneWa: '6281234567890',
    resourceId: 'rm-101',
    resourceLabel: 'Kamar 101',
    date: null,
    timeSlot: null,
    durationHours: 1,
    customOptions: null,
    notes: 'Mau survei besok',
    status: 'NEW',
    createdAt: '2026-12-30T08:00:00.000Z',
    ...overrides,
  };
}

describe('Option 2 Hybrid Booking Merge (Upstash + Local + Neon Backup)', () => {
  it('merges bookings across Neon workspace backup and Upstash without duplicates and filters cross-tenant records', () => {
    const neonOld = makeBooking({
      id: 'b-1',
      bookingCode: 'BK-001',
      createdAt: '2026-12-28T08:00:00.000Z',
      status: 'CONFIRMED',
    });
    const upstashNew = makeBooking({
      id: 'b-2',
      bookingCode: 'BK-002',
      createdAt: '2026-12-30T09:00:00.000Z',
      status: 'NEW',
    });
    const otherTenant = makeBooking({
      id: 'b-other',
      tenantId: 't-bakery-99',
      bookingCode: 'BK-999',
      createdAt: '2026-12-30T10:00:00.000Z',
    });

    const merged = mergeStorefrontBookingLists({
      tenantId: 't-kost-1',
      lists: [[neonOld], [upstashNew, otherTenant]],
    });

    assert.equal(merged.length, 2);
    assert.equal(merged[0]?.id, 'b-2');
    assert.equal(merged[1]?.id, 'b-1');
  });

  it('prefers newer updatedAt or owner-confirmed status over stale cache entries', () => {
    const staleNew = makeBooking({
      id: 'b-10',
      status: 'NEW',
      createdAt: '2026-12-30T08:00:00.000Z',
    });
    const ownerConfirmed = makeBooking({
      id: 'b-10',
      status: 'CONFIRMED',
      createdAt: '2026-12-30T08:00:00.000Z',
      updatedAt: '2026-12-30T08:15:00.000Z',
    });

    assert.equal(pickNewerBookingRecord(staleNew, ownerConfirmed).status, 'CONFIRMED');
    assert.equal(pickNewerBookingRecord(ownerConfirmed, staleNew).status, 'CONFIRMED');

    const sameTimestampConfirmed = makeBooking({
      id: 'b-11',
      status: 'CONFIRMED',
      createdAt: '2026-12-30T08:00:00.000Z',
    });
    const sameTimestampNew = makeBooking({
      id: 'b-11',
      status: 'NEW',
      createdAt: '2026-12-30T08:00:00.000Z',
    });
    assert.equal(
      pickNewerBookingRecord(sameTimestampNew, sameTimestampConfirmed).status,
      'CONFIRMED',
    );
  });

  it('uses 60-day Upstash TTL and defaults to keeping the newest 300 bookings per tenant', () => {
    assert.equal(DEFAULT_MAX_STOREFRONT_BOOKINGS, 300);
    assert.equal(UPSTASH_BOOKING_TTL_SECONDS, 60 * 24 * 60 * 60);

    const many = Array.from({ length: 350 }, (_, i) =>
      makeBooking({
        id: `b-${i}`,
        createdAt: new Date(Date.UTC(2026, 10, 1, 0, i)).toISOString(),
      }),
    );
    const merged = mergeStorefrontBookingLists({
      tenantId: 't-kost-1',
      lists: [many],
    });
    assert.equal(merged.length, 300);
    assert.equal(merged[0]?.id, 'b-349');
    assert.equal(merged[299]?.id, 'b-50');
  });
});
