/**
 * KasirAkun UMKM — Pure Storefront Booking, Custom Cake Order & Schedule Sync Engine
 *
 * Keeps all public storefront schedule conflict detection, vertical capability mapping,
 * custom cake/food filling presets, and sanitized slot extraction pure and unit-testable.
 * Zero PII (no customer names/phones) is ever exposed in public slot summaries.
 */

import type {
  BusinessVertical,
  PublicBookingCapability,
  PublicBookingSlotSummary,
  PublicStorefrontBookingRecord,
  TenantWorkspaceData,
} from '../../types/domain.ts';

export const DEFAULT_BOOKING_TIME_SLOTS = [
  '08:00',
  '09:00',
  '10:00',
  '11:00',
  '13:00',
  '14:00',
  '15:00',
  '16:00',
  '17:00',
  '18:00',
  '19:00',
  '20:00',
  '21:00',
] as const;

export const DEFAULT_CAKE_FILLING_PRESETS = [
  'Cokelat Lumer',
  'Keju Cream',
  'Stroberi Jam',
  'Tiramisu',
  'Pandan Kaya',
  'Matcha Cream',
  'Nanas / Nastar',
  'Oreo Cookies & Cream',
] as const;

export const DEFAULT_CAKE_SIZE_PRESETS = [
  'Diameter 16 cm',
  'Diameter 20 cm',
  'Diameter 24 cm',
  'Box Isi 6 pcs',
  'Box Isi 12 pcs',
  'Paket Catering / Tampah',
] as const;

const SCHEDULE_BOOKING_VERTICALS = new Set<BusinessVertical>([
  'SEWA_LAPANGAN',
  'HOMESTAY_VILLA',
  'RENTAL_KENDARAAN',
  'SEWA_GARASI',
  'BARBERSHOP',
  'SALON_KECANTIKAN',
  'SPA_WELLNESS',
  'BARBERSHOP_SALON',
  'PET_SHOP',
  'BIMBEL_KURSUS_GYM',
  'CUCI_KENDARAAN',
  'LAUNDRY',
  'RESTORAN',
  'FREELANCE',
]);

export function resolveLandingBookingCapability(
  vertical: BusinessVertical
): PublicBookingCapability {
  if (vertical === 'KOST_KONTRAKAN') return 'KOST_INQUIRY';
  if (vertical === 'BAKERY_CATERING') return 'CUSTOM_CAKE_ORDER';
  if (SCHEDULE_BOOKING_VERTICALS.has(vertical)) return 'SCHEDULE_BOOKING';
  return 'CATALOG_ORDER';
}

export function getBookingCtaLabel(capability: PublicBookingCapability, vertical: BusinessVertical): string {
  switch (capability) {
    case 'KOST_INQUIRY':
      return 'Tanya & Booking Kamar';
    case 'CUSTOM_CAKE_ORDER':
      return 'Pesan Kue Custom / Pre-Order';
    case 'SCHEDULE_BOOKING':
      if (vertical === 'SEWA_LAPANGAN') return 'Booking Jadwal Lapangan';
      if (vertical === 'HOMESTAY_VILLA') return 'Cek Tanggal & Reservasi';
      if (vertical === 'RENTAL_KENDARAAN') return 'Booking Unit Armada';
      if (vertical === 'RESTORAN') return 'Reservasi Meja';
      if (vertical === 'PET_SHOP') return 'Booking Grooming, Treatment & Penitipan';
      if (vertical === 'BARBERSHOP' || vertical === 'SALON_KECANTIKAN' || vertical === 'SPA_WELLNESS' || vertical === 'BARBERSHOP_SALON') {
        return 'Booking Jadwal Layanan';
      }
      return 'Booking Jadwal Online';
    default:
      return 'Pesan Sekarang';
  }
}

function normalizeTimeHHMM(raw?: string | null): string {
  const str = String(raw || '').trim();
  const match = str.match(/(\d{1,2}):(\d{2})/);
  if (!match) return str || 'FULL_DAY';
  return `${String(Math.min(23, Math.max(0, Number(match[1])))).padStart(2, '0')}:${match[2]}`;
}

