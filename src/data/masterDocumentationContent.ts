export interface ApiKeyDocEntry {
  no: number;
  key: string;
  group: 'NEON_DB' | 'OBJECT_STORAGE' | 'AUTH_GOOGLE' | 'DOKU_QRIS' | 'WA_FONNTE' | 'SECURITY_SSE';
  groupLabel: string;
  requiredLabel: 'Wajib' | 'Wajib Jualan' | 'Disarankan' | 'Opsional';
  portalName: string;
  portalUrl: string;
  howToGet: string;
  exampleValue: string;
}

export interface SetupStepSection {
  id: string;
  title: string;
  summary: string;
  autoNote: string;
  steps: string[];
}

export const MASTER_FULL_PROMPT_TEXT = `[FASE 1 — ARSITEKTUR INTI, DESIGN SYSTEM & KEAMANAN]
Bangun platform SaaS multi-tenant "KasirAkun UMKM" berbasis React + Vite + TypeScript + Express + Prisma ORM (Neon PostgreSQL) + Tailwind CSS yang berjalan optimal di Vercel Serverless, PWA, serta Android Capacitor (APK & Play Store AAB).
- Design System Anti-AI-Slop:
  * Brand Mode (Landing Page /): asymmetric split hero, whitespace lega, copywriting bahasa Indonesia konkret tanpa jargon AI.
  * Product Mode (Dashboard, POS, KDS, Inventory, Accounting, Master Admin): kepadatan data jernih, border hairline 1px, Warm Stone (#FAFAF9, #FFFFFF, #E7E5E4, #1C1917, #57534E) + Deep Emerald (#059669), font Plus Jakarta Sans + JetBrains Mono (wajib tabular-nums untuk seluruh nominal Rupiah, stok, dan kolom Debit/Kredit), ikon eksklusif lucide-react (strokeWidth=1.75), tanpa animasi lambat pada klik POS/KDS.
- Keamanan & Multi-Tenant:
  * Isolasi ketat per tenantId, RBAC Staff (OWNER, MANAGER, CASHIER, KITCHEN, ACCOUNTANT), HMAC-SHA256 signed session cookie, WebAuthn Passkey + Biometrik Native Android, Anti-Bot CAPTCHA bawaan / Cloudflare Turnstile, serta enkripsi AES-256-GCM untuk kredensial payment gateway & Master Vault API Keys.

[FASE 2 — 25 VERTIKAL UMKM, POS TIMBANG 3-MODE, MIX BARCODE FROZEN FOOD, QR MEJA, KDS & OPERASIONAL KHUSUS]
Dukung 25 jenis usaha UMKM Indonesia secara native dalam registry terpadu (ACTIVE_VERTICAL_DEFINITIONS):
1. Warung Sembako / Kelontong (Barcode + Harga Grosir/Eceran + Hutang Pelanggan)
2. Toko Retail / Minimarket (Multi-varian, Barcode, Master Katalog Global)
3. Peternakan & Pertanian (Modul Agro /agro: Siklus Panen/Ternak, HPP Pakan/Bibit)
4. Kedai Makan / Warung Nasi / Cafe (POS Cepat, PB1 10%, Resep & HPP)
5. Restoran & Fine Dining (Denah Meja, QR Self-Order, Kitchen Display System / KDS, Split Bill)
6. Jasa / Freelance & Agensi (Penawaran/Invoice Proyek, PPh Pasal 56 / 21 Freelance, Kontrak Digital)
7. Kost & Kontrakan (Modul /kost: Denah Kamar, Tagihan Bulanan, Deposit, Pengingat WA)
8. Manufaktur Kecil / Konveksi / Mebel (Modul /operations: SPK Produksi, Formula BOM & Bahan Baku)
9. Laundry Kiloan & Satuan (Modul /operations: Antrean Cuci/Setrika/Siap Ambil, Estimasi Selesai)
10. Cuci Mobil & Motor / Detailing (Modul /operations: Antrean Bay Cuci, Plat Nomor, Paket Detailing)
11. Barbershop & Pangkas Rambut (Modul /operations: Antrean Kapster, Booking Jadwal)
12. Salon Kecantikan & Spa (Modul /operations: Booking Terapis, Paket Treatment)
13. Klinik Pratama & Apotek (Modul /operations: Antrean Pasien, Batch & Expired Obat)
14. Toko Bangunan & Material (Modul /operations: Pengiriman Armada Truk/Pick-up, Harga Grosir)
15. Toko Roti & Bakery / Kue (Modul /operations: Pre-Order Kue Ulang Tahun, Resep/BOM & HPP)
16. Rental Mobil & Motor (Modul /operations: Armada Kendaraan, Kontrak Sewa, Cek Kondisi)
17. Sewa Lapangan Olahraga (Modul /operations: Slot Lapangan Futsal/Badminton/Padel, Jadwal Booking)
18. Pet Shop & Grooming (Modul /operations: Jadwal Grooming & Penitipan Hewan, Retail Pakan)
19. Gym & Fitness Studio (Modul /operations: Membership Bulanan, Absensi Member, Kelas)
20. Bimbel & Kursus / Les Privat (Modul /operations: Siswa, Tagihan SPP, Jadwal Tutor)
21. Penginapan / Homestay & Villa (Modul /operations: Unit Kamar, Check-in/Check-out, Tarif Malam)
22. Bengkel Motor & Mobil (Modul /operations: Pit/Bay Servis, Suku Cadang, Jasa Mekanik)
23. Toko Buah, Sayur & Hasil Bumi (POS Timbang 3-Mode, Harga per Kg/Ons/Ikat)
24. Toko Daging, Ikan & Frozen Food (Mix Barcode Timbang + Kemasan, Kontrol Suhu/Batch)
25. Kedai Kopi / Coffee Shop & Roastery (Resep/BOM Gramasi Kopi, Modifier Minuman, QR Meja/KDS)

[FASE 3 — AKUNTANSI SAK EMKM & PERPAJAKAN DJP / CORETAX 2026]
- Semua nominal uang wajib memakai decimal.js (NUMERIC(19, 4)), dilarang memakai floating-point JS untuk perhitungan akuntansi.
- Jurnal ganda permanen (immutable double-entry SUM(debit) === SUM(credit)) otomatis tercatat pada setiap penjualan POS, HPP/COGS, pembelian stok, biaya operasional, penyusutan aset, pembayaran utang/piutang, dan penyesuaian stok.
- Laporan keuangan lengkap: Jurnal Umum, Buku Besar, Neraca Saldo, Laba Rugi, Neraca (Balance Sheet), dan Arus Kas.
- Kepatuhan Pajak Indonesia 2026:
  * Tracker Omzet Bebas Pajak WP OP UMKM Rp500 juta/tahun (PP 20/2026 & PP 55/2022) + tarif PPh Final 0,5% setelah melewati ambang batas.
  * PB1 Pajak Restoran (default 10%, dapat disesuaikan per daerah dari Master Admin).
  * PPN 11% Efektif menggunakan skema DPP Nilai Lain 11/12 x 12% untuk PKP.
  * Pemotongan PPh Jasa / Freelance (Pasal 21 / 56).

[FASE 4 — 2 PAKET SAAS (BASIC & PRO), ADD-ON MODULAR, QRIS INSTAN & WHATSAPP FONNTE]
- Model harga disederhanakan menjadi 2 paket inti: BASIC (Rp49.000/bln atau Rp490.000/thn · maks 2 pegawai termasuk pemilik) dan PRO (Rp99.000/bln atau Rp990.000/thn · maks 4 pegawai termasuk pemilik). Cetak struk, simulasi harga jual, promo & pelanggan, serta pajak UMKM sederhana termasuk di semua paket. Paket Pro menambahkan Stok Opname, Pergudangan Pro (Sisa Stok Gudang, Stok di Rak, FMI/SMI/DMI), Pajak Pro, dan Pembukuan Pro. Sisa modul menjadi Add-On modular (Tambah Gudang, Cabang, Landing Page, Pegawai, QR Meja & Dapur, QRIS Dinamis DOKU, WA Otomatis). Lisensi LIFETIME khusus diberikan langsung oleh Master Admin disertai menu Layanan Maintenance eksklusif.
- Integrasi DOKU QRIS Dinamis (Sandbox & Production) untuk pembayaran langganan SaaS akun Master dan kasir; saat QRIS Dinamis nonaktif, kasir otomatis menyediakan Bayar Tunai dan QRIS Instan (QRIS statis dengan verifikasi manual kasir).
- Integrasi WhatsApp Fonnte untuk struk digital, tagihan kost/membership/invoice, dan relay numpang device Master dengan kuota harian per tenant.

[FASE 5 — OFFLINE-FIRST, MODE HEMAT DATABASE NEON & REALTIME TANPA QUERY DB]
- Arsitektur Local-First menggunakan IndexedDB (offline_transactions, pending_workspaces, master_catalog_cache, workspace_cache).
- Mode Hemat Database Neon (DAILY_SCHEDULED sebagai default di Web, PWA, APK, AAB):
  * Operasional siang hari 100% lokal + realtime layar pelanggan/KDS/QR via SSE + Upstash Redis REST (0 query ke Neon PostgreSQL).
  * Backup otomatis terjadwal 1x/hari pukul 00:00 WITA (Asia/Makassar, UTC+8) + jitter deterministik 0-299 detik per tenant, plus susul otomatis (missed-midnight catch-up) keesokan hari saat login, saat online/background, atau saat aplikasi dibuka kembali jika jam 00:00 WITA perangkat mati/offline — serta tombol opsional Backup Sekarang kapan saja.
  * Transmisi Delta Sync (DELTA_V1) + kompresi Gzip (Content-Encoding: gzip di Web/PWA, dan JSON envelope __gzipBase64 di Android CapacitorHttp agar aman menembus bridge Java & selalu jauh di bawah batas 4,5 MB Vercel).
  * Idempotensi transaksi offline melalui clientTxId pada /api/pos/offline-sync dengan flag deferPostgresWrite agar tidak memicu double-write ke Neon.
  * Ekspor & impor Backup JSON lokal dengan validasi skema dan rebinding tenantId aman.

[FASE 6 — BETTER AUTH, GOOGLE OAUTH, MASTER VAULT 2-ARAH & ANDROID PLAY STORE AAB]
- Better Auth terintegrasi Neon PostgreSQL + Login Google OAuth 2.0 untuk Master Admin dan pendaftar UMKM baru, serta sinkronisasi skema otomatis (prisma db push) saat deploy di Vercel tanpa terminal.
- Konsol Master Admin terpusat termasuk API & Secret Vault 2-Arah (Sinkronisasi Neon <-> Vercel <-> AI Studio + Export .env) serta Dokumentasi & Panduan.
- Pemaketan Android Capacitor (capacitor.config.json) dengan mobile-fetch-bridge.ts, Biometrik Native, dan GitHub Actions .github/workflows/android-playstore-aab.yml.

[FASE 7 — UPGRADE UI/UX MODERN WEB & APK/AAB, DECLUTTER NOTIFIKASI & KONTROL PER-USER MASTER ADMIN]
- POS Mobile Bottom Sheet + Quick Cash 1-Ketuk, Haptic Feedback (Capacitor Haptics + fallback vibrate), dan Pull-to-Refresh pada layar mobile.
- Mode Malam (Dark Mode) opsional untuk Kasir & KDS menggunakan Tailwind v4 @custom-variant dark dengan palet Warm Stone gelap, Quick Unlock PIN (4-6 digit) + Biometrik untuk ganti shift cepat tanpa login ulang, serta 1-klik Tutup Shift & Backup langsung ke Neon.
- Pengurangan keterangan/notifikasi tidak perlu: indikator offline diam saat operasional normal siang hari, dismiss Passkey permanen di localStorage, lonceng notifikasi hanya muncul saat ada alert aktif, serta kartu build .AAB disembunyikan dari tenant reguler.
- Master Admin -> Pelanggan & Pengaturan Per User (Bagian 3c): atur mode database, jam & zona backup (WITA/WIB/WIT), impor katalog saat login, mode shift kasir, mode malam default, dan reset PIN cepat untuk tiap pelanggan.

[FASE 8 — LOGIN OTP & QR, KATALOG CSV OPENFOODFACTS, LOG 7 HARI, PEMISAHAN MENU UMKM, ATURAN SEWA & CEK ENV/SSE]
- Metode Login Anti-Bentrok Tambahan: Kode Masuk 1x Pakai (OTP 6 angka via Email/WA, berlaku 5 menit maks 5 percobaan) + QR / Kode Pairing Lintas Perangkat (6 karakter, berlaku 3 menit, disetujui dari perangkat yang sudah login), melengkapi Google OAuth & Passkey/Sidik Jari.
- Katalog Produk Pusat & Impor CSV OpenFoodFacts: kolom barcode dibuat nullable (IS NULLABLE = YES) agar barang tanpa barcode bisa langsung disimpan; impor CSV otomatis mendeteksi format OpenFoodFacts multibahasa (1.061 kolom TSV), menyaring fragmen multi-baris, mengelompokkan 9.203 produk lengkap ke 13 kategori UMKM Indonesia (total 10.569 produk terindeks), serta memisahkan 420 produk hanya-barcode ke antrean pengayaan Web/Google.
- Log Aktivitas Menyeluruh & Backup Retensi 7 Hari: mencatat aktivitas pengguna, aksi Master Admin, percobaan login berhasil/gagal, dan error sistem; backup otomatis ke database dengan pembersihan otomatis log >7 hari; fitur saring per akun/peran/kategori/status, unduh CSV/JSON, dan arsip ke Neon Object Storage.
- Validasi & Pengalaman Pengguna: pesan error form modal tampil langsung di dalam modal (sticky atas), penghitung batas panjang karakter (sisa huruf & min/maks) aktif di seluruh modul, dan penyederhanaan bahasa non-teknis di Landing Page, Demo, Onboarding, dan Akun Asli.
- Pemisahan Menu & Sub-Menu Fungsional 20+ UMKM Khusus (kecuali Warung Sembako & Toko Retail yang dipertahankan utuh) + Aturan Seragam Usaha Sewa & Booking: Uang Jaminan/Deposit bersifat opsional, Denda Keterlambatan bersifat opsional atas keputusan pengelola, serta formulir Catat Bayar seragam dengan Buat Tagihan dan dibedakan warna tombol + status (Merah=Telat, Kuning=Jatuh Tempo/H-3, Hijau=Lebih Awal/Normal).
- Menu Cek Status Env & SSE Live di Konsol Master Admin: mengecek pembacaan 22 variabel Vercel & melakukan ping nyata Upstash Redis (PONG) + uji live EventSource SSE tanpa membangunkan database Neon (disertai opsi ping SQL Neon terpisah dan panduan pengecekan mandiri 3 langkah).

[FASE 9 — HANDOFF WEB->APK/PWA TERKUNCI, SINGLE-DEVICE SESSION GUARD, VALIDASI DEMO & LIFETIME MAINTENANCE EKSKLUSIF]
- Pilihan Pasca-Login Web vs Aplikasi (APK Prioritas 1, PWA Prioritas 2): Login di browser Web tetap di Web hingga selesai autentikasi, lalu menampilkan dialog pilihan "Tetap di Browser Web" atau "Pindah ke Aplikasi (Utamakan APK, lalu PWA)" dengan membawa token serah-terima 1x pakai (/app-handoff?token=...) agar akun langsung terkunci di APK/PWA tanpa perlu login ulang.
- Penyederhanaan Metode Login & Perlindungan Bentrok Perangkat (Single Active Device): Menghapus metode Kode 1x Pakai (OTP) & QR Perangkat (tersisa Username/Email+Sandi, Google, dan Sidik Jari/Passkey). Saat akun yang sama login di perangkat kedua, sistem menampilkan pilihan "Tetap Aktif di Perangkat Sebelumnya" atau "Pindah ke Perangkat Ini" yang secara otomatis menonaktifkan sesi perangkat lama secara real-time melalui SSE tanpa membangunkan database.
- Validasi Ketat Akun Demo 7 Hari: Validasi keunikan email, username, dan nomor WhatsApp (10–15 digit, blokir akun demo kedaluwarsa agar tidak bisa daftar ulang gratis terus-menerus), penguncian otomatis client & server (HTTP 402 DEMO_EXPIRED) saat masa pakai 7 hari habis, dan pengalihan langsung ke pembelian paket.
- Lisensi Lifetime Khusus Master Admin & Menu Layanan Maintenance: Opsi Lifetime dihapus dari seluruh halaman publik (Landing, Onboarding, Paket & Fitur, Trial Banner) serta diblokir dari checkout publik; hanya Master Admin yang dapat mengaktifkan status Lifetime melalui tab "Lifetime & Maintenance". Akun Lifetime otomatis mendapatkan menu eksklusif "Layanan Maintenance" di sidebar dengan pilihan paket Rp20.000/bulan, Rp100.000/semester (6 bulan), dan Rp175.000/tahun (12 bulan) mencakup konsultasi, backup bulanan, pembaruan berkala, cek kesehatan data, serta pembuatan & penggunaan menu kustom unik yang terisolasi khusus per akun Lifetime.

[FASE 10 & 11 — PENYEDERHANAAN 2 PAKET (BASIC & PRO), PERGUDANGAN PRO (GUDANG/RAK & FMI/SMI/DMI), QRIS INSTAN & AUDIT UI]
- Paket Basic (Rp49rb/bln, 2 pegawai incl. pemilik) & Pro (Rp99rb/bln, 4 pegawai incl. pemilik), tahunan gratis 2 bulan, dengan Cetak Struk, Simulasi Harga, Promo & Pelanggan, serta Pajak UMKM Sederhana termasuk di semua paket.
- Pergudangan Pro menambahkan Sisa Stok Gudang (warehouseQty), Stok di Rak (shelfQty), transfer Gudang <-> Rak, Stok Opname, dan perhitungan barang FMI / SMI / DMI di menu Gudang, Rak & Opname (/opname).
- Kasir menyediakan Bayar Tunai & QRIS Instan (QRIS statis dengan verifikasi manual kasir, dijurnal ke Bank 1102) saat QRIS Dinamis nonaktif, seluruh field opsional panjang memakai SearchableSelect, dan seluruh bug tombol melewati layar / tombol tambah di bawah tabel pada modul Pembukuan, Pajak, dan Simulasi Harga telah diperbaiki.

[FASE 12 — PENGELOLAAN PEGAWAI KONDISIONAL: ABSENSI WAJAH & SIDIK JARI, LEMBUR, STATUS SAH BPJS & CETAK KITIR GAJI]
- Grup menu Kelola Pegawai (/hr/attendance Absensi & Lembur dan /hr/payroll Gaji, BPJS & Kitir Gaji) hanya muncul otomatis jika pemilik menambahkan minimal 1 pegawai (atau saat pegawai login).
- Check-In/Check-Out mendukung Pengenalan Wajah (wajib pendaftaran wajah 2 sampel terlebih dahulu), Sidik Jari/Passkey perangkat bila didukung hardware (termasuk auto Check-In saat pegawai login memakai Sidik Jari), dan fallback aman Absen Aplikasi, lengkap dengan hitung telat & lembur otomatis.
- Penetapan gaji (Bulanan/Harian), lembur, potongan, serta status sah BPJS Kesehatan & BPJS Ketenagakerjaan (BELUM_TERDAFTAR dikunci mutlak Rp0 agar tidak ada potongan ilegal; TERDAFTAR_AKTIF menghitung iuran sesuai Perpres 64/2020 & BPJS TK). Mendukung cetak Kitir Gaji PDF A4, Thermal 80mm, salin ringkasan WA, dan penjurnalan akuntansi ganda seimbang saat dibayar.

[FASE 13 — WHATSAPP GRATIS TANPA API (LINK 30 HARI PDF/EXCEL), EKSPOR PDF/EXCEL, PENUTUPAN UPLOAD NOTA & HARDENING NEON/KEAMANAN]
- WhatsApp Gratis Tanpa API (wa.me): pengiriman PO ke supplier, retur barang, struk pelanggan, dan ringkasan laporan langsung dari aplikasi tanpa langganan pihak ketiga, menautkan link dokumen publik (/dokumen/:token) aktif 30 hari dengan opsi unduh salinan PDF & Excel (.xls) langsung di halaman penerima.
- Ekspor Laporan Terstandar: seluruh laporan akuntansi, stok, pembelian, dan log sistem menggunakan format PDF & Excel (.xls) (tanpa CSV).
- Kebijakan Upload Media Terkontrol: modul upload bukti pengiriman sementara ditutup di UI dan dikunci di server (/api/upload menolak folder receipts/proofs dengan HTTP 403); upload foto produk hanya aktif bagi vertikal usaha yang membutuhkan tampilan visual (kuliner, kamar kost/villa, produk/jasa visual).
- Hardening Keamanan, SSE & Mode Hemat Neon: penutupan celah bypass SIMULATION tanpa otorisasi Master pada /api/auth/register-onboarded, validasi ketat email & WhatsApp pendaftaran, reconnect otomatis SSE saat perangkat Web/APK/AAB bangun dari sleep (visibilitychange), serta penjadwalan backup log sistem 1x/hari pukul 00:00 WITA tanpa membangunkan Neon saat idle (isNeonWarm guard).

[FASE 14 - KELANCARAN KASIR HARIAN, STRUK BLUETOOTH THERMAL & KENDALI PEMILIK]
- Kasir harian: pembayaran campur (Tunai + QRIS Instan dalam 1 struk), tahan nota sementara (Hold/Resume Cart), struk kustom dengan logo toko & footer WhatsApp, serta cetak langsung ke printer Bluetooth Thermal 58mm/80mm.
- Kendali pemilik di Ringkasan & Stok: deteksi barang mendekati kedaluwarsa, daftar margin produk terendah, peringatan anomali kasir (diskon/retur tidak wajar), serta target omzet harian & bulanan dengan progres otomatis.

[FASE 15 - POS RETAIL MODERN, KARTU STOK, VARIAN, ANALITIK, IMPOR EXCEL, MARKETPLACE & ANDROID 12+ BLUETOOTH]
- Kasir Retail Modern: metode bayar Kartu Debit/Kredit (EDC) dan Transfer Bank (terjurnal ke Bank 1102), Mode Layar Penuh (Fullscreen POS), serta Pintasan Keyboard Kasir (F2 cari/scan, F4 tahan nota, F8 bayar, Esc tutup).
- Katalog & Stok: Kartu Stok kronologis (saldo berjalan + ekspor Excel/PDF), Matriks Varian produk (SKU, harga & stok per kombinasi), Impor Excel (.xlsx/.xls) + template, Ubah Harga Massal, dan Tambah Stok Cepat 1-klik (+1/+5/+10).
- Analitik, Marketplace & Pembukuan: analitik jam tersibuk, Top 10 produk, perbandingan omzet periode lalu, prediksi hari habis stok, pencatatan penjualan Marketplace (Shopee/Tokopedia/TikTok/GoFood) dengan jurnal komisi otomatis (6107), Biaya Rutin 1-Klik, dan Kunci Periode Akuntansi Bulanan.
- Penyederhanaan UX, Mode Hemat Neon & Android 12+ APK/AAB: pemilih cabang/gudang kosong disembunyikan otomatis bagi usaha 1 lokasi; seluruh data baru otomatis masuk snapshot Tenant.settings JSONB di jadwal backup 00:00 WITA tanpa query Neon tambahan; workflow Android APK/AAB menyuntikkan izin Bluetooth Thermal Android 12+ (BLUETOOTH_CONNECT, BLUETOOTH_SCAN neverForLocation, legacy maxSdkVersion 30, dan hardware feature required=false).

[FASE 16 - LIVE DELTA MULTI-PERANGKAT ZERO-NEON, CATCH-UP HARIAN 26 JAM, ADAPTIVE UPSTASH POLLER & INDIKATOR STATUS NAVBAR]
- Pantauan lintas jaringan 0 query Neon: WORKSPACE_LIVE_DELTA lewat SSE + Upstash Redis menyiarkan order POS, pelunasan nota, biaya operasional, retur, void, dan perubahan stok beserta jurnal akuntansi sehingga Ringkasan, Stok, Laba Rugi, Neraca, Arus Kas, dan Kitchen langsung sinkron di perangkat Owner, Kasir, Pegawai, dan Dapur.
- Catch-Up Harian 26 Jam (GET /api/realtime/daily-catchup) + originDeviceId: perangkat yang baru dibuka sore hari langsung menarik riwayat delta harian dari Upstash tanpa membangunkan Neon; perangkat yang ikut transaksi sekaligus memantau (atau usaha 1 perangkat) bebas duplikasi antrean backup.
- Shared Adaptive Upstash Poller (2,5s aktif -> 6s hangat -> 15s idle; 25s user:) menghemat 80-90% perintah Upstash Redis untuk skala 50+ UMKM, dilengkapi indikator ConnectionSyncBadge di Navbar (tombol biru untuk Hemat DB · Live / 1 Perangkat, hijau untuk Real-Time · Live, kuning untuk Offline/Menyambung) dan dukungan penuh Android APK/AAB.

[FASE 17 - ABLY FREE PUSH (6 JUTA PESAN/BLN & 200 KONEKSI), AKTIVASI OTOMATIS >= 2 PERANGKAT & MONITOR ABLY MASTER ADMIN]
- Jalur Realtime Utama Ably Push (ABLY_API_KEY): menerbitkan HS256 JWT baca-saja (50 menit, khusus channel kasirakun:tenant:<tenantId>) di server, streaming langsung lewat https://main.realtime.ably.net/sse tanpa polling sehingga hemat kuota untuk 50+ UMKM aktif gratis, dengan fallback otomatis ke SSE Server Langsung bila belum dikonfigurasi.
- Smart 2-Device Gate (/api/realtime/presence): UMKM dengan 1 perangkat online otomatis menidurkan Ably (0 koneksi & 0 pesan Ably, simpan lokal + backup harian); begitu perangkat ke-2 dengan tenantId sama ikut online, Ably langsung aktif otomatis untuk UMKM tersebut.
- Menu Master Admin Monitor Ably & Perangkat (/api/master/realtime-monitor): memantau konektivitas Ably live, sisa kuota 6 juta pesan/bln & 200 koneksi simultan dari Ably /stats API, jumlah perangkat aktif per UMKM, slot yang dihemat, pengaturan minimal perangkat (2-5), serta panduan setup akun Ably Free.

[FASE 18 - KEPATUHAN ABLY MAU (clientType=server), REALTIME PUBLIK 100% ABLY, OUTBOX PERSISTEN & PERSISTENSI REFRESH SEMUA MENU]
- Kepatuhan Ably MAU (error 40169): seluruh panggilan REST server Ably (publish, history, /stats, probe) otomatis menyertakan clientType=server + X-Ably-Version 1.2 (bebas hitung MAU) dan sanitasi API key; JWT SSE perangkat selalu membawa x-ably-clientId unik.
- Realtime Publik 100% Ably (GET /api/realtime/public-token) untuk Layar Pelanggan (display:*) & status pesanan QR Meja (order:*), serta Realtime Outbox Queue persisten (tahan putus >5 menit, tutup tab browser, dan restart PWA/APK/AAB dengan kirim ulang FIFO otomatis tanpa menyimpan token rahasia).
- Persistensi URL & Sub-Tab Anti-Reset Saat Refresh (useUrlSyncedTab): seluruh 18 menu Master Admin (/master?tab=...) dan seluruh halaman & sub-tab 25 jenis UMKM (Pembukuan, Pengaturan, Kontrak, Pegawai, Absensi, Gaji, Promo/CRM, Gudang/Opname, Kategori, Profil Web, Kost, Agro, Operasional) tetap bertahan di halaman dan tab aktif saat browser/aplikasi di-refresh.

[FASE 19 (v1.2.0 WEB, PWA & ANDROID APK/AAB) - PUSAT LAPORAN PEMILIK, MENU KHUSUS STOK OPNAME, CETAK BARCODE RAK/TAG + PRINTER AUTO-PDF, KARTU STOK, KULAKAN PDF/WA & MODE MALAM]
- Menu & Sub-Menu Khusus Laporan (/reports/*) untuk 25 UMKM: Penjualan & Transaksi, Sisa Stok Hari Ini, Pergerakan Barang, FMI/SMI/DMI, Stok Opname, dan Keuangan (Laba Rugi, Neraca & Arus Kas) dengan judul sesuai isi; usaha non-stok otomatis hanya melihat Penjualan & Keuangan. Seluruh laporan hanya memakai ekspor Excel (.xls), PDF, atau Kirim PDF via WA.
- Stok Opname dipisahkan ke menu khusus (/stock-opname), tombol -/+ stok di tabel Daftar Barang dihapus, Kartu Stok menampilkan Jumlah Masuk, Jumlah Keluar, dan Sisa Barang (+ satuan), dan daftar Kulakan/Restok hanya menyediakan Unduh PDF & Kirim PDF via WA.
- Cetak Barcode Universal (bawaan & custom EAN-13 non-barcode) mendukung pilihan Label Rak vs Tag Tempel Barang (serta Stiker Timbangan) dan opsi Printer Khusus Barcode (cetak ESC/POS langsung bila tersambung, otomatis fallback Unduh PDF bila belum tersambung) atau Unduh PDF.
- Mode Malam (Dark Mode) Warm Stone diperbaiki menyeluruh (menghapus latar kuning/putih menyilaukan agar teks sangat jelas terbaca sambil menjaga kartu barcode & struk tetap putih bersih), dan versi Web, PWA Workbox, serta Android APK/AAB diperbarui ke v1.2.0 (versionCode 3).

[FASE 20 - PROMO PERMANEN VS BERJANGKA, PAKET BUNDLING, DAFTAR PROMO & DISKON LANGSUNG KASIR, SERTA KASBON / TEMPO POS]
- Menu Promo & Diskon (/promo-crm) mendukung sakelar masa berlaku Permanen (Selamanya) vs Berjangka Waktu (tanggal mulai-selesai), serta 4 jenis promo tersimpan yang jelas: Diskon %, Potongan Rp, Beli X Gratis Y (mis. Beli 2 Gratis 1), dan Paket Bundling (COMBO) dengan Harga Paket Bundling (Rp) dan preview hemat otomatis saat 2+ item penyusun paket dipilih.
- Layar Kasir POS kini dilengkapi tombol Daftar Promo (N) yang membuka daftar lengkap promo aktif dengan status kelayakan langsung terhadap keranjang (Hemat Rp... vs syarat kurang) dan penerapan 1-klik, serta panel Diskon Langsung Kasir sewaktu-waktu yang mendukung Nominal (Rp) maupun Persen (%) + catatan singkat.
- Metode bayar Kasbon / Tempo (PAY_LATER) tersedia langsung di Kasir POS (wajib pilih/isi nama pelanggan, tidak bisa anonim). Transaksi Kasbon otomatis mengurangi stok, tidak menambah uang tunai laci, menjurnal seimbang ke Piutang Usaha (Dr 1104 / Cr 4101), dan langsung menambah saldo di Buku Kasbon Pelanggan (/promo-crm?tab=CRM) untuk cicilan/pelunasan.

[FASE 21 - SISTEM MODIFIER & OPSI RACIKAN MENU F&B PREMIUM (UKURAN CUP, SUHU, ES, GULA, PEDAS & TOPPING)]
- Katalog Menu (AddEditItemModal & MenuModifiersSection) mendukung pengaturan grup modifier (Pilih 1 Wajib/Opsional & Pilih Banyak Add-on/Topping dengan tambahan harga +Rp) serta 4 preset 1-klik: Minuman Kopi/Coffee Shop, Minuman Teh/Boba, Makanan & Level Pedas, dan Sate/Bakar/Kuah.
- Kasir POS dan QR Self-Order kini membuka ModifierPickerModal otomatis saat memilih menu berkustomisasi, lengkap dengan quick-chips request khusus, pemisahan baris otomatis untuk racikan berbeda dari menu yang sama, tombol Ubah Opsi di keranjang, dan validasi harga modifier server-side di rute QR.
- Seluruh opsi racikan dan request khusus tampil terstruktur di Layar Dapur/Barista (KDS) Light & Dark Mode, Struk Thermal/ESC-POS, Struk PDF, Struk WhatsApp, dan Riwayat Transaksi.

[FASE 22 - PROGRAM POIN MEMBER, POTONG STOK BAHAN PER TOPPING, REKAP TUTUP HARIAN WA OWNER, DENAH MEJA LIVE & LAYAR PEMBELI]
- Program Poin Member (loyalty-engine.ts) aktif untuk semua 25 UMKM dengan pengaturan earn/redeem di CRM dan sakelar Tukar Poin instan di Kasir POS + cetak poin pada struk thermal.
- Opsi modifier/topping F&B dapat ditautkan ke pemotongan stok bahan mentah otomatis (OUT_RECIPE + HPP) saat checkout; DailyClosingModal dilengkapi Dark Mode penuh, Est. Laba Kotor, Kasbon, Tukar Poin, Top 5 Produk Terlaris, dan simpan No. WA Owner 1-klik.
- Halaman Meja (/tables) bertransformasi menjadi Denah Meja Live dengan tombol Buka di Kasir (/pos?tableId=...), dan Layar Pembeli ikut menampilkan opsi racikan serta potongan poin member.

[FASE 23 - BAHASA RAMAH UMKM, INDIKATOR KONEKSI TENANG, PAKET SESUAI VERTIKAL, PIN OTORISASI PEMILIK & PRIVASI STAF]
- ConnectionSyncBadge tampil tenang (Online · Aman) tanpa istilah server bagi UMKM, sub-tab ganda /opname diganti tautan langsung, dan deskripsi Paket Basic/Pro beradaptasi otomatis menurut jenis UMKM.
- PIN Otorisasi Pemilik 4-6 digit (brute-force lockout 5x/60d) mengunci Diskon Langsung Kasir dan Retur/Refund Nota; Est. Laba Kotor otomatis disembunyikan dari akun STAFF pada rekap tutup kasir.

[FASE 24 - FILTER ADD-ON VERTIKAL, PINDAH/GABUNG/SPLIT BILL DI DENAH, CHECKER DAPUR, HUTANG SUPPLIER TEMPO, KERANJANG WA WEB PROFIL, PIN VOID/HARGA & AUDIT 25 UMKM]
- Filter add-on otomatis per vertikal (isAddOnRelevantForVertical) menyembunyikan add-on Resto/Gudang/PO pada vertikal yang tidak relevan di halaman Paket & Onboarding.
- Denah Meja (/tables) mendukung Pindah/Gabung Meja dan Split Bill (Pisah per Item / Bagi Rata); F&B dilengkapi cetak Checker Dapur/Barista tanpa harga (Browser & Bluetooth) dari KDS/Struk; PO Supplier (/purchasing/po) dilengkapi Ringkasan Hutang Supplier Tempo (AP), label jatuh tempo, dan riwayat cicilan.
- Web Profil publik (/toko/:slug) memiliki keranjang pesan multi-item + checkout langsung ke WhatsApp; PIN Otorisasi Pemilik diperluas ke Void/Batalkan Nota & Ubah Harga Jual; audit menyeluruh 25 UMKM merapikan label sidebar (Stok & Belanja, Pajak Pro adaptif), menyembunyikan Catat Marketplace/PB1 pada vertikal non-relevan, dan menghapus sisa kode akun/jargon teknis.

[FASE 25 - LEWATI PIN PEMILIK, RADAR KAS & MULTI-CABANG, PERFORMA/KOMISI PEGAWAI, OPSI VARIAN/RACIKAN KATALOG WA & SAPA PELANGGAN CRM]
- Pengaturan Keamanan Kasir menambahkan sakelar Lewati PIN otomatis untuk login Pemilik (bypassManagerPinForOwnerLogin) sambil tetap mengunci penuh akun STAFF.
- Dashboard Pemilik (/dashboard) dilengkapi Radar Kas & Jatuh Tempo Terpusat (Kas/Bank, Piutang Kasbon/Kost/SPP, Hutang Tempo Supplier, Proyeksi Kas Bersih, perbandingan multi-cabang) serta Panduan Mulai Cepat 3 Langkah ber-Dark Mode yang bisa ditampilkan ulang.
- Halaman Pegawai (/staff?tab=PERFORMANCE) memiliki tab Performa & Komisi berbasis Decimal.js; Web Profil (/toko/:slug) mendukung pilih varian produk & opsi racikan F&B sebelum kirim pesanan WA; dan CRM (/promo-crm?tab=CRM) dilengkapi panel Sapa Pelanggan (30+ hari tidak mampir & VIP) 1-klik WhatsApp + sisipan promo aktif.

[FASE 26 & 27 - DIREKTORI PUBLIK (/jelajah) + PWA PENGUNJUNG, CUSTOM DOMAIN PER TOKO & MIGRASI DOMAIN UTAMA, SERTA PET SHOP LENGKAP + BOOKING TERSINKRON]
- Direktori Publik UMKM (/jelajah & /direktori, GET /api/public/direktori): pengunjung umum tanpa login dapat mencari produk, restoran, info rental, kost, lapangan, hingga layanan Pet Shop dari seluruh UMKM mitra yang aktif tampil publik (pencarian kata kunci, filter kategori/kota/booking, zero HPP/PII) serta memasang PWA langsung di HP tanpa memakai APK operasional pemilik/pegawai.
- Custom Domain & Migrasi Domain Utama (Master Admin -> Landing Page UMKM -> sub-tab Domain Utama & Custom Domain): setiap toko dapat memakai alamat bawaan (/toko/:slug atau subdomain) maupun Custom Domain sendiri (CNAME + TXT verifikasi DNS live & Host-header rewrite). Jika domain utama sistem berpindah, seluruh toko bawaan otomatis mengikuti tanpa setel manual, sedangkan custom domain tetap mengikuti selama CNAME menunjuk ke target hosting/edge yang sama.
- Vertikal Pet Shop Lengkap (PET_SHOP): mendukung penjualan produk hewan, layanan Treatment & Terapi (anti-jamur/kutu/telinga/kuku), Penitipan Hewan (Pet Hotel multi-malam), dan Jadwal Booking yang 100% memakai mesin & pengaturan penjadwalan sebelumnya (DEFAULT_BOOKING_TIME_SLOTS, extractPublicBusySlots, hasScheduleSlotConflict, acquireScheduleSlotLocks, StorefrontBookingModal) agar slot operasional internal & booking publik selalu tersinkron anti bentrok.`;

