/**
 * Vertical-aware File Upload Policy for KasirAkun UMKM.
 *
 * Rules:
 * 1. Delivery / purchase receipt proof uploads are temporarily closed across all verticals;
 *    users record the receipt/invoice number and keep physical/manual proof files offline.
 * 2. Product / menu / service image uploads are ONLY enabled for business verticals that
 *    genuinely showcase visual items (restaurants, cafes, bakeries, fashion, salons/barbers,
 *    spa, homestay/villa, vehicle rentals, sports venues, freelance services, pet shops).
 *    Operational / commodity verticals (warung sembako, toko kelontong, bangunan, buah/sayur,
 *    dupa, frozen food, laundry, cuci kendaraan, kost catalog, peternakan, dll.) keep the
 *    catalog image upload module turned OFF for speed and storage efficiency.
 * 3. Room / property showcase photos are optionally available for Homestay/Villa & Kost rooms.
 */
import type { BusinessVertical } from '../../types/domain.ts';

/**
 * Temporarily disabled globally: delivery proofs, purchase receipts, and handover proofs
 * are archived manually outside cloud file uploads.
 */
export const DELIVERY_PROOF_UPLOAD_ENABLED = false;

export const VISUAL_CATALOG_PHOTO_VERTICALS: ReadonlySet<BusinessVertical> = new Set<BusinessVertical>([
  'RESTORAN',
  'KEDAI_MAKAN',
  'BAKERY_CATERING',
  'TOKO_FASHION',
  'BARBERSHOP',
  'SALON_KECANTIKAN',
  'SPA_WELLNESS',
  'BARBERSHOP_SALON',
  'HOMESTAY_VILLA',
  'RENTAL_KENDARAAN',
  'SEWA_LAPANGAN',
  'FREELANCE',
  'PET_SHOP',
]);

export const ROOM_SHOWCASE_PHOTO_VERTICALS: ReadonlySet<BusinessVertical> = new Set<BusinessVertical>([
  'HOMESTAY_VILLA',
  'KOST_KONTRAKAN',
]);

export function allowsDeliveryProofUpload(): boolean {
  return DELIVERY_PROOF_UPLOAD_ENABLED;
}

export function allowsCatalogItemPhotoUpload(vertical: BusinessVertical): boolean {
  return VISUAL_CATALOG_PHOTO_VERTICALS.has(vertical);
}

export function allowsRoomShowcasePhotoUpload(vertical: BusinessVertical): boolean {
  return ROOM_SHOWCASE_PHOTO_VERTICALS.has(vertical);
}

export function getCatalogPhotoFieldLabel(vertical: BusinessVertical): string {
  if (vertical === 'RESTORAN' || vertical === 'KEDAI_MAKAN' || vertical === 'BAKERY_CATERING') {
    return 'Foto Menu / Hidangan (Opsional)';
  }
  if (vertical === 'HOMESTAY_VILLA') {
    return 'Foto Kamar / Unit Villa (Opsional)';
  }
  if (vertical === 'RENTAL_KENDARAAN') {
    return 'Foto Unit Kendaraan (Opsional)';
  }
  if (vertical === 'SEWA_LAPANGAN') {
    return 'Foto Lapangan / Arena (Opsional)';
  }
  if (
    vertical === 'BARBERSHOP' ||
    vertical === 'SALON_KECANTIKAN' ||
    vertical === 'SPA_WELLNESS' ||
    vertical === 'BARBERSHOP_SALON' ||
    vertical === 'FREELANCE'
  ) {
    return 'Foto Produk Jasa / Layanan (Opsional)';
  }
  return 'Foto Produk (Opsional)';
}