function expandHourlySlots(startHHMM: string, durationHours = 1): string[] {
  const match = startHHMM.match(/^(\d{2}):(\d{2})$/);
  if (!match) return [startHHMM];
  const startH = Number(match[1]);
  const mm = match[2];
  const count = Math.min(12, Math.max(1, Math.floor(durationHours || 1)));
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const h = startH + i;
    if (h <= 23) {
      out.push(`${String(h).padStart(2, '0')}:${mm}`);
    }
  }
  return out;
}

function expandIsoDateRange(startDateIso: string, nights = 1): string[] {
  const clean = startDateIso.slice(0, 10);
  const parts = clean.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return [clean];
  const count = Math.min(30, Math.max(1, Math.floor(nights || 1)));
  const baseUtc = Date.UTC(parts[0], parts[1] - 1, parts[2]);
  const dates: string[] = [];
  for (let i = 0; i < count; i++) {
    const d = new Date(baseUtc + i * 86_400_000);
    dates.push(d.toISOString().slice(0, 10));
  }
  return dates;
}

export interface PetShopScheduleResource {
  id: string;
  label: string;
  serviceKind: 'GROOMING' | 'TREATMENT' | 'PENITIPAN_HOTEL';
  rateLabel: string;
  rateAmount: string;
  subtitle: string;
}

/**
 * Canonical schedulable resources for PET_SHOP (Grooming, Treatment Hewan, Penitipan / Pet Hotel)
 * reused identically by the internal Pet Shop Ops schedule and public Storefront Booking Modal.
 */
export function buildPetShopBookingResources(
  products: Array<{
    id: string;
    name: string;
    categoryName?: string;
    itemType?: string;
    sellingPrice: string;
    unit?: string;
    isActive?: boolean;
  }> = []
): PetShopScheduleResource[] {
  const serviceProducts = products.filter(
    (p) =>
      p.isActive !== false &&
      (p.itemType === 'SERVICE_FREELANCE' ||
        /grooming|treatment|terapi|spa|mandi|kutu|jamur|penitipan|hotel|boarding/i.test(
          `${p.name} ${p.categoryName || ''}`
        ))
  );

  if (serviceProducts.length > 0) {
    return serviceProducts.map((p) => {
      const text = `${p.name} ${p.categoryName || ''}`;
      const isBoarding = /penitipan|hotel|boarding|kandang|malam/i.test(text);
      const isTreatment = !isBoarding && /treatment|terapi|jamur|kutu|medicated|spa|vitamin|telinga|kuku|vaksin/i.test(text);
      const serviceKind: PetShopScheduleResource['serviceKind'] = isBoarding
        ? 'PENITIPAN_HOTEL'
        : isTreatment
          ? 'TREATMENT'
          : 'GROOMING';
      return {
        id: p.id,
        label: p.name,
        serviceKind,
        rateLabel: isBoarding ? `/ ${p.unit || 'malam'}` : `/ ${p.unit || 'sesi'}`,
        rateAmount: p.sellingPrice,
        subtitle: isBoarding
          ? 'Penitipan Hewan & Pet Hotel'
          : isTreatment
            ? 'Treatment & Terapi Hewan'
            : 'Grooming Hewan Peliharaan',
      };
    });
  }

  return [
    {
      id: 'GROOMING',
      label: 'Grooming Sehat Lengkap',
      serviceKind: 'GROOMING',
      rateLabel: '/ sesi',
      rateAmount: '75000.0000',
      subtitle: 'Grooming Hewan Peliharaan',
    },
    {
      id: 'TREATMENT',
      label: 'Treatment Anti Jamur & Kutu (Medicated Spa)',
      serviceKind: 'TREATMENT',
      rateLabel: '/ sesi',
      rateAmount: '115000.0000',
      subtitle: 'Treatment & Terapi Hewan',
    },
    {
      id: 'PENITIPAN_HOTEL',
      label: 'Penitipan Hewan / Pet Hotel AC',
      serviceKind: 'PENITIPAN_HOTEL',
      rateLabel: '/ malam',
      rateAmount: '85000.0000',
      subtitle: 'Penitipan Hewan & Pet Hotel',
    },
  ];
}

