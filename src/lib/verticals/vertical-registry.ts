/**
 * KasirAkun UMKM — Unified Single Source of Truth for All 24 Active UMKM Verticals
 * (+ backward-compatible fallback for legacy 'BARBERSHOP_SALON').
 *
 * Every picker (LandingPage, DemoHubPage, OnboardingPage, LoginPage, MasterConsole, Sidebar, Dashboard)
 * consumes this registry so labels, menus, capabilities, and tax behaviors stay 100% consistent.
 */

import type {
  AddOnModuleCode,
  BusinessVertical,
  ItemType,
  SubscriptionPlanCode,
} from '../../types/domain.ts';

export type VerticalCategoryGroup =
  | 'RETAIL_DAGANG'
  | 'KULINER_FNB'
  | 'JASA_PERAWATAN'
  | 'RENTAL_PROPETI'
  | 'PRODUKSI_AGRO';

export interface VerticalFeatureItem {
  title: string;
  detail: string;
}

export interface VerticalDefinition {
  id: BusinessVertical;
  label: string;
  shortLabel: string;
  categoryGroup: VerticalCategoryGroup;
  demoBusinessName: string;
  demoOwnerName: string;
  demoEmail: string;
  demoRegionCode: string;
  headline: string;
  summary: string;
  keyBenefitTitle: string;
  keyBenefits: string[];
  features: VerticalFeatureItem[];
  recommendedPlan: SubscriptionPlanCode;
  recommendedAddOns: AddOnModuleCode[];
  supportsPos: boolean;
  supportsCatalog: boolean;
  supportsRawMaterialsAndBom: boolean;
  supportsStockProcurement: boolean;
  supportsQrTablesAndKitchen: boolean;
  supportsPromoMenu: boolean;
  dedicatedRoute?: string;
  dedicatedMenuLabel?: string;
  primarySalesLabel?: string;
  isLegacyAlias?: boolean;
}

export const VERTICAL_GROUP_LABELS: Record<VerticalCategoryGroup, string> = {
  RETAIL_DAGANG: 'Dagang & Toko Retail',
  KULINER_FNB: 'Kuliner, Bakery & Kafe',
  JASA_PERAWATAN: 'Jasa, Perawatan & Pendidikan',
  RENTAL_PROPETI: 'Rental, Properti & Lapangan',
  PRODUKSI_AGRO: 'Produksi, Manufaktur & Agro',
};