export const API_KEY_DOCS: ApiKeyDocEntry[] = [
  {
    no: 1,
    key: 'DATABASE_URL',
    group: 'NEON_DB',
    groupLabel: 'Neon PostgreSQL',
    requiredLabel: 'Wajib',
    portalName: 'Neon Console',
    portalUrl: 'https://console.neon.tech',
    howToGet:
      'Buka console.neon.tech -> Buat/Pilih Proyek (region Singapore ap-southeast-1) -> klik Connect -> AKTIFKAN Connection pooling (-pooler) -> Copy URI lengkap berakhiran ?sslmode=require.',
    exampleValue: 'postgresql://neondb_owner:pass@ep-xxx-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require',
  },
  {
    no: 2,
    key: 'DIRECT_URL',
    group: 'NEON_DB',
    groupLabel: 'Neon PostgreSQL',
    requiredLabel: 'Wajib',
    portalName: 'Neon Console',
    portalUrl: 'https://console.neon.tech',
    howToGet:
      'Di dialog Connect Neon yang sama -> MATIKAN centang Connection pooling (tanpa -pooler) -> Copy URI. Dipakai otomatis oleh Vercel saat build untuk prisma db push.',
    exampleValue: 'postgresql://neondb_owner:pass@ep-xxx.ap-southeast-1.aws.neon.tech/neondb?sslmode=require',
  },
  {
    no: 3,
    key: 'AWS_ENDPOINT_URL_S3',
    group: 'OBJECT_STORAGE',
    groupLabel: 'Neon Object Storage / S3',
    requiredLabel: 'Wajib',
    portalName: 'Neon Object Storage',
    portalUrl: 'https://console.neon.tech',
    howToGet:
      'Buka proyek Neon -> branch main -> menu Object Storage -> salin Endpoint S3 resmi (atau endpoint Cloudflare R2 / MinIO).',
    exampleValue: 'https://br-xxxx.storage.c-1.ap-southeast-1.aws.neon.tech',
  },
  {
    no: 4,
    key: 'AWS_REGION',
    group: 'OBJECT_STORAGE',
    groupLabel: 'Neon Object Storage / S3',
    requiredLabel: 'Wajib',
    portalName: 'Neon Object Storage',
    portalUrl: 'https://console.neon.tech',
    howToGet: 'Cocokkan dengan region proyek Neon Anda (misal ap-southeast-1 untuk Singapore; gunakan auto bila memakai Cloudflare R2).',
    exampleValue: 'ap-southeast-1',
  },
  {
    no: 5,
    key: 'AWS_ACCESS_KEY_ID',
    group: 'OBJECT_STORAGE',
    groupLabel: 'Neon Object Storage / S3',
    requiredLabel: 'Wajib',
    portalName: 'Neon Object Storage',
    portalUrl: 'https://console.neon.tech',
    howToGet: 'Di Neon Object Storage -> tab Credentials -> klik Create Access Key -> salin nilai nak_live_...',
    exampleValue: 'nak_live_xxxxxxxxxxxxxxxx',
  },
  {
    no: 6,
    key: 'AWS_SECRET_ACCESS_KEY',
    group: 'OBJECT_STORAGE',
    groupLabel: 'Neon Object Storage / S3',
    requiredLabel: 'Wajib',
    portalName: 'Neon Object Storage',
    portalUrl: 'https://console.neon.tech',
    howToGet: 'Pasangan Secret Access Key (nsk_live_...) yang tampil sekali saat membuat Access Key di Neon Object Storage.',
    exampleValue: 'nsk_live_xxxxxxxxxxxxxxxxxxxxxxxx',
  },
  {
    no: 7,
    key: 'S3_BUCKET',
    group: 'OBJECT_STORAGE',
    groupLabel: 'Neon Object Storage / S3',
    requiredLabel: 'Wajib',
    portalName: 'Neon Object Storage',
    portalUrl: 'https://console.neon.tech',
    howToGet: 'Di menu Object Storage -> klik Create Bucket -> beri nama huruf kecil, misal kasirakun-assets.',
    exampleValue: 'kasirakun-assets',
  },
  {
    no: 8,
    key: 'BETTER_AUTH_SECRET',
    group: 'AUTH_GOOGLE',
    groupLabel: 'Better Auth & Google OAuth',
    requiredLabel: 'Wajib',
    portalName: 'Vercel Secret Generator',
    portalUrl: 'https://generate-secret.vercel.app/32',
    howToGet:
      'Buka generate-secret.vercel.app/32 di browser lalu salin teks acaknya. 1 kunci ini otomatis mengamankan Better Auth, sesi cookie, enkripsi AES-256 DOKU, dan webhook.',
    exampleValue: 'string_acak_minimal_32_karakter',
  },
  {
    no: 9,
    key: 'BETTER_AUTH_URL',
    group: 'AUTH_GOOGLE',
    groupLabel: 'Better Auth & Google OAuth',
    requiredLabel: 'Wajib',
    portalName: 'Vercel Dashboard',
    portalUrl: 'https://vercel.com/dashboard',
    howToGet: 'Salin domain HTTPS produksi Vercel atau custom domain Anda tanpa garis miring akhir.',
    exampleValue: 'https://kasirakun-umkm.vercel.app',
  },
  {
    no: 10,
    key: 'MASTER_ADMIN_EMAIL',
    group: 'AUTH_GOOGLE',
    groupLabel: 'Better Auth & Google OAuth',
    requiredLabel: 'Wajib',
    portalName: 'Email Pemilik Platform',
    portalUrl: '',
    howToGet: 'Isi alamat email utama Anda untuk login Master Admin (otomatis disinkronkan ke Better Auth Neon).',
    exampleValue: 'master@kasirakun.id',
  },
  {
    no: 11,
    key: 'MASTER_ADMIN_GOOGLE_EMAIL',
    group: 'AUTH_GOOGLE',
    groupLabel: 'Better Auth & Google OAuth',
    requiredLabel: 'Opsional',
    portalName: 'Gmail Pemilik Platform',
    portalUrl: '',
    howToGet: 'Isi Gmail pribadi yang berhak masuk langsung sebagai Master Admin lewat tombol Masuk dengan Google (default: dwiyana99@gmail.com).',
    exampleValue: 'dwiyana99@gmail.com',
  },
  {
    no: 12,
    key: 'MASTER_ADMIN_PASSWORD',
    group: 'AUTH_GOOGLE',
    groupLabel: 'Better Auth & Google OAuth',
    requiredLabel: 'Wajib',
    portalName: 'Sandi Kuat Anda',
    portalUrl: '',
    howToGet: 'Buat sandi kuat minimal 10 karakter (huruf besar, kecil, angka, simbol) untuk akun Master Admin.',
    exampleValue: 'PasswordKuatMaster2026!',
  },
  {
    no: 13,
    key: 'GOOGLE_CLIENT_ID',
    group: 'AUTH_GOOGLE',
    groupLabel: 'Better Auth & Google OAuth',
    requiredLabel: 'Disarankan',
    portalName: 'Google Cloud Console',
    portalUrl: 'https://console.cloud.google.com/apis/credentials',
    howToGet:
      'Buat OAuth consent screen (External) -> Create Credentials -> OAuth client ID (Web application) -> tambahkan Authorized redirect URI: https://DOMAIN-ANDA/api/auth/callback/google.',
    exampleValue: '1234567890-xxxx.apps.googleusercontent.com',
  },
  {
    no: 14,
    key: 'GOOGLE_CLIENT_SECRET',
    group: 'AUTH_GOOGLE',
    groupLabel: 'Better Auth & Google OAuth',
    requiredLabel: 'Disarankan',
    portalName: 'Google Cloud Console',
    portalUrl: 'https://console.cloud.google.com/apis/credentials',
    howToGet: 'Salin Client Secret (diawali GOCSPX-...) tepat di bawah Client ID dari halaman Google Cloud Console.',
    exampleValue: 'GOCSPX-xxxxxxxxxxxxxxxxxxxxxxxx',
  },
  {
    no: 15,
    key: 'DOKU_CLIENT_ID',
    group: 'DOKU_QRIS',
    groupLabel: 'DOKU QRIS Dinamis',
    requiredLabel: 'Wajib Jualan',
    portalName: 'DOKU Back Office',
    portalUrl: 'https://dashboard.doku.com',
    howToGet:
      'Login ke dashboard.doku.com -> pilih mode Sandbox atau Production -> menu Integration -> Credentials -> salin Client-Id (BRN-... / MCH-...).',
    exampleValue: 'BRN-0248-xxxxxxxx',
  },
  {
    no: 16,
    key: 'DOKU_SECRET_KEY',
    group: 'DOKU_QRIS',
    groupLabel: 'DOKU QRIS Dinamis',
    requiredLabel: 'Wajib Jualan',
    portalName: 'DOKU Back Office',
    portalUrl: 'https://dashboard.doku.com',
    howToGet: 'Di menu Integration -> Credentials DOKU yang sama -> salin Secret Key (SK-...) untuk signature HMAC-SHA256.',
    exampleValue: 'SK-xxxxxxxxxxxxxxxxxxxxxxxx',
  },
  {
    no: 17,
    key: 'DOKU_ENVIRONMENT',
    group: 'DOKU_QRIS',
    groupLabel: 'DOKU QRIS Dinamis',
    requiredLabel: 'Wajib Jualan',
    portalName: 'DOKU Back Office',
    portalUrl: 'https://dashboard.doku.com',
    howToGet: 'Isi SANDBOX saat uji coba atau PRODUCTION setelah verifikasi KYB DOKU & metode QRIS disetujui.',
    exampleValue: 'SANDBOX',
  },
  {
    no: 18,
    key: 'FONNTE_TOKEN',
    group: 'WA_FONNTE',
    groupLabel: 'WhatsApp Fonnte',
    requiredLabel: 'Disarankan',
    portalName: 'Fonnte Dashboard',
    portalUrl: 'https://md.fonnte.com',
    howToGet: 'Login md.fonnte.com -> Device -> Add Device -> hubungkan nomor WA bisnis via QR hingga Connected -> klik tombol Token.',
    exampleValue: 'token_perangkat_fonnte',
  },
  {
    no: 19,
    key: 'TURNSTILE_SITE_KEY',
    group: 'SECURITY_SSE',
    groupLabel: 'Turnstile & Upstash SSE',
    requiredLabel: 'Opsional',
    portalName: 'Cloudflare Turnstile',
    portalUrl: 'https://dash.cloudflare.com/?to=/:account/turnstile',
    howToGet: 'Buka Cloudflare Dashboard -> Turnstile -> Add Widget -> masukkan domain aplikasi -> pilih Managed -> salin Site Key (jika kosong, otomatis pakai CAPTCHA bawaan).',
    exampleValue: '0x4AAAAAAAxxxxxxxxxxxxxxxx',
  },
  {
    no: 20,
    key: 'TURNSTILE_SECRET_KEY',
    group: 'SECURITY_SSE',
    groupLabel: 'Turnstile & Upstash SSE',
    requiredLabel: 'Opsional',
    portalName: 'Cloudflare Turnstile',
    portalUrl: 'https://dash.cloudflare.com/?to=/:account/turnstile',
    howToGet: 'Salin Secret Key tepat di bawah Site Key pada halaman widget Turnstile Cloudflare.',
    exampleValue: '0x4AAAAAAAxxxxxxxxxxxxxxxxxxxxxxxx',
  },
  {
    no: 21,
    key: 'ABLY_API_KEY',
    group: 'SECURITY_SSE',
    groupLabel: 'Turnstile & Ably Realtime',
    requiredLabel: 'Disarankan',
    portalName: 'Ably Dashboard (Free 6 Juta Pesan/Bln)',
    portalUrl: 'https://ably.com/signup',
    howToGet:
      'Daftar gratis di ably.com/signup -> Create New App -> buka tab API Keys -> salin Root API Key (appId.keyId:secret). Aktif otomatis hanya jika >= 2 perangkat UMKM online; Layar Pelanggan & QR Meja juga tersambung langsung lewat token publik baca-saja.',
    exampleValue: 'appId12.key01:xxxxxxxxxxxxxxxxxxxxxxxxxxxx',
  },
  {
    no: 22,
    key: 'UPSTASH_REDIS_REST_URL',
    group: 'SECURITY_SSE',
    groupLabel: 'Turnstile & Ably Realtime',
    requiredLabel: 'Opsional',
    portalName: 'Upstash Console (Cadangan)',
    portalUrl: 'https://console.upstash.com',
    howToGet:
      'Cadangan opsional saja jika ABLY_API_KEY tidak dipakai. Jika sudah memasang ABLY_API_KEY, variabel Upstash boleh dikosongkan.',
    exampleValue: 'https://xxxx.upstash.io',
  },
  {
    no: 23,
    key: 'UPSTASH_REDIS_REST_TOKEN',
    group: 'SECURITY_SSE',
    groupLabel: 'Turnstile & Ably Realtime',
    requiredLabel: 'Opsional',
    portalName: 'Upstash Console (Cadangan)',
    portalUrl: 'https://console.upstash.com',
    howToGet: 'Token cadangan Upstash Redis (tidak diperlukan bila ABLY_API_KEY sudah aktif).',
    exampleValue: 'AXxxAAxxxxxxxxxxxxxxxxxxxxxxxx',
  },
];

