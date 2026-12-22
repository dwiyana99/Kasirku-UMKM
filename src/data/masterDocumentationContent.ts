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

[FASE 2 — 22 VERTIKAL UMKM, POS, QR MEJA, KDS & OPERASIONAL KHUSUS]
Dukung 22 jenis usaha UMKM Indonesia secara native dalam registry terpadu (ACTIVE_VERTICAL_DEFINITIONS):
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

[FASE 3 — AKUNTANSI SAK EMKM & PERPAJAKAN DJP / CORETAX 2026]
- Semua nominal uang wajib memakai decimal.js (NUMERIC(19, 4)), dilarang memakai floating-point JS untuk perhitungan akuntansi.
- Jurnal ganda permanen (immutable double-entry SUM(debit) === SUM(credit)) otomatis tercatat pada setiap penjualan POS, HPP/COGS, pembelian stok, biaya operasional, penyusutan aset, pembayaran utang/piutang, dan penyesuaian stok.
- Laporan keuangan lengkap: Jurnal Umum, Buku Besar, Neraca Saldo, Laba Rugi, Neraca (Balance Sheet), dan Arus Kas.
- Kepatuhan Pajak Indonesia 2026:
  * Tracker Omzet Bebas Pajak WP OP UMKM Rp500 juta/tahun (PP 20/2026 & PP 55/2022) + tarif PPh Final 0,5% setelah melewati ambang batas.
  * PB1 Pajak Restoran (default 10%, dapat disesuaikan per daerah dari Master Admin).
  * PPN 11% Efektif menggunakan skema DPP Nilai Lain 11/12 x 12% untuk PKP.
  * Pemotongan PPh Jasa / Freelance (Pasal 21 / 56).

