# Security Summary

Audit keamanan menyeluruh telah dilakukan terhadap sistem KasirAkun UMKM mencakup batas otorisasi multi-tenant, integritas data database dan aturan Firestore, ketahanan integrasi pembayaran DOKU/QRIS, pengelolaan kuota dan log WhatsApp Fonnte, pencarian barcode eksternal, serta jaminan transaksi ACID pada buku besar akuntansi SAK EMKM.

### Reviewed Files

- `/server.ts`
- `/firestore.rules`
- `/src/server/payment-routes.ts`
- `/src/server/landing-routes.ts`
- `/src/context/AppContext.tsx`
- `/src/lib/saas/hybrid-pricing.ts`
- `/src/lib/saas/onboarding-service.ts`
- `/src/lib/payments/` (verifikasi signature webhook DOKU/Midtrans & simetri kunci)
- `/src/lib/db/` (isolasi tenant DEMO/REAL, optimistic concurrency control, kunci transaksi per-tenant)
- `/src/components/whatsapp/TenantWaChannelPanel.tsx`
- `/src/components/master/WaFonnteGatewayPanel.tsx`
- `/src/components/pos/QuickAddBarcodeProductModal.tsx`
- `/src/components/catalog/AddEditItemModal.tsx`
- `/src/pages/DemoHubPage.tsx`
- `/src/pages/OnboardingPage.tsx`

### Issues Resolved

| Severity | Finding & File | Remediation |
| --- | --- | --- |
| High | Ketidaksesuaian penegakan batas pengiriman pesan WhatsApp Fonnte di sisi server dan kebutuhan isolasi unduhan log antar-tenant (`server.ts`, `TenantWaChannelPanel.tsx`) | Penegakan kuota pesan bulanan WA Fonnte (`1.000` atau `10.000` pesan, atau kuota khusus yang disetujui Master Admin) dihitung dan diperiksa langsung pada server sebelum mengirim pesan melalui Fonnte, sedangkan pengunduhan berkas log `.log` dan `.json` diwajibkan memakai header `Authorization: Bearer` dengan pemeriksaan kepemilikan tenant dan konversi `Blob` terotentikasi di klien. |
| Medium | Risiko akses langsung tanpa batas di aturan Firestore serta celah sinkronisasi antara status transaksi dan pembukuan (`firestore.rules`, `server.ts`) | Aturan `firestore.rules` dikunci per-user dan per-tenant (`request.auth.uid == uid`), memastikan akun `DEMO` tidak dapat menulis atau mengakses partisi `REAL`, serta seluruh pencatatan jurnal akuntansi di server harus lolos validasi kesetimbangan `Debit === Kredit` sebelum disimpan. |
| Medium | Kegagalan resolusi tingkat kuota WA Fonnte saat masuk ke demo terkonfigurasi dan penyalahgunaan fallback barcode `899...` untuk barang curah tanpa barcode (`server.ts`, `DemoHubPage.tsx`, `AddEditItemModal.tsx`, `QuickAddBarcodeProductModal.tsx`) | Endpoint `/api/auth/demo-instant` dan `enterInstantDemo` kini menerapkan `waFonnteQuotaTier` dan `waFonnteMonthlyLimit` sesuai pilihan; barang tanpa barcode menyimpan string kosong (`barcodeQr: ''`) secara eksplisit tanpa menghasilkan nomor barcode acak, dan lookup eksternal hanya dipanggil sesuai permintaan ke Open Food Facts melalui proxy server (`/api/barcode/lookup/:code`) dengan sanitasi parameter ketat. |
| Low | Overflow horizontal CSS Grid pada layar ponsel `390x844` untuk daftar vertikal dan paket kartu geser (`DemoHubPage.tsx`, `OnboardingPage.tsx`) | Menambahkan kelas `grid-cols-1`, `min-w-0` pada anak kolom grid, serta `overflow-x-clip` pada kontainer halaman sehingga pergeseran kartu horizontal dengan sentuhan tetap berjalan mulus tanpa mendorong lebar viewport mobile melewati `390px`. |

### Safeguards Verified

