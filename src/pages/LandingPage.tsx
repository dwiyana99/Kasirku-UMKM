import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BedDouble,
  Briefcase,
  CakeSlice,
  Car,
  Check,
  ChevronDown,
  Coffee,
  Droplets,
  Factory,
  GraduationCap,
  Hammer,
  Home,
  Minus,
  PawPrint,
  Scissors,
  Shirt,
  ShoppingBag,
  Sparkles,
  Sprout,
  Store,
  Trophy,
  UtensilsCrossed,
  Warehouse,
  WashingMachine,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { PLAN_SPOTLIGHT_META } from '../lib/saas/plan-comparison';
import {
  getVisibleAddOnDefinitions,
  getVisibleFeaturedModules,
  getVisibleHybridPlans,
  getVisiblePlanComparisonRows,
} from '../lib/saas/platform-modules';
import { formatRupiah } from '../lib/pos/checkout-service';
import {
  ACTIVE_VERTICAL_DEFINITIONS,
  VERTICAL_GROUP_LABELS,
  type VerticalCategoryGroup,
} from '../lib/verticals/vertical-registry';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { useSwipeGesture } from '../lib/ui/useSwipeGesture';
import type { BillingCycle, BusinessVertical } from '../types/domain';

function getVerticalIcon(id: BusinessVertical) {
  switch (id) {
    case 'WARUNG_SEMBAKO':
      return Store;
    case 'TOKO_RETAIL':
      return ShoppingBag;
    case 'TOKO_FASHION':
      return Shirt;
    case 'TOKO_BANGUNAN':
      return Hammer;
    case 'KEDAI_MAKAN':
      return Coffee;
    case 'RESTORAN':
      return UtensilsCrossed;
    case 'BAKERY_CATERING':
      return CakeSlice;
    case 'BARBERSHOP':
    case 'BARBERSHOP_SALON':
      return Scissors;
    case 'SALON_KECANTIKAN':
    case 'SPA_WELLNESS':
      return Sparkles;
    case 'LAUNDRY':
      return WashingMachine;
    case 'CUCI_KENDARAAN':
      return Droplets;
    case 'PET_SHOP':
      return PawPrint;
    case 'BIMBEL_KURSUS_GYM':
      return GraduationCap;
    case 'FREELANCE':
      return Briefcase;
    case 'RENTAL_KENDARAAN':
      return Car;
    case 'SEWA_LAPANGAN':
      return Trophy;
    case 'HOMESTAY_VILLA':
      return BedDouble;
    case 'KOST_KONTRAKAN':
      return Home;
    case 'SEWA_GARASI':
      return Warehouse;
    case 'MANUFAKTUR_KECIL':
      return Factory;
    case 'PETERNAKAN_PERTANIAN':
      return Sprout;
    default:
      return Store;
  }
}

const GROUP_FILTER_OPTIONS: Array<{ id: 'ALL' | VerticalCategoryGroup; label: string }> = [
  { id: 'ALL', label: `Semua (${ACTIVE_VERTICAL_DEFINITIONS.length})` },
  { id: 'RETAIL_DAGANG', label: VERTICAL_GROUP_LABELS.RETAIL_DAGANG },
  { id: 'KULINER_FNB', label: VERTICAL_GROUP_LABELS.KULINER_FNB },
  { id: 'JASA_PERAWATAN', label: VERTICAL_GROUP_LABELS.JASA_PERAWATAN },
  { id: 'RENTAL_PROPETI', label: VERTICAL_GROUP_LABELS.RENTAL_PROPETI },
  { id: 'PRODUKSI_AGRO', label: VERTICAL_GROUP_LABELS.PRODUKSI_AGRO },
];

function buildHeroSummaryPoints(qrisFrozen: boolean) {
  return [
    {
      number: '01',
      title: 'Menu pas untuk usaha Anda',
      detail: 'Warung tidak melihat menu meja restoran. Pemilik kost tidak direpotkan menu gudang.',
    },
    {
      number: '02',
      title: 'Tetap jalan saat internet terputus',
      detail: 'Catatan kasir tetap berjalan di perangkat Anda dan bisa selesai tanpa printer struk.',
    },
    {
      number: '03',
      title: 'Stok, kulakan & untung langsung cocok',
      detail: qrisFrozen
        ? 'Penjualan tunai, belanja stok, hingga retur barang otomatis masuk laporan tanpa rekap ulang.'
        : 'Penjualan tunai, QRIS Dinamis, hingga retur barang otomatis masuk laporan tanpa rekap ulang.',
    },
    {
      number: '04',
      title: 'Siap aturan pajak nasional & daerah',
      detail: 'Pantau batas bebas pajak Rp500 juta, PPN, dan tarif pajak daerah sesuai kota Anda.',
    },
  ];
}

