/**
 * Single source of truth for plan comparison matrix & spotlight metadata
 * shared between LandingPage and PackageComparisonModal.
 * Simplified strictly to 2 active plans: BASIC (Rp49rb/bln) & PRO (Rp99rb/bln).
 */

import type { ActiveSubscriptionPlanCode, SubscriptionPlanCode } from '../../types/domain.ts';
import { normalizeSubscriptionPlanCode } from './hybrid-pricing.ts';

export interface PlanComparisonRow {
  category: string;
  label: string;
  hint?: string;
  basic: string | boolean;
  pro: string | boolean;
  /** Legacy fields kept equal to basic/pro for backward-compatible readers */
  lite?: string | boolean;
  expert?: string | boolean;
}

export interface PlanSpotlightMeta {
  code: ActiveSubscriptionPlanCode;
  audience: string;
  summary: string;
  bundleSavingNote: string;
  featuredModules: string[];
}

const BASIC_META: PlanSpotlightMeta = {
  code: 'BASIC',
  audience: 'Cocok untuk usaha harian & tim kecil (hingga 2 orang termasuk pemilik)',
  summary:
    'Semua fitur jualan harian sudah langsung aktif: kasir Tunai & QRIS Instan Statis, cetak struk 58mm/80mm, simulasi harga jual, promo & pelanggan, hingga pajak UMKM sederhana.',
  bundleSavingNote: 'Rp49.000/bulan atau lebih hemat Rp490.000/tahun (gratis 2 bulan).',
  featuredModules: [
    'Hingga 2 akun (Pemilik + 1 Pegawai) pada 1 lokasi usaha',
    'Kasir 25 jenis UMKM (barcode, timbangan & non-barcode), Bayar Tunai & QRIS Instan Statis',
    'Cetak struk 58mm/80mm, unduh PDF & kirim bukti transaksi ke WhatsApp',
    'Simulasi harga jual, promo diskon berbatas waktu, harga grosir & data pelanggan',
    'Pajak UMKM sederhana (pantau batas omzet Rp500 Juta & PPh Final 0,5%) + Laporan Laba & Kas',
  ],
};

const PRO_META: PlanSpotlightMeta = {
  code: 'PRO',
  audience: 'Cocok untuk usaha berkembang dengan kontrol stok & pembukuan lengkap (hingga 4 orang termasuk pemilik)',
  summary:
    'Semua fitur Paket Basic ditambah Pergudangan Pro (stok gudang vs rak, stok opname, analisis FMI/SMI/DMI), Pembukuan Pro SAK EMKM lengkap, dan Perhitungan Pajak Pro.',
  bundleSavingNote: 'Rp99.000/bulan atau lebih hemat Rp990.000/tahun (gratis 2 bulan).',
  featuredModules: [
    'Semua fitur Paket Basic + hingga 4 akun (Pemilik + 3 Pegawai) & pantauan shift kasir',
    'Pergudangan Pro: pisahkan Sisa Stok Gudang & Stok di Rak, pindah stok rak & Stok Opname',
    'Analisis Barang FMI (Laris), SMI (Sedang) & DMI (Kurang Laku) otomatis + Pesanan Supplier (PO)',
    'Pembukuan Pro Lengkap: Neraca Usaha, Arus Kas, Buku Besar, Jurnal Umum & Penyusutan Aset',
    'Perhitungan Pajak Pro: PPN 11%, Pajak Daerah (PB1/PBJT), PPh Jasa/Sewa & Rekap Coretax',
  ],
};

export const PLAN_SPOTLIGHT_META: Record<SubscriptionPlanCode, PlanSpotlightMeta> = {
  BASIC: BASIC_META,
  PRO: PRO_META,
  LITE: BASIC_META,
  EXPERT: PRO_META,
};

export function getPlanSpotlightMeta(code?: SubscriptionPlanCode | string | null): PlanSpotlightMeta {
  return normalizeSubscriptionPlanCode(code) === 'PRO' ? PRO_META : BASIC_META;
}

