import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  extractPublicBusySlots,
  formatBookingSummaryForWa,
  hasScheduleSlotConflict,
  resolveLandingBookingCapability,
} from './booking-engine.ts';

describe('landing booking-engine (synced schedule, custom cake, Kost inquiry)', () => {
  it('classifies UMKM verticals into appropriate landing booking capabilities', () => {
    assert.equal(resolveLandingBookingCapability('KOST_KONTRAKAN'), 'KOST_INQUIRY');
    assert.equal(resolveLandingBookingCapability('BAKERY_CATERING'), 'CUSTOM_CAKE_ORDER');
    assert.equal(resolveLandingBookingCapability('SEWA_LAPANGAN'), 'SCHEDULE_BOOKING');
    assert.equal(resolveLandingBookingCapability('HOMESTAY_VILLA'), 'SCHEDULE_BOOKING');
    assert.equal(resolveLandingBookingCapability('BARBERSHOP'), 'SCHEDULE_BOOKING');
    assert.equal(resolveLandingBookingCapability('WARUNG_SEMBAKO'), 'CATALOG_ORDER');
  });

  it('extracts sanitized busy slots without PII and detects overlapping schedule conflicts', () => {
    const busy = extractPublicBusySlots(
      {
        verticalOps: {
          sportsCourts: [{ id: 'c1', name: 'Lapangan Futsal A', sportType: 'FUTSAL', hourlyRate: '150000', isActive: true }],
          courtBookings: [
            {
              id: 'cb1',
              bookingCode: 'CB-001',
              courtId: 'c1',
              courtName: 'Lapangan Futsal A',
              sportType: 'FUTSAL',
              customerName: 'Budi Rahasia',
              customerPhone: '08123456789',
              bookingDate: '2026-12-31',
              startHour: 18,
              durationHours: 2,
              equipmentFee: '0',
              totalAmount: '300000',
              dpAmount: '100000',
              remainingAmount: '200000',
              status: 'BOOKED_DP',
              createdAt: '2026-12-30T00:00:00Z',
            },
          ],
        },
      },
      []
    );

    assert.equal(busy.length, 2);
    assert.deepEqual(
      busy.map((s) => s.timeSlot),
      ['18:00', '19:00']
    );
    // Ensure zero PII in slot object
    assert.equal('customerName' in (busy[0] as unknown as Record<string, unknown>), false);

    assert.equal(
      hasScheduleSlotConflict(busy, {
        resourceId: 'c1',
        date: '2026-12-31',
        timeSlot: '19:00',
        durationHours: 1,
      }),
      true
    );
    assert.equal(
      hasScheduleSlotConflict(busy, {
        resourceId: 'c1',
        date: '2026-12-31',
        timeSlot: '20:00',
        durationHours: 1,
      }),
      false
    );
  });

  it('formats custom cake order summary with filling, size, and greeting cleanly', () => {
    const text = formatBookingSummaryForWa({
      tenantName: 'Dapur Kue Manis',
      bookingCode: 'BK-778899',
      bookingType: 'CUSTOM_CAKE_ORDER',
      customerName: 'Siti Aminah',
      customerPhoneWa: '6281234567890',
      resourceLabel: 'Kue Tart Ulang Tahun',
      date: '2026-12-31',
      timeSlot: '15:00',
      customOptions: {
        itemName: 'Kue Tart Ulang Tahun',
        filling: 'Cokelat Lumer',
        size: 'Diameter 20 cm',
        greetingText: 'Selamat Ulang Tahun Ibu',
        deliveryMode: 'PICKUP',
        qty: 1,
      },
    });
    assert.match(text, /BK-778899/);
    assert.match(text, /Cokelat Lumer/);
    assert.match(text, /Diameter 20 cm/);
    assert.match(text, /Selamat Ulang Tahun Ibu/);
  });
});
