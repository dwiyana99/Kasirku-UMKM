/**
 * Single source of truth for plan comparison matrix & spotlight metadata
 * shared between LandingPage and PackageComparisonModal.
 * Strictly synchronized with HYBRID_PLANS and ADDON_DEFINITIONS in hybrid-pricing.ts.
 */

import type { SubscriptionPlanCode } from '../../types/domain.ts';

export interface PlanComparisonRow {
  category: string;
  label: string;
  hint?: string;
  lite: string | boolean;
  basic: string | boolean;
  pro: string | boolean;
  expert: string | boolean;
}

export interface PlanSpotlightMeta {
  code: SubscriptionPlanCode;
  audience: string;
  summary: string;
  bundleSavingNote: string;
  featuredModules: string[];
}

export const PLAN_SPOTLIGHT_META: Record<SubscriptionPlanCode, PlanSpotlightMeta> = {
  LITE: {
    code: 'LITE',
    audience: 'Cocok untuk usaha perorangan & warung mandiri (1 akun pemilik)',
    summary:
      'Dibuat sederhana agar langsung bisa dipakai jualan tunai setiap hari, mencatat pengeluaran toko, dan melihat untung-rugi usaha tanpa menu yang membingungkan.',
    bundleSavingNote: 'Pilihan paling terjangkau untuk memulai — fitur tambahan bisa dipasang kapan saja.',
    featuredModules: [
      'Kasir tunai harian, tetap jalan saat internet putus, dan bisa tanpa printer struk',
      'Katalog 22 jenis usaha lengkap dengan scan barcode barang pabrik siap pakai',
      'Catatan pengeluaran harian & laporan untung-rugi sederhana',
      'Kirim nota dan pengingat langsung lewat WhatsApp usaha Anda (wa.me)',
    ],
  },
  BASIC: {
    code: 'BASIC',
    audience: 'Cocok untuk toko harian dengan QRIS & tim kecil (hingga 3 staf)',
    summary:
      'Pas untuk usaha yang sudah melayani pembayaran QRIS otomatis, butuh cetak struk thermal, serta ingin berbagi tugas kasir dengan karyawan secara terpantau.',
    bundleSavingNote: 'Lebih hemat Rp5.000/bulan dibanding beli fitur terpisah (Rp104rb) + dapat 3 akun staf.',
    featuredModules: [
      'Semua fitur Paket LITE ditambah hingga 3 akun kasir/staf dengan catatan shift',
      'Pembayaran QRIS Dinamis otomatis (DOKU) & Layar Pelanggan di meja kasir',
      'Cetak struk thermal 58mm/80mm lengkap dengan logo dan catatan toko',
      'Simulasi harga jual (margin, MDR, pajak) & ubah harga banyak barang sekaligus',
    ],
  },
  PRO: {
    code: 'PRO',
    audience: 'Cocok untuk usaha berkembang dengan kontrol stok & tim aktif (hingga 10 staf)',
    summary:
      'Membantu menjaga stok tetap akurat lewat pesanan supplier (PO), resep bahan baku, harga grosir, promo pelanggan, hingga perhitungan komisi pegawai.',
    bundleSavingNote: 'Lebih hemat Rp15.000/bulan dibanding beli fitur terpisah (Rp184rb) + dapat 10 akun staf.',
    featuredModules: [
      'Semua fitur Paket BASIC ditambah hingga 10 akun staf & pantauan selisih shift',
      'Purchase Order (PO) ke supplier, cetak PDF PO, dan catatan hutang tempo',
      'Inventori lengkap: resep bahan baku (BOM), satuan dus-eceran & cek fisik stok',
      'Harga grosir bertingkat, promo diskon, buku kasbon & data pelanggan setia',
    ],
  },
  EXPERT: {
    code: 'EXPERT',
    audience: 'Cocok untuk usaha mapan, CV/PT & pelaporan pajak lengkap (hingga 20 staf)',
    summary:
      'Menyediakan pembukuan akuntansi lengkap sesuai standar SAK EMKM sekaligus alat bantu kepatuhan pajak Indonesia 2026 yang siap digunakan untuk Coretax.',
    bundleSavingNote: 'Lebih hemat Rp20.000/bulan dibanding beli fitur terpisah (Rp289rb) + dapat 20 akun staf.',
    featuredModules: [
      'Semua fitur Paket PRO ditambah hingga 20 akun staf dengan pengaturan hak akses',
      'Laporan keuangan lengkap: Neraca SAK EMKM, Arus Kas, Perubahan Ekuitas & Buku Besar',
      'Penyusutan aset tetap otomatis & perhitungan potongan PPh 21, 23, dan 4(2)',
      'Pantau batas bebas pajak Rp500 juta (PP 20/2026), PPN 11% & Pajak Daerah PBJT',
    ],
  },
};