| Area | Implementation |
| --- | --- |
| Isolasi Multi-Tenant & Sesi | Token sesi ditandatangani secara kriptografis (`signSessionToken` / `verifySessionToken`); akses data workspace memeriksa scope `DEMO` vs `REAL` dan ID pemilik akun (`assertTenantAccess`), serta penyimpanan file lokal memisahkan direktori `DEMO` dan `REAL`. |
| Keamanan Pembayaran & Webhook | Payload webhook DOKU/QRIS diverifikasi tanda tangan HMAC-SHA256 menggunakan pembandingan waktu konstan; biaya administrasi payment gateway dipisahkan (`2109 Titipan Biaya Admin PG` atau `6105 Beban MDR PG`) agar pendapatan (`4101 Omzet`) dan nilai tagihan tidak dapat dimanipulasi klien. |
| Enkripsi Kredensial Integrasi | Token/kunci rahasia gateway dan WhatsApp Fonnte dienkripsi di server memakai `AES-256-GCM` dengan IV acak per operasi, serta hanya versi tersamarkan (`maskSecretKey`) yang pernah ditampilkan ke antarmuka admin. |
| Transaksi ACID & Akuntansi | Setiap penulisan penting memakai kunci serialisasi per-tenant (`withTenantLock`), deteksi konflik versi serentak (`workspaceVersion` mengembalikan `HTTP 409 VERSION_CONFLICT`), deduplikasi `Idempotency-Key` (menolak perubahan payload kunci yang sama dengan `HTTP 409`), serta penolakan jurnal tidak seimbang (`HTTP 422`) secara atomik sebelum menulis ke penyimpanan. |
| Lookup Barcode & Sanitasi Input | Kode barcode dibersihkan dari karakter non-alfanumerik, dilayani dari 27 data bawaan GS1 Indonesia + cache lokal `kasirakun_learned_barcodes_v1`, dan lookup internet Open Food Facts melalui proxy server menyimpan cache hasil positif 24 jam dan negatif 15 menit tanpa membebani muat awal aplikasi. |
| Hak Akses Paket & Add-On | Penegakan modul dan batas cabang/staf/WA (`enforceWorkspacePlanEntitlements`) berjalan di server maupun klien untuk empat paket (`LITE` Rp49rb, `BASIC` Rp99rb, `PRO` Rp169rb, `EXPERT` Rp269rb), dan akun baru pada simulasi/real dimulai bersih (0 produk awal) hanya setelah invoice terverifikasi lunas (`VERIFIED_PAID`). |

## PoC Verification

Verifikasi fungsi inti, integritas keamanan, ACID, dan tampilan responsif dilakukan melalui unit test (`node:test`), pemeriksaan tipe (`tsc --noEmit`), build produksi (`vite build`), serta pengujian browser Chromium langsung pada `http://localhost:3000`:

1. **Suite Unit Test Otomatis (`57/57` lulus):**
   - Menjalankan `src/lib/all-in-one.test.ts`, `src/lib/payments/payments.test.ts`, `src/lib/db/acid-transaction-manager.test.ts`, `src/lib/saas/onboarding-service.test.ts`, `src/lib/catalog/barcode-catalog-lookup.test.ts`, `src/lib/catalog/taxonomy-hierarchy.test.ts`, dan `src/lib/db/tenant-db.test.ts`: seluruh 57 pengujian lulus (`pass 57, fail 0`).
   - Memverifikasi bahwa pembaruan serentak dua kasir menghasilkan `409 VERSION_CONFLICT`, `Idempotency-Key` identik melakukan replay aman sedangkan payload berbeda ditolak `409`, jurnal `Debit !== Kredit` ditolak `422` tanpa mengubah state, signature webhook DOKU yang dimodifikasi ditolak, dan seluruh 22 vertikal UMKM demo (termasuk `TOKO_RETAIL` sebagai Minimarket dengan 0 referensi Butik) terpetakan 1-ke-1 dengan benar.
2. **Verifikasi Build & Pemeriksaan Kode Statis:**
   - `compile_applet` dan `lint_applet` (`tsc --noEmit`) dieksekusi setelah perubahan terakhir dan selesai dengan kode keluar `0` tanpa galat.
3. **Verifikasi Browser Langsung Desktop (`1440x900`) & Mobile (`390x844`):**
   - `/demo` dan `/onboarding?mode=simulation` tampil dengan kartu jenis usaha dan paket langganan geser-horizontal yang mulus tanpa teks teknis berlebih, nol pesan error/warning pada konsol browser, serta ukuran lebar horizontal mobile presisi `scrollWidth: 390 === innerWidth: 390`.
   - Memilih `TOKO_RETAIL`, paket `PRO`, dan `ADDON_WA_FONNTE` kuota `10.000` pesan di `/demo` berhasil meluncurkan `"Minimarket & Retail Sentosa — Toko Retail & Minimarket · Paket PRO"` dengan kuota `10.000` pesan aktif di menu Pembayaran & QRIS (`/settings/custom-fields?tab=payments_wa`), dan modal tambah barang di `/pos` mendukung mode barcode kemasan maupun tanpa barcode (`Tanpa Barcode (Curah/Jajanan)`).