export const SETUP_AUTOMATION_SECTIONS: SetupStepSection[] = [
  {
    id: 'neon-db',
    title: '1. Neon PostgreSQL & Pembuatan Tabel Otomatis',
    summary: 'Database utama multi-tenant, jurnal SAK EMKM, sesi Better Auth, dan brankas secret.',
    autoNote: 'Otomatis: saat Deploy di Vercel, build script otomatis menjalankan prisma generate && prisma db push.',
    steps: [
      'Buat proyek di console.neon.tech pada region AWS Asia Pacific (Singapore / ap-southeast-1).',
      'Klik Connect -> salin URI Pooled (-pooler) ke DATABASE_URL, lalu matikan Pooled dan salin URI Direct ke DIRECT_URL.',
      'Masukkan keduanya di Vercel Environment Variables lalu Deploy. Tidak perlu menjalankan migrasi terminal manual.',
      'Buka https://DOMAIN-ANDA/api/health untuk memastikan status database: connected.',
    ],
  },
  {
    id: 'object-storage',
    title: '2. Neon Object Storage (S3-Compatible)',
    summary: 'Penyimpanan foto produk, logo usaha, bukti bayar, dan gambar web profil per tenant.',
    autoNote: 'Otomatis: aplikasi mengaktifkan path-style S3, isolasi folder per tenantId, dan proteksi ukuran file.',
    steps: [
      'Di proyek Neon branch main, buka menu Object Storage -> klik Create Bucket -> beri nama kasirakun-assets.',
      'Buka tab Credentials -> Create Access Key -> simpan AWS_ENDPOINT_URL_S3, AWS_REGION, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, dan S3_BUCKET.',
      'Verifikasi status storageConfigured: true melalui menu Migrasi DB, Storage & Sync.',
    ],
  },
  {
    id: 'better-auth-google',
    title: '3. Better Auth & Login Google OAuth 2.0',
    summary: 'Autentikasi aman berbasis Neon PostgreSQL, Google 1-Klik, dan WebAuthn Passkey.',
    autoNote: 'Otomatis: tabel Better Auth dan akun Master Admin dibuat otomatis pada boot pertama server.',
    steps: [
      'Buat 1 kunci acak di generate-secret.vercel.app/32 lalu simpan sebagai BETTER_AUTH_SECRET.',
      'Isi BETTER_AUTH_URL sesuai domain HTTPS produksi Anda (tanpa tanda / di belakang).',
      'Di console.cloud.google.com/apis/credentials, buat Web OAuth Client ID dengan Authorized redirect URI: https://DOMAIN-ANDA/api/auth/callback/google.',
      'Simpan GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, dan MASTER_ADMIN_GOOGLE_EMAIL -> Redeploy -> cek /api/auth/diagnostics.',
    ],
  },
  {
    id: 'doku-fonnte-upstash',
    title: '4. DOKU QRIS, WhatsApp Fonnte & Ably Free Push Realtime',
    summary: 'Pembayaran QRIS otomatis, kirim struk WA, dan realtime Kasir/Owner/KDS/Display/QR 0-query Neon.',
    autoNote: 'Otomatis: webhook DOKU memverifikasi HMAC-SHA256 & meneruskan sinyal lunas via Ably Free Push (gate otomatis >= 2 perangkat UMKM).',
    steps: [
      'Di dashboard.doku.com -> Configuration / Webhook, pasang Notification URL: https://DOMAIN-ANDA/api/webhooks/payment/doku/master.',
      'Simpan DOKU_CLIENT_ID, DOKU_SECRET_KEY, dan DOKU_ENVIRONMENT (SANDBOX atau PRODUCTION).',
      'Hubungkan nomor WA bisnis di md.fonnte.com lalu tempel FONNTE_TOKEN.',
      'Buat akun gratis di ably.com/signup -> Create App -> salin Root API Key lalu simpan sebagai ABLY_API_KEY di Vercel Environment Variables.',
    ],
  },
  {
    id: 'vault-2way',
    title: '5. Sinkronisasi Otomatis 2-Arah Master Vault (Anti Lupa Key)',
    summary: 'Simpan API key sekali saja di Brankas Master Admin agar otomatis terpasang di semua server.',
    autoNote: 'Otomatis: server baru cukup diisi DATABASE_URL saja, lalu seluruh key terenkripsi AES-256-GCM otomatis ditarik saat boot.',
    steps: [
      'Buka Konsol Master Admin -> menu API, Secret & Diagnostik.',
      'Isi seluruh key yang dipakai (termasuk ABLY_API_KEY) dan klik Simpan ke Brankas Neon.',
      'Di lingkungan baru (misal AI Studio atau VPS Biznet Gio), cukup isi DATABASE_URL -> sistem otomatis memuat key dari Neon Vault.',
      'Gunakan tombol ekspor .env untuk menyimpan salinan cadangan offline.',
    ],
  },
  {
    id: 'android-aab',
    title: '6. Build Otomatis Android APK & Play Store AAB (Bluetooth Thermal Android 12+)',
    summary: 'Pemaketan Capacitor native dengan Kamera Barcode, Biometrik, izin Bluetooth Thermal Android 12+ aman Play Store, dan transport __gzipBase64 anti-korupsi.',
    autoNote: 'Otomatis: pipeline .github/workflows/android-playstore-aab.yml menyuntikkan BLUETOOTH_CONNECT, BLUETOOTH_SCAN (neverForLocation), legacy maxSdkVersion 30, dan hardware feature required=false lalu membangun APK & AAB di GitHub.',
    steps: [
      'Di GitHub Repo -> Settings -> Secrets and variables -> Actions, tambahkan VITE_API_BASE_URL (URL Vercel Anda).',
      'Untuk rilis Google Play Store, tambahkan ANDROID_KEYSTORE_BASE64, ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS, dan ANDROID_KEY_PASSWORD.',
      'Buka tab GitHub Actions -> pilih Build Android APK Uji Coba & Play Store AAB -> klik Run workflow (naikkan version_name & version_code tiap update rilis) -> unduh artefak app-release.aab & app-debug.apk.',
    ],
  },
  {
    id: 'verify-env-sse',
    title: '7. Cara Mengecek Status Env Variable & Koneksi Ably Push di Vercel',
    summary: 'Pastikan seluruh variabel Vercel sudah aktif terbaca dan Ably Push lintas perangkat jalan tanpa membangunkan Neon DB.',
    autoNote: 'Otomatis: cek standar langsung menguji koneksi ke rest.ably.io, sisa kuota 6 juta pesan/bulan, dan stream live dengan 0 query ke Neon PostgreSQL.',
    steps: [
      'Setelah mengisi atau mengubah variabel di Vercel (Settings -> Environment Variables), wajib klik Redeploy agar server memuat nilai baru.',
      'Masuk Konsol Master Admin -> menu Cek Status Env & SSE -> klik Cek Cepat (Tanpa Bangunkan DB) untuk melihat status semua variabel serta hasil tes live Ably.',
      'Buka menu Master Admin -> Monitor Ably & Perangkat untuk memantau sisa kuota bulanan (dari 6 juta pesan), koneksi simultan (dari 200), daftar UMKM online, dan ambang minimal aktivasi perangkat (default 2 perangkat).',
      'Uji nyata di 2 perangkat (Kasir di perangkat A + HP Owner/Layar Pelanggan/Dapur di perangkat B): tombol biru berubah ke Hemat DB · Live (2) dan transaksi tampil instan tanpa membangunkan Neon DB.',
    ],
  },
];

