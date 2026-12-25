import type { AddOnModuleCode } from '../../types/domain.ts';
import { ADDON_DEFINITIONS, type AddOnDefinition } from './hybrid-pricing.ts';

export type AddOnUiCategory =
  | 'ALL'
  | 'KASIR_RESTO'
  | 'STOK_CABANG'
  | 'KEUANGAN_PAJAK'
  | 'PROMO_ONLINE';

export type AddOnIconKey =
  | 'qris'
  | 'printer'
  | 'calculator'
  | 'po'
  | 'inventory'
  | 'promo'
  | 'resto'
  | 'wa'
  | 'accounting'
  | 'tax'
  | 'branch'
  | 'staff'
  | 'landing';

export interface AddOnUiMetadata {
  category: Exclude<AddOnUiCategory, 'ALL'>;
  categoryLabel: string;
  iconKey: AddOnIconKey;
  benefitHeadline: string;
  suitableFor: string;
}

export const ADDON_CATEGORY_TABS: Array<{ id: AddOnUiCategory; label: string }> = [
  { id: 'ALL', label: 'Semua Fitur' },
  { id: 'KASIR_RESTO', label: 'Kasir & Kuliner' },
  { id: 'STOK_CABANG', label: 'Stok & Cabang' },
  { id: 'KEUANGAN_PAJAK', label: 'Harga & Pajak' },
  { id: 'PROMO_ONLINE', label: 'Promo & Online' },
];

export const ADDON_UI_META: Record<AddOnModuleCode, AddOnUiMetadata> = {
  ADDON_NON_CASH_PAYMENT: {
    category: 'KASIR_RESTO',
    categoryLabel: 'Kasir & Kuliner',
    iconKey: 'qris',
    benefitHeadline: 'Pembayaran QRIS otomatis + Layar Pelanggan',
    suitableFor: 'Cocok untuk semua kasir non-tunai',
  },
  ADDON_THERMAL_RECEIPT: {
    category: 'KASIR_RESTO',
    categoryLabel: 'Kasir & Kuliner',
    iconKey: 'printer',
    benefitHeadline: 'Cetak struk Bluetooth/USB 58mm & 80mm',
    suitableFor: 'Warung, toko, kedai & laundry',
  },
  ADDON_RESTO_QR_KDS: {
    category: 'KASIR_RESTO',
    categoryLabel: 'Kasir & Kuliner',
    iconKey: 'resto',
    benefitHeadline: 'QR Meja pesan mandiri, Layar Dapur & Pisah Tagihan',
    suitableFor: 'Khusus Kedai Makan & Restoran',
  },
  ADDON_PURCHASE_ORDER: {
    category: 'STOK_CABANG',
    categoryLabel: 'Stok & Cabang',
    iconKey: 'po',
    benefitHeadline: 'Surat pesanan supplier PDF, ongkir & jatuh tempo hutang',
    suitableFor: 'Toko retail, sembako & bangunan',
  },
  ADDON_INVENTORY_PRO: {
    category: 'STOK_CABANG',
    categoryLabel: 'Stok & Cabang',
    iconKey: 'inventory',
    benefitHeadline: 'Resep bahan baku, satuan dus/pcs & cek fisik stok',
    suitableFor: 'Kuliner, produksi & toko grosir',
  },
  ADDON_EXTRA_WAREHOUSE: {
    category: 'STOK_CABANG',
    categoryLabel: 'Stok & Cabang',
    iconKey: 'inventory',
    benefitHeadline: 'Tambah +1 gudang penyimpanan terpisah untuk stok induk',
    suitableFor: 'Toko grosir & usaha dengan gudang terpisah dari rak',
  },
  ADDON_EXTRA_BRANCH: {
    category: 'STOK_CABANG',
    categoryLabel: 'Stok & Cabang',
    iconKey: 'branch',
    benefitHeadline: 'Tambah +1 cabang usaha & kirim stok antar cabang',
    suitableFor: 'Usaha dengan lebih dari 1 lokasi',
  },
  ADDON_EXTRA_STAFF: {
    category: 'STOK_CABANG',
    categoryLabel: 'Stok & Cabang',
    iconKey: 'staff',
    benefitHeadline: 'Tambah +1 akun kasir/gudang dengan batas akses',
    suitableFor: 'Toko dengan pergantian shift tim',
  },
  ADDON_PRICING_SIMULATOR: {
    category: 'KEUANGAN_PAJAK',
    categoryLabel: 'Harga & Pajak',
    iconKey: 'calculator',
    benefitHeadline: 'Hitung untung aman & ubah harga banyak barang sekaligus',
    suitableFor: 'Agar harga jual selalu untung dan tidak salah hitung',
  },
  ADDON_ACCOUNTING_PRO: {
    category: 'KEUANGAN_PAJAK',
    categoryLabel: 'Harga & Pajak',
    iconKey: 'accounting',
    benefitHeadline: 'Neraca Usaha, Arus Kas & penyusutan peralatan',
    suitableFor: 'Pembukuan lengkap siap pengajuan modal bank',
  },
  ADDON_TAX_CORETAX: {
    category: 'KEUANGAN_PAJAK',
    categoryLabel: 'Harga & Pajak',
    iconKey: 'tax',
    benefitHeadline: 'Pantau batas bebas pajak Rp500 Juta & pajak daerah',
    suitableFor: 'Rekap pajak UMKM 2026 siap lapor',
  },
  ADDON_PROMO_CRM: {
    category: 'PROMO_ONLINE',
    categoryLabel: 'Promo & Online',
    iconKey: 'promo',
    benefitHeadline: 'Harga grosir, diskon paket, poin & buku kasbon',
    suitableFor: 'Membuat pelanggan lebih sering belanja kembali',
  },
  ADDON_WA_FONNTE: {
    category: 'PROMO_ONLINE',
    categoryLabel: 'Promo & Online',
    iconKey: 'wa',
    benefitHeadline: 'Kirim nota & tagihan WhatsApp otomatis',
    suitableFor: 'Tersedia kuota 1.000 & 10.000 pesan/bln',
  },
  ADDON_LANDING_PAGE: {
    category: 'PROMO_ONLINE',
    categoryLabel: 'Promo & Online',
    iconKey: 'landing',
    benefitHeadline: 'Halaman profil usaha & katalog belanja online',
    suitableFor: 'Gratis bantuan penyiapan awal dari tim kami',
  },
};

export interface AddOnShowcaseItem extends AddOnDefinition {
  meta: AddOnUiMetadata;
}

export function filterAddOnsByCategory(
  category: AddOnUiCategory,
  options?: { excludeCodes?: AddOnModuleCode[] }
): AddOnShowcaseItem[] {
  const excluded = new Set(options?.excludeCodes ?? []);
  return ADDON_DEFINITIONS.filter((def) => !excluded.has(def.code))
    .map((def) => ({
      ...def,
      meta: ADDON_UI_META[def.code],
    }))
    .filter((item) => category === 'ALL' || item.meta.category === category);
}

export function chunkItemsIntoSlides<T>(items: T[], perSlide: number): T[][] {
  const safePerSlide = Math.max(1, Math.floor(perSlide));
  const slides: T[][] = [];
  for (let i = 0; i < items.length; i += safePerSlide) {
    slides.push(items.slice(i, i + safePerSlide));
  }
  return slides;
}
