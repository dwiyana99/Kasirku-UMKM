# Security Summary

Audit keamanan dan penguatan arsitektur menyeluruh telah dilakukan terhadap platform KasirAkun UMKM, mencakup penghapusan kunci rahasia fallback statis, pengetatan otorisasi endpoint pembayaran dan layar kasir, pembatasan laju autentikasi, sanitasi respons publik/demo, pengamanan origin popup OAuth, header keamanan HTTP, serta isolasi otorisasi Katalog Produk Pusat berskala 50.000 SKU di Neon PostgreSQL dan indeks lokal.

### Reviewed Files

- `/server.ts`
- `/src/lib/security/runtime-secret.ts`
- `/src/lib/db/tenant-db.ts`
- `/src/lib/payments/crypto.ts`
- `/src/server/payment-routes.ts`
- `/src/server/master-catalog-routes.ts`
- `/src/lib/catalog/master-catalog-db.ts`
- `/src/lib/catalog/barcode-catalog-lookup.ts`
- `/src/components/BarcodeScannerModal.tsx`
- `/src/components/master/MasterCatalogPanel.tsx`
- `/src/components/catalog/AddEditItemModal.tsx`
- `/src/components/pos/QuickAddBarcodeProductModal.tsx`
- `/src/server/auth-extra-routes.ts`
- `/src/server/system-logs-routes.ts`
- `/src/lib/security/system-activity-log.ts`
- `/src/lib/catalog/csv-catalog-importer.ts`
- `/src/components/master/SystemActivityLogsPanel.tsx`
- `/src/pages/LoginPage.tsx`
- `/src/pages/PosPage.tsx`

### Issues Resolved