export const GOOGLE_APPS_SCRIPT_CODE = `/**
 * KASIRAKUN UMKM — GOOGLE APPS SCRIPT AUTO-BACKUP & SHEETS IMPORTER
 * Pasang di Google Sheets -> Extensions -> Apps Script -> Save -> jalankan pasangTriggerHarian0030Wita()
 */

var CONFIG = {
  DRIVE_FOLDER_NAME: 'KasirAkun-Backups',
  TIMEZONE: 'Asia/Makassar', // WITA (UTC+8)
  SHARED_SECRET: 'GANTI_DENGAN_KUNCI_RAHASIA_MINIMAL_24_KARAKTER',
  PP20_2026_THRESHOLD_RP: 500000000,
};

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('KasirAkun UMKM')
    .addItem('Impor Backup JSON Terbaru dari Drive', 'imporBackupTerbaruDariDrive')
    .addItem('Aktifkan Jadwal Otomatis 00:30 WITA', 'pasangTriggerHarian0030Wita')
    .addToUi();
}

function pasangTriggerHarian0030Wita() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'imporBackupTerbaruDariDrive') {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }
  ScriptApp.newTrigger('imporBackupTerbaruDariDrive')
    .timeBased()
    .everyDays(1)
    .atHour(0)
    .nearMinute(30)
    .inTimezone(CONFIG.TIMEZONE)
    .create();
}

function getOrCreateBackupFolder_() {
  var folders = DriveApp.getFoldersByName(CONFIG.DRIVE_FOLDER_NAME);
  return folders.hasNext() ? folders.next() : DriveApp.createFolder(CONFIG.DRIVE_FOLDER_NAME);
}

function imporBackupTerbaruDariDrive() {
  var folder = getOrCreateBackupFolder_();
  var files = folder.getFiles();
  var latestFile = null;
  var latestTime = 0;

  while (files.hasNext()) {
    var file = files.next();
    if (file.getName().toLowerCase().indexOf('.json') === -1) continue;
    var updated = file.getLastUpdated().getTime();
    if (updated > latestTime) {
      latestTime = updated;
      latestFile = file;
    }
  }
  if (!latestFile) return { ok: false, message: 'Belum ada file .json di folder ' + CONFIG.DRIVE_FOLDER_NAME };

  var parsed = JSON.parse(latestFile.getBlob().getDataAsString('UTF-8'));
  var ws = parsed.workspace ? parsed.workspace : parsed;
  tulisWorkspaceKeSheets_(ws, latestFile.getName(), parsed.exportedAt || new Date().toISOString());
  return { ok: true, fileName: latestFile.getName() };
}

function doPost(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (!body.secret || body.secret !== CONFIG.SHARED_SECRET) {
      return jsonResponse_({ ok: false, error: 'Secret tidak valid.' });
    }
    var payload = body.backup || body;
    var ws = payload.workspace ? payload.workspace : payload;
    if (!ws || !ws.tenant || !Array.isArray(ws.orders)) {
      return jsonResponse_({ ok: false, error: 'Format backup tidak valid.' });
    }
    var safeSlug = String(ws.tenant.slug || ws.tenant.id || 'umkm').replace(/[^a-zA-Z0-9_-]/g, '');
    var stamp = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyyMMdd-HHmmss');
    var fileName = body.fileName || ('kasirakun-backup-' + safeSlug + '-' + stamp + '.json');
    getOrCreateBackupFolder_().createFile(fileName, JSON.stringify(payload, null, 2), MimeType.PLAIN_TEXT);
    tulisWorkspaceKeSheets_(ws, fileName, payload.exportedAt || new Date().toISOString());
    return jsonResponse_({ ok: true, savedFile: fileName, orderCount: ws.orders.length });
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err) });
  }
}

function tulisWorkspaceKeSheets_(ws, sourceFileName, exportedAt) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var tenant = ws.tenant || {};
  var orders = Array.isArray(ws.orders) ? ws.orders : [];
  var products = Array.isArray(ws.products) ? ws.products : [];
  var journals = Array.isArray(ws.journalEntries) ? ws.journalEntries : [];
  var accounts = Array.isArray(ws.accounts) ? ws.accounts : [];
  var accountMap = {};
  for (var a = 0; a < accounts.length; a++) accountMap[accounts[a].id] = accounts[a].code + ' - ' + accounts[a].name;

  var totalOmzet = 0, totalHpp = 0, totalPajak = 0, paidCount = 0;
  var orderRows = [['No. Invoice', 'Tanggal', 'Mode', 'Pelanggan', 'Metode', 'Status', 'Subtotal', 'Pajak', 'Total', 'HPP']];
  for (var i = 0; i < orders.length; i++) {
    var o = orders[i];
    var gt = Number(o.grandTotal || 0), cogs = Number(o.totalCogs || 0), tax = Number(o.taxAmount || 0);
    if (o.paymentStatus === 'PAID') { totalOmzet += gt; totalHpp += cogs; totalPajak += tax; paidCount++; }
    orderRows.push([o.orderNumber || o.id, o.createdAt || '', o.mode || '-', o.customerName || 'Umum', o.paymentMethod || '-', o.paymentStatus || '-', Number(o.subtotal || 0), tax, gt, cogs]);
  }

  var productRows = [['SKU', 'Barcode', 'Nama Produk', 'Satuan', 'Harga Jual', 'HPP', 'Stok', 'Status']];
  for (var p = 0; p < products.length; p++) {
    var pr = products[p];
    productRows.push([pr.sku || '-', pr.barcode || '-', pr.name || '-', pr.unit || 'pcs', Number(pr.sellPrice || 0), Number(pr.costPrice || 0), Number(pr.stock || 0), pr.isActive === false ? 'Nonaktif' : 'Aktif']);
  }

  var journalRows = [['Tanggal', 'Referensi', 'Keterangan', 'Akun', 'Debit', 'Kredit']];
  for (var j = 0; j < journals.length; j++) {
    var jr = journals[j], lines = Array.isArray(jr.lines) ? jr.lines : [];
    for (var l = 0; l < lines.length; l++) {
      var ln = lines[l];
      journalRows.push([jr.entryDate || jr.createdAt || '', jr.reference || jr.id, jr.description || '-', accountMap[ln.accountId] || ln.accountId || '-', Number(ln.debit || 0), Number(ln.credit || 0)]);
    }
  }

  var annualTurnover = Number(tenant.annualGrossTurnover || totalOmzet);
  var taxableExcess = Math.max(0, annualTurnover - CONFIG.PP20_2026_THRESHOLD_RP);
  var summaryRows = [
    ['Parameter', 'Nilai'],
    ['Nama Usaha', tenant.name || '-'],
    ['Vertikal UMKM', tenant.vertical || '-'],
    ['Sumber File Backup', sourceFileName],
    ['Waktu Ekspor', exportedAt],
    ['Jumlah Transaksi Lunas', paidCount],
    ['Total Omzet Lunas (Rp)', totalOmzet],
    ['Total HPP (Rp)', totalHpp],
    ['Laba Kotor (Rp)', totalOmzet - totalHpp],
    ['Total Pajak Dipungut (Rp)', totalPajak],
  ];
  var taxRows = [
    ['Indikator DJP / Coretax 2026', 'Nilai'],
    ['Entitas Pajak', tenant.taxEntity || 'WP_OP'],
    ['Status PKP', tenant.isPkp ? 'PKP (PPN 11% Efektif DPP Nilai Lain 11/12)' : 'Non-PKP'],
    ['Akumulasi Omzet Tahunan (Rp)', annualTurnover],
    ['Batas Bebas Pajak WP OP PP 20/2026 (Rp)', CONFIG.PP20_2026_THRESHOLD_RP],
    ['Omzet Kena PPh Final 0,5% (Rp)', taxableExcess],
    ['Estimasi PPh Final 0,5% (Rp)', taxableExcess * 0.005],
  ];

  replaceSheetData_(ss, 'Ringkasan_Omzet', summaryRows);
  replaceSheetData_(ss, 'Transaksi_POS', orderRows);
  replaceSheetData_(ss, 'Stok_Produk', productRows);
  replaceSheetData_(ss, 'Jurnal_Akuntansi', journalRows);
  replaceSheetData_(ss, 'Pajak_PP20_2026', taxRows);
}

function replaceSheetData_(ss, name, rows) {
  var sheet = ss.getSheetByName(name) || ss.insertSheet(name);
  sheet.clearContents();
  if (rows.length > 0 && rows[0].length > 0) {
    sheet.getRange(1, 1, rows.length, rows[0].length).setValues(rows);
    sheet.getRange(1, 1, 1, rows[0].length).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}`;

