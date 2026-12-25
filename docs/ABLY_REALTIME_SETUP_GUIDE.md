# Panduan Pengaturan Ably Free (Realtime Multi-Perangkat 0 Query Neon)

KasirAkun UMKM menggunakan **Ably Free (Push SSE)** sebagai jalur sinkronisasi live antarperangkat utama (menggantikan polling Upstash Redis) sehingga **50+ UMKM aktif** dapat memantau transaksi POS, stok, biaya, retur, void, laporan keuangan, dan Kitchen Display (KDS) secara realtime **lintas jaringan** dengan **0 query ke database Neon PostgreSQL**.

## Kenapa Ably Free + Aturan Otomatis >= 2 Perangkat?
- **Kuota Gratis Besar:** **6.000.000 pesan/bulan** dan **200 koneksi simultan**, berbasis **Push murni** (0 pesan terpakai saat toko sedang sepi).
- **Aturan Hemat Otomatis (Smart 2-Device Gate):**
  - Jika sebuah UMKM hanya membuka **1 perangkat**, Ably **otomatis tidur** (0 koneksi Ably, 0 pesan Ably). Data tersimpan aman 100% di penyimpanan lokal perangkat dan dibackup otomatis saat jadwal harian (`00:00 WITA`).
  - Begitu **perangkat ke-2** (misal HP Owner, Kasir 2, Pegawai Konfirmasi, atau Dapur) masuk dengan `tenantId` yang sama, server otomatis menerbitkan token baca sementara (HS256 JWT, berlaku 50 menit) dan kedua perangkat langsung tersambung ke Ably Push (`Hemat DB · Live (2)` — tombol biru di Navbar).
  - Saat perangkat ke-2 ditutup, perangkat ke-1 otomatis melepas koneksi Ably dan kembali ke mode lokal (`Hemat DB · 1 Perangkat`).

---

## Langkah Membuat Akun Ably Free & Memasang `ABLY_API_KEY` (5 Menit)

