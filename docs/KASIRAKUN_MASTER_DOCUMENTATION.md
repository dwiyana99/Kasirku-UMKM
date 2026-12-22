# Dokumentasi Master Lengkap — KasirAkun UMKM

Dokumen ini merupakan panduan resmi dan arsip lengkap **KasirAkun UMKM** untuk pemilik platform (**Master Admin**) maupun pengembang yang tersimpan langsung di repositori GitHub (`/docs/KASIRAKUN_MASTER_DOCUMENTATION.md`) sekaligus dapat dibaca, disalin, dan diunduh langsung dari **Konsol Master Admin -> Dokumentasi & Panduan**.

---

## Daftar Isi

1. [Master Prompt Lengkap (Dari Awal Hingga Akhir Program Dibuat)](#1-master-prompt-lengkap-dari-awal-hingga-akhir-program-dibuat)
2. [Arsitektur Teknologi & Matriks 22 Jenis UMKM](#2-arsitektur-teknologi--matriks-22-jenis-umkm)
3. [Konektivitas, Mode Online/Offline, Mode Hemat Neon & Backup](#3-konektivitas-mode-onlineoffline-mode-hemat-neon--backup)
4. [Daftar Lengkap 22 API Keys & Cara Mendapatkan Valuenya](#4-daftar-lengkap-22-api-keys--cara-mendapatkan-valuenya)
5. [Panduan Setting Otomatis & Langkah-Langkah Konfigurasi](#5-panduan-setting-otomatis--langkah-langkah-konfigurasi)
6. [Integrasi Google Apps Script (Backup Otomatis ke Google Sheets & Drive)](#6-integrasi-google-apps-script-backup-otomatis-ke-google-sheets--drive)
7. [Laporan Audit & Simulasi Menyeluruh (Web, PWA, APK, AAB & Semua Tipe Akun)](#7-laporan-audit--simulasi-menyeluruh-web-pwa-apk-aab--semua-tipe-akun)

---

## 1. Master Prompt Lengkap (Dari Awal Hingga Akhir Program Dibuat)

Berikut adalah cetak biru prompt lengkap (terstruktur per fase pembangunan) yang digunakan untuk merancang dan membangun seluruh fitur **KasirAkun UMKM** dari nol hingga siap produksi Web, PWA, Android APK, dan Google Play Store AAB:

```text
[FASE 1 — ARSITEKTUR INTI, DESIGN SYSTEM & KEAMANAN]
Bangun platform SaaS multi-tenant "KasirAkun UMKM" berbasis React + Vite + TypeScript + Express + Prisma ORM (Neon PostgreSQL) + Tailwind CSS yang berjalan optimal di Vercel Serverless, PWA, serta Android Capacitor (APK & Play Store AAB).
- Design System Anti-AI-Slop:
  * Brand Mode (Landing Page `/`): asymmetric split hero, whitespace lega, copywriting bahasa Indonesia konkret tanpa jargon AI.
  * Product Mode (Dashboard, POS, KDS, Inventory, Accounting, Master Admin): kepadatan data jernih, border hairline 1px, Warm Stone (#FAFAF9, #FFFFFF, #E7E5E4, #1C1917, #57534E) + Deep Emerald (#059669), font Plus Jakarta Sans + JetBrains Mono (wajib tabular-nums untuk seluruh nominal Rupiah, stok, dan kolom Debit/Kredit), ikon eksklusif lucide-react (strokeWidth=1.75), tanpa animasi lambat pada klik POS/KDS.
- Keamanan & Multi-Tenant:
  * Isolasi ketat per tenantId, RBAC Staff (OWNER, MANAGER, CASHIER, KITCHEN, ACCOUNTANT), HMAC-SHA256 signed session cookie, WebAuthn Passkey + Biometrik Native Android, Anti-Bot CAPTCHA bawaan / Cloudflare Turnstile, serta enkripsi AES-256-GCM untuk kredensial payment gateway & Master Vault API Keys.

[FASE 2 — 22 VERTIKAL UMKM, POS, QR MEJA, KDS & OPERASIONAL KHUSUS]
Dukung 22 jenis usaha UMKM Indonesia secara native dalam registry terpadu (`ACTIVE_VERTICAL_DEFINITIONS`):
1. Warung Sembako / Kelontong (Barcode + Harga Grosir/Eceran + Hutang Pelanggan)
2. Toko Retail / Minimarket (Multi-varian, Barcode, Master Katalog Global)
3. Peternakan & Pertanian (Modul Agro `/agro`: Siklus Panen/Ternak, HPP Pakan/Bibit)
4. Kedai Makan / Warung Nasi / Cafe (POS Cepat, PB1 10%, Resep & HPP)
5. Restoran & Fine Dining (Denah Meja, QR Self-Order, Kitchen Display System / KDS, Split Bill)
6. Jasa / Freelance & Agensi (Penawaran/Invoice Proyek, PPh Pasal 56 / 21 Freelance, Kontrak Digital)
7. Kost & Kontrakan (Modul `/kost`: Denah Kamar, Tagihan Bulanan, Deposit, Pengingat WA)
8. Manufaktur Kecil / Konveksi / Mebel (Modul `/operations`: SPK Produksi, Formula BOM & Bahan Baku)
9. Laundry Kiloan & Satuan (Modul `/operations`: Antrean Cuci/Setrika/Siap Ambil, Estimasi Selesai)
10. Cuci Mobil & Motor / Detailing (Modul `/operations`: Antrean Bay Cuci, Plat Nomor, Paket Detailing)
11. Barbershop & Pangkas Rambut (Modul `/operations`: Antrean Kapster, Booking Jadwal)
12. Salon Kecantikan & Spa (Modul `/operations`: Booking Terapis, Paket Treatment)
13. Klinik Pratama & Apotek (Modul `/operations`: Antrean Pasien, Batch & Expired Obat)
14. Toko Bangunan & Material (Modul `/operations`: Pengiriman Armada Truk/Pick-up, Harga Grosir)
15. Toko Roti & Bakery / Kue (Modul `/operations`: Pre-Order Kue Ulang Tahun, Resep/BOM & HPP)
16. Rental Mobil & Motor (Modul `/operations`: Armada Kendaraan, Kontrak Sewa, Cek Kondisi)
17. Sewa Lapangan Olahraga (Modul `/operations`: Slot Lapangan Futsal/Badminton/Padel, Jadwal Booking)
18. Pet Shop & Grooming (Modul `/operations`: Jadwal Grooming & Penitipan Hewan, Retail Pakan)
19. Gym & Fitness Studio (Modul `/operations`: Membership Bulanan, Absensi Member, Kelas)
20. Bimbel & Kursus / Les Privat (Modul `/operations`: Siswa, Tagihan SPP, Jadwal Tutor)
21. Penginapan / Homestay & Villa (Modul `/operations`: Unit Kamar, Check-in/Check-out, Tarif Malam)
22. Bengkel Motor & Mobil (Modul `/operations`: Pit/Bay Servis, Suku Cadang, Jasa Mekanik)

[FASE 3 — AKUNTANSI SAK EMKM & PERPAJAKAN DJP / CORETAX 2026]
- Semua nominal uang wajib memakai `decimal.js` (`NUMERIC(19, 4)`), dilarang memakai floating-point JS untuk perhitungan akuntansi.
- Jurnal ganda permanen (immutable double-entry `SUM(debit) === SUM(credit)`) otomatis tercatat pada setiap penjualan POS, HPP/COGS, pembelian stok, biaya operasional, penyusutan aset, pembayaran utang/piutang, dan penyesuaian stok.
- Laporan keuangan lengkap: Jurnal Umum, Buku Besar, Neraca Saldo, Laba Rugi, Neraca (Balance Sheet), dan Arus Kas.
- Kepatuhan Pajak Indonesia 2026:
  * Tracker Omzet Bebas Pajak WP OP UMKM Rp500 juta/tahun (PP 20/2026 & PP 55/2022) + tarif PPh Final 0,5% setelah melewati ambang batas.
  * PB1 Pajak Restoran (default 10%, dapat disesuaikan per daerah dari Master Admin).
  * PPN 11% Efektif menggunakan skema DPP Nilai Lain 11/12 x 12% untuk PKP.
  * Pemotongan PPh Jasa / Freelance (Pasal 21 / 56).

[FASE 4 — PAKET HYBRID SAAS, ADD-ON, PEMBAYARAN DOKU QRIS & WHATSAPP FONNTE]
- Model harga Hybrid 4 Paket (`LITE`, `BASIC`, `PRO`, `EXPERT`) dengan 3 siklus (`MONTHLY`, `ANNUAL` diskon 15%, `LIFETIME`) serta 13 Add-On modular (POS & Kasir Pro, QRIS Dinamis DOKU, QR Self-Order + KDS, WhatsApp Fonnte, Akuntansi & Pajak, Resep & HPP, Multi-Cabang, Payroll & Absensi, Kost, Agro, Operasional Khusus, Web Profil UMKM, Custom Domain).
- Integrasi DOKU QRIS Dinamis (Sandbox & Production) untuk:
  (a) Pembayaran langganan SaaS akun Master (server-side payment gate sebelum akun Real diaktifkan), dan
  (b) QRIS Dinamis di kasir tiap tenant (kredensial terenkripsi AES-256-GCM per tenant atau bantuan setting oleh Master Admin).
- Integrasi WhatsApp Fonnte untuk struk digital, tagihan kost/membership/invoice, dan fitur relay numpang device Master dengan kuota harian per tenant.

[FASE 5 — OFFLINE-FIRST, MODE HEMAT DATABASE NEON & REALTIME TANPA QUERY DB]
- Arsitektur Local-First menggunakan IndexedDB (`offline_transactions`, `pending_workspaces`, `master_catalog_cache`, `workspace_cache`).
- Mode Hemat Database Neon (`DAILY_SCHEDULED` sebagai default di Web, PWA, APK, AAB):
  * Operasional siang hari (POS, stok, biaya, operasional) 100% lokal + realtime layar pelanggan/KDS/QR via SSE + Upstash Redis REST (0 query ke Neon PostgreSQL).
  * Backup otomatis terjadwal 1x/hari pukul **00:00 WITA (`Asia/Makassar`, UTC+8)** + jitter deterministik 0-299 detik per tenant agar tidak terjadi thundering herd.
  * **Susul Otomatis Keesokan Hari (Missed-Midnight Catch-Up)**: jika pada jam 00:00 WITA perangkat mati/offline/Android Doze, data antrean otomatis dibackup besoknya begitu pengguna **login**, saat perangkat **kembali online** (`online` event / PWA Background Sync), atau saat aplikasi **dibuka/dibangunkan** (`visibilitychange`, `focus`, Capacitor `appStateChange`) — ditambah tombol opsional **Backup Sekarang** kapan saja.
  * Transmisi Delta Sync (`DELTA_V1`) + kompresi Gzip (`Content-Encoding: gzip` di Web/PWA, dan JSON envelope `__gzipBase64` di Android CapacitorHttp agar aman menembus bridge Java & selalu di bawah batas payload Vercel 4,5 MB).
  * Idempotensi transaksi offline melalui `clientTxId` pada `/api/pos/offline-sync` dengan flag `deferPostgresWrite` agar tidak memicu double-write ke Neon.
  * Ekspor & impor Backup JSON lokal dengan validasi skema dan rebinding `tenantId` aman.

[FASE 6 — BETTER AUTH, GOOGLE OAUTH, MASTER VAULT 2-ARAH & ANDROID PLAY STORE AAB]
- Better Auth terintegrasi Neon PostgreSQL + Login Google OAuth 2.0 untuk Master Admin dan pendaftar UMKM baru, serta sinkronisasi skema otomatis (`prisma db push`) saat deploy di Vercel tanpa terminal.
- Konsol Master Admin terpusat: Manajemen Pelanggan & Akun, Katalog Master Barcode Global, Web Profil Tenant, Kontrol Demo (Web Instant & Android 7 Hari Trial), Pajak Daerah, Template Kontrak, Bantuan Pembayaran DOKU, WA Fonnte & Template, API & Secret Vault 2-Arah (Sinkronisasi Neon <-> Vercel <-> AI Studio + Export `.env`), Migrasi Infrastruktur, serta Dokumentasi & Panduan.
- Pemaketan Android Capacitor (`capacitor.config.json`) dengan `mobile-fetch-bridge.ts`, Biometrik Native, dan pipeline GitHub Actions `.github/workflows/android-playstore-aab.yml` untuk membangun APK & Play Store AAB otomatis.

[FASE 7 — UPGRADE UI/UX MODERN WEB & APK/AAB, DECLUTTER NOTIFIKASI & KONTROL PER-USER MASTER ADMIN]
- POS Mobile Bottom Sheet + Quick Cash 1-Ketuk: bar keranjang mengambang di atas bottom nav mobile membuka Bottom Sheet slide-up langsung ke pembayaran dengan tombol uang cepat (`Uang Pas`, `Rp20rb`, `Rp50rb`, `Rp100rb`) dan hitung kembalian otomatis.
- Haptic Feedback & Pull-to-Refresh: getaran taktil native Android (`Capacitor Haptics` + fallback `navigator.vibrate`) saat tambah keranjang, scan barcode sukses, dan transaksi lunas; plus gesture tarik ke bawah untuk memuat ulang pada tampilan mobile.
- Mode Malam (Dark Mode) Opsional untuk Kasir & KDS: toggle Sun/Moon di Navbar (menggunakan Tailwind v4 `@custom-variant dark` dengan palet Warm Stone gelap `#141312` / `#1C1917` tanpa hack inversi) + opsi default per user dari Master Admin.
- Quick Unlock PIN (4-6 Digit) & Biometrik Ganti Shift: tombol kunci layar instan di Navbar & mode Kiosk Kasir agar pergantian shift kasir cukup memasukkan PIN 4-6 digit atau Sidik Jari tanpa login ulang / CAPTCHA.
- Tutup Shift & Backup 1-Klik: modal `DailyClosingModal` dilengkapi tombol langsung **"Tutup Shift & Backup"** / **"Backup Sekarang"** ke Neon PostgreSQL sekaligus rekap Tunai vs QRIS, selisih laci, PDF, dan kirim WA Pemilik.
- Kebijakan Ringkas Teks & Notifikasi (Zero Noise): sembunyikan indikator mengambang saat mode hemat database berjalan normal di siang hari, simpan dismiss banner Passkey secara permanen di `localStorage` (dan tidak tampil di `/pos` maupun `/kitchen`), tampilkan lonceng notifikasi hanya bila ada alert aktif, serta sembunyikan kartu teknis build `.AAB` dari Pengaturan tenant reguler.
- Pengaturan Per-User di Konsol Master Admin (Bagian 3c): Master Admin dapat menyetel Mode Database (`Hemat Neon` / `Real-Time`), Jam Backup & Zona Waktu (`WITA`/`WIB`/`WIT`), Impor Katalog Saat Login, Shift Kasir, Mode Malam Default, dan Reset PIN Kunci Layar untuk setiap akun pelanggan secara terpusat.
```

---

## 2. Arsitektur Teknologi & Matriks 22 Jenis UMKM

### Stack Teknologi
| Lapisan | Teknologi Utama | Peran |
|---|---|---|
| Frontend SPA & PWA | React 19, Vite, TypeScript, Tailwind CSS v4, `vite-plugin-pwa`, `lucide-react` | Antarmuka Web & PWA Offline-capable |
| Mobile Android | Capacitor (`capacitor.config.json`), `CapacitorHttp`, Native Biometric Bridge, GitHub Actions AAB | Aplikasi Android APK & Google Play Store AAB |
| Backend API | Express (`server.ts`) dibungkus Vercel Serverless (`api/index.ts`) | REST API, SSE Realtime, Webhook DOKU, Auth, Sync |
| Database Utama | Neon PostgreSQL + Prisma ORM (`@prisma/adapter-pg`) | Penyimpanan multi-tenant, jurnal akuntansi, auth, vault |
| Object Storage | Neon Object Storage (S3-compatible via `@aws-sdk/client-s3`) | Foto produk, logo UMKM, bukti transfer, aset web profil |
| Autentikasi | Better Auth + Google OAuth 2.0 + HMAC Cookie + WebAuthn Passkey + Turnstile | Login Master, Owner, Staff, Demo & Biometrik |
| Realtime Zero-DB | Server-Sent Events (SSE) + Upstash Redis REST (`realtime-bus.ts`) | Sinkronisasi Kasir <-> Layar Pelanggan <-> KDS <-> QR Meja tanpa membangunkan Neon |
| Penyimpanan Lokal | IndexedDB (`offline-store.ts`) + Delta/Gzip Engine (`workspace-delta-sync.ts`) | Operasional offline penuh & Mode Hemat Neon |
| Pembayaran & Notifikasi | DOKU QRIS Dinamis + Fonnte WhatsApp Gateway | Checkout langganan, QRIS kasir, struk & tagihan WA |
| Mesin Hitung | `decimal.js` (`NUMERIC(19, 4)`) + Zod Validation | Nol kesalahan pembulatan akuntansi & pajak |

### Matriks Kesesuaian 22 Jenis UMKM
Seluruh 22 vertikal sudah terverifikasi kesesuaian nama usaha, katalog produk/jasa, jenis transaksi, modul operasional, perlakuan pajak, paket rekomendasi komersial, dan add-on yang disarankan:

| No | Kode Vertikal | Nama Usaha Demo | Modul Khusus / Route | Paket Rekomendasi | Add-On Rekomendasi Utama |
|---:|---|---|---|---|---|
| 1 | `WARUNG_SEMBAKO` | Warung Sembako Berkah | POS Barcode + Harga Grosir + Hutang | `LITE` | QRIS Dinamis, WA Fonnte |
| 2 | `TOKO_RETAIL` | Toko Retail & Elektronik Maju | POS Barcode + Multi-Varian | `BASIC` | QRIS Dinamis, Multi-Cabang |
| 3 | `PETERNAKAN_PERTANIAN` | Agro Ternak & Tani Makmur | `/agro` (Siklus Panen/Ternak & HPP) | `BASIC` | Modul Agro, Akuntansi & Pajak |
| 4 | `KEDAI_MAKAN` | Kedai Kopi & Nasi Nusantara | POS F&B + PB1 10% + Resep/HPP | `BASIC` | QR Self-Order & KDS, Resep & HPP |
| 5 | `RESTORAN` | Resto Nusantara & Grill | Denah Meja + `/qr` + `/kds` + Split Bill | `PRO` | QR Self-Order & KDS, Resep & HPP |
| 6 | `FREELANCE` | Studio Kreatif & Jasa Digital | Invoice Proyek + Kontrak + PPh Ps. 56 | `LITE` | Web Profil UMKM, Akuntansi & Pajak |
| 7 | `KOST_KONTRAKAN` | Kost Eksekutif Harmoni | `/kost` (Kamar, Tagihan Bulanan, Deposit) | `BASIC` | Modul Kost, WA Fonnte |
| 8 | `MANUFAKTUR_KECIL` | Konveksi & Butik Jahit Nusantara | `/operations` (SPK Produksi) + `/catalog/recipes` (5 BOM) | `PRO` | Modul Operasional, Resep & HPP |
| 9 | `LAUNDRY` | Laundry Express Bersih Wangi | `/operations` (Antrean Cuci/Setrika/Ambil) | `LITE` | Modul Operasional, WA Fonnte |
| 10 | `CUCI_KENDARAAN` | Steam & Detailing Kilap Jaya | `/operations` (Antrean Bay + Plat Nomor) | `LITE` | Modul Operasional, QRIS Dinamis |
| 11 | `BARBERSHOP` | Barbershop Klimis & Cut | `/operations` (Jadwal Kapster & Komisi) | `LITE` | Modul Operasional, Payroll & Absensi |
| 12 | `SALON_SPA` | Salon Cantik & Reflexology | `/operations` (Booking Terapis & Treatment) | `BASIC` | Modul Operasional, Web Profil UMKM |
| 13 | `KLINIK_APOTEK` | Apotek & Klinik Sehat Mandiri | `/operations` (Antrean + Batch/Expired) | `PRO` | Modul Operasional, Akuntansi & Pajak |
| 14 | `TOKO_BANGUNAN` | TB Sinar Jaya Material | `/operations` (Pengiriman Armada + Grosir) | `BASIC` | Modul Operasional, Multi-Cabang |
| 15 | `BAKERY` | Bakery & Cake Artisan Rasa | `/operations` (Pre-Order Kue) + Resep/HPP | `BASIC` | Modul Operasional, Resep & HPP |
| 16 | `RENTAL_KENDARAAN` | Trans Rent Car & Motor | `/operations` (Armada & Kontrak Sewa) | `BASIC` | Modul Operasional, Web Profil UMKM |
| 17 | `SEWA_LAPANGAN` | Arena Sport Futsal & Badminton | `/operations` (Slot Lapangan & Booking) | `BASIC` | Modul Operasional, QRIS Dinamis |
| 18 | `PET_SHOP` | PawCare Pet Shop & Grooming | `/operations` (Jadwal Grooming + Retail) | `BASIC` | Modul Operasional, WA Fonnte |
| 19 | `GYM_FITNESS` | FitZone Gym & Studio | `/operations` (Member, Absensi, Tagihan) | `BASIC` | Modul Operasional, WA Fonnte |
| 20 | `BIMBEL_KURSUS` | LBB Cerdas Mandiri | `/operations` (Siswa, SPP, Sesi Tutor) | `BASIC` | Modul Operasional, WA Fonnte |
| 21 | `HOMESTAY_VILLA` | Villa & Homestay Teduh | `/operations` (Unit, Check-in/out, Tarif) | `PRO` | Modul Operasional, Web Profil UMKM |
| 22 | `BENGKEL` | Bengkel Motor & Mobil Prima | `/operations` (Pit Servis + Suku Cadang) | `BASIC` | Modul Operasional, Resep & HPP |

---

## 3. Konektivitas, Mode Online/Offline, Mode Hemat Neon & Backup

### Kapan Database Neon Tidur vs Bangun?
Default kebijakan sinkronisasi di Web, PWA, Android APK, dan Play Store AAB adalah **`DAILY_SCHEDULED` (Mode Hemat Database Neon)**, yang memangkas pemakaian Compute Unit (CU-hour) Neon hingga **~95%** (rata-rata hanya ~2 kali bangun / ~11 menit aktif per hari):

| Aktivitas / Kondisi | Status Database Neon | Mekanisme Teknis |
|---|---|---|
| Cek koneksi `/api/ping` | **TIDUR (0 Query)** | Respon ringan langsung dari Express/Vercel tanpa menyentuh Prisma. |
| Transaksi POS, ubah stok, catat biaya, order operasional sepanjang hari | **TIDUR (0 Query)** | Disimpan instan ke IndexedDB lokal (`offline_transactions` & `pending_workspaces`). |
| Layar Pelanggan, KDS Dapur, QR Meja, Notifikasi Real-time | **TIDUR (0 Query)** | Menggunakan SSE + Upstash Redis REST (`realtime-bus.ts`). |
| Sinkronisasi Katalog Barcode Master saat login (cache cocok) | **TIDUR (0 Query)** | Menggunakan HTTP `ETag` -> `304 Not Modified`. |
| Login / Bootstrap sesi pertama kali di perangkat baru | **BANGUN (1x singkat)** | Menarik snapshot tenant milik akun + verifikasi sesi Better Auth. |
| Backup Otomatis Harian pukul **00:00 WITA + jitter 0–299 detik** | **BANGUN (1x konsolidasi)** | 1x request `POST /api/db/workspace/:id/delta` (Delta + Gzip / `__gzipBase64` di Android; `deferPostgresWrite: true` mencegah tulis ganda saat replay offline queue). |
| Perangkat mati/offline saat **00:00 WITA** (misal tutup toko / Android Doze) | **BANGUN 1x keesokan hari** | Detektor *missed-midnight catch-up* otomatis menyusul saat **login**, saat perangkat **kembali online** (background/PWA sync), atau saat aplikasi **dibuka kembali** (`visibilitychange` / `focus` / Capacitor `appStateChange`). |
| Klik tombol opsional **"Backup Sekarang"** (Pengaturan / Bar Offline) | **BANGUN (1x langsung)** | Memaksa pengiriman Delta + Gzip + seluruh antrean lokal saat itu juga kapan pun dibutuhkan. |
| Cek Status Env & Ping SSE/Upstash (**Cek Cepat** di Master Admin) | **TIDUR (0 Query)** | Membaca status 22 variabel server, ping langsung Upstash Redis REST (`/ping`), dan uji `EventSource` SSE tanpa menyentuh Neon DB (database baru di-ping bila tombol **+ Ping Neon DB** diklik). |
| Webhook DOKU QRIS Kasir (saat kasir aktif di SSE/Upstash) | **TIDUR (0 Query)** | Event status lunas langsung didorong via SSE/Upstash ke kasir; baru menulis ke Neon bila mode `REALTIME` atau tidak ada kasir yang mendengarkan SSE. |

### Solusi Batas Payload 4,5 MB Vercel & Kompatibilitas Android CapacitorHttp
- **Web & PWA**: Menggunakan `POST /api/db/workspace/:id/delta` (hanya mengirim dokumen baru/berubah) + kompresi `Content-Encoding: gzip` (`CompressionStream`), memangkas ukuran payload hingga **>82%** (misal 3,5 MB -> ~350 KB, jauh di bawah batas 4,5 MB Vercel).
- **Android APK & AAB (`CapacitorHttp`)**: Karena bridge Java `CapacitorHttp` merusak biner mentah `Uint8Array`, sistem secara otomatis mengaktifkan mode **`base64_envelope`** (`{"__gzipBase64":"..."}`), menjaga penghematan ~72% tanpa korupsi biner, dan otomatis jatuh ke JSON polos jika terjadi error dekompresi.
- **Backup File JSON Lokal**: Pengguna dapat mengekspor seluruh data tenant ke file `.json` kapan saja dari menu Pengaturan -> Sinkronisasi & Backup, dan memulihkannya (Restore) dengan validasi skema ketat dan isolasi `tenantId`.

---

## 4. Daftar Lengkap 22 API Keys & Cara Mendapatkan Valuenya

Seluruh 22 variabel di bawah ini sudah terdaftar di **Konsol Master Admin -> API, Secret & Diagnostik** sehingga Anda dapat menyimpan, mengenkripsi (AES-256-GCM), menyinkronkan ke Neon Vault, dan mengekspornya kapan saja sebagai cadangan `.env`.

### A. Neon PostgreSQL (2 Key — Wajib Produksi)
| No | Nama Key | Wajib? | Cara Mendapatkan Valuenya |
|---:|---|---|---|
| 1 | `DATABASE_URL` | Wajib | Buka [console.neon.tech](https://console.neon.tech) -> Buat/Pilih Proyek (Region Singapore `ap-southeast-1`) -> klik **Connect** -> **AKTIFKAN** centang *Connection pooling* (ada `-pooler` di host) -> Copy URI lengkap berakhiran `?sslmode=require`. |
| 2 | `DIRECT_URL` | Wajib | Di dialog **Connect** Neon yang sama -> **MATIKAN** centang *Connection pooling* (tanpa `-pooler`) -> Copy URI. Dipakai otomatis oleh Vercel saat build untuk menjalankan `prisma db push`. |

### B. Neon Object Storage / S3-Compatible (5 Key — Wajib Upload Foto Permanen di Vercel)
| No | Nama Key | Wajib? | Cara Mendapatkan Valuenya |
|---:|---|---|---|
| 3 | `AWS_ENDPOINT_URL_S3` | Wajib | Di Neon Console -> pilih branch `main` -> menu **Object Storage** -> salin Endpoint S3 (`https://br-xxxx.storage...aws.neon.tech`). *(Bisa juga memakai Cloudflare R2 / AWS S3 / MinIO).* |
| 4 | `AWS_REGION` | Wajib | Samakan dengan region proyek Neon Anda, misal `ap-southeast-1` (untuk R2 gunakan `auto`). |
| 5 | `AWS_ACCESS_KEY_ID` | Wajib | Neon Console -> Object Storage -> **Credentials** -> Create Access Key -> salin nilai `nak_live_...`. |
| 6 | `AWS_SECRET_ACCESS_KEY` | Wajib | Pasangan dari Access Key di atas (`nsk_live_...`). Langsung salin karena hanya tampil sekali. |
| 7 | `S3_BUCKET` | Wajib | Di menu Object Storage -> klik **Create Bucket** -> beri nama huruf kecil, misal `kasirakun-assets`. |

### C. Better Auth, Master Admin & Google OAuth 2.0 (7 Key)
| No | Nama Key | Wajib? | Cara Mendapatkan Valuenya |
|---:|---|---|---|
| 8 | `BETTER_AUTH_SECRET` | Wajib | Buka [generate-secret.vercel.app/32](https://generate-secret.vercel.app/32) -> salin string acak 32+ karakter. 1 kunci ini otomatis mengamankan Better Auth, cookie sesi, enkripsi AES-256 DOKU, dan verifikasi webhook. |
| 9 | `BETTER_AUTH_URL` | Wajib | URL publik domain Vercel / custom domain Anda tanpa garis miring akhir, misal `https://kasirakun-umkm.vercel.app`. |
| 10 | `MASTER_ADMIN_EMAIL` | Wajib | Email utama pemilik platform untuk login Master Admin (misal `master@kasirakun.id`). |
| 11 | `MASTER_ADMIN_GOOGLE_EMAIL` | Opsional | Alamat Gmail pemilik platform yang langsung masuk sebagai Master Admin saat menekan tombol **Masuk dengan Google** (default: `dwiyana99@gmail.com`). |
| 12 | `MASTER_ADMIN_PASSWORD` | Wajib | Kata sandi kuat Master Admin (min. 10 karakter kombinasi huruf besar, kecil, angka, simbol). |
| 13 | `GOOGLE_CLIENT_ID` | Disarankan | Buka [console.cloud.google.com/apis/credentials](https://console.cloud.google.com/apis/credentials) -> atur *OAuth consent screen* (External) -> **Create Credentials -> OAuth client ID -> Web application** -> isi *Authorized redirect URIs*: `https://DOMAIN-ANDA/api/auth/callback/google` -> salin Client ID (`...apps.googleusercontent.com`). |
| 14 | `GOOGLE_CLIENT_SECRET` | Disarankan | Salin Client Secret (`GOCSPX-...`) tepat di bawah Client ID dari halaman Google Cloud Console yang sama. |

### D. Pembayaran DOKU QRIS Dinamis (3 Key)
| No | Nama Key | Wajib? | Cara Mendapatkan Valuenya |
|---:|---|---|---|
| 15 | `DOKU_CLIENT_ID` | Wajib Jualan | Login ke [dashboard.doku.com](https://dashboard.doku.com) -> pilih **Sandbox** (uji coba) atau **Production** (live) -> menu **Integration -> Credentials** -> salin **Client-Id** (`BRN-...` / `MCH-...`). |
| 16 | `DOKU_SECRET_KEY` | Wajib Jualan | Di menu **Integration -> Credentials** DOKU yang sama -> salin **Secret Key** (`SK-...`). |
| 17 | `DOKU_ENVIRONMENT` | Wajib Jualan | Isi `SANDBOX` untuk uji coba atau `PRODUCTION` setelah akun bisnis/KYB DOKU disetujui. |

### E. WhatsApp Gateway Fonnte (1 Key)
| No | Nama Key | Wajib? | Cara Mendapatkan Valuenya |
|---:|---|---|---|
| 18 | `FONNTE_TOKEN` | Disarankan | Login [md.fonnte.com](https://md.fonnte.com) -> menu **Device -> Add Device** -> hubungkan nomor WA bisnis via scan QR sampai status **Connected** -> klik tombol **Token** -> salin. |

### F. Anti-Bot Cloudflare Turnstile (2 Key — Opsional)
| No | Nama Key | Wajib? | Cara Mendapatkan Valuenya |
|---:|---|---|---|
| 19 | `TURNSTILE_SITE_KEY` | Opsional | Login [dash.cloudflare.com](https://dash.cloudflare.com/?to=/:account/turnstile) -> **Turnstile -> Add Widget** -> masukkan domain Vercel/custom Anda -> pilih mode *Managed* -> salin **Site Key**. *(Jika kosong, otomatis memakai CAPTCHA bawaan aplikasi tanpa setup).* |
| 20 | `TURNSTILE_SECRET_KEY` | Opsional | Salin **Secret Key** tepat di bawah Site Key pada halaman widget Turnstile Cloudflare. |

### G. Upstash Redis REST — SSE Multi-Perangkat Zero Neon DB (2 Key — Opsional Sangat Disarankan)
| No | Nama Key | Wajib? | Cara Mendapatkan Valuenya |
|---:|---|---|---|
| 21 | `UPSTASH_REDIS_REST_URL` | Disarankan | Login [console.upstash.com](https://console.upstash.com) -> **Create Database** (pilih Free tier, Region Singapore `ap-southeast-1`) -> buka tab **REST API** -> salin `UPSTASH_REDIS_REST_URL`. |
| 22 | `UPSTASH_REDIS_REST_TOKEN` | Disarankan | Salin `UPSTASH_REDIS_REST_TOKEN` dari tab **REST API** Upstash yang sama. Membuat sinyal KDS/Layar Pelanggan/QR berjalan 100% real-time lintas-instance Vercel tanpa membangunkan Neon DB. |

---

## 5. Panduan Setting Otomatis & Langkah-Langkah Konfigurasi

### A. Setting Otomatis Database Neon & Better Auth (Tanpa Terminal)
1. Push repositori kode ke GitHub (`private` disarankan).
2. Buat proyek di [console.neon.tech](https://console.neon.tech) region `ap-southeast-1`, ambil `DATABASE_URL` (pooled) dan `DIRECT_URL` (unpooled).
3. Import repositori di [vercel.com](https://vercel.com), masukkan minimal variabel inti (`DATABASE_URL`, `DIRECT_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `MASTER_ADMIN_EMAIL`, `MASTER_ADMIN_PASSWORD`), lalu klik **Deploy**.
4. **Otomatis saat build**: Script build Vercel otomatis menjalankan `prisma generate && prisma db push` sehingga seluruh tabel tenant, akuntansi, Better Auth (`user`, `session`, `account`, `verification`), dan brankas secret (`PlatformEnvSecret`) terbentuk otomatis di Neon tanpa perlu mengetik 1 perintah terminal pun.
5. Verifikasi langsung di browser:
   - `https://DOMAIN-ANDA/api/health` -> pastikan `"database": "connected"`
   - `https://DOMAIN-ANDA/api/auth/diagnostics` -> pastikan `"betterAuthConfigured": true` dan `"betterAuthUrlMatchesRequestHost": true`.

### B. Setting Otomatis 2-Arah Master Vault (Cukup Isi 1x, Terpakai di Semua Lingkungan)
Agar Anda **tidak perlu memasukkan ulang 22 key berulang-ulang** saat berpindah antara Vercel, AI Studio, atau VPS baru:
1. Login sebagai **Master Admin** -> buka menu **API, Secret & Diagnostik**.
2. Simpan seluruh 22 API key di panel tersebut (otomatis terenkripsi AES-256-GCM dan disimpan di tabel `PlatformEnvSecret` Neon PostgreSQL).
3. Di server/lingkungan baru (misal AI Studio atau VPS Biznet Gio), Anda cukup mengisi **`DATABASE_URL`** saja -> saat boot, server **otomatis menarik dan memuat** seluruh key dari Brankas Neon ke `process.env` (kecuali variabel spesifik host seperti `BETTER_AUTH_URL`).
4. Gunakan tombol **Salin / Unduh Template `.env`** di menu **API, Secret & Diagnostik** untuk mencadangkan konfigurasi secara aman di penyimpanan pribadi Anda.

### C. Pemasangan Webhook DOKU QRIS (Wajib Agar Pembayaran Otomatis Lunas)
1. Masuk ke [dashboard.doku.com](https://dashboard.doku.com) pada mode yang sama (`Sandbox` / `Production`).
2. Buka **Configuration -> Notification URL** (atau **Settings -> Webhook**).
3. Tempel URL berikut:
   `https://DOMAIN-ANDA/api/webhooks/payment/doku/master`
4. Simpan. Setiap pembayaran langganan SaaS maupun QRIS kasir Master akan diverifikasi signature HMAC-SHA256 secara otomatis oleh server.

### D. Setting Google Cloud OAuth 2.0 (Login Google 1-Klik)
1. Buka [console.cloud.google.com/apis/credentials](https://console.cloud.google.com/apis/credentials).
2. Atur **OAuth consent screen** (User Type: External, tambahkan email tester jika masih mode Testing, atau klik *Publish App* untuk produksi).
3. Klik **Create Credentials -> OAuth client ID -> Web application**.
4. Tambahkan pada **Authorized redirect URIs**:
   `https://DOMAIN-ANDA/api/auth/callback/google`
5. Simpan `GOOGLE_CLIENT_ID` dan `GOOGLE_CLIENT_SECRET` di Vercel / Master Vault -> Redeploy.

### E. Build Otomatis Android APK & Play Store AAB (Via GitHub Actions)
Proyek ini sudah dilengkapi workflow `.github/workflows/android-playstore-aab.yml` dan konfigurasi `capacitor.config.json`:
1. Di repositori GitHub Anda, buka **Settings -> Secrets and variables -> Actions** lalu tambahkan:
   - `VITE_API_BASE_URL` = `https://DOMAIN-VERCEL-ANDA` (tanpa `/` akhir)
   - `ANDROID_KEYSTORE_BASE64` = file `.jks` signing key dalam bentuk base64 (untuk rilis Play Store AAB)
   - `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`
2. Buka tab **Actions** di GitHub -> pilih workflow **Build Android APK & Play Store AAB** -> klik **Run workflow**.
3. Setelah selesai (~4-6 menit), unduh artefak **`app-release.aab`** (siap unggah ke Google Play Console) dan **`app-release.apk`** (siap pasang langsung di perangkat Android).

### F. Cara Mengecek Status Environment Variables & Koneksi SSE/Upstash di Vercel
1. **Wajib Redeploy setelah isi Env di Vercel**: Setelah menambah atau mengubah variabel di **Vercel -> Settings -> Environment Variables**, tekan **Deployments -> Redeploy** agar server membaca nilai terbaru.
2. **Gunakan Menu Khusus di Konsol Master Admin (`Cek Status Env & SSE`)**:
   - Buka **Konsol Master Admin -> Sistem & Cloud -> `Cek Status Env & SSE`**.
   - Klik **Cek Cepat (Tanpa Bangunkan DB)** untuk memeriksa pembacaan seluruh 22 variabel, melakukan ping langsung ke Upstash Redis (`PONG` + latensi ms), dan menguji sambungan `EventSource` SSE langsung dari browser — semuanya dengan **0 query ke Neon DB**.
   - Gunakan tombol **Cek Lengkap (+ Ping Neon DB)** hanya saat ingin menguji sambungan SQL database Neon secara langsung.
3. **Verifikasi Cepat Langsung via URL Browser**:
   - Buka `https://DOMAIN-ANDA/api/realtime/events?channel=display:cek-koneksi` -> pastikan muncul `"upstashEnabled":true`.
   - Buka `https://DOMAIN-ANDA/api/auth/diagnostics` -> pastikan domain cocok (`betterAuthUrlMatchesRequestHost: true`) dan daftar `hints` kosong.
4. **Tes Nyata 2 Perangkat**:
   - Buka **Kasir** di perangkat A dan **Layar Pelanggan / Dapur** di perangkat B, lalu tambahkan 1 item. Layar B akan langsung berubah dalam 1–2 detik, di **Upstash Console** muncul perintah `RPUSH`/`LRANGE`, sementara compute **Neon Console** tetap dapat tidur (*Idle/Suspended*).

---

## 6. Integrasi Google Apps Script (Backup Otomatis ke Google Sheets & Drive)

KasirAkun UMKM menyediakan skrip siap pakai di **`/docs/GOOGLE_APPS_SCRIPT_BACKUP.gs`** (juga tersedia untuk disalin langsung di **Master Admin -> Dokumentasi & Panduan -> tab Google Apps Script**).

### Manfaat Integrasi Google Apps Script
1. **Import Otomatis Backup JSON ke Google Sheets**: Membaca file backup `.json` KasirAkun terbaru dari folder Google Drive (`KasirAkun-Backups`) lalu otomatis mengisi 5 tab spreadsheet terstruktur:
   - `Ringkasan_Omzet` (Omzet, HPP, Laba Kotor, Total Transaksi, Status Pajak)
   - `Transaksi_POS` (Daftar invoice, metode bayar, subtotal, pajak, grand total)
   - `Stok_Produk` (SKU, barcode, harga jual, HPP, sisa stok)
   - `Jurnal_Akuntansi` (Tanggal, referensi, akun, debit, kredit)
   - `Pajak_PP20_2026` (Akumulasi omzet vs ambang bebas pajak WP OP Rp500 juta/tahun)
2. **Penjadwalan Otomatis Harian (00:30 WITA)**: Jalankan fungsi `pasangTriggerHarian0030Wita()` 1 kali agar Google Apps Script menarik backup terbaru tiap malam pukul 00:30 WITA (`Asia/Makassar`) otomatis.
3. **Webhook Opsional `doPost(e)`**: Dapat di-deploy sebagai Web App (dilindungi `SHARED_SECRET`) untuk menerima kiriman backup JSON langsung ke Google Drive + langsung memperbarui Google Sheets.

### Langkah Pemasangan Google Apps Script (3 Menit)
1. Buka [sheets.google.com](https://sheets.google.com) -> buat Spreadsheet baru bernama **`Arsip KasirAkun UMKM`**.
2. Klik menu **Extensions -> Apps Script**.
3. Hapus isi default lalu tempel seluruh kode dari file `/docs/GOOGLE_APPS_SCRIPT_BACKUP.gs`.
4. Klik tombol **Save**, pilih fungsi **`pasangTriggerHarian0030Wita`**, lalu klik **Run** dan berikan izin akses Google Drive & Sheets.
5. Buat folder di Google Drive Anda bernama **`KasirAkun-Backups`** lalu simpan file ekspor `.json` KasirAkun ke folder tersebut (atau gunakan URL Web App `doPost` bila ingin kirim otomatis via webhook).

---

## 7. Laporan Audit & Simulasi Menyeluruh (Web, PWA, APK, AAB & Semua Tipe Akun)

### Ringkasan Hasil Pengujian Terverifikasi
- **Unit Test & Integrasi**: Seluruh suite pengujian lolos 100% (mencakup realisme 22 UMKM, akuntansi double-entry, pajak DJP 2026, idempotensi offline queue, scheduler Mode Hemat Neon, Delta+Gzip & Base64 Envelope, realtime bus SSE/Upstash, RBAC, dan mobile fetch bridge).
- **Simulasi HTTP Live (Serverless Isolation)**:
  - `GET /api/ping` -> `200 OK` (0 query Neon).
  - `POST /api/auth/master-login` -> `200 OK`.
  - `POST /api/subscriptions/checkout` (`PRO` + `ADDON_RESTO_QR_KDS` + `ADDON_LANDING_PAGE`) -> `201 Created`, PPN 11% efektif akurat 4 desimal (`229770.0000`).
  - `POST /api/auth/register-onboarded` tanpa pembayaran terverifikasi -> `402 Payment Required` (server-side payment gate bekerja ketat).
  - `POST /api/auth/demo-instant` (Web) & `POST /api/auth/demo-register` (Android APK/AAB 7 Hari Trial) -> `200 OK` / `201 Created`.
  - `POST /api/pos/offline-sync` dikirim 2x dengan `clientTxId` sama & `deferPostgresWrite: true` -> Kiriman ke-1 `synced(1)`, kiriman ke-2 `duplicate(1)` (100% idempoten, tidak ada transaksi ganda).
  - `POST /api/db/workspace/:id/delta` dengan Gzip & Android `__gzipBase64` -> `200 OK` (kompresi 72%–82%).

### 4 Bug & Celah yang Ditemukan Saat Audit dan Langsung Diperbaiki
1. **[KRITIKAL — Android APK/AAB] Korupsi Payload Biner Gzip di `CapacitorHttp`**:
   - *Temuan*: Plugin native `CapacitorHttp` pada Android merusak `Uint8Array` biner yang dikirim dengan `Content-Encoding: gzip`, menyebabkan backup harian Android ke Neon berisiko gagal HTTP 400.
   - *Perbaikan*: Ditambahkan mode transport `base64_envelope` (`{"__gzipBase64":"..."}`) pada `workspace-delta-sync.ts`, dekoder otomatis di `server.ts`, deteksi otomatis platform native di `AppContext.tsx`, serta retry otomatis JSON polos bila kompresi ditolak.
2. **[MENENGAH — Vertikal `MANUFAKTUR_KECIL`] Resep BOM Kosong di Data Demo**:
   - *Temuan*: Konveksi & Butik Jahit Nusantara menampilkan menu Formula Bahan & HPP serta memiliki 3 bahan baku, namun memiliki `0` resep BOM bawaan.
   - *Perbaikan*: Ditambahkan 5 resep BOM akurat (Kemeja Linen, Seragam PDH, Meja Kerja Jati) pada `demoSeedsVerticals.ts`.
3. **[MENENGAH — Sinkronisasi Metadata Paket Pelanggan Demo]**:
   - *Temuan*: 4 akun demo inti tidak menyertakan field eksplisit `subscriptionPlan` di objek pelanggan.
   - *Perbaikan*: Dilengkapi di `seedData.ts` sehingga metadata akun pelanggan dan workspace sinkron 100% pada seluruh 22 vertikal.
4. **[DOKUMENTASI] Drift Panduan Deploy Lama**:
   - *Temuan*: `DEPLOY_VERCEL_NEON.md` masih merujuk Midtrans & 16 variabel lama.
   - *Perbaikan*: Diperbarui total ke katalog 22 variabel (DOKU QRIS, Upstash Redis REST, Cloudflare Turnstile, `MASTER_ADMIN_GOOGLE_EMAIL`) serta dilengkapi dokumen master ini dan panel dokumentasi di Konsol Master Admin.
5. **[OPTIMASI LANJUTAN — Jadwal 00:00 WITA, Susul Offline & UX Mobile]**:
   - *Perbaikan*: Penjadwal backup dikunci ke zona waktu **WITA (`Asia/Makassar`, UTC+8) pukul 00:00** (dengan opsi ubah jam/zona & tombol **Backup Sekarang**), algoritma `mostRecentSlotMs` mencegah *false wakeup* pada hari pertama, susul otomatis saat login/online/background kini memeriksa seluruh 3 antrean IndexedDB, serta indikator status offline pada layar mobile/APK diposisikan di atas bottom navigation bar agar tidak saling menutupi.
6. **[UPGRADE UI/UX MODERN, DECLUTTER & KONTROL PER-USER MASTER ADMIN]**:
   - *Perbaikan*: Menambahkan POS Mobile Bottom Sheet + Quick Cash 1-ketuk, Haptic Feedback + Pull-to-Refresh, Mode Malam (Dark Mode) untuk Kasir & KDS, Quick Unlock PIN (4–6 digit) + Biometrik ganti shift, 1-klik **Tutup Shift & Backup** pada `DailyClosingModal`, penyederhanaan teks/notifikasi di seluruh Web & APK/AAB, serta kontrol pengaturan backup & preferensi kasir per-user di **Master Admin -> Pelanggan & Pengaturan Per User (Bagian 3c)**.
7. **[ALUR DAFTAR-DULU COBA DEMO 7 HARI, CEK DUPLIKAT & BYPASS MASTER ADMIN]**:
   - *Perbaikan*: Menu **Coba Demo** (`/demo` Web & Android APK/AAB) kini mewajibkan pendaftaran akun demo terlebih dahulu melalui **Google** atau **Username + Email + Kata Sandi** lengkap dengan pengecekan ketersediaan akun real-time (`POST /api/auth/check-availability`). Setelah terdaftar, pengguna memilih **Pakai Akun Demo Siap Pakai** atau **Buat Usaha Sendiri (0 Dummy)** untuk masa trial 7 hari. Akun disimpan permanen di database (`tenantDb` + Neon PostgreSQL) agar dapat login kembali via Google/Username dan mendukung **Lupa Kata Sandi** (`/login?forgot=1`), lalu otomatis diarahkan ke pembelian paket saat 7 hari berakhir. Pembuat aplikasi (**Master Admin**) tetap dapat masuk langsung dan membuka semua 22 demo tanpa daftar melalui **Master Admin -> Kontrol Demo** maupun halaman `/demo`, sekaligus memantau, memperpanjang (`+7 Hari`), atau masuk ke akun demo terdaftar.
8. **[FASE 8 — LOGIN OTP & QR, KATALOG CSV OPENFOODFACTS, LOG 7 HARI, PEMISAHAN MENU UMKM, ATURAN SEWA & MENU CEK ENV/SSE]**:
   - **Metode Login Anti-Bentrok**: Menambahkan **Kode Masuk 1x Pakai (OTP 6 angka)** (berlaku 5 menit, maks 5 percobaan) dan **QR / Kode Pairing Lintas Perangkat** (6 karakter, berlaku 3 menit, disetujui dari perangkat yang sudah login), melengkapi Google OAuth dan Sidik Jari/Passkey.
   - **Katalog Pusat Nullable Barcode & Sinkronisasi CSV OpenFoodFacts**: Menyelaraskan kolom `barcode` dan field opsional agar `nullable` (`IS NULLABLE = YES`), menyempurnakan parser CSV untuk ekspor OpenFoodFacts multibahasa (`product_name_id`/`_en`/`_fr`, 1.061 kolom TSV), mengelompokkan **9.203 produk lengkap** ke **13 kategori UMKM Indonesia** (total **10.569** produk terindeks), serta memisahkan **420 produk hanya-barcode** untuk pengayaan otomatis lewat pencarian Web/Google.
   - **Log Aktivitas Menyeluruh & Backup Retensi 7 Hari**: Menambahkan pencatatan aktivitas user, aksi Master Admin, percobaan login (berhasil/gagal), dan error sistem dengan backup otomatis ke DB + penghapusan otomatis >7 hari, filter per akun/peran/kategori/status, ekspor CSV/JSON, serta arsip ke Neon Object Storage.
   - **Notifikasi Error di Dalam Modal & Penghitung Batas Karakter**: Pesan kesalahan formulir modal tampil langsung di bagian atas modal (sticky) dan kolom input seluruh modul menampilkan penghitung sisa huruf serta batas min/maks.
   - **Pemisahan Menu & Sub-Menu Fungsional UMKM Khusus + Aturan Seragam Sewa/Booking**: Seluruh 20+ UMKM khusus (kecuali Warung Sembako & Toko Retail yang tetap dipertahankan) kini memiliki menu induk dan sub-menu fungsional yang bersih; pada seluruh UMKM sewa-menyewa & booking, **Deposit** dan **Denda Keterlambatan** bersifat opsional, serta formulir **Catat Bayar** seragam dengan **Buat Tagihan** dan dibedakan lewat warna tombol & status (Merah = Telat, Kuning = Jatuh Tempo/H-3, Hijau = Lebih Awal/Normal).
   - **Isolasi Template Demo Bawaan**: Memperbaiki `/api/auth/demo-instant` agar perpindahan vertikal demo tidak menimpa template demo bawaan (`cust-kost-griya`, dll.).
   - **Menu Cek Status Env & SSE Live**: Menambahkan menu khusus **`Cek Status Env & SSE`** di Konsol Master Admin (`POST /api/master/env-secrets/verify-live`) untuk memeriksa pembacaan 22 variabel Vercel, ping langsung Upstash Redis (`PONG`), dan uji live jalur `EventSource` SSE dengan **0 query ke Neon DB** (disertai opsi ping SQL Neon terpisah dan panduan 3 langkah pengecekan mandiri).
9. **[FASE 9 — HANDOFF WEB->APK/PWA TERKUNCI, SINGLE-DEVICE SESSION GUARD, VALIDASI DEMO & LIFETIME MAINTENANCE EKSKLUSIF]**:
   - **Alur Login Web -> Pilihan Pindah ke APK/PWA Tanpa Login Ulang**: Memperbaiki `manifest` (`start_url: /?source=pwa`, `launch_handler`) dan menambahkan modal pasca-login `PostLoginAppHandoffModal` + rute `/app-handoff?token=...` (`POST /api/auth/handoff/create` & `/exchange`). Setelah login di Web, pengguna dapat memilih **Tetap di Browser Web** atau **Buka di Aplikasi** (memprioritaskan APK Android `id.kasirakun.umkm` via Android Intent dengan fallback otomatis ke PWA terpasang) sambil langsung mengunci akun yang sama tanpa login ulang.
   - **Penyederhanaan Metode Login & Perlindungan 1 Perangkat Aktif**: Menghapus metode **Kode 1x Pakai (OTP)** dan **QR Perangkat** dari halaman Login & Kelola Akun (hanya menyisakan **Username/Email & Sandi**, **Google**, dan **Sidik Jari/Passkey**). Menambahkan `SingleSessionGuardStore` + `SessionRevokedGuard` (via SSE zero-DB): saat akun yang sama mencoba login di perangkat baru, muncul dialog pilihan **Tetap Aktif di Perangkat Sebelumnya** atau **Pindah ke Perangkat Ini** (otomatis mengeluarkan perangkat lama secara real-time).
   - **Validasi Ketat Pendaftaran & Penguncian Akun Demo**: Memperkuat validasi pendaftaran akun demo (keunikan email, username, dan nomor WhatsApp 10–15 digit, memblokir nomor WA/email yang masa demonya sudah habis), mengunci penyimpanan server saat masa demo berakhir (`402 DEMO_EXPIRED`), dan menampilkan paywall langsung menuju pembelian paket.
   - **Lifetime Eksklusif Master Admin & Menu Layanan Maintenance (20rb / 100rb / 175rb)**: Menghapus pilihan paket **Lifetime** dari Landing Page, Onboarding, Paket & Fitur, dan Trial Banner serta memblokirnya pada checkout publik. Hanya Master Admin yang dapat mengaktifkan status Lifetime lewat tab **`Lifetime & Maintenance`**. Akun berstatus Lifetime otomatis mendapatkan menu eksklusif **`Layanan Maintenance`** dengan pilihan **Bulanan Rp20.000**, **Per Semester Rp100.000**, dan **Per Tahun Rp175.000** (konsultasi, backup bulanan, pembaruan berkala, cek kesehatan data, serta permintaan & penggunaan **menu kustom unik yang terisolasi per akun Lifetime**).
