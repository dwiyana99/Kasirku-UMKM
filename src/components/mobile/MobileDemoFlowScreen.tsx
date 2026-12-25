import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Apple,
  ArrowLeft,
  ArrowRight,
  BedDouble,
  Briefcase,
  CakeSlice,
  Car,
  Check,
  Coffee,
  Droplets,
  Factory,
  Flame,
  GraduationCap,
  Hammer,
  Home,
  Loader2,
  PawPrint,
  Scissors,
  Search,
  ShieldCheck,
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
import { useApp } from '../../context/AppContext';
import {
  calculateHybridPricing,
  getHybridPlan,
} from '../../lib/saas/hybrid-pricing';
import {
  getVisibleAddOnDefinitions,
  getVisibleHybridPlan,
  getVisibleHybridPlans,
  sanitizeSelectedAddOns,
} from '../../lib/saas/platform-modules';
import { formatRupiah } from '../../lib/pos/checkout-service';
import {
  ACTIVE_VERTICAL_DEFINITIONS,
  type VerticalCategoryGroup,
} from '../../lib/verticals/vertical-registry';
import {
  MOBILE_TRIAL_DURATION_DAYS,
  buildUpgradeFromTrialUrl,
  formatTrialExpiryDateIndo,
} from '../../lib/platform/app-experience';
import {
  DemoAccountRegisterCard,
  type RegisteredDemoTrialInfo,
} from '../auth/DemoAccountRegisterCard';
import type {
  AddOnModuleCode,
  BusinessVertical,
  SubscriptionPlanCode,
  WaFonnteQuotaTier,
} from '../../types/domain';

type DemoStep = 1 | 2 | 3;

const SHORT_GROUP_TABS: Array<{ id: 'ALL' | VerticalCategoryGroup; label: string }> = [
  { id: 'ALL', label: 'Semua' },
  { id: 'RETAIL_DAGANG', label: 'Retail' },
  { id: 'KULINER_FNB', label: 'Kuliner' },
  { id: 'JASA_PERAWATAN', label: 'Jasa' },
  { id: 'RENTAL_PROPETI', label: 'Sewa & Kost' },
  { id: 'PRODUKSI_AGRO', label: 'Produksi' },
];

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

/**
 * Play Store-style 3-step demo onboarding flow for Android APK & AAB builds:
 * 1. Register a 7-day trial account first via Google or Username + Password (with live availability check).
 * 2. Choose Preset Demo vs Custom Blank Business + UMKM vertical.
 * 3. Pick plan & optional add-ons with clean radio rows and switch toggles.
 */
