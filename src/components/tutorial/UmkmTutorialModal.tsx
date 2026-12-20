import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Database,
  LayoutDashboard,
  Package,
  ShoppingBag,
  Users,
} from 'lucide-react';
import { ModalShell } from '../ui/ModalShell';
import { useApp } from '../../context/AppContext';
import { getVerticalCapabilities } from '../../lib/catalog/recipe-bom-utils';
import { getVerticalOfflineClassification } from '../../lib/offline/daily-backup-scheduler';
import { VERTICAL_LABELS_MAP } from '../../lib/verticals/vertical-registry';

interface TutorialStepItem {
  id: string;
  title: string;
  subtitle: string;
  bullets: string[];
  actionLabel: string;
  actionRoute: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}

interface UmkmTutorialModalProps {
  open: boolean;
  onClose: () => void;
}

export function UmkmTutorialModal({ open, onClose }: UmkmTutorialModalProps) {
  const { activeWorkspace, navigate, hasAddOn } = useApp();
  const [stepIdx, setStepIdx] = useState(0);

  const vertical = activeWorkspace.tenant.vertical;
  const verticalLabel = VERTICAL_LABELS_MAP[vertical] ?? vertical;
  const caps = useMemo(() => getVerticalCapabilities(vertical), [vertical]);
  const offlineClass = useMemo(() => {
    const base = getVerticalOfflineClassification(vertical);
    if (hasAddOn('ADDON_EXTRA_BRANCH') || hasAddOn('ADDON_RESTO_QR_KDS')) {
      return {
        ...base,
        label: 'Real-Time (QR Meja / KDS / Multi-Cabang Aktif)',
        reason:
          'Karena add-on QR Meja / Layar Dapur atau Multi-Cabang aktif, mode Real-Time disarankan agar semua perangkat kasir, dapur, dan stok cabang langsung serentak.',
      };
    }
    return base;
  }, [vertical, hasAddOn]);

  const steps: TutorialStepItem[] = useMemo(() => {
    const isKost = vertical === 'KOST_KONTRAKAN';
    const isAgro = vertical === 'PETERNAKAN_PERTANIAN';
    const isFnb = vertical === 'KEDAI_MAKAN' || vertical === 'RESTORAN' || vertical === 'BAKERY_CATERING';

    const catalogStep: TutorialStepItem = isKost
      ? {
          id: 'catalog',
          title: '2. Daftarkan Kamar & Tarif Sewa',
          subtitle: 'Mulai dengan data kosongan real usaha Anda tanpa contoh fiktif.',
          bullets: [
            'Buka menu Manajemen Kost untuk menambah nomor kamar, tipe kamar, dan tarif bulanan/tahunan.',
            'Masukkan fasilitas tambahan (AC, parkir, laundry) agar tagihan otomatis rapi setiap bulan.',
            'Semua penyewa baru bisa check-in langsung lengkap dengan deposit jaminan dan jatuh tempo.',
          ],
          actionLabel: 'Buka Manajemen Kost',
          actionRoute: '/kost',
          icon: Package,
        }
      : isAgro
      ? {
          id: 'catalog',
          title: '2. Buat Batch Ternak / Tanam Pertama',
          subtitle: 'Catat bibit, pakan, pupuk, dan hasil panen secara terstruktur.',
          bullets: [
            'Buat batch baru di menu Ternak & Tani beserta jumlah bibit awal dan satuannya.',
            'Daftarkan stok pakan, pupuk, atau hasil panen di Katalog Produk agar HPP panen dihitung otomatis.',
            'Setiap pemakaian bahan atau kematian ternak langsung tercatat rapi ke biaya batch.',
          ],
          actionLabel: 'Buka Menu Ternak & Tani',
          actionRoute: '/agro',
          icon: Package,
        }
      : {
          id: 'catalog',
          title: '2. Tambah Barang / Layanan Pertama',
          subtitle: 'Workspace Trial dimulai bersih dari 0 item agar laporan Anda akurat 100%.',
          bullets: [
            'Tekan Tambah Barang/Layanan di menu Katalog atau scan barcode kemasan untuk mengisi dari Bundel Master Katalog lokal.',
            'Isi harga modal (HPP) dan harga jual agar laba kotor langsung terhitung otomatis tiap penjualan.',
            isFnb
              ? 'Untuk kedai atau restoran, Anda juga dapat menyusun resep bahan (BOM) agar stok bahan berkurang otomatis per porsi.'
              : 'Gunakan satuan bertingkat (misal 1 Dus = 24 Pcs) jika kulakan grosir dan jual eceran.',
          ],
          actionLabel: 'Buka Katalog Sekarang',
          actionRoute: '/catalog/products',
          icon: Package,
        };

    const opsStep: TutorialStepItem = isKost
      ? {
          id: 'pos',
          title: '3. Catat Pembayaran Sewa & Kuitansi WA',
          subtitle: 'Setiap sewa lunas langsung membentuk jurnal akuntansi dan kuitansi WhatsApp.',
          bullets: [
            'Terbitkan tagihan sewa bulanan dan tandai lunas tunai atau transfer/QRIS dalam satu layar.',
            'Kirim kuitansi sewa langsung ke WhatsApp penghuni gratis menggunakan nomor WA usaha Anda (wa.me).',
            'Pantau status kamar terisi, kosong, atau jatuh tempo langsung dari beranda.',
          ],
          actionLabel: 'Catat Tagihan Kost',
          actionRoute: '/kost',
          icon: ShoppingBag,
        }
      : isAgro
      ? {
          id: 'pos',
          title: '3. Catat Panen & Penjualan Hasil',
          subtitle: 'Hitung modal per kg/ekor secara presisi dan jual langsung dari kasir.',
          bullets: [
            'Saat panen, masukkan hasil bersih agar HPP per unit dan persediaan siap jual langsung bertambah.',
            'Gunakan Kasir / Invoice untuk mencatat penjualan ke tengkulak atau pembeli akhir.',
            'Kirim nota penjualan ke WhatsApp pembeli gratis kapan saja.',
          ],
          actionLabel: 'Buka Kasir Penjualan',
          actionRoute: '/pos',
          icon: ShoppingBag,
        }
      : {
          id: 'pos',
          title: '3. Lakukan Transaksi Pertama & Kirim Nota WA',
          subtitle: 'Kasir dirancang instan tanpa jeda agar antrean tetap cepat.',
          bullets: [
            'Pilih produk atau scan barcode lewat kamera HP/scanner untuk masuk ke keranjang kasir.',
            'Selesaikan pembayaran dengan cepat tanpa harus punya printer struk terlebih dahulu.',
            'Setelah lunas, unduh bukti transaksi PDF atau bagikan langsung ke WhatsApp pelanggan gratis.',
          ],
          actionLabel: caps.supportsQrTablesAndKitchen ? 'Buka Kasir / Meja' : 'Buka Kasir Sekarang',
          actionRoute: '/pos',
          icon: ShoppingBag,
        };

    return [
      {
        id: 'overview',
        title: `1. Selamat Datang di ${activeWorkspace.tenant.name}`,
        subtitle: `Bidang Usaha: ${verticalLabel} · Masa Uji Coba 7 Hari`,
        bullets: [
          'Berbeda dari Mode Demo yang berisi data contoh, akun Uji Coba 7 Hari ini memakai ruang kerja nyata milik Anda yang bisa langsung dilanjutkan saat berlangganan.',
          'Daftar pos pembukuan dan kategori khusus bidang usaha Anda sudah disiapkan otomatis.',
          'Jika butuh melihat contoh terisi lebih dulu, Anda tetap bisa mencoba Mode Demo kapan saja tanpa mengganggu data usaha ini.',
        ],
        actionLabel: 'Lihat Ringkasan Usaha',
        actionRoute: '/dashboard',
        icon: LayoutDashboard,
      },
      catalogStep,
      opsStep,
      {
        id: 'offline',
        title: '4. Mode Hemat Database & Offline APK / PWA',
        subtitle: `Status Bidang Ini: ${offlineClass.label}`,
        bullets: [
          offlineClass.reason,
          'Pada aplikasi Android APK & PWA terpasang, bundel Master Katalog & Kategori diunduh saat login ke perangkat sehingga scan barcode dan transaksi harian berjalan cepat secara lokal.',
          'Jadwal backup otomatis harian aktif pukul 00:00 WITA (jam 12 malam WITA). Jika perangkat mati/offline pada jam tersebut, backup otomatis menyusul keesokan hari saat login atau saat online, atau Anda bisa menekan tombol Backup Sekarang kapan saja.',
        ],
        actionLabel: 'Cek Pengaturan Offline & Sync',
        actionRoute: '/settings',
        icon: Database,
      },
      {
        id: 'team',
        title: '5. Akun Pegawai, Multi-Usaha & Berlangganan',
        subtitle: 'Kelola kasir, banyak usaha dalam 1 akun, hingga perpanjang paket setelah 7 hari.',
        bullets: [
          'Buat akun login pegawai (Kasir, Gudang, Staf) di menu Pegawai & Hak Akses. Perubahan akun pegawai langsung tersinkron ke server sehingga pegawai bisa langsung login di HP masing-masing.',
          'Punya 2 warung sembako atau usaha berbeda? Klik "+ Tambah Usaha Baru" di daftar Usaha Aktif pada menu samping (usahanya terpisah pembukuan), atau pakai menu Cabang jika ingin stok & omzet digabung.',
          'Setelah 7 hari masa coba berakhir, Anda dapat memilih paket Bulanan, Tahunan (Gratis 2 Bulan), atau Lifetime 1x bayar, lalu menghubungi Admin atau membayar langsung.',
        ],
        actionLabel: 'Kelola Akun Pegawai',
        actionRoute: '/staff',
        icon: Users,
      },
    ];
  }, [activeWorkspace.tenant.name, caps.supportsQrTablesAndKitchen, offlineClass, vertical, verticalLabel]);

  const safeStepIdx = Math.min(Math.max(0, stepIdx), steps.length - 1);
  const currentStep = steps[safeStepIdx];
  const StepIcon = currentStep.icon;

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      headerId="umkm-tutorial-title"
      title={`Panduan Pemula · ${verticalLabel}`}
      subtitle={`Langkah ${safeStepIdx + 1} dari ${steps.length} untuk memulai operasional harian tanpa bingung`}
      testId="umkm-tutorial-modal"
      maxWidthClass="max-w-2xl"
    >
      <div className="p-6 space-y-5">
        {/* Progress Dots */}
        <div className="flex items-center gap-1.5">
          {steps.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setStepIdx(idx)}
              aria-label={`Langkah ${idx + 1}: ${s.title}`}
              className={`h-2 flex-1 rounded-full transition-colors ${
                idx === safeStepIdx
                  ? 'bg-emerald-600'
                  : idx < safeStepIdx
                  ? 'bg-emerald-200'
                  : 'bg-stone-200'
              }`}
            />
          ))}
        </div>

        {/* Active Step Card */}
        <div className="p-5 rounded-xl border border-stone-200 bg-stone-50/70 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <StepIcon className="w-5 h-5" strokeWidth={1.75} />
            </div>
            <div>
              <h3 className="text-base font-bold text-stone-900">{currentStep.title}</h3>
              <p className="text-xs text-stone-600 mt-0.5">{currentStep.subtitle}</p>
            </div>
          </div>

          <ul className="space-y-2.5 pt-1">
            {currentStep.bullets.map((line) => (
              <li key={line} className="flex items-start gap-2.5 text-xs sm:text-sm text-stone-800 leading-relaxed">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" strokeWidth={1.75} />
                <span>{line}</span>
              </li>
            ))}
          </ul>

          <div className="pt-2">
            <button
              type="button"
              data-testid={`tutorial-jump-${currentStep.id}`}
              onClick={() => {
                onClose();
                navigate(currentStep.actionRoute);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors"
            >
              <BookOpen className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>{currentStep.actionLabel}</span>
              <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>
          </div>
        </div>

        {/* Stepper Footer */}
        <div className="flex items-center justify-between gap-3 pt-2 border-t border-stone-200">
          <button
            type="button"
            disabled={safeStepIdx <= 0}
            onClick={() => setStepIdx((p) => Math.max(0, p - 1))}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-stone-700 bg-white border border-stone-200 hover:bg-stone-50 disabled:opacity-40 rounded-lg"
          >
            <ChevronLeft className="w-4 h-4" strokeWidth={1.75} />
            <span>Sebelumnya</span>
          </button>

          <span className="font-mono text-xs text-stone-500 tabular-nums">
            {safeStepIdx + 1} / {steps.length}
          </span>

          {safeStepIdx < steps.length - 1 ? (
            <button
              type="button"
              onClick={() => setStepIdx((p) => Math.min(steps.length - 1, p + 1))}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
            >
              <span>Lanjut</span>
              <ChevronRight className="w-4 h-4" strokeWidth={1.75} />
            </button>
          ) : (
            <button
              type="button"
              data-testid="tutorial-finish-btn"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-stone-900 hover:bg-stone-800 rounded-lg"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-400" strokeWidth={1.75} />
              <span>Mengerti, Mulai Pakai</span>
            </button>
          )}
        </div>
      </div>
    </ModalShell>
  );
}
