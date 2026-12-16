# Panduan APK Uji Coba & Rilis Google Play Store (`.aab`)

KasirAkun UMKM menggunakan arsitektur **Local-First + Single Daily Backup Sync**:
1. **Saat Login**: Aplikasi mengunduh data toko + bundle Master Katalog & Kategori ke perangkat (`IndexedDB`).
2. **Operasional Harian**: Kasir POS, scan barcode, dan tambah barang bekerja 100% lokal tanpa membebani database Neon.
3. **Jam Backup Harian**: Data transaksi & perubahan stok dikirim serentak ke server Vercel/Neon pada jam backup yang diatur di **Pengaturan -> Paket & Opsi Lanjutan**.

---

## A. Cara Download APK Uji Coba (Tanpa Install Android Studio)
File `.aab` adalah format khusus Play Store dan tidak bisa langsung diinstal di HP. Untuk mencoba di HP Android Anda:

1. Pastikan kode terbaru sudah di-push ke **GitHub** Anda.
2. Buka repositori GitHub Anda -> klik tab **Actions** di menu atas.
3. Di sidebar kiri, klik **Build Android APK Uji Coba & Play Store AAB**.
4. Klik tombol **Run workflow**:
   - **`api_base_url`**: isi URL produksi Vercel Anda (contoh: `https://kasirakun.vercel.app`, tanpa garis miring di belakang).
   - **`version_name`**: biarkan `1.0.0`.
   - **`version_code`**: biarkan `1`.
5. Tunggu ~4–6 menit sampai ikon status berubah menjadi hijau.
6. Scroll ke bagian paling bawah halaman workflow run (**Artifacts**), lalu unduh:
   - **`kasirakun-umkm-v1.0.0-ujicoba-apk`** -> ekstrak ZIP-nya untuk mendapatkan **`app-debug.apk`**.
7. Kirim `app-debug.apk` ke HP Android Anda (via WhatsApp/Google Drive/USB), ketuk file APK -> izinkan **Install dari sumber tidak dikenal**, dan aplikasi siap diuji langsung!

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
   - **Data Safety**: deklarasikan bahwa aplikasi mengumpulkan Email/Nama untuk autentikasi akun, serta izin Kamera digunakan khusus untuk scan barcode produk.
   - **App Access**: cantumkan 1 akun uji coba/demo (misal tombol demo atau kredensial reviewer) agar tim review Google bisa login & mengetes fitur POS.
   - **Content Rating**: isi kuesioner IARC (umumnya keluar rating `3+`).

### Langkah 4 — Uji Tertutup (Jika Akun Personal Baru) & Publish
- **Akun Personal Baru (setelah Nov 2023)**: Google mewajibkan **Closed Testing** minimal **12 tester opted-in selama 14 hari berturut-turut** sebelum tombol **Apply for Production** terbuka.
- **Akun Organisasi (D-U-N-S Number)** atau akun lama: bisa langsung upload `app-release.aab` ke menu **Testing -> Internal testing** (untuk tes cepat di tim Anda) lalu langsung ke **Production -> Create new release**.
- Waktu review Google Play rata-rata 2–7 hari kerja sebelum aplikasi live di Play Store.