function buildAdvantages(qrisFrozen: boolean) {
  return [
    {
      number: '01',
      title: 'Tampilan bersih, hanya tampilkan yang dipakai',
      detail:
        'Setiap jenis usaha punya cara kerja berbeda. Saat mendaftar, menu kasir, stok, dan laporan otomatis mengikuti bidang usaha Anda agar tidak penuh fitur yang tidak perlu.',
      span: 'lg:col-span-2',
    },
    {
      number: '02',
      title: 'Kasir cepat, tetap jalan tanpa sinyal & tanpa printer',
      detail:
        'Dilengkapi data barcode barang siap scan. Bila belum punya printer, cukup unduh bukti PDF atau bagikan langsung ke WhatsApp pembeli.',
      span: 'lg:col-span-1',
    },
    {
      number: '03',
      title: 'Tutup kasir tidak bikin pusing',
      detail: qrisFrozen
        ? 'Setoran tunai harian terhitung otomatis sehingga selisih laci langsung terlihat. Untuk usaha tanpa kasir, fitur buka/tutup shift bisa dimatikan.'
        : 'Penjualan tunai dan QRIS Dinamis tersinkron otomatis sehingga selisih laci langsung terlihat. Untuk usaha tanpa kasir, fitur buka/tutup shift bisa dimatikan.',
      span: 'lg:col-span-1',
    },
    {
      number: '04',
      title: 'Laporan rapi tanpa harus jadi akuntan',
      detail:
        'Cukup catat transaksi harian, belanja kulakan, dan pengeluaran rutin. Laporan untung-rugi dan catatan keuangan tersusun otomatis serta bisa diunduh dalam format PDF.',
      span: 'lg:col-span-1',
    },
    {
      number: '05',
      title: 'Harga jelas & fitur tambahan fleksibel',
      detail:
        'Mulai Rp39.000 per bulan atau pilih Bayar Sekali Seumur Hidup. Bagikan bukti transaksi PDF ke WhatsApp pembeli gratis di semua paket.',
      span: 'lg:col-span-1',
    },
  ];
}

const SHORT_FAQ = [
  {
    q: 'Apakah saya harus paham akuntansi dulu sebelum memakai aplikasi ini?',
    a: 'Tidak perlu. Anda cukup mencatat jualan, kulakan, retur, dan pengeluaran harian seperti biasa. Laporan untung-rugi dan pembukuan sudah tersusun otomatis.',
  },
  {
    q: 'Apakah harga paket bulanan lebih hemat dibanding menambah fitur satu per satu?',
    a: 'Ya. Setiap paket disusun agar selalu lebih murah dibanding mengambil paket di bawahnya lalu membeli fitur tambahannya satu per satu, sekaligus sudah mencakup jumlah akun staf lebih banyak.',
  },
  {
    q: 'Bisa dipakai kalau toko belum punya printer struk?',
    a: 'Bisa. Anda dapat menyelesaikan transaksi tanpa cetak struk, mengunduh bukti transaksi dalam format PDF, atau membagikannya langsung ke WhatsApp pembeli tanpa biaya tambahan.',
  },
  {
    q: 'Bagaimana jika internet di toko sedang mati?',
    a: 'Halaman kasir tetap bisa digunakan karena data tersimpan sementara di perangkat Anda, lalu otomatis menyesuaikan kembali saat internet menyala.',
  },
  {
    q: 'Apakah data usaha dan pelanggan saya aman?',
    a: 'Seluruh data transaksi, barang, dan pelanggan sepenuhnya milik usaha Anda, terpisah antar-akun, serta dilindungi sesuai aturan perlindungan data pribadi.',
  },
];

function renderComparisonCell(val: string | boolean, highlight?: boolean) {
  if (val === true) {
    return (
      <span
        aria-label="Termasuk"
        className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-emerald-50 text-emerald-700"
      >
        <Check className="h-3.5 w-3.5" strokeWidth={2.25} />
      </span>
    );
  }
  if (val === false) {
    return (
      <span aria-label="Tidak termasuk" className="inline-flex h-6 w-6 items-center justify-center text-stone-300">
        <Minus className="h-4 w-4" strokeWidth={1.75} />
      </span>
    );
  }
  return (
    <span
      className={`text-xs leading-snug ${
        highlight ? 'font-semibold text-emerald-800' : 'font-medium text-stone-700'
      }`}
    >
      {val}
    </span>
  );
}