export interface InfraThreeLayerRow {
  action: string;
  neon: string;
  ably: string;
  upstash: string;
  localOrOther: string;
  retention: string;
}

export const INFRA_THREE_LAYER_MAP: InfraThreeLayerRow[] = [
  {
    action: 'Transaksi POS kasir, ubah stok, catat biaya & operasional harian',
    neon: 'TIDUR (0 query)',
    ably: 'Push delta otomatis jika >= 2 perangkat online',
    upstash: 'Tidak dipakai (fallback 26 jam jika Ably mati)',
    localOrOther: 'IndexedDB lokal (offline_transactions & pending_workspaces)',
    retention: 'Permanen di perangkat & masuk Neon saat backup harian/manual',
  },
  {
    action: 'Sinkronisasi Kasir <-> HP Owner <-> Dapur (KDS) <-> Layar Pembeli <-> QR Meja',
    neon: 'TIDUR (0 query)',
    ably: 'UTAMA (Push SSE instan, 6 juta pesan/bln gratis)',
    upstash: 'Tidak dipakai (kecuali Ably belum diisi)',
    localOrOther: 'Outbox persisten lokal (FIFO anti-hilang saat sinyal putus)',
    retention: 'Real-time live (catch-up harian 26 jam)',
  },
  {
    action: 'Tautan Nota & Laporan WhatsApp (/dokumen/:token — PDF/Excel)',
    neon: 'TIDUR (0 query)',
    ably: 'Tidak dipakai',
    upstash: 'UTAMA (ka:pubdoc:<token>, simpan JSON nota)',
    localOrOther: 'Token bertanda tangan HMAC (s1.*) sebagai fallback tanpa DB',
    retention: '30 hari otomatis (auto-expire TTL)',
  },
  {
    action: 'Booking Jadwal Landing Page UMKM (Lapangan, Rental, Salon, Resto, dll.)',
    neon: 'TIDUR (0 query saat pelanggan booking)',
    ably: 'Push notif instan ke perangkat pemilik (STOREFRONT_BOOKING_UPDATE)',
    upstash: 'UTAMA: daftar booking (ka:pubbookings:*) + kunci slot atomik SET NX (ka:slotlock:*)',
    localOrOther: 'Otomatis ikut tersimpan permanen ke Neon saat Backup DB harian/manual',
    retention: '60 hari & maks. 300 booking terakhir/UMKM di Upstash; permanen di Neon setelah backup',
  },
  {
    action: 'Pembelian Barang Stok Terbatas di Landing Page (Stok sisa 1 -> Stok Habis)',
    neon: 'TIDUR (0 query saat pelanggan pesan)',
    ably: 'Push update stok live ke perangkat pemilik (STOREFRONT_STOCK_UPDATE)',
    upstash: 'UTAMA: counter stok atomik DECRBY + rollback INCRBY (ka:stock:*)',
    localOrOther: 'Otomatis sinkron ulang saat pemilik restok/backup workspace',
    retention: '60 hari di Upstash; langsung diperbarui saat pemilik restok',
  },
  {
    action: 'Backup Harian Otomatis (default 00:00 WITA, jam bisa diatur sendiri) / Backup Manual',
    neon: 'BANGUN (1x tulis konsolidasi Delta + Gzip)',
    ably: 'Tidak dipakai',
    upstash: 'Riwayat booking terbaru otomatis dilebur masuk ke snapshot Neon',
    localOrOther: 'Antrean foto/PDF diunggah ke S3 Object Storage dulu sebelum tulis Delta',
    retention: 'Permanen di Neon PostgreSQL',
  },
  {
    action: 'Login / Daftar Akun / Reset Sandi / Kelola Akun Master Admin',
    neon: 'BANGUN (1x singkat verifikasi & tarik data)',
    ably: 'Single-Device Guard (keluarkan perangkat lama secara live)',
    upstash: 'Tidak dipakai',
    localOrOther: 'Daftar Akun Master Admin sengaja TIDAK di-cache di browser',
    retention: 'Permanen di Neon PostgreSQL',
  },
  {
    action: 'Katalog Master Barang (~9.000+ item) di Master Admin & Kasir',
    neon: 'BANGUN hanya saat versi katalog berubah (ETag / stale-while-revalidate)',
    ably: 'Tidak dipakai',
    upstash: 'Tidak dipakai',
    localOrOther: 'IndexedDB lokal (tampil instan dari cache, cek pembaruan di latar belakang)',
    retention: 'Tersimpan lokal hingga ada perubahan katalog di server',
  },
  {
    action: 'Upload Foto Produk, Logo, Banner Landing Page & Bukti PDF',
    neon: 'TIDUR (0 query saat upload)',
    ably: 'Tidak dipakai',
    upstash: 'Tidak dipakai',
    localOrOther: 'Neon Object Storage / S3 (kompresi foto <=200 KB, PDF <=2 MB)',
    retention: 'Permanen di Object Storage (portabel ke MinIO / R2)',
  },
  {
    action: 'Pembayaran DOKU QRIS Dinamis (Webhook Lunas)',
    neon: 'TIDUR jika kasir sedang online; BANGUN hanya untuk langganan SaaS / kasir offline',
    ably: 'Push status lunas seketika ke kasir & layar QR',
    upstash: 'Fallback buffer jika Ably tidak aktif',
    localOrOther: 'Verifikasi HMAC-SHA256 DOKU di server',
    retention: 'Permanen di Neon saat transaksi tersinkron',
  },
];

