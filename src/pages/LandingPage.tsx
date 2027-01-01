import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Apple,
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
  Flame,
  GraduationCap,
  Hammer,
  Home,
  Minus,
  PawPrint,
  Scissors,
  Shirt,
  ShoppingBag,
  Snowflake,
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
import { RollingNumber, SharedTabIndicator } from '../components/ui/MotionPrimitives';
import {
  MOTION_DURATION,
  MOTION_EASE_EXIT,
  MOTION_EASE_OUT,
  MOTION_SPRING,
} from '../lib/ui/motion-system';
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
    case 'TOKO_BUAH_SAYUR':
      return Apple;
    case 'TOKO_DUPA_SEMBAHYANG':
      return Flame;
    case 'TOKO_FROZEN_FOOD':
      return Snowflake;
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
      title: 'Menu pas sesuai jenis usaha',
      detail: 'Warung tidak melihat menu meja restoran. Pemilik kost tidak direpotkan menu gudang.',
    },
    {
      number: '02',
      title: 'Tetap jalan saat sinyal putus',
      detail: 'Kasir tetap mencatat transaksi di perangkat Anda dan tetap bisa jalan tanpa printer struk.',
    },
    {
      number: '03',
      title: 'Stok, belanja & untung langsung cocok',
      detail: qrisFrozen
        ? 'Penjualan tunai, belanja stok, hingga retur otomatis masuk laporan tanpa rekap ulang.'
        : 'Penjualan tunai, QRIS, hingga retur barang otomatis masuk laporan tanpa rekap ulang.',
    },
    {
      number: '04',
      title: 'Hitungan pajak nasional & daerah otomatis',
      detail: 'Pantau batas bebas pajak Rp500 juta, PPN, dan pajak daerah sesuai kota Anda.',
    },
  ];
}

