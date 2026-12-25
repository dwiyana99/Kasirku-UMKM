# Panduan Deploy KasirAkun UMKM ke Vercel (100% Lewat Browser, Tanpa Terminal)

Panduan ringkas ini dibuat untuk deploy langsung dari browser tanpa terminal. Untuk dokumentasi lengkap (termasuk Master Prompt awal-akhir, matriks 25 UMKM, setting otomatis 2-arah Master Vault, Google Apps Script, dan build Android Play Store AAB), lihat **`/docs/KASIRAKUN_MASTER_DOCUMENTATION.md`** atau buka menu **Konsol Master Admin -> Dokumentasi & Panduan**.

> **Otomatisasi Skema Database**: Proses build di Vercel sudah **otomatis membuat seluruh tabel aplikasi, Better Auth, dan Master Vault di Neon PostgreSQL** (`prisma db push` berjalan otomatis saat Anda klik **Deploy** di Vercel).

---

## Ringkasan 22 Environment Variables Resmi KasirAkun UMKM

Seluruh 22 variabel ini juga terdaftar lengkap di **Konsol Master Admin -> API, Secret & Diagnostik** untuk pencadangan terenkripsi (AES-256-GCM) dan sinkronisasi 2-arah Neon <-> Vercel <-> AI Studio.

| No | Bagian | Nama Variable | Status | Dari Mana Mengambilnya |
|---:|---|---|---|---|
| 1 | **Neon Database** | `DATABASE_URL` | Wajib | Neon Console -> Connect -> Pooled aktif (`-pooler`) |
| 2 | **Neon Database** | `DIRECT_URL` | Wajib | Neon Console -> Connect -> Pooled mati (tanpa `-pooler`) |
| 3 | **Neon Object Storage** | `AWS_ENDPOINT_URL_S3` | Wajib | Neon Console -> Object Storage -> Endpoint S3 |
| 4 | **Neon Object Storage** | `AWS_REGION` | Wajib | Region proyek Neon Anda (misal `ap-southeast-1`) |
| 5 | **Neon Object Storage** | `AWS_ACCESS_KEY_ID` | Wajib | Neon Console -> Object Storage -> Credentials (`nak_live_...`) |
| 6 | **Neon Object Storage** | `AWS_SECRET_ACCESS_KEY` | Wajib | Neon Console -> Object Storage -> Credentials (`nsk_live_...`) |
| 7 | **Neon Object Storage** | `S3_BUCKET` | Wajib | Nama bucket Neon Anda (misal `kasirakun-assets`) |
| 8 | **Better Auth (Neon)** | `BETTER_AUTH_SECRET` | Wajib | Buka `generate-secret.vercel.app/32` lalu copy |
| 9 | **Better Auth (Neon)** | `BETTER_AUTH_URL` | Wajib | URL Vercel Anda tanpa `/` akhir (misal `https://kasirakun-umkm.vercel.app`) |
| 10 | **Master Admin** | `MASTER_ADMIN_EMAIL` | Wajib | Email login Master Admin Anda |
| 11 | **Master Admin** | `MASTER_ADMIN_GOOGLE_EMAIL` | Opsional | Email Gmail login Google Master (default: `dwiyana99@gmail.com`) |
| 12 | **Master Admin** | `MASTER_ADMIN_PASSWORD` | Wajib | Password kuat Master Admin Anda (min. 10 karakter) |
| 13 | **Login Google** | `GOOGLE_CLIENT_ID` | Disarankan | Google Cloud Console -> Credentials -> Web Client ID |
| 14 | **Login Google** | `GOOGLE_CLIENT_SECRET` | Disarankan | Google Cloud Console -> Credentials -> Web Client Secret |
| 15 | **DOKU QRIS Master** | `DOKU_CLIENT_ID` | Wajib Jualan | DOKU Back Office (`dashboard.doku.com`) -> Integration -> Credentials |
| 16 | **DOKU QRIS Master** | `DOKU_SECRET_KEY` | Wajib Jualan | DOKU Back Office -> Integration -> Credentials (`SK-...`) |
| 17 | **DOKU QRIS Master** | `DOKU_ENVIRONMENT` | Wajib Jualan | `SANDBOX` (uji coba) atau `PRODUCTION` (live) |
| 18 | **WhatsApp Fonnte** | `FONNTE_TOKEN` | Disarankan | Fonnte Dashboard (`md.fonnte.com`) -> Device -> Token |
| 19 | **Cloudflare Turnstile** | `TURNSTILE_SITE_KEY` | Opsional | Cloudflare Dashboard -> Turnstile -> Add Widget -> Site Key |
| 20 | **Cloudflare Turnstile** | `TURNSTILE_SECRET_KEY` | Opsional | Cloudflare Dashboard -> Turnstile -> Secret Key |
| 21 | **Upstash Redis REST** | `UPSTASH_REDIS_REST_URL` | Disarankan | Upstash Console (`console.upstash.com`) -> REST API -> URL (SSE 0-query Neon) |
| 22 | **Upstash Redis REST** | `UPSTASH_REDIS_REST_TOKEN` | Disarankan | Upstash Console -> REST API -> Token |