export interface SystemLimitRow {
  layer: string;
  limitSpec: string;
  currentGuardrail: string;
}

export const SYSTEM_LIMITS_GUARDRAILS: SystemLimitRow[] = [
  {
    layer: 'Neon PostgreSQL (Free Tier)',
    limitSpec: 'Kuota compute jam/bulan terbatas; otomatis tidur setelah 5 menit idle',
    currentGuardrail: 'Mode Hemat DB default (jam backup bisa diatur sendiri di panel notifikasi gabungan), ~1–2x bangun/hari (~95% lebih hemat).',
  },
  {
    layer: 'Ably Realtime (Free Tier)',
    limitSpec: '6.000.000 pesan/bulan · maks. 200 koneksi simultan aktif bersamaan',
    currentGuardrail: 'Smart 2-Device Gate: UMKM yang hanya buka 1 perangkat otomatis menidurkan Ably; baru aktif otomatis saat >= 2 perangkat online (atau notif penting landing page).',
  },
  {
    layer: 'Upstash Redis (Free Tier)',
    limitSpec: '500.000 perintah/bulan · penyimpanan 256 MB · maks. 10 MB/request',
    currentGuardrail: 'Hanya menyimpan data kecil ber-TTL otomatis: Nota WA 30 hari, Booking/Kunci Slot/Stok Live 60 hari (maks. 300 booking terakhir/UMKM), Catch-up 26 jam; otomatis terhapus saat kedaluwarsa.',
  },
  {
    layer: 'Vercel Serverless Function',
    limitSpec: 'Batas payload request/response 4,5 MB · timeout fungsi serverless',
    currentGuardrail: 'Sync Delta + kompresi Gzip (>82% lebih kecil) & transport __gzipBase64 khusus Android CapacitorHttp; pemindaian Upstash dibatasi aman.',
  },
  {
    layer: 'Upload Media & Object Storage',
    limitSpec: 'Foto JPEG/PNG/WebP maks. 200 KB (kompresi otomatis) · PDF maks. 2 MB',
    currentGuardrail: 'Isolasi folder per tenantId; folder receipts & proofs diblokir dari akses publik; adaptor S3 standar (bisa pindah ke MinIO/R2).',
  },
  {
    layer: 'Anti-Rebutan Jadwal & Stok',
    limitSpec: 'Persaingan 2+ pelanggan pada milidetik yang sama (1 ms apart)',
    currentGuardrail: 'Redis SET NX (jadwal multi-jam dengan rollback atomik) & DECRBY/INCRBY (stok sisa 1 otomatis berubah jadi Stok Habis; pembeli ke-2 dapat HTTP 409 + update layar instan).',
  },
  {
    layer: 'Cache Browser/PWA/APK & Privasi',
    limitSpec: 'IndexedDB dibersihkan jika user menghapus Site Data / mode Incognito',
    currentGuardrail: 'Meminta navigator.storage.persist(); Katalog Master ~9rb item di-cache IndexedDB; Daftar Akun Master Admin sengaja tidak di-cache agar status langganan/suspend selalu real-time.',
  },
  {
    layer: 'Keamanan, Rate Limit & Log',
    limitSpec: 'Brute-force PIN/login & spam booking publik',
    currentGuardrail: 'PIN Pemilik lockout 5x/60 dtk, rate limit IP pada auth/booking/reserve-order/dokumen publik, serta Log Aktivitas otomatis bersih >7 hari.',
  },
];

export const NEON_WAKEUP_MATRIX = [
  {
    activity: 'Cek koneksi /api/ping & Monitor Ably / Upstash Master Admin',
    neonStatus: 'TIDUR (0 Query)',
    mechanism: 'Membaca status runtime, Ably /stats & Upstash Redis SCAN/TTL langsung tanpa menyentuh Prisma Neon.',
  },
  {
    activity: 'Transaksi POS, stok, biaya & operasional siang hari',
    neonStatus: 'TIDUR (0 Query)',
    mechanism: 'Local-first IndexedDB (offline_transactions & pending_workspaces) + push Ably jika >= 2 perangkat.',
  },
  {
    activity: 'Layar Pelanggan, KDS Dapur, QR Meja & Multi-Perangkat Owner',
    neonStatus: 'TIDUR (0 Query)',
    mechanism: 'Ably Free Push SSE (ably-realtime.ts) dengan Smart 2-Device Gate; fallback Upstash jika Ably kosong.',
  },
  {
    activity: 'Tautan Nota & Laporan WA (/dokumen/:token) + Unduh PDF/Excel',
    neonStatus: 'TIDUR (0 Query)',
    mechanism: 'Disimpan di Upstash Redis (ka:pubdoc:*, TTL 30 hari) + fallback token HMAC stateless.',
  },
  {
    activity: 'Booking Jadwal & Beli Barang Stok Sisa 1 di Landing Page UMKM',
    neonStatus: 'TIDUR (0 Query)',
    mechanism: 'Kunci atomik Upstash (ka:slotlock:* & ka:stock:*, TTL 60 hari) + daftar booking (ka:pubbookings:*, maks 300) + push Ably ke perangkat pemilik.',
  },
  {
    activity: 'Cek Katalog Barcode Master saat login (cache IndexedDB cocok)',
    neonStatus: 'TIDUR (0 Query)',
    mechanism: 'Stale-while-revalidate IndexedDB + HTTP ETag -> 304 Not Modified.',
  },
  {
    activity: 'Login / Bootstrap pertama, Daftar Akun & Menu Akun Master Admin',
    neonStatus: 'BANGUN (1x singkat)',
    mechanism: 'Verifikasi sesi Better Auth & tarik snapshot terbaru (Daftar Akun Master tidak di-cache di browser).',
  },
  {
    activity: 'Backup otomatis harian (default 00:00 WITA, jam bisa diatur sendiri)',
    neonStatus: 'BANGUN (1x konsolidasi)',
    mechanism: '1x POST /api/db/workspace/:id/delta (Delta + Gzip / __gzipBase64 di Android) sekaligus melebur booking Upstash ke Neon.',
  },
  {
    activity: 'Perangkat mati/offline saat jam backup malam (tutup toko / Doze)',
    neonStatus: 'BANGUN (1x keesokan hari)',
    mechanism: 'Susul otomatis saat login, saat online kembali, atau saat aplikasi dibuka (status & log terlihat di notifikasi gabungan Ably + DB).',
  },
  {
    activity: 'Klik tombol opsional Backup DB Manual',
    neonStatus: 'BANGUN (1x langsung)',
    mechanism: 'Mengirim seluruh antrean lokal, media S3, dan melebur booking Upstash ke Neon kapan saja.',
  },
  {
    activity: 'Webhook DOKU QRIS Kasir (saat kasir aktif di Ably/SSE)',
    neonStatus: 'TIDUR (0 Query)',
    mechanism: 'Status lunas dikirim lewat Ably Push; hanya tulis ke Neon jika tidak ada listener aktif.',
  },
  {
    activity: 'Pencatatan & Backup Log Sistem Harian (Retensi 7 Hari)',
    neonStatus: 'TIDUR (0 Query saat idle)',
    mechanism: 'Dicatat lokal terlebih dahulu; hanya mirror ke Postgres jika Neon sudah hangat dan disinkronkan saat backup harian.',
  },
];

