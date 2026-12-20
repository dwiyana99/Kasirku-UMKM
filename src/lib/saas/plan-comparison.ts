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
      'Katalog 22 jenis usaha lengkap dengan scan barcode barang siap pakai',
      'Catatan pengeluaran harian & laporan untung-rugi sederhana',
      'Unduh bukti transaksi PDF & bagikan langsung ke WhatsApp pelanggan',
    ],
  },
  BASIC: {
    code: 'BASIC',
    audience: 'Cocok untuk toko harian dengan cetak struk & tim kecil (hingga 3 staf)',
    summary:
      'Pas untuk usaha yang butuh cetak struk, simulasi harga jual, serta ingin berbagi tugas kasir dengan karyawan secara terpantau.',
    bundleSavingNote: 'Lebih hemat dibanding beli fitur terpisah + dapat hingga 3 akun staf.',
    featuredModules: [
      'Semua fitur Paket LITE ditambah hingga 3 akun kasir/staf dengan catatan shift',
      'Pembayaran QRIS Dinamis otomatis & Layar Pelanggan di meja kasir',
      'Cetak struk 58mm/80mm lengkap dengan logo dan catatan toko',
      'Simulasi harga jual (modal & margin aman) serta ubah harga banyak barang sekaligus',
    ],
  },
  PRO: {
    code: 'PRO',
    audience: 'Cocok untuk usaha berkembang dengan kontrol stok & tim aktif (hingga 10 staf)',
    summary:
      'Membantu menjaga stok tetap akurat lewat pesanan supplier, resep bahan baku, harga grosir, promo pelanggan, hingga perhitungan komisi pegawai.',
    bundleSavingNote: 'Lebih hemat dibanding beli fitur terpisah + dapat hingga 10 akun staf.',
    featuredModules: [
      'Semua fitur Paket BASIC ditambah hingga 10 akun staf & pantauan selisih laci kasir',
      'Pesanan ke supplier, cetak PDF pesanan, dan catatan hutang tempo',
      'Stok lengkap: resep bahan baku otomatis, satuan dus-eceran & cek fisik stok',
      'Harga grosir bertingkat, promo diskon, buku kasbon & data pelanggan setia',
    ],
  },
  EXPERT: {
    code: 'EXPERT',
    audience: 'Cocok untuk usaha mapan, CV/PT & pelaporan pajak lengkap (hingga 20 staf)',
    summary:
      'Menyediakan pembukuan lengkap sesuai standar usaha sekaligus alat bantu rekap pajak UMKM Indonesia yang rapi dan siap lapor.',
    bundleSavingNote: 'Lebih hemat dibanding beli fitur terpisah + dapat hingga 20 akun staf.',
    featuredModules: [
      'Semua fitur Paket PRO ditambah hingga 20 akun staf dengan pengaturan hak akses',
      'Laporan keuangan lengkap: Neraca, Arus Kas, Perubahan Modal & Buku Besar',
      'Penyusutan aset peralatan otomatis & perhitungan potongan pajak PPh',
      'Pantau batas bebas pajak Rp500 juta, PPN 11% & Pajak Daerah restoran/kos',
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
    hint: 'Bisa tambah staf (+Rp9rb/staf) atau cabang baru (+Rp49rb/bln)',
    lite: '1 Pemilik',
    basic: 'Hingga 3 Staf',
    pro: 'Hingga 10 Staf',
    expert: 'Hingga 20 Staf',
  },
  {
    category: 'Kasir & Pembayaran',
    label: 'Kasir 22 Jenis Usaha & Tetap Jalan Saat Offline',
    hint: 'Termasuk katalog barcode siap pakai dan opsi buka/tutup kasir fleksibel',
    lite: true,
    basic: true,
    pro: true,
    expert: true,
  },
  {
    category: 'Kasir & Pembayaran',
    label: 'QRIS Dinamis Otomatis & Layar Pelanggan',
    lite: 'Tambahan (+19rb)',
    basic: true,
    pro: true,
    expert: true,
  },
  {
    category: 'Kasir & Pembayaran',
    label: 'Cetak Struk Printer 58mm / 80mm',
    hint: 'Semua paket tetap bisa selesai tanpa printer serta unduh/bagikan bukti PDF',
    lite: 'Tambahan (+12rb)',
    basic: true,
    pro: true,
    expert: true,
  },
  {
    category: 'Kasir & Pembayaran',
    label: 'Unduh PDF & Bagikan Bukti Transaksi/Laporan ke WA Pelanggan',
    lite: true,
    basic: true,
    pro: true,
    expert: true,
  },
  {
    category: 'Kasir & Pembayaran',
    label: 'Kirim WhatsApp Otomatis (Kuota Bulanan)',
    hint: 'Rp35rb (1.000 pesan/bln) atau Rp70rb (10.000 pesan/bln)',
    lite: 'Tambahan (+35rb)',
    basic: 'Tambahan (+35rb)',
    pro: 'Tambahan (+35rb)',
    expert: 'Tambahan (+35rb)',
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
    lite: 'Tambahan (+12rb)',
    basic: true,
    pro: true,
    expert: true,
  },
  {
    category: 'Stok & Pembelian',
    label: 'Pesanan Supplier, Cetak PDF Pesanan & Hutang Tempo',
    lite: 'Tambahan (+19rb)',
    basic: 'Tambahan (+19rb)',
    pro: true,
    expert: true,
  },
  {
    category: 'Stok & Pembelian',
    label: 'Stok Lengkap (Resep Bahan, Dus-Eceran & Cek Fisik Stok)',
    lite: 'Tambahan (+29rb)',
    basic: 'Tambahan (+29rb)',
    pro: true,
    expert: true,
  },
  {
    category: 'Operasional & Pelanggan',
    label: 'Promo Diskon, Harga Grosir, Buku Kasbon & Pelanggan Setia',
    lite: 'Tambahan (+25rb)',
    basic: 'Tambahan (+25rb)',
    pro: true,
    expert: true,
  },
  {
    category: 'Operasional & Pelanggan',
    label: 'QR Meja Pesan Mandiri, Layar Dapur & Pisah Tagihan',
    hint: 'Khusus usaha Restoran dan Kedai Makan',
    lite: 'Tambahan (+39rb)',
    basic: 'Tambahan (+39rb)',
    pro: 'Tambahan (+39rb)',
    expert: 'Tambahan (+39rb)',
  },
  {
    category: 'Operasional & Pelanggan',
    label: 'Halaman Profil Usaha & Katalog Online',
    lite: 'Tambahan (+19rb)',
    basic: 'Tambahan (+19rb)',
    pro: 'Tambahan (+19rb)',
    expert: 'Tambahan (+19rb)',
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
    label: 'Pembukuan Lengkap (Neraca, Arus Kas, Buku Besar & Aset)',
    lite: 'Tambahan (+59rb)',
    basic: 'Tambahan (+59rb)',
    pro: 'Tambahan (+59rb)',
    expert: true,
  },
  {
    category: 'Pembukuan & Pajak Indonesia',
    label: 'Laporan Pajak UMKM 2026 (Batas Rp500 Juta, PPN 11%) & Pajak Daerah',
    lite: 'Pantau Dasar',
    basic: 'Pantau Dasar',
    pro: 'Tambahan (+35rb)',
    expert: true,
  },
];