export function MobileDemoFlowScreen() {
  const { session, navigate, systemDemoConfig, enterInstantDemo, frozenAddOnCodes } = useApp();

  const visiblePlans = useMemo(
    () => getVisibleHybridPlans(frozenAddOnCodes),
    [frozenAddOnCodes]
  );
  const visibleAddOns = useMemo(
    () => getVisibleAddOnDefinitions(frozenAddOnCodes),
    [frozenAddOnCodes]
  );

  const isMasterAdmin = session.role === 'MASTER_ADMIN';
  const isLoggedInDemoUser = session.role === 'CUSTOMER' && session.accountScope === 'DEMO';

  const visibleVerticals = useMemo(
    () =>
      ACTIVE_VERTICAL_DEFINITIONS.filter(
        (def) => isMasterAdmin || systemDemoConfig.demoVisibility?.[def.id] !== false,
      ),
    [isMasterAdmin, systemDemoConfig.demoVisibility],
  );

  const [step, setStep] = useState<DemoStep>(() =>
    isMasterAdmin || isLoggedInDemoUser ? 2 : 1,
  );
  const [masterBypassed, setMasterBypassed] = useState(false);

  // Step 1: Trial account registration state
  const [regLoading, setRegLoading] = useState(false);
  const [registeredTrial, setRegisteredTrial] = useState<RegisteredDemoTrialInfo | null>(null);

  // Step 2: Demo style + Business vertical selection
  const [demoStyle, setDemoStyle] = useState<'PRESET_DATA' | 'CUSTOM_BLANK'>('PRESET_DATA');
  const [customBusinessName, setCustomBusinessName] = useState('');
  const [customInitialCapital, setCustomInitialCapital] = useState('0');
  const [step2Error, setStep2Error] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeGroup, setActiveGroup] = useState<'ALL' | VerticalCategoryGroup>('ALL');
  const [selectedVertical, setSelectedVertical] = useState<BusinessVertical>(
    visibleVerticals[0]?.id ?? 'WARUNG_SEMBAKO',
  );

  // Step 3: Plan & add-on selection
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlanCode>(
    visibleVerticals[0]?.recommendedPlan ?? 'BASIC',
  );
  const [selectedAddOns, setSelectedAddOns] = useState<AddOnModuleCode[]>(() =>
    sanitizeSelectedAddOns(visibleVerticals[0]?.recommendedAddOns ?? [], frozenAddOnCodes),
  );
  const [waTier, setWaTier] = useState<WaFonnteQuotaTier>('1000');
  const [launching, setLaunching] = useState(false);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const [launchTrialExpired, setLaunchTrialExpired] = useState(false);

  const filteredVerticals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return visibleVerticals.filter((item) => {
      if (activeGroup !== 'ALL' && item.categoryGroup !== activeGroup) return false;
      if (!q) return true;
      return (
        item.label.toLowerCase().includes(q) ||
        item.shortLabel.toLowerCase().includes(q) ||
        item.demoBusinessName.toLowerCase().includes(q)
      );
    });
  }, [activeGroup, searchQuery, visibleVerticals]);

  const activeVerticalDef =
    visibleVerticals.find((v) => v.id === selectedVertical) ?? visibleVerticals[0];
  const activePlanObj = useMemo(
    () => getVisibleHybridPlan(getHybridPlan(selectedPlan), frozenAddOnCodes),
    [selectedPlan, frozenAddOnCodes]
  );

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
        waFonnteQuotaTier: waTier,
      }),
    [selectedPlan, sanitizedSelectedAddOns, waTier],
  );

  const handleBack = () => {
    setLaunchError(null);
    setStep2Error(null);
    if (step === 1 || (step === 2 && (isMasterAdmin || masterBypassed || isLoggedInDemoUser))) {
      navigate(isMasterAdmin ? '/master' : '/login');
      return;
    }
    setStep((prev) => (prev === 3 ? 2 : 1));
  };

  const handlePickVertical = (id: BusinessVertical) => {
    setSelectedVertical(id);
    const found = visibleVerticals.find((v) => v.id === id);
    if (found) {
      setSelectedPlan(found.recommendedPlan);
      setSelectedAddOns(sanitizeSelectedAddOns(found.recommendedAddOns, frozenAddOnCodes));
    }
    setLaunchError(null);
  };

  const handleStep2Next = () => {
    setStep2Error(null);
    if (demoStyle === 'CUSTOM_BLANK' && customBusinessName.trim().length < 2) {
      setStep2Error('Masukkan nama usaha Anda terlebih dahulu (minimal 2 karakter).');
      return;
    }
    setStep(3);
  };

  const handlePickPlan = (code: SubscriptionPlanCode) => {
    setSelectedPlan(code);
    const nextPlan = getHybridPlan(code);
    setSelectedAddOns((prev) => prev.filter((c) => !nextPlan.includedAddOns.includes(c)));
    setLaunchError(null);
  };

  const toggleAddOn = (code: AddOnModuleCode) => {
    if (activePlanObj.includedAddOns.includes(code)) return;
    setSelectedAddOns((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code],
    );
  };

  const handleLaunchDemo = async () => {
    const canBypass = isMasterAdmin || masterBypassed || isLoggedInDemoUser;
    if (!registeredTrial && !canBypass) {
      setStep(1);
      return;
    }
    if (demoStyle === 'CUSTOM_BLANK' && customBusinessName.trim().length < 2) {
      setStep(2);
      setStep2Error('Masukkan nama usaha Anda terlebih dahulu (minimal 2 karakter).');
      return;
    }
    setLaunching(true);
    setLaunchError(null);
    setLaunchTrialExpired(false);
    const res = await enterInstantDemo(selectedVertical, {
      selectedPlan,
      selectedAddOns: sanitizedSelectedAddOns,
      waFonnteQuotaTier: sanitizedSelectedAddOns.includes('ADDON_WA_FONNTE') ? waTier : undefined,
      registrantEmail: registeredTrial?.email,
      trialAuthToken: registeredTrial?.trialAuthToken,
      demoStyle,
      customBusinessName:
        demoStyle === 'CUSTOM_BLANK' ? customBusinessName.trim() : undefined,
      initialCapital:
        demoStyle === 'CUSTOM_BLANK' ? customInitialCapital.trim() || '0' : undefined,
      source: 'mobile_apk',
    });
    setLaunching(false);
    if (!res.ok) {
      setLaunchError(res.error || 'Gagal membuka akun demo.');
      if (res.trialExpired) {
        setLaunchTrialExpired(true);
      }
      if (res.requiresRegistration) {
        setStep(1);
      }
    }
  };

  const stepTitle =
    step === 1
      ? 'Daftar Akun Uji Coba'
      : step === 2
        ? 'Pilih Mode & Jenis Usaha'
        : 'Pilih Paket & Fitur';

  return (
    <div
      data-testid="mobile-demo-flow-screen"
      className="min-h-screen bg-[#FAFAF9] text-[#1C1917] flex flex-col"
    >
      {/* Compact Play Store-style Top App Bar */}
      <header className="sticky top-0 z-30 border-b border-[#E7E5E4] bg-white/95 pt-[env(safe-area-inset-top)] backdrop-blur-xs">
        <div className="mx-auto flex h-14 max-w-lg items-center gap-3 px-3">
          <button
            type="button"
            onClick={handleBack}
            aria-label="Kembali"
            className="ka-press flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#1C1917] hover:bg-stone-100"
          >
            <ArrowLeft className="h-5 w-5" strokeWidth={1.75} />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-base font-bold tracking-[-0.01em] text-[#1C1917]">
              {stepTitle}
            </h1>
            <p className="text-xs text-[#57534E]">
              Langkah {step} dari 3 · Gratis {MOBILE_TRIAL_DURATION_DAYS} hari
            </p>
          </div>
        </div>
        <div className="mx-auto grid max-w-lg grid-cols-3 gap-1.5 px-4 pb-2.5">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className={`h-1 rounded-full transition-colors ${
                idx <= step ? 'bg-[#059669]' : 'bg-stone-200'
              }`}
            />
          ))}
        </div>
      </header>

      <main className="mx-auto w-full max-w-lg flex-1 px-4 pt-5 pb-32">
        {/* STEP 1: Register 7-Day Trial Account (Google OR Username/Password + Live Availability Check) */}
        {step === 1 && (
          <div className="space-y-4">
            <div className="space-y-1">
              <h2 className="text-xl font-bold tracking-[-0.02em] text-[#1C1917]">
                Daftar Dulu, Lalu Pilih Demo
              </h2>
              <p className="text-sm leading-relaxed text-[#57534E]">
                Gratis {MOBILE_TRIAL_DURATION_DAYS} hari penuh. Akun tersimpan agar Anda bisa login
                kembali lewat Google atau username.
              </p>
            </div>

            <DemoAccountRegisterCard
              source="mobile_apk"
              durationDays={MOBILE_TRIAL_DURATION_DAYS}
              formId="mobile-demo-reg-form"
              hideSubmitButton
              onSubmittingChange={setRegLoading}
              onMasterBypass={() => {
                setMasterBypassed(true);
                setStep(2);
              }}
              onRegistered={(info) => {
                setRegisteredTrial(info);
                setStep(2);
              }}
            />
          </div>
        )}

        {/* STEP 2: 2-Option Demo Mode + Business Type Picker */}
        {step === 2 && (
          <div className="space-y-4">
            {isMasterAdmin && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
                <ShieldCheck className="h-4 w-4 shrink-0 text-[#059669]" strokeWidth={1.75} />
                <span>Mode Master Admin · akses langsung semua demo tanpa daftar.</span>
              </div>
            )}

            {registeredTrial && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
                Akun{' '}
                <strong>
                  {registeredTrial.username ? `@${registeredTrial.username}` : registeredTrial.email}
                </strong>{' '}
                siap · aktif s.d.{' '}
                <span className="font-semibold">
                  {formatTrialExpiryDateIndo(registeredTrial.demoExpiresAt)}
                </span>
              </div>
            )}

            {/* 2-Option Demo Mode Switcher */}
            <div className="grid grid-cols-2 gap-2 rounded-2xl border border-[#E7E5E4] bg-white p-1.5">
              <button
                type="button"
                data-testid="mobile-demo-style-preset"
                onClick={() => {
                  setDemoStyle('PRESET_DATA');
                  setStep2Error(null);
                }}
                className={`ka-press rounded-xl px-3 py-2.5 text-left transition-colors ${
                  demoStyle === 'PRESET_DATA'
                    ? 'bg-[#059669] text-white'
                    : 'bg-transparent text-[#57534E] hover:bg-stone-50'
                }`}
              >
                <p className="text-xs font-bold leading-tight">Akun Demo Siap Pakai</p>
                <p
                  className={`mt-0.5 text-[11px] leading-snug ${
                    demoStyle === 'PRESET_DATA' ? 'text-emerald-50' : 'text-[#57534E]'
                  }`}
                >
                  Data contoh terisi
                </p>
              </button>
              <button
                type="button"
                data-testid="mobile-demo-style-custom"
                onClick={() => {
                  setDemoStyle('CUSTOM_BLANK');
                  setStep2Error(null);
                }}
                className={`ka-press rounded-xl px-3 py-2.5 text-left transition-colors ${
                  demoStyle === 'CUSTOM_BLANK'
                    ? 'bg-[#059669] text-white'
                    : 'bg-transparent text-[#57534E] hover:bg-stone-50'
                }`}
              >
                <p className="text-xs font-bold leading-tight">Buat Usaha Sendiri</p>
                <p
                  className={`mt-0.5 text-[11px] leading-snug ${
                    demoStyle === 'CUSTOM_BLANK' ? 'text-emerald-50' : 'text-[#57534E]'
                  }`}
                >
                  Mulai bersih · 7 hari gratis
                </p>
              </button>
            </div>

            {demoStyle === 'CUSTOM_BLANK' && (
              <div className="space-y-3 rounded-2xl border border-emerald-200 bg-white p-4">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#1C1917]">
                    Nama Usaha Anda *
                  </label>
                  <input
                    type="text"
                    data-testid="mobile-demo-custom-bizname"
                    value={customBusinessName}
                    onChange={(e) => {
                      setCustomBusinessName(e.target.value);
                      setStep2Error(null);
                    }}
                    placeholder={activeVerticalDef?.demoBusinessName || 'Contoh: Warung Berkah'}
                    className="h-11 w-full rounded-xl border border-[#E7E5E4] bg-white px-3.5 text-sm focus:border-[#059669] focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#1C1917]">
                    Modal Awal Kas (Opsional, Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    data-testid="mobile-demo-custom-capital"
                    value={customInitialCapital}
                    onChange={(e) => setCustomInitialCapital(e.target.value)}
                    className="h-11 w-full rounded-xl border border-[#E7E5E4] bg-white px-3.5 font-mono text-sm tabular-nums focus:border-[#059669] focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  />
                </div>
              </div>
            )}

            {step2Error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" strokeWidth={1.75} />
                <span>{step2Error}</span>
              </div>
            )}

            <div className="relative">
              <Search
                className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400"
                strokeWidth={1.75}
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari jenis usaha (cth: warung, kopi, laundry)"
                className="h-12 w-full rounded-xl border border-[#E7E5E4] bg-white pl-10 pr-4 text-sm focus:border-[#059669] focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>

            <div className="flex gap-2 overflow-x-auto pb-1 -mx-4 px-4">
              {SHORT_GROUP_TABS.map((tab) => {
                const active = activeGroup === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveGroup(tab.id)}
                    className={`ka-press h-10 shrink-0 whitespace-nowrap rounded-lg px-3.5 text-xs font-semibold border transition-colors ${
                      active
                        ? 'border-[#059669] bg-[#059669] text-white'
                        : 'border-[#E7E5E4] bg-white text-[#57534E]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {filteredVerticals.length === 0 ? (
              <div className="rounded-2xl border border-[#E7E5E4] bg-white p-8 text-center text-sm text-[#57534E]">
                Jenis usaha tidak ditemukan. Coba kata kunci lain.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                {filteredVerticals.map((item) => {
                  const Icon = getVerticalIcon(item.id);
                  const active = selectedVertical === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-testid={`mobile-demo-vertical-${item.id}`}
                      onClick={() => handlePickVertical(item.id)}
                      className={`ka-press relative flex min-h-[108px] flex-col justify-between rounded-2xl border p-3.5 text-left transition-colors ${
                        active
                          ? 'border-[#059669] bg-emerald-50/70'
                          : 'border-[#E7E5E4] bg-white hover:border-stone-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div
                          className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                            active ? 'bg-[#059669] text-white' : 'bg-stone-100 text-[#1C1917]'
                          }`}
                        >
                          <Icon className="h-5 w-5" strokeWidth={1.75} />
                        </div>
                        {active && (
                          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#059669] text-white">
                            <Check className="h-3.5 w-3.5" strokeWidth={2.25} />
                          </span>
                        )}
                      </div>
                      <div className="mt-3">
                        <p className="text-sm font-bold leading-snug text-[#1C1917]">
                          {item.shortLabel}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-[#57534E]">
                          {item.demoBusinessName}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* STEP 3: Simple Play Store-style Plan & Add-On Picker */}
        {step === 3 && (
          <div className="space-y-6">
            {launchError && (
              <div
                role="alert"
                className="space-y-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" strokeWidth={1.75} />
                  <span>{launchError}</span>
                </div>
                {launchTrialExpired && (
                  <button
                    type="button"
                    onClick={() => navigate(buildUpgradeFromTrialUrl({ reason: 'expired' }))}
                    className="ka-press flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#059669] px-4 text-xs font-semibold text-white hover:bg-[#047857]"
                  >
                    <ShoppingBag className="h-4 w-4" strokeWidth={1.75} />
                    <span>Pilih &amp; Beli Paket Langganan</span>
                  </button>
                )}
              </div>
            )}

            <section className="space-y-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-base font-bold text-[#1C1917]">Pilih Paket Akun</h2>
                <span className="text-xs text-[#57534E]">
                  {demoStyle === 'CUSTOM_BLANK' ? 'Usaha Sendiri' : 'Demo Siap Pakai'} ·{' '}
                  <strong className="text-[#1C1917]">{activeVerticalDef?.shortLabel}</strong>
                </span>
              </div>

              <div className="space-y-2">
                {visiblePlans.map((plan) => {
                  const active = selectedPlan === plan.code;
                  return (
                    <button
                      key={plan.code}
                      type="button"
                      data-testid={`mobile-demo-plan-${plan.code}`}
                      onClick={() => handlePickPlan(plan.code)}
                      className={`ka-press flex w-full items-center justify-between gap-3 rounded-2xl border p-4 text-left transition-colors ${
                        active
                          ? 'border-[#059669] bg-emerald-50/70'
                          : 'border-[#E7E5E4] bg-white hover:border-stone-300'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-[#1C1917]">{plan.name}</span>
                          <span className="text-xs text-[#57534E]">· {plan.maxStaff} staf</span>
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-[#57534E]">
                          {plan.tagline}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1.5">
                        <span className="font-mono text-sm font-bold tabular-nums text-[#1C1917]">
                          {formatRupiah(plan.monthlyPrice)}
                        </span>
                        <span
                          className={`flex h-5 w-5 items-center justify-center rounded-full border ${
                            active
                              ? 'border-[#059669] bg-[#059669] text-white'
                              : 'border-stone-300 bg-white'
                          }`}
                        >
                          {active && <Check className="h-3 w-3" strokeWidth={2.5} />}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="space-y-2.5">
              <div>
                <h2 className="text-base font-bold text-[#1C1917]">Fitur Tambahan (Opsional)</h2>
                <p className="text-xs text-[#57534E]">
                  Aktifkan fitur tambahan yang ingin Anda coba selama 7 hari.
                </p>
              </div>

              <div className="overflow-hidden rounded-2xl border border-[#E7E5E4] bg-white divide-y divide-[#E7E5E4]">
                {visibleAddOns.map((addon) => {
                  const included = activePlanObj.includedAddOns.includes(addon.code);
                  const checked = included || sanitizedSelectedAddOns.includes(addon.code);
                  return (
                    <div key={addon.code} className="p-4">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={checked}
                        disabled={included}
                        data-testid={`mobile-demo-addon-${addon.code}`}
                        onClick={() => toggleAddOn(addon.code)}
                        className="flex w-full items-center justify-between gap-3 text-left disabled:opacity-100"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-[#1C1917]">
                            {addon.shortLabel}
                          </p>
                          <p className="mt-0.5 text-xs text-[#57534E]">
                            {included ? (
                              'Sudah termasuk di paket ini'
                            ) : (
                              <span className="font-mono tabular-nums">
                                +{formatRupiah(addon.monthlyPrice)}/bln
                              </span>
                            )}
                          </p>
                        </div>
                        <span
                          aria-hidden="true"
                          className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                            checked ? 'bg-[#059669]' : 'bg-stone-300'
                          }`}
                        >
                          <span
                            className={`inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                              checked ? 'translate-x-6' : 'translate-x-1'
                            }`}
                          />
                        </span>
                      </button>

                      {addon.code === 'ADDON_WA_FONNTE' && checked && !included && (
                        <div className="mt-3 grid grid-cols-2 gap-2">
                          {(['1000', '10000'] as const).map((tier) => {
                            const isTierActive = waTier === tier;
                            return (
                              <button
                                key={tier}
                                type="button"
                                onClick={() => setWaTier(tier)}
                                className={`ka-press h-11 rounded-xl border px-3 text-xs font-semibold ${
                                  isTierActive
                                    ? 'border-[#059669] bg-emerald-50 text-emerald-900'
                                    : 'border-[#E7E5E4] bg-stone-50 text-[#57534E]'
                                }`}
                              >
                                {tier === '1000' ? '1.000 pesan · 35rb' : '10.000 pesan · 70rb'}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}
      </main>

      {/* Sticky Thumb-Zone Bottom CTA Bar */}
      <footer className="fixed inset-x-0 bottom-0 z-30 border-t border-[#E7E5E4] bg-white/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-xs">
        <div className="mx-auto max-w-lg">
          {step === 1 && (
            <button
              type="submit"
              form="mobile-demo-reg-form"
              disabled={regLoading}
              data-testid="mobile-demo-step1-next-btn"
              className="ka-press flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#059669] px-4 text-sm font-semibold text-white hover:bg-[#047857] disabled:opacity-60"
            >
              {regLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Membuat akun demo...</span>
                </>
              ) : (
                <>
                  <span>Lanjut Pilih Jenis Usaha</span>
                  <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
                </>
              )}
            </button>
          )}

          {step === 2 && (
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs text-[#57534E]">
                  {demoStyle === 'CUSTOM_BLANK' ? 'Usaha Sendiri' : 'Demo Siap Pakai'}
                </p>
                <p className="truncate text-sm font-bold text-[#1C1917]">
                  {demoStyle === 'CUSTOM_BLANK' && customBusinessName.trim()
                    ? customBusinessName.trim()
                    : activeVerticalDef?.shortLabel ?? 'Pilih Usaha'}
                </p>
              </div>
              <button
                type="button"
                data-testid="mobile-demo-step2-next-btn"
                onClick={handleStep2Next}
                className="ka-press inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#059669] px-5 text-sm font-semibold text-white hover:bg-[#047857]"
              >
                <span>Lanjut Pilih Paket</span>
                <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>
          )}

          {step === 3 && (
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs text-[#57534E]">Gratis 7 hari · lanjut nanti</p>
                <p className="truncate font-mono text-sm font-bold tabular-nums text-[#1C1917]">
                  {formatRupiah(pricingPreview.effectiveMonthlySubtotal)}/bln
                </p>
              </div>
              <button
                type="button"
                disabled={launching}
                data-testid="mobile-demo-launch-btn"
                onClick={() => void handleLaunchDemo()}
                className="ka-press inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#059669] px-5 text-sm font-semibold text-white hover:bg-[#047857] disabled:opacity-60"
              >
                {launching ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Membuka...</span>
                  </>
                ) : (
                  <>
                    <span>
                      {demoStyle === 'CUSTOM_BLANK' ? 'Mulai Usaha 7 Hari' : 'Mulai Uji Coba'}
                    </span>
                    <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </footer>
    </div>
  );
}