/**
 * Extracts ONLY non-sensitive busy slot markers (resourceId, date, timeSlot, status)
 * from workspace verticalOps + active public bookings so visitors see live synced availability
 * with ZERO customer PII leaked.
 */
export function extractPublicBusySlots(
  workspace: Pick<TenantWorkspaceData, 'verticalOps'>,
  publicBookings: PublicStorefrontBookingRecord[] = []
): PublicBookingSlotSummary[] {
  const slots: PublicBookingSlotSummary[] = [];
  const ops = workspace.verticalOps;

  if (ops?.courtBookings) {
    const courtNames = new Map((ops.sportsCourts ?? []).map((c) => [c.id, c.name]));
    for (const b of ops.courtBookings) {
      if (b.status === 'BATAL') continue;
      const start = `${String(b.startHour).padStart(2, '0')}:00`;
      for (const slotTime of expandHourlySlots(start, b.durationHours ?? 1)) {
        slots.push({
          resourceId: b.courtId,
          resourceLabel: courtNames.get(b.courtId) ?? b.courtName ?? b.courtId,
          date: b.bookingDate,
          timeSlot: slotTime,
          status: 'BOOKED',
        });
      }
    }
  }

  if (ops?.homestayBookings) {
    const unitNames = new Map((ops.homestayUnits ?? []).map((u) => [u.id, u.name]));
    for (const b of ops.homestayBookings) {
      if (b.status === 'CHECK_OUT' || b.status === 'CLEANING') continue;
      slots.push({
        resourceId: b.unitId,
        resourceLabel: unitNames.get(b.unitId) ?? b.unitName ?? b.unitId,
        date: b.checkInDate.slice(0, 10),
        timeSlot:
          b.bookingMode === 'PER_SLOT_JAM' && b.checkInDate.includes('T')
            ? normalizeTimeHHMM(b.checkInDate.split('T')[1] ?? '09:00')
            : 'FULL_DAY',
        status: 'BOOKED',
      });
    }
  }

  if (ops?.rentalContracts) {
    const vehicleNames = new Map((ops.rentalVehicles ?? []).map((v) => [v.id, v.name]));
    for (const r of ops.rentalContracts) {
      if (r.status === 'RETURNED') continue;
      slots.push({
        resourceId: r.vehicleId,
        resourceLabel: vehicleNames.get(r.vehicleId) ?? r.vehicleName ?? r.vehicleId,
        date: r.startDateTime.slice(0, 10),
        timeSlot: 'FULL_DAY',
        status: 'BOOKED',
      });
    }
  }

  if (ops?.petAppointments) {
    for (const appt of ops.petAppointments) {
      if (appt.status === 'SELESAI') continue;
      if (appt.serviceKind === 'PENITIPAN_HOTEL') {
        const boardingResourceId = appt.resourceId || (appt.cageNumber ? `KANDANG:${appt.cageNumber}` : 'PENITIPAN_HOTEL');
        for (const dayIso of expandIsoDateRange(appt.checkInDate, appt.nights ?? 1)) {
          slots.push({
            resourceId: boardingResourceId,
            resourceLabel: appt.packageName || 'Penitipan Hewan',
            date: dayIso,
            timeSlot: 'FULL_DAY',
            status: 'BOOKED',
          });
        }
      } else {
        const baseSlot = appt.scheduledTime ? normalizeTimeHHMM(appt.scheduledTime) : '10:00';
        const petResourceId = appt.resourceId || appt.serviceKind;
        for (const slotTime of expandHourlySlots(baseSlot, appt.durationHours ?? 1)) {
          slots.push({
            resourceId: petResourceId,
            resourceLabel: appt.packageName || (appt.serviceKind === 'TREATMENT' ? 'Treatment Hewan' : 'Grooming Hewan'),
            date: appt.checkInDate.slice(0, 10),
            timeSlot: slotTime,
            status: 'BOOKED',
          });
        }
      }
    }
  }

  for (const pb of publicBookings) {
    if (pb.status === 'CANCELLED' || !pb.date) continue;
    const baseTime = pb.timeSlot ? normalizeTimeHHMM(pb.timeSlot) : 'FULL_DAY';
    const expanded =
      baseTime !== 'FULL_DAY' ? expandHourlySlots(baseTime, pb.durationHours ?? 1) : ['FULL_DAY'];
    for (const slotTime of expanded) {
      slots.push({
        resourceId: pb.resourceId || 'GENERAL',
        resourceLabel: pb.resourceLabel || 'Jadwal Umum',
        date: pb.date,
        timeSlot: slotTime,
        status: pb.status === 'CONFIRMED' ? 'BOOKED' : 'PENDING',
      });
    }
  }

  return slots;
}