export const ALL_VERTICAL_DEFINITIONS: VerticalDefinition[] = [
  // =========================================================================
  // 1. DAGANG & TOKO RETAIL
  // =========================================================================
  {
    id: 'WARUNG_SEMBAKO',
    label: 'Warung Sembako',
    shortLabel: 'Warung Sembako',
    categoryGroup: 'RETAIL_DAGANG',
    demoBusinessName: 'Warung Makmur Jaya',
    demoOwnerName: 'Hj. Siti Aminah',
    demoEmail: 'demo.sembako@kasirakun.id',
    demoRegionCode: 'ID-NONE',
    headline: 'Layani pembeli lebih cepat, jualan dus dan eceran tetap rapi',
    summary:
      'Dirancang untuk warung kelontong dan agen sembako agar mudah melayani pembeli dengan scan barcode, harga grosir otomatis, dan buku kasbon langganan.',
    keyBenefitTitle: 'Manfaat untuk Pemilik Warung',
    keyBenefits: [
      'Beli barang per dus lalu jual eceran per bungkus atau satuan, sisa stok tetap terhitung rapi.',
      'Paket Basic Rp49rb sudah cukup untuk jualan tunai & QRIS Instan harian tanpa perlu printer struk, lengkap dengan bukti PDF ke WhatsApp pembeli.',
      'Ada pengingat otomatis saat barang laris mulai hampir habis di rak.',
    ],
    features: [
      { title: 'Kasir Cepat & Scan Barcode', detail: 'Cukup arahkan scanner ke kemasan atau ketik nama barang singkat untuk langsung masuk daftar belanja.' },
      { title: 'Harga Grosir & Buku Kasbon', detail: 'Harga turun otomatis untuk pembelian banyak, lengkap dengan catatan kasbon pelanggan tetap.' },
      { title: 'Aturan Pajak Barang Pokok', detail: 'Kebutuhan pokok seperti beras, telur, dan minyak goreng otomatis bebas PPN sesuai ketentuan yang berlaku.' },
    ],
    recommendedPlan: 'BASIC',
    recommendedAddOns: [],
    supportsPos: true,
    supportsCatalog: true,
    supportsRawMaterialsAndBom: false,
    supportsStockProcurement: true,
    supportsQrTablesAndKitchen: false,
    supportsPromoMenu: true,
    primarySalesLabel: 'Kasir POS Barcode',
  },
  {
    id: 'TOKO_RETAIL',
    label: 'Toko Retail & Minimarket',
    shortLabel: 'Toko Retail',
    categoryGroup: 'RETAIL_DAGANG',
    demoBusinessName: 'Minimarket & Retail Sentosa',
    demoOwnerName: 'Budi Santoso',
    demoEmail: 'demo.retail@kasirakun.id',
    demoRegionCode: 'ID-JK-JKT',
    headline: 'Kelola ribuan jenis barang dan stok antar cabang tanpa bingung selisih',
    summary:
      'Cocok untuk minimarket, toko serba ada, toko aksesoris, ATK, dan toko elektronik yang menjual banyak jenis barang dari berbagai pemasok.',
    keyBenefitTitle: 'Manfaat untuk Toko Retail',
    keyBenefits: [
      'Ribuan barang tertata rapi berdasarkan kategori, merek, dan nomor barcode masing-masing.',
      'Pemeriksaan stok fisik rutin lebih mudah dilakukan agar barang hilang atau selisih cepat ketahuan.',
      'Langsung tahu barang mana yang paling cepat laku dan mana yang lama menumpuk di rak.',
    ],
    features: [
      { title: 'Kasir Barcode & Bukti PDF Cepat', detail: 'Scan kemasan barang dan terima pembayaran cepat, lengkap dengan unduh atau bagikan bukti transaksi PDF ke WhatsApp pembeli.' },
      { title: 'Catatan Belanja Pemasok & Tempo', detail: 'Catat tagihan belanja tempo ke distributor lengkap dengan ongkos kirim yang masuk hitungan modal.' },
      { title: 'Kirim Stok Antar Cabang', detail: 'Pindahkan barang dari gudang utama ke cabang lain dengan catatan pengiriman yang jelas.' },
    ],
    recommendedPlan: 'PRO',
    recommendedAddOns: [],
    supportsPos: true,
    supportsCatalog: true,
    supportsRawMaterialsAndBom: false,
    supportsStockProcurement: true,
    supportsQrTablesAndKitchen: false,
    supportsPromoMenu: true,
    primarySalesLabel: 'Kasir Retail & Barcode',
  },
  {
    id: 'TOKO_FASHION',
    label: 'Toko Fashion, Distro & Sepatu',
    shortLabel: 'Toko Fashion',
    categoryGroup: 'RETAIL_DAGANG',
    demoBusinessName: 'Distro & Footwear Urban',
    demoOwnerName: 'Rendi Pratama',
    demoEmail: 'demo.fashion@kasirakun.id',
    demoRegionCode: 'ID-JB-BDG',
    headline: 'Cek sisa ukuran baju dan nomor sepatu dengan cepat saat pembeli bertanya',
    summary:
      'Pas untuk toko pakaian jadi, distro, hijab, dan toko sepatu yang menjual barang jadi dengan beragam pilihan ukuran, warna, dan promo musiman.',
    keyBenefitTitle: 'Manfaat untuk Toko Fashion & Sepatu',
    keyBenefits: [
      'Tidak perlu bongkar tumpukan dus untuk mengecek sisa ukuran S, M, L, XL atau nomor sepatu 38 sampai 44.',
      'Mudah mencatat tukar ukuran dari pembeli maupun promo cuci gudang akhir musim.',
      'Cetak label harga dan barcode sendiri, sekaligus pantau model mana yang paling banyak dicari.',
    ],
    features: [
      { title: 'Stok per Ukuran & Warna', detail: 'Setiap model baju atau sepatu memiliki catatan stok terpisah untuk tiap ukuran dan warnanya.' },
      { title: 'Diskon & Paket Hemat', detail: 'Atur promo beli banyak lebih hemat, diskon akhir musim, sampai harga khusus untuk reseller.' },
      { title: 'Laporan Keuntungan per Model', detail: 'Lihat koleksi mana yang paling laris dan menguntungkan sebelum memesan ulang ke pemasok.' },
    ],
    recommendedPlan: 'PRO',
    recommendedAddOns: [],
    supportsPos: true,
    supportsCatalog: true,
    supportsRawMaterialsAndBom: false,
    supportsStockProcurement: true,
    supportsQrTablesAndKitchen: false,
    supportsPromoMenu: true,
    primarySalesLabel: 'Kasir Fashion & Varian',
  },
  {
    id: 'TOKO_BANGUNAN',
    label: 'Toko Bangunan & Material',
    shortLabel: 'Toko Bangunan',
    categoryGroup: 'RETAIL_DAGANG',
    demoBusinessName: 'TB Karya Mandiri Material',
    demoOwnerName: 'H. Agus Wijaya',
    demoEmail: 'demo.bangunan@kasirakun.id',
    demoRegionCode: 'ID-JT-SMG',
    headline: 'Jual eceran maupun grosir proyek, surat jalan dan tempo kontraktor tetap tertib',
    summary:
      'Dirancang untuk toko material dan besi bangunan yang melayani pembelian satuan sak, kubik, batang, pengiriman truk, hingga catatan tempo mandor.',
    keyBenefitTitle: 'Manfaat untuk Toko Bangunan',
    keyBenefits: [
      'Satu daftar barang bisa memakai harga eceran harian sekaligus harga grosir khusus proyek.',
      'Buat dan pantau surat jalan truk lengkap dengan nama sopir, plat nomor, hingga barang diterima di lokasi.',
      'Catatan tempo kontraktor dan mandor lebih aman dengan pengingat tagihan lewat WhatsApp.',
    ],
    features: [
      { title: 'Surat Jalan & Pengiriman Proyek', detail: 'Pantau muatan material dari gudang sampai tiba di lokasi bangunan pembeli.' },
      { title: 'Satuan Material Lengkap', detail: 'Mendukung jualan per sak, dus, batang, lembar, meter kubik, hingga timbangan eceran paku atau cat.' },
      { title: 'Catatan Piutang & Tempo', detail: 'Pisahkan transaksi tunai dan nota tempo agar uang keluar-masuk toko selalu jelas.' },
    ],
    recommendedPlan: 'PRO',
    recommendedAddOns: [],
    supportsPos: true,
    supportsCatalog: true,
    supportsRawMaterialsAndBom: false,
    supportsStockProcurement: true,
    supportsQrTablesAndKitchen: false,
    supportsPromoMenu: true,
    dedicatedRoute: '/operations',
    dedicatedMenuLabel: 'Surat Jalan & Proyek',
    primarySalesLabel: 'Kasir Material & Grosir',
  },
  {
    id: 'TOKO_BUAH_SAYUR',
    label: 'Toko Buah & Sayuran Segar',
    shortLabel: 'Toko Buah & Sayur',
    categoryGroup: 'RETAIL_DAGANG',
    demoBusinessName: 'Toko Buah & Sayur Segar Alami',
    demoOwnerName: 'Ibu Ni Wayan Sari',
    demoEmail: 'demo.buahsayur@kasirakun.id',
    demoRegionCode: 'ID-NONE',
    headline: 'Dukung stiker barcode timbangan, label harga per 100g/kg di rak, dan kasir timbang cepat',
    summary:
      'Dirancang untuk toko buah dan sayur modern maupun kios tradisional: bisa scan stiker barcode hasil timbangan (otomatis baca jenis & berat), scan kode rak lalu timbang di kasir, atau pilih langsung per kategori.',
    keyBenefitTitle: 'Manfaat untuk Toko Buah & Sayuran',
    keyBenefits: [
      'Mendukung 3 alur kerja nyata: scan stiker barcode timbangan (PLU + berat otomatis), label barcode rak dengan harga per 100g/kg + timbang di kasir, maupun mode tradisional ketuk layar.',
      'Mendukung input berat gram atau desimal kg (mis. 350 g, 0,25 kg, 0,5 kg, 1,25 kg) lengkap dengan cetak label rak & stiker barcode timbangan.',
      'Tersedia menu Promo & Diskon terpisah dengan tanggal mulai dan berakhir (sudah termasuk di Paket Basic dan Pro) untuk diskon buah tertentu di hari ramai atau sore hari.',
    ],
    features: [
      { title: 'Scan Stiker Timbangan & Timbang di Kasir', detail: 'Otomatis membaca barcode timbangan EAN-13 (PLU + berat gram) atau cukup ketik/scan kode rak lalu input berat gram/kg di kasir.' },
      { title: 'Cetak Label Harga Rak (Per 100g & Per Kg)', detail: 'Cetak kartu harga rak buah berisi nama produk, kode PLU, barcode rak, harga per 100 gram, dan harga per kg langsung dari katalog.' },
      { title: 'Promo Produk Terbatas Waktu', detail: 'Atur diskon persen atau potongan Rp khusus untuk buah atau sayur tertentu dengan jadwal tanggal mulai dan berakhir otomatis.' },
    ],
    recommendedPlan: 'BASIC',
    recommendedAddOns: [],
    supportsPos: true,
    supportsCatalog: true,
    supportsRawMaterialsAndBom: false,
    supportsStockProcurement: true,
    supportsQrTablesAndKitchen: false,
    supportsPromoMenu: true,
    primarySalesLabel: 'Kasir Buah & Sayur',
  },
  {
    id: 'TOKO_DUPA_SEMBAHYANG',
    label: 'Toko Dupa & Alat Persembahyangan',
    shortLabel: 'Toko Dupa & Sembahyang',
    categoryGroup: 'RETAIL_DAGANG',
    demoBusinessName: 'Toko Dupa & Sarana Bhakti Bali',
    demoOwnerName: 'Pak I Made Suardana',
    demoEmail: 'demo.dupa@kasirakun.id',
    demoRegionCode: 'ID-BA-DPS',
    headline: 'Jual dupa, canang, banten, dan perlengkapan altar tanpa barcode plus promo hari raya',
    summary:
      'Dibuat khusus untuk toko dupa, hio, bunga tabur, canang, sokasi, bokor, kain wastra, dan perlengkapan sembahyang yang mayoritas barangnya tanpa barcode serta memiliki lonjakan promo menjelang hari raya.',
    keyBenefitTitle: 'Manfaat untuk Toko Dupa & Alat Persembahyangan',
    keyBenefits: [
      'Kasir langsung menampilkan kategori dupa, bunga/canang, wadah altar, dan paket hari raya agar transaksi cepat tanpa scan barcode.',
      'Beli dupa per bal atau dus dari pengrajin lalu jual eceran per bungkus, ikat, atau kotak tanpa bingung menghitung sisa stok.',
      'Atur Promo & Diskon berjangka waktu (sudah termasuk di Paket Basic dan Pro) khusus untuk produk tertentu saat Purnama, Tilem, Galungan, Imlek, atau hari raya lainnya.',
    ],
    features: [
      { title: 'Kasir Kategori Cepat Tanpa Barcode', detail: 'Cari atau ketuk langsung jenis dupa, aroma, dan sarana sembahyang dari layar kasir tanpa perlu kode barcode kemasan.' },
      { title: 'Promo Hari Raya Berbatas Waktu', detail: 'Buat diskon khusus barang tertentu dengan jadwal tanggal mulai dan selesai yang aktif serta berhenti otomatis.' },
      { title: 'Satuan Eceran & Paket Upacara', detail: 'Mendukung penjualan per bungkus, ikat, pack, buah, set, hingga paket lengkap sarana sembahyang.' },
    ],
    recommendedPlan: 'BASIC',
    recommendedAddOns: [],
    supportsPos: true,
    supportsCatalog: true,
    supportsRawMaterialsAndBom: false,
    supportsStockProcurement: true,
    supportsQrTablesAndKitchen: false,
    supportsPromoMenu: true,
    primarySalesLabel: 'Kasir Dupa & Altar',
  },
  {
    id: 'TOKO_FROZEN_FOOD',
    label: 'Toko Frozen Food & Olahan Beku',
    shortLabel: 'Toko Frozen Food',
    categoryGroup: 'RETAIL_DAGANG',
    demoBusinessName: 'Berkah Frozen Food & Daging Segar',
    demoOwnerName: 'Ibu Ratna Dewi',
    demoEmail: 'demo.frozen@kasirakun.id',
    demoRegionCode: 'ID-NONE',
    headline: 'Kasir campuran: scan barcode pabrikan sekaligus ketuk cepat & timbang dimsum atau daging repack',
    summary:
      'Dirancang khusus untuk agen dan toko frozen food yang menjual campuran produk pabrikan ber-barcode (nugget, sosis, saos, mayones) dan produk repack/curah tanpa barcode (dimsum homemade, daging slice, bakso curah).',
    keyBenefitTitle: 'Manfaat untuk Toko Frozen Food',
    keyBenefits: [
      'Satu layar kasir fleksibel: scan barcode pabrik untuk nugget/sosis/saos sekaligus ketuk cepat atau input berat timbangan untuk dimsum homemade dan daging repack.',
      'Mendukung harga grosir agen/reseller, pembelian per karton/dus yang dipecah ke pack, serta pencatatan stok freezer yang akurat.',
      'Tersedia menu Promo & Diskon terbatas waktu di semua paket (termasuk Lite dan Basic) untuk promo akhir pekan atau cuci stok freezer.',
    ],
    features: [
      { title: 'Mode Campuran Barcode & Non-Barcode', detail: 'Scan barcode kemasan pabrik langsung masuk keranjang, sementara daging repack, dimsum homemade, dan bakso curah cukup diketuk atau ditimbang.' },
      { title: 'Cetak Label Repack & Timbangan', detail: 'Buat label kode rak atau stiker barcode timbangan untuk produk daging dan bakso yang di-packing mandiri di toko.' },
      { title: 'Promo Akhir Pekan & Harga Reseller', detail: 'Atur diskon berbatas tanggal untuk produk tertentu dan harga grosir untuk pelanggan kafe, katering, atau reseller.' },
    ],
    recommendedPlan: 'BASIC',
    recommendedAddOns: [],
    supportsPos: true,
    supportsCatalog: true,
    supportsRawMaterialsAndBom: false,
    supportsStockProcurement: true,
    supportsQrTablesAndKitchen: false,
    supportsPromoMenu: true,
    primarySalesLabel: 'Kasir Frozen Food',
  },

  // =========================================================================
  // 2. PRODUKSI, MANUFAKTUR & AGRO
  // =========================================================================
  {
    id: 'MANUFAKTUR_KECIL',
    label: 'Manufaktur Kecil (Konveksi / Butik Jahit / Mebel)',
    shortLabel: 'Manufaktur & Konveksi',
    categoryGroup: 'PRODUKSI_AGRO',
    demoBusinessName: 'Konveksi & Butik Jahit Nusantara',
    demoOwnerName: 'Ibu Kartika Sari',
    demoEmail: 'demo.manufaktur@kasirakun.id',
    demoRegionCode: 'ID-JT-SLO',
    headline: 'Hitung modal bahan dan ongkos tukang supaya harga jual tidak pernah rugi',
    summary:
      'Khusus untuk usaha konveksi, penjahit, dan bengkel mebel kayu yang mengolah bahan mentah menjadi barang siap jual atau pesanan khusus.',
    keyBenefitTitle: 'Manfaat untuk Konveksi & Mebel',
    keyBenefits: [
      'Catat pemakaian bahan seperti kain, benang, kayu, dan pelitur digabung dengan ongkos penjahit atau tukang.',
      'Modal per potong pakaian atau per unit mebel langsung ketahuan agar harga jual selalu tepat.',
      'Pantau tahapan kerja mulai dari potong bahan, jahit atau rakit, pengecekan akhir, sampai siap kirim.',
    ],
    features: [
      { title: 'Perintah Kerja & Hitung Modal', detail: 'Catat bahan mentah yang dipakai beserta biaya tenaga kerja untuk menghasilkan stok barang jadi.' },
      { title: 'Stok Bahan Mentah & Barang Jadi', detail: 'Pisahkan catatan kain atau kayu mentah dengan produk yang sudah selesai dan siap dijual.' },
      { title: 'Uang Muka & Pelunasan Pesanan', detail: 'Terima uang muka untuk pesanan seragam atau mebel custom, lalu pantau sisa pembayarannya.' },
    ],
    recommendedPlan: 'PRO',
    recommendedAddOns: [],
    supportsPos: true,
    supportsCatalog: true,
    supportsRawMaterialsAndBom: true,
    supportsStockProcurement: true,
    supportsQrTablesAndKitchen: false,
    supportsPromoMenu: false,
    dedicatedRoute: '/operations',
    dedicatedMenuLabel: 'Produksi & SPK Barang',
    primarySalesLabel: 'Kasir & Pesanan Jadi',
  },
  {
    id: 'PETERNAKAN_PERTANIAN',
    label: 'Peternakan & Pertanian',
    shortLabel: 'Peternakan & Agro',
    categoryGroup: 'PRODUKSI_AGRO',
    demoBusinessName: 'Agro Ternak Mandiri',
    demoOwnerName: 'Pak Slamet Raharjo',
    demoEmail: 'demo.agro@kasirakun.id',
    demoRegionCode: 'ID-NONE',
    headline: 'Pantau biaya pakan dan pupuk tiap masa tanam sampai untung bersih saat panen',
    summary:
      'Cocok untuk peternak ayam, lele, kambing, serta petani sayur dan padi untuk mencatat seluruh biaya pemeliharaan hingga hasil panen terjual.',
    keyBenefitTitle: 'Manfaat untuk Peternak & Petani',
    keyBenefits: [
      'Biaya bibit, pakan, obat, dan pupuk terkumpul rapi untuk tiap kandang atau petak lahan.',
      'Begitu panen, modal per kilogram atau per ekor langsung terlihat tanpa perlu hitung manual.',
      'Simpan daftar pengepul dan riwayat penjualan hasil panen dari musim ke musim.',
    ],
    features: [
      { title: 'Catatan per Masa Ternak & Tanam', detail: 'Catat jumlah bibit awal, penyusutan, dan total biaya yang keluar selama satu siklus.' },
      { title: 'Stok Pakan & Pupuk', detail: 'Setiap pakan atau pupuk yang diambil dari gudang otomatis masuk ke biaya kandang atau lahan.' },
      { title: 'Penjualan Hasil Panen', detail: 'Catat berat timbangan panen, harga per kilogram, dan pembayaran dari pengepul.' },
    ],
    recommendedPlan: 'BASIC',
    recommendedAddOns: [],
    supportsPos: true,
    supportsCatalog: true,
    supportsRawMaterialsAndBom: false,
    supportsStockProcurement: true,
    supportsQrTablesAndKitchen: false,
    supportsPromoMenu: false,
    dedicatedRoute: '/agro',
    dedicatedMenuLabel: 'Siklus Ternak & Panen',
    primarySalesLabel: 'Kasir Penjualan Panen',
  },

  // =========================================================================
  // 3. KULINER, BAKERY & KAFE
  // =========================================================================
  {
    id: 'KEDAI_MAKAN',
    label: 'Kedai Makan & Kopi',
    shortLabel: 'Kedai & Kopi',
    categoryGroup: 'KULINER_FNB',
    demoBusinessName: 'Kedai Nusantara',
    demoOwnerName: 'Dimas Pratama',
    demoEmail: 'demo.kedai@kasirakun.id',
    demoRegionCode: 'ID-JK-JKT',
    headline: 'Layani antrean lebih cepat, stok bahan langsung berkurang tiap porsi',
    summary:
      'Pas untuk kedai kopi, warung makan, ayam geprek, dan usaha kuliner harian yang butuh kasir cepat serta catatan bahan baku yang rapi.',
    keyBenefitTitle: 'Manfaat untuk Kedai Makan & Kopi',
    keyBenefits: [
      'Setiap satu gelas kopi atau porsi makan terjual, stok susu, biji kopi, atau bahan masakan langsung berkurang otomatis.',
      'Modal per porsi langsung terhitung dari takaran bahan, jadi harga jual tetap aman saat harga belanja naik.',
      'Pajak makan dan minum daerah (jika berlaku di kota Anda) dicatat terpisah supaya tidak tercampur dengan hasil jualan.',
    ],
    features: [
      { title: 'Kasir Cepat & Catatan Pesanan', detail: 'Pilih menu, tambahkan catatan seperti level pedas atau sedikit es, lalu selesaikan pembayaran dan kirim bukti PDF dalam hitungan detik.' },
      { title: 'Takaran Bahan & Modal per Porsi', detail: 'Atur takaran tiap menu agar sisa bahan di dapur dan modal per porsi selalu akurat.' },
      { title: 'QR Meja & Layar Dapur (Opsional)', detail: 'Bisa ditambahkan kapan saja saat kedai makin ramai agar pesanan langsung masuk ke bagian dapur.' },
    ],
    recommendedPlan: 'PRO',
    recommendedAddOns: [],
    supportsPos: true,
    supportsCatalog: true,
    supportsRawMaterialsAndBom: true,
    supportsStockProcurement: true,
    supportsQrTablesAndKitchen: true,
    supportsPromoMenu: true,
    primarySalesLabel: 'Kasir POS',
  },
  {
    id: 'RESTORAN',
    label: 'Restoran & Rumah Makan',
    shortLabel: 'Restoran',
    categoryGroup: 'KULINER_FNB',
    demoBusinessName: 'Resto Rasa Bali',
    demoOwnerName: 'Pak Budi Santoso',
    demoEmail: 'demo.resto@kasirakun.id',
    demoRegionCode: 'ID-BA-BDG',
    headline: 'Pesan dari meja, langsung tampil di dapur, hingga pisah tagihan rombongan',
    summary:
      'Dirancang untuk restoran dan rumah makan dengan layanan meja, banyak pelayan, dapur terpisah, serta pengaturan pajak restoran daerah yang jelas.',
    keyBenefitTitle: 'Manfaat untuk Restoran',
    keyBenefits: [
      'Tamu bisa scan QR di meja untuk memesan sendiri dan pesanan langsung muncul di layar dapur.',
      'Mudah melayani tambah pesanan sebelum bayar, pisah nota rombongan, hingga pindah atau gabung meja.',
      'Pajak restoran daerah dan biaya layanan dicatat terpisah dari pemasukan bersih usaha.',
    ],
    features: [
      { title: 'Pesan lewat QR Meja & Layar Dapur', detail: 'Mengurangi antrean di kasir sekaligus mencegah salah catat antara pelayan dan koki.' },
      { title: 'Takaran Dapur & Modal Menu', detail: 'Stok bahan dapur otomatis berkurang setiap kali pesanan masuk dari meja tamu.' },
      { title: 'Laporan Untung & Pajak Restoran', detail: 'Rekap pajak restoran daerah sudah terpisah rapi dan siap dilaporkan tiap bulan.' },
    ],
    recommendedPlan: 'PRO',
    recommendedAddOns: ['ADDON_RESTO_QR_KDS'],
    supportsPos: true,
    supportsCatalog: true,
    supportsRawMaterialsAndBom: true,
    supportsStockProcurement: true,
    supportsQrTablesAndKitchen: true,
    supportsPromoMenu: true,
    primarySalesLabel: 'Kasir POS',
  },
  {
    id: 'BAKERY_CATERING',
    label: 'Bakery, Catering & Hampers (Pre-Order)',
    shortLabel: 'Bakery & Catering',
    categoryGroup: 'KULINER_FNB',
    demoBusinessName: 'Dapur Kue & Catering Melati',
    demoOwnerName: 'Chef Nadia Putri',
    demoEmail: 'demo.bakery@kasirakun.id',
    demoRegionCode: 'ID-JB-BDG',
    headline: 'Jadwal pesanan kue, nasi kotak, dan hampers tertata tanpa ada yang terlewat',
    summary:
      'Khusus toko roti, katering harian atau acara, dan usaha hampers yang melayani pesanan di muka, uang muka (DP), serta belanja bahan kue.',
    keyBenefitTitle: 'Manfaat untuk Bakery, Catering & Hampers',
    keyBenefits: [
      'Daftar pesanan tersusun rapi per tanggal dan jam kirim agar tidak ada kue atau nasi kotak yang lupa dibuat.',
      'Catatan tulisan di kue, kartu ucapan, uang muka yang sudah masuk, dan sisa pelunasan tersimpan di satu tempat.',
      'Kirim konfirmasi jadwal ambil atau antar langsung ke WhatsApp pemesan tanpa biaya tambahan.',
    ],
    features: [
      { title: 'Kalender Pesanan & Tahap Kerja', detail: 'Pantau pesanan mulai dari masuk, sedang dibuat di dapur, siap kirim, hingga selesai.' },
      { title: 'Hitungan Bahan & Kemasan', detail: 'Hitung modal tepung, mentega, kotak hampers, sampai pita agar keuntungan tiap paket jelas.' },
      { title: 'Jualan Etalase & Pesanan Acara', detail: 'Layani pembeli roti langsung di toko sekaligus catat pesanan untuk hari-hari berikutnya.' },
    ],
    recommendedPlan: 'BASIC',
    recommendedAddOns: [],
    supportsPos: true,
    supportsCatalog: true,
    supportsRawMaterialsAndBom: true,
    supportsStockProcurement: true,
    supportsQrTablesAndKitchen: false,
    supportsPromoMenu: true,
    dedicatedRoute: '/operations',
    dedicatedMenuLabel: 'Pre-Order Bakery & Catering',
    primarySalesLabel: 'Kasir Etalase Bakery',
  },

  // =========================================================================
  // 4. JASA, PERAWATAN & PENDIDIKAN
  // =========================================================================
  {
    id: 'LAUNDRY',
    label: 'Laundry Kiloan & Satuan',
    shortLabel: 'Laundry',
    categoryGroup: 'JASA_PERAWATAN',
    demoBusinessName: 'Laundry Kilat Bersih Wangi',
    demoOwnerName: 'Ibu Dewi Lestari',
    demoEmail: 'demo.laundry@kasirakun.id',
    demoRegionCode: 'ID-NONE',
    headline: 'Catat cucian kiloan dan satuan, lokasi rak, lalu kabari pelanggan lewat WhatsApp',
    summary:
      'Pas untuk laundry kiloan, laundry satuan, maupun cuci sepatu agar status setiap cucian terpantau rapi dan pelanggan cepat dikabari saat selesai.',
    keyBenefitTitle: 'Manfaat untuk Usaha Laundry',
    keyBenefits: [
      'Kirim nota dan kabar cucian selesai langsung lewat nomor WhatsApp usaha Anda tanpa biaya tambahan.',
      'Catat berat cucian, jumlah potong, pilihan parfum, nomor rak penyimpanan, dan perkiraan jam selesai.',
      'Bisa menerima uang muka di awal atau bayar saat ambil, mencegah cucian tertukar atau lupa ditagih.',
    ],
    features: [
      { title: 'Pantau Status Cucian & Nomor Rak', detail: 'Perbarui status cucian dari diterima, dicuci, disetrika, sampai siap diambil hanya dengan sekali klik.' },
      { title: 'Kirim Nota lewat WhatsApp', detail: 'Langsung kirim nota dan pengingat pengambilan cucian ke nomor pelanggan dari aplikasi.' },
      { title: 'Catatan Belanja Deterjen & Parfum', detail: 'Pantau stok sabun, pewangi, dan plastik kemasan supaya tidak kehabisan di jam ramai.' },
    ],
    recommendedPlan: 'BASIC',
    recommendedAddOns: [],
    supportsPos: true,
    supportsCatalog: true,
    supportsRawMaterialsAndBom: false,
    supportsStockProcurement: true,
    supportsQrTablesAndKitchen: false,
    supportsPromoMenu: true,
    dedicatedRoute: '/operations',
    dedicatedMenuLabel: 'Order & Status Laundry',
    primarySalesLabel: 'Kasir Cepat Laundry',
  },
  {
    id: 'CUCI_KENDARAAN',
    label: 'Cuci Motor & Mobil',
    shortLabel: 'Cuci Motor & Mobil',
    categoryGroup: 'JASA_PERAWATAN',
    demoBusinessName: 'Kilau Steam Motor & Mobil',
    demoOwnerName: 'Bang Rizal Hakim',
    demoEmail: 'demo.cuci@kasirakun.id',
    demoRegionCode: 'ID-NONE',
    headline: 'Antrean kendaraan jelas, komisi petugas cuci langsung terhitung tiap hari',
    summary:
      'Cocok untuk cuci steam motor, cuci salju mobil, hingga poles kendaraan. Antrean tercatat per plat nomor dan bagi hasil petugas rapi otomatis.',
    keyBenefitTitle: 'Manfaat untuk Usaha Cuci Kendaraan',
    keyBenefits: [
      'Catat plat nomor dan ukuran kendaraan seperti motor, mobil kecil, atau mobil besar agar antrean tertib.',
      'Komisi petugas cuci per kendaraan langsung terkumpul otomatis di akhir hari tanpa hitung manual.',
      'Kabari pemilik lewat WhatsApp begitu motor atau mobil selesai dilap dan siap diambil.',
    ],
    features: [
      { title: 'Antrean per Plat Nomor', detail: 'Lihat urutan kendaraan yang sedang antri, dicuci, dilap, hingga selesai dengan cepat.' },
      { title: 'Rekap Komisi Petugas Cuci', detail: 'Hitung bagian tiap petugas secara otomatis tanpa perlu coret-coretan buku.' },
      { title: 'Jualan Tambahan di Ruang Tunggu', detail: 'Catat penjualan kopi, minuman dingin, atau parfum mobil langsung di kasir yang sama.' },
    ],
    recommendedPlan: 'BASIC',
    recommendedAddOns: [],
    supportsPos: true,
    supportsCatalog: true,
    supportsRawMaterialsAndBom: false,
    supportsStockProcurement: true,
    supportsQrTablesAndKitchen: false,
    supportsPromoMenu: true,
    dedicatedRoute: '/operations',
    dedicatedMenuLabel: 'Antrean Cuci & Komisi',
    primarySalesLabel: 'Kasir Cuci & Produk',
  },
  {
    id: 'BARBERSHOP',
    label: 'Barbershop (Khusus Pria)',
    shortLabel: 'Barbershop',
    categoryGroup: 'JASA_PERAWATAN',
    demoBusinessName: 'Gentleman Cuts Barbershop',
    demoOwnerName: 'Mas Bagus Saputra',
    demoEmail: 'demo.barber@kasirakun.id',
    demoRegionCode: 'ID-JK-JKT',
    headline: 'Kasir potong rambut ringkas, komisi kapster dan stok pomade langsung rapi',
    summary:
      'Dibuat khusus untuk barbershop pria: mencatat jasa cukur, pembagian komisi kapster per pelanggan, hingga penjualan pomade dan produk perawatan.',
    keyBenefitTitle: 'Manfaat untuk Barbershop',
    keyBenefits: [
      'Menu sederhana khusus layanan cukur pria seperti potong rambut, cukur jenggot, dan keramas.',
      'Cukup pilih nama kapster di setiap transaksi, rekap komisi harian dan bulanan langsung jadi.',
      'Stok pomade, hair powder, dan sampo yang dijual di meja kasir ikut terpantau.',
    ],
    features: [
      { title: 'Antrean Kursi & Komisi Kapster', detail: 'Catat kapster yang melayani setiap pelanggan beserta bagian komisinya secara otomatis.' },
      { title: 'Gabung Jasa Cukur & Produk', detail: 'Layanan cukur dan pembelian pomade bisa langsung masuk dalam satu nota pembayaran.' },
      { title: 'Catatan Pelanggan Langganan', detail: 'Simpan kontak pelanggan tetap untuk mengingat gaya potongan favorit dan mengirim promo.' },
    ],
    recommendedPlan: 'BASIC',
    recommendedAddOns: [],
    supportsPos: true,
    supportsCatalog: true,
    supportsRawMaterialsAndBom: false,
    supportsStockProcurement: true,
    supportsQrTablesAndKitchen: false,
    supportsPromoMenu: true,
    dedicatedRoute: '/operations',
    dedicatedMenuLabel: 'Antrean & Komisi Kapster',
    primarySalesLabel: 'Kasir Barbershop',
  },
  {
    id: 'SALON_KECANTIKAN',
    label: 'Salon Kecantikan (Wanita)',
    shortLabel: 'Salon Kecantikan',
    categoryGroup: 'JASA_PERAWATAN',
    demoBusinessName: 'Cantika Hair & Nail Salon',
    demoOwnerName: 'Mba Clara Wijaya',
    demoEmail: 'demo.salon@kasirakun.id',
    demoRegionCode: 'ID-JI-SBY',
    headline: 'Atur jadwal perawatan panjang, komisi stylist, dan stok produk salon dengan rapi',
    summary:
      'Cocok untuk salon kecantikan wanita yang melayani perawatan rambut, nail art, manicure-pedicure, hingga eyelash dengan jadwal per kursi.',
    keyBenefitTitle: 'Manfaat untuk Salon Kecantikan',
    keyBenefits: [
      'Atur jadwal perawatan berdurasi panjang per kursi dan stylist agar jam kunjungan tamu tidak bentrok.',
      'Satu pelanggan bisa memilih beberapa perawatan sekaligus dalam satu nota yang jelas.',
      'Pantau persediaan obat smoothing, cat rambut, kuteks gel, serta serum yang dijual ke pelanggan.',
    ],
    features: [
      { title: 'Jadwal Perawatan & Komisi Stylist', detail: 'Kelola janji perawatan rambut atau kuku beserta komisi masing-masing stylist.' },
      { title: 'Kasir Paket Perawatan & Produk', detail: 'Gabungkan jasa perawatan dengan penjualan vitamin atau masker rambut dalam satu transaksi.' },
      { title: 'Pengingat Jadwal lewat WhatsApp', detail: 'Kirim konfirmasi jam perawatan ke pelanggan langsung melalui WhatsApp.' },
    ],
    recommendedPlan: 'PRO',
    recommendedAddOns: [],
    supportsPos: true,
    supportsCatalog: true,
    supportsRawMaterialsAndBom: false,
    supportsStockProcurement: true,
    supportsQrTablesAndKitchen: false,
    supportsPromoMenu: true,
    dedicatedRoute: '/operations',
    dedicatedMenuLabel: 'Booking Salon & Stylist',
    primarySalesLabel: 'Kasir Salon Kecantikan',
  },
  {
    id: 'SPA_WELLNESS',
    label: 'SPA & Refleksi',
    shortLabel: 'SPA & Refleksi',
    categoryGroup: 'JASA_PERAWATAN',
    demoBusinessName: 'Tirta Serenity SPA & Refleksi',
    demoOwnerName: 'Ibu Ayu Purnama',
    demoEmail: 'demo.spa@kasirakun.id',
    demoRegionCode: 'ID-BA-DPS',
    headline: 'Pantau jadwal ruangan, terapis, dan durasi pijat dalam satu layar sederhana',
    summary:
      'Khusus usaha spa, pijat refleksi, dan perawatan tubuh untuk mengatur ketersediaan ruangan, durasi sesi, komisi terapis, dan pajak daerah.',
    keyBenefitTitle: 'Manfaat untuk Usaha SPA & Refleksi',
    keyBenefits: [
      'Langsung lihat ruang perawatan mana yang sedang kosong atau dipakai beserta sisa waktunya.',
      'Komisi setiap terapis terhitung otomatis berdasarkan paket pijat atau lulur yang ditangani.',
      'Pajak daerah spa menyesuaikan aturan kota Anda dan dicatat terpisah dari pendapatan usaha.',
    ],
    features: [
      { title: 'Jadwal Ruangan & Terapis', detail: 'Atur sesi pijat 60, 90, atau 120 menit lengkap dengan nama terapis dan nomor ruangan.' },
      { title: 'Stok Minyak Pijat & Lulur', detail: 'Pantau persediaan minyak aromaterapi, scrub, dan produk perawatan yang dijual ke tamu.' },
      { title: 'Catatan Pajak Daerah Terpisah', detail: 'Hitungan pajak daerah mengikuti lokasi usaha Anda tanpa mencampur hasil penjualan bersih.' },
    ],
    recommendedPlan: 'PRO',
    recommendedAddOns: [],
    supportsPos: true,
    supportsCatalog: true,
    supportsRawMaterialsAndBom: false,
    supportsStockProcurement: true,
    supportsQrTablesAndKitchen: false,
    supportsPromoMenu: true,
    dedicatedRoute: '/operations',
    dedicatedMenuLabel: 'Ruang SPA & Terapis',
    primarySalesLabel: 'Kasir SPA & Paket',
  },
  {
    id: 'PET_SHOP',
    label: 'Pet Shop, Grooming & Penitipan Hewan',
    shortLabel: 'Pet Shop & Grooming',
    categoryGroup: 'JASA_PERAWATAN',
    demoBusinessName: 'Paws & Whiskers Pet Care',
    demoOwnerName: 'drh. Kevin Halim',
    demoEmail: 'demo.petshop@kasirakun.id',
    demoRegionCode: 'ID-JK-JKT',
    headline: 'Jual makanan hewan, antrean grooming, dan penitipan hewan di satu tempat',
    summary:
      'Dirancang untuk pet shop yang menjual pakan dan perlengkapan, sekaligus membuka layanan mandi grooming dan penitipan hewan per malam.',
    keyBenefitTitle: 'Manfaat untuk Pet Shop',
    keyBenefits: [
      'Catat antrean mandi dan potong bulu, lalu kabari pemilik lewat WhatsApp saat hewan siap dijemput.',
      'Menu penitipan mencatat nomor kandang, tanggal titip dan jemput, serta catatan makan khusus.',
      'Kasir barcode memudahkan penjualan pakan karungan, kemasan eceran, pasir kucing, hingga vitamin.',
    ],
    features: [
      { title: 'Antrean Grooming & Penitipan', detail: 'Simpan nama hewan, jenis ras, catatan vaksin, nomor kandang, dan status perawatannya.' },
      { title: 'Kasir Pakan & Perlengkapan', detail: 'Kelola stok makanan kering, basah, hingga kemasan eceran dengan mudah.' },
      { title: 'Kabar Cepat ke Pemilik Hewan', detail: 'Kirim pemberitahuan selesai grooming atau kabar kondisi penitipan langsung lewat WhatsApp.' },
    ],
    recommendedPlan: 'PRO',
    recommendedAddOns: [],
    supportsPos: true,
    supportsCatalog: true,
    supportsRawMaterialsAndBom: false,
    supportsStockProcurement: true,
    supportsQrTablesAndKitchen: false,
    supportsPromoMenu: true,
    dedicatedRoute: '/operations',
    dedicatedMenuLabel: 'Grooming & Pet Hotel',
    primarySalesLabel: 'Kasir Pet Shop',
  },
  {
    id: 'BIMBEL_KURSUS_GYM',
    label: 'Bimbel, Kursus, Daycare & Gym / Fitness',
    shortLabel: 'Bimbel, Daycare & Gym',
    categoryGroup: 'JASA_PERAWATAN',
    demoBusinessName: 'Akademi Cerdas & Fit Studio',
    demoOwnerName: 'Ibu Rina Kusuma',
    demoEmail: 'demo.bimbel@kasirakun.id',
    demoRegionCode: 'ID-YO-YOG',
    headline: 'Pantau iuran bulanan, absensi kelas, dan honor pengajar tanpa rekap manual',
    summary:
      'Pas untuk bimbel, tempat kursus, penitipan anak (daycare), serta gym atau studio olahraga yang mengelola iuran rutin dan jadwal pertemuan.',
    keyBenefitTitle: 'Manfaat untuk Bimbel, Daycare & Gym',
    keyBenefits: [
      'Langsung terlihat siswa atau member mana yang sudah bayar dan mana yang mendekati jatuh tempo.',
      'Kirim pengingat pembayaran iuran bulanan langsung ke WhatsApp orang tua atau member.',
      'Absensi kehadiran tiap sesi langsung terhubung ke hitungan honor tutor atau instruktur.',
    ],
    features: [
      { title: 'Tagihan SPP & Iuran Bulanan', detail: 'Catat pembayaran bulanan dan pantau jatuh tempo tanpa perlu cek buku catatan satu per satu.' },
      { title: 'Absensi Kehadiran Pertemuan', detail: 'Tandai hadir, izin, atau tidak masuk untuk setiap pertemuan kelas maupun kunjungan gym.' },
      { title: 'Rekap Honor Pengajar', detail: 'Jumlah pertemuan mengajar langsung dikalikan tarif per sesi untuk mempermudah gajian.' },
    ],
    recommendedPlan: 'BASIC',
    recommendedAddOns: [],
    supportsPos: false,
    supportsCatalog: true,
    supportsRawMaterialsAndBom: false,
    supportsStockProcurement: false,
    supportsQrTablesAndKitchen: false,
    supportsPromoMenu: false,
    dedicatedRoute: '/operations',
    dedicatedMenuLabel: 'SPP, Absensi & Honor',
    primarySalesLabel: 'SPP, Absensi & Honor',
  },
  {
    id: 'FREELANCE',
    label: 'Jasa & Freelance',
    shortLabel: 'Jasa & Freelance',
    categoryGroup: 'JASA_PERAWATAN',
    demoBusinessName: 'Studio Desain Kreatif',
    demoOwnerName: 'Raka Mahendra',
    demoEmail: 'demo.freelance@kasirakun.id',
    demoRegionCode: 'ID-NONE',
    headline: 'Buat tagihan proyek yang rapi, pantau uang muka, dan catatan pajak jasa',
    summary:
      'Cocok untuk desainer, fotografer, konsultan, programmer, dan pekerja jasa mandiri yang hanya butuh pencatatan proyek tanpa menu stok gudang.',
    keyBenefitTitle: 'Manfaat untuk Pekerja Jasa & Freelance',
    keyBenefits: [
      'Tampilan sangat bersih karena menu gudang dan stok barang yang tidak diperlukan langsung disembunyikan.',
      'Simpan daftar paket jasa, uang muka proyek, dan riwayat tagihan klien dengan tertata.',
      'Hitungan pajak penghasilan untuk pekerja jasa mandiri disiapkan otomatis sesuai ketentuan yang berlaku.',
    ],
    features: [
      { title: 'Tagihan Proyek & Pembayaran Bertahap', detail: 'Buat nota uang muka maupun pelunasan proyek dengan tampilan yang rapi dan meyakinkan.' },
      { title: 'Daftar Klien & Riwayat Kerja', detail: 'Simpan kontak klien dan pantau total nilai proyek yang sudah diselesaikan sepanjang tahun.' },
      { title: 'Catatan Biaya & Alat Kerja', detail: 'Catat pengeluaran internet, langganan aplikasi, hingga perawatan laptop atau kamera.' },
    ],
    recommendedPlan: 'BASIC',
    recommendedAddOns: [],
    supportsPos: true,
    supportsCatalog: true,
    supportsRawMaterialsAndBom: false,
    supportsStockProcurement: false,
    supportsQrTablesAndKitchen: false,
    supportsPromoMenu: false,
    primarySalesLabel: 'Invoice Proyek & Jasa',
  },

  // =========================================================================
  // 5. RENTAL, PROPERTI & LAPANGAN
  // =========================================================================
  {
    id: 'RENTAL_KENDARAAN',
    label: 'Rental Mobil & Motor',
    shortLabel: 'Rental Mobil & Motor',
    categoryGroup: 'RENTAL_PROPETI',
    demoBusinessName: 'Nusantara Trans Rental',
    demoOwnerName: 'Pak Hendra Gunawan',
    demoEmail: 'demo.rental@kasirakun.id',
    demoRegionCode: 'ID-BA-DPS',
    headline: 'Jadwal mobil dan motor terpantau, syarat KTP tersimpan, kontrak siap cetak',
    summary:
      'Dirancang untuk usaha sewa mobil dan motor harian maupun mingguan agar jadwal kendaraan, denda keterlambatan, dan surat perjanjian selalu rapi.',
    keyBenefitTitle: 'Manfaat untuk Usaha Rental Kendaraan',
    keyBenefits: [
      'Denda kelebihan jam sewa dan selisih bensin saat kembali langsung terhitung otomatis.',
      'Catat nomor KTP, SIM, posisi kilometer, dan kondisi kendaraan saat serah terima di dalam transaksi.',
      'Surat perjanjian sewa kendaraan siap dicetak dan ditandatangani dalam sekali klik.',
    ],
    features: [
      { title: 'Jadwal Kendaraan, Kilometer & Bensin', detail: 'Catat posisi kilometer dan isi bensin saat kendaraan keluar maupun saat dikembalikan.' },
      { title: 'Catatan Identitas & Surat Kontrak', detail: 'Data penyewa tercatat rapi dan surat kontrak sewa siap dicetak tanpa perlu diketik ulang.' },
      { title: 'Hitungan Lembur & Uang Jaminan', detail: 'Kelebihan jam sewa dan pengembalian uang jaminan terhitung jelas tanpa perdebatan.' },
    ],
    recommendedPlan: 'BASIC',
    recommendedAddOns: [],
    supportsPos: false,
    supportsCatalog: false,
    supportsRawMaterialsAndBom: false,
    supportsStockProcurement: false,
    supportsQrTablesAndKitchen: false,
    supportsPromoMenu: false,
    dedicatedRoute: '/operations',
    dedicatedMenuLabel: 'Armada & Kontrak Rental',
    primarySalesLabel: 'Armada & Kontrak Rental',
  },
  {
    id: 'SEWA_LAPANGAN',
    label: 'Sewa Lapangan (Badminton / Futsal / Padel)',
    shortLabel: 'Sewa Lapangan',
    categoryGroup: 'RENTAL_PROPETI',
    demoBusinessName: 'Arena Sport Badminton & Padel',
    demoOwnerName: 'Coach Arif Wibowo',
    demoEmail: 'demo.lapangan@kasirakun.id',
    demoRegionCode: 'ID-JK-JKT',
    headline: 'Jadwal sewa lapangan bebas bentrok, catatan DP dan kantin jadi satu',
    summary:
      'Khusus pengelola lapangan badminton, futsal, mini soccer, dan padel untuk mengatur jam main, uang muka pesanan, hingga jualan minuman dan alat.',
    keyBenefitTitle: 'Manfaat untuk Pengelola Lapangan',
    keyBenefits: [
      'Jadwal jam main otomatis dicek agar satu lapangan tidak pernah dipesan dua rombongan di jam yang sama.',
      'Catat uang muka saat pemesanan dan sisa pelunasannya begitu pemain datang ke lokasi.',
      'Sewa raket, beli kok, atau pesan minuman dingin di kantin bisa langsung dicatat dalam satu tempat.',
    ],
    features: [
      { title: 'Jadwal Jam Main Anti Bentrok', detail: 'Pilih nomor lapangan, tanggal, jam mulai, dan lama main dengan tampilan jadwal yang jelas.' },
      { title: 'Pantau Uang Muka & Pelunasan', detail: 'Bedakan jadwal yang baru bayar uang muka dengan yang sudah lunas, lalu kirim konfirmasi lewat WhatsApp.' },
      { title: 'Kasir Kantin & Sewa Alat', detail: 'Catat penjualan minuman dan sewa raket atau bola di luar biaya sewa lapangan.' },
    ],
    recommendedPlan: 'BASIC',
    recommendedAddOns: [],
    supportsPos: true,
    supportsCatalog: true,
    supportsRawMaterialsAndBom: false,
    supportsStockProcurement: true,
    supportsQrTablesAndKitchen: false,
    supportsPromoMenu: true,
    dedicatedRoute: '/operations',
    dedicatedMenuLabel: 'Booking Lapangan & DP',
    primarySalesLabel: 'Kasir Kantin & Alat',
  },
  {
    id: 'HOMESTAY_VILLA',
    label: 'Homestay, Villa & Penginapan',
    shortLabel: 'Homestay & Villa',
    categoryGroup: 'RENTAL_PROPETI',
    demoBusinessName: 'Villa Sawah Tenang Ubud',
    demoOwnerName: 'Ibu Ni Luh Sari',
    demoEmail: 'demo.villa@kasirakun.id',
    demoRegionCode: 'ID-BA-GYR',
    headline: 'Kalender tamu teratur, potongan aplikasi pesan kamar dan pajak daerah langsung jelas',
    summary:
      'Cocok untuk pemilik homestay, guest house, cabin, dan villa agar jadwal masuk-keluar tamu, potongan komisi aplikasi, dan pajak penginapan selalu rapi.',
    keyBenefitTitle: 'Manfaat untuk Homestay & Villa',
    keyBenefits: [
      'Catat pesanan per malam maupun per jam lengkap dengan status tamu masuk, keluar, dan jadwal bersih-bersih.',
      'Potongan komisi dari Traveloka, Airbnb, atau Tiket.com langsung terhitung agar Anda tahu uang bersih yang diterima.',
      'Pajak penginapan daerah dicatat terpisah sehingga tidak tercampur dengan pemasukan bersih pemilik.',
    ],
    features: [
      { title: 'Kalender Kamar & Jadwal Bersih-Bersih', detail: 'Pantau kamar yang terisi, kosong, atau sedang dibersihkan sebelum tamu berikutnya datang.' },
      { title: 'Hitungan Bersih dari Aplikasi Pesan', detail: 'Bandingkan pemasukan dari tamu langsung dengan tamu lewat aplikasi pemesanan secara jelas.' },
      { title: 'Pajak Penginapan Terpisah', detail: 'Pajak daerah sesuai lokasi penginapan dipisahkan otomatis dari pendapatan utama.' },
    ],
    recommendedPlan: 'PRO',
    recommendedAddOns: [],
    supportsPos: false,
    supportsCatalog: false,
    supportsRawMaterialsAndBom: false,
    supportsStockProcurement: false,
    supportsQrTablesAndKitchen: false,
    supportsPromoMenu: false,
    dedicatedRoute: '/operations',
    dedicatedMenuLabel: 'Booking Homestay & Villa',
    primarySalesLabel: 'Booking Homestay & Villa',
  },
  {
    id: 'KOST_KONTRAKAN',
    label: 'Kost & Kontrakan',
    shortLabel: 'Kost & Kontrakan',
    categoryGroup: 'RENTAL_PROPETI',
    demoBusinessName: 'Kost Griya Nyaman',
    demoOwnerName: 'Ibu Dewi Hartono',
    demoEmail: 'demo.kost@kasirakun.id',
    demoRegionCode: 'ID-YO-SLM',
    headline: 'Pantau kamar kosong, tagihan bulanan lewat WhatsApp, dan uang jaminan tetap terpisah',
    summary:
      'Khusus pemilik kost dan rumah kontrakan untuk mencatat kamar terisi, tanggal jatuh tempo sewa, uang jaminan penghuni, dan pajak sewa bangunan.',
    keyBenefitTitle: 'Manfaat untuk Pemilik Kost & Kontrakan',
    keyBenefits: [
      'Menu bersih tanpa tampilan kasir toko atau gudang yang tidak terpakai oleh pemilik kost.',
      'Uang jaminan penghuni disimpan di catatan terpisah agar tidak tercampur dengan uang sewa bulanan.',
      'Kirim pengingat bayar sewa bulanan langsung ke WhatsApp penghuni tanpa ribet.',
    ],
    features: [
      { title: 'Status Kamar & Tagihan Bulanan', detail: 'Lihat kamar yang terisi atau kosong, tanggal jatuh tempo, dan riwayat pembayaran tiap penghuni.' },
      { title: 'Catatan Uang Jaminan Terpisah', detail: 'Uang jaminan mudah dikembalikan saat penghuni keluar tanpa mengacaukan laporan keuntungan.' },
      { title: 'Hitungan Pajak Sewa Bangunan', detail: 'Pajak sewa bangunan otomatis terhitung sesuai aturan sehingga laporan akhir bulan tetap rapi.' },
    ],
    recommendedPlan: 'BASIC',
    recommendedAddOns: [],
    supportsPos: false,
    supportsCatalog: false,
    supportsRawMaterialsAndBom: false,
    supportsStockProcurement: false,
    supportsQrTablesAndKitchen: false,
    supportsPromoMenu: false,
    dedicatedRoute: '/kost',
    dedicatedMenuLabel: 'Kamar & Tagihan Kost',
    primarySalesLabel: 'Kamar & Tagihan Kost',
  },
  {
    id: 'SEWA_GARASI',
    label: 'Sewa Garasi Mobil',
    shortLabel: 'Sewa Garasi Mobil',
    categoryGroup: 'RENTAL_PROPETI',
    demoBusinessName: 'Garasi Aman Residence',
    demoOwnerName: 'Pak Bambang Setyawan',
    demoEmail: 'demo.garasi@kasirakun.id',
    demoRegionCode: 'ID-JK-JKT',
    headline: 'Catat petak garasi, plat nomor penyewa, dan pengingat jatuh tempo bulanan',
    summary:
      'Pas untuk usaha sewa garasi mobil bulanan atau harian di area perumahan agar petak kosong, data mobil, dan jadwal pembayaran selalu terpantau.',
    keyBenefitTitle: 'Manfaat untuk Usaha Sewa Garasi',
    keyBenefits: [
      'Tampilan sangat ringkas dan cocok memakai Paket Basic Rp49rb tanpa menu stok yang membingungkan.',
      'Langsung tahu petak garasi mana yang masih kosong, terisi, atau sudah waktunya perpanjang sewa.',
      'Kirim pengingat bayar sewa bulanan langsung ke WhatsApp pemilik mobil.',
    ],
    features: [
      { title: 'Daftar Petak Garasi & Plat Nomor', detail: 'Catat nomor petak, jenis garasi beratap atau tertutup, plat nomor mobil, dan kontak pemilik.' },
      { title: 'Tagihan Bulanan & Pengingat WA', detail: 'Tandai mana yang sudah lunas atau jatuh tempo, lalu kirim pengingat langsung lewat WhatsApp.' },
      { title: 'Pengaturan Pajak yang Fleksibel', detail: 'Menyesuaikan jenis pajak sewa tempat atau parkir sesuai ketentuan di daerah Anda.' },
    ],
    recommendedPlan: 'BASIC',
    recommendedAddOns: [],
    supportsPos: false,
    supportsCatalog: false,
    supportsRawMaterialsAndBom: false,
    supportsStockProcurement: false,
    supportsQrTablesAndKitchen: false,
    supportsPromoMenu: false,
    dedicatedRoute: '/operations',
    dedicatedMenuLabel: 'Slot & Tagihan Garasi',
    primarySalesLabel: 'Slot & Tagihan Garasi',
  },

  // Backward-compatible legacy alias (hidden from new pickers, keeps old persisted workspaces working)
  {
    id: 'BARBERSHOP_SALON',
    label: 'Barbershop & Salon (Legacy)',
    shortLabel: 'Barbershop & Salon',
    categoryGroup: 'JASA_PERAWATAN',
    demoBusinessName: 'Gentleman Cuts & Salon',
    demoOwnerName: 'Mas Bagus',
    demoEmail: 'demo.barbersalon@kasirakun.id',
    demoRegionCode: 'ID-JK-JKT',
    headline: 'Kasir Jasa Potong & Perawatan dengan Komisi Kapster',
    summary: 'Mode kompatibilitas untuk workspace lama Barbershop & Salon.',
    keyBenefitTitle: 'Manfaat Utama',
    keyBenefits: ['Kasir jasa potong & produk haircare.', 'Komisi kapster otomatis.'],
    features: [{ title: 'Kasir Jasa & Produk', detail: 'Gabungkan layanan potong dan produk retail.' }],
    recommendedPlan: 'PRO',
    recommendedAddOns: [],
    supportsPos: true,
    supportsCatalog: true,
    supportsRawMaterialsAndBom: false,
    supportsStockProcurement: true,
    supportsQrTablesAndKitchen: false,
    supportsPromoMenu: true,
    dedicatedRoute: '/operations',
    dedicatedMenuLabel: 'Antrean & Komisi Kapster',
    primarySalesLabel: 'Kasir Salon & Kapster',
    isLegacyAlias: true,
  },
];