export const AUDIT_FIXES_LOG = [
  {
    severity: 'KRITIKAL',
    scope: 'Android APK & Play Store AAB (CapacitorHttp)',
    issue: 'Bridge native CapacitorHttp Android merusak payload biner Uint8Array pada Content-Encoding: gzip.',
    fix: 'Ditambahkan transport base64_envelope (__gzipBase64) otomatis di platform native + dekoder server.ts + fallback retry JSON polos.',
  },
  {
    severity: 'OPTIMASI',
    scope: 'Jadwal Backup 00:00 WITA & Susul Offline Keesokan Hari',
    issue: 'Penjadwal lama memakai jam lokal perangkat 22:00 dan login catch-up hanya mengecek pending_workspaces.',
    fix: 'Dikunci ke default 00:00 WITA (UTC+8) dengan opsi ubah zona (WITA/WIB/WIT), tombol Backup Sekarang, dan susul otomatis 3 antrean IndexedDB saat login/online/background.',
  },
  {
    severity: 'UX MODERN',
    scope: 'POS Mobile Bottom Sheet, Haptic, PIN Cepat, Mode Malam & Tutup Shift 1-Klik',
    issue: 'Alur kasir mobile perlu checkout 1-ketuk, kunci layar cepat ganti shift, tema malam KDS/Kasir, serta tombol tutup shift sekaligus backup Neon.',
    fix: 'Ditambahkan POS Bottom Sheet + Quick Cash, Capacitor Haptics + Pull-to-Refresh, Quick Unlock PIN 4-6 digit, Dark Mode Warm Stone, dan tombol Tutup Shift & Backup 1-klik.',
  },
  {
    severity: 'DECLUTTER',
    scope: 'Notifikasi, Banner & Pengaturan Per-User di Master Admin',
    issue: 'Teks penjelasan terlalu panjang, banner Passkey muncul ulang tiap sesi, indikator backup muncul di siang hari normal, dan pengaturan backup tiap user belum ada di Master Admin.',
    fix: 'Banner & keterangan diringkas, OfflineIndicator senyap saat siang normal, dismiss Passkey permanen, kartu build .AAB khusus Master, dan Bagian 3c Pengaturan Per-User ditambahkan di Master Admin.',
  },
  {
    severity: 'UX MOBILE',
    scope: 'Banner Status Offline & Backup di Layar Android/HP',
    issue: 'Banner mengambang bottom-4 berpotensi menimpa bottom navigation bar di layar mobile (<1024px).',
    fix: 'Diposisikan otomatis di atas bottom navigation bar (safe-area-inset-bottom) agar navigasi & tombol Backup Sekarang selalu mudah disentuh.',
  },
  {
    severity: 'MENENGAH',
    scope: 'Vertikal MANUFAKTUR_KECIL (Konveksi & Mebel)',
    issue: 'Menu Formula Bahan & HPP aktif dengan 3 bahan baku, namun memiliki 0 resep BOM demo.',
    fix: 'Ditambahkan 5 resep BOM akurat (Kemeja Linen, Seragam PDH, Meja Kerja Jati) pada demoSeedsVerticals.ts.',
  },
  {
    severity: 'MENENGAH',
    scope: 'Metadata Paket 4 Akun Demo Inti',
    issue: 'Field subscriptionPlan pada 4 akun pelanggan demo inti bernilai undefined.',
    fix: 'Dilengkapi di seedData.ts agar seluruh 22 akun demo sinkron antara Customer dan Workspace.',
  },
  {
    severity: 'DOKUMENTASI',
    scope: 'Panduan Deploy & Katalog API Keys',
    issue: 'DEPLOY_VERCEL_NEON.md masih mencantumkan Midtrans & 16 variabel lama.',
    fix: 'Diperbarui ke 22 variabel aktual (DOKU QRIS, Upstash Redis, Turnstile) + dokumentasi master di GitHub & Master Admin.',
  },
  {
    severity: 'AUTH & DEMO',
    scope: 'Daftar-Dulu Coba Demo 7 Hari, Cek Duplikat & Bypass Master Admin',
    issue: 'Pengunjung sebelumnya bisa masuk demo tanpa akun tersimpan, form usaha sendiri duplikat, Google exchange belum memblokir trial habis, dan reset password masih menulis plaintext ke passwordDemo.',
    fix: 'Menu Coba Demo (Web & APK/AAB) kini daftar dulu via Google atau Username/Password dengan cek ketersediaan real-time, pilih Demo Siap Pakai atau Usaha Sendiri 7 hari, tersimpan ke DB + Lupa Sandi + paywall habis 7 hari, serta akses bypass langsung 22 demo & tabel akun trial di Master Admin.',
  },
  {
    severity: 'LOGIN & LOG',
    scope: 'Login OTP 6-Digit, QR Pairing Lintas Perangkat & Log Aktivitas Retensi 7 Hari',
    issue: 'Pengguna memerlukan alternatif login selain sidik jari yang anti-bentrok, serta audit menyeluruh atas semua aktivitas user, Master Admin, percobaan login, dan error dengan backup 7 hari + arsip Neon Storage.',
    fix: 'Ditambahkan login OTP 6 angka dan QR Pairing lintas perangkat, panel Log Aktivitas & Backup (7 Hari) dengan pembersihan otomatis >7 hari, ekspor CSV/JSON, dan arsip Neon Object Storage.',
  },
  {
    severity: 'KATALOG & DB',
    scope: 'Katalog Pusat Barcode Nullable & Sinkronisasi CSV OpenFoodFacts (10.569 Produk)',
    issue: 'Barang tanpa barcode sebelumnya gagal disimpan karena kolom database belum nullable, dan ekspor OpenFoodFacts TSV multibahasa (product_name_id/_en/_fr) belum otomatis dipilah.',
    fix: 'Kolom barcode & field opsional lain diselaraskan menjadi nullable (IS NULLABLE = YES); parser CSV otomatis menyortir 9.203 produk lengkap ke 13 kategori UMKM + memisahkan 420 baris hanya-barcode ke antrean pengayaan Web/Google.',
  },
  {
    severity: 'UX & 22 UMKM',
    scope: 'Pemisahan Menu Sub-Fungsi UMKM Khusus, Aturan Sewa/Booking & Bahasa Non-Teknis',
    issue: 'Tampilan operasional kost/sewa/jasa sebelumnya bercampur dalam satu halaman, deposit terasa wajib, error modal kadang tertutup, dan belum ada penghitung sisa karakter.',
    fix: 'Semua UMKM khusus (kecuali Warung Sembako & Retail) dipisahkan ke menu & sub-menu fungsional; deposit & denda keterlambatan bersifat opsional; tombol Catat Bayar seragam dengan Buat Tagihan dibedakan warna status; error tampil di dalam modal + penghitung sisa huruf aktif di seluruh modul.',
  },
  {
    severity: 'ISOLASI DEMO',
    scope: 'Perlindungan Template Demo Bawaan saat Pindah Bidang Usaha',
    issue: 'Berpindah jenis usaha saat login akun demo bawaan (seperti Kost) sempat menimpa metadata vertikal demo tersebut.',
    fix: 'Mutasi profil uji coba di /api/auth/demo-instant dikunci hanya untuk akun trial personal agar 22 template demo bawaan tetap utuh.',
  },
  {
    severity: 'ENV & SSE',
    scope: 'Menu Cek Status Env & Koneksi SSE Live (0-Query Neon)',
    issue: 'Pemilik platform memerlukan menu khusus untuk memastikan 22 env Vercel sudah aktif dan SSE + Upstash benar-benar terhubung tanpa membangunkan Neon DB.',
    fix: 'Ditambahkan menu Cek Status Env & SSE di Konsol Master Admin lengkap dengan ping live Upstash (PONG), uji EventSource SSE dari browser, opsi ping SQL Neon terpisah, dan panduan pengecekan mandiri 3 langkah.',
  },
  {
    severity: 'HR & PAYROLL',
    scope: 'Menu Pengelolaan Pegawai Kondisional, Absensi Wajah/Sidik Jari, Status Sah BPJS & Cetak Kitir Gaji',
    issue: 'Pemilik usaha dengan pegawai membutuhkan absensi masuk/pulang/lembur via wajah atau sidik jari (jika didukung perangkat), penetapan gaji/potongan/status kepesertaan sah BPJS, dan cetak kitir gaji tanpa membebani menu usaha tunggal.',
    fix: 'Ditambahkan grup menu Kelola Pegawai (muncul otomatis hanya jika ada pegawai), absensi Pengenalan Wajah (daftar wajah dulu) & Sidik Jari/Passkey (termasuk auto Check-In saat login sidik jari), kunci legal Rp0 untuk BPJS Belum Terdaftar, cetak Kitir Gaji PDF A4 & 80mm, serta jurnal akuntansi ganda otomatis saat gaji dibayar.',
  },
  {
    severity: 'KEAMANAN & NEON',
    scope: 'Audit Menyeluruh UI, WA Gratis 30 Hari, Keamanan Pendaftaran/Upload, SSE Mobile & Hemat Neon',
    issue: 'Log aktivitas sistem sebelumnya membangunkan Neon setiap 6 jam & tiap event baru, endpoint onboarding SIMULATION belum mewajibkan sesi Master Admin, folder bukti pengiriman belum diblokir di sisi API, dan drawer mobile belum punya warna Dark Mode.',
    fix: 'Penulisan log dijaga dengan isNeonWarm() + jadwal backup 00:00 WITA, onboarding SIMULATION wajib token Master Admin + validasi format email/WA, API /api/upload memblokir receipts/proofs (HTTP 403), SSE auto-reconnect saat APK/web bangun dari background, dan Dark Mode drawer mobile + Konsol Master (25 UMKM, Excel/JSON) diperbarui menyeluruh.',
  },
  {
    severity: 'KASIR & PEMILIK',
    scope: 'Bayar Campur, Tahan Nota, Struk Bluetooth Thermal & Kendali Pemilik',
    issue: 'Kasir harian membutuhkan pembayaran gabungan Tunai + QRIS Instan, tahan nota sementara, struk kustom berlogo via printer Bluetooth Thermal, serta deteksi dini kedaluwarsa, margin terendah, anomali kasir, dan progres target omzet.',
    fix: 'Ditambahkan pembayaran campur Tunai + QRIS Instan dalam 1 struk, tahan/panggil nota sementara, struk kustom dengan logo & footer WA, cetak Bluetooth Thermal 58mm/80mm, serta panel kendali pemilik otomatis di Ringkasan.',
  },
  {
    severity: 'POS RETAIL & APK',
    scope: 'Standar POS Retail Modern, Kartu Stok, Matriks Varian, Analitik, Excel, Marketplace & Bluetooth Android 12+',
    issue: 'Pelaku retail memerlukan Kartu Stok kronologis, pembayaran EDC & Transfer Bank, Matriks Varian, Impor Excel (.xlsx) & Ubah Harga Massal, Analitik Jam Ramai/Prediksi Stok, pencatatan Marketplace, Biaya Rutin 1-klik, Kunci Periode Akuntansi, tampilan sederhana untuk usaha 1 lokasi, serta izin Bluetooth Thermal Android 12+ di build APK/AAB.',
    fix: 'Seluruh paket POS Retail Modern diterapkan tanpa menambah query Mode Hemat Neon (tetap 00:00 WITA di snapshot Tenant.settings JSONB), UI usaha 1 lokasi disederhanakan otomatis, dan workflow GitHub Actions Android APK/AAB diperbarui dengan BLUETOOTH_CONNECT, BLUETOOTH_SCAN (neverForLocation), legacy maxSdkVersion 30, dan hardware feature opsional.',
  },
  {
    severity: 'LIVE SYNC & SKALA',
    scope: 'Live Delta Laporan & Stok Zero-Neon, Catch-Up 26 Jam, Adaptive Upstash Poller & Indikator Status Navbar',
    issue: 'Pada Mode Hemat Database Neon, perangkat Owner lintas jaringan baru menerima order POS saja (belum jurnal, stok, biaya, retur), belum ada catch-up 26 jam bila HP Owner dibuka sore hari, polling Upstash 1,8 detik per koneksi boros untuk 50+ UMKM, dan pengguna perlu indikator jelas status Hemat DB / Offline / SSE.',
    fix: 'Ditambahkan WORKSPACE_LIVE_DELTA + GET /api/realtime/daily-catchup (26 jam, 0 query Neon) dengan originDeviceId anti-duplikasi, Shared Adaptive Upstash Poller (hemat 80-90% perintah Redis), indikator ConnectionSyncBadge di Navbar dengan tombol Tarik Live & Backup DB, serta resolveMobileRealtimeUrl & Capacitor appStateChange untuk APK/AAB.',
  },
  {
    severity: 'ABLY FREE & MAU',
    scope: 'Migrasi Penuh Ably Free Push (6 Juta Pesan/Bln), Smart 2-Device Gate, Outbox Persisten & Fix Error 40169 MAU',
    issue: 'Skala 50+ UMKM membutuhkan push realtime hemat kuota tanpa polling, layar publik QR/Customer Display perlu ikut Ably, pesan gagal kirim saat sinyal putus/tutup tab berisiko hilang, dan akun Ably MAU baru menolak request REST server tanpa clientType=server (HTTP 401 kode 40169).',
    fix: 'Diterapkan Ably Free Push dengan aktivasi otomatis >= 2 perangkat per UMKM, menu Monitor Ably Master Admin, endpoint publik /api/realtime/public-token (display:* & order:*), RealtimeOutboxStore persisten FIFO lintas tutup tab/restart APK, serta parameter clientType=server di seluruh panggilan REST server Ably.',
  },
  {
    severity: 'NAVIGASI & UX',
    scope: 'Persistensi Halaman & Sub-Tab Anti-Reset Saat Refresh di Master Admin & Seluruh 25 UMKM',
    issue: 'Saat halaman di-refresh pada sub-menu Master Admin (seperti API, Secret & Diagnostik atau Monitor Ably) maupun sub-tab halaman UMKM (Pengaturan, Pembukuan, Kontrak, HR, Gudang, Promo), tampilan kembali ke tab awal/dashboard karena state tab belum tersimpan di URL.',
    fix: 'Ditambahkan hook useUrlSyncedTab untuk menyinkronkan 18 tab Master Admin (/master?tab=...) dan seluruh sub-tab halaman UMKM ke query URL (sekaligus mendukung tombol Back/Forward), sehingga refresh di Web, PWA, maupun APK selalu mempertahankan halaman & tab yang sedang dibuka.',
  },
  {
    severity: 'LAPORAN, STOK & DARK MODE v1.2.0',
    scope: 'Pusat Laporan 6 Sub-Menu, Menu Khusus Stok Opname, Cetak Barcode Rak/Tag + Printer Auto-PDF, Kulakan PDF/WA & Mode Malam Warm Stone',
    issue: 'Jenis laporan pemilik masih terbatas pada Laba Rugi, penyesuaian stok opname masih bercampur lewat tombol -/+ di Daftar Barang, cetak barcode belum memisahkan Label Rak vs Tag Barang + auto-fallback printer/PDF, daftar kulakan masih memakai print browser, dan beberapa kartu/peringatan di Mode Malam tampil kuning terang sehingga sulit dibaca.',
    fix: 'Dibuat menu khusus Laporan (/reports/*) berisi 6 laporan (Penjualan, Sisa Stok Hari Ini, Pergerakan Barang, FMI/SMI/DMI, Stok Opname, Keuangan) dengan ekspor khusus Excel/PDF/Kirim PDF via WA, menu khusus Stok Opname (/stock-opname), Kartu Stok dengan Jumlah Masuk/Keluar/Sisa, Kulakan khusus Unduh PDF & Kirim PDF via WA, Cetak Barcode Universal (Label Rak vs Tag Barang + Printer Barcode Auto-PDF), perbaikan menyeluruh kontras Mode Malam Warm Stone, serta update Web, PWA & Android APK/AAB ke v1.2.0 (versionCode 3).',
  },
  {
    severity: 'LOYALITAS, BOM, CLOSING & DENAH MEJA (FASE 22)',
    scope: 'Program Poin Member & Tukar Poin Kasir, Potong Stok Bahan per Topping/Racikan, Rekap Tutup Harian 1-Klik ke WA Owner, Denah Meja Live & Sinkronisasi Layar Pembeli',
    issue: 'Poin member sebelumnya belum bisa ditukar langsung menjadi potongan belanja di kasir, topping/opsi racikan berbahan baku (misal Extra Espresso Shot) belum otomatis memotong stok bahan mentah, modal Tutup Kasir belum menampilkan produk terlaris/kasbon/tukar poin maupun Dark Mode penuh, halaman Meja hanya berisi kartu QR cetak tanpa status denah meja langsung, dan Layar Pembeli belum menampilkan rincian opsi racikan serta potongan poin member.',
    fix: 'Ditambahkan mesin Program Poin Member (src/lib/crm/loyalty-engine.ts) dengan aturan earn/redeem di CRM seluruh 25 UMKM + penukaran poin instan di POS & struk thermal, tautan potong stok bahan mentah (OUT_RECIPE + HPP) per opsi modifier di Katalog & Checkout, upgrade DailyClosingModal dengan Dark Mode penuh + Top 5 Produk Terlaris + Est. Laba Kotor + Kasbon + Tukar Poin + simpan No. WA Owner 1-klik, Denah Meja Live di /tables dengan status Tersedia/Terisi/Menunggu Bayar + tombol Buka di Kasir (/pos?tableId=...) dan Dark Mode penuh, serta sinkronisasi opsi racikan & tukar poin ke Layar Pembeli (/customer-display/:branchId).',
  },
  {
    severity: 'UX, BAHASA, PAKET & KEAMANAN PIN (FASE 23)',
    scope: 'Indikator Koneksi Tenang, Pembersihan Jargon Teknis & Duplikasi Menu, Paket Sesuai Jenis UMKM, PIN Otorisasi Pemilik & Privasi Keuangan Staf',
    issue: 'Indikator koneksi di navbar sebelumnya menampilkan istilah teknis server (Hemat DB, Ably Tidur, SSE Upstash, 0 query) yang membingungkan pemilik/kasir UMKM; beberapa menu memiliki duplikasi tab (FMI & Opname ganda di /opname); deskripsi Paket Pro menampilkan fitur gudang/rak pada usaha non-stok (seperti Kost/Rental); serta belum ada PIN Otorisasi Pemilik + proteksi lockout 5x salah untuk aksi sensitif kasir (diskon manual & retur/refund) maupun penyembunyian Est. Laba Kotor dari akun STAFF.',
    fix: 'Menyederhanakan ConnectionSyncBadge menjadi Online · Aman yang tenang bagi pengguna UMKM (kuning hanya saat offline/antrean tertunda) sambil mempertahankan diagnostik lengkap bagi MASTER_ADMIN; mengganti jargon Webhook & DATABASE_URL Neon ke Bahasa Indonesia sederhana; merapikan label menu (Denah Meja & QR, Batal / Refund Nota, Barang Laris & Mengendap); mengganti sub-tab ganda di /opname menjadi tautan langsung ke /reports/fmi-smi-dmi & /stock-opname; menambahkan getVerticalAwarePlanCopy agar Paket Basic & Pro menyesuaikan jenis UMKM aktif; membangun manager-pin-guard.ts + ManagerPinAuthModal + CashierSecuritySettingsCard dengan brute-force lockout 5x/60d (juga pada QuickPinLockOverlay) yang mengunci Diskon Langsung Kasir dan Retur/Refund Nota; serta menyembunyikan Est. Laba Kotor di DailyClosingModal bagi role STAFF.',
  },
  {
    severity: 'OPERASIONAL, AUDIT 25 UMKM & PIN LENGKAP (FASE 24)',
    scope: 'Filter Add-On per Vertikal, Pindah/Gabung/Split Bill Meja, Checker Dapur Tanpa Harga, Hutang Supplier Tempo (AP), Keranjang WA Web Profil, PIN Void/Ubah Harga & Audit Seluruh 25 UMKM',
    issue: 'Add-on Resto/Gudang/PO masih tampil pada usaha non-relevan (Kost/Freelance/Jasa); kasir belum bisa pindah/gabung meja atau split bill langsung dari Denah Meja; dapur belum punya tiket Checker terpisah tanpa harga; hutang tempo supplier belum punya ringkasan umur jatuh tempo & riwayat cicilan; katalog Web Profil belum mendukung keranjang pesan multi-item ke WhatsApp; PIN Pemilik belum menjaga Void Nota & Ubah Harga Jual; serta masih ada kode akun/jargon teknis dan tombol Marketplace/PB1 yang muncul pada vertikal non-relevan.',
    fix: 'Menerapkan isAddOnRelevantForVertical di Paket & Onboarding; menambahkan modal Pindah/Gabung Meja & Split Bill (Pisah Item/Bagi Rata) di /tables; membangun kitchen-checker.ts + tombol Checker 1-klik di /kitchen & ThermalReceiptModal; menambahkan supplier-ap-engine.ts + strip KPI Hutang Supplier Tempo & riwayat cicilan di /purchasing/po; menambahkan keranjang pesan WhatsApp multi-item (wa-order-cart.ts) di /toko/:slug; memperluas ManagerPinAuthModal ke Void Nota & Ubah Harga Jual; serta menyelesaikan audit 25 UMKM (Stok & Belanja untuk jasa murni, label Pajak Pro adaptif, sembunyikan Catat Marketplace & kartu PB1 non-relevan, serta bersihkan kode akun & jargon teknis).',
  },
  {
    severity: 'KENDALI PEMILIK, PERFORMA STAF, KATALOG WA & RETENSI CRM (FASE 25)',
    scope: 'Opsi Lewati PIN Pemilik, Radar Kas & Multi-Cabang, Performa & Komisi Pegawai, Picker Varian/Racikan di Katalog WA & Follow-Up Pelanggan CRM',
    issue: 'Pemilik yang merangkap kasir di perangkat pribadi tetap diminta memasukkan PIN berulang kali; Dashboard belum menyatukan saldo kas, piutang (Kasbon/Kost/SPP), hutang supplier tempo, dan komparasi multi-cabang dalam satu radar; pemilik belum punya rekap performa penjualan & estimasi komisi per pegawai; katalog WhatsApp /toko/:slug belum bisa memilih varian ukuran/warna atau racikan F&B; dan CRM belum punya deteksi otomatis pelanggan 30+ hari tidak mampir & VIP untuk follow-up 1-klik WA.',
    fix: 'Menambahkan bypassManagerPinForOwnerLogin di manager-pin-guard.ts & CashierSecuritySettingsCard.tsx (tetap mewajibkan PIN untuk akun STAFF); membangun cashflow-radar-engine.ts + OwnerCashflowRadarCard.tsx serta dukungan Dark Mode + tombol tampilkan ulang Panduan Mulai Cepat di /dashboard; membangun staff-performance-engine.ts + StaffPerformanceTab.tsx di /staff?tab=PERFORMANCE; memproyeksikan varian & modifier aman (tanpa HPP/resep) ke /api/public/toko/:slug dengan StorefrontOptionPickerModal.tsx & wa-order-cart.ts; serta membangun crm-retention-engine.ts + CrmRetentionPanel.tsx untuk follow-up 1-klik WhatsApp di CRM Lite maupun Pro.',
  },
  {
    severity: 'OPSI 2, ANTI-REBUTAN & MONITOR UPSTASH (FASE 26)',
    scope: 'Tautan Nota WA 30 Hari, Booking & Stok Anti-Rebutan Atomik 60 Hari (Upstash + Ably), Notifikasi Backup Kustom, Cache Katalog Master & Inspektor Upstash Master Admin',
    issue: 'Tautan nota WhatsApp /dokumen/:token sempat gagal saat cold start serverless; banner backup bawah mengganggu dan jam backup belum bisa diatur langsung di panel status; booking jadwal & stok sisa 1 di landing page berisiko bentrok pada milidetik sama; Katalog Master ~9rb item terasa lambat saat buka ulang; serta Master Admin belum bisa melihat langsung isi data aktif yang tersimpan di Upstash Redis.',
    fix: 'Mengamankan /dokumen/:token dengan Upstash (TTL 30 hari) + fallback token HMAC stateless; menggabungkan status Ably, riwayat log backup otomatis/manual, dan pengaturan jam backup kustom ke panel notifikasi ringkas; menerapkan penguncian atomik Upstash SET NX untuk jadwal booking (60 hari, maks 300/UMKM) dan DECRBY/INCRBY untuk stok terbatas (otomatis berubah jadi Stok Habis saat 0 + HTTP 409 & sinkron Ably); menambahkan cache IndexedDB stale-while-revalidate untuk Katalog Master (~9rb item) sambil menjaga Menu Akun Master Admin tetap tanpa cache; serta membangun Inspektor Isi Data Upstash (GET /api/master/upstash-monitor) dan pemetaan 3-lapis + batasan sistem di Master Console.',
  },
];

