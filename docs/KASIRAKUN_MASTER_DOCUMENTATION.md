# Dokumentasi Master Lengkap — KasirAkun UMKM

Dokumen ini merupakan panduan resmi dan arsip lengkap **KasirAkun UMKM** untuk pemilik platform (**Master Admin**) maupun pengembang yang tersimpan langsung di repositori GitHub (`/docs/KASIRAKUN_MASTER_DOCUMENTATION.md`) sekaligus dapat dibaca, disalin, dan diunduh langsung dari **Konsol Master Admin -> Dokumentasi & Panduan**.

---

## Daftar Isi

1. [Master Prompt Lengkap (Dari Awal Hingga Akhir Program Dibuat)](#1-master-prompt-lengkap-dari-awal-hingga-akhir-program-dibuat)
2. [Arsitektur Teknologi & Matriks 25 Jenis UMKM](#2-arsitektur-teknologi--matriks-25-jenis-umkm)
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

[FASE 2 — 25 VERTIKAL UMKM, POS TIMBANG 3-MODE, MIX BARCODE FROZEN FOOD & PROMO TERBATAS, QR MEJA, KDS & OPERASIONAL KHUSUS]
Dukung 25 jenis usaha UMKM Indonesia secara native dalam registry terpadu (`ACTIVE_VERTICAL_DEFINITIONS`), termasuk dukungan penuh 3 alur kerja penimbangan Toko Buah & Sayuran (stiker timbangan barcode EAN-13 prefiks 20/22/28/29, timbang tradisional di kasir, serta barcode rak + timbang di kasir), alur campuran barcode pabrik & repack/homemade tanpa barcode untuk Toko Frozen Food, serta modul mandiri **Promo & Diskon** berbasis produk tertentu & jangka waktu terbatas yang aktif di semua paket (`LITE`, `BASIC`, `PRO`, `EXPERT`):
1. Warung Sembako / Kelontong (Barcode + Harga Grosir/Eceran + Hutang Pelanggan)
2. Toko Buah & Sayuran Segar (3 Mode Timbang: Stiker Timbangan Barcode EAN-13, Timbang Tradisional di Kasir, Barcode Rak + Timbang Kasir; Cetak Label Rak & Stiker; Bebas PPN; Promo Harian)
3. Toko Frozen Food & Daging Beku (Campuran Barcode Pabrik untuk Nugget/Sosis/Saos & Tanpa Barcode/Timbang Curah untuk Dimsum/Daging Repack Mandiri; Promo Terbatas)
4. Toko Dupa & Alat Persembahyangan (Non-Barcode per Kategori, Paket Hari Raya Purnama/Tilem/Galungan, Promo Terbatas)
5. Toko Retail / Minimarket (Multi-varian, Barcode, Master Katalog Global)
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
- Jurnal ganda permanen (immutable double-entry `SUM(debit) === SUM(credit)`) otomatis tercatat pada setiap penjualan POS, HPP/COGS, pembelian stok/kulakan (Dr `1105` Persediaan, Cr `1101` Kas / `1102` Bank / `2101` Utang Usaha — terrekonsiliasi otomatis ke Neraca, Arus Kas `Pembelian Stok, Kulakan & Utang`, dan Riwayat Pembelian `IN_PURCHASE`), biaya operasional, penyusutan aset, pembayaran utang/piutang, dan penyesuaian stok.
- Laporan keuangan lengkap: Jurnal Umum, Buku Besar, Neraca Saldo, Laba Rugi, Neraca (Balance Sheet), dan Arus Kas.
- Kepatuhan Pajak Indonesia 2026:
  * Tracker Omzet Bebas Pajak WP OP UMKM Rp500 juta/tahun (PP 20/2026 & PP 55/2022) + tarif PPh Final 0,5% setelah melewati ambang batas.
  * PB1 Pajak Restoran (default 10%, dapat disesuaikan per daerah dari Master Admin).
  * PPN 11% Efektif menggunakan skema DPP Nilai Lain 11/12 x 12% untuk PKP.
  * Pemotongan PPh Jasa / Freelance (Pasal 21 / 56).

[FASE 4 — PENYEDERHANAAN 2 PAKET SAAS (BASIC & PRO), ADD-ON MODULAR, QRIS INSTAN & WHATSAPP FONNTE]
- Model harga disederhanakan menjadi 2 paket inti yang mudah dipahami (`BASIC` Rp49.000/bln atau Rp490.000/thn · maks 2 pegawai termasuk pemilik; `PRO` Rp99.000/bln atau Rp990.000/thn · maks 4 pegawai termasuk pemilik).
- Fitur yang semula terpisah kini **termasuk di semua paket (`BASIC` & `PRO`)**: Cetak Struk (58mm/80mm + PDF/WA), Simulasi Harga Jual, Promo & Pelanggan, serta Pajak UMKM Sederhana (PP 20/2026 Rp500jt & 0,5%).
- Fitur tambahan eksklusif **Paket Pro** (juga bisa dibeli terpisah sebagai Add-On bagi pengguna Basic): **Perhitungan Stok Opname**, **Sistem Pergudangan Pro** (Sisa Stok Gudang, Stok di Rak, Stok Opname, dan klasifikasi **FMI, SMI, DMI**), **Perhitungan Pajak Pro** (PPN 11% DPP Nilai Lain, PB1/PBJT, PPh, Coretax), dan **Perhitungan Pembukuan Pro** (SAK EMKM lengkap: Neraca, Arus Kas, Buku Besar, Jurnal, Aset & Penyusutan).
- Sisa modul menjadi **Add-On Modular**: Tambah Gudang (`ADDON_EXTRA_WAREHOUSE`), Tambah Cabang (`ADDON_EXTRA_BRANCH`), Tambah Landing Page (`ADDON_LANDING_PAGE`), Tambah Pegawai (`ADDON_EXTRA_STAFF`), Tambah QR Meja & Dapur (`ADDON_RESTO_QR_KDS`), serta QRIS Dinamis DOKU & WhatsApp Otomatis opsional.
- Kasir mendukung **Bayar Tunai** dan **QRIS Instan** (QRIS Statis milik merchant dengan verifikasi manual kasir sebelum transaksi disahkan & dijurnal ke akun Bank `1102`) saat QRIS Dinamis DOKU tidak aktif.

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

[FASE 14 — KELANCARAN KASIR HARIAN, STRUK BLUETOOTH THERMAL & KENDALI PEMILIK]
- Pembayaran Campur (Split Payment Tunai + QRIS Instan dalam 1 struk), Tahan Nota Sementara (Hold/Resume Cart), Struk Kustom dengan logo toko & catatan footer WhatsApp, serta cetak struk langsung via Bluetooth Thermal 58mm/80mm (Web Bluetooth & Android).
- Kendali pemilik usaha di Ringkasan & Stok: deteksi barang mendekati kedaluwarsa, pemantauan margin produk terendah, peringatan anomali kasir (diskon/retur tidak wajar), dan target omzet harian/bulanan dengan progres otomatis.

[FASE 15 — STANDAR POS RETAIL MODERN, KARTU STOK, MATRIKS VARIAN, ANALITIK, IMPOR EXCEL, MARKETPLACE & ANDROID 12+ BLUETOOTH]
- Kartu Stok Kronologis (`/inventory` tab Kartu Stok) lengkap dengan filter produk/rentang tanggal, saldo berjalan (Masuk/Keluar/Sisa), dan ekspor Excel (.xls) & PDF.
- Metode bayar kasir diperluas: Tunai, QRIS Instan/Dinamis, Pembayaran Campur, **Kartu Debit/Kredit (EDC)**, dan **Transfer Bank** (dengan nomor referensi/approval dan jurnal otomatis ke Bank `1102`), ditambah **Mode Layar Penuh (Fullscreen POS)** dan **Pintasan Keyboard Kasir** (`F2` cari/scan, `F4` tahan nota, `F8` bayar, `Esc` tutup).
- Katalog & Stok modern: **Matriks Varian Produk** (misal Ukuran x Warna dengan SKU, harga, dan stok per kombinasi), **Impor Produk dari Excel (`.xlsx`/`.xls`)** lengkap template siap unduh, **Ubah Harga Massal** (persentase/nominal), dan **Tambah Stok Cepat (+1/+5/+10)** langsung 1-klik di tabel Katalog.
- **Analitik Penjualan & Prediksi Stok** (`/analytics` / Ringkasan): jam tersibuk (heatmap per jam), Top 10 produk terlaris & margin tertinggi, perbandingan omzet minggu/bulan lalu, dan prediksi estimasi hari habis stok otomatis.
- **Pencatatan Penjualan Marketplace/Online** (Shopee, Tokopedia, TikTok Shop, GoFood/GrabFood) termasuk potongan komisi platform yang langsung dijurnal rapi ke Beban Komisi Marketplace (`6107`) & Kas/Bank.
- **Biaya Rutin Bulanan 1-Klik** (sewa, listrik, internet, gaji) dan **Kunci Periode Akuntansi Bulanan** (`closedAccountingPeriods`) untuk mencegah perubahan jurnal/transaksi bulan yang sudah ditutup buku.
- Penyederhanaan otomatis usaha 1 lokasi (menyembunyikan pemilih cabang/gudang kosong), seluruh field baru terangkum otomatis dalam snapshot `Tenant.settings` JSONB pada **Mode Hemat Database Neon (`DAILY_SCHEDULED`, 00:00 WITA)** tanpa query tambahan, serta pembaruan workflow Android APK/AAB dengan izin **Bluetooth Thermal Android 12+** (`BLUETOOTH_CONNECT`, `BLUETOOTH_SCAN` `neverForLocation`, legacy `maxSdkVersion="30"`, dan hardware feature `required="false"`).

[FASE 16 — LIVE DELTA MULTI-PERANGKAT ZERO-NEON (TRANSAKSI + LAPORAN + STOK), CATCH-UP HARIAN 26 JAM, ADAPTIVE UPSTASH POLLER & INDIKATOR STATUS KONEKSI]
- Sinkronisasi Live Delta (`WORKSPACE_LIVE_DELTA` lewat SSE + Upstash Redis REST, 0 query Neon DB): transaksi POS, pelunasan open bill/QR, biaya operasional, retur penjualan, void nota, dan penyesuaian/restock stok langsung memperbarui daftar transaksi, sisa stok, Kartu Stok, Laba Rugi, Neraca, Arus Kas, dan Kitchen (KDS) di seluruh perangkat lintas jaringan (Owner, Kasir 1, Pegawai Konfirmasi, Kitchen) secara realtime.
- Dukungan 1 Perangkat & Owner Ikut Transaksi (`originDeviceId`): setiap perangkat memiliki ID unik; perangkat pembuat transaksi menyimpan ke antrean backup lokalnya lalu menyiarkan delta, sedangkan perangkat penerima memperbarui tampilan tanpa menggandakan antrean backup.
- Catch-Up Harian 26 Jam (`GET /api/realtime/daily-catchup` di Upstash Redis, 0 query Neon): jika HP Owner atau Kitchen baru dibuka sore hari / habis mati sinyal, seluruh delta transaksi, stok, dan jurnal sejak pagi otomatis tertarik lengkap saat tersambung kembali (termasuk Android APK/AAB via `resolveMobileRealtimeUrl` dan Capacitor `appStateChange`).
- Optimasi Kuota Upstash Redis (Shared Per-Channel Adaptive Poller): menggabungkan polling per channel (4 perangkat = 1 poller), melambat otomatis saat sepi (`2,5 dtk` aktif -> `6 dtk` hangat -> `15 dtk` sepi; `25 dtk` untuk channel `user:`), menghemat 80-90% perintah Redis untuk skala 50+ UMKM.
- Indikator Status Koneksi & Live Sync di Navbar (`ConnectionSyncBadge`): menampilkan secara jelas status **`Hemat DB · Live`** (tombol biru), **`Hemat DB · 1 Perangkat`** (biru, Ably tidur), **`Hemat DB · Menyambung`**, **`Offline · Lokal`**, atau **`Real-Time · Live`** (hijau) lengkap dengan popover detail mode DB, status Ably/SSE, perangkat online, antrean lokal, tombol **Tarik Live** (0 query Neon), dan tombol **Backup DB**.

[FASE 17 — MIGRASI KE ABLY FREE PUSH (6 JUTA PESAN/BLN & 200 KONEKSI), ATURAN AKTIVASI OTOMATIS >= 2 PERANGKAT & MONITOR ABLY MASTER ADMIN]
- Jalur Realtime Utama Ably Push (`src/server/ably-realtime.ts` + `ABLY_API_KEY`): menggantikan polling Upstash dengan Ably Push SSE langsung (`https://main.realtime.ably.net/sse`) menggunakan HS256 Ably JWT berumur 50 menit (hak baca `subscribe` khusus `kasirakun:tenant:<tenantId>`, kunci `ABLY_API_KEY` tetap 100% di server). Fallback otomatis ke SSE Server Langsung jika `ABLY_API_KEY` belum diisi.
- Smart 2-Device Activation Gate (`POST /api/realtime/presence`): Ably otomatis **tidur** (0 koneksi & 0 pesan Ably) bila UMKM hanya membuka 1 perangkat (data aman di lokal + backup harian), dan otomatis **aktif** begitu minimal 2 perangkat online dengan `tenantId` yang sama (misal Kasir + HP Owner atau Kasir + Dapur).
- Menu Master Admin **Monitor Ably & Perangkat** (`RealtimeAblyMonitorPanel` + `GET/PATCH/POST /api/master/realtime-monitor*`): memantau konektivitas Ably live, sisa kuota 6.000.000 pesan/bulan & puncak 200 koneksi dari Ably `/stats` API, total perangkat online per UMKM, jumlah slot koneksi yang dihemat oleh mode 1 perangkat, pengatur aturan minimal perangkat (2–5), serta panduan setup Ably Free 5 langkah.

[FASE 18 — KEPATUHAN ABLY MAU (`clientType=server`), REALTIME PUBLIK 100% ABLY, OUTBOX PERSISTEN ANTI-PUTUS & PERSISTENSI URL/TAB ANTI-RESET SAAT REFRESH]
- Kepatuhan Ably MAU Pricing & Diagnostik API Key (`src/server/ably-realtime.ts`): seluruh panggilan REST server (`publish`, `history`, `/stats` bulanan/menitan, dan health probe) otomatis menyertakan `?clientType=server` dan header `X-Ably-Version: 1.2` sehingga kompatibel dengan akun Ably MAU terbaru (bebas error `HTTP 401 · kode 40169` dan tidak ikut dihitung kuota MAU), sementara setiap JWT SSE perangkat menyematkan `x-ably-clientId` unik.
- Jalur Realtime Publik 100% Ably (`GET /api/realtime/public-token`): Layar Pelanggan (`/customer-display/:branchId`) dan status pesanan QR Meja (`/order/.../status/...`) kini otomatis memakai Ably Push read-only (`display:*` dan `order:*`, menolak `tenant:*` & `user:*` dengan `403`), sehingga seluruh layar kasir, owner, dapur, pelanggan, dan tamu QR berjalan dengan 0 query Neon DB.
- Antrean Kirim Ulang Persisten (*Realtime Outbox Queue*, `src/lib/realtime/realtime-outbox.ts`): bila koneksi internet putus sesaat atau >5 menit, maupun kasir menutup tab browser/PWA/aplikasi Android APK/AAB tepat saat kirim pesan live, delta transaksi tersimpan sinkron di disk lokal (TTL 24 jam, maks 120 pesan, tanpa menyimpan token rahasia) dan dikirim ulang berurutan (FIFO) otomatis saat internet kembali atau aplikasi dibuka lagi.
- Persistensi URL & Sub-Tab Anti-Reset Saat Refresh (`src/lib/navigation/url-tab-sync.ts`): seluruh 18 menu Konsol Master Admin (`/master?tab=...`, termasuk `?tab=env-secrets`, `?tab=ably-realtime`, `?tab=docs-guide&doc=...`) serta seluruh sub-tab modul UMKM untuk ke-25 jenis usaha (`/accounting?tab=...`, `/settings?tab=...&sub=...`, `/contracts?tab=...`, `/staff?tab=...`, `/hr/attendance?tab=...`, `/hr/payroll?tab=...`, `/promo-crm?tab=...`, `/opname?tab=...`, `/catalog/taxonomy?tab=...`, `/settings/landing-page?tab=...`, `/kost/:section`, `/agro/:section`, `/operations/:section`) tersinkron ke URL dan tetap bertahan pada halaman serta tab yang sama saat browser atau aplikasi di-refresh.
```

---

## 2. Arsitektur Teknologi & Matriks 25 Jenis UMKM

### Stack Teknologi
| Lapisan | Teknologi Utama | Peran |
|---|---|---|
| Frontend SPA & PWA | React 19, Vite, TypeScript, Tailwind CSS v4, `vite-plugin-pwa`, `lucide-react` | Antarmuka Web & PWA Offline-capable |
| Mobile Android | Capacitor (`capacitor.config.json`), `CapacitorHttp`, Native Biometric Bridge, GitHub Actions AAB | Aplikasi Android APK & Google Play Store AAB |
| Backend API | Express (`server.ts`) dibungkus Vercel Serverless (`api/index.ts`) | REST API, SSE Realtime, Webhook DOKU, Auth, Sync |
| Database Utama | Neon PostgreSQL + Prisma ORM (`@prisma/adapter-pg`) | Penyimpanan multi-tenant, jurnal akuntansi, auth, vault |
| Object Storage | Neon Object Storage (S3-compatible via `@aws-sdk/client-s3`) | Foto produk, logo UMKM, bukti transfer, aset web profil (folder terisolasi per `tenantId`) |
| Autentikasi | Better Auth + Google OAuth 2.0 + HMAC Cookie + WebAuthn Passkey + Turnstile | Login Master, Owner, Staff, Demo & Biometrik |
| Realtime Zero-DB | Ably Free Push SSE (`ably-realtime.ts`) + Smart 2-Device Gate | Sinkronisasi multi-perangkat (Owner, Kasir, KDS, Layar Pelanggan, QR Meja, notif booking & stok live) tanpa membangunkan Neon; aktif otomatis saat >=2 perangkat per UMKM |
| Loker Kilat & Anti-Rebutan | Upstash Redis REST (`atomic-storefront-locks.ts`, `public-doc-store.ts`, `upstash-monitor.ts`) | Tautan nota WA 30 hari (`ka:pubdoc:*`), antrean booking 60 hari maks. 300/UMKM (`ka:pubbookings:*`), kunci slot jadwal atomik `SET NX` (`ka:slotlock:*`), dan counter stok sisa 1 atomik `DECRBY` (`ka:stock:*`) dengan 0 wakeup Neon |
| Penyimpanan Lokal | IndexedDB (`offline-store.ts`, `master-admin-catalog-cache.ts`) + Delta/Gzip Engine (`workspace-delta-sync.ts`) | Operasional offline penuh, cache Katalog Master ~9rb item (stale-while-revalidate), Mode Hemat Neon (Menu Akun Master sengaja tidak di-cache) |
| Pembayaran & Notifikasi | DOKU QRIS Dinamis + Fonnte WhatsApp Gateway | Checkout langganan, QRIS kasir, struk & tagihan WA |
| Mesin Hitung | `decimal.js` (`NUMERIC(19, 4)`) + Zod Validation | Nol kesalahan pembulatan akuntansi, promo & pajak |

### Matriks Kesesuaian 25 Jenis UMKM
Seluruh 25 vertikal sudah terverifikasi kesesuaian nama usaha, katalog produk/jasa, jenis transaksi, modul operasional, perlakuan pajak, paket rekomendasi komersial, menu mandiri **Promo & Diskon** (aktif mulai paket `LITE`/`BASIC` untuk promo barang tertentu berjangka waktu terbatas), dan add-on yang disarankan:

| No | Kode Vertikal | Nama Usaha Demo | Modul Khusus / Route | Paket Rekomendasi | Add-On Rekomendasi Utama |
|---:|---|---|---|---|---|
| 1 | `WARUNG_SEMBAKO` | Warung Makmur Jaya | POS Barcode + Harga Grosir + Promo Terbatas + Hutang | `LITE` | QRIS Dinamis, WA Fonnte |
| 2 | `TOKO_BUAH_SAYUR` | Toko Buah & Sayur Segar Harmoni | POS 3 Mode Timbang (Stiker Barcode EAN-13, Timbang Kasir, Barcode Rak) + Cetak Label + Promo Terbatas | `LITE` | QRIS Dinamis, WA Fonnte |
| 3 | `TOKO_FROZEN_FOOD` | Berkah Frozen Food & Daging Segar | POS Campuran Barcode Pabrik + Tanpa Barcode / Timbang Curah + Cetak Label + Promo Terbatas | `LITE` | QRIS Dinamis, WA Fonnte |
| 4 | `TOKO_DUPA_SEMBAHYANG` | Toko Dupa & Sarana Sembahyang Shanti | POS Non-Barcode per Kategori + Paket Hari Raya + Promo Terbatas | `LITE` | QRIS Dinamis, WA Fonnte |
| 5 | `TOKO_RETAIL` | Toko Retail & Elektronik Maju | POS Barcode + Multi-Varian + Promo Terbatas | `BASIC` | QRIS Dinamis, Multi-Cabang |
| 5 | `TOKO_FASHION` | Butik & Fashion Nusantara | POS Varian Ukuran/Warna + Katalog + Promo Terbatas | `BASIC` | QRIS Dinamis, Web Profil UMKM |
| 6 | `TOKO_BANGUNAN` | TB Sinar Jaya Material | `/operations` (Surat Jalan Armada + Grosir + Promo) | `BASIC` | Modul Operasional, Multi-Cabang |
| 7 | `MANUFAKTUR_KECIL` | Konveksi & Butik Jahit Nusantara | `/operations` (SPK Produksi) + `/catalog/recipes` (BOM) | `PRO` | Modul Operasional, Resep & HPP |
| 8 | `PETERNAKAN_PERTANIAN` | Agro Ternak & Tani Makmur | `/agro` (Siklus Panen/Ternak & HPP) | `BASIC` | Modul Agro, Akuntansi & Pajak |
| 9 | `KEDAI_MAKAN` | Kedai Nusantara | POS F&B + PB1 10% + Promo Terbatas + Resep/HPP | `BASIC` | QR Self-Order & KDS, Resep & HPP |
| 10 | `RESTORAN` | Resto Nusantara & Grill | Denah Meja + `/qr` + `/kitchen` + Split Bill + Promo Terbatas | `PRO` | QR Self-Order & KDS, Resep & HPP |
| 11 | `BAKERY_CATERING` | Bakery & Catering Artisan Rasa | `/operations` (Pre-Order Kue/Catering) + Promo Terbatas + Resep/HPP | `BASIC` | Modul Operasional, Resep & HPP |
| 12 | `LAUNDRY` | Laundry Express Bersih Wangi | `/operations` (Antrean Cuci/Setrika/Siap Ambil) + Promo Terbatas | `LITE` | Modul Operasional, WA Fonnte |
| 13 | `CUCI_KENDARAAN` | Steam & Detailing Kilap Jaya | `/operations` (Antrean Cuci + Plat Nomor) + Promo Terbatas | `LITE` | Modul Operasional, QRIS Dinamis |
| 14 | `BARBERSHOP` | Barbershop Klimis & Cut | `/operations` (Antrean Kapster & Komisi) + Promo Terbatas | `LITE` | Modul Operasional, Payroll & Absensi |
| 15 | `SALON_KECANTIKAN` | Salon Cantik Elegan | `/operations` (Reservasi Stylist & Perawatan) + Promo Terbatas | `BASIC` | Modul Operasional, Web Profil UMKM |
| 16 | `SPA_WELLNESS` | Teduh SPA & Refleksi | `/operations` (Reservasi Terapis & Ruang Sesi) + Promo Terbatas | `BASIC` | Modul Operasional, Web Profil UMKM |
| 17 | `PET_SHOP` | PawCare Pet Shop & Grooming | `/operations` (Jadwal Grooming & Penitipan + Retail + Promo) | `BASIC` | Modul Operasional, WA Fonnte |
| 18 | `BIMBEL_KURSUS_GYM` | Cerdas Bimbel, Daycare & Gym | `/operations` (Peserta/Member, Absensi & Tagihan) | `BASIC` | Modul Operasional, WA Fonnte |
| 19 | `FREELANCE` | Studio Kreatif & Jasa Digital | Invoice Proyek + Kontrak + PPh Ps. 56 | `LITE` | Web Profil UMKM, Akuntansi & Pajak |
| 20 | `RENTAL_KENDARAAN` | Trans Rent Car & Motor | `/operations` (Armada & Kontrak Sewa) | `BASIC` | Modul Operasional, Web Profil UMKM |
| 21 | `SEWA_LAPANGAN` | Arena Sport Futsal & Badminton | `/operations` (Slot Lapangan & Jadwal + Promo) | `BASIC` | Modul Operasional, QRIS Dinamis |
| 22 | `HOMESTAY_VILLA` | Villa & Homestay Teduh | `/operations` (Unit, Check-in/out, Tarif Malam) | `PRO` | Modul Operasional, Web Profil UMKM |
| 23 | `KOST_KONTRAKAN` | Kost Eksekutif Harmoni | `/kost` (Kamar, Tagihan Bulanan, Deposit Opsional) | `BASIC` | Modul Kost, WA Fonnte |
| 24 | `SEWA_GARASI` | Garasi Aman Sentosa | `/operations` (Slot Parkir & Tagihan Bulanan) | `LITE` | Modul Operasional, WA Fonnte |

---

## 3. Konektivitas, Mode Online/Offline, Mode Hemat Neon & Backup

### Pemetaan 3-Lapis: Neon PostgreSQL vs Ably Realtime vs Upstash Redis (Arsitektur Opsi 2)
KasirAkun UMKM memisahkan beban kerja ke **3 lapis cloud + IndexedDB lokal** agar biaya tetap hemat kuota gratis dan performa tetap instan:

| Aksi / Alur Aplikasi | Neon PostgreSQL | Ably Realtime | Upstash Redis | Masa Simpan / Retensi |
|---|---|---|---|---|
| Transaksi POS kasir, stok, biaya & operasional harian | **TIDUR (0 query)** | Push delta otomatis jika >= 2 perangkat online | Tidak dipakai (fallback 26 jam bila Ably kosong) | Lokal IndexedDB -> permanen di Neon saat backup |
| Kasir <-> HP Owner <-> Dapur (KDS) <-> Layar Pembeli <-> QR Meja | **TIDUR (0 query)** | **UTAMA** (Push SSE instan, 6 juta pesan/bln) | Tidak dipakai (kecuali Ably belum diisi) | Live real-time + catch-up 26 jam |
| Tautan Nota & Laporan WhatsApp (`/dokumen/:token`, unduh PDF/Excel) | **TIDUR (0 query)** | Tidak dipakai | **UTAMA** (`ka:pubdoc:*`) + fallback token HMAC | **30 hari** otomatis (`EX 2592000`) |
| Booking Jadwal Landing Page (`/toko/:slug` — Lapangan, Rental, Salon, Resto, dll.) | **TIDUR (0 query)** saat booking | Push instan ke perangkat pemilik (`STOREFRONT_BOOKING_UPDATE`) | **UTAMA**: `ka:pubbookings:*` + kunci atomik `SET NX` (`ka:slotlock:*`) | **60 hari** & maks. **300 booking/UMKM** di Upstash; permanen di Neon saat backup |
| Beli Barang Stok Sisa 1 di Landing Page -> Otomatis *Stok Habis* | **TIDUR (0 query)** saat order | Push update stok ke pemilik (`STOREFRONT_STOCK_UPDATE`) | **UTAMA**: counter atomik `DECRBY` + rollback `INCRBY` (`ka:stock:*`) | **60 hari** di Upstash; otomatis diperbarui saat pemilik restok |
| Backup Otomatis Harian (default **00:00 WITA**, jam dapat diatur sendiri) / Backup Manual | **BANGUN (1x konsolidasi)** | Tidak dipakai | Booking terbaru di Upstash otomatis dilebur ke snapshot Neon | Permanen di Neon PostgreSQL |
| Login, Daftar, Reset Sandi & **Daftar Akun Master Admin** | **BANGUN (1x singkat)** | Single-Device Guard (keluarkan perangkat lama) | Tidak dipakai | Permanen di Neon (**Menu Akun Master tidak di-cache**) |
| Katalog Master Barang (~9.000+ item) | **BANGUN** hanya jika versi berubah | Tidak dipakai | Tidak dipakai | Cache IndexedDB *stale-while-revalidate* + `ETag` |
| Upload Foto Produk / Banner / Bukti PDF | **TIDUR (0 query)** | Tidak dipakai | Tidak dipakai | Permanen di Neon Object Storage / S3 |
| Monitor Ably & Inspektor Isi Upstash Master Admin (`/api/master/upstash-monitor`) | **TIDUR (0 query)** | Cek `/stats` kuota & perangkat aktif | `PING`, `DBSIZE`, `SCAN` aman (maks 400 key) + `TTL` | Real-time read-only tanpa membangunkan Neon |

### Batasan Sistem & Guardrails Teknis
| Lapisan / Komponen | Batasan Teknis | Penanganan & Guardrail Otomatis |
|---|---|---|
| **Neon PostgreSQL (Free)** | Kuota CU-hour terbatas; auto-suspend setelah 5 menit idle | Default Mode Hemat (`DAILY_SCHEDULED`), jam backup dapat diatur sendiri di panel notifikasi gabungan Ably + DB, rata-rata hanya ~1–2x bangun/hari (~95% lebih hemat). |
| **Ably Realtime (Free)** | 6.000.000 pesan/bulan · maks. **200 koneksi simultan** | **Smart 2-Device Gate**: UMKM dengan 1 perangkat otomatis menidurkan Ably; baru aktif saat >= 2 perangkat online (atau notif penting booking/stok landing page). |
| **Upstash Redis (Free)** | 500.000 perintah/bulan · storage **256 MB** | Semua key ber-TTL otomatis (Nota WA 30 hari, Booking/Kunci Slot/Stok Live 60 hari & maks. 300 booking/UMKM, Catch-up 26 jam) sehingga storage tidak pernah penuh. Master Admin dapat memantau isinya kapan saja di menu **Monitor Ably & Upstash**. |
| **Vercel Serverless** | Batas payload request/response **4,5 MB** | Pengiriman `POST /api/db/workspace/:id/delta` + kompresi Gzip (>82%) & transport `__gzipBase64` khusus Android CapacitorHttp. |
| **Upload Media & S3** | Foto dikompres otomatis **<= 200 KB** · PDF maks. **2 MB** | Folder terisolasi per `tenantId`; folder `receipts` & `proofs` diblokir dari akses publik; adaptor S3 standar (portabel ke MinIO/R2). |
| **Anti-Rebutan Atomik** | 2+ pelanggan menekan tombol di milidetik sama (selisih 1 ms) | Kunci jadwal `SET NX` (multi-jam dengan rollback atomik) & stok `DECRBY`/`INCRBY` memastikan maks. 1 pemenang; pembeli ke-2 langsung menerima HTTP 409 dan UI seketika menampilkan slot *Isi* atau produk *Stok Habis*. |
| **Cache Lokal & Privasi** | IndexedDB dapat terhapus bila user Clear Site Data / Incognito | Menggunakan `navigator.storage.persist()`; Katalog Master (~9rb item) tampil instan dari IndexedDB; **Daftar Akun Master Admin** sengaja tidak di-cache agar status langganan/suspend selalu real-time. |
| **Keamanan & Log** | Brute-force PIN/login & spam endpoint publik | Lockout PIN Pemilik 5x/60 dtk, rate limit IP pada auth/booking/reserve-order/dokumen publik, serta pembersihan otomatis Log Aktivitas >7 hari. |

### Solusi Batas Payload 4,5 MB Vercel & Kompatibilitas Android CapacitorHttp
- **Web & PWA**: Menggunakan `POST /api/db/workspace/:id/delta` (hanya mengirim dokumen baru/berubah) + kompresi `Content-Encoding: gzip` (`CompressionStream`), memangkas ukuran payload hingga **>82%** (misal 3,5 MB -> ~350 KB, jauh di bawah batas 4,5 MB Vercel).
- **Android APK & AAB (`CapacitorHttp`)**: Karena bridge Java `CapacitorHttp` merusak biner mentah `Uint8Array`, sistem secara otomatis mengaktifkan mode **`base64_envelope`** (`{"__gzipBase64":"..."}`), menjaga penghematan ~72% tanpa korupsi biner, dan otomatis jatuh ke JSON polos jika terjadi error dekompresi.
- **Backup File JSON Lokal**: Pengguna dapat mengekspor seluruh data tenant ke file `.json` kapan saja dari menu Pengaturan -> Sinkronisasi & Backup, dan memulihkannya (Restore) dengan validasi skema ketat dan isolasi `tenantId`.

### Arsitektur File Bukti Transaksi, Foto Menu & Object Storage (Kompresi <=200 KB, PDF, Antrean Lokal & Portabilitas VPS)
1. **Isolasi Folder Unik per Akun & Auto-Rename Sistem**:
   - Seluruh unggahan file melalui `POST /api/upload` ditempatkan otomatis pada folder terisolasi per usaha dengan pola `{tenantId}/{folder}/{timestamp}-{randomHex}.{ext}` (misal `tenant-resto-nusantara/products/1766...-a9f3b1.jpg` atau `tenant-warung-makmur/receipts/1766...-c8d2e1.pdf`).
   - Folder diizinkan: `products`, `receipts`, `proofs`, `logos`, `landing`. Nama file asli user tidak pernah dipakai sebagai path sehingga aman dari bentrok nama dan serangan *path traversal*.
2. **Kompresi Otomatis <=200 KB & Dukungan JPG/PNG/WebP/PDF**:
   - Semua gambar (**JPEG, PNG, WebP**) otomatis dikompres bertahap di perangkat pengguna hingga berukuran **<= 200 KB** sebelum diunggah ke Object Storage maupun ditahan di antrean lokal.
   - Dokumen **PDF** (`application/pdf`, maksimal 2 MB) didukung untuk bukti nota/transaksi, diverifikasi *magic bytes* (`%PDF-`) di server, dan dapat dilihat/diunduh langsung dari `ReceiptPreviewModal`.
3. **Nol Bangun Database Neon Saat Upload & Antrean Lokal-Pertama (`pending_media_uploads`)**:
   - Endpoint `POST /api/upload` memverifikasi token sesi HMAC-SHA256 di memori lalu langsung mengirim ke S3 (`PutObjectCommand`) dengan **0 query ke Neon PostgreSQL** (tidak membangunkan compute database).
   - Pada **Mode Hemat Neon (`DAILY_SCHEDULED`, default)** atau saat offline, file yang sudah dikompres <=200 KB ditahan di **IndexedDB perangkat (`pending_media_uploads`)**. Saat jadwal backup harian (**00:00 WITA**) atau tombol **Backup Sekarang** dijalankan, mesin sinkronisasi mengunggah antrean file ke Object Storage terlebih dahulu, menukar referensi lokal menjadi URL permanen `https://...`, lalu mengirim delta JSON ringkas ke Neon PostgreSQL dalam 1 kali kirim.
   - **Tanpa Perubahan Skema Prisma**: Kolom URL media (`logoUrl`, `imageUrl`, `receiptImageUrl`, dan `Tenant.settings` JSONB) sudah bertipe string/URL sehingga menahan file di IndexedDB tidak memerlukan perubahan struktur tabel PostgreSQL maupun skema Prisma.
4. **Mekanisme Penyimpanan Lokal di Browser Web vs PWA vs Android APK/AAB**:
   - **Browser Web & PWA**: Menggunakan **IndexedDB** (`kasirakun_offline_db_v1` v4) — bukan sekadar HTTP Cache biasa — dilengkapi permintaan `navigator.storage.persist()` agar tidak mudah dihapus otomatis oleh browser. PWA menambahkan Service Worker Cache untuk aset tampilan offline. *(Catatan: mode Incognito/Clear Site Data menghapus IndexedDB; gunakan Backup Sekarang atau simpan di PWA/APK).*
   - **Android APK / AAB (Capacitor)**: Menggunakan IndexedDB terisolasi di dalam WebView privat aplikasi Android (terpisah dari Chrome, tidak ikut terhapus saat user membersihkan cache browser) + dukungan transport JSON base64 agar aman menembus `CapacitorHttp`.
5. **Portabilitas Pindah ke VPS Sendiri (MinIO) atau Object Storage Lain (R2 / Biznet NEO / AWS S3)**:
   - Adaptor `s3-client.ts` menggunakan standar universal `@aws-sdk/client-s3` berbasis environment dinamis (`AWS_ENDPOINT_URL_S3`, `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `S3_BUCKET`, `S3_PUBLIC_URL`).
   - Untuk pindah dari Neon Object Storage ke **MinIO di VPS sendiri** / Cloudflare R2 / Biznet Gio NEO: cukup salin isi bucket dengan `rclone sync` atau `mc mirror`, lalu ganti 5 kunci S3 di **Master Admin -> API, Secret & Diagnostik** (skrip lengkap siap salin tersedia di **Master Admin -> Migrasi DB, Storage & Sync**).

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

### G. Ably Free Push & Upstash Redis REST — Arsitektur Opsi 2 Zero Neon DB (3 Key — Sangat Disarankan)
| No | Nama Key | Wajib? | Cara Mendapatkan Valuenya |
|---:|---|---|---|
| 21 | `ABLY_API_KEY` | Sangat Disarankan | Daftar gratis di [ably.com/signup](https://ably.com/signup) -> Create App -> tab **API Keys** -> salin Root Key (`appId.keyId:secret`). Menangani sinkronisasi live multi-perangkat (6 juta pesan/bln, 200 koneksi simultan) dengan Smart 2-Device Gate & 0 query Neon. |
| 22 | `UPSTASH_REDIS_REST_URL` | Sangat Disarankan | Login [console.upstash.com](https://console.upstash.com) -> **Create Database** (Free tier, Region Singapore `ap-southeast-1`) -> tab **REST API** -> salin `UPSTASH_REDIS_REST_URL`. |
| 23 | `UPSTASH_REDIS_REST_TOKEN` | Sangat Disarankan | Salin `UPSTASH_REDIS_REST_TOKEN` dari tab **REST API** Upstash yang sama. Menyimpan tautan nota WA (30 hari), riwayat booking landing page (60 hari, maks. 300/UMKM), kunci slot jadwal anti-rebutan (`SET NX`), dan counter stok sisa 1 (`DECRBY`) tanpa membangunkan Neon DB. |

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
Proyek ini sudah dilengkapi workflow `.github/workflows/android-playstore-aab.yml` dan konfigurasi `capacitor.config.json`, termasuk penyuntikan otomatis izin **Kamera**, **Biometrik**, serta **Printer Bluetooth Thermal Android 12+** (`BLUETOOTH_CONNECT`, `BLUETOOTH_SCAN` dengan `usesPermissionFlags="neverForLocation"`, kompatibilitas Android <=11 `maxSdkVersion="30"`, dan `<uses-feature>` Bluetooth `required="false"` agar tetap kompatibel di Google Play Store tanpa izin Lokasi):
1. Di repositori GitHub Anda, buka **Settings -> Secrets and variables -> Actions** lalu tambahkan:
   - `VITE_API_BASE_URL` = `https://DOMAIN-VERCEL-ANDA` (tanpa `/` akhir)
   - `ANDROID_KEYSTORE_BASE64` = file `.jks` signing key dalam bentuk base64 (untuk rilis Play Store AAB)
   - `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`
2. Buka tab **Actions** di GitHub -> pilih workflow **Build Android APK Uji Coba & Play Store AAB** -> klik **Run workflow** (naikkan `version_name` dan `version_code` setiap kali merilis pembaruan fitur ke Play Store).
3. Setelah selesai (~4-6 menit), unduh artefak **`app-release.aab`** (siap unggah ke Google Play Console) dan **`app-debug.apk`** (siap pasang langsung di perangkat Android untuk uji coba termasuk cetak Bluetooth Thermal).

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
10. **[FASE 10 — AUDIT MENYELURUH, PENYEMPURNAAN SANDI KUAT, PENGELOMPOKAN AKUN MASTER & PIPELINE MEDIA <=200 KB + PDF + LOCAL-FIRST]**:
    - **Pengelompokan Ulang Akun Login & Simulasi Master Admin**: Memisahkan akun berdasarkan asal pembuatannya (**Daftar Mandiri User**, **Dibuat Master Admin**, dan **Bawaan Sistem / Uji Master Admin**) di seluruh kategori (`REAL`, `SIMULATION`, `DEMO`, `MASTER`) dengan sub-filter sumber dan pemilih massal khusus demo user.
    - **Kebijakan Kata Sandi Kuat + Konfirmasi + Tombol Mata**: Diterapkan seragam di seluruh alur pendaftaran, onboarding, demo, tambah pegawai, dan edit/reset sandi Master Admin (min. 8 karakter, huruf besar, huruf kecil, angka, min. 1 simbol, checklist langsung, validasi klien & server).
    - **Audit Menu, Sub-Menu & Penghapusan Tombol Ganda di 22 UMKM**: Menyatukan menu pajak ke dropdown **Pajak & Kepatuhan**, memisahkan arsip operasional dari riwayat nota pembayaran, membersihkan istilah Inggris campur, serta menghapus duplikasi tombol tujuan ganda pada kartu bawah **Ringkasan Usaha** (`DashboardPage`) sehingga seluruh tombol memiliki fungsi unik yang jelas.
    - **Pipeline File Bukti & Foto Menu <=200 KB + PDF + Antrean Lokal IndexedDB v4**: Mengompres otomatis semua gambar ke <=200 KB sebelum diunggah atau ditahan di perangkat, menambahkan dukungan dokumen **PDF** (validasi *magic bytes* `%PDF-` + pratinjau/unduh PDF di `ReceiptPreviewModal`), mengintegrasikan antrean `pending_media_uploads` pada backup terjadwal 00:00 WITA tanpa mengubah struktur tabel Prisma, menyeragamkan seluruh komponen upload stok/PO/bahan baku, dan menyediakan skrip migrasi Object Storage ke VPS MinIO/R2/Biznet NEO di **Migrasi DB, Storage & Sync**.
    - **Perbaikan Anomali Tersembunyi**: Menyambungkan lupa sandi WA OTP agar juga otomatis membaca token Fonnte yang disimpan di brankas **WA Fonnte & Relay** Master Admin, menyelaraskan daftar matriks 25 vertikal UMKM pada dokumentasi master dengan registry kode aktual, serta menambahkan permintaan `navigator.storage.persist()` untuk melindungi penyimpanan lokal Browser/PWA.
11. **[FASE 11 — PENYEDERHANAAN 2 PAKET (BASIC & PRO), PERGUDANGAN PRO (GUDANG/RAK & FMI/SMI/DMI), QRIS INSTAN & AUDIT UI MENYELURUH]**:
    - **Penyederhanaan Paket Menjadi Basic (Rp49.000/bln) & Pro (Rp99.000/bln)**: Seluruh halaman publik (Landing Page `/`, Demo Hub `/demo`, Onboarding `/onboarding`, Kelola Paket `/settings/plans`), Master Admin, seed 25 UMKM, dan rute server dinormalisasi ke hanya 2 paket aktif (`BASIC` maks 2 pegawai termasuk pemilik, `PRO` maks 4 pegawai termasuk pemilik; pembayaran tahunan lebih hemat gratis 2 bulan) dengan tetap mempertahankan normalisasi mundur (`LITE -> BASIC`, `EXPERT -> PRO`) bagi data lama.
    - **Fitur Dasar Termasuk di Semua Paket**: Cetak Struk, Simulasi Harga Jual, Promo & Pelanggan, serta Pajak UMKM Sederhana kini otomatis aktif di `BASIC` dan `PRO`.
    - **Sistem Pergudangan Pro & Perhitungan FMI/SMI/DMI**: Menambahkan kolom `warehouseQty` (Sisa Stok Gudang) dan `shelfQty` (Stok di Rak) pada skema Prisma (`Product`) dan state workspace, fitur transfer cepat Gudang <-> Rak, pemotongan stok kasir prioritas dari Rak (lanjut ke Gudang bila kurang), tab analisis **Barang FMI (Cepat Laku), SMI (Sedang), & DMI (Kurang Laku / Mengendap)**, serta tab **Stok Opname** di `/opname`.
    - **Kasir QRIS Instan (Statis dengan Verifikasi Manual)**: Saat QRIS Dinamis DOKU nonaktif, Kasir otomatis menampilkan 2 pilihan pembayaran: **Bayar Tunai** dan **QRIS Instan**. Pemilik usaha cukup mengunggah gambar QRIS statis di Pengaturan -> Profil Usaha; saat pelanggan memindai, kasir memeriksa mutasi/bukti masuk lalu menekan konfirmasi agar transaksi lunas dan jurnal ganda langsung tercatat ke akun Bank (`1102`).
    - **Komponen `SearchableSelect` untuk Field Opsional**: Mengganti dropdown opsional panjang (Pelanggan, Promo/Voucher, Kategori Produk, Akun Biaya/PPh, Pemasok PO, Filter Akun Jurnal) menjadi dropdown yang dapat dicari dengan ketikan.
    - **Perbaikan Audit UI Overflow & Posisi Tombol**: Memperbaiki tombol tab/mode yang sebelumnya melewati lebar layar pada Simulasi Harga Jual (`SellingPriceSimulator`), Laporan Keuangan Sederhana (`Tier1SimpleFinancialReport`), Pembukuan (`AccountingPage`), dan Pajak (`TaxPage`); memindahkan tombol **`+ Catat Biaya Baru`** dan **`+ Tambah Aset Tetap`** ke bagian atas sebelum tabel rincian dalam modal bersih; serta menyederhanakan istilah teknis di seluruh modul perhitungan menjadi bahasa Indonesia sehari-hari yang mudah dipahami.
12. **[FASE 12 — PENGELOLAAN PEGAWAI KONDISIONAL: ABSENSI WAJAH & SIDIK JARI, LEMBUR, STATUS SAH BPJS & CETAK KITIR GAJI]**:
    - **Menu Khusus Muncul Hanya Jika Pemilik Menambahkan Pegawai**: Grup sidebar **`Kelola Pegawai`** (`/hr/attendance` **Absensi & Lembur** dan `/hr/payroll` **Gaji, BPJS & Kitir Gaji**) disembunyikan otomatis saat usaha belum memiliki pegawai (`staffCount === 0`) agar menu pemilik tunggal tetap ringkas, dan otomatis tampil begitu minimal 1 pegawai ditambahkan di **Kelola Akun Pegawai** (atau saat pegawai login untuk akses mandiri absensi & kitir gaji sendiri).
    - **Check-In & Check-Out via Pengenalan Wajah, Sidik Jari Perangkat & Auto Check-In Saat Login**:
      - **Pengenalan Wajah**: Wajib **Pendaftaran Wajah** terlebih dahulu (2 sampel foto kamera langsung via `getUserMedia` atau unggah foto potret -> diekstrak menjadi vektor luminansi 64-dimensi ternormalisasi & thumbnail <=35 KB di perangkat, tanpa membangunkan DB Neon). Check-In/Check-Out memverifikasi kemiripan vektor terhadap ambang batas yang dapat diatur.
      - **Sidik Jari / Biometrik Perangkat (WebAuthn)**: Mendeteksi otomatis kapabilitas sensor biometrik perangkat (`PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()`), mendukung pendaftaran & verifikasi sidik jari/FaceID langsung untuk absen, serta **Check-In otomatis (`FINGERPRINT_LOGIN`)** saat pegawai login memakai Sidik Jari/Passkey bila opsi aktif. Bila perangkat tidak mendukung sensor biometrik, sistem menampilkan keterangan lugas dan fallback aman **Absen via Aplikasi**.
      - **Daftar Hadir & Lembur**: Menghitung otomatis menit keterlambatan (sesuai jam kerja & toleransi), durasi kerja, dan menit lembur saat Check-Out, plus catat manual Izin/Sakit/Alpa/Lembur dan tombol persetujuan lembur oleh pemilik.
    - **Penetapan Gaji, Lembur, Potongan & Penjaga Kepatuhan Sah BPJS**:
      - Mendukung skema gaji **Bulanan** maupun **Harian**, tunjangan makan/transport/jabatan, tarif lembur per jam, potongan telat/alpa/kasbon/lainnya, dan PPh 21 opsional (`Decimal.js` / Prisma `NUMERIC(19, 4)` pada model `StaffBiometric`, `StaffAttendance`, `StaffCompensation`, `PayrollSlip`).
      - **Status Sah BPJS Kesehatan & BPJS Ketenagakerjaan (`BELUM_TERDAFTAR` vs `TERDAFTAR_AKTIF`)**: Sesuai kepatuhan ketenagakerjaan Indonesia, bila status masih **`BELUM_TERDAFTAR`**, potongan BPJS pegawai dan iuran perusahaan **dikunci mutlak ke `Rp0`** agar tidak terjadi pemotongan gaji tanpa kepesertaan sah. Saat berstatus **`TERDAFTAR_AKTIF`**, sistem menghitung otomatis **BPJS Kesehatan** (Perpres 64/2020: 1% pegawai / 4% perusahaan, batas upah Rp12 juta) dan **BPJS Ketenagakerjaan** (JHT 2%/3,7%, opsi JP 1%/2% batas upah Rp10.547.400, serta JKK 0,24% & JKM 0,30% tanggungan perusahaan).
    - **Cetak Kitir Gaji (A4 & Struk 80mm) + Jurnal Pembukuan Ganda**: Setiap kitir gaji menampilkan rincian penghasilan, lembur, potongan, status kepesertaan BPJS, dan **Gaji Bersih Diterima (Take-Home Pay)** yang dapat diunduh sebagai **PDF A4**, **PDF Struk 80mm**, atau disalin ke **WhatsApp**. Menandai kitir gaji sebagai **Dibayar** otomatis mencatat pengeluaran operasional dan **Jurnal Akuntansi Ganda Seimbang (`SUM(debit) === SUM(credit)`)** ke Beban Gaji (`6101`), Kas/Bank (`1101`/`1102`), dan Utang BPJS/PPh (`2103`).
13. **[FASE 13 — WHATSAPP GRATIS 30 HARI (PDF/EXCEL), EKSPOR PDF/EXCEL & HARDENING KEAMANAN/NEON]**:
    - **WhatsApp Gratis Tanpa API (`wa.me`) + Tautan Dokumen 30 Hari**: Mengirim PO supplier, retur barang, struk pelanggan, dan ringkasan laporan langsung lewat WhatsApp tanpa biaya gateway, lengkap halaman publik `/dokumen/:token` aktif 30 hari dengan tombol unduh PDF & Excel (`.xls`).
    - **Penutupan Upload Bukti Pengiriman & Hardening API**: Menolak folder `receipts`/`proofs` di `/api/upload` (`HTTP 403`), mewajibkan sesi Master Admin pada onboarding `SIMULATION`, menambah auto-reconnect SSE saat perangkat bangun dari sleep, dan melindungi penulisan log dengan `isNeonWarm()` + jadwal 00:00 WITA.
14. **[FASE 14 — KELANCARAN KASIR HARIAN, STRUK BLUETOOTH THERMAL & KENDALI PEMILIK]**:
    - **Bayar Campur, Tahan Nota & Struk Bluetooth Thermal**: Menambahkan pembayaran campur (Tunai + QRIS Instan dalam 1 struk), tahan/panggil ulang nota sementara, pengaturan struk kustom (logo toko & footer WA), serta cetak langsung ke printer Bluetooth Thermal 58mm/80mm.
    - **Kendali Pemilik di Ringkasan**: Menambahkan deteksi kedaluwarsa mendekat, margin produk terendah, peringatan anomali kasir (diskon/retur tidak wajar), dan target omzet harian/bulanan dengan progres otomatis.
15. **[FASE 15 — STANDAR POS RETAIL MODERN, KARTU STOK, VARIAN, ANALITIK, IMPOR EXCEL, MARKETPLACE & ANDROID 12+ BLUETOOTH]**:
    - **Kasir Retail Modern**: Menambahkan metode bayar **Kartu Debit/Kredit (EDC)** dan **Transfer Bank** (dengan referensi/approval ke akun Bank `1102`), **Mode Layar Penuh (Fullscreen POS)**, serta **Pintasan Keyboard** (`F2` cari/scan, `F4` tahan nota, `F8` bayar, `Esc` tutup).
    - **Kartu Stok, Matriks Varian, Impor Excel & Ubah Harga Massal**: Menambahkan tab **Kartu Stok** kronologis dengan saldo berjalan dan ekspor Excel/PDF, **Matriks Varian** (SKU/harga/stok per kombinasi), **Impor Produk `.xlsx`/`.xls`** + template unduhan, **Ubah Harga Massal**, serta tombol **Stok Cepat (+1/+5/+10)** 1-klik di Katalog.
    - **Analitik Penjualan, Marketplace, Biaya Rutin & Kunci Periode**: Menambahkan analitik jam ramai, Top 10 produk, perbandingan omzet periode lalu, dan prediksi estimasi hari habis stok; pencatatan penjualan **Marketplace/Online** dengan potongan komisi terjurnal otomatis (`6107`); **Biaya Rutin 1-Klik**; serta **Kunci Periode Akuntansi Bulanan** (`closedAccountingPeriods`).
    - **Penyederhanaan UX, Mode Hemat Neon & Android 12+ APK/AAB**: Menyembunyikan pemilih cabang/gudang kosong bagi usaha 1 lokasi agar tampilan lebih bersih, memastikan seluruh data baru tetap berjalan 100% lokal & tersinkron 1x/hari pukul **00:00 WITA** di snapshot `Tenant.settings` JSONB tanpa query Neon tambahan, serta memperbarui workflow `.github/workflows/android-playstore-aab.yml` dengan izin **Bluetooth Thermal Android 12+** (`BLUETOOTH_CONNECT`, `BLUETOOTH_SCAN` `neverForLocation`, legacy `maxSdkVersion="30"`, dan `<uses-feature>` `required="false"`).
16. **[FASE 16 — LIVE DELTA MULTI-PERANGKAT ZERO-NEON (OWNER + KASIR + KITCHEN LINTAS JARINGAN), CATCH-UP 26 JAM, ADAPTIVE UPSTASH POLLER & INDIKATOR STATUS NAVBAR]**:
    - **Pantauan Transaksi, Stok & Laporan Keuangan Realtime Tanpa Bangunkan Neon**: Memperluas jalur SSE dengan event `WORKSPACE_LIVE_DELTA` (transaksi POS, pelunasan nota, biaya operasional, retur, void, restock/opname stok) lengkap dengan `orders`, `journalEntries`, `inventoryMovements`, `stockUpdates`, dan `expenses`.
    - **Catch-Up Harian 26 Jam (`GET /api/realtime/daily-catchup`) & Dukungan 1 Perangkat / Owner Ikut Transaksi**: Menyimpan ringkasan delta harian di Upstash Redis selama 26 jam (0 query Neon) agar perangkat yang baru dibuka sore hari langsung mengejar seluruh data pagi; pengenal `originDeviceId` mencegah gema/duplikasi antrean backup saat Owner ikut bertransaksi.
    - **Optimasi Kuota Upstash Redis (Skala 50+ UMKM)**: Mengubah poller per-koneksi menjadi **Shared Per-Channel Adaptive Poller** (`2,5s` aktif -> `6s` hangat -> `15s` idle; `25s` untuk `user:`), menghemat 80-90% perintah Redis.
    - **Indikator Status Koneksi di Navbar & Fix SSE APK/AAB**: Menambahkan `ConnectionSyncBadge` di Navbar untuk membedakan secara jelas **`Hemat DB · Live`** (biru), **`Hemat DB · 1 Perangkat`** (biru), **`Offline · Lokal`**, **`Hemat DB · Menyambung`**, dan **`Real-Time · Live`** (hijau) beserta tombol **Tarik Live** & **Backup DB**, serta melengkapi `resolveMobileRealtimeUrl` pada `SessionRevokedGuard` + listener `appStateChange` Capacitor untuk Android APK/AAB.
17. **[FASE 17 — ABLY FREE PUSH (6 JUTA PESAN/BLN), SMART 2-DEVICE AUTO-ACTIVATION GATE & MONITOR ABLY MASTER ADMIN]**:
    - **Migrasi Jalur Realtime Utama ke Ably Free (`ABLY_API_KEY`)**: Menggunakan penerbitan HS256 JWT read-only lokal di server (0 ketergantungan SDK berat) + streaming langsung `https://main.realtime.ably.net/sse` dan publikasi via `https://rest.ably.io` (Push murni tanpa polling, cocok untuk 50+ UMKM aktif gratis).
    - **Aturan Otomatis >= 2 Perangkat (`POST /api/realtime/presence`)**: UMKM dengan hanya 1 perangkat aktif tetap berjalan lokal + backup harian dengan **0 koneksi & 0 pesan Ably**; Ably langsung menyala otomatis saat perangkat ke-2 pada `tenantId` yang sama ikut online, lalu tidur kembali saat turun ke 1 perangkat.
    - **Menu Master Admin `Monitor Ably & Perangkat`**: Menampilkan uji konektivitas live ke Ably, sisa kuota bulanan dari 6.000.000 pesan, koneksi simultan vs batas 200, daftar perangkat online per UMKM (beserta penghematan slot), pengaturan ambang minimal perangkat, dan panduan setup akun Ably Free (`/docs/ABLY_REALTIME_SETUP_GUIDE.md`).
18. **[FASE 18 — KEPATUHAN ABLY MAU (`clientType=server`), REALTIME PUBLIK 100% ABLY, OUTBOX ANTI-PUTUS & PERSISTENSI REFRESH DI MASTER ADMIN & 25 UMKM]**:
    - **Perbaikan Error Ably MAU `HTTP 401 · kode 40169`**: Menambahkan parameter `clientType=server` pada seluruh panggilan REST server Ably (`publish`, `history`, `/stats` bulanan/menitan, dan health probe 403/40160), sanitasi tanda kutip/spasi `ABLY_API_KEY`, dan pengamanan `x-ably-clientId` non-kosong pada setiap JWT SSE perangkat.
    - **Realtime Publik 100% Ably & Outbox Kirim Ulang Persisten**: Menambahkan `GET /api/realtime/public-token` (khusus baca-saja `display:*` & `order:*`) agar Layar Pelanggan dan QR Meja langsung terhubung ke Ably Push, serta `RealtimeOutboxStore` (`localStorage` sinkron, FIFO, TTL 24 jam, bebas token rahasia) agar pesan transaksi/dapur tetap terkirim otomatis walau koneksi putus >5 menit atau tab/PWA/APK sempat ditutup.
    - **Persistensi Halaman & Tab Anti-Reset Saat Refresh (`useUrlSyncedTab`)**: Menyinkronkan seluruh 18 menu Master Admin (`/master?tab=...`) serta seluruh tab/sub-tab halaman UMKM (Pembukuan, Pengaturan, Kontrak Digital, Pegawai, Absensi, Payroll, Promo/CRM, Gudang/Rak/Opname, Kategori/Satuan, Web Profil Usaha, dan Dokumentasi) ke query URL agar refresh browser/PWA/APK selalu mempertahankan halaman dan tab yang sedang dibuka di semua 25 jenis UMKM.
19. **[FASE 19 (v1.2.0 WEB, PWA & ANDROID APK/AAB) — PUSAT LAPORAN PEMILIK, MENU KHUSUS STOK OPNAME, CETAK BARCODE RAK/TAG + PRINTER AUTO-PDF, KARTU STOK, KULAKAN PDF/WA & MODE MALAM WARM STONE]**:
    - **Menu & Sub-Menu Khusus `Laporan` (`/reports/*`) di Seluruh 25 UMKM**: Memisahkan pusat laporan keputusan pemilik dari menu pembukuan (`Pembukuan & Jurnal`), terdiri dari 6 laporan dengan judul sesuai isi: **Laporan Penjualan & Transaksi** (`/reports/sales`), **Laporan Sisa Stok Hari Ini** (`/reports/stock-summary`), **Laporan Pergerakan Barang** (`/reports/stock-movement`), **Laporan FMI, SMI & DMI** (`/reports/fmi-smi-dmi`), **Laporan Stok Opname** (`/reports/stock-opname`), dan **Laporan Keuangan (Laba Rugi, Neraca & Arus Kas)** (`/reports/finance`). Usaha non-stok (sewa/jasa murni) otomatis hanya menampilkan Laporan Penjualan & Laporan Keuangan agar menu tetap ringkas dan tidak tercampur.
    - **Standar Ekspor Laporan & Kulakan**: Seluruh laporan pemilik, Kartu Stok, dan Stok Opname hanya menyediakan 3 aksi bersih: **Excel (`.xls`)**, **PDF**, dan **Kirim PDF via WA**. Halaman **Kulakan / Daftar Belanja Restok** hanya menyediakan **Unduh PDF** dan **Kirim PDF via WA** (menghapus tombol cetak browser / salin teks yang mubazir).
    - **Menu Khusus Stok Opname (`/stock-opname`) & Kartu Stok Jelas**: Memindahkan penyesuaian stok fisik dari tombol `-`/`+` di tabel Daftar Barang ke halaman khusus **Stok Opname** (mendukung Mode Hitung Buta/Terbuka, scan barcode `+1`, selisih otomatis, dan ekspor Laporan Stok Opname). **Kartu Stok** menampilkan kolom jelas **Jumlah Masuk**, **Jumlah Keluar**, dan **Sisa Barang (+ satuan)**.
    - **Cetak Barcode Universal (Bawaan & Custom Non-Barcode) untuk Rak atau Tag Barang**: Setiap barang fisik (baik yang sudah punya barcode maupun tanpa barcode yang dibuatkan EAN-13 otomatis) kini memiliki tombol cetak barcode dengan pilihan format **Label Rak** vs **Tag Tempel Barang** (plus **Stiker Timbangan** untuk barang curah/timbang) dan pilihan cetak **Printer Khusus Barcode** (mencetak langsung via ESC/POS jika printer Bluetooth tersambung, dan otomatis beralih ke **Unduh PDF** jika belum tersambung) atau **Unduh PDF**.
    - **Perbaikan Menyeluruh Mode Malam (Dark Mode) & Rilis Versi v1.2.0**: Mengganti permukaan kuning terang (`bg-amber-50`/`bg-yellow-50`) dan input teks gelap di Mode Malam ke palet **Warm Stone Dark** berkontras tinggi (`>= 4.5:1`) sambil menjaga kartu barcode & struk tetap bersih putih-hitam (`data-keep-light`), serta menaikkan versi Web (`package.json`), cache PWA Workbox (`vite.config.ts`), dan Android APK/AAB (`.github/workflows/android-playstore-aab.yml`) ke **`v1.2.0` (`versionCode 3`)**.
20. **[FASE 20 — PENYEMPURNAAN PROMO & CRM (PERMANEN VS BERJANGKA, BELI X GRATIS Y, PAKET BUNDLING), DAFTAR PROMO & DISKON LANGSUNG KASIR, SERTA PEMBAYARAN KASBON / TEMPO DI POS]**:
    - **Promo Permanen (Selamanya) vs Berjangka Waktu & 4 Jenis Promo Jelas (`/promo-crm`)**: Menambahkan sakelar masa berlaku **Permanen (Selamanya)** (`isPermanent: true`, filter tab `Permanen`) berdampingan dengan **Berjangka Waktu** (`startDate`–`endDate`), serta membedakan secara tegas **Diskon Persen (%)**, **Potongan Nominal (Rp)**, **Beli X Gratis Y** (mis. Beli 2 Gratis 1), dan **Paket Bundling (`COMBO`)** yang kini mendukung pemilihan minimal 2 produk penyusun paket + **Harga Paket Bundling (Rp)** (`bundlePrice`) dengan kalkulasi penghematan otomatis hanya saat seluruh item paket lengkap di keranjang.
    - **Daftar Promo Aktif & Diskon Langsung Kasir di POS (`PosPromoListModal` & `PosPage.tsx`)**: Kasir kini memiliki tombol 1-klik **Daftar Promo (N)** yang menampilkan seluruh promo aktif (Permanen & Berjangka), pencarian/filter jenis promo, status kelayakan langsung terhadap isi keranjang (`Hemat Rp...` vs kekurangan syarat), serta tombol **Terapkan** / **Otomatis** / **Tanpa Promo**. Untuk diskon sewaktu-waktu (nego pelanggan), panel **Diskon Langsung Kasir** kini mendukung pilihan **Nominal (Rp)** atau **Persen (%)** + tombol cepat + alasan singkat.
    - **Pembayaran Kasbon / Tempo (`PAY_LATER`) Langsung di Kasir POS -> Buku Kasbon Pelanggan**: Menambahkan metode bayar **Kasbon** (`PAY_LATER`) di layar Kasir (desktop & mobile) yang wajib memilih pelanggan terdaftar atau mengisi nama (+ no. WA opsional) pelanggan baru. Transaksi Kasbon otomatis mengurangi stok & mencatat HPP, menjurnal double-entry seimbang ke **Piutang Usaha / Kasbon (`Dr 1104` / `Cr 4101`)**, tidak menambah uang tunai laci shift, dan langsung menambah `receivableBalance` di **Buku Kasbon Pelanggan (`/promo-crm?tab=CRM`)** untuk dicicil/dilunasi (`Dr 1101/1102`, `Cr 1104`) + kuitansi WhatsApp.
21. **[FASE 21 — SISTEM MODIFIER & OPSI RACIKAN MENU F&B PREMIUM (UKURAN CUP, SUHU, LEVEL ES, LEVEL GULA, LEVEL PEDAS, ADD-ON/TOPPING & REQUEST KHUSUS)]**:
    - **Pengaturan Grup Modifier & 1-Klik Preset di Katalog Menu (`MenuModifiersSection` & `AddEditItemModal`)**: Owner Restoran, Kedai Kopi/Coffee Shop, Bakery, dan Catering kini dapat mengatur grup opsi racikan per menu (`modifierGroups`) baik tipe **Pilih 1 (Wajib/Opsional)** maupun **Pilih Banyak (Add-on/Topping dengan batas maks)** beserta tambahan harga (`+Rp`) dan pilihan default, atau cukup 1 klik mengisi dari 4 paket preset siap pakai (**Minuman Kopi / Coffee Shop**, **Minuman Teh / Boba**, **Makanan & Level Pedas**, dan **Sate / Bakar / Kuah**).
    - **Popup Racikan Cepat di Kasir POS & QR Self-Order (`ModifierPickerModal`) + Pemisahan Baris Otomatis**: Saat memilih menu yang memiliki modifier di Kasir maupun QR Meja, modal opsi langsung terbuka dengan pilihan default siap 1-klik, tombol cepat request khusus (mis. *Pisah es batu*, *Sedotan kertas*, *Pisah sambal*, *Tanpa bawang*), dan kalkulasi harga live (`Harga Dasar + Modifier × Qty`). Pesanan menu yang sama dengan racikan berbeda otomatis dipisah menjadi baris tersendiri di keranjang (bisa diedit ulang via *Ubah Opsi*) dengan verifikasi harga server-side untuk QR order.
    - **Tampilan Terstruktur di Layar Dapur / Barista (KDS), Struk Thermal/ESC-POS, PDF, WhatsApp & Riwayat Transaksi**: Seluruh opsi racikan (`selectedModifiers`) dan catatan request tampil rapi per atribut di tiket **Layar Dapur/Barista (`/kitchen`)** (termasuk Mode Malam berkontras tinggi), tercetak di **Struk Thermal / ESC-POS**, **Struk PDF**, **Struk WhatsApp**, serta **Detail Riwayat Transaksi**.
22. **[FASE 22 — PROGRAM POIN MEMBER & TUKAR POIN KASIR, POTONG STOK BAHAN PER TOPPING/RACIKAN (BOM), REKAP TUTUP HARIAN 1-KLIK WA OWNER, DENAH MEJA VISUAL LIVE & SINKRONISASI LAYAR PEMBELI]**:
    - **Program Poin Member & Tukar Poin Instan di Kasir (Semua 25 UMKM)**: Menambahkan `src/lib/crm/loyalty-engine.ts` (`Decimal.js`) beserta panel pengaturan **Program Poin Member** (`LoyaltySettingsCard`) di halaman CRM baik akun Pro maupun Basic (atur nominal belanja per 1 poin, nilai rupiah per 1 poin, minimal poin tukar, dan batas maks % potongan). Di Kasir POS, memilih member yang memiliki poin menampilkan sakelar **Tukar Poin** dengan potongan langsung ke Grand Total, pencatatan riwayat poin (`loyaltyHistory` audit ledger), perolehan poin baru otomatis setelah bayar, serta rincian `Tukar Poin` & `Bonus Poin Member` pada Struk Thermal & ESC/POS.
    - **Potong Stok Bahan Mentah (BOM) Otomatis per Topping & Opsi Racikan**: Setiap opsi modifier di Katalog Menu (`MenuModifiersSection` & `AddEditItemModal`) kini memiliki pemilih opsional **Potong Stok Bahan** (`ingredientProductId` + `ingredientQty`). Saat checkout, `processOrderCheckout` otomatis memotong stok bahan mentah berdasarkan `ingredientQty × orderQty`, mencatat pergerakan `OUT_RECIPE`, dan menambahkan biaya moving-average bahan ke HPP pesanan (sudah terhubung contoh di demo Restoran: *Extra Espresso Shot* dan *Large* memotong *Biji Kopi Arabika*).
    - **Upgrade Rekap Tutup Harian 1-Klik ke WA Owner & Audit Shift (`DailyClosingModal` & `daily-closing-engine.ts`)**: Menampilkan **Est. Laba Kotor Hari Ini**, **Kasbon Baru Hari Ini**, **Tukar Poin Member**, dan **Top 5 Produk/Menu Terlaris Hari Ini** berdampingan dengan audit uang laci shift, input simpan cepat **No. WA Pemilik** langsung di dalam modal (`ownerClosingPhoneWa`), 1-klik **Kirim WA Owner**, serta dukungan penuh Mode Malam (Warm Stone Dark).
    - **Denah Meja Visual Live (`/tables`) & Layar Pembeli Sinkron Opsi Racikan (`/customer-display/:branchId`)**: Halaman Meja kini memiliki mode **Denah Meja** (default) yang menampilkan status langsung tiap meja (**Tersedia**, **Terisi · Dapur**, **Menunggu Bayar**, **Nonaktif**), ringkasan tamu/item/tagihan aktif, tombol 1-klik **Buka di Kasir** (`/pos?tableId=...`), tab **Kartu QR**, serta kontras penuh Mode Malam. Layar Pembeli (`CustomerDisplayPage` & `payment-routes.ts`) kini ikut menampilkan rincian opsi racikan, catatan khusus per item, nama pelanggan, dan potongan Tukar Poin Member dengan palet Warm Stone + Emerald yang bersih.
23. **[FASE 23 — PENYEDERHANAAN BAHASA NON-TEKNIS, INDIKATOR KONEKSI TENANG, PEMBERSIHAN MENU & PAKET SESUAI JENIS UMKM, SERTA PENGAMANAN PIN OTORISASI PEMILIK & PRIVASI STAF]**:
    - **Bahasa Indonesia Ramah UMKM & Indikator Koneksi Tenang (`ConnectionSyncBadge`, `LoginPage`, `QrOrderPage`, `PosPage`)**: Menghapus istilah teknis server (*Hemat DB · Menyambung*, *Ably Tidur*, *SSE Upstash*, *0 query*, *DATABASE_URL Neon*, *Webhook*) dari layar pemilik/kasir UMKM. Indikator koneksi kini tampil tenang (**`Online · Aman`** berwarna netral/hijau) dan hanya berubah kuning saat benar-benar offline atau ada data tertunda, sementara diagnostik teknis Ably/SSE/Upstash tetap penuh khusus `MASTER_ADMIN`.
    - **Pembersihan Duplikasi Menu & Paket Sesuai Jenis UMKM (`sidebar-config.ts`, `WarehouseProPanel.tsx`, `hybrid-pricing.ts`, `SubscriptionPlansPage.tsx`)**: Mengubah label menu F&B & laporan menjadi lebih intuitif (**Denah Meja & QR**, **Batal / Refund Nota**, **Barang Laris & Mengendap**), menghapus sub-tab ganda FMI/Opname di `/opname` (diganti tautan langsung ke `/reports/fmi-smi-dmi` dan `/stock-opname`), serta menyesuaikan poin fitur **Paket Basic** & **Paket Pro** secara otomatis menurut jenis UMKM aktif (Properti/Sewa, Jasa/Keahlian, F&B, dan Retail/Dagang).
    - **Pengamanan PIN Otorisasi Pemilik Anti-Fraud & Privasi Keuangan Staf (`manager-pin-guard.ts`, `ManagerPinAuthModal`, `CashierSecuritySettingsCard`, `QuickPinLockOverlay`, `DailyClosingModal`)**: Menambahkan PIN Otorisasi Pemilik 4–6 digit (namespace terpisah `mgr:` dari PIN Kunci Layar) + proteksi **brute-force lockout (5x salah -> jeda 60 detik)** yang juga diterapkan pada layar kunci cepat kasir. Saat diaktifkan di **Pengaturan -> Keamanan Kasir & PIN Otorisasi Pemilik**, kasir wajib otorisasi PIN Pemilik untuk memberi **Diskon Langsung Kasir** di POS maupun memproses **Retur / Refund Nota** (otomatis tercatat di Log Aktivitas Staf). Selain itu, akun `STAFF` otomatis tidak dapat melihat angka **Est. Laba Kotor Hari Ini** di layar maupun pratinjau WA Tutup Kasir.
    - **Ringkasnya Toolbar Kasir Mobile & Perapihan Copy (`PosPage.tsx`, `PromoCrmPage.tsx`)**: Menyembunyikan sakelar Shift yang padat dari header mobile POS agar daftar produk tampil lebih cepat di atas lipatan layar (`390x844`), serta memadatkan kotak penjelasan panjang pada halaman Promo & CRM.
24. **[FASE 24 — FILTER ADD-ON SESUAI JENIS UMKM, PINDAH/GABUNG MEJA & SPLIT BILL DI DENAH, CHECKER DAPUR TANPA HARGA, HUTANG SUPPLIER TEMPO (AP), KERANJANG PESAN VIA WHATSAPP, PERLUASAN PIN PEMILIK & AUDIT MENYELURUH 25 JENIS UMKM]**:
    - **Filter Add-On Modular Otomatis Sesuai Jenis UMKM (`platform-modules.ts`, `SubscriptionPlansPage.tsx`, `OnboardingPage.tsx`)**: Menambahkan `isAddOnRelevantForVertical(code, vertical)` berbasis `vertical-registry.ts` agar kartu fitur tambahan di halaman **Paket & Fitur** maupun **Onboarding** selalu relevan: `ADDON_RESTO_QR_KDS` hanya tampil bagi F&B (`RESTORAN`, `KEDAI_MAKAN`, `BAKERY_CATERING`); `ADDON_INVENTORY_PRO` & `ADDON_PURCHASE_ORDER` disembunyikan otomatis bagi usaha non-stok (`KOST_KONTRAKAN`, `HOMESTAY_VILLA`, `RENTAL_KENDARAAN`, `SEWA_GARASI`, `SEWA_LAPANGAN`, `FREELANCE`, `BIMBEL_KURSUS_GYM`); dan `ADDON_EXTRA_WAREHOUSE` juga disembunyikan bagi usaha jasa murni (`BARBERSHOP`, `SALON_KECANTIKAN`, `SPA_WELLNESS`, `LAUNDRY`, `CUCI_KENDARAAN`, `SEWA_LAPANGAN`).
    - **Pindah Meja, Gabung Meja & Split Bill Langsung di Denah Meja (`/tables` — `TablesQrPage.tsx`)**: Setiap meja terisi di Denah Meja Live kini mendukung tampilan multi-tagihan (`X tagihan` + total gabungan), dilengkapi tombol langsung **Pindah / Gabung** (otomatis mendeteksi meja tujuan kosong vs gabung tagihan) serta **Split Bill** (mode **Pisah per Item** maupun **Bagi Rata 2x–6x**) dengan modal berkontras penuh Light & Dark Mode.
    - **Cetak Checker Dapur / Barista Terpisah Tanpa Harga & Manajemen Hutang Supplier Tempo (AP)**:
      - Menambahkan `src/lib/pos/kitchen-checker.ts` & `printKitchenCheckerViaBluetooth` yang menghasilkan tiket **Checker Dapur / Barista** khusus F&B (memuat nomor meja/takeaway, nomor pesanan, jam, nama tamu, qty, nama menu, opsi racikan Cup/Gula/Es/Pedas, dan catatan request tanpa menampilkan harga Rupiah). Tersedia tab pemilih `Struk Pelanggan` | `Checker Dapur / Barista` di `ThermalReceiptModal` serta tombol 1-klik **Checker** di setiap tiket `/kitchen`.
      - Menambahkan `src/lib/purchasing/supplier-ap-engine.ts` (`Decimal.js`) beserta strip **Ringkasan Hutang Supplier (AP Tempo)** 4 kartu di `/purchasing/po` (Total Belum Lunas, Jatuh Tempo Terdekat, Lewat Jatuh Tempo, Total PO Tempo), label umur jatuh tempo per PO (`Lewat X hari` / `Jatuh tempo H-X`), serta modal **Bayar Hutang Supplier** lengkap dengan rincian Total/Sudah Dibayar/Sisa dan riwayat cicilan sebelumnya.
    - **Katalog Pesan Online via WhatsApp di Web Profil Publik (`/toko/:slug` — `wa-order-cart.ts` & `PublicStorefrontView.tsx`)**: Menambahkan keranjang belanja multi-item (`+ Pesan` / `- 1 +` stepper) pada kartu katalog Web Profil usaha, bilah ringkas keranjang melayang, serta modal checkout WhatsApp (Nama Pemesan, pilihan Ambil di Toko / Minta Diantar, Alamat, Catatan, subtotal otomatis `Decimal.js`, dan tombol 1-klik **Kirim Pesanan via WhatsApp** ke `wa.me`).
    - **Perluasan PIN Otorisasi Pemilik ke Void / Batalkan Nota & Ubah Harga Jual (`TransactionHistoryPage.tsx`, `PosPage.tsx`, `AddEditItemModal.tsx`, `CashierSecuritySettingsCard.tsx`)**: Memperluas proteksi `ManagerPinAuthModal` + pencatatan Log Aktivitas Staf dari 2 menjadi 4 aksi berisiko tinggi: **Diskon Langsung Kasir**, **Retur / Refund Nota**, **Void / Batalkan Nota** (di Riwayat Transaksi maupun Open Bill Kasir), dan **Ubah Harga Jual** barang yang sudah ada di Katalog.
    - **Audit Menyeluruh Seluruh 25 Jenis UMKM (Sidebar, Pajak, Tombol & Bahasa Bebas Jargon)**:
      - Usaha jasa murni & sewa lapangan (`BARBERSHOP`, `SALON_KECANTIKAN`, `SPA_WELLNESS`, `LAUNDRY`, `CUCI_KENDARAAN`, `SEWA_LAPANGAN`) kini menampilkan dropdown **Stok & Belanja** (tanpa menu `Gudang & Rak` yang tidak relevan, serta tanpa `PO Supplier` untuk `SEWA_LAPANGAN`).
      - Label submenu **Pajak Pro** di sidebar kini adaptif per vertikal: `PPN, PB1 & Coretax` khusus F&B/Hospitality/Sewa Lapangan/Garasi, `PPh & Coretax` untuk Freelance, `PPh Final & Coretax` untuk Kost/Kontrakan, dan `PPN & Coretax` untuk Retail/Jasa/Agro/Manufaktur.
      - Menyembunyikan tombol **Catat Marketplace** di Riwayat Transaksi bagi 13 vertikal non-marketplace (Kost, Garasi, Homestay, Rental, Lapangan, Bimbel/Gym, Freelance, Barbershop, Salon, Spa, Cuci Kendaraan, Laundry) dan menyembunyikan kartu PB1/PBJT di `/tax` pada vertikal non-F&B/non-hospitality saat saldo Rp0.
      - Membersihkan sisa kode akun & istilah teknis (`Akun 1108`, `2101`, `2102`, `2103`, `2105`, `2106`, `Landed Cost`, `SSE Live Terhubung`, `COOKING`/`READY`/`SERVED`, `WA Gateway Fonnte Aktif`, `Resep BOM HPP`) menjadi Bahasa Indonesia lugas di Layar Dapur, Pembelian PO, Operasional Vertikal, Kost, Biaya, Pajak, dan Katalog.
25. **[FASE 25 — OPSI LEWATI PIN KHUSUS PEMILIK, RADAR KAS & MULTI-CABANG DI DASHBOARD, PERFORMA & KOMISI PEGAWAI, PILIHAN VARIAN/RACIKAN DI KATALOG WA & SAPA PELANGGAN CRM]**:
    - **Opsi Pintar Lewati PIN Otorisasi Khusus Login Pemilik (`manager-pin-guard.ts`, `CashierSecuritySettingsCard.tsx`)**: Menambahkan sakelar **`Lewati PIN otomatis bila login memakai akun Pemilik`** (`bypassManagerPinForOwnerLogin`) di Pengaturan -> Keamanan Kasir. Pemilik yang merangkap kasir di HP/laptop pribadinya dapat langsung memproses Diskon, Retur, Void, atau Ubah Harga tanpa berulang kali memasukkan PIN, sementara akun **`STAFF`** tetap 100% wajib memasukkan PIN Otorisasi Pemilik (dan untuk tablet kasir bersama, opsi dapat dibiarkan nonaktif agar semua akun tetap diminta PIN).
    - **Radar Kas, Piutang, Hutang Tempo & Perbandingan Multi-Cabang + Upgrade Panduan Mulai Cepat (`/dashboard` — `cashflow-radar-engine.ts`, `OwnerCashflowRadarCard.tsx`, `DashboardPage.tsx`)**: Menampilkan ringkasan terpusat khusus Pemilik (otomatis tersembunyi untuk `STAFF`) berisi **Saldo Kas & Bank**, **Piutang Aktif** (gabungan Kasbon pelanggan, tagihan Kost/Kontrakan, dan SPP Bimbel/Kursus), **Hutang Supplier Tempo**, **Proyeksi Kas Bersih** + status kesehatan (`Aman` / `Pantau` / `Waspada`), daftar prioritas tagihan jatuh tempo yang bisa langsung ditindaklanjuti, serta perbandingan omzet antar cabang (otomatis hanya muncul jika usaha memiliki > 1 cabang). Kartu **Panduan Mulai Cepat 3 Langkah** kini mendukung penuh Mode Malam serta tombol tampilkan ulang jika sebelumnya disembunyikan.
    - **Rekap Performa Penjualan & Estimasi Komisi Pegawai (`/staff?tab=PERFORMANCE` — `staff-performance-engine.ts`, `StaffPerformanceTab.tsx`)**: Menambahkan tab **Performa & Komisi** di halaman Pegawai yang menghitung secara akurat (`Decimal.js`) jumlah nota lunas, total omzet, porsi omzet %, rata-rata nilai nota, diskon yang diberikan, jumlah nota batal (void), dan estimasi komisi per pegawai/pemilik dengan tarif komisi default (%) serta filter rentang waktu (7/30/90 hari / Semua) yang dapat disesuaikan langsung.
    - **Pilihan Varian & Racikan Menu di Katalog WhatsApp Publik (`/toko/:slug` — `wa-order-cart.ts`, `StorefrontOptionPickerModal.tsx`, `landing-routes.ts`)**: Memproyeksikan varian produk (`variantMatrix`) dan grup opsi racikan F&B (`modifierGroups` seperti Ukuran Cup, Gula, Es, Pedas, Topping) secara aman ke `/api/public/toko/:slug` tanpa pernah membocorkan HPP atau resep bahan. Pembeli kini dapat memilih varian/racikan + catatan khusus per item langsung di Katalog WA, memisahkan baris keranjang untuk racikan berbeda, dan seluruh pilihan otomatis tercetak rapi di pesan WhatsApp `wa.me`.
    - **Panel Sapa Pelanggan & Follow-Up WhatsApp CRM (`/promo-crm?tab=CRM` — `crm-retention-engine.ts`, `CrmRetentionPanel.tsx`)**: Mendeteksi otomatis pelanggan yang lama tidak berkunjung (30+ hari) serta pelanggan setia (VIP) di tampilan CRM Paket Lite maupun Pro di seluruh 25 UMKM, lengkap dengan pemilih sisipan promo aktif dan tombol 1-klik **Sapa via WhatsApp** dengan pesan personal siap kirim.
26. **[FASE 26 — ARSITEKTUR HIBRIDA OPSI 2 (UPSTASH + ABLY + NEON), PENGUNCIAN ANTI-REBUTAN ATOMIK JADWAL & STOK SISA 1, NOTIFIKASI BACKUP KUSTOM, CACHE KATALOG MASTER & INSPEKTOR UPSTASH MASTER ADMIN]**:
    - **Tautan Nota & Laporan WA Anti-Cold-Start (`/dokumen/:token` — `public-doc-store.ts`)**: Memperbaiki tautan berbagi rincian belanja/laporan PDF & Excel ke WhatsApp agar tersimpan di Upstash Redis (`ka:pubdoc:*`, retensi **30 hari**, 0 wakeup Neon) dilengkapi fallback token bertanda tangan HMAC (`s1.*`) agar selalu dapat dibuka lintas instance Vercel.
    - **Notifikasi Gabungan Ably + Backup DB & Jam Backup Kustom (`ConnectionSyncBadge.tsx`, `daily-backup-scheduler.ts`)**: Menghapus bar peringatan backup bawah yang mengganggu, menggabungkan status Ably, riwayat log backup otomatis/manual (Berhasil/Proses/Gagal), tombol **Backup DB Manual**, serta pemilih **Jam Backup Kustom** langsung di panel status navbar, plus pelestarian posisi scroll sidebar di Web, PWA, dan Android APK.
    - **Audit Menu UMKM (Kost/Kontrakan & Urutan Sidebar) + Upgrade Landing Page UMKM (`sidebar-config.ts`, `PublicStorefrontView.tsx`, `StorefrontBookingModal.tsx`)**: Memperbaiki rute Daftar Penghuni Kost agar terpisah dari Kasbon, merapikan urutan sidebar lintas 25 UMKM (Ringkasan -> Transaksi -> Stok/Operasional/Keuangan -> Laporan), serta melengkapi landing page dengan Hero Slider profesional, galeri foto, booking jadwal tersinkron, pemesanan kue custom dengan pilihan isian, dan inquiry kamar kost.
    - **Penguncian Anti-Rebutan Atomik Jadwal & Stok Sisa 1 (`atomic-storefront-locks.ts`, `landing-routes.ts`, `PublicStorefrontView.tsx`, `StorefrontBookingModal.tsx`)**: Menerapkan kunci atomik Upstash `SET NX EX` (retensi **60 hari**, maks. **300 booking terakhir/UMKM**) untuk mencegah 2 pelanggan membooking jam yang sama di milidetik sama (pembeli ke-2 langsung menerima HTTP 409 + tombol jam langsung berubah menjadi *Isi*), serta counter stok atomik `DECRBY` + rollback `INCRBY` (`POST /api/public/toko/:slug/reserve-order`) untuk mencegah oversell barang sisa 1 (otomatis berubah jadi **Stok Habis** dan tersinkron ke perangkat pemilik via Ably `STOREFRONT_STOCK_UPDATE`, otomatis aktif kembali saat pemilik restok).
    - **Cache IndexedDB Katalog Master (~9rb Item) & Daftar Akun Tanpa Cache (`master-admin-catalog-cache.ts`, `MasterCatalogPanel.tsx`, `AccountManagementPanel.tsx`)**: Menambahkan cache IndexedDB *stale-while-revalidate* untuk ~9.000+ item Katalog Master Admin agar langsung tampil instan saat login berikutnya, sambil sengaja mempertahankan Menu Akun Master Admin tanpa cache browser (dengan indikator loading bersih, bukan angka 0).
    - **Inspektor Isi Data Upstash di Master Admin & Pembaruan Dokumentasi (`upstash-monitor.ts`, `RealtimeAblyMonitorPanel.tsx`, `MasterDocumentationPanel.tsx`)**: Menambahkan endpoint `GET /api/master/upstash-monitor` (khusus `MASTER_ADMIN`, 0 wakeup Neon) dan tab **Isi Data Upstash** di **Master Admin -> Monitor Ably & Upstash** agar Master Admin dapat memantau jumlah key aktif, ringkasan isi aman (booking 60 hari, kunci slot, stok live, nota WA 30 hari, catch-up 26 jam), serta sisa masa simpan (TTL) kapan saja, disertai pembaruan lengkap pemetaan 3-lapis dan batasan sistem di Dokumentasi Master.
27. **[FASE 27 — DIREKTORI PUBLIK PENGUNJUNG (`/jelajah`) + PWA PUBLIK, CUSTOM DOMAIN PER TOKO & MIGRASI DOMAIN UTAMA MASTER ADMIN, SERTA VERTIKAL PET SHOP LENGKAP (PRODUK, PENITIPAN, TREATMENT & BOOKING TERSINKRON)]**:
    - **Akses Pengunjung Publik & Direktori UMKM (`/jelajah`, `/direktori`, `GET /api/public/direktori`)**:
      - Pengunjung umum (tanpa akun/login) kini tidak perlu mencari tautan toko secara manual. Cukup buka **`/jelajah`** (atau klik **Jelajah Toko** di halaman depan maupun header halaman toko) untuk mencari produk, menu restoran, info rental, kost, lapangan, hingga layanan Pet Shop dari seluruh UMKM mitra yang mengaktifkan opsi **Tampilkan di Direktori Publik** (`showInPublicDirectory`), lengkap dengan pencarian kata kunci, filter kategori usaha, filter kota, filter **Bisa Booking Jadwal**, dan pratinjau barang/layanan unggulan tanpa pernah membocorkan HPP atau PII.
      - **Web vs PWA vs APK Pengunjung Publik**: Pengunjung publik dapat langsung memasang **PWA** (tombol **Pasang Aplikasi** di `/jelajah` & `/toko/:slug`) sehingga muncul seperti aplikasi di layar utama HP tanpa mengunduh APK pemilik/kasir. Aplikasi APK pemilik/pegawai tetap difokuskan untuk operasional internal (kasir, stok, bluetooth thermal, biometrik), sedangkan jika pengelola platform ingin merilis APK publik di Play Store, jalur `/jelajah` sudah siap dibungkus sebagai **Android TWA (Trusted Web Activity)** terpisah yang selalu menampilkan katalog & toko terbaru otomatis.
    - **Custom Domain per Toko & Migrasi Domain Utama di Master Admin (`url-helper.ts`, `middleware.ts`, `landing-routes.ts`, `MasterLandingPagesPanel.tsx`, `LandingConfigFormFields.tsx`)**:
      - Setiap toko dapat tetap memakai alamat bawaan sistem (`/toko/:slug` atau `slug.domainutama.id`) **ataupun** menautkan **Custom Domain sendiri** (contoh: `tokosaya.id`) melalui **Landing Page Usaha** maupun terpusat di **Master Admin -> Landing Page UMKM -> sub-tab `Domain Utama & Custom Domain`**.
      - Sistem menyediakan panduan DNS otomatis (**CNAME** ke target stabil seperti `cname.kasirakun.id` + **TXT** verifikasi `_kasirakun-verify.<domain>`), pengecekan DNS live (`POST /api/landing-page/verify-domain`), verifikasi/aktivasi/pencabutan dari Master Admin (`POST /api/master-admin/tenants/:tenantId/custom-domain/verify` dengan `AuditLog`), dan rewrite otomatis berdasarkan `Host` header (`GET /api/public/resolve-host` + `createSubdomainRewriteMiddleware`).
      - **Dampak Jika Domain Utama Sistem Pindah**: Master Admin cukup mengubah **Domain Utama Platform** dan **Mode URL** sekali di sub-tab `Domain Utama & Custom Domain` (`PUT /api/master-admin/domain-settings`). Seluruh toko yang memakai alamat bawaan (`/toko/:slug` atau subdomain `slug.<domain-utama>`) **otomatis mengikuti domain baru tanpa setel manual**. Untuk toko ber-Custom Domain: bila CNAME mereka diarahkan ke alias edge/hosting tetap (mis. `cname.vercel-dns.com` atau target CNAME bersama yang tetap), mereka juga **otomatis mengikuti**; hanya toko yang CNAME-nya masih menunjuk langsung ke nama domain lama yang perlu 1 kali pembaruan CNAME di registrar domain mereka.
    - **Vertikal UMKM Pet Shop Lengkap (`PET_SHOP` — `demoSeedsVerticals.ts`, `sidebar-config.ts`, `booking-engine.ts`, `ServicesAndProductionOps.tsx`, `PublicStorefrontView.tsx`)**:
      - Melengkapi modul **Pet Shop & Grooming** (`Paws & Whiskers Pet Care`) mencakup penjualan beragam **produk hewan peliharaan** (pakan kering/basah, pasir kucing, vitamin bulu & imun, sampo anti-jamur/kutu, pet cargo carrier), layanan **Treatment & Terapi Hewan** (medicated bath anti-jamur & kutu, paket telinga/kuku/dental), **Penitipan Hewan / Pet Hotel** (kandang AC & VIP Suite multi-malam), serta **Jadwal Booking Tersinkron**.
      - **100% Menggunakan Mesin & Pengaturan Jadwal Sebelumnya**: Seluruh antrean Grooming, Treatment, Penitipan Hewan (blokir `FULL_DAY` lintas malam), dan Booking Publik dari `/toko/:slug` langsung terhubung ke mesin penjadwalan yang sama (`DEFAULT_BOOKING_TIME_SLOTS`, `extractPublicBusySlots`, `hasScheduleSlotConflict`, `acquireScheduleSlotLocks`, `StorefrontBookingModal`), sehingga slot terisi otomatis sinkron dua arah antara operasional internal (`/operations/schedule`) dan halaman booking publik tanpa double-booking.