export function hasScheduleSlotConflict(
  existingSlots: PublicBookingSlotSummary[],
  candidate: {
    resourceId?: string | null;
    date?: string | null;
    timeSlot?: string | null;
    durationHours?: number | null;
  }
): boolean {
  if (!candidate.date) return false;
  const targetResource = (candidate.resourceId || 'GENERAL').trim();
  const baseTime = candidate.timeSlot ? normalizeTimeHHMM(candidate.timeSlot) : 'FULL_DAY';
  const candidateTimes =
    baseTime !== 'FULL_DAY'
      ? expandHourlySlots(baseTime, candidate.durationHours ?? 1)
      : ['FULL_DAY'];

  for (const slot of existingSlots) {
    if (slot.date !== candidate.date) continue;
    if (slot.resourceId !== targetResource) continue;
    if (slot.timeSlot === 'FULL_DAY' || candidateTimes.includes('FULL_DAY')) {
      return true;
    }
    if (candidateTimes.includes(slot.timeSlot)) {
      return true;
    }
  }
  return false;
}

export function formatBookingSummaryForWa(params: {
  tenantName: string;
  bookingCode: string;
  bookingType: PublicStorefrontBookingRecord['bookingType'];
  customerName: string;
  customerPhoneWa: string;
  resourceLabel?: string | null;
  date?: string | null;
  timeSlot?: string | null;
  customOptions?: PublicStorefrontBookingRecord['customOptions'];
  notes?: string | null;
}): string {
  const lines: string[] = [
    `Halo *${params.tenantName}*, saya baru mengajukan booking dari halaman profil usaha:`,
    `Kode Booking: *${params.bookingCode}*`,
    `Nama: ${params.customerName}`,
    `No. WA: ${params.customerPhoneWa}`,
  ];
  if (params.bookingType === 'KOST_INQUIRY') {
    if (params.resourceLabel) lines.push(`Kamar diminati: *${params.resourceLabel}*`);
    if (params.date) lines.push(`Rencana masuk / survei: ${params.date}`);
  } else if (params.bookingType === 'CUSTOM_CAKE_ORDER') {
    const opt = params.customOptions;
    if (opt?.itemName || params.resourceLabel) {
      lines.push(`Menu / Kue: *${opt?.itemName || params.resourceLabel}*`);
    }
    if (opt?.filling) lines.push(`Isian / Filling: ${opt.filling}`);
    if (opt?.size) lines.push(`Ukuran / Porsi: ${opt.size}`);
    if (opt?.qty && opt.qty > 1) lines.push(`Jumlah: ${opt.qty}`);
    if (opt?.greetingText) lines.push(`Tulisan Ucapan: "${opt.greetingText}"`);
    if (opt?.deliveryMode) {
      lines.push(`Pengambilan: ${opt.deliveryMode === 'DELIVERY' ? 'Diantar' : 'Ambil di Toko'}`);
    }
    if (params.date) {
      lines.push(`Tanggal Ambil/Kirim: ${params.date}${params.timeSlot ? ` pukul ${params.timeSlot}` : ''}`);
    }
  } else {
    if (params.resourceLabel) lines.push(`Unit / Layanan: *${params.resourceLabel}*`);
    if (params.date) {
      lines.push(`Jadwal: ${params.date}${params.timeSlot ? ` · ${params.timeSlot}` : ''}`);
    }
  }
  if (params.notes) lines.push(`Catatan: ${params.notes}`);
  lines.push('Mohon konfirmasinya. Terima kasih!');
  return lines.join('\n');
}