export function LandingPage() {
  const { navigate, session, frozenAddOnCodes, isQrisFrozen } = useApp();
  const [activeGroup, setActiveGroup] = useState<'ALL' | VerticalCategoryGroup>('ALL');
  const [activeVertical, setActiveVertical] = useState<BusinessVertical>('WARUNG_SEMBAKO');
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('MONTHLY');
  const [activePlanIndex, setActivePlanIndex] = useState<number>(2); // PRO spotlight
  const [showComparison, setShowComparison] = useState<boolean>(false);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  const visiblePlans = useMemo(
    () => getVisibleHybridPlans(frozenAddOnCodes),
    [frozenAddOnCodes]
  );
  const visibleAddOns = useMemo(
    () => getVisibleAddOnDefinitions(frozenAddOnCodes),
    [frozenAddOnCodes]
  );
  const visibleComparisonRows = useMemo(
    () => getVisiblePlanComparisonRows(frozenAddOnCodes),
    [frozenAddOnCodes]
  );
  const heroSummaryPoints = useMemo(() => buildHeroSummaryPoints(isQrisFrozen), [isQrisFrozen]);
  const advantages = useMemo(() => buildAdvantages(isQrisFrozen), [isQrisFrozen]);

  const filteredVerticals = useMemo(
    () =>
      activeGroup === 'ALL'
        ? ACTIVE_VERTICAL_DEFINITIONS
        : ACTIVE_VERTICAL_DEFINITIONS.filter((v) => v.categoryGroup === activeGroup),
    [activeGroup]
  );

  const currentVerticalIndex = useMemo(() => {
    const idx = filteredVerticals.findIndex((v) => v.id === activeVertical);
    return idx >= 0 ? idx : 0;
  }, [filteredVerticals, activeVertical]);

  const currentVertical = filteredVerticals[currentVerticalIndex] ?? ACTIVE_VERTICAL_DEFINITIONS[0];

  const handleSelectGroup = (group: 'ALL' | VerticalCategoryGroup) => {
    setActiveGroup(group);
    const list =
      group === 'ALL'
        ? ACTIVE_VERTICAL_DEFINITIONS
        : ACTIVE_VERTICAL_DEFINITIONS.filter((v) => v.categoryGroup === group);
    if (list.length > 0 && !list.some((v) => v.id === activeVertical)) {
      setActiveVertical(list[0].id);
    }
  };

  const handleStepVertical = (direction: -1 | 1) => {
    if (filteredVerticals.length === 0) return;
    const nextIdx = Math.min(
      filteredVerticals.length - 1,
      Math.max(0, currentVerticalIndex + direction)
    );
    setActiveVertical(filteredVerticals[nextIdx].id);
  };

  const handleStepPlan = (direction: -1 | 1) => {
    setActivePlanIndex((prev) => Math.min(visiblePlans.length - 1, Math.max(0, prev + direction)));
  };

  const verticalSwipe = useSwipeGesture({
    currentIndex: currentVerticalIndex,
    itemCount: filteredVerticals.length,
    onStep: handleStepVertical,
    ignoreInteractiveElements: true,
  });

  const planSwipe = useSwipeGesture({
    currentIndex: activePlanIndex,
    itemCount: visiblePlans.length,
    onStep: handleStepPlan,
    ignoreInteractiveElements: true,
  });

  const comparisonCategories = useMemo(
    () => Array.from(new Set(visibleComparisonRows.map((r) => r.category))),
    [visibleComparisonRows]
  );

  const scrollToSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleGoLogin = () =>
    navigate(
      session.role !== 'GUEST'
        ? session.role === 'MASTER_ADMIN'
          ? '/master'
          : '/dashboard'
        : '/login'
    );

  return (
    <div className="min-h-screen bg-[#FAFAF9] text-stone-900 antialiased">
      {/* Clean 3-Zone Top Navigation */}
      <header className="sticky top-0 z-40 bg-[#FAFAF9]/95 backdrop-blur-sm border-b border-stone-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="text-base font-bold tracking-tight text-stone-900 whitespace-nowrap shrink-0"
          >
            KasirAkun <span className="text-emerald-700">UMKM</span>
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-stone-600">
            <button
              type="button"
              onClick={() => scrollToSection('keunggulan')}
              className="hover:text-stone-950 whitespace-nowrap shrink-0 transition-colors"
            >
              Keunggulan
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('umkm')}
              className="hover:text-stone-950 whitespace-nowrap shrink-0 transition-colors"
            >
              Jenis Usaha
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('harga')}
              className="hover:text-stone-950 whitespace-nowrap shrink-0 transition-colors"
            >
              Paket &amp; Harga
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('faq')}
              className="hover:text-stone-950 whitespace-nowrap shrink-0 transition-colors"
            >
              Tanya Jawab
            </button>
            <button
              type="button"
              data-testid="landing-login-btn"
              onClick={handleGoLogin}
              className="text-stone-800 hover:text-emerald-700 font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              Masuk
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleGoLogin}
              className="md:hidden text-xs font-semibold text-stone-700 hover:text-stone-950 whitespace-nowrap shrink-0"
            >
              Masuk
            </button>
            <button
              type="button"
              data-testid="landing-goto-demo-btn"
              onClick={() => navigate('/demo')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg whitespace-nowrap shrink-0 transition-colors"
            >
              <span>Coba Demo</span>
              <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      </header>

      <main>
        {/* 1. Primary Hero — Editorial Text-Only Layout */}
        <section className="bg-[#FAFAF9] border-b border-stone-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-7 space-y-6">
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-stone-500">
                <span className="text-emerald-700 font-semibold">Untuk 22 Jenis UMKM Indonesia</span>
                <span aria-hidden="true">·</span>
                <span>Mulai Rp39.000/bulan · Tersedia Lifetime</span>
                <span aria-hidden="true">·</span>
                <span>Bisa dipakai tanpa printer</span>
              </div>

              <h1 className="text-[clamp(2.15rem,3.8vw,3.35rem)] font-bold tracking-[-0.03em] text-stone-900 leading-[1.08] text-balance">
                Kasir, Stok, dan Pembukuan Rapi untuk 22 Jenis UMKM
              </h1>

              <p className="text-base text-stone-600 leading-relaxed max-w-[54ch]">
                Pilih bidang usaha Anda saat mendaftar. Menu kasir, catatan stok, kirim nota WhatsApp, sampai hitungan pajak otomatis menyesuaikan supaya pekerjaan harian di toko jadi jauh lebih ringan.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  data-testid="landing-hero-demo-btn"
                  onClick={() => navigate('/demo')}
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg whitespace-nowrap transition-colors"
                >
                  <span>Coba Demo Gratis</span>
                  <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
                </button>
                <button
                  type="button"
                  data-testid="landing-hero-onboarding-btn"
                  onClick={() => navigate('/onboarding?mode=real')}
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-stone-800 bg-white hover:bg-stone-100 border border-stone-300 rounded-lg whitespace-nowrap transition-colors"
                >
                  <span>Daftar Usaha Baru</span>
                </button>
                <PWAInstallButton />
              </div>

              <div className="pt-4 border-t border-stone-200 grid grid-cols-3 gap-4 text-xs">
                <div>
                  <p className="font-mono text-base font-bold tabular-nums text-stone-900">22</p>
                  <p className="text-stone-500 mt-0.5">Bidang usaha siap pakai</p>
                </div>
                <div>
                  <p className="font-mono text-base font-bold tabular-nums text-stone-900">Rp39rb</p>
                  <p className="text-stone-500 mt-0.5">Paket mulai per bulan</p>
                </div>
                <div>
                  <p className="font-mono text-base font-bold tabular-nums text-stone-900">Offline</p>
                  <p className="text-stone-500 mt-0.5">Kasir tetap jalan saat sinyal putus</p>
                </div>
              </div>
            </div>

            <div
              data-testid="landing-hero-overview"
              className="lg:col-span-5 bg-white border border-stone-200 rounded-2xl divide-y divide-stone-200 overflow-hidden"
            >
              {heroSummaryPoints.map((pt) => (
                <div key={pt.number} className="px-6 py-5 flex items-start gap-4">
                  <span className="font-mono text-xs font-bold text-emerald-700 pt-0.5 tabular-nums shrink-0">
                    {pt.number}.
                  </span>
                  <div className="space-y-1">
                    <h2 className="text-sm font-bold text-stone-900">{pt.title}</h2>
                    <p className="text-xs text-stone-600 leading-relaxed">{pt.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 2. Keunggulan Aplikasi */}
        <section id="keunggulan" className="py-16 bg-white border-b border-stone-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-semibold text-emerald-700">Kenapa KasirAkun UMKM</p>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-stone-900">
                Dibuat untuk rutinitas nyata di toko, bukan sekadar mencatat angka
              </h2>
              <p className="text-sm sm:text-base text-stone-600 leading-relaxed">
                Bahasa menu mudah dimengerti pemilik usaha maupun kasir baru, jadi bisa langsung dipakai tanpa pelatihan panjang.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {advantages.map((adv) => (
                <div
                  key={adv.number}
                  className={`${adv.span} bg-[#FAFAF9] border border-stone-200 rounded-xl p-6 space-y-2.5`}
                >
                  <span className="font-mono text-xs font-semibold text-emerald-700 tabular-nums">
                    {adv.number}.
                  </span>
                  <h3 className="text-base font-bold text-stone-900 leading-snug">{adv.title}</h3>
                  <p className="text-sm text-stone-600 leading-relaxed">{adv.detail}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 3. 22 Jenis Usaha — Smooth Text-Only Editorial Slider */}
        <section id="umkm" className="py-16 bg-[#FAFAF9] border-b border-stone-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-emerald-700">22 Jenis Usaha Siap Pakai</p>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-stone-900">
                  Pilih Jenis Usaha Anda
                </h2>
                <p className="text-sm text-stone-600">
                  Usap kartu ke kiri atau kanan untuk melihat fitur yang langsung aktif di tiap jenis usaha.
                </p>
              </div>

              <span className="text-xs font-mono font-semibold text-stone-500 tabular-nums self-start md:self-auto">
                {String(currentVerticalIndex + 1).padStart(2, '0')} /{' '}
                {String(filteredVerticals.length).padStart(2, '0')}
              </span>
            </div>

            {/* Category Filter Buttons */}
            <div className="flex flex-wrap items-center gap-2">
              {GROUP_FILTER_OPTIONS.map((grp) => (
                <button
                  key={grp.id}
                  type="button"
                  data-testid={`landing-group-filter-${grp.id}`}
                  onClick={() => handleSelectGroup(grp.id)}
                  className={`px-3.5 py-2 text-xs font-semibold rounded-lg border whitespace-nowrap transition-colors ${
                    activeGroup === grp.id
                      ? 'bg-stone-900 text-white border-stone-900'
                      : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-100 hover:text-stone-900'
                  }`}
                >
                  {grp.label}
                </button>
              ))}
            </div>

            {/* Quick-Jump Selector Grid for all 22 Verticals */}
            <div
              role="tablist"
              aria-label="Pilih 22 Jenis Usaha UMKM"
              className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2"
            >
              {filteredVerticals.map((item) => {
                const Icon = getVerticalIcon(item.id);
                const isActive = item.id === currentVertical.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    data-testid={`landing-vertical-tab-${item.id}`}
                    onClick={() => setActiveVertical(item.id)}
                    className={`flex items-center gap-2 px-3 py-2 text-left text-xs font-semibold rounded-lg border transition-colors ${
                      isActive
                        ? 'border-emerald-600 text-emerald-950 bg-emerald-50/80'
                        : 'border-stone-200 text-stone-600 bg-white hover:border-stone-300 hover:text-stone-900'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-emerald-700' : 'text-stone-400'
                      }`}
                      strokeWidth={1.75}
                    />
                    <span className="truncate">{item.shortLabel}</span>
                  </button>
                );
              })}
            </div>

            {/* Hand-Swipeable Horizontal Track for UMKM Explanation */}
            <div
              data-testid="landing-vertical-panel"
              className="rounded-2xl border border-stone-200 bg-white overflow-hidden"
            >
              <div
                {...verticalSwipe.bind}
                className={`overflow-hidden touch-pan-y select-none ${
                  verticalSwipe.isDragging ? 'cursor-grabbing' : 'cursor-grab'
                }`}
              >
                <div
                  className={`flex will-change-transform ${
                    verticalSwipe.isDragging
                      ? 'transition-none'
                      : 'transition-transform duration-400 ease-[cubic-bezier(0.16,1,0.3,1)]'
                  }`}
                  style={{
                    transform: `translate3d(calc(-${currentVerticalIndex * 100}% + ${verticalSwipe.dragOffsetPx}px), 0, 0)`,
                  }}
                >
                  {filteredVerticals.map((vertical) => {
                    const SlideIcon = getVerticalIcon(vertical.id);
                    return (
                      <div
                        key={vertical.id}
                        className="w-full shrink-0 p-6 sm:p-8 lg:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start"
                      >
                        {/* Left: Clean Editorial Overview */}
                        <div className="lg:col-span-5 space-y-4">
                          <div className="flex items-center gap-2.5 text-xs text-stone-500">
                            <SlideIcon className="w-4 h-4 text-emerald-700 shrink-0" strokeWidth={1.75} />
                            <span className="font-semibold text-emerald-700">
                              {VERTICAL_GROUP_LABELS[vertical.categoryGroup]}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{vertical.label}</span>
                          </div>

                          <h3 className="text-xl sm:text-2xl font-bold tracking-[-0.02em] text-stone-900 leading-snug">
                            {vertical.headline}
                          </h3>

                          <ul className="space-y-2.5 pt-2 border-t border-stone-200">
                            {vertical.keyBenefits.map((benefit) => (
                              <li
                                key={benefit}
                                className="flex items-start gap-2.5 text-xs sm:text-sm text-stone-700 leading-relaxed"
                              >
                                <Check
                                  className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5"
                                  strokeWidth={2}
                                />
                                <span>{benefit}</span>
                              </li>
                            ))}
                          </ul>
                        </div>

                        {/* Right: 4 Active Features */}
                        <div className="lg:col-span-7 bg-[#FAFAF9] border border-stone-200 rounded-xl p-5 sm:p-6 space-y-4">
                          <div className="flex items-center justify-between gap-2 pb-3 border-b border-stone-200">
                            <p className="text-xs font-semibold text-stone-600">
                              Fitur yang langsung tersedia untuk {vertical.shortLabel}
                            </p>
                            <span className="text-xs font-mono text-stone-400 tabular-nums">
                              {vertical.features.length} fitur utama
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                            {vertical.features.map((feat, idx) => (
                              <div key={feat.title} className="space-y-1">
                                <div className="flex items-baseline gap-1.5">
                                  <span className="font-mono text-[11px] font-semibold text-emerald-700 tabular-nums">
                                    0{idx + 1}.
                                  </span>
                                  <h4 className="text-sm font-bold text-stone-900">{feat.title}</h4>
                                </div>
                                <p className="text-xs text-stone-600 leading-relaxed pl-5">
                                  {feat.detail}
                                </p>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Subtle Swipe Progress Footer */}
              <div className="px-6 sm:px-8 py-3.5 bg-[#FAFAF9] border-t border-stone-200 flex flex-wrap items-center justify-between gap-4 text-xs text-stone-500">
                <span>
                  Sedang melihat: <strong className="text-stone-800">{currentVertical.label}</strong>
                </span>
                <span className="text-stone-500">
                  Geser kiri / kanan untuk berpindah jenis usaha
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* 4. Paket & Harga — Single Smooth Package Slider (No Checkout Shortcuts, Hidden Comparison Table) */}
        <section id="harga" className="py-16 bg-white border-b border-stone-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-emerald-700">Transparan &amp; Terjangkau</p>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-stone-900">
                  Pilihan Paket &amp; Harga
                </h2>
                <p className="text-sm text-stone-600 max-w-2xl">
                  Mulai dari Rp39.000/bulan, Tahunan Gratis 2 Bulan, atau Lifetime 1x bayar. Setiap paket sudah disusun agar selalu lebih hemat dibanding membeli fitur tambahannya secara terpisah.
                </p>
              </div>

              {/* Billing Cycle Switch */}
              <div
                role="group"
                aria-label="Pilih siklus tagihan"
                className="inline-flex flex-wrap items-center p-1 bg-stone-100 rounded-lg border border-stone-200 self-start lg:self-auto"
              >
                <button
                  type="button"
                  data-testid="billing-toggle-monthly"
                  onClick={() => setBillingCycle('MONTHLY')}
                  className={`px-3.5 py-2 text-xs font-semibold rounded-md whitespace-nowrap transition-colors ${
                    billingCycle === 'MONTHLY'
                      ? 'bg-white text-stone-900 shadow-sm'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  Bulanan
                </button>
                <button
                  type="button"
                  data-testid="billing-toggle-annual"
                  onClick={() => setBillingCycle('ANNUAL')}
                  className={`px-3.5 py-2 text-xs font-semibold rounded-md whitespace-nowrap transition-colors ${
                    billingCycle === 'ANNUAL'
                      ? 'bg-white text-stone-900 shadow-sm'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  Tahunan · Gratis 2 Bln
                </button>
                <button
                  type="button"
                  data-testid="billing-toggle-lifetime"
                  onClick={() => setBillingCycle('LIFETIME')}
                  className={`px-3.5 py-2 text-xs font-semibold rounded-md whitespace-nowrap transition-colors ${
                    billingCycle === 'LIFETIME'
                      ? 'bg-emerald-700 text-white shadow-sm'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  Lifetime · 1x Bayar
                </button>
              </div>
            </div>

            {/* Single Unified Smooth Package Slider — Pure Explanation, Zero Checkout Buttons */}
            <div
              data-testid="landing-plan-hero-slider"
              className="rounded-2xl border border-stone-200 bg-[#FAFAF9] overflow-hidden"
            >
              {/* Slider Selector Bar */}
              <div className="px-5 py-3.5 bg-white border-b border-stone-200 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {visiblePlans.map((plan, idx) => {
                    const selected = idx === activePlanIndex;
                    const priceValue =
                      billingCycle === 'LIFETIME'
                        ? plan.lifetimePrice
                        : billingCycle === 'ANNUAL'
                        ? plan.annualMonthlyEquivalent
                        : plan.monthlyPrice;
                    return (
                      <button
                        key={plan.code}
                        type="button"
                        data-testid={`plan-slide-tab-${plan.code}`}
                        onClick={() => setActivePlanIndex(idx)}
                        className={`px-3.5 py-2 text-xs font-semibold rounded-lg border whitespace-nowrap transition-colors ${
                          selected
                            ? 'bg-stone-900 text-white border-stone-900'
                            : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                        }`}
                      >
                        <span>{plan.name.replace('Paket ', '')}</span>
                        <span className="mx-1.5 opacity-45">·</span>
                        <span className="font-mono tabular-nums">{formatRupiah(priceValue)}</span>
                      </button>
                    );
                  })}
                </div>

                <span className="text-xs font-mono font-semibold text-stone-500 tabular-nums">
                  0{activePlanIndex + 1} / 0{visiblePlans.length}
                </span>
              </div>

              {/* Hand-Swipeable Horizontal Track for the 4 Packages */}
              <div
                {...planSwipe.bind}
                className={`overflow-hidden touch-pan-y select-none ${
                  planSwipe.isDragging ? 'cursor-grabbing' : 'cursor-grab'
                }`}
              >
                <div
                  className={`flex will-change-transform ${
                    planSwipe.isDragging
                      ? 'transition-none'
                      : 'transition-transform duration-400 ease-[cubic-bezier(0.16,1,0.3,1)]'
                  }`}
                  style={{
                    transform: `translate3d(calc(-${activePlanIndex * 100}% + ${planSwipe.dragOffsetPx}px), 0, 0)`,
                  }}
                >
                  {visiblePlans.map((plan) => {
                    const meta = PLAN_SPOTLIGHT_META[plan.code];
                    const shownPrice =
                      billingCycle === 'LIFETIME'
                        ? plan.lifetimePrice
                        : billingCycle === 'ANNUAL'
                        ? plan.annualMonthlyEquivalent
                        : plan.monthlyPrice;
                    return (
                      <div
                        key={plan.code}
                        data-testid={`landing-plan-slide-${plan.code}`}
                        className="w-full shrink-0 p-6 sm:p-8 lg:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start"
                      >
                        <div className="lg:col-span-5 space-y-4">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500">
                            <span className="font-semibold text-emerald-700">
                              {plan.badge ?? plan.name}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {plan.maxBranches} Lokasi · Maks {plan.maxStaff} Akun
                            </span>
                          </div>

                          <div>
                            <h3 className="text-2xl sm:text-3xl font-bold tracking-[-0.02em] text-stone-900">
                              {plan.name}
                            </h3>
                            <p className="text-sm text-stone-600 mt-1">{meta.audience}</p>
                          </div>

                          <div className="pt-2">
                            <div className="flex items-baseline gap-1.5">
                              <span className="text-3xl sm:text-4xl font-bold font-mono tabular-nums text-stone-900">
                                {formatRupiah(shownPrice)}
                              </span>
                              <span className="text-sm text-stone-500">
                                {billingCycle === 'LIFETIME' ? '1x bayar' : '/bulan'}
                              </span>
                            </div>
                            <p className="text-xs text-stone-500 mt-1 font-mono tabular-nums">
                              {billingCycle === 'LIFETIME'
                                ? `Aktif selamanya · Hemat dibanding tahunan ${formatRupiah(plan.annualPrice)}/thn`
                                : billingCycle === 'ANNUAL'
                                ? `Gratis 2 bulan (${formatRupiah(plan.annualPrice)}/thn) · Lifetime ${formatRupiah(plan.lifetimePrice)}`
                                : `Tahunan ${formatRupiah(plan.annualMonthlyEquivalent)}/bln · Lifetime ${formatRupiah(plan.lifetimePrice)}`}
                            </p>
                          </div>

                          <p className="text-xs font-medium text-emerald-800 pt-2 border-t border-stone-200 leading-relaxed">
                            {meta.bundleSavingNote}
                          </p>
                        </div>

                        <div className="lg:col-span-7 bg-white border border-stone-200 rounded-xl p-6 space-y-4">
                          <p className="text-sm text-stone-700 leading-relaxed">{meta.summary}</p>
                          <div className="border-t border-stone-200 pt-4">
                            <p className="text-xs font-semibold text-stone-500 mb-3">
                              Yang sudah termasuk di {plan.name}
                            </p>
                            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              {getVisibleFeaturedModules(plan.code, meta.featuredModules, frozenAddOnCodes).map((mod) => (
                                <li
                                  key={mod}
                                  className="flex items-start gap-2 text-xs sm:text-sm text-stone-800 leading-snug"
                                >
                                  <Check
                                    className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5"
                                    strokeWidth={2}
                                  />
                                  <span>{mod}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Subtle Swipe Indicator Bar */}
              <div className="px-6 sm:px-8 py-3.5 bg-white border-t border-stone-200 flex items-center justify-between gap-4 text-xs text-stone-500">
                <div className="flex items-center gap-1.5" aria-hidden="true">
                  {visiblePlans.map((plan, idx) => (
                    <span
                      key={plan.code}
                      className={`h-1.5 rounded-full transition-all duration-300 ${
                        idx === activePlanIndex ? 'w-6 bg-emerald-600' : 'w-1.5 bg-stone-300'
                      }`}
                    />
                  ))}
                </div>
                <span>Geser kiri / kanan untuk melihat paket lainnya</span>
              </div>
            </div>

            {/* Hidden-by-Default Full Comparison Table Trigger */}
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-stone-200 bg-[#FAFAF9] px-5 py-4">
                <div>
                  <h3 className="text-sm font-bold text-stone-900">
                    Ingin membandingkan fitur LITE, BASIC, PRO, dan EXPERT secara berdampingan?
                  </h3>
                  <p className="text-xs text-stone-600 mt-0.5">
                    Klik tombol di samping untuk membuka tabel perbandingan lengkap antar paket.
                  </p>
                </div>
                <button
                  type="button"
                  data-testid="toggle-package-comparison-btn"
                  aria-expanded={showComparison}
                  onClick={() => setShowComparison((prev) => !prev)}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-stone-900 bg-white hover:bg-stone-100 border border-stone-300 rounded-lg whitespace-nowrap shrink-0 transition-colors"
                >
                  <span>
                    {showComparison
                      ? 'Sembunyikan Perbandingan Paket'
                      : 'Lihat Perbandingan Lengkap'}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-stone-600 transition-transform duration-300 ${
                      showComparison ? 'rotate-180' : ''
                    }`}
                    strokeWidth={1.75}
                  />
                </button>
              </div>

              {showComparison && (
                <div
                  data-testid="landing-comparison-table"
                  className="overflow-x-auto rounded-xl border border-stone-200 bg-white"
                >
                  <table className="w-full min-w-[740px] border-collapse text-left">
                    <thead>
                      <tr className="border-b border-stone-200 bg-[#FAFAF9]">
                        <th className="w-[36%] px-4 py-3.5 text-xs font-semibold text-stone-600">
                          Fitur Utama
                        </th>
                        {visiblePlans.map((plan) => {
                          const priceVal =
                            billingCycle === 'LIFETIME'
                              ? plan.lifetimePrice
                              : billingCycle === 'ANNUAL'
                              ? plan.annualMonthlyEquivalent
                              : plan.monthlyPrice;
                          const isPopular = plan.code === 'PRO';
                          return (
                            <th
                              key={plan.code}
                              className={`w-[16%] px-3 py-3.5 text-center align-top ${
                                isPopular ? 'bg-emerald-50/60' : ''
                              }`}
                            >
                              <div className="text-xs font-bold text-stone-900">
                                {plan.name.replace('Paket ', '')}
                              </div>
                              <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-emerald-700">
                                {formatRupiah(priceVal)}
                                {billingCycle === 'LIFETIME' ? ' 1x' : '/bln'}
                              </div>
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {comparisonCategories.map((cat) => (
                        <React.Fragment key={cat}>
                          <tr className="bg-stone-50/90">
                            <td colSpan={5} className="px-4 py-2 text-xs font-bold text-stone-700">
                              {cat}
                            </td>
                          </tr>
                          {visibleComparisonRows.filter((r) => r.category === cat).map((row) => (
                            <tr key={row.label} className="hover:bg-stone-50/60">
                              <td className="px-4 py-3">
                                <div className="text-xs sm:text-sm font-medium text-stone-900">
                                  {row.label}
                                </div>
                                {row.hint && (
                                  <div className="mt-0.5 text-xs text-stone-500">{row.hint}</div>
                                )}
                              </td>
                              <td className="px-3 py-3 text-center">
                                {renderComparisonCell(row.lite)}
                              </td>
                              <td className="px-3 py-3 text-center">
                                {renderComparisonCell(row.basic)}
                              </td>
                              <td className="bg-emerald-50/25 px-3 py-3 text-center">
                                {renderComparisonCell(row.pro, true)}
                              </td>
                              <td className="px-3 py-3 text-center">
                                {renderComparisonCell(row.expert)}
                              </td>
                            </tr>
                          ))}
                        </React.Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Informational Add-On Reference Strip */}
            {visibleAddOns.length > 0 && (
              <div className="bg-[#FAFAF9] rounded-xl border border-stone-200 p-6 space-y-4">
                <div className="flex flex-col md:flex-row md:items-baseline justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-stone-900">
                      Fitur Tambahan (Opsional)
                    </h3>
                    <p className="text-xs text-stone-600 mt-0.5">
                      Cukup aktifkan fitur yang memang diperlukan. Jika total paket dan fitur tambahan melewati harga paket di atasnya, sistem otomatis menyarankan paket yang lebih hemat.
                    </p>
                  </div>
                  <span className="text-xs text-stone-500">
                    Harga belum termasuk PPN
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                  {visibleAddOns.map((addon) => {
                  const includedLabel =
                    addon.includedInPlans.length > 0
                      ? `Sudah termasuk di ${addon.includedInPlans[0]}${
                          addon.includedInPlans.length > 1 ? '+' : ''
                        }`
                      : 'Opsional di semua paket';
                  return (
                    <div
                      key={addon.code}
                      className="px-3.5 py-3 rounded-lg border border-stone-200 bg-white flex flex-col justify-between gap-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-bold text-stone-900 leading-snug">
                          {addon.shortLabel}
                        </span>
                        <span className="text-xs font-mono font-bold tabular-nums text-emerald-700 shrink-0">
                          +{formatRupiah(addon.monthlyPrice)}
                        </span>
                      </div>
                      <p className="text-[11px] text-stone-500 leading-snug">
                        {addon.code === 'ADDON_WA_FONNTE'
                          ? `${includedLabel} · 1.000 pesan Rp35rb / 10.000 pesan Rp70rb`
                          : includedLabel}
                      </p>
                    </div>
                  );
                })}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* 5. Tanya Jawab (FAQ) */}
        <section id="faq" className="py-16 bg-[#FAFAF9] border-b border-stone-200">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-emerald-700">Tanya Jawab</p>
              <h2 className="text-2xl font-bold tracking-[-0.02em] text-stone-900">
                Pertanyaan yang Sering Ditanyakan
              </h2>
            </div>

            <div className="bg-white border border-stone-200 rounded-xl divide-y divide-stone-200">
              {SHORT_FAQ.map((item, idx) => {
                const open = openFaqIdx === idx;
                return (
                  <div key={item.q}>
                    <button
                      type="button"
                      onClick={() => setOpenFaqIdx(open ? null : idx)}
                      className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-stone-50 transition-colors"
                    >
                      <span className="text-sm font-semibold text-stone-900">{item.q}</span>
                      <ChevronDown
                        className={`w-4 h-4 text-stone-500 shrink-0 transition-transform ${
                          open ? 'rotate-180' : ''
                        }`}
                        strokeWidth={1.75}
                      />
                    </button>
                    {open && (
                      <div className="px-5 pb-4 text-sm text-stone-600 leading-relaxed">
                        {item.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Editorial Footer with Legal Links */}
      <footer className="bg-stone-900 text-stone-400">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="space-y-1.5 max-w-md">
              <div className="text-white font-bold text-base tracking-tight">
                KasirAkun <span className="text-emerald-400">UMKM</span>
              </div>
              <p className="text-xs text-stone-400 leading-relaxed">
                Aplikasi kasir, pengelolaan stok, kontrak digital, pembukuan, dan kepatuhan pajak untuk 22 jenis usaha UMKM di Indonesia.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium">
              <button
                type="button"
                onClick={() => navigate('/demo')}
                className="hover:text-white transition-colors"
              >
                Coba Demo
              </button>
              <button
                type="button"
                onClick={() => navigate('/onboarding?mode=real')}
                className="hover:text-white transition-colors"
              >
                Daftar Akun
              </button>
              <button
                type="button"
                onClick={() => navigate('/login')}
                className="hover:text-white transition-colors"
              >
                Masuk
              </button>
              <button
                type="button"
                data-testid="footer-terms-link"
                onClick={() => navigate('/syarat-ketentuan')}
                className="hover:text-white transition-colors"
              >
                Syarat &amp; Ketentuan
              </button>
              <button
                type="button"
                data-testid="footer-privacy-link"
                onClick={() => navigate('/kebijakan-privasi')}
                className="hover:text-white transition-colors"
              >
                Kebijakan Privasi
              </button>
              <button
                type="button"
                onClick={() => navigate('/login')}
                className="hover:text-white transition-colors"
              >
                Masuk Akun
              </button>
            </div>
          </div>

          <div className="pt-6 border-t border-stone-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-[11px] text-stone-500">
            <span>© 2026 KasirAkun UMKM · Seluruh hak dilindungi.</span>
            <span>
              Penggunaan layanan mengikuti Syarat &amp; Ketentuan serta Kebijakan Privasi (UU PDP).
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