export const PLAN_COMPARISON_ROWS: PlanComparisonRow[] = [
  {
    category: 'Kapasitas & Tim',
    label: 'Lokasi Usaha / Outlet',
    lite: '1 Lokasi',
    basic: '1 Lokasi',
    pro: '1 Lokasi',
    expert: '1 Lokasi',
  },
  {
    category: 'Kapasitas & Tim',
    label: 'Akun Pemilik & Staf',
    hint: 'Bisa tambah staf (+Rp10rb/staf) atau cabang baru (+Rp59rb/bln)',
    lite: '1 Pemilik',
    basic: 'Hingga 3 Staf',
    pro: 'Hingga 10 Staf',
    expert: 'Hingga 20 Staf',
  },
  {
    category: 'Kasir & Pembayaran',
    label: 'Kasir 22 Jenis Usaha & Mode Offline',
    hint: 'Termasuk katalog barcode siap pakai dan opsi buka/tutup kasir fleksibel',
    lite: true,
    basic: true,
    pro: true,
    expert: true,
  },
  {
    category: 'Kasir & Pembayaran',
    label: 'QRIS Dinamis Otomatis (DOKU) & Layar Pelanggan',
    lite: 'Add-On (+25rb)',
    basic: true,
    pro: true,
    expert: true,
  },
  {
    category: 'Kasir & Pembayaran',
    label: 'Cetak Struk Thermal (58mm / 80mm)',
    hint: 'Semua paket tetap bisa selesai tanpa printer atau kirim nota lewat WA',
    lite: 'Add-On (+15rb)',
    basic: true,
    pro: true,
    expert: true,
  },
  {
    category: 'Kasir & Pembayaran',
    label: 'Kirim Nota & Pengingat via WhatsApp Usaha (wa.me)',
    lite: true,
    basic: true,
    pro: true,
    expert: true,
  },
  {
    category: 'Kasir & Pembayaran',
    label: 'Kirim WhatsApp Otomatis Server (Fonnte)',
    hint: 'Rp35rb (1.000 pesan/bln) atau Rp70rb (10.000 pesan/bln) · bisa ajukan tambah limit',
    lite: 'Add-On (+35rb)',
    basic: 'Add-On (+35rb)',
    pro: 'Add-On (+35rb)',
    expert: 'Add-On (+35rb)',
  },
  {
    category: 'Stok & Pembelian',
    label: 'Kulakan Cepat, Retur & Pantau Stok Menipis',
    lite: true,
    basic: true,
    pro: true,
    expert: true,
  },
  {
    category: 'Stok & Pembelian',
    label: 'Simulasi Harga Jual & Ubah Harga Massal',
    lite: 'Add-On (+15rb)',
    basic: true,
    pro: true,
    expert: true,
  },
  {
    category: 'Stok & Pembelian',
    label: 'Purchase Order (PO Supplier), PDF PO & Hutang Tempo',
    lite: 'Add-On (+25rb)',
    basic: 'Add-On (+25rb)',
    pro: true,
    expert: true,
  },
  {
    category: 'Stok & Pembelian',
    label: 'Inventori Lengkap (Resep Bahan, Dus-Eceran & Opname)',
    lite: 'Add-On (+35rb)',
    basic: 'Add-On (+35rb)',
    pro: true,
    expert: true,
  },
  {
    category: 'Operasional & Pelanggan',
    label: 'Promo Diskon, Harga Grosir, Buku Kasbon & Pelanggan Setia',
    lite: 'Add-On (+25rb)',
    basic: 'Add-On (+25rb)',
    pro: true,
    expert: true,
  },
  {
    category: 'Operasional & Pelanggan',
    label: 'QR Meja Pesan Mandiri, Layar Dapur & Split Bill',
    hint: 'Khusus usaha Restoran dan Kedai Makan',
    lite: 'Add-On (+45rb)',
    basic: 'Add-On (+45rb)',
    pro: 'Add-On (+45rb)',
    expert: 'Add-On (+45rb)',
  },
  {
    category: 'Operasional & Pelanggan',
    label: 'Halaman Profil Usaha & Katalog Online (/toko/usaha)',
    lite: 'Add-On (+25rb)',
    basic: 'Add-On (+25rb)',
    pro: 'Add-On (+25rb)',
    expert: 'Add-On (+25rb)',
  },
  {
    category: 'Pembukuan & Pajak Indonesia',
    label: 'Catat Pengeluaran & Laporan Laba Rugi Sederhana',
    lite: true,
    basic: true,
    pro: true,
    expert: true,
  },
  {
    category: 'Pembukuan & Pajak Indonesia',
    label: 'Akuntansi Lengkap SAK EMKM (Neraca, Arus Kas, Jurnal & Aset)',
    lite: 'Add-On (+75rb)',
    basic: 'Add-On (+75rb)',
    pro: 'Add-On (+75rb)',
    expert: true,
  },
  {
    category: 'Pembukuan & Pajak Indonesia',
    label: 'Pajak DJP 2026 (PP 20/2026, PPN 11%, Coretax) & PBJT Daerah',
    lite: 'Pantau Dasar',
    basic: 'Pantau Dasar',
    pro: 'Add-On (+45rb)',
    expert: true,
  },
];