| Severity | Finding & File | Remediation |
| --- | --- | --- |
| Critical | Penggunaan string kunci kriptografi fallback statis pada penandatanganan sesi, enkripsi kunci AES-256-GCM lokal, dan verifikasi webhook QRIS saat variabel lingkungan belum disetel (`server.ts`, `src/lib/db/tenant-db.ts`, `src/lib/payments/crypto.ts`) | Membuat pengelola kunci runtime (`src/lib/security/runtime-secret.ts`) yang membangkitkan kunci acak 256-bit via `crypto.randomBytes(32)` dengan izin berkas ketat `0o600` per lingkungan, serta menolak token yang ditandatangani dengan literal lama. |
| Critical | Endpoint sesi pembayaran POS, generasi QRIS dinamis, dan reset Customer Facing Display dapat dipanggil tanpa token sesi terautentikasi (`server.ts`, `src/server/payment-routes.ts`, `src/pages/PosPage.tsx`) | Memaksa pemeriksaan sesi `Bearer` dan `assertTenantAccess` pada `/api/payments/create-session`, `/api/payments/verify-auto`, `/api/qris/generate`, dan `/api/payments/customer-display/:branchId/reset`, serta memperbarui klien POS untuk mengirim header otorisasi secara konsisten. |
| High | Kebocoran properti akun sensitif (`passwordHash`) dan email pelanggan pada respons endpoint demo instan, approval demo, status langganan, dan cek status transaksi counter (`server.ts`, `src/server/payment-routes.ts`) | Menerapkan `sanitizeCustomerForApi`, `sanitizePublicPaymentStatus`, dan `sanitizeSubscriptionInvoiceForSession` untuk memangkas `passwordHash`, payload webhook mentah, nomor E-Wallet, dan `customerEmail` bagi pemanggil tanpa sesi pemilik atau Master Admin. |
| High | Ketiadaan pembatasan laju percobaan login/pemulihan akun dan target `postMessage` wildcard `'*'` pada jendela callback OAuth popup (`server.ts`) | Menambahkan rate limiter sliding-window (maksimal 40 permintaan per 15 menit per IP+rute dengan header `Retry-After`) pada endpoint login, OTP 6-digit, pairing QR lintas perangkat, lupa sandi, pemulihan akun, dan registrasi demo, serta mengunci `window.opener.postMessage` ke `window.location.origin`. |
| High | Risiko penggunaan kata sandi default Master Admin saat aplikasi dijalankan di produksi (`server.ts`) | Menegakkan penolakan fallback sandi default Master Admin saat `NODE_ENV=production` ketika `MASTER_ADMIN_PASSWORD` belum dikonfigurasi, sambil tetap menjaga akses preview pengembangan agar mudah diuji. |
| Medium | Ketiadaan header keamanan HTTP standar dan penggunaan mutasi `innerHTML` langsung pada kontainer pemindai kamera (`server.ts`, `src/components/BarcodeScannerModal.tsx`) | Menambahkan `app.disable('x-powered-by')` serta header `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, dan `Permissions-Policy`, serta mengganti `innerHTML = ''` dengan `replaceChildren()`. |
| Medium | Potensi penimpaan daftar hasil pencarian Katalog Pusat oleh respons sinkronisasi yang lebih lambat (`src/components/master/MasterCatalogPanel.tsx`) | Menambahkan pengurutan nomor permintaan monotonik (`requestSeqRef`), pembatalan permintaan lama via `AbortController`, dan pemicu muat ulang berbasis state terkini (`refreshTick`). |

### Safeguards Verified

| Area | Implementation |
| --- | --- |
| Metode Login Anti-Bentrok (OTP 6-Digit & QR Lintas Perangkat) | Rute `/api/auth/otp/request`, `/api/auth/otp/verify`, `/api/auth/qr-login/init`, `/api/auth/qr-login/approve`, dan `/api/auth/qr-login/status/:challengeId` menggunakan hash SHA-256 + `crypto.timingSafeEqual`, TTL singkat (OTP 5 menit maks 5 percobaan, QR 3 menit sekali pakai), pembatasan laju per IP, dan pengikatan persetujuan QR ke sesi pemilik/Master Admin terautentikasi. |
| Isolasi Akun Demo Bawaan | Endpoint `/api/auth/demo-instant` mengunci mutasi profil uji coba hanya untuk akun uji coba personal (`cust-demo-reg-*` / `cust-demo-apv-*`) agar perpindahan demo antar bidang usaha tidak menimpa template demo bawaan (seperti `cust-kost-griya`). |
| Log Aktivitas Sistem & Retensi 7 Hari + Arsip Neon Object Storage | Seluruh aktivitas pengguna, aksi Master Admin, percobaan login berhasil/gagal, dan error aplikasi dicatat di `system_activity_logs`, dibackup otomatis ke database setiap 6 jam, dibersihkan ketat bila melewati 7 hari, dapat diunduh (CSV/JSON) atau diarsipkan ke Neon Object Storage, dan seluruh rute `/api/master/system-logs/*` dikunci khusus `MASTER_ADMIN`. |
| Katalog Pusat Nullable Barcode & Impor CSV OpenFoodFacts | Kolom `barcode` pada `master_catalog_products` dibuat nullable (`IS NULLABLE = YES`) sesuai formulir opsional; impor CSV mendukung kolom multibahasa OpenFoodFacts (`product_name_id`/`_en`/`_fr`, 1.061 kolom TSV), menyaring fragmen multi-baris & nama kosong (`-`/`n/a`), mengelompokkan otomatis ke kategori UMKM Indonesia, serta memisahkan baris hanya-barcode untuk dilengkapi lewat pencarian web. |
| RBAC Konsol Master & Lookup POS | Seluruh rute `/api/master/catalog/*` dan `/api/master/system-logs/*` dikunci khusus `MASTER_ADMIN` (`401`/`403`), sedangkan rute pencarian POS/katalog user (`/api/catalog/master/*`) mensyaratkan sesi terautentikasi. |
| Pelindungan Edit Admin saat Update 1-Klik | Sinkronisasi pusat (`syncFromCenter`) berjalan idempoten dan menjaga baris dengan `isAdminEdited: true` agar koreksi manual Master Admin tidak tertimpa saat update dari pusat. |
| Audit Dependensi | Pemeriksaan dependensi menunjukkan tidak ada kerentanan runtime kritis pada server produksi; peringatan alat build/CLI yang bersifat dev-only dipantau terpisah tanpa mengekspos endpoint produksi. |

## PoC Verification

Seluruh fitur baru dan perbaikan keamanan diverifikasi menggunakan suite pengujian otomatis, pemeriksaan tipe statis, build produksi, uji API langsung, dan inspeksi browser Chromium pada `http://localhost:3000`:

1. **Suite Pengujian Otomatis (`362/362` lulus di 28 suite):**
   - Menjalankan seluruh berkas uji melalui `npx --yes tsx --test $(find src -name '*.test.ts' | sort)`: total **362 pengujian lulus (`pass 362, fail 0`)**, mencakup `csv-catalog-importer.test.ts` (termasuk format TSV multibahasa OpenFoodFacts & filter fragmen multi-baris), `system-activity-log.test.ts` (pencatatan log & pembersihan retensi 7 hari), `rental-billing-rules.test.ts` (aturan deposit opsional, denda keterlambatan opsional, serta warna tombol/label status bayar lebih awal vs jatuh tempo vs telat), `sidebar-config.test.ts` (pemisahan menu & sub-menu fungsional seluruh vertikal khusus sambil menjaga Warung Sembako & Toko Retail tetap utuh), dan `security-hardening.test.ts`.
2. **Verifikasi API & Database Langsung:**
   - **Login OTP 6-Digit (`/api/auth/otp/request` & `/api/auth/otp/verify`)** dan **QR Lintas Perangkat (`/api/auth/qr-login/init`)**: berhasil mengeluarkan kode 6 angka, memverifikasi sesi Master Admin, dan mencatat seluruh percobaan login ke `system_activity_logs`.
   - **Simpan Produk Katalog Tanpa Barcode (`barcode: ""`)**: `POST /api/master/catalog/items` berhasil mengembalikan `201 Created` (kolom nullable aktif penuh tanpa error wajib isi).
   - **Sinkronisasi CSV `openfoodfacts_export_1665982e.csv` (`/api/master/catalog/import-uploaded-csv`)**: mendeteksi otomatis format `OPENFOODFACTS` (1.061 kolom TSV), menyaring **9.634** baris valid, mengelompokkan **9.203** produk lengkap ke **13 kategori UMKM Indonesia** (tersinkron `8.099` baru + `1.104` diperbarui, total Katalog Pusat **10.569** produk), dan memisahkan **420** produk hanya-barcode untuk dilengkapi lewat pencarian Web/Google.
   - **Log Aktivitas & Backup 7 Hari (`/api/master/system-logs*`)**: backup lokal/DB berhasil dijalankan dengan retensi 7 hari, ekspor CSV berhasil mengunduh seluruh baris log terbaru, dan seluruh aktivitas Master Admin serta percobaan login tercatat transparan.
3. **Verifikasi Browser Langsung (`1440x900` & `390x844`):**
   - **Halaman Depan & Login**: bahasa ringkas non-teknis, tab **Email & Sandi**, **Kode 1x Pakai**, **QR Perangkat** (+ Google & Passkey) tampil rapi tanpa luapan horizontal (`0` error konsol).
   - **Konsol Master Admin -> `Katalog Produk Pusat` & `Log Aktivitas & Backup (7 Hari)`**: menampilkan **10.569 / 50.000** produk terindeks, filter per pengguna/peran/kategori/status, tombol Backup & Bersihkan >7 Hari, Unduh CSV/JSON, dan Simpan ke Neon Storage.
   - **Demo Kost & Kontrakan (`/kost/billing`)**: sidebar **`Kelola Kost`** terpisah menjadi 4 sub-menu (**Daftar Kamar**, **Penghuni Aktif**, **Tagihan & Bayar**, **Pengingat Tempo**); tombol **`Catat Bayar · Telat 4 hr`** berwarna merah membuka modal pembayaran seragam dengan **`Buat Tagihan`** lengkap dengan centang **Tambahkan Denda Keterlambatan (Opsional)** dan **penghitung sisa karakter (`0/120 · Sisa 120`)**, serta **0 error/warning konsol** dan **0 luapan horizontal** di desktop maupun mobile `390x844`.
   - **Demo Warung Sembako**: struktur sidebar orisinal (`Kasir POS Barcode`, `Katalog Barang`, `Gudang & Pembelian`) terverifikasi tetap utuh tanpa perubahan.