export function buildEnvTemplate22Keys(): string {
  const lines = [
    '# ==========================================================================',
    '# KASIRAKUN UMKM — TEMPLATE 22+ ENVIRONMENT VARIABLES RESMI',
    '# Simpan di Vercel Environment Variables atau Brankas Master Admin',
    '# ==========================================================================',
    '',
  ];
  let currentGroup = '';
  for (const item of API_KEY_DOCS) {
    if (item.groupLabel !== currentGroup) {
      if (currentGroup) lines.push('');
      lines.push(`# --- ${item.groupLabel} ---`);
      currentGroup = item.groupLabel;
    }
    lines.push(`${item.key}="${item.exampleValue}"`);
  }
  return lines.join('\n');
}

export function buildFullMarkdownExport(): string {
  const apiTable = API_KEY_DOCS.map(
    (k) => `| ${k.no} | \`${k.key}\` | ${k.groupLabel} | ${k.requiredLabel} | ${k.howToGet} |`,
  ).join('\n');

  const setupText = SETUP_AUTOMATION_SECTIONS.map(
    (s) =>
      `### ${s.title}\n${s.summary}\n> ${s.autoNote}\n\n${s.steps.map((st, idx) => `${idx + 1}. ${st}`).join('\n')}`,
  ).join('\n\n');

  const threeLayerTable = INFRA_THREE_LAYER_MAP.map(
    (r) => `| ${r.action} | ${r.neon} | ${r.ably} | ${r.upstash} | ${r.retention} |`,
  ).join('\n');

  const limitsTable = SYSTEM_LIMITS_GUARDRAILS.map(
    (r) => `| ${r.layer} | ${r.limitSpec} | ${r.currentGuardrail} |`,
  ).join('\n');

  const neonTable = NEON_WAKEUP_MATRIX.map(
    (r) => `| ${r.activity} | **${r.neonStatus}** | ${r.mechanism} |`,
  ).join('\n');

  const fixesTable = AUDIT_FIXES_LOG.map(
    (f) => `- **[${f.severity}] ${f.scope}**: ${f.issue} -> *Perbaikan*: ${f.fix}`,
  ).join('\n');

  return `# Dokumentasi Master Lengkap — KasirAkun UMKM

## 1. Master Prompt Lengkap (Dari Awal Hingga Akhir Program)

\`\`\`text
${MASTER_FULL_PROMPT_TEXT}
\`\`\`

## 2. Daftar Lengkap API Keys & Cara Mendapatkan Valuenya

| No | Key | Layanan | Status | Cara Mendapatkan |
|---:|---|---|---|---|
${apiTable}

## 3. Panduan Setting Otomatis & Langkah Konfigurasi

${setupText}

## 4. Pemetaan 3-Lapis: Neon PostgreSQL vs Ably Push vs Upstash Redis

| Aksi / Fitur | Neon PostgreSQL | Ably Realtime | Upstash Redis | Retensi / Masa Simpan |
|---|---|---|---|---|
${threeLayerTable}

## 5. Batasan Sistem & Guardrails Teknis

| Lapisan / Komponen | Batasan Teknis | Penanganan & Guardrail Sistem |
|---|---|---|
${limitsTable}

## 6. Matriks Mode Hemat Database Neon (Kapan Tidur vs Bangun)

| Aktivitas / Kondisi | Status Database Neon | Mekanisme |
|---|---|---|
${neonTable}

## 7. Google Apps Script (Backup Otomatis Drive -> Google Sheets)

\`\`\`javascript
${GOOGLE_APPS_SCRIPT_CODE}
\`\`\`

## 8. Ringkasan Perbaikan Hasil Audit

${fixesTable}
`;
}
