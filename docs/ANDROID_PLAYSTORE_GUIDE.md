# Panduan APK Uji Coba & Rilis Google Play Store (`.aab`)

KasirAkun UMKM menggunakan arsitektur **Local-First + Mode Hemat Database Neon (`DAILY_SCHEDULED`, 00:00 WITA) + Live Delta Internet (SSE & Upstash Redis)**:
1. **Saat Login**: Aplikasi mengunduh snapshot data toko + bundle Master Katalog & Kategori ke perangkat (`IndexedDB` privat aplikasi Android) lalu langsung menyambung SSE + menarik catch-up harian 26 jam (0 query Neon).
2. **Operasional Harian & Pantauan Lintas Perangkat**: Seluruh fitur POS Retail Modern (bayar campur Tunai + QRIS Instan, EDC, Transfer Bank, tahan nota, struk kustom + cetak Bluetooth Thermal, Kartu Stok, Matriks Varian, Impor Excel `.xlsx`, Ubah Harga Massal, Marketplace, Biaya Rutin 1-Klik, Kunci Periode Akuntansi) bekerja 100% lokal tanpa membebani database Neon, sementara transaksi, stok, biaya, dan jurnal otomatis tampil realtime di HP Owner, Kasir lain, maupun Kitchen (KDS) lintas jaringan lewat internet (terlihat pada indikator **`Hemat DB · Live`** di pojok atas Navbar).
3. **Jam Backup Harian**: Seluruh transaksi, stok, dan pengaturan baru otomatis tersimpan di snapshot `Tenant.settings` JSONB lalu dikirim serentak ke server Vercel/Neon pada pukul **00:00 WITA** (atau susul otomatis keesokan hari jika perangkat mati, plus tombol **Backup DB** kapan saja).

### Izin Android & Dukungan Printer Bluetooth Thermal (Android 12+)
Pipeline `.github/workflows/android-playstore-aab.yml` secara otomatis menyuntikkan izin berikut ke `AndroidManifest.xml` setiap kali build APK/AAB dijalankan:
- **Kamera (`CAMERA`)**: untuk scan barcode produk & pendaftaran wajah absensi pegawai.
- **Biometrik (`USE_BIOMETRIC`)**: untuk login sidik jari/FaceID dan kunci layar ganti shift.
- **Printer Bluetooth Thermal Android 12+ (`BLUETOOTH_CONNECT`, `BLUETOOTH_SCAN` dengan `usesPermissionFlags="neverForLocation"`)** serta dukungan kompatibilitas **Android 11 ke bawah (`BLUETOOTH` & `BLUETOOTH_ADMIN` dengan `maxSdkVersion="30"`)**.
- **Fitur Hardware Opsional (`android.hardware.bluetooth` & `bluetooth_le` dengan `required="false"`)**: agar perangkat tablet/Chromebook tanpa modul Bluetooth tetap kompatibel di Google Play Store dan tidak membutuhkan izin Lokasi sensitif.

---

## A. Cara Build & Download APK Uji Coba Terbaru (Tanpa Install Android Studio)
File `.aab` adalah format khusus Play Store dan tidak bisa langsung diinstal di HP. Setiap kali ada pembaruan kode aplikasi di repositori, build ulang workflow agar APK dan AAB memuat fitur terbaru:

1. Pastikan kode terbaru sudah di-push ke **GitHub** Anda.
2. Buka repositori GitHub Anda -> klik tab **Actions** di menu atas.
3. Di sidebar kiri, klik **Build Android APK Uji Coba & Play Store AAB**.
4. Klik tombol **Run workflow**:
   - **`api_base_url`**: isi URL produksi Vercel Anda (contoh: `https://kasirakun.vercel.app`, tanpa garis miring di belakang).
   - **`version_name`**: isi versi rilis (contoh: `1.0.0` untuk rilis awal, lalu naikkan ke `1.1.0` / `1.2.0` saat update).
   - **`version_code`**: isi angka bulat yang **selalu naik** setiap kali rilis baru ke Play Store (contoh: `1`, lalu `2`, `3`, dst.).