export const ACTIVE_VERTICAL_DEFINITIONS: VerticalDefinition[] = ALL_VERTICAL_DEFINITIONS.filter(
  (v) => !v.isLegacyAlias
);

export const VERTICAL_LABELS_MAP: Record<BusinessVertical, string> = ALL_VERTICAL_DEFINITIONS.reduce(
  (acc, item) => {
    acc[item.id] = item.label;
    return acc;
  },
  {} as Record<BusinessVertical, string>
);

export const VERTICAL_SHORT_LABELS_MAP: Record<BusinessVertical, string> =
  ALL_VERTICAL_DEFINITIONS.reduce(
    (acc, item) => {
      acc[item.id] = item.shortLabel;
      return acc;
    },
    {} as Record<BusinessVertical, string>
  );

export interface ResolvedVerticalMeta extends VerticalDefinition {
  defaultCategoryName: string;
  defaultItemType: ItemType;
}

function resolveDefaultCategoryAndItemType(
  vertical: BusinessVertical
): { defaultCategoryName: string; defaultItemType: ItemType } {
  switch (vertical) {
    case 'WARUNG_SEMBAKO':
      return { defaultCategoryName: 'Sembako & Kebutuhan Pokok', defaultItemType: 'RETAIL_GOODS' };
    case 'TOKO_RETAIL':
      return { defaultCategoryName: 'Kebutuhan Pokok & Sembako', defaultItemType: 'RETAIL_GOODS' };
    case 'TOKO_FASHION':
      return { defaultCategoryName: 'Pakaian & Sepatu', defaultItemType: 'RETAIL_GOODS' };
    case 'TOKO_BANGUNAN':
      return { defaultCategoryName: 'Material Bangunan', defaultItemType: 'RETAIL_GOODS' };
    case 'TOKO_BUAH_SAYUR':
      return { defaultCategoryName: 'Buah Segar & Sayuran', defaultItemType: 'RETAIL_GOODS' };
    case 'TOKO_DUPA_SEMBAHYANG':
      return { defaultCategoryName: 'Dupa & Sarana Sembahyang', defaultItemType: 'RETAIL_GOODS' };
    case 'TOKO_FROZEN_FOOD':
      return { defaultCategoryName: 'Nugget, Sosis & Frozen Food', defaultItemType: 'RETAIL_GOODS' };
    case 'KEDAI_MAKAN':
    case 'RESTORAN':
      return { defaultCategoryName: 'Menu Utama', defaultItemType: 'MENU_ITEM' };
    case 'BAKERY_CATERING':
      return { defaultCategoryName: 'Roti, Kue & Hampers', defaultItemType: 'MENU_ITEM' };
    case 'BARBERSHOP':
    case 'BARBERSHOP_SALON':
      return { defaultCategoryName: 'Layanan Cukur & Grooming', defaultItemType: 'SERVICE_FREELANCE' };
    case 'SALON_KECANTIKAN':
      return { defaultCategoryName: 'Perawatan & Treatment Salon', defaultItemType: 'SERVICE_FREELANCE' };
    case 'SPA_WELLNESS':
      return { defaultCategoryName: 'Paket SPA & Refleksi', defaultItemType: 'SERVICE_FREELANCE' };
    case 'LAUNDRY':
      return { defaultCategoryName: 'Layanan Cuci Kiloan & Satuan', defaultItemType: 'SERVICE_FREELANCE' };
    case 'CUCI_KENDARAAN':
      return { defaultCategoryName: 'Paket Cuci Motor & Mobil', defaultItemType: 'SERVICE_FREELANCE' };
    case 'PET_SHOP':
      return { defaultCategoryName: 'Pakan & Grooming Hewan', defaultItemType: 'RETAIL_GOODS' };
    case 'BIMBEL_KURSUS_GYM':
      return { defaultCategoryName: 'Paket Kelas & Membership', defaultItemType: 'SERVICE_FREELANCE' };
    case 'FREELANCE':
      return { defaultCategoryName: 'Paket Layanan Jasa', defaultItemType: 'SERVICE_FREELANCE' };
    case 'RENTAL_KENDARAAN':
      return { defaultCategoryName: 'Armada Sewa Mobil & Motor', defaultItemType: 'SERVICE_FREELANCE' };
    case 'SEWA_LAPANGAN':
      return { defaultCategoryName: 'Tarif Sewa Lapangan & Kantin', defaultItemType: 'SERVICE_FREELANCE' };
    case 'HOMESTAY_VILLA':
      return { defaultCategoryName: 'Kamar, Villa & Layanan Tamu', defaultItemType: 'SERVICE_FREELANCE' };
    case 'KOST_KONTRAKAN':
      return { defaultCategoryName: 'Sewa Kamar & Utilitas', defaultItemType: 'SERVICE_FREELANCE' };
    case 'SEWA_GARASI':
      return { defaultCategoryName: 'Tarif Sewa Slot Garasi', defaultItemType: 'SERVICE_FREELANCE' };
    case 'MANUFAKTUR_KECIL':
      return { defaultCategoryName: 'Produk Jadi & Custom Jahit/Mebel', defaultItemType: 'RETAIL_GOODS' };
    case 'PETERNAKAN_PERTANIAN':
      return { defaultCategoryName: 'Hasil Panen, Pakan & Bibit', defaultItemType: 'RETAIL_GOODS' };
    default:
      return { defaultCategoryName: 'Produk Utama', defaultItemType: 'RETAIL_GOODS' };
  }
}

export function getVerticalMeta(vertical: BusinessVertical): ResolvedVerticalMeta {
  const base =
    ALL_VERTICAL_DEFINITIONS.find((v) => v.id === vertical) ?? ALL_VERTICAL_DEFINITIONS[0];
  const defaults = resolveDefaultCategoryAndItemType(base.id);
  return {
    ...base,
    ...defaults,
  };
}
