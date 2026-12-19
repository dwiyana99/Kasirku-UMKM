import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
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
  GraduationCap,
  Hammer,
  Home,
  Loader2,
  Lock,
  Mail,
  PawPrint,
  Phone,
  Scissors,
  Search,
  Shirt,
  ShoppingBag,
  Sparkles,
  Sprout,
  Store,
  Trophy,
  User,
  UtensilsCrossed,
  Warehouse,
  WashingMachine,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  ADDON_DEFINITIONS,
  HYBRID_PLANS,
  calculateHybridPricing,
  getHybridPlan,
} from '../../lib/saas/hybrid-pricing';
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
 * 1. Create a 7-day trial account first (required before picking a demo).
 * 2. Pick business type (UMKM vertical) via clean search + tappable cards.
 * 3. Pick plan & optional add-ons with clean radio rows and switch toggles.
 */
export function MobileDemoFlowScreen() {
  const { navigate, systemDemoConfig, registerDemoTrialUser, enterInstantDemo } = useApp();

  const visibleVerticals = useMemo(
    () =>
      ACTIVE_VERTICAL_DEFINITIONS.filter(
        (def) => systemDemoConfig.demoVisibility?.[def.id] !== false,
      ),
    [systemDemoConfig.demoVisibility],
  );

  const [step, setStep] = useState<DemoStep>(1);

  // Step 1: Trial account registration state
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [password, setPassword] = useState('');
  const [regLoading, setRegLoading] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);
  const [trialExpired, setTrialExpired] = useState(false);
  const [registeredTrial, setRegisteredTrial] = useState<{
    fullName: string;
    email: string;
    demoExpiresAt: string;
    trialAuthToken: string;
  } | null>(null);

  // Step 2: Business vertical selection
  const [searchQuery, setSearchQuery] = useState('');
  const [activeGroup, setActiveGroup] = useState<'ALL' | VerticalCategoryGroup>('ALL');
  const [selectedVertical, setSelectedVertical] = useState<BusinessVertical>(
    visibleVerticals[0]?.id ?? 'WARUNG_SEMBAKO',
  );

  // Step 3: Plan & add-on selection
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlanCode>(
    visibleVerticals[0]?.recommendedPlan ?? 'BASIC',
  );
  const [selectedAddOns, setSelectedAddOns] = useState<AddOnModuleCode[]>(
    visibleVerticals[0]?.recommendedAddOns ?? [],
  );
  const [waTier, setWaTier] = useState<WaFonnteQuotaTier>('1000');
  const [launching, setLaunching] = useState(false);
  const [launchError, setLaunchError] = useState<string | null>(null);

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
  const activePlanObj = getHybridPlan(selectedPlan);

  const pricingPreview = useMemo(
    () =>
      calculateHybridPricing({
        planCode: selectedPlan,
        selectedAddOns,
        billingCycle: 'MONTHLY',
        waFonnteQuotaTier: waTier,
      }),
    [selectedPlan, selectedAddOns, waTier],
  );

  const handleBack = () => {
    setLaunchError(null);
    setRegError(null);
    if (step === 1) {
      navigate('/login');
      return;
    }
    setStep((prev) => (prev === 3 ? 2 : 1));
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegError(null);
    setTrialExpired(false);

    if (fullName.trim().length < 2) {
      setRegError('Masukkan nama lengkap minimal 2 karakter.');
      return;
    }
    if (!email.trim().includes('@')) {
      setRegError('Masukkan alamat email yang valid.');
      return;
    }
    if (whatsapp.replace(/\D/g, '').length < 8) {
      setRegError('Masukkan nomor WhatsApp yang aktif.');
      return;
    }
    if (password.length < 6) {
      setRegError('Kata sandi minimal 6 karakter.');
      return;
    }

    setRegLoading(true);
    const res = await registerDemoTrialUser({
      fullName: fullName.trim(),
      email: email.trim().toLowerCase(),
      whatsappNumber: whatsapp.trim(),
      password: password.trim(),
      source: 'mobile_apk',
    });
    setRegLoading(false);

    if (!res.ok || !res.registrant || !res.trialAuthToken) {
      setRegError(res.error || 'Gagal membuat akun uji coba.');
      if (res.trialExpired) {
        setTrialExpired(true);
      }
      return;
    }

    setRegisteredTrial({
      fullName: res.registrant.fullName,
      email: res.registrant.email,
      demoExpiresAt: res.registrant.demoExpiresAt,
      trialAuthToken: res.trialAuthToken,
    });
    setStep(2);
  };

  const handlePickVertical = (id: BusinessVertical) => {
    setSelectedVertical(id);
    const found = visibleVerticals.find((v) => v.id === id);
    if (found) {
      setSelectedPlan(found.recommendedPlan);
      setSelectedAddOns(found.recommendedAddOns);
    }
    setLaunchError(null);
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
    if (!registeredTrial) {
      setStep(1);
      setRegError('Buat akun uji coba 7 hari terlebih dahulu.');
      return;
    }
    setLaunching(true);
    setLaunchError(null);
    const res = await enterInstantDemo(selectedVertical, {
      selectedPlan,
      selectedAddOns,
      waFonnteQuotaTier: selectedAddOns.includes('ADDON_WA_FONNTE') ? waTier : undefined,
      trialAuthToken: registeredTrial.trialAuthToken,
      source: 'mobile_apk',
    });
    setLaunching(false);
    if (!res.ok) {
      setLaunchError(res.error || 'Gagal membuka akun demo.');
      if (res.requiresRegistration) {
        setStep(1);
      }
    }
  };

  const stepTitle =
    step === 1
      ? 'Buat Akun Uji Coba'
      : step === 2
        ? 'Pilih Jenis Usaha'
        : 'Pilih Paket & Add-On';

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
        {/* STEP 1: Create 7-Day Trial Account First */}
        {step === 1 && (
          <div className="space-y-5">
            <div className="space-y-1">
              <h2 className="text-xl font-bold tracking-[-0.02em] text-[#1C1917]">
                Daftar Dulu, Lalu Pilih Demo
              </h2>
              <p className="text-sm leading-relaxed text-[#57534E]">
                Akun percobaan berlaku {MOBILE_TRIAL_DURATION_DAYS} hari penuh. Setelah habis, Anda
                bisa langsung lanjut membeli paket langganan.
              </p>
            </div>

            {regError && (
              <div
                role="alert"
                className="space-y-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" strokeWidth={1.75} />
                  <span>{regError}</span>
                </div>
                {trialExpired && (
                  <button
                    type="button"
                    data-testid="mobile-demo-expired-buy-btn"
                    onClick={() => navigate(buildUpgradeFromTrialUrl({ reason: 'expired' }))}
                    className="ka-press flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#059669] px-4 text-xs font-semibold text-white hover:bg-[#047857]"
                  >
                    <ShoppingBag className="h-4 w-4" strokeWidth={1.75} />
                    <span>Beli Paket Langganan Sekarang</span>
                  </button>
                )}
              </div>
            )}

            <form
              id="mobile-demo-reg-form"
              onSubmit={handleRegisterSubmit}
              className="space-y-3.5 rounded-2xl border border-[#E7E5E4] bg-white p-5"
            >
              <div>
                <label
                  htmlFor="demo-reg-name"
                  className="mb-1.5 block text-xs font-semibold text-[#1C1917]"
                >
                  Nama Lengkap
                </label>
                <div className="relative">
                  <User
                    className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400"
                    strokeWidth={1.75}
                  />
                  <input
                    id="demo-reg-name"
                    type="text"
                    required
                    data-testid="mobile-demo-reg-name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Contoh: Budi Santoso"
                    className="h-12 w-full rounded-xl border border-[#E7E5E4] bg-white pl-10 pr-3.5 text-sm focus:border-[#059669] focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="demo-reg-email"
                  className="mb-1.5 block text-xs font-semibold text-[#1C1917]"
                >
                  Email Aktif
                </label>
                <div className="relative">
                  <Mail
                    className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400"
                    strokeWidth={1.75}
                  />
                  <input
                    id="demo-reg-email"
                    type="email"
                    required
                    data-testid="mobile-demo-reg-email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="budi@gmail.com"
                    className="h-12 w-full rounded-xl border border-[#E7E5E4] bg-white pl-10 pr-3.5 text-sm focus:border-[#059669] focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="demo-reg-wa"
                  className="mb-1.5 block text-xs font-semibold text-[#1C1917]"
                >
                  Nomor WhatsApp
                </label>
                <div className="relative">
                  <Phone
                    className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400"
                    strokeWidth={1.75}
                  />
                  <input
                    id="demo-reg-wa"
                    type="tel"
                    required
                    data-testid="mobile-demo-reg-wa"
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(e.target.value)}
                    placeholder="081234567890"
                    className="h-12 w-full rounded-xl border border-[#E7E5E4] bg-white pl-10 pr-3.5 text-sm font-mono focus:border-[#059669] focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="demo-reg-pw"
                  className="mb-1.5 block text-xs font-semibold text-[#1C1917]"
                >
                  Kata Sandi Akun Demo
                </label>
                <div className="relative">
                  <Lock
                    className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400"
                    strokeWidth={1.75}
                  />
                  <input
                    id="demo-reg-pw"
                    type="password"
                    required
                    minLength={6}
                    data-testid="mobile-demo-reg-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimal 6 karakter"
                    className="h-12 w-full rounded-xl border border-[#E7E5E4] bg-white pl-10 pr-3.5 text-sm focus:border-[#059669] focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  />
                </div>
              </div>
            </form>

            <p className="text-center text-xs text-[#57534E]">
              Sudah punya akun?{' '}
              <button
                type="button"
                onClick={() => navigate('/login')}
                className="font-semibold text-[#059669]"
              >
                Masuk sekarang
              </button>
            </p>
          </div>
        )}

        {/* STEP 2: Play Store-style Business Type Picker */}
        {step === 2 && (
          <div className="space-y-4">
            {registeredTrial && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
                Akun <strong>{registeredTrial.email}</strong> siap · aktif s.d.{' '}
                <span className="font-semibold">
                  {formatTrialExpiryDateIndo(registeredTrial.demoExpiresAt)}
                </span>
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
                className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" strokeWidth={1.75} />
                <span>{launchError}</span>
              </div>
            )}

            <section className="space-y-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-base font-bold text-[#1C1917]">Pilih Paket Akun</h2>
                <span className="text-xs text-[#57534E]">
                  Usaha: <strong className="text-[#1C1917]">{activeVerticalDef?.shortLabel}</strong>
                </span>
              </div>

              <div className="space-y-2">
                {HYBRID_PLANS.map((plan) => {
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
                          <span className="text-xs text-[#57534E]">
                            · {plan.maxStaff} staf
                          </span>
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
                <h2 className="text-base font-bold text-[#1C1917]">Tambahan Add-On (Opsional)</h2>
                <p className="text-xs text-[#57534E]">
                  Aktifkan fitur tambahan yang ingin Anda coba selama 7 hari.
                </p>
              </div>

              <div className="overflow-hidden rounded-2xl border border-[#E7E5E4] bg-white divide-y divide-[#E7E5E4]">
                {ADDON_DEFINITIONS.map((addon) => {
                  const included = activePlanObj.includedAddOns.includes(addon.code);
                  const checked = included || selectedAddOns.includes(addon.code);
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
                <p className="text-xs text-[#57534E]">Dipilih</p>
                <p className="truncate text-sm font-bold text-[#1C1917]">
                  {activeVerticalDef?.shortLabel ?? 'Pilih Usaha'}
                </p>
              </div>
              <button
                type="button"
                data-testid="mobile-demo-step2-next-btn"
                onClick={() => setStep(3)}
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
                    <span>Mulai Uji Coba</span>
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