function buildAdvantages(qrisFrozen: boolean) {
  return [
    {
      number: '01',
      title: 'Tampilan bersih, hanya tampilkan yang dipakai',
      detail:
        'Menu kasir, stok, dan laporan otomatis mengikuti bidang usaha Anda. Setiap fungsi terpisah rapi agar pemilik maupun staf tidak bingung.',
      span: 'lg:col-span-2',
    },
    {
      number: '02',
      title: 'Kasir cepat, bisa tanpa sinyal & tanpa printer',
      detail:
        'Dilengkapi ribuan data barcode barang siap scan. Belum punya printer? Unduh nota PDF atau kirim langsung ke WhatsApp pembeli.',
      span: 'lg:col-span-1',
    },
    {
      number: '03',
      title: 'Tutup kasir jadi lebih tenang',
      detail: qrisFrozen
        ? 'Setoran tunai harian terhitung otomatis sehingga selisih laci langsung terlihat. Shift kasir juga bisa dimatikan bila tidak diperlukan.'
        : 'Penjualan tunai dan QRIS tersinkron otomatis sehingga selisih laci langsung terlihat. Shift kasir juga bisa dimatikan bila tidak diperlukan.',
      span: 'lg:col-span-1',
    },
    {
      number: '04',
      title: 'Laporan rapi tanpa harus paham akuntansi',
      detail:
        'Cukup catat transaksi harian, belanja stok, dan pengeluaran. Laporan untung-rugi langsung jadi dan bisa diunduh dalam PDF.',
      span: 'lg:col-span-1',
    },
    {
      number: '05',
      title: 'Harga jelas & fitur tambahan fleksibel',
      detail:
        'Cukup pilih Paket Basic Rp49.000/bulan atau Pro Rp99.000/bulan, lebih hemat bayar tahunan (gratis 2 bulan). Cetak struk, promo, simulasi harga, dan pajak UMKM sudah termasuk.',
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

  const verticalSwipe = useSwipeGesture({
    currentIndex: currentVerticalIndex,
    itemCount: filteredVerticals.length,
    onStep: handleStepVertical,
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
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-4 lg:gap-8">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="text-sm sm:text-base font-bold tracking-tight text-stone-900 whitespace-nowrap shrink-0"
          >
            KasirAkun <span className="text-emerald-700">UMKM</span>
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-stone-600">
            <button
              type="button"
              data-testid="landing-goto-directory-btn"
              onClick={() => navigate('/jelajah')}
              className="text-emerald-700 hover:text-emerald-800 font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              Jelajah Toko
            </button>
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
              data-testid="landing-login-btn"
              onClick={handleGoLogin}
              className="text-stone-800 hover:text-emerald-700 font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              Masuk
            </button>
          </nav>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={() => navigate('/jelajah')}
              className="md:hidden text-xs font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap shrink-0"
            >
              Jelajah
            </button>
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
              className="inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-4 py-1.5 sm:py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg whitespace-nowrap shrink-0 transition-colors"
            >
              <span>Coba Demo</span>
              <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      </header>

      <main>
        {/* 1. Primary Hero — Editorial Split Layout */}
        <section className="bg-[#FAFAF9] border-b border-stone-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
            <div className="lg:col-span-7 space-y-6">
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-stone-500">
                <span className="text-emerald-700 font-semibold">
                  Untuk {ACTIVE_VERTICAL_DEFINITIONS.length} Jenis UMKM Indonesia
                </span>
                <span aria-hidden="true">·</span>
                <span>Mulai Rp49.000/bln</span>
                <span aria-hidden="true">·</span>
                <span>Bisa tanpa printer</span>
              </div>

              <h1 className="text-[clamp(2rem,3.8vw,3.45rem)] font-bold tracking-[-0.03em] text-stone-900 leading-[1.08] text-balance">
                Kasir, Stok, dan Laporan Rapi untuk {ACTIVE_VERTICAL_DEFINITIONS.length} Jenis UMKM
              </h1>

              <p className="text-[15px] sm:text-base text-stone-600 leading-[1.65] max-w-[54ch]">
                Pilih jenis usaha Anda saat mendaftar. Menu kasir, catatan stok, nota WhatsApp, sampai hitungan pajak otomatis menyesuaikan kebutuhan usaha Anda.
              </p>

              <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3 pt-1">
                <button
                  type="button"
                  data-testid="landing-hero-demo-btn"
                  onClick={() => navigate('/demo')}
                  className="ka-press inline-flex items-center justify-center gap-2 min-h-[46px] px-5 py-3 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg whitespace-nowrap"
                >
                  <span>Coba Demo Gratis</span>
                  <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
                </button>
                <div className="grid grid-cols-2 sm:flex items-center gap-2.5 sm:gap-3">
                  <button
                    type="button"
                    data-testid="landing-hero-onboarding-btn"
                    onClick={() => navigate('/onboarding?mode=real')}
                    className="ka-press inline-flex items-center justify-center gap-2 min-h-[46px] px-4 sm:px-5 py-3 text-xs sm:text-sm font-semibold text-stone-800 bg-white hover:bg-stone-100 border border-stone-300 rounded-lg whitespace-nowrap"
                  >
                    <span>Daftar Usaha Baru</span>
                  </button>
                  <PWAInstallButton
                    variant="subtle"
                    className="min-h-[46px] px-3.5 sm:px-4 text-xs sm:text-sm bg-white/70 hover:bg-stone-100 border-stone-300"
                  />
                </div>
              </div>

              <div className="pt-5 border-t border-stone-200 grid grid-cols-3 gap-4 sm:gap-6 text-xs">
                <div>
                  <p className="font-mono text-base sm:text-lg font-bold tracking-[-0.02em] tabular-nums text-stone-900">
                    {ACTIVE_VERTICAL_DEFINITIONS.length}
                  </p>
                  <p className="text-stone-500 mt-0.5 leading-snug">Jenis usaha siap pakai</p>
                </div>
                <div>
                  <p className="font-mono text-base sm:text-lg font-bold tracking-[-0.02em] tabular-nums text-stone-900">
                    Rp49rb
                  </p>
                  <p className="text-stone-500 mt-0.5 leading-snug">Paket Basic per bulan</p>
                </div>
                <div>
                  <p className="font-mono text-base sm:text-lg font-bold tracking-[-0.02em] tabular-nums text-stone-900">
                    Tetap Jalan
                  </p>
                  <p className="text-stone-500 mt-0.5 leading-snug">Kasir aman saat sinyal putus</p>
                </div>
              </div>
            </div>

            <div
              data-testid="landing-hero-overview"
              className="lg:col-span-5 bg-white border border-stone-200 rounded-xl divide-y divide-stone-200 overflow-hidden"
            >
              {heroSummaryPoints.map((pt) => (
                <div key={pt.number} className="px-5 sm:px-6 py-4 sm:py-5 flex items-start gap-4">
                  <span className="font-mono text-xs font-bold text-emerald-700 pt-0.5 tabular-nums shrink-0">
                    {pt.number}.
                  </span>
                  <div className="space-y-1">
                    <h2 className="text-sm font-bold tracking-[-0.01em] text-stone-900">{pt.title}</h2>
                    <p className="text-xs sm:text-[13px] text-stone-600 leading-relaxed">{pt.detail}</p>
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
                Dibuat untuk rutinitas nyata di toko agar transaksi dan stok selalu cocok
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

        {/* 3. 25 Jenis Usaha — Smooth Text-Only Editorial Slider */}
        <section id="umkm" className="py-16 bg-[#FAFAF9] border-b border-stone-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-emerald-700">25 Jenis Usaha Siap Pakai</p>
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

            {/* Category Filter Buttons with Shared-Element Spring Indicator */}
            <div className="flex flex-wrap items-center gap-2">
              {GROUP_FILTER_OPTIONS.map((grp) => {
                const isSelected = activeGroup === grp.id;
                return (
                  <button
                    key={grp.id}
                    type="button"
                    data-testid={`landing-group-filter-${grp.id}`}
                    onClick={() => handleSelectGroup(grp.id)}
                    className={`ka-press relative px-3.5 py-2 text-xs font-semibold rounded-lg border whitespace-nowrap transition-colors ${
                      isSelected
                        ? 'text-white border-stone-900'
                        : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-100 hover:text-stone-900'
                    }`}
                  >
                    {isSelected && (
                      <SharedTabIndicator
                        layoutId="landing-group-filter-bg"
                        className="absolute inset-0 rounded-lg bg-stone-900"
                      />
                    )}
                    <span className="relative z-10">{grp.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Quick-Jump Selector Grid for all 25 Verticals (Layout Animation on filter) */}
            <div
              role="tablist"
              aria-label="Pilih 25 Jenis Usaha UMKM"
              className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2"
            >
              {filteredVerticals.map((item) => {
                const Icon = getVerticalIcon(item.id);
                const isActive = item.id === currentVertical.id;
                return (
                  <motion.button
                    layout
                    transition={MOTION_SPRING.layout}
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    data-testid={`landing-vertical-tab-${item.id}`}
                    onClick={() => setActiveVertical(item.id)}
                    className={`ka-press relative flex items-center gap-2 px-3 py-2 text-left text-xs font-semibold rounded-lg border transition-colors ${
                      isActive
                        ? 'border-emerald-600 text-emerald-950'
                        : 'border-stone-200 text-stone-600 bg-white hover:border-stone-300 hover:text-stone-900'
                    }`}
                  >
                    {isActive && (
                      <SharedTabIndicator
                        layoutId="landing-vertical-active-bg"
                        className="absolute inset-0 rounded-lg bg-emerald-50/90"
                      />
                    )}
                    <Icon
                      className={`relative z-10 w-4 h-4 shrink-0 ${
                        isActive ? 'text-emerald-700' : 'text-stone-400'
                      }`}
                      strokeWidth={1.75}
                    />
                    <span className="relative z-10 truncate">{item.shortLabel}</span>
                  </motion.button>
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
                  Cukup 2 pilihan paket yang jelas: Paket Basic Rp49.000/bulan atau Paket Pro Rp99.000/bulan. Bayar tahunan lebih hemat (gratis 2 bulan), dan semua paket sudah termasuk cetak struk, simulasi harga jual, promo pelanggan, serta pajak UMKM sederhana.
                </p>
              </div>

              {/* Billing Cycle Switch with Shared-Element Spring Indicator */}
              <div
                role="group"
                aria-label="Pilih siklus tagihan"
                className="inline-flex flex-wrap items-center p-1 bg-stone-100 rounded-lg border border-stone-200 self-start lg:self-auto"
              >
                <button
                  type="button"
                  data-testid="billing-toggle-monthly"
                  onClick={() => setBillingCycle('MONTHLY')}
                  className={`relative px-3.5 py-2 text-xs font-semibold rounded-md whitespace-nowrap transition-colors ${
                    billingCycle === 'MONTHLY'
                      ? 'text-stone-900'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {billingCycle === 'MONTHLY' && (
                    <SharedTabIndicator
                      layoutId="landing-billing-cycle-pill"
                      className="absolute inset-0 rounded-md bg-white shadow-xs"
                    />
                  )}
                  <span className="relative z-10">Bulanan</span>
                </button>
                <button
                  type="button"
                  data-testid="billing-toggle-annual"
                  onClick={() => setBillingCycle('ANNUAL')}
                  className={`relative px-3.5 py-2 text-xs font-semibold rounded-md whitespace-nowrap transition-colors ${
                    billingCycle === 'ANNUAL'
                      ? 'text-stone-900'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {billingCycle === 'ANNUAL' && (
                    <SharedTabIndicator
                      layoutId="landing-billing-cycle-pill"
                      className="absolute inset-0 rounded-md bg-white shadow-xs"
                    />
                  )}
                  <span className="relative z-10">Tahunan · Hemat 2 Bln</span>
                </button>
              </div>
            </div>

            {/* 2 Simplified Core Packages Side-by-Side (Basic & Pro) */}
            <div
              data-testid="landing-plan-hero-slider"
              className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch"
            >
              {visiblePlans.map((plan) => {
                const meta = PLAN_SPOTLIGHT_META[plan.code];
                const isPro = plan.code === 'PRO';
                const shownPrice =
                  billingCycle === 'ANNUAL'
                    ? plan.annualMonthlyEquivalent
                    : plan.monthlyPrice;
                const featuredModules = getVisibleFeaturedModules(
                  plan.code,
                  meta.featuredModules,
                  frozenAddOnCodes
                );
                return (
                  <div
                    key={plan.code}
                    data-testid={`landing-plan-slide-${plan.code}`}
                    className={`rounded-2xl border p-6 sm:p-8 flex flex-col justify-between gap-6 ${
                      isPro
                        ? 'bg-[#FAFAF9] border-emerald-600 ring-1 ring-emerald-600/20'
                        : 'bg-[#FAFAF9] border-stone-200'
                    }`}
                  >
                    <div className="space-y-5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span
                          className={`font-semibold ${
                            isPro ? 'text-emerald-700' : 'text-stone-600'
                          }`}
                        >
                          {plan.badge ?? plan.name}
                        </span>
                        <span className="font-mono text-stone-500 tabular-nums">
                          {plan.maxBranches} Lokasi · Maks {plan.maxStaff} Pegawai (termasuk Pemilik)
                        </span>
                      </div>

                      <div>
                        <h3 className="text-2xl font-bold tracking-[-0.02em] text-stone-900">
                          {plan.name}
                        </h3>
                        <p className="text-sm text-stone-600 mt-1">{meta.audience}</p>
                      </div>

                      <div className="pt-1 pb-4 border-b border-stone-200">
                        <div className="flex items-baseline gap-1.5">
                          <RollingNumber
                            testId={`landing-plan-price-${plan.code}`}
                            formatted={formatRupiah(shownPrice)}
                            className="text-3xl sm:text-4xl font-bold text-stone-900"
                          />
                          <span className="text-sm text-stone-500">/bulan</span>
                        </div>
                        <p className="text-xs text-stone-600 mt-1.5 font-mono tabular-nums">
                          {billingCycle === 'ANNUAL'
                            ? `Lebih hemat tahunan · Ditagih ${formatRupiah(plan.annualPrice)}/tahun (gratis 2 bulan)`
                            : `Bayar tahunan lebih murah: ${formatRupiah(plan.annualPrice)}/tahun (${formatRupiah(plan.annualMonthlyEquivalent)}/bln)`}
                        </p>
                      </div>

                      <p className="text-sm text-stone-700 leading-relaxed">{meta.summary}</p>

                      <div>
                        <p className="text-xs font-semibold text-stone-500 mb-3">
                          Sudah termasuk di {plan.name}:
                        </p>
                        <ul className="space-y-2.5">
                          {featuredModules.map((mod) => (
                            <li
                              key={mod}
                              className="flex items-start gap-2.5 text-xs sm:text-sm text-stone-800 leading-snug"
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

                    <div className="pt-4 border-t border-stone-200 space-y-3">
                      <p className="text-xs font-medium text-emerald-800 leading-relaxed">
                        {meta.bundleSavingNote}
                      </p>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => navigate(`/onboarding?mode=real&plan=${plan.code}`)}
                          className={`inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold rounded-lg whitespace-nowrap transition-colors ${
                            isPro
                              ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                              : 'bg-stone-900 hover:bg-stone-800 text-white'
                          }`}
                        >
                          <span>Pilih {plan.name}</span>
                          <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                        </button>
                        <button
                          type="button"
                          onClick={() => navigate('/demo')}
                          className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-stone-700 bg-white hover:bg-stone-100 border border-stone-300 rounded-lg whitespace-nowrap transition-colors"
                        >
                          <span>Coba Demo</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Hidden-by-Default Full Comparison Table Trigger */}
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-stone-200 bg-[#FAFAF9] px-5 py-4">
                <div>
                  <h3 className="text-sm font-bold text-stone-900">
                    Ingin membandingkan fitur Paket Basic dan Paket Pro secara berdampingan?
                  </h3>
                  <p className="text-xs text-stone-600 mt-0.5">
                    Klik tombol di samping untuk melihat rincian fitur yang termasuk di Basic, Pro, atau sebagai fitur tambahan.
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

              <AnimatePresence initial={false}>
                {showComparison && (
                  <motion.div
                    key="landing-comparison-table"
                    data-testid="landing-comparison-table"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{
                      opacity: 0,
                      y: -4,
                      transition: { duration: MOTION_DURATION.exit, ease: MOTION_EASE_EXIT },
                    }}
                    transition={{ duration: MOTION_DURATION.enter, ease: MOTION_EASE_OUT }}
                    className="overflow-x-auto rounded-xl border border-stone-200 bg-white"
                  >
                    <table className="w-full min-w-[600px] border-collapse text-left">
                      <thead>
                        <tr className="border-b border-stone-200 bg-[#FAFAF9]">
                          <th className="w-[52%] px-4 py-3.5 text-xs font-semibold text-stone-600">
                            Fitur Utama
                          </th>
                          {visiblePlans.map((plan) => {
                            const priceVal =
                              billingCycle === 'ANNUAL'
                                ? plan.annualMonthlyEquivalent
                                : plan.monthlyPrice;
                            const isPopular = plan.code === 'PRO';
                            return (
                              <th
                                key={plan.code}
                                className={`w-[24%] px-3 py-3.5 text-center align-top ${
                                  isPopular ? 'bg-emerald-50/60' : ''
                                }`}
                              >
                                <div className="text-xs font-bold text-stone-900">
                                  {plan.name}
                                </div>
                                <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-emerald-700">
                                  {formatRupiah(priceVal)}/bln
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
                              <td colSpan={3} className="px-4 py-2 text-xs font-bold text-stone-700">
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
                                  {renderComparisonCell(row.basic)}
                                </td>
                                <td className="bg-emerald-50/25 px-3 py-3 text-center">
                                  {renderComparisonCell(row.pro, true)}
                                </td>
                              </tr>
                            ))}
                          </React.Fragment>
                        ))}
                      </tbody>
                    </table>
                  </motion.div>
                )}
              </AnimatePresence>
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
                  const includedLabel = addon.includedInPlans.includes('PRO')
                    ? 'Sudah termasuk di Paket Pro'
                    : 'Tambahan opsional (Basic & Pro)';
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
                    <AnimatePresence initial={false}>
                      {open && (
                        <motion.div
                          key={`faq-body-${idx}`}
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{
                            opacity: 0,
                            height: 0,
                            transition: { duration: MOTION_DURATION.exit, ease: MOTION_EASE_EXIT },
                          }}
                          transition={{ duration: MOTION_DURATION.enter, ease: MOTION_EASE_OUT }}
                          className="overflow-hidden"
                        >
                          <div className="px-5 pb-4 text-sm text-stone-600 leading-relaxed">
                            {item.a}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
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
                Aplikasi kasir, pengelolaan stok, kontrak digital, pembukuan, dan kepatuhan pajak untuk 25 jenis usaha UMKM di Indonesia.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-xs font-medium">
              <button
                type="button"
                onClick={() => navigate('/demo')}
                className="hover:text-white transition-colors min-h-[36px] inline-flex items-center"
              >
                Coba Demo
              </button>
              <button
                type="button"
                onClick={() => navigate('/onboarding?mode=real')}
                className="hover:text-white transition-colors min-h-[36px] inline-flex items-center"
              >
                Daftar Akun
              </button>
              <button
                type="button"
                onClick={() => navigate('/login')}
                className="hover:text-white transition-colors min-h-[36px] inline-flex items-center"
              >
                Masuk
              </button>
              <button
                type="button"
                data-testid="footer-terms-link"
                onClick={() => navigate('/syarat-ketentuan')}
                className="hover:text-white transition-colors min-h-[36px] inline-flex items-center"
              >
                Syarat &amp; Ketentuan
              </button>
              <button
                type="button"
                data-testid="footer-privacy-link"
                onClick={() => navigate('/kebijakan-privasi')}
                className="hover:text-white transition-colors min-h-[36px] inline-flex items-center"
              >
                Kebijakan Privasi
              </button>
              <PWAInstallButton
                variant="subtle"
                className="min-h-[38px] px-3.5 py-1.5 text-xs bg-stone-800 hover:bg-stone-700 text-stone-100 border-stone-700"
              />
            </div>
          </div>

          <div className="pt-6 border-t border-stone-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-[11px] text-stone-500">
            <span>© 2026 KasirAkun UMKM · Seluruh hak dilindungi.</span>
            <span>
              Data usaha Anda terlindungi sesuai Syarat &amp; Ketentuan dan Kebijakan Privasi.
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
