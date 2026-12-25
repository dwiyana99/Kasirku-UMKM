import React, { useEffect, useMemo, useState } from 'react';
import {
  Apple,
  ArrowLeft,
  ArrowRight,
  BedDouble,
  Briefcase,
  Building2,
  CakeSlice,
  CalendarClock,
  Car,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Coffee,
  Droplets,
  Factory,
  Flame,
  GraduationCap,
  Hammer,
  Home,
  LayoutGrid,
  Loader2,
  Lock,
  PawPrint,
  Play,
  Scissors,
  ShieldAlert,
  ShieldCheck,
  Shirt,
  ShoppingBag,
  ShoppingCart,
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
import {
  WA_FONNTE_QUOTA_TIERS,
  calculateHybridPricing,
  getHybridPlan,
  normalizeSubscriptionPlanCode,
  resolveWaFonnteMonthlyPrice,
} from '../lib/saas/hybrid-pricing';
import {
  getVisibleAddOnDefinitions,
  getVisibleHybridPlan,
  getVisibleHybridPlans,
  sanitizeSelectedAddOns,
} from '../lib/saas/platform-modules';
import { formatRupiah } from '../lib/pos/checkout-service';
import { detectNativeOrStandaloneRuntime } from '../lib/offline/daily-backup-scheduler';
import {
  ACTIVE_VERTICAL_DEFINITIONS,
  VERTICAL_GROUP_LABELS,
  type VerticalCategoryGroup,
} from '../lib/verticals/vertical-registry';
import { PackageComparisonModal } from '../components/PackageComparisonModal';
import {
  DemoAccountRegisterCard,
  type RegisteredDemoTrialInfo,
} from '../components/auth/DemoAccountRegisterCard';
import { buildUpgradeFromTrialUrl } from '../lib/platform/app-experience';
import { useSwipeGesture } from '../lib/ui/useSwipeGesture';
import { FieldCharCounter } from '../components/ui/FormFieldMeta';
import type {
  AddOnModuleCode,
  BusinessVertical,
  SubscriptionPlanCode,
  WaFonnteQuotaTier,
} from '../types/domain';

interface DemoVerticalCard {
  id: BusinessVertical;
  label: string;
  shortLabel: string;
  categoryGroup: VerticalCategoryGroup;
  demoBusinessName: string;
  summary: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  recommendedPlan: SubscriptionPlanCode;
  recommendedAddOns: AddOnModuleCode[];
}

function getDemoVerticalIcon(id: BusinessVertical) {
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

const DEMO_VERTICAL_CARDS: DemoVerticalCard[] = ACTIVE_VERTICAL_DEFINITIONS.map((def) => ({
  id: def.id,
  label: def.label,
  shortLabel: def.shortLabel,
  categoryGroup: def.categoryGroup,
  demoBusinessName: def.demoBusinessName,
  summary: def.summary,
  icon: getDemoVerticalIcon(def.id),
  recommendedPlan: def.recommendedPlan,
  recommendedAddOns: def.recommendedAddOns,
}));

const DEMO_GROUP_TABS: Array<{ id: 'ALL' | VerticalCategoryGroup; label: string }> = [
  { id: 'ALL', label: `Semua (${DEMO_VERTICAL_CARDS.length})` },
  { id: 'RETAIL_DAGANG', label: VERTICAL_GROUP_LABELS.RETAIL_DAGANG },
  { id: 'KULINER_FNB', label: VERTICAL_GROUP_LABELS.KULINER_FNB },
  { id: 'JASA_PERAWATAN', label: VERTICAL_GROUP_LABELS.JASA_PERAWATAN },
  { id: 'RENTAL_PROPETI', label: VERTICAL_GROUP_LABELS.RENTAL_PROPETI },
  { id: 'PRODUKSI_AGRO', label: VERTICAL_GROUP_LABELS.PRODUKSI_AGRO },
];

export function DemoHubPage() {
  const {
    session,
    navigate,
    systemDemoConfig,
    enterInstantDemo,
    submitDemoRequest,
    frozenAddOnCodes,
    isQrisFrozen,
  } = useApp();

  const visiblePlans = useMemo(
    () => getVisibleHybridPlans(frozenAddOnCodes),
    [frozenAddOnCodes]
  );
  const visibleAddOns = useMemo(
    () =>
      getVisibleAddOnDefinitions(frozenAddOnCodes).filter(
        (a) => a.code !== 'ADDON_EXTRA_STAFF'
      ),
    [frozenAddOnCodes]
  );

  const isMasterAdmin = session.role === 'MASTER_ADMIN';
  const isLoggedInDemoUser = session.role === 'CUSTOMER' && session.accountScope === 'DEMO';
  const effectiveMode =
    systemDemoConfig.globalDemoMode ?? systemDemoConfig.demoMode ?? 'PUBLIC_INSTANT';
  const requiresReg = Boolean(systemDemoConfig.requireRegistrationForDemo);
  const durationDays =
    systemDemoConfig.defaultDemoDurationDays ?? systemDemoConfig.defaultDurationDays ?? 7;

  // 2-Option Demo Style after Registration: Pre-filled Demo vs Custom Blank Business
  const [demoStyle, setDemoStyle] = useState<'PRESET_DATA' | 'CUSTOM_BLANK'>(() =>
    detectNativeOrStandaloneRuntime() !== 'WEB_BROWSER' ? 'CUSTOM_BLANK' : 'PRESET_DATA'
  );
  const [masterBypassed, setMasterBypassed] = useState(false);

  const visibleVerticals = useMemo(
    () =>
      DEMO_VERTICAL_CARDS.filter(
        (card) => isMasterAdmin || systemDemoConfig.demoVisibility?.[card.id] !== false
      ),
    [isMasterAdmin, systemDemoConfig.demoVisibility]
  );

  // Registration Gate state (holds signed trialAuthToken from /api/auth/demo-register or demo-register-google)
  const [registeredTrial, setRegisteredTrial] = useState<RegisteredDemoTrialInfo | null>(null);

  // Interactive 2-Step Demo Configurator State
  const [activeGroup, setActiveGroup] = useState<'ALL' | VerticalCategoryGroup>('ALL');
  const [selectedVertical, setSelectedVertical] = useState<BusinessVertical>(
    visibleVerticals[0]?.id ?? 'WARUNG_SEMBAKO'
  );
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlanCode>('BASIC');
  const [selectedAddOns, setSelectedAddOns] = useState<AddOnModuleCode[]>([]);
  const [waFonnteQuotaTier, setWaFonnteQuotaTier] = useState<WaFonnteQuotaTier>('1000');
  const [launching, setLaunching] = useState(false);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const [launchTrialExpired, setLaunchTrialExpired] = useState(false);
  const [customBusinessName, setCustomBusinessName] = useState('');
  const [customInitialCapital, setCustomInitialCapital] = useState('0');
  const [compareOpen, setCompareOpen] = useState(false);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280
  );
  const [umkmSlideIndex, setUmkmSlideIndex] = useState(0);
  const [planSlideIndex, setPlanSlideIndex] = useState(0);

  const canSkipRegistration =
    isMasterAdmin || masterBypassed || isLoggedInDemoUser || Boolean(registeredTrial);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const filteredVerticals = useMemo(
    () =>
      activeGroup === 'ALL'
        ? visibleVerticals
        : visibleVerticals.filter((v) => v.categoryGroup === activeGroup),
    [activeGroup, visibleVerticals]
  );

  const umkmCardsPerSlide = viewportWidth >= 1024 ? 4 : viewportWidth >= 640 ? 2 : 1;
  const planCardsPerSlide = viewportWidth >= 640 ? 2 : 1;

  const verticalSlides = useMemo(() => {
    const pages: DemoVerticalCard[][] = [];
    for (let i = 0; i < filteredVerticals.length; i += umkmCardsPerSlide) {
      pages.push(filteredVerticals.slice(i, i + umkmCardsPerSlide));
    }
    return pages;
  }, [filteredVerticals, umkmCardsPerSlide]);

  const planSlides = useMemo(() => {
    const pages: typeof visiblePlans[] = [];
    for (let i = 0; i < visiblePlans.length; i += planCardsPerSlide) {
      pages.push(visiblePlans.slice(i, i + planCardsPerSlide));
    }
    return pages;
  }, [planCardsPerSlide, visiblePlans]);

  const safeUmkmSlideIndex = Math.min(
    Math.max(0, umkmSlideIndex),
    Math.max(0, verticalSlides.length - 1)
  );
  const safePlanSlideIndex = Math.min(
    Math.max(0, planSlideIndex),
    Math.max(0, planSlides.length - 1)
  );

  const umkmSwipe = useSwipeGesture({
    currentIndex: safeUmkmSlideIndex,
    itemCount: verticalSlides.length,
    onStep: (dir) =>
      setUmkmSlideIndex((prev) =>
        Math.min(Math.max(0, verticalSlides.length - 1), Math.max(0, prev + dir))
      ),
    ignoreInteractiveElements: false,
  });

  const planSwipe = useSwipeGesture({
    currentIndex: safePlanSlideIndex,
    itemCount: planSlides.length,
    onStep: (dir) =>
      setPlanSlideIndex((prev) =>
        Math.min(Math.max(0, planSlides.length - 1), Math.max(0, prev + dir))
      ),
    ignoreInteractiveElements: false,
  });

  // Appointment Request state (when Master Admin sets APPOINTMENT_APPROVAL)
  const [reqFullName, setReqFullName] = useState('');
  const [reqBizName, setReqBizName] = useState('');
  const [reqVertical, setReqVertical] = useState<BusinessVertical>('WARUNG_SEMBAKO');
  const [reqWa, setReqWa] = useState('');
  const [reqEmail, setReqEmail] = useState('');
  const [reqBranches, setReqBranches] = useState('1');
  const [reqSchedule, setReqSchedule] = useState('');
  const [reqNotes, setReqNotes] = useState('');
  const [reqSubmitting, setReqSubmitting] = useState(false);
  const [reqResult, setReqResult] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const activePlanObj = useMemo(
    () => getVisibleHybridPlan(getHybridPlan(selectedPlan), frozenAddOnCodes),
    [selectedPlan, frozenAddOnCodes]
  );
  const activeVerticalObj =
    visibleVerticals.find((v) => v.id === selectedVertical) ?? visibleVerticals[0];

  const sanitizedSelectedAddOns = useMemo(
    () => sanitizeSelectedAddOns(selectedAddOns, frozenAddOnCodes),
    [selectedAddOns, frozenAddOnCodes]
  );

  const pricingPreview = useMemo(
    () =>
      calculateHybridPricing({
        planCode: selectedPlan,
        selectedAddOns: sanitizedSelectedAddOns,
        billingCycle: 'MONTHLY',
        waFonnteQuotaTier,
      }),
    [selectedPlan, sanitizedSelectedAddOns, waFonnteQuotaTier]
  );

  const handleSelectVertical = (card: DemoVerticalCard) => {
    setSelectedVertical(card.id);
    const normalizedPlan = normalizeSubscriptionPlanCode(card.recommendedPlan);
    setSelectedPlan(normalizedPlan);
    setSelectedAddOns(sanitizeSelectedAddOns(card.recommendedAddOns, frozenAddOnCodes));
    const planIdx = visiblePlans.findIndex((p) => p.code === normalizedPlan);
    if (planIdx >= 0) {
      setPlanSlideIndex(Math.floor(planIdx / planCardsPerSlide));
    }
    setLaunchError(null);
  };

  const handleSelectPlan = (planCode: SubscriptionPlanCode) => {
    const normalizedPlan = normalizeSubscriptionPlanCode(planCode);
    setSelectedPlan(normalizedPlan);
    const planIdx = visiblePlans.findIndex((p) => p.code === normalizedPlan);
    if (planIdx >= 0) {
      setPlanSlideIndex(Math.floor(planIdx / planCardsPerSlide));
    }
    if (normalizedPlan === 'BASIC') {
      setSelectedAddOns([]);
    }
    setLaunchError(null);
  };

  const toggleAddOn = (code: AddOnModuleCode) => {
    setSelectedAddOns((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const buildSubscribeUrl = () => {
    const params = new URLSearchParams({
      mode: 'real',
      from: 'demo',
      vertical: selectedVertical,
      plan: selectedPlan,
    });
    if (sanitizedSelectedAddOns.length > 0) {
      params.set('addons', sanitizedSelectedAddOns.join(','));
    }
    if (sanitizedSelectedAddOns.includes('ADDON_WA_FONNTE')) {
      params.set('waTier', waFonnteQuotaTier);
    }
    return `/onboarding?${params.toString()}`;
  };

  const handleLaunchConfiguredDemo = async (styleOverride?: 'PRESET_DATA' | 'CUSTOM_BLANK') => {
    const activeStyle = styleOverride ?? demoStyle;
    setLaunchError(null);
    setLaunchTrialExpired(false);

    if (activeStyle === 'CUSTOM_BLANK' && customBusinessName.trim().length < 2) {
      setLaunchError('Masukkan nama usaha Anda terlebih dahulu (minimal 2 karakter).');
      return;
    }

    setLaunching(true);
    const res = await enterInstantDemo(selectedVertical, {
      selectedPlan,
      selectedAddOns: sanitizedSelectedAddOns,
      waFonnteQuotaTier: sanitizedSelectedAddOns.includes('ADDON_WA_FONNTE')
        ? waFonnteQuotaTier
        : undefined,
      registrantEmail: registeredTrial?.email,
      trialAuthToken: registeredTrial?.trialAuthToken,
      demoStyle: activeStyle,
      customBusinessName:
        activeStyle === 'CUSTOM_BLANK' ? customBusinessName.trim() : undefined,
      initialCapital:
        activeStyle === 'CUSTOM_BLANK' ? customInitialCapital.trim() || '0' : undefined,
      source: 'web',
    });
    setLaunching(false);
    if (!res.ok) {
      setLaunchError(res.error || 'Gagal membuka akun demo.');
      if (res.trialExpired) {
        setLaunchTrialExpired(true);
      }
      if (res.requiresRegistration) {
        setRegisteredTrial(null);
      }
    }
  };

  const handleSubmitAppointment = async (e: React.FormEvent) => {
    e.preventDefault();
    setReqSubmitting(true);
    setReqResult(null);
    const res = await submitDemoRequest({
      fullName: reqFullName,
      businessName: reqBizName,
      vertical: reqVertical,
      whatsappNumber: reqWa,
      email: reqEmail,
      branchCount: Math.max(1, Number(reqBranches || 1)),
      preferredSchedule: reqSchedule,
      notes: reqNotes,
    });
    setReqSubmitting(false);
    if (res.ok) {
      setReqResult({
        type: 'success',
        text: 'Permintaan jadwal demo berhasil dikirim! Admin kami akan menghubungi Anda dan mengirimkan tautan masuk demo via WhatsApp.',
      });
      setReqFullName('');
      setReqBizName('');
      setReqWa('');
      setReqEmail('');
      setReqSchedule('');
      setReqNotes('');
    } else {
      setReqResult({
        type: 'error',
        text: res.error || 'Mohon lengkapi semua kolom formulir dengan benar.',
      });
    }
  };

  return (
    <div className="min-h-screen bg-[#FAFAF9] text-[#1C1917]">
      {/* Clean 3-Zone Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-4">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex items-center gap-2 sm:gap-2.5 text-left min-w-0 shrink-0"
          >
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-xs shrink-0">
              <Building2 className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 tracking-tight leading-none whitespace-nowrap">
                KasirAkun <span className="text-emerald-600">UMKM</span>
              </p>
              <p className="hidden sm:block text-[10px] text-slate-500 mt-0.5 truncate">
                Pusat Uji Coba Demo &amp; Simulasi Paket
              </p>
            </div>
          </button>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Beranda</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="px-2.5 sm:px-3.5 py-2 text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap"
            >
              Login
            </button>
            <button
              type="button"
              data-testid="demo-hub-goto-onboarding"
              onClick={() => navigate(buildSubscribeUrl())}
              className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg whitespace-nowrap"
            >
              <ShoppingCart className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden">Langganan</span>
              <span className="hidden sm:inline">Berlangganan Akun Asli</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-10">
        {/* Hero Intro */}
        <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-slate-200 pb-8">
          <div className="max-w-3xl space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
              Coba Demo Gratis
            </p>
            <h1 className="text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight">
              Coba Langsung Sesuai Jenis Usaha Anda
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              {isQrisFrozen
                ? 'Pilih bidang usaha dan paket yang ingin dicoba. Tampilan kasir, katalog barang, hingga laporan di dalam demo otomatis menyesuaikan pilihan Anda.'
                : 'Pilih bidang usaha dan paket yang ingin dicoba. Tampilan kasir, katalog, pembayaran QRIS Dinamis, hingga laporan di dalam demo otomatis menyesuaikan pilihan Anda.'}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center gap-3 shrink-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <ShoppingCart className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-900">Berminat Langsung Berlangganan?</p>
              <button
                type="button"
                onClick={() => navigate(buildSubscribeUrl())}
                className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1 mt-0.5"
              >
                <span>Daftar &amp; Beli Akun Usaha Asli</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </section>

        {/* Branch 1: Master Admin locked to APPOINTMENT_APPROVAL (Master Admin still bypasses) */}
        {effectiveMode === 'APPOINTMENT_APPROVAL' && !isMasterAdmin ? (
          <section className="max-w-2xl mx-auto bg-white border border-[#E7E5E4] rounded-2xl p-6 sm:p-8 shadow-xs space-y-6">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                <CalendarClock className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-[#1C1917]">
                  Ajukan Jadwal Demo Bersama Tim
                </h2>
                <p className="text-xs text-[#57534E] mt-1">
                  Isi data singkat di bawah untuk mendapatkan ruang demo khusus selama {durationDays} hari dan tautan masuk via WhatsApp.
                </p>
              </div>
            </div>

            {reqResult && (
              <div
                className={`p-4 rounded-xl border text-xs flex items-start gap-2 ${
                  reqResult.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}
              >
                {reqResult.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <span>{reqResult.text}</span>
              </div>
            )}

            <form onSubmit={(e) => void handleSubmitAppointment(e)} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#1C1917] mb-1">Nama Lengkap *</label>
                  <input
                    type="text"
                    required
                    value={reqFullName}
                    onChange={(e) => setReqFullName(e.target.value)}
                    placeholder="Budi Santoso"
                    className="w-full px-3.5 py-2.5 text-sm border border-[#E7E5E4] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1C1917] mb-1">Nama Usaha *</label>
                  <input
                    type="text"
                    required
                    value={reqBizName}
                    onChange={(e) => setReqBizName(e.target.value)}
                    placeholder="Toko Makmur / Barbershop Kita"
                    className="w-full px-3.5 py-2.5 text-sm border border-[#E7E5E4] rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#1C1917] mb-1">Jenis UMKM *</label>
                  <select
                    value={reqVertical}
                    onChange={(e) => setReqVertical(e.target.value as BusinessVertical)}
                    className="w-full px-3.5 py-2.5 text-sm border border-[#E7E5E4] rounded-xl bg-white"
                  >
                    {DEMO_VERTICAL_CARDS.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1C1917] mb-1">Jumlah Cabang</label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={reqBranches}
                    onChange={(e) => setReqBranches(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm font-mono border border-[#E7E5E4] rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#1C1917] mb-1">Nomor WhatsApp *</label>
                  <input
                    type="tel"
                    required
                    value={reqWa}
                    onChange={(e) => setReqWa(e.target.value)}
                    placeholder="0812-xxxx-xxxx"
                    className="w-full px-3.5 py-2.5 text-sm font-mono border border-[#E7E5E4] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1C1917] mb-1">Email *</label>
                  <input
                    type="email"
                    required
                    value={reqEmail}
                    onChange={(e) => setReqEmail(e.target.value)}
                    placeholder="owner@usaha.id"
                    className="w-full px-3.5 py-2.5 text-sm border border-[#E7E5E4] rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1C1917] mb-1">
                  Jadwal Demo yang Diinginkan *
                </label>
                <input
                  type="text"
                  required
                  value={reqSchedule}
                  onChange={(e) => setReqSchedule(e.target.value)}
                  placeholder="Contoh: Besok 14:00 WIB"
                  className="w-full px-3.5 py-2.5 text-sm border border-[#E7E5E4] rounded-xl"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1C1917] mb-1">Kebutuhan Fitur (Opsional)</label>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={reqNotes}
                  onChange={(e) => setReqNotes(e.target.value)}
                  placeholder="Misal: banyak cabang, komisi staf, cek stok, atau hitungan pajak usaha..."
                  className="w-full px-3.5 py-2.5 text-sm border border-[#E7E5E4] rounded-xl"
                />
                <FieldCharCounter value={reqNotes} max={300} />
              </div>

              <button
                type="submit"
                disabled={reqSubmitting}
                className="w-full py-3 text-sm font-semibold text-white bg-[#059669] hover:bg-[#047857] disabled:opacity-50 rounded-xl"
              >
                {reqSubmitting ? 'Mengirim Permintaan...' : 'Ajukan Jadwal Demo Sekarang'}
              </button>
            </form>
          </section>
        ) : requiresReg && !canSkipRegistration ? (
          /* Branch 2: Registration-First Gate (Google OR Username/Password + Live Availability Check) */
          <section className="max-w-xl mx-auto">
            <DemoAccountRegisterCard
              source="web"
              durationDays={durationDays}
              onRegistered={(info) => {
                setRegisteredTrial(info);
                setLaunchError(null);
              }}
              onMasterBypass={() => setMasterBypassed(true)}
            />
          </section>
        ) : (
          /* Branch 3: Step 2 Demo Chooser (Preset Data vs Custom Blank 7-Day Trial) */
          <div className="space-y-8">
            {isMasterAdmin && (
              <div
                data-testid="demo-master-bypass-banner"
                className="p-4 bg-white border border-emerald-300 rounded-2xl flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-center gap-2.5 text-[#1C1917]">
                  <ShieldCheck className="w-4 h-4 text-[#059669] shrink-0" strokeWidth={1.75} />
                  <span>
                    <strong>Mode Master Admin</strong> · Akses langsung semua {visibleVerticals.length} demo tanpa pendaftaran.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/master')}
                  className="px-3 py-1.5 rounded-lg border border-[#E7E5E4] bg-[#FAFAF9] hover:bg-stone-100 font-semibold text-[#1C1917]"
                >
                  Kembali ke Master Admin
                </button>
              </div>
            )}

            {registeredTrial && (
              <div
                data-testid="demo-registered-active-banner"
                className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl flex flex-wrap items-center justify-between gap-3 text-xs text-emerald-950"
              >
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0" strokeWidth={1.75} />
                  <span>
                    Akun Trial aktif: <strong>{registeredTrial.fullName}</strong>
                    {registeredTrial.username ? (
                      <span className="font-mono"> (@{registeredTrial.username})</span>
                    ) : null}{' '}
                    · {registeredTrial.email} · Berlaku {registeredTrial.durationDays} hari s.d.{' '}
                    <strong className="font-mono tabular-nums">
                      {registeredTrial.demoExpiresAt.slice(0, 10)}
                    </strong>
                  </span>
                </div>
              </div>
            )}

            {/* 2-Option Demo Style Chooser */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <button
                type="button"
                data-testid="demo-mode-tab-instant"
                onClick={() => {
                  setDemoStyle('PRESET_DATA');
                  setLaunchError(null);
                }}
                className={`text-left p-5 rounded-2xl border transition-colors ${
                  demoStyle === 'PRESET_DATA'
                    ? 'bg-white border-[#059669] ring-2 ring-emerald-600/15'
                    : 'bg-white border-[#E7E5E4] hover:border-stone-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-[#1C1917]">
                    1. Pakai Akun Demo Siap Pakai
                  </span>
                  {demoStyle === 'PRESET_DATA' && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#059669]">
                      <Check className="w-4 h-4" strokeWidth={2} /> Dipilih
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-xs text-[#57534E] leading-relaxed">
                  Langsung masuk dengan contoh produk, stok, transaksi kasir, dan laporan pembukuan
                  sesuai jenis UMKM pilihan Anda.
                </p>
              </button>

              <button
                type="button"
                data-testid="demo-mode-tab-trial-7days"
                onClick={() => {
                  setDemoStyle('CUSTOM_BLANK');
                  setLaunchError(null);
                }}
                className={`text-left p-5 rounded-2xl border transition-colors ${
                  demoStyle === 'CUSTOM_BLANK'
                    ? 'bg-white border-[#059669] ring-2 ring-emerald-600/15'
                    : 'bg-white border-[#E7E5E4] hover:border-stone-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-[#1C1917]">
                    2. Buat Usaha Sendiri Sesuai Keinginan
                  </span>
                  {demoStyle === 'CUSTOM_BLANK' && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#059669]">
                      <Check className="w-4 h-4" strokeWidth={2} /> Dipilih
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-xs text-[#57534E] leading-relaxed">
                  Mulai bersih tanpa data contoh dengan nama usaha Anda sendiri. Berlaku penuh selama{' '}
                  {durationDays} hari dan bisa lanjut berlangganan kapan saja.
                </p>
              </button>
            </div>

            {/* Step 1: Pilih Jenis UMKM */}
            <section className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div>
                  <p className="text-xs font-bold text-emerald-700 uppercase tracking-wider">
                    Langkah 1 dari 2
                  </p>
                  <h2 className="text-lg font-bold text-slate-900">
                    Pilih Bidang UMKM yang Ingin Anda Coba ({visibleVerticals.length} Pilihan Aktif)
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {DEMO_GROUP_TABS.map((grp) => (
                    <button
                      key={grp.id}
                      type="button"
                      data-testid={`demo-group-filter-${grp.id}`}
                      onClick={() => {
                        setActiveGroup(grp.id);
                        setUmkmSlideIndex(0);
                      }}
                      className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                        activeGroup === grp.id
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {grp.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredVerticals.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
                  <Lock className="w-6 h-6 text-slate-400 mx-auto mb-2" />
                  Saat ini belum ada akun demo yang diaktifkan pada kategori ini.
                </div>
              ) : (
                <div
                  data-testid="demo-vertical-slider"
                  className="bg-white border border-slate-200 rounded-2xl overflow-hidden"
                >
                  <div className="px-4 py-2.5 bg-slate-50/80 border-b border-slate-200 flex items-center justify-between gap-3">
                    <p className="text-xs text-slate-600">
                      Geser kartu ke samping atau pakai tombol panah untuk memilih jenis usaha.
                    </p>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                        {safeUmkmSlideIndex + 1} / {verticalSlides.length}
                      </span>
                      <button
                        type="button"
                        aria-label="Slide UMKM sebelumnya"
                        data-testid="demo-umkm-prev-btn"
                        disabled={safeUmkmSlideIndex <= 0}
                        onClick={() => setUmkmSlideIndex((p) => Math.max(0, p - 1))}
                        className="w-7 h-7 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 flex items-center justify-center text-slate-700"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label="Slide UMKM berikutnya"
                        data-testid="demo-umkm-next-btn"
                        disabled={safeUmkmSlideIndex >= verticalSlides.length - 1}
                        onClick={() =>
                          setUmkmSlideIndex((p) => Math.min(verticalSlides.length - 1, p + 1))
                        }
                        className="w-7 h-7 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 flex items-center justify-center text-slate-700"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div
                    {...umkmSwipe.bind}
                    className={`overflow-hidden touch-pan-y select-none ${
                      umkmSwipe.isDragging ? 'cursor-grabbing' : 'cursor-grab'
                    }`}
                  >
                    <div
                      className={`flex will-change-transform ${
                        umkmSwipe.isDragging
                          ? 'transition-none'
                          : 'transition-transform duration-300 ease-out'
                      }`}
                      style={{
                        transform: `translate3d(calc(-${safeUmkmSlideIndex * 100}% + ${umkmSwipe.dragOffsetPx}px), 0, 0)`,
                      }}
                    >
                      {verticalSlides.map((slideCards, sIdx) => (
                        <div
                          key={sIdx}
                          className="w-full shrink-0 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5"
                        >
                          {slideCards.map((card) => {
                            const Icon = card.icon;
                            const active = selectedVertical === card.id;
                            return (
                              <button
                                key={card.id}
                                type="button"
                                data-testid={`demo-select-vertical-${card.id}`}
                                onClick={() => {
                                  if (umkmSwipe.shouldSuppressClick()) return;
                                  handleSelectVertical(card);
                                }}
                                className={`text-left p-4 rounded-2xl border transition-all flex flex-col justify-between ${
                                  active
                                    ? 'bg-emerald-50/70 border-emerald-600 ring-2 ring-emerald-500/15 shadow-xs'
                                    : 'bg-white border-slate-200 hover:border-slate-300'
                                }`}
                              >
                                <div>
                                  <div className="flex items-center justify-between gap-2 mb-2.5">
                                    <div
                                      className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                                        active
                                          ? 'bg-emerald-600 text-white'
                                          : 'bg-slate-100 text-slate-700'
                                      }`}
                                    >
                                      <Icon className="w-4 h-4" />
                                    </div>
                                    {active && (
                                      <span className="text-[11px] font-bold text-emerald-700 inline-flex items-center gap-1">
                                        <Check className="w-3.5 h-3.5" /> Dipilih
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-sm font-bold text-slate-900">{card.label}</p>
                                  <p className="text-[11px] font-medium text-emerald-700 mt-0.5">
                                    Contoh: {card.demoBusinessName}
                                  </p>
                                  <p className="text-xs text-slate-500 mt-2 leading-relaxed line-clamp-3">
                                    {card.summary}
                                  </p>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  </div>

                  {verticalSlides.length > 1 && (
                    <div className="px-4 py-2.5 bg-slate-50/80 border-t border-slate-200 flex items-center justify-between gap-3">
                      <span className="text-[11px] text-slate-600">
                        Dipilih: <strong className="text-slate-900">{activeVerticalObj?.label}</strong>
                      </span>
                      <div className="flex items-center gap-1.5">
                        {verticalSlides.map((_, idx) => (
                          <button
                            key={idx}
                            type="button"
                            aria-label={`Pilih slide UMKM ${idx + 1}`}
                            onClick={() => setUmkmSlideIndex(idx)}
                            className={`h-2 rounded-full transition-all ${
                              idx === safeUmkmSlideIndex
                                ? 'w-5 bg-emerald-600'
                                : 'w-2 bg-slate-300 hover:bg-slate-400'
                            }`}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Step 2: Pilih Paket & Add-On yang Ingin Disimulasikan di Ruang Demo */}
            {visibleVerticals.length > 0 && (
              <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-8 min-w-0 space-y-6">
                  <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-bold text-emerald-700 uppercase tracking-wider">
                          Langkah 2 dari 2
                        </p>
                        <h2 className="text-lg font-bold text-slate-900">
                          Pilih Paket &amp; Fitur Tambahan
                        </h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Menu di dalam akun demo otomatis mengikuti paket dan fitur tambahan yang dipilih.
                        </p>
                      </div>
                      <button
                        type="button"
                        data-testid="demo-open-package-comparison-btn"
                        onClick={() => setCompareOpen(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg whitespace-nowrap shrink-0"
                      >
                        <LayoutGrid className="w-3.5 h-3.5" strokeWidth={1.75} />
                        <span>Bandingkan Paket</span>
                      </button>
                    </div>

                    {/* 4 Core Plans (LITE / BASIC / PRO / EXPERT) — Swipeable Horizontal Card Slider */}
                    <div
                      data-testid="demo-plan-slider"
                      className="rounded-xl border border-slate-200 bg-slate-50/60 overflow-hidden"
                    >
                      <div className="px-3.5 py-2 bg-white border-b border-slate-200 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-slate-600">
                          Geser kartu paket ke samping atau pilih langsung
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                            {safePlanSlideIndex + 1} / {planSlides.length}
                          </span>
                          <button
                            type="button"
                            aria-label="Slide paket sebelumnya"
                            data-testid="demo-plan-prev-btn"
                            disabled={safePlanSlideIndex <= 0}
                            onClick={() => setPlanSlideIndex((p) => Math.max(0, p - 1))}
                            className="w-7 h-7 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 flex items-center justify-center text-slate-700"
                          >
                            <ChevronLeft className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            aria-label="Slide paket berikutnya"
                            data-testid="demo-plan-next-btn"
                            disabled={safePlanSlideIndex >= planSlides.length - 1}
                            onClick={() =>
                              setPlanSlideIndex((p) => Math.min(planSlides.length - 1, p + 1))
                            }
                            className="w-7 h-7 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 flex items-center justify-center text-slate-700"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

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
                              : 'transition-transform duration-300 ease-out'
                          }`}
                          style={{
                            transform: `translate3d(calc(-${safePlanSlideIndex * 100}% + ${planSwipe.dragOffsetPx}px), 0, 0)`,
                          }}
                        >
                          {planSlides.map((slidePlans, pIdx) => (
                            <div
                              key={pIdx}
                              className="w-full shrink-0 p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3.5"
                            >
                              {slidePlans.map((plan) => {
                                const active = selectedPlan === plan.code;
                                return (
                                  <button
                                    key={plan.code}
                                    type="button"
                                    data-testid={`demo-select-plan-${plan.code}`}
                                    onClick={() => {
                                      if (planSwipe.shouldSuppressClick()) return;
                                      handleSelectPlan(plan.code);
                                    }}
                                    className={`text-left p-4 rounded-xl border transition-all flex flex-col justify-between ${
                                      active
                                        ? 'bg-slate-900 text-white border-slate-900'
                                        : 'bg-white text-slate-900 border-slate-200 hover:border-slate-300'
                                    }`}
                                  >
                                    <div>
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="text-xs font-bold uppercase tracking-wider">
                                          {plan.name}
                                        </span>
                                        {active && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                                      </div>
                                      <p className="text-lg font-bold font-mono tabular-nums mt-1.5">
                                        {formatRupiah(plan.monthlyPrice)}
                                        <span
                                          className={`text-[11px] font-sans font-normal ${
                                            active ? 'text-slate-300' : 'text-slate-500'
                                          }`}
                                        >
                                          /bln
                                        </span>
                                      </p>
                                      <p
                                        className={`text-[11px] mt-1.5 leading-relaxed ${
                                          active ? 'text-slate-300' : 'text-slate-500'
                                        }`}
                                      >
                                        {plan.tagline}
                                      </p>
                                    </div>
                                    <ul className="mt-3 pt-3 border-t border-current/10 space-y-1.5 text-[11px]">
                                      {plan.highlights.slice(0, 3).map((hl) => (
                                        <li key={hl} className="flex items-start gap-1.5">
                                          <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                                          <span className={active ? 'text-slate-200' : 'text-slate-600'}>
                                            {hl}
                                          </span>
                                        </li>
                                      ))}
                                    </ul>
                                  </button>
                                );
                              })}
                            </div>
                          ))}
                        </div>
                      </div>

                      {planSlides.length > 1 && (
                        <div className="px-3.5 py-2 bg-white border-t border-slate-200 flex items-center justify-between gap-2">
                          <span className="text-[11px] text-slate-500">
                            Paket aktif: <strong className="text-slate-900">{activePlanObj.name}</strong>
                          </span>
                          <div className="flex items-center gap-1.5">
                            {planSlides.map((_, idx) => (
                              <button
                                key={idx}
                                type="button"
                                aria-label={`Pilih slide paket ${idx + 1}`}
                                onClick={() => setPlanSlideIndex(idx)}
                                className={`h-2 rounded-full transition-all ${
                                  idx === safePlanSlideIndex
                                    ? 'w-5 bg-emerald-600'
                                    : 'w-2 bg-slate-300 hover:bg-slate-400'
                                }`}
                              />
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Modular Add-On Checkboxes */}
                    <div className="pt-2 space-y-3">
                      <p className="text-xs font-bold text-slate-800">
                        Fitur Tambahan Opsional
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {visibleAddOns.map((addon) => {
                          const includedInPlan = activePlanObj.includedAddOns.includes(addon.code);
                          const checked = includedInPlan || sanitizedSelectedAddOns.includes(addon.code);
                          const effectivePrice =
                            addon.code === 'ADDON_WA_FONNTE'
                              ? resolveWaFonnteMonthlyPrice(waFonnteQuotaTier)
                              : addon.monthlyPrice;
                          return (
                            <div
                              key={addon.code}
                              className={`p-3.5 rounded-xl border transition-colors ${
                                includedInPlan
                                  ? 'bg-emerald-50/60 border-emerald-200'
                                  : checked
                                  ? 'bg-sky-50/70 border-sky-300'
                                  : 'bg-white border-slate-200 hover:bg-slate-50'
                              }`}
                            >
                              <label
                                className={`flex items-start gap-3 ${
                                  includedInPlan ? 'cursor-default' : 'cursor-pointer'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={includedInPlan}
                                  onChange={() => toggleAddOn(addon.code)}
                                  className="mt-0.5 rounded border-slate-300 text-emerald-600"
                                />
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center justify-between gap-2">
                                    <p className="text-xs font-bold text-slate-900">
                                      {addon.shortLabel}
                                    </p>
                                    <span className="text-[11px] font-mono font-semibold text-emerald-700 whitespace-nowrap">
                                      {includedInPlan
                                        ? 'Termasuk Paket'
                                        : `+${formatRupiah(effectivePrice)}/bln`}
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                                    {addon.description}
                                  </p>
                                </div>
                              </label>

                              {addon.code === 'ADDON_WA_FONNTE' && checked && !includedInPlan && (
                                <div className="mt-2.5 pt-2 border-t border-sky-200/80 grid grid-cols-2 gap-1.5">
                                  {(['1000', '10000'] as WaFonnteQuotaTier[]).map((tier) => {
                                    const tierMeta = WA_FONNTE_QUOTA_TIERS[tier];
                                    const selectedTier = waFonnteQuotaTier === tier;
                                    return (
                                      <button
                                        key={tier}
                                        type="button"
                                        data-testid={`demo-wa-tier-${tier}`}
                                        onClick={() => setWaFonnteQuotaTier(tier)}
                                        className={`px-2 py-1.5 rounded-lg border text-left text-[11px] transition-colors ${
                                          selectedTier
                                            ? 'bg-emerald-700 text-white border-emerald-700'
                                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                                        }`}
                                      >
                                        <span className="font-semibold block">
                                          {tier === '1000' ? '1.000 pesan' : '10.000 pesan'}
                                        </span>
                                        <span
                                          className={`font-mono text-[10px] ${
                                            selectedTier ? 'text-emerald-100' : 'text-slate-500'
                                          }`}
                                        >
                                          {formatRupiah(tierMeta.monthlyPrice)}/bln
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Sticky Launch Summary Card (Changes cleanly for CUSTOM_BLANK vs PRESET_DATA) */}
                {demoStyle === 'CUSTOM_BLANK' ? (
                  <aside
                    data-testid="trial-7days-form-card"
                    className="lg:col-span-4 min-w-0 bg-white border border-emerald-300 rounded-2xl p-6 space-y-4 lg:sticky lg:top-24"
                  >
                    <div>
                      <p className="text-xs font-bold text-[#059669] uppercase tracking-wider">
                        Usaha Sendiri · Trial {durationDays} Hari
                      </p>
                      <h3 className="text-base font-bold text-[#1C1917] mt-1">
                        {activeVerticalObj?.label}
                      </h3>
                      <p className="text-xs text-[#57534E] mt-0.5 leading-relaxed">
                        Mulai bersih tanpa data contoh dengan nama usaha Anda sendiri, langsung
                        terhubung ke akun uji coba Anda.
                      </p>
                    </div>

                    {launchError && (
                      <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-2">
                        <div className="flex items-start gap-2">
                          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                          <span>{launchError}</span>
                        </div>
                        {launchTrialExpired && (
                          <button
                            type="button"
                            onClick={() => navigate(buildUpgradeFromTrialUrl({ reason: 'expired' }))}
                            className="w-full py-2 px-3 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg"
                          >
                            Pilih &amp; Beli Paket Langganan
                          </button>
                        )}
                      </div>
                    )}

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleLaunchConfiguredDemo('CUSTOM_BLANK');
                      }}
                      className="space-y-3.5"
                    >
                      <div>
                        <label className="block text-xs font-semibold text-[#1C1917] mb-1">
                          Nama Usaha Anda *
                        </label>
                        <input
                          type="text"
                          required
                          minLength={2}
                          maxLength={80}
                          data-testid="trial7-bizname-input"
                          value={customBusinessName}
                          onChange={(e) => setCustomBusinessName(e.target.value)}
                          placeholder={activeVerticalObj?.demoBusinessName || 'Toko Berkah'}
                          className="w-full h-10 px-3 text-sm border border-[#E7E5E4] rounded-xl focus:outline-none focus:border-[#059669] focus:ring-2 focus:ring-emerald-600/20"
                        />
                        <FieldCharCounter value={customBusinessName} min={2} max={80} />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-[#1C1917] mb-1">
                          Modal Awal Kas (Opsional, Rp)
                        </label>
                        <input
                          type="number"
                          min={0}
                          data-testid="trial7-capital-input"
                          value={customInitialCapital}
                          onChange={(e) => setCustomInitialCapital(e.target.value)}
                          className="w-full h-10 px-3 text-sm font-mono tabular-nums border border-[#E7E5E4] rounded-xl focus:outline-none focus:border-[#059669] focus:ring-2 focus:ring-emerald-600/20"
                        />
                      </div>

                      <div className="p-3.5 rounded-xl bg-[#FAFAF9] border border-[#E7E5E4] text-xs text-[#57534E] space-y-1.5">
                        <div className="flex justify-between">
                          <span>Paket Dicoba ({durationDays} Hari Gratis)</span>
                          <strong className="text-[#1C1917]">{activePlanObj.name}</strong>
                        </div>
                        <div className="flex justify-between">
                          <span>Estimasi Setelah Trial</span>
                          <strong className="font-mono tabular-nums text-[#059669]">
                            {formatRupiah(pricingPreview.effectiveMonthlySubtotal)}/bln
                          </strong>
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={launching}
                        data-testid="start-real-trial-7days-btn"
                        className="w-full h-11 px-4 text-sm font-semibold text-white bg-[#059669] hover:bg-[#047857] disabled:opacity-50 rounded-xl flex items-center justify-center gap-2"
                      >
                        {launching ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Menyiapkan Usaha Anda...</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-4 h-4" />
                            <span>Mulai Usaha Trial {durationDays} Hari</span>
                          </>
                        )}
                      </button>
                    </form>
                  </aside>
                ) : (
                  <aside className="lg:col-span-4 min-w-0 bg-white border border-[#E7E5E4] rounded-2xl p-6 space-y-5 lg:sticky lg:top-24">
                    <div>
                      <p className="text-xs font-bold text-[#059669] uppercase tracking-wider">
                        Akun Demo Siap Pakai
                      </p>
                      <h3 className="text-base font-bold text-[#1C1917] mt-1">
                        {activeVerticalObj?.demoBusinessName}
                      </h3>
                      <p className="text-xs text-[#57534E]">
                        Kategori: {activeVerticalObj?.label}
                      </p>
                    </div>

                    <div className="p-3.5 rounded-xl bg-[#FAFAF9] border border-[#E7E5E4] space-y-2 text-xs">
                      <div className="flex justify-between">
                        <span className="text-[#57534E]">Paket Pilihan</span>
                        <span className="font-bold text-[#1C1917]">{activePlanObj.name}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#57534E]">Lokasi Usaha</span>
                        <span
                          data-testid="demo-summary-branch-mode"
                          className="font-semibold text-[#1C1917]"
                        >
                          {selectedAddOns.includes('ADDON_EXTRA_BRANCH')
                            ? 'Banyak Cabang'
                            : '1 Lokasi Usaha'}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#57534E]">Fitur Tambahan</span>
                        <span className="font-semibold text-[#1C1917]">
                          {pricingPreview.billableAddOns.length > 0
                            ? `${pricingPreview.billableAddOns.length} fitur`
                            : 'Sesuai paket'}
                        </span>
                      </div>
                      <div className="flex justify-between pt-2 border-t border-[#E7E5E4]">
                        <span className="text-[#57534E]">Estimasi Setelah Trial</span>
                        <span className="font-mono font-bold text-[#059669] tabular-nums">
                          {formatRupiah(pricingPreview.effectiveMonthlySubtotal)}/bln
                        </span>
                      </div>
                    </div>

                    {launchError && (
                      <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-2">
                        <div className="flex items-start gap-2">
                          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                          <span>{launchError}</span>
                        </div>
                        {launchTrialExpired && (
                          <button
                            type="button"
                            onClick={() => navigate(buildUpgradeFromTrialUrl({ reason: 'expired' }))}
                            className="w-full py-2 px-3 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg"
                          >
                            Pilih &amp; Beli Paket Langganan
                          </button>
                        )}
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={launching}
                      data-testid="launch-configured-demo-btn"
                      onClick={() => void handleLaunchConfiguredDemo('PRESET_DATA')}
                      className="w-full h-11 px-4 text-sm font-semibold text-white bg-[#059669] hover:bg-[#047857] disabled:opacity-50 rounded-xl flex items-center justify-center gap-2"
                    >
                      {launching ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Menyiapkan Ruang Demo...</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-4 h-4" />
                          <span>Masuk Akun Demo Siap Pakai</span>
                        </>
                      )}
                    </button>

                    <div className="pt-4 border-t border-[#E7E5E4] space-y-2.5">
                      <button
                        type="button"
                        data-testid="demo-subscribe-real-btn"
                        onClick={() => navigate(buildSubscribeUrl())}
                        className="w-full py-2.5 px-4 text-xs font-semibold text-[#059669] bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-xl flex items-center justify-center gap-1.5"
                      >
                        <span>Langsung Berlangganan Akun Asli</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                      <p className="text-[11px] text-[#57534E] flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                        <span>Data contoh demo terpisah aman dari akun usaha asli Anda.</span>
                      </p>
                    </div>
                  </aside>
                )}
              </section>
            )}
          </div>
        )}
      </main>

      <PackageComparisonModal
        open={compareOpen}
        onClose={() => setCompareOpen(false)}
      />
    </div>
  );
}