[FASE 4 — PAKET HYBRID SAAS, ADD-ON, PEMBAYARAN DOKU QRIS & WHATSAPP FONNTE]
- Model harga Hybrid 4 Paket (LITE, BASIC, PRO, EXPERT) dengan 2 siklus publik (MONTHLY & ANNUAL gratis 2 bulan) serta 13 Add-On modular. Lisensi LIFETIME khusus diberikan langsung oleh Master Admin disertai menu Layanan Maintenance eksklusif.
- Integrasi DOKU QRIS Dinamis (Sandbox & Production) untuk pembayaran langganan SaaS akun Master (server-side payment gate) sekaligus QRIS Dinamis di kasir tiap tenant (kredensial terenkripsi AES-256-GCM per tenant).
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
- Lisensi Lifetime Khusus Master Admin & Menu Layanan Maintenance: Opsi Lifetime dihapus dari seluruh halaman publik (Landing, Onboarding, Paket & Fitur, Trial Banner) serta diblokir dari checkout publik; hanya Master Admin yang dapat mengaktifkan status Lifetime melalui tab "Lifetime & Maintenance". Akun Lifetime otomatis mendapatkan menu eksklusif "Layanan Maintenance" di sidebar dengan pilihan paket Rp20.000/bulan, Rp100.000/semester (6 bulan), dan Rp175.000/tahun (12 bulan) mencakup konsultasi, backup bulanan, pembaruan berkala, cek kesehatan data, serta pembuatan & penggunaan menu kustom unik yang terisolasi khusus per akun Lifetime.`;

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
    key: 'UPSTASH_REDIS_REST_URL',
    group: 'SECURITY_SSE',
    groupLabel: 'Turnstile & Upstash SSE',
    requiredLabel: 'Disarankan',
    portalName: 'Upstash Console',
    portalUrl: 'https://console.upstash.com',
    howToGet:
      'Buat database Redis gratis di console.upstash.com (region Singapore ap-southeast-1) -> buka tab REST API -> salin UPSTASH_REDIS_REST_URL agar Layar Pelanggan, KDS & QR real-time tanpa membangunkan Neon DB.',
    exampleValue: 'https://xxxx.upstash.io',
  },
  {
    no: 22,
    key: 'UPSTASH_REDIS_REST_TOKEN',
    group: 'SECURITY_SSE',
    groupLabel: 'Turnstile & Upstash SSE',
    requiredLabel: 'Disarankan',
    portalName: 'Upstash Console',
    portalUrl: 'https://console.upstash.com',
    howToGet: 'Salin UPSTASH_REDIS_REST_TOKEN dari tab REST API pada halaman database Upstash yang sama.',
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
    title: '4. DOKU QRIS, WhatsApp Fonnte & Upstash Redis SSE',
    summary: 'Pembayaran QRIS otomatis, kirim struk WA, dan realtime KDS/Layar Pelanggan 0-query Neon.',
    autoNote: 'Otomatis: webhook DOKU memverifikasi HMAC-SHA256 & meneruskan sinyal lunas ke kasir via SSE/Upstash.',
    steps: [
      'Di dashboard.doku.com -> Configuration / Webhook, pasang Notification URL: https://DOMAIN-ANDA/api/webhooks/payment/doku/master.',
      'Simpan DOKU_CLIENT_ID, DOKU_SECRET_KEY, dan DOKU_ENVIRONMENT (SANDBOX atau PRODUCTION).',
      'Hubungkan nomor WA bisnis di md.fonnte.com lalu tempel FONNTE_TOKEN.',
      'Buat Redis Free di console.upstash.com (Singapore) lalu simpan UPSTASH_REDIS_REST_URL & UPSTASH_REDIS_REST_TOKEN.',
    ],
  },
  {
    id: 'vault-2way',
    title: '5. Sinkronisasi Otomatis 2-Arah Master Vault (Anti Lupa Key)',
    summary: 'Simpan 22 API key sekali saja di Brankas Master Admin agar otomatis terpasang di semua server.',
    autoNote: 'Otomatis: server baru cukup diisi DATABASE_URL saja, lalu seluruh key terenkripsi AES-256-GCM otomatis ditarik saat boot.',
    steps: [
      'Buka Konsol Master Admin -> menu API, Secret & Diagnostik.',
      'Isi seluruh key yang dipakai dan klik Simpan ke Brankas Neon.',
      'Di lingkungan baru (misal AI Studio atau VPS Biznet Gio), cukup isi DATABASE_URL -> sistem otomatis memuat key dari Neon Vault.',
      'Gunakan tombol ekspor .env untuk menyimpan salinan cadangan offline.',
    ],
  },
  {
    id: 'android-aab',
    title: '6. Build Otomatis Android APK & Play Store AAB',
    summary: 'Pemaketan Capacitor native dengan Biometrik, Barcode Scanner, dan transport __gzipBase64 anti-korupsi.',
    autoNote: 'Otomatis: pipeline .github/workflows/android-playstore-aab.yml membangun APK & AAB langsung di GitHub.',
    steps: [
      'Di GitHub Repo -> Settings -> Secrets and variables -> Actions, tambahkan VITE_API_BASE_URL (URL Vercel Anda).',
      'Untuk rilis Google Play Store, tambahkan ANDROID_KEYSTORE_BASE64, ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS, dan ANDROID_KEY_PASSWORD.',
      'Buka tab GitHub Actions -> pilih Build Android APK & Play Store AAB -> klik Run workflow -> unduh artefak .aab & .apk.',
    ],
  },
  {
    id: 'verify-env-sse',
    title: '7. Cara Mengecek Status Env Variable & Koneksi SSE/Upstash di Vercel',
    summary: 'Pastikan seluruh variabel Vercel sudah aktif terbaca dan SSE lintas perangkat jalan tanpa membangunkan Neon DB.',
    autoNote: 'Otomatis: cek standar langsung ping Upstash Redis (PONG) dan uji stream SSE dengan 0 query ke Neon PostgreSQL.',
    steps: [
      'Setelah mengisi atau mengubah variabel di Vercel (Settings -> Environment Variables), wajib klik Redeploy agar server memuat nilai baru.',
      'Masuk Konsol Master Admin -> menu Cek Status Env & SSE -> klik Cek Cepat (Tanpa Bangunkan DB) untuk melihat status 22 variabel, hasil ping Upstash (PONG + latensi ms), dan hasil uji live jalur SSE dari browser.',
      'Untuk verifikasi manual lewat browser, buka https://DOMAIN-ANDA/api/realtime/events?channel=display:cek-koneksi dan pastikan tertulis "upstashEnabled":true, lalu buka https://DOMAIN-ANDA/api/auth/diagnostics untuk memastikan domain dan Google OAuth sudah cocok.',
      'Uji nyata di 2 perangkat (Kasir di perangkat A + Layar Pelanggan/Dapur di perangkat B): tambahkan 1 item di kasir, layar B akan berubah dalam 1-2 detik, di Upstash Console muncul perintah RPUSH/LRANGE, dan compute Neon tetap bisa tidur (Idle).',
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

export const NEON_WAKEUP_MATRIX = [
  {
    activity: 'Cek koneksi /api/ping',
    neonStatus: 'TIDUR (0 Query)',
    mechanism: 'Respon ringan langsung di Express/Vercel tanpa menyentuh Prisma.',
  },
  {
    activity: 'Transaksi POS, stok, biaya & operasional siang hari',
    neonStatus: 'TIDUR (0 Query)',
    mechanism: 'Local-first IndexedDB (offline_transactions & pending_workspaces).',
  },
  {
    activity: 'Layar Pelanggan, KDS Dapur & QR Meja real-time',
    neonStatus: 'TIDUR (0 Query)',
    mechanism: 'SSE + Upstash Redis REST (realtime-bus.ts) lintas instance Vercel.',
  },
  {
    activity: 'Cek Katalog Barcode Master saat login (cache cocok)',
    neonStatus: 'TIDUR (0 Query)',
    mechanism: 'HTTP ETag -> 304 Not Modified.',
  },
  {
    activity: 'Login / Bootstrap pertama di perangkat baru',
    neonStatus: 'BANGUN (1x singkat)',
    mechanism: 'Tarik snapshot tenant & verifikasi sesi Better Auth.',
  },
  {
    activity: 'Backup otomatis harian 00:00 WITA + jitter 0-299 detik',
    neonStatus: 'BANGUN (1x konsolidasi)',
    mechanism: '1x POST /api/db/workspace/:id/delta (Delta + Gzip / __gzipBase64 di Android).',
  },
  {
    activity: 'Perangkat mati/offline saat 00:00 WITA (Android Doze / tutup toko)',
    neonStatus: 'BANGUN (1x besok hari)',
    mechanism: 'Susul otomatis saat login, saat online kembali (PWA Background Sync), atau saat aplikasi dibuka (visibilitychange / focus / Capacitor resume).',
  },
  {
    activity: 'Klik tombol opsional Backup Sekarang',
    neonStatus: 'BANGUN (1x langsung)',
    mechanism: 'Langsung mengirim seluruh antrean IndexedDB + delta ke Neon kapan saja.',
  },
  {
    activity: 'Cek Status Env & Ping SSE/Upstash (Cek Cepat di Master Admin)',
    neonStatus: 'TIDUR (0 Query)',
    mechanism: 'Membaca process.env server + ping langsung Upstash Redis REST (/ping) & EventSource SSE tanpa menyentuh Prisma Neon (ping DB hanya berjalan bila tombol + Ping Neon DB diklik).',
  },
  {
    activity: 'Webhook DOKU QRIS Kasir (saat kasir aktif di SSE)',
    neonStatus: 'TIDUR (0 Query)',
    mechanism: 'Status lunas dikirim lewat SSE/Upstash; hanya tulis ke Neon jika tidak ada listener SSE.',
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
];

export function buildEnvTemplate22Keys(): string {
  const lines = [
    '# ==========================================================================',
    '# KASIRAKUN UMKM — TEMPLATE 22 ENVIRONMENT VARIABLES RESMI',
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

## 2. Daftar Lengkap 22 API Keys & Cara Mendapatkan Valuenya

| No | Key | Layanan | Status | Cara Mendapatkan |
|---:|---|---|---|---|
${apiTable}

## 3. Panduan Setting Otomatis & Langkah Konfigurasi

${setupText}

## 4. Matriks Mode Hemat Database Neon (Kapan Tidur vs Bangun)

| Aktivitas / Kondisi | Status Database Neon | Mekanisme |
|---|---|---|
${neonTable}

## 5. Google Apps Script (Backup Otomatis Drive -> Google Sheets)

\`\`\`javascript
${GOOGLE_APPS_SCRIPT_CODE}
\`\`\`

## 6. Ringkasan Perbaikan Hasil Audit

${fixesTable}
`;
}
