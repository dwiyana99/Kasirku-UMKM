import React, { useEffect } from 'react';
import { ArrowLeft, FileText, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';

export type LegalDocMode = 'TERMS' | 'PRIVACY';

interface LegalSection {
  id: string;
  number: string;
  title: string;
  paragraphs: string[];
  bullets?: string[];
}

const EFFECTIVE_DATE = '1 Desember 2026';

const TERMS_SECTIONS: LegalSection[] = [
  {
    id: 'ruang-lingkup',
    number: '01',
    title: 'Ruang Lingkup Layanan',
    paragraphs: [
      'KasirAkun UMKM menyediakan layanan perangkat lunak berbasis awan (Software-as-a-Service / SaaS) untuk pencatatan kasir (POS), pengelolaan stok dan pembelian, manajemen operasional 25 jenis usaha UMKM, pembukuan keuangan, serta alat bantu perhitungan kepatuhan pajak Indonesia.',
      'Dengan mendaftar, mengakses, atau menggunakan layanan KasirAkun UMKM, Anda (selanjutnya disebut "Pengguna" atau "Pemilik Usaha") menyetujui seluruh ketentuan dalam dokumen ini sebagai perjanjian yang sah dan mengikat secara hukum sesuai peraturan perundang-undangan Republik Indonesia.',
    ],
  },
  {
    id: 'akun-dan-akses',
    number: '02',
    title: 'Akun, Keamanan & Pengelolaan Staf',
    paragraphs: [
      'Pemilik Usaha bertanggung jawab penuh atas kebenaran data pendaftaran, kerahasiaan kata sandi, PIN otorisasi kasir, serta seluruh aktivitas yang dilakukan oleh akun pemilik maupun akun staf/kasir yang dibuat di dalam ruang kerja (workspace) usaha.',
    ],
    bullets: [
      'Pengguna wajib segera mengubah kata sandi dan menghubungi tim dukungan jika mencurigai adanya akses tanpa izin.',
      'Pembagian hak akses staf (Kasir, Gudang, Staf Keuangan, Manajer) diatur langsung oleh Pemilik Usaha melalui fitur manajemen staf.',
      'Pengguna dilarang menyalahgunakan platform untuk transaksi ilegal, pencucian uang, penipuan, atau aktivitas yang melanggar hukum di Indonesia.',
    ],
  },
  {
    id: 'koneksi-dan-pihak-ketiga',
    number: '03',
    title: 'Koneksi Internet, Mode Offline & Integrasi Pihak Ketiga',
    paragraphs: [
      'KasirAkun UMKM berupaya menjaga ketersediaan sistem secara optimal, termasuk menyediakan penyimpanan lokal peramban (mode offline PWA) agar pencatatan transaksi kasir dasar tetap dapat berjalan saat koneksi internet toko terganggu.',
      'Meski demikian, kelancaran akses internet lokal, stabilitas perangkat pengguna (HP, tablet, komputer, printer thermal, scanner barcode), serta ketersediaan layanan pihak ketiga berada di luar kendali langsung kami.',
    ],
    bullets: [
      'Sinkronisasi Data Offline: Transaksi yang dicatat saat offline tersimpan di perangkat pengguna dan akan tersinkronisasi saat koneksi kembali stabil. Pengguna disarankan tidak menghapus data peramban (clear site data) sebelum sinkronisasi selesai.',
      'Pembayaran QRIS Dinamis (DOKU): Validasi pembayaran non-tunai dan pencairan dana (settlement) ke rekening usaha diproses oleh mitra penyelenggara pembayaran resmi (DOKU) sesuai syarat, jadwal pencairan, dan tarif MDR yang ditetapkan Bank Indonesia serta mitra terkait.',
      'Layanan WhatsApp & Gateway (wa.me / Fonnte): Pengiriman pesan otomatis melalui add-on WhatsApp mengikuti kebijakan dan stabilitas layanan penyedia gateway serta ketentuan WhatsApp/Meta.',
      'Pemeliharaan Terjadwal: Kami berhak melakukan pembaruan sistem atau pemeliharaan berkala guna menjaga keamanan dan performa, dengan pemberitahuan wajar apabila berdampak pada operasional.',
    ],
  },
  {
    id: 'hak-dan-kewajiban',
    number: '04',
    title: 'Hak & Kewajiban Para Pihak',
    paragraphs: [
      'Keseimbangan hak dan kewajiban antara Pengguna dan KasirAkun UMKM diatur secara transparan agar kerja sama operasional berjalan aman dan adil.',
    ],
    bullets: [
      'Hak Pengguna: Mendapatkan akses fitur sesuai paket dan add-on aktif, memiliki hak penuh atas seluruh data transaksi/pelanggan/produk miliknya, mengekspor laporan dalam format PDF/Excel, serta mengubah paket atau membatalkan langganan kapan saja.',
      'Kewajiban Pengguna: Memasukkan data usaha, harga, stok, dan profil pajak secara akurat, melunasi biaya langganan tepat waktu, serta menjaga kepatuhan izin usaha dan perpajakan masing-masing.',
      'Hak Penyedia Layanan: Memperbarui antarmuka dan fitur untuk peningkatan kualitas, menonaktifkan sementara akses jika terjadi pelanggaran serius atau penyalahgunaan sistem, serta menyesuaikan tarif paket dengan pemberitahuan minimal 30 hari sebelumnya.',
      'Kewajiban Penyedia Layanan: Menjaga isolasi data antar-usaha (multi-tenant), mengamankan kredensial sensitif dengan enkripsi standar industri, dan menyediakan dukungan teknis yang responsif pada jam operasional.',
    ],
  },
  {
    id: 'langganan-dan-pembayaran',
    number: '05',
    title: 'Paket Langganan, Add-On & Pembatalan',
    paragraphs: [
      'Layanan tersedia dalam 2 paket utama, yaitu Paket Basic (Rp49.000/bulan atau Rp490.000/tahun) dan Paket Pro (Rp99.000/bulan atau Rp990.000/tahun) dengan opsi pembayaran tahunan lebih hemat (gratis 2 bulan) maupun Add-On modular sesuai kebutuhan usaha (seperti Tambah Gudang, Tambah Cabang, Tambah Pegawai, QR Meja & Dapur, Tambah Landing Page, QRIS Dinamis, atau WhatsApp Otomatis). Harga belum termasuk PPN sesuai ketentuan perpajakan yang berlaku (PMK 131/2024).',
    ],
    bullets: [
      'Aktivasi Otomatis: Paket dan add-on aktif seketika setelah pembayaran QRIS Dinamis terverifikasi lunas oleh sistem.',
      'Upgrade & Penambahan Add-On: Pengguna dapat menaikkan paket atau memasang add-on kapan saja tanpa kehilangan data usaha yang sudah tersimpan.',
      'Masa Tenggang & Retensi Data: Jika langganan melewati jatuh tempo, akun masuk masa baca-saja (read-only) selama 30 hari agar Pengguna tetap dapat mengunduh laporan dan mencadangkan data sebelum arsip dinonaktifkan.',
      'Pengembalian Dana: Biaya langganan yang telah teraktivasi bersifat non-refundable, kecuali terjadi kesalahan penagihan ganda (double charge) atau kegagalan teknis sistem yang terbukti berasal dari pihak kami dalam 7 hari kalender sejak pembayaran.',
    ],
  },
  {
    id: 'batas-tanggung-jawab',
    number: '06',
    title: 'Batas Tanggung Jawab (Limitation of Liability)',
    paragraphs: [
      'KasirAkun UMKM berperan sebagai alat bantu operasional kasir, inventori, pembukuan, dan simulasi kepatuhan pajak. Kami bukan konsultan pajak, akuntan publik, maupun lembaga keuangan yang mengambil alih kewajiban hukum atau fiskal Pemilik Usaha.',
    ],
    bullets: [
      'Keakuratan Input & Pelaporan SPT: Kebenaran angka penjualan, biaya, harga pokok, klasifikasi pajak (PP 20/2026, PPN, PBJT Daerah, PPh), serta pelaporan resmi ke DJP/Coretax sepenuhnya merupakan tanggung jawab Pengguna sebagai Wajib Pajak.',
      'Kerugian Tidak Langsung: Sepanjang diizinkan oleh hukum yang berlaku, KasirAkun UMKM tidak bertanggung jawab atas kerugian tidak langsung, kehilangan potensi keuntungan (loss of profit), gangguan jaringan operator seluler/ISP, kerusakan perangkat keras pengguna, atau keterlambatan settlement bank/payment gateway pihak ketiga.',
      'Batas Maksimal Tanggung Jawab: Dalam hal terjadi klaim yang sah dan terbukti disebabkan oleh kelalaian langsung sistem kami, total batas tanggung jawab finansial KasirAkun UMKM dibatasi maksimal sebesar jumlah biaya langganan yang telah dibayarkan Pengguna untuk 1 (satu) periode penagihan terakhir.',
      'Keadaan Kahar (Force Majeure): Kedua pihak dibebaskan dari tanggung jawab atas keterlambatan atau kegagalan layanan akibat bencana alam, pemadaman listrik/jaringan nasional, kebijakan pemerintah mendadak, atau gangguan pusat data global di luar kendali wajar.',
    ],
  },
  {
    id: 'hukum-dan-sengketa',
    number: '07',
    title: 'Hukum yang Berlaku & Penyelesaian Sengketa',
    paragraphs: [
      'Syarat & Ketentuan ini tunduk dan ditafsirkan berdasarkan hukum Negara Kesatuan Republik Indonesia. Apabila timbul perbedaan penafsiran atau perselisihan, kedua pihak sepakat mengutamakan musyawarah untuk mufakat dalam waktu 30 hari kalender sejak pemberitahuan tertulis diterima sebelum menempuh jalur penyelesaian hukum sesuai peraturan yang berlaku.',
    ],
  },
];

const PRIVACY_SECTIONS: LegalSection[] = [
  {
    id: 'komitmen-pdp',
    number: '01',
    title: 'Komitmen Perlindungan Data Pribadi',
    paragraphs: [
      'KasirAkun UMKM menghormati privasi setiap pemilik usaha, staf, dan pelanggan akhir. Pengelolaan data pribadi di dalam platform ini mengacu pada prinsip transparansi, pembatasan tujuan, dan keamanan data sesuai Undang-Undang Nomor 27 Tahun 2022 tentang Pelindungan Data Pribadi (UU PDP).',
      'Seluruh data transaksi, daftar barang, data pelanggan, dan laporan keuangan yang Anda masukkan tetap sepenuhnya menjadi milik usaha Anda. Kami tidak pernah menjual, menyewakan, atau membagikan data usaha Anda kepada kompetitor maupun pengiklan pihak ketiga.',
    ],
  },
  {
    id: 'data-dikumpulkan',
    number: '02',
    title: 'Jenis Data yang Dikumpulkan',
    paragraphs: [
      'Kami hanya mengumpulkan data yang relevan untuk menjalankan layanan kasir, pembukuan, kepatuhan pajak, serta dukungan teknis bagi usaha Anda:',
    ],
    bullets: [
      'Data Identitas & Usaha: Nama pemilik, alamat email, nomor WhatsApp usaha, nama usaha, alamat/wilayah domisili pajak (PBJT), serta NPWP/NITKU opsional bila diaktifkan.',
      'Data Operasional Usaha: Katalog produk, stok, transaksi penjualan, pengeluaran operasional, data supplier, data penghuni/pelanggan (CRM/kontrak digital), serta riwayat shift kasir.',
      'Data Teknis & Audit: Log aktivitas penting (seperti pembatalan transaksi/void, penutupan shift, dan perubahan hak akses) untuk menjaga akuntabilitas internal usaha Anda.',
    ],
  },
  {
    id: 'keamanan-dan-isolasi',
    number: '03',
    title: 'Keamanan, Enkripsi & Isolasi Data',
    paragraphs: [
      'Kami menerapkan langkah keamanan teknis dan organisasi secara berlapis untuk mencegah akses tidak sah, kebocoran, maupun perubahan data yang tidak semestinya:',
    ],
    bullets: [
      'Isolasi Multi-Tenant: Setiap usaha memiliki ruang data terpisah sehingga akun usaha lain tidak dapat melihat atau mengakses catatan transaksi maupun stok Anda.',
      'Enkripsi Data Sensitif: Kredensial integrasi pembayaran (seperti Client ID / Secret Key DOKU) dan token layanan disimpan terenkripsi menggunakan algoritma AES-256-GCM, serta seluruh lalu lintas jaringan dilindungi enkripsi HTTPS/TLS.',
      'Kontrol Akses Berbasis Peran (RBAC): Pemilik Usaha dapat membatasi staf agar hanya mengakses menu kasir tanpa melihat laporan laba-rugi atau pengaturan sensitif.',
    ],
  },
  {
    id: 'pihak-ketiga',
    number: '04',
    title: 'Pembagian Data dengan Mitra Terbatas',
    paragraphs: [
      'Data hanya diteruskan secara terbatas ke mitra resmi ketika Anda secara aktif menggunakan fitur integrasi terkait:',
    ],
    bullets: [
      'Mitra Payment Gateway (DOKU): Nomor invoice dan nominal transaksi untuk menerbitkan QRIS Dinamis serta memverifikasi status pembayaran.',
      'Mitra Pengiriman WhatsApp (wa.me / Fonnte): Nomor tujuan dan isi struk/pengingat yang Anda kirimkan kepada pelanggan atau supplier.',
      'Infrastruktur Cloud & Database: Penyedia server terpercaya untuk penyimpanan, pencadangan berkala, dan ketersediaan layanan.',
      'Kewajiban Hukum: Apabila diwajibkan secara sah oleh perintah pengadilan atau otoritas berwenang berdasarkan hukum Indonesia.',
    ],
  },
  {
    id: 'penyimpanan-lokal',
    number: '05',
    title: 'Penyimpanan Offline Peramban & Retensi Data',
    paragraphs: [
      'Untuk mendukung mode offline (PWA) agar kasir tetap bekerja saat internet padam, sebagian data katalog dan antrean transaksi sementara disimpan pada penyimpanan lokal perangkat Anda (localStorage / cache PWA).',
      'Selama akun aktif, data tersimpan untuk kebutuhan riwayat laporan dan audit pajak usaha Anda. Apabila Anda mengajukan penutupan akun permanen, data akan dihapus atau dianonimkan dalam maksimal 30 hari kalender setelah verifikasi kepemilikan akun, kecuali sebagian catatan transaksi tagihan langganan yang wajib disimpan sesuai ketentuan perpajakan.',
    ],
  },
  {
    id: 'hak-subjek-data',
    number: '06',
    title: 'Hak Anda atas Data & Kontak Resmi',
    paragraphs: [
      'Sesuai UU PDP, Anda berhak mengakses, memperbaiki, mengunduh salinan (portabilitas data), menarik persetujuan fitur opsional, atau meminta penghapusan data pribadi Anda kapan saja.',
      'Untuk pertanyaan mengenai Syarat & Ketentuan, Kebijakan Privasi, permintaan penghapusan data, atau pelaporan kendala keamanan, silakan hubungi tim resmi KasirAkun UMKM melalui menu bantuan di dalam aplikasi atau email privasi@kasirakun.id.',
    ],
  },
];

interface LegalDocumentPageProps {
  mode: LegalDocMode;
}

export function LegalDocumentPage({ mode }: LegalDocumentPageProps) {
  const { navigate } = useApp();
  const isTerms = mode === 'TERMS';
  const sections = isTerms ? TERMS_SECTIONS : PRIVACY_SECTIONS;

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [mode]);

  return (
    <div className="min-h-screen bg-[#FAFAF9] text-stone-900 antialiased">
      {/* Clean 3-Zone Top Bar */}
      <header className="sticky top-0 z-40 bg-[#FAFAF9]/95 backdrop-blur-sm border-b border-stone-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="text-base font-bold tracking-tight text-stone-900 whitespace-nowrap shrink-0"
          >
            KasirAkun <span className="text-emerald-700">UMKM</span>
          </button>

          <nav className="hidden sm:flex items-center gap-6 text-sm font-medium text-stone-600">
            <button
              type="button"
              data-testid="legal-tab-terms"
              onClick={() => navigate('/syarat-ketentuan')}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                isTerms
                  ? 'text-stone-950 font-semibold underline underline-offset-8 decoration-emerald-600 decoration-2'
                  : 'hover:text-stone-900'
              }`}
            >
              Syarat &amp; Ketentuan
            </button>
            <button
              type="button"
              data-testid="legal-tab-privacy"
              onClick={() => navigate('/kebijakan-privasi')}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                !isTerms
                  ? 'text-stone-950 font-semibold underline underline-offset-8 decoration-emerald-600 decoration-2'
                  : 'hover:text-stone-900'
              }`}
            >
              Kebijakan Privasi
            </button>
          </nav>

          <button
            type="button"
            data-testid="legal-back-home-btn"
            onClick={() => navigate('/')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-stone-800 bg-white hover:bg-stone-100 border border-stone-300 rounded-lg whitespace-nowrap shrink-0 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Kembali ke Beranda</span>
          </button>
        </div>
      </header>

      {/* Editorial Header */}
      <section className="bg-white border-b border-stone-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16 space-y-5">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-stone-500">
            <span className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold">
              {isTerms ? (
                <FileText className="w-3.5 h-3.5" strokeWidth={1.75} />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5" strokeWidth={1.75} />
              )}
              <span>Dokumen Hukum Resmi</span>
            </span>
            <span aria-hidden="true">·</span>
            <span>Berlaku efektif {EFFECTIVE_DATE}</span>
            <span aria-hidden="true">·</span>
            <span>Yurisdiksi Republik Indonesia</span>
          </div>

          <h1 className="text-3xl sm:text-4xl font-bold tracking-[-0.025em] text-stone-900 max-w-3xl">
            {isTerms
              ? 'Syarat & Ketentuan Penggunaan Layanan'
              : 'Kebijakan Privasi & Perlindungan Data'}
          </h1>

          <p className="text-base text-stone-600 leading-relaxed max-w-2xl">
            {isTerms
              ? 'Ketentuan ini menjelaskan hak dan kewajiban Anda sebagai pemilik usaha, kebijakan koneksi dan mode offline, integrasi pembayaran pihak ketiga, serta batas tanggung jawab layanan KasirAkun UMKM secara jelas dan transparan.'
              : 'Penjelasan transparan tentang bagaimana KasirAkun UMKM mengumpulkan, melindungi, mengenkripsi, dan menjaga kerahasiaan data usaha serta data pribadi Anda sesuai UU Pelindungan Data Pribadi (UU PDP).'}
          </p>

          {/* Mobile Document Switcher */}
          <div className="flex sm:hidden items-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => navigate('/syarat-ketentuan')}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                isTerms
                  ? 'bg-stone-900 text-white border-stone-900'
                  : 'bg-white text-stone-700 border-stone-300'
              }`}
            >
              Syarat &amp; Ketentuan
            </button>
            <button
              type="button"
              onClick={() => navigate('/kebijakan-privasi')}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                !isTerms
                  ? 'bg-stone-900 text-white border-stone-900'
                  : 'bg-white text-stone-700 border-stone-300'
              }`}
            >
              Kebijakan Privasi
            </button>
          </div>
        </div>
      </section>

      {/* Main Content + Sticky Index */}
      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          {/* Left Sticky Table of Contents */}
          <aside className="lg:col-span-4 lg:sticky lg:top-24 space-y-6">
            <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
              <h2 className="text-xs font-semibold text-stone-500">Daftar Pasal</h2>
              <nav className="space-y-1.5">
                {sections.map((sec) => (
                  <a
                    key={sec.id}
                    href={`#${sec.id}`}
                    className="flex items-baseline gap-2.5 py-1.5 text-sm text-stone-700 hover:text-emerald-700 transition-colors"
                  >
                    <span className="font-mono text-xs text-stone-400 tabular-nums shrink-0">
                      {sec.number}.
                    </span>
                    <span className="font-medium leading-snug">{sec.title}</span>
                  </a>
                ))}
              </nav>
            </div>

            <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-2.5">
              <h3 className="text-sm font-bold text-stone-900">Ringkasan Utama</h3>
              <p className="text-xs text-stone-600 leading-relaxed">
                {isTerms
                  ? 'Data usaha 100% milik Anda. Layanan mendukung mode offline saat internet terganggu, pembayaran QRIS Dinamis diproses oleh DOKU, dan akurasi pelaporan SPT akhir tetap berada pada Pemilik Usaha.'
                  : 'Kami tidak pernah menjual data usaha Anda. Kredensial pembayaran dienkripsi AES-256-GCM, data antar-usaha terisolasi penuh, dan Anda berhak mengekspor atau menghapus data kapan saja.'}
              </p>
              <button
                type="button"
                onClick={() => navigate(isTerms ? '/kebijakan-privasi' : '/syarat-ketentuan')}
                className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 underline underline-offset-4 pt-1"
              >
                {isTerms ? 'Baca Kebijakan Privasi →' : 'Baca Syarat & Ketentuan →'}
              </button>
            </div>
          </aside>

          {/* Right Legal Body */}
          <article className="lg:col-span-8 bg-white border border-stone-200 rounded-xl divide-y divide-stone-200">
            {sections.map((sec) => (
              <section key={sec.id} id={sec.id} className="p-6 sm:p-8 space-y-4 scroll-mt-24">
                <div className="flex items-baseline gap-3">
                  <span className="font-mono text-sm font-semibold text-emerald-700 tabular-nums">
                    {sec.number}.
                  </span>
                  <h2 className="text-lg sm:text-xl font-bold tracking-[-0.015em] text-stone-900">
                    {sec.title}
                  </h2>
                </div>

                <div className="space-y-3 text-[15px] text-stone-700 leading-relaxed">
                  {sec.paragraphs.map((p) => (
                    <p key={p}>{p}</p>
                  ))}
                </div>

                {sec.bullets && sec.bullets.length > 0 && (
                  <ul className="space-y-2.5 pt-1">
                    {sec.bullets.map((item) => {
                      const [lead, ...rest] = item.split(':');
                      const hasLead = rest.length > 0;
                      return (
                        <li
                          key={item}
                          className="flex items-start gap-2.5 text-sm text-stone-700 leading-relaxed"
                        >
                          <span
                            aria-hidden="true"
                            className="mt-2 h-1.5 w-1.5 rounded-full bg-stone-400 shrink-0"
                          />
                          <span>
                            {hasLead ? (
                              <>
                                <strong className="font-semibold text-stone-900">{lead}:</strong>
                                {rest.join(':')}
                              </>
                            ) : (
                              item
                            )}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            ))}
          </article>
        </div>
      </main>

      {/* Quiet Footer */}
      <footer className="bg-stone-900 text-stone-400 border-t border-stone-800">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs">
          <p className="text-stone-400">
            © 2026 KasirAkun UMKM · Seluruh hak dilindungi.
          </p>
          <div className="flex flex-wrap items-center gap-5">
            <button type="button" onClick={() => navigate('/')} className="hover:text-white">
              Beranda
            </button>
            <button
              type="button"
              onClick={() => navigate('/syarat-ketentuan')}
              className="hover:text-white"
            >
              Syarat &amp; Ketentuan
            </button>
            <button
              type="button"
              onClick={() => navigate('/kebijakan-privasi')}
              className="hover:text-white"
            >
              Kebijakan Privasi
            </button>
            <button type="button" onClick={() => navigate('/demo')} className="hover:text-white">
              Coba Demo
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
