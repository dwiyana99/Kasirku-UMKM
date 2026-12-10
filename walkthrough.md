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
- `/src/pages/PosPage.tsx`

### Issues Resolved

| Severity | Finding & File | Remediation |
| --- | --- | --- |
| Critical | Penggunaan string kunci kriptografi fallback statis pada penandatanganan sesi, enkripsi kunci AES-256-GCM lokal, dan verifikasi webhook QRIS saat variabel lingkungan belum disetel (`server.ts`, `src/lib/db/tenant-db.ts`, `src/lib/payments/crypto.ts`) | Membuat pengelola kunci runtime (`src/lib/security/runtime-secret.ts`) yang membangkitkan kunci acak 256-bit via `crypto.randomBytes(32)` dengan izin berkas ketat `0o600` per lingkungan, serta menolak token yang ditandatangani dengan literal lama. |
| Critical | Endpoint sesi pembayaran POS, generasi QRIS dinamis, dan reset Customer Facing Display dapat dipanggil tanpa token sesi terautentikasi (`server.ts`, `src/server/payment-routes.ts`, `src/pages/PosPage.tsx`) | Memaksa pemeriksaan sesi `Bearer` dan `assertTenantAccess` pada `/api/payments/create-session`, `/api/payments/verify-auto`, `/api/qris/generate`, dan `/api/payments/customer-display/:branchId/reset`, serta memperbarui klien POS untuk mengirim header otorisasi secara konsisten. |
| High | Kebocoran properti akun sensitif (`passwordHash`) dan email pelanggan pada respons endpoint demo instan, approval demo, status langganan, dan cek status transaksi counter (`server.ts`, `src/server/payment-routes.ts`) | Menerapkan `sanitizeCustomerForApi`, `sanitizePublicPaymentStatus`, dan `sanitizeSubscriptionInvoiceForSession` untuk memangkas `passwordHash`, payload webhook mentah, nomor E-Wallet, dan `customerEmail` bagi pemanggil tanpa sesi pemilik atau Master Admin. |
| High | Ketiadaan pembatasan laju percobaan login/pemulihan akun dan target `postMessage` wildcard `'*'` pada jendela callback OAuth popup (`server.ts`) | Menambahkan rate limiter sliding-window (maksimal 40 permintaan per 15 menit per IP+rute dengan header `Retry-After`) pada endpoint login, lupa sandi, pemulihan akun, dan registrasi demo, serta mengunci `window.opener.postMessage` ke `window.location.origin`. |
| Medium | Ketiadaan header keamanan HTTP standar dan penggunaan mutasi `innerHTML` langsung pada kontainer pemindai kamera (`server.ts`, `src/components/BarcodeScannerModal.tsx`) | Menambahkan `app.disable('x-powered-by')` serta header `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, dan `Permissions-Policy`, serta mengganti `innerHTML = ''` dengan `replaceChildren()`. |
| Medium | Potensi penimpaan daftar hasil pencarian Katalog Pusat oleh respons sinkronisasi yang lebih lambat (`src/components/master/MasterCatalogPanel.tsx`) | Menambahkan pengurutan nomor permintaan monotonik (`requestSeqRef`), pembatalan permintaan lama via `AbortController`, dan pemicu muat ulang berbasis state terkini (`refreshTick`). |

### Safeguards Verified

| Area | Implementation |
| --- | --- |
| Katalog Pusat 50.000 Produk | Skema PostgreSQL Neon (`master_catalog_products` & `master_catalog_sync_state`) lengkap dengan indeks B-Tree pada `barcode` (UNIQUE), `category_name`, `brand`, `normalized_name text_pattern_ops`, `[vertical_scope, category_name]`, dan indeks trigram `pg_trgm` opsional; didukung indeks lokal `O(1)` (`_master_catalog.json`) saat offline. |
| RBAC Konsol Master & Lookup POS | Seluruh rute `/api/master/catalog/*` (stats, daftar, sync 1-klik, impor CSV, tambah/ubah/hapus) dikunci khusus `MASTER_ADMIN` (`401`/`403`), sedangkan rute pencarian POS/katalog user (`/api/catalog/master/*`) mensyaratkan sesi terautentikasi. |
| Pelindungan Edit Admin saat Update 1-Klik | Sinkronisasi pusat (`syncFromCenter`) berjalan idempoten dan menjaga baris dengan `isAdminEdited: true` agar koreksi manual Master Admin tidak tertimpa saat update dari pusat. |
| Alur DB-First Scan & Tanpa Barcode | Pemindaian barcode dan pencarian nama memeriksa **Database Katalog Pusat** terlebih dahulu sebelum registry bawaan dan Open Food Facts; bila belum tersedia, kasir dapat memilih isi manual atau mode **Tanpa Barcode** tanpa menghasilkan kode acak palsu. |

## PoC Verification

Seluruh fitur baru dan perbaikan keamanan diverifikasi menggunakan suite pengujian otomatis, pemeriksaan tipe statis, build produksi, dan inspeksi browser Chromium langsung pada `http://localhost:3000`:

1. **Suite Pengujian Otomatis (`273/273` lulus di 23 suite):**
   - Menjalankan seluruh berkas uji melalui `npx --yes tsx --test $(find src -name '*.test.ts' | sort)`: total **273 pengujian lulus (`pass 273, fail 0`)**, termasuk `src/lib/catalog/master-catalog-db.test.ts` (lookup `O(1)` termasuk variasi nol depan, pencarian multi-token retail/bumbu/bahan baku, sinkronisasi 1-klik yang mempertahankan edit admin, impor CSV, dan lookup DB-first) serta `src/server/security-hardening.test.ts` (header keamanan HTTP, penolakan token bertanda tangan kunci statis lama, blokir `401` pada rute pembayaran/QRIS tanpa login, RBAC `MASTER_ADMIN`, sanitasi `passwordHash`, dan respons `429 Retry-After` pada rate limiter autentikasi).
2. **Kompilasi Produksi & Pemeriksaan Tipe:**
   - `compile_applet` dan `lint_applet` (`tsc --noEmit`) dijalankan beriringan setelah seluruh perubahan dan selesai tanpa error.
3. **Verifikasi Browser Langsung (`1440x900` & `390x844`):**
   - **Konsol Master Admin -> `Katalog Produk Pusat`**: tombol **Update Katalog Pusat (1-Klik)** berhasil menyinkronkan produk Indonesia (tercatat **197 / 50.000** produk terindeks, estimasi **0.16 MB**), pencarian `"Indomie"` menyaring tepat produk Indomie tanpa kebocoran baris lama, dan tata letak mobile `390x844` rapi tanpa luapan horizontal.
   - **Akun Demo Warung Sembako -> `Katalog Barang` -> `Tambah Barang`**: pencarian `"Saori"` via **Cari di Database** menemukan `Saori Saus Tiram 135 ml` (`8992770094117`) dari Database Katalog Pusat dan mengisi otomatis barcode, kategori, jenis, merek, ukuran, dan satuan secara akurat dengan **0 error dan 0 warning konsol**.
