import test from 'node:test';
import assert from 'node:assert/strict';
import {
  allowsCatalogItemPhotoUpload,
  allowsDeliveryProofUpload,
  allowsRoomShowcasePhotoUpload,
  getCatalogPhotoFieldLabel,
} from './media-upload-policy.ts';
import type { BusinessVertical } from '../../types/domain.ts';

test('delivery and purchase receipt proof upload is temporarily disabled globally', () => {
  assert.equal(allowsDeliveryProofUpload(), false);
});

test('catalog item photo upload is enabled ONLY for visual menu, property showcase, fashion, and visual service verticals', () => {
  const enabledVerticals: BusinessVertical[] = [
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
  ];

  const disabledVerticals: BusinessVertical[] = [
    'WARUNG_SEMBAKO',
    'TOKO_RETAIL',
    'TOKO_BANGUNAN',
    'TOKO_BUAH_SAYUR',
    'TOKO_DUPA_SEMBAHYANG',
    'TOKO_FROZEN_FOOD',
    'MANUFAKTUR_KECIL',
    'LAUNDRY',
    'CUCI_KENDARAAN',
    'BIMBEL_KURSUS_GYM',
    'SEWA_GARASI',
    'KOST_KONTRAKAN',
    'PETERNAKAN_PERTANIAN',
  ];

  for (const v of enabledVerticals) {
    assert.equal(allowsCatalogItemPhotoUpload(v), true, `Expected ${v} to allow catalog photo upload`);
  }
  for (const v of disabledVerticals) {
    assert.equal(allowsCatalogItemPhotoUpload(v), false, `Expected ${v} to disable catalog photo upload`);
  }
});

test('room showcase photo upload is allowed for Homestay/Villa and Kost rooms only', () => {
  assert.equal(allowsRoomShowcasePhotoUpload('HOMESTAY_VILLA'), true);
  assert.equal(allowsRoomShowcasePhotoUpload('KOST_KONTRAKAN'), true);
  assert.equal(allowsRoomShowcasePhotoUpload('WARUNG_SEMBAKO'), false);
  assert.equal(allowsRoomShowcasePhotoUpload('RESTORAN'), false);
});

test('getCatalogPhotoFieldLabel returns natural Indonesian labels per vertical', () => {
  assert.equal(getCatalogPhotoFieldLabel('RESTORAN'), 'Foto Menu / Hidangan (Opsional)');
  assert.equal(getCatalogPhotoFieldLabel('HOMESTAY_VILLA'), 'Foto Kamar / Unit Villa (Opsional)');
  assert.equal(getCatalogPhotoFieldLabel('FREELANCE'), 'Foto Produk Jasa / Layanan (Opsional)');
});