---

## Tahap 1 — Kirim Kode Proyek ke GitHub (100% dari Browser)

1. Buka [github.com](https://github.com) lalu login.
2. Klik **Save to GitHub / Push to GitHub** di editor aplikasi, buat repositori baru (contoh: `kasirakun-umkm`, pilih **Private**), lalu klik **Create & Push**.

---

## Tahap 2 — Buat Database & Object Storage di Neon (Lewat Browser)

1. Buka [console.neon.tech](https://console.neon.tech) -> klik **New Project** -> pilih Region **AWS Asia Pacific (Singapore) / `ap-southeast-1`**.
2. Klik **Connect**:
   - Centang **Connection pooling AKTIF** -> salin sebagai **`DATABASE_URL`**.
   - Matikan **Connection pooling** -> salin sebagai **`DIRECT_URL`**.
3. Di sidebar proyek Neon (branch `main`), buka **Object Storage**:
   - Klik **Create Bucket** -> beri nama `kasirakun-assets` (`S3_BUCKET`).
   - Buka **Credentials** -> **Create Access Key** -> salin `AWS_ENDPOINT_URL_S3`, `AWS_REGION`, `AWS_ACCESS_KEY_ID`, dan `AWS_SECRET_ACCESS_KEY`.

---

## Tahap 3 — Siapkan Better Auth, DOKU QRIS, Fonnte & Upstash Redis

1. **`BETTER_AUTH_SECRET`**: Buka [generate-secret.vercel.app/32](https://generate-secret.vercel.app/32) lalu salin.
2. **DOKU QRIS Dinamis** ([dashboard.doku.com](https://dashboard.doku.com)):
   - Pilih mode **Sandbox** atau **Production** -> **Integration -> Credentials**.
   - Salin **Client-Id** (`DOKU_CLIENT_ID`), **Secret Key** (`DOKU_SECRET_KEY`), dan isi `DOKU_ENVIRONMENT` (`SANDBOX` atau `PRODUCTION`).
3. **WhatsApp Fonnte** ([md.fonnte.com](https://md.fonnte.com)):
   - **Device -> Add Device** -> hubungkan nomor WA via QR -> salin **Token** (`FONNTE_TOKEN`).
4. **Ably Free Realtime Push** ([ably.com/signup](https://ably.com/signup)) *(Sangat disarankan untuk 50+ UMKM agar Owner, Kasir, Layar Pelanggan, KDS & QR Meja tetap real-time tanpa membangunkan Neon DB — gratis 6 juta pesan/bulan & 200 koneksi simultan, otomatis aktif hanya saat ≥2 perangkat online per UMKM)*:
   - **Create New App** (`kasirakun-umkm`) -> tab **API Keys** -> salin **Root API Key** (`appId.keyId:secretKey`) ke variabel `ABLY_API_KEY` di Vercel.
   - Panduan lengkap ada di `docs/ABLY_REALTIME_SETUP_GUIDE.md` dan tab **Monitor Ably & Perangkat** di Konsol Master Admin. *(Upstash Redis REST opsional tidak lagi wajib bila `ABLY_API_KEY` sudah diisi.)*

---

## Tahap 4 — Deploy di Vercel & Pasang Webhook

1. Buka [vercel.com](https://vercel.com) -> **Add New... -> Project** -> Import repositori `kasirakun-umkm`.
2. Masukkan variabel lingkungan di bagian **Environment Variables**, lalu klik **Deploy**.
3. Setelah deploy berhasil, pastikan `BETTER_AUTH_URL` sama persis dengan domain produksi Vercel Anda (tanpa `/` di akhir). Jika berubah, perbarui lalu **Redeploy**.
4. **Pasang Notification URL DOKU**:
   - Di DOKU Back Office -> **Configuration / Webhook**, tempel:
     `https://DOMAIN-VERCEL-ANDA/api/webhooks/payment/doku/master`
5. **Aktifkan Login Google**:
   - Di [console.cloud.google.com/apis/credentials](https://console.cloud.google.com/apis/credentials) -> OAuth Client ID (Web) -> isi *Authorized redirect URIs*:
     `https://DOMAIN-VERCEL-ANDA/api/auth/callback/google`
   - Masukkan `GOOGLE_CLIENT_ID` & `GOOGLE_CLIENT_SECRET` di Vercel -> **Redeploy**.

---

## Tahap 5 — Verifikasi Kesehatan & Sinkronisasi 2-Arah

1. Akses `https://DOMAIN-VERCEL-ANDA/api/health` dan `https://DOMAIN-VERCEL-ANDA/api/auth/diagnostics` di browser.
2. Login ke `/login` -> tab **Master Admin** -> buka menu **API, Secret & Diagnostik** untuk menyimpan seluruh 22 key ke Brankas Neon (enkripsi AES-256-GCM) sehingga bisa dibackup kapan saja.
3. Buka menu **Dokumentasi & Panduan** di Konsol Master Admin untuk mengunduh dokumentasi lengkap (`.md`) maupun Google Apps Script (`.gs`).