1. **Buat Akun Ably Gratis**
   - Buka [https://ably.com/signup](https://ably.com/signup) lalu daftar dengan email, Google, atau GitHub.
   - Pilih paket **Free** (tanpa kartu kredit).

2. **Buat Aplikasi Baru**
   - Di Dashboard Ably, klik **Create New App**.
   - Isi nama aplikasi, misalnya: `kasirakun-umkm`, lalu klik **Create**.

3. **Salin API Key (`ABLY_API_KEY`)**
   - Masuk ke aplikasi `kasirakun-umkm` -> klik tab **API Keys**.
   - Pada baris kunci **Root**, klik tombol **Copy** (formatnya `appId.keyId:secretKey`, contoh: `xVLyHw.abc123:SecretKeyPanjang...`).
   - Pastikan izin **publish**, **subscribe**, **history**, dan **stats** aktif (pada Root key bawaan, semua izin sudah aktif).

4. **Aktifkan Riwayat 24 Jam untuk Catch-Up (Opsional tapi Sangat Disarankan)**
   - Masih di Dashboard Ably -> klik tab **Settings** -> bagian **Channel rules** -> klik **Add new rule**.
   - Isi **Namespace or channel ID** dengan `kasirakun`.
   - Centang **Persisted** (Persist all messages / 24 jam) lalu simpan.
   - Dengan ini, HP Owner yang baru dibuka sore hari tetap otomatis menarik transaksi sejak pagi tanpa membangunkan Neon DB.

5. **Pasang di Vercel Environment Variables & Redeploy**
   - Buka proyek Vercel Anda -> **Settings -> Environment Variables**.
   - Tambahkan variabel baru:
     - **Key:** `ABLY_API_KEY`
     - **Value:** *(tempel Root API Key dari langkah 3)*
     - **Environment:** centang *Production*, *Preview*, dan *Development*.
   - Klik **Save**, lalu buka tab **Deployments** -> klik titik tiga pada deployment terbaru -> **Redeploy**.

6. **Verifikasi di Master Admin**
   - Login sebagai **Master Admin** -> menu **Sistem & Cloud -> Monitor Ably & Perangkat** -> klik **Uji Koneksi Ably** untuk melihat status **Ably Terhubung**, latensi (ms), sisa kuota dari 6.000.000 pesan/bulan, koneksi simultan (batas 200), dan tabel perangkat online per UMKM.
   - Menu **API, Secret & Diagnostik** (Brankas Env) dan **Cek Status Env & SSE** juga sudah menampilkan `ABLY_API_KEY` sebagai engine realtime utama beserta uji koneksi live ke `rest.ably.io` (Upstash Redis cukup sebagai cadangan opsional dan boleh dikosongkan bila Ably aktif).

---

## Cakupan 100% Ably Push (0 Query Neon DB)
- **Internal UMKM (`kasirakun:tenant:<tenantId>`):** Kasir POS, HP Owner (Dashboard/Laporan/Stok/Jurnal), Kitchen Display (KDS), Pegawai Konfirmasi QR, dan Daily Catch-Up — aktif otomatis saat **>= 2 perangkat online** di UMKM yang sama.
- **Halaman Publik (`kasirakun:display:<branchId>` & `kasirakun:order:<orderId>`):** Layar Pelanggan dan halaman status pesanan di HP tamu QR Meja otomatis meminta token baca-saja sementara lewat `GET /api/realtime/public-token` dan tersambung langsung ke Ably Push (dengan perpanjangan token otomatis & fallback ke SSE server bila `ABLY_API_KEY` belum diisi).
- **Antrean Kirim Ulang Persisten (*Realtime Outbox Queue*):** Jika perangkat pengirim (misal kasir) terputus internet sesaat maupun > 5 menit saat transaksi, atau bahkan langsung menutup tab browser / PWA / aplikasi Android APK/AAB, pesan live tersimpan sinkron di penyimpanan lokal perangkat (berlaku 24 jam, batas 120 pesan, tanpa menyimpan token rahasia) dan otomatis dikirim ulang berurutan (FIFO) ke Ably begitu internet kembali atau aplikasi dibuka ulang.

## Keamanan Kredensial
- `ABLY_API_KEY` hanya disimpan di server (`process.env.ABLY_API_KEY`) dan **tidak pernah dikirim** ke browser, PWA, maupun aplikasi Android APK/AAB.
- Setiap perangkat UMKM menerima **Ably JWT sementara** (berlaku 50 menit) dengan hak akses **hanya baca (`subscribe`)** khusus pada channel usahanya sendiri (`kasirakun:tenant:<tenantId>`).
- Endpoint token publik (`/api/realtime/public-token`) **hanya** mengizinkan channel `display:*` dan `order:*` (berlaku 20 menit, baca-saja) dan menolak `tenant:*` maupun `user:*` dengan `403 Forbidden`.
- Antrean lokal (*Realtime Outbox*) **tidak pernah menyimpan token sesi/rahasia** di disk; pengiriman ulang selalu memakai token sesi aktif saat perangkat online kembali.
- Semua pengiriman data (`POST /api/realtime/events`) tetap melewati validasi sesi dan isolasi tenant di server KasirAkun.
- **Kepatuhan Ably MAU Pricing (`clientType=server`):** Seluruh request REST dari server (publish, history, dan cek kuota `/stats`) otomatis mengirim `?clientType=server` agar kompatibel dengan akun Ably MAU terbaru (mencegah error `HTTP 401 · kode 40169`) sekaligus tidak ikut dihitung ke kuota MAU.
- **Rotasi Kunci:** Jika Root API Key pernah dibagikan atau terekspos di log/chat, segera buat key baru di **Ably Dashboard -> App -> API Keys**, revoke key lama, lalu perbarui `ABLY_API_KEY` di Vercel dan lakukan Redeploy.