export const PLAN_COMPARISON_ROWS: PlanComparisonRow[] = [
  {
    category: 'Kapasitas & Tim',
    label: 'Lokasi Usaha Utama',
    hint: 'Bisa tambah Gudang (+29rb/bln) atau Cabang (+49rb/bln) kapan saja',
    basic: '1 Lokasi',
    pro: '1 Lokasi',
    lite: '1 Lokasi',
    expert: '1 Lokasi',
  },
  {
    category: 'Kapasitas & Tim',
    label: 'Kuota Pegawai (Termasuk Pemilik)',
    hint: 'Butuh lebih banyak? Tambah +1 Pegawai hanya Rp9rb/bln',
    basic: 'Hingga 2 Orang',
    pro: 'Hingga 4 Orang',
    lite: 'Hingga 2 Orang',
    expert: 'Hingga 4 Orang',
  },
  {
    category: 'Kasir & Pembayaran',
    label: 'Kasir 25 Jenis UMKM (Barcode, Timbangan 3-Mode & Tanpa Barcode) + Offline',
    basic: true,
    pro: true,
    lite: true,
    expert: true,
  },
  {
    category: 'Kasir & Pembayaran',
    label: 'Bayar Tunai & QRIS Instan (QRIS Statis Toko + Verifikasi Manual Kasir)',
    hint: 'Bebas dipakai tanpa biaya gateway tambahan; QRIS Dinamis DOKU tersedia sebagai add-on',
    basic: true,
    pro: true,
    lite: true,
    expert: true,
  },
  {
    category: 'Kasir & Pembayaran',
    label: 'Cetak Struk Printer 58mm/80mm, Unduh PDF & Bagikan ke WhatsApp',
    basic: true,
    pro: true,
    lite: true,
    expert: true,
  },
  {
    category: 'Kasir & Pembayaran',
    label: 'Simulasi Harga Jual, Promo & Diskon Berbatas Waktu, Harga Grosir & Pelanggan',
    basic: true,
    pro: true,
    lite: true,
    expert: true,
  },
  {
    category: 'Pergudangan & Stok',
    label: 'Belanja Stok (Kulakan), Retur & Peringatan Stok Menipis',
    basic: true,
    pro: true,
    lite: true,
    expert: true,
  },
  {
    category: 'Pergudangan & Stok',
    label: 'Pergudangan Pro: Sisa Stok Gudang vs Stok di Rak & Perhitungan Stok Opname',
    basic: 'Add-On (+29rb)',
    pro: true,
    lite: 'Add-On (+29rb)',
    expert: true,
  },
  {
    category: 'Pergudangan & Stok',
    label: 'Analisis Perputaran Barang FMI (Laris), SMI (Sedang) & DMI (Kurang Laku)',
    basic: 'Add-On (+29rb)',
    pro: true,
    lite: 'Add-On (+29rb)',
    expert: true,
  },
  {
    category: 'Pergudangan & Stok',
    label: 'Pesanan Supplier (PO), Cetak PDF Pesanan & Catatan Hutang Tempo',
    basic: 'Add-On (+19rb)',
    pro: true,
    lite: 'Add-On (+19rb)',
    expert: true,
  },
  {
    category: 'Pembukuan & Pajak Indonesia',
    label: 'Pajak UMKM Sederhana (Pantau Omzet Rp500 Juta & PPh Final 0,5%) + Laba & Kas',
    basic: true,
    pro: true,
    lite: true,
    expert: true,
  },
  {
    category: 'Pembukuan & Pajak Indonesia',
    label: 'Pembukuan Pro Lengkap (Neraca, Arus Kas, Buku Besar, Jurnal & Penyusutan Aset)',
    basic: 'Add-On (+29rb)',
    pro: true,
    lite: 'Add-On (+29rb)',
    expert: true,
  },
  {
    category: 'Pembukuan & Pajak Indonesia',
    label: 'Perhitungan Pajak Pro (PPN 11%, Pajak Daerah PB1/PBJT, PPh & Rekap Coretax)',
    basic: 'Add-On (+25rb)',
    pro: true,
    lite: 'Add-On (+25rb)',
    expert: true,
  },
  {
    category: 'Modul Tambahan (Add-On)',
    label: 'Tambah Gudang (+29rb), Cabang (+49rb), Landing Page (+19rb), Pegawai (+9rb)',
    basic: 'Add-On',
    pro: 'Add-On',
    lite: 'Add-On',
    expert: 'Add-On',
  },
  {
    category: 'Modul Tambahan (Add-On)',
    label: 'Tambah QR Meja Pesan Mandiri & Layar Dapur (KDS)',
    hint: 'Khusus usaha Restoran, Kedai Makan & Kafe',
    basic: 'Add-On (+39rb)',
    pro: 'Add-On (+39rb)',
    lite: 'Add-On (+39rb)',
    expert: 'Add-On (+39rb)',
  },
  {
    category: 'Modul Tambahan (Add-On)',
    label: 'QRIS Dinamis Otomatis (DOKU) & Layar Pelanggan',
    basic: 'Add-On (+19rb)',
    pro: 'Add-On (+19rb)',
    lite: 'Add-On (+19rb)',
    expert: 'Add-On (+19rb)',
  },
  {
    category: 'Modul Tambahan (Add-On)',
    label: 'WhatsApp Otomatis (Kirim Struk & Tagihan Fonnte)',
    basic: 'Add-On (+35rb)',
    pro: 'Add-On (+35rb)',
    lite: 'Add-On (+35rb)',
    expert: 'Add-On (+35rb)',
  },
];