5. Tunggu ~4-6 menit sampai ikon status berubah menjadi hijau.
6. Scroll ke bagian paling bawah halaman workflow run (**Artifacts**), lalu unduh:
   - **`kasirakun-umkm-v...-ujicoba-apk`** -> ekstrak ZIP-nya untuk mendapatkan **`app-debug.apk`**.
7. Kirim `app-debug.apk` ke HP Android Anda (via WhatsApp/Google Drive/USB), ketuk file APK -> izinkan **Install dari sumber tidak dikenal**, dan aplikasi siap diuji langsung bersama printer Bluetooth Thermal 58mm/80mm!

---

## B. Mekanisme & Tutorial Rilis ke Google Play Store

### Langkah 1 — Daftar Akun Google Play Console
1. Buka `https://play.google.com/console` dan daftar akun Developer (biaya pendaftaran resmi Google sekali bayar US$25).
2. Verifikasi identitas KTP/Paspor atau data badan usaha (jika akun Organisasi/PT/CV).

### Langkah 2 — Buat Kunci Penandatanganan (Keystore `.jks`)
Play Store wajib menerima `.aab` yang ditandatangani dengan keystore milik Anda (jangan sampai hilang untuk update di masa depan!):
```bash
keytool -genkey -v -keystore kasirakun-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias kasirakun
```
Lalu encode keystore ke base64 dan simpan di **GitHub Repo -> Settings -> Secrets and variables -> Actions**:
- `ANDROID_KEYSTORE_BASE64`: hasil `base64 -w 0 kasirakun-release.jks`
- `ANDROID_KEYSTORE_PASSWORD`: password keystore Anda
- `ANDROID_KEY_ALIAS`: `kasirakun`
- `ANDROID_KEY_PASSWORD`: password key Anda

Setelah itu jalankan ulang workflow **Build Android APK Uji Coba & Play Store AAB**, lalu unduh artefak **`kasirakun-umkm-v1.0.0-playstore-aab`** (`app-release.aab` sudah otomatis ditandatangani).

### Langkah 3 — Siapkan Aset & Kepatuhan di Play Console
1. **Create App**: Nama `KasirAkun UMKM`, Bahasa Indonesia, App (Gratis).
2. **Store Listing**:
   - Ikon aplikasi `512x512 px` (PNG, bisa pakai `public/pwa-512x512.png`).
   - Feature Graphic `1024x500 px`.
   - Minimal 2–4 screenshot layar HP aplikasi (Dashboard, Kasir POS Barcode, Katalog, Laporan Keuangan).
   - Deskripsi singkat & lengkap dalam Bahasa Indonesia.
3. **App Content (Wajib)**:
   - **Privacy Policy**: tautkan URL halaman kebijakan privasi di website Vercel Anda (misal `https://kasirakun.vercel.app/privacy` atau `/help`).
   - **Data Safety**: deklarasikan bahwa aplikasi mengumpulkan Email/Nama untuk autentikasi akun, izin Kamera khusus scan barcode/absensi wajah, serta izin Bluetooth (`neverForLocation`) khusus koneksi printer struk thermal tanpa mengakses lokasi GPS.
   - **App Access**: cantumkan 1 akun uji coba/demo (misal tombol demo atau kredensial reviewer) agar tim review Google bisa login & mengetes fitur POS.
   - **Content Rating**: isi kuesioner IARC (umumnya keluar rating `3+`).

### Langkah 4 — Uji Tertutup (Jika Akun Personal Baru) & Publish
- **Akun Personal Baru (setelah Nov 2023)**: Google mewajibkan **Closed Testing** minimal **12 tester opted-in selama 14 hari berturut-turut** sebelum tombol **Apply for Production** terbuka.
- **Akun Organisasi (D-U-N-S Number)** atau akun lama: bisa langsung upload `app-release.aab` ke menu **Testing -> Internal testing** (untuk tes cepat di tim Anda) lalu langsung ke **Production -> Create new release**.
- Waktu review Google Play rata-rata 2–7 hari kerja sebelum aplikasi live di Play Store.
