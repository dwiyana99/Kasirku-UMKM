import React, { useEffect, useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Check,
  CheckCircle2,
  ExternalLink,
  MessageSquarePlus,
  QrCode,
  RefreshCw,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { useApp } from '../context/AppContext';
import {
  calculateHybridPricing,
  resolveWaFonnteMonthlyPrice,
} from '../lib/saas/hybrid-pricing';
import {
  getVisibleAddOnDefinitions,
  getVisibleHybridPlans,
  sanitizeSelectedAddOns,
} from '../lib/saas/platform-modules';
import { formatRupiah } from '../lib/pos/checkout-service';
import type {
  AddOnModuleCode,
  BillingCycle,
  SubscriptionInvoice,
  SubscriptionPlanCode,
  WaFonnteQuotaTier,
} from '../types/domain';

export function SubscriptionPlansPage() {
  const { activeWorkspace, switchHybridPlan, session, frozenAddOnCodes, isQrisFrozen } = useApp();
  const visiblePlans = useMemo(
    () => getVisibleHybridPlans(frozenAddOnCodes),
    [frozenAddOnCodes]
  );
  const visibleAddOns = useMemo(
    () => getVisibleAddOnDefinitions(frozenAddOnCodes),
    [frozenAddOnCodes]
  );
  const isFreeSwitchScope =
    activeWorkspace.tenant.accountScope === 'DEMO' ||
    activeWorkspace.tenant.accountScope === 'SIMULATION' ||
    !activeWorkspace.tenant.accountScope;

  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlanCode>(
    activeWorkspace.tenant.subscriptionPlan ?? 'BASIC'
  );
  const [selectedAddOns, setSelectedAddOns] = useState<AddOnModuleCode[]>(() =>
    sanitizeSelectedAddOns(activeWorkspace.tenant.activeAddOns ?? [], frozenAddOnCodes)
  );
  const [waFonnteQuotaTier, setWaFonnteQuotaTier] = useState<WaFonnteQuotaTier>(
    activeWorkspace.tenant.settings?.waFonnteQuotaTier ?? '1000'
  );
  const [billingCycle, setBillingCycle] = useState<BillingCycle>(
    activeWorkspace.tenant.billingCycle ?? 'MONTHLY'
  );
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [gatewayMode, setGatewayMode] = useState<'DOKU' | 'SIMULATOR'>('SIMULATOR');
  const [dokuEnvironment, setDokuEnvironment] = useState<'SANDBOX' | 'PRODUCTION'>('SANDBOX');
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [checkingPayment, setCheckingPayment] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [pendingInvoice, setPendingInvoice] = useState<SubscriptionInvoice | null>(null);
  const [qrisString, setQrisString] = useState<string>('');
  const [dokuCheckoutUrl, setDokuCheckoutUrl] = useState<string | null>(null);
  const [simWebhookBody, setSimWebhookBody] = useState<Record<string, unknown> | null>(null);
  const [simSignature, setSimSignature] = useState<string>('');

  useEffect(() => {
    let cancelled = false;
    fetch('/api/subscriptions/gateway-status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { gatewayMode?: 'DOKU' | 'SIMULATOR'; dokuEnvironment?: 'SANDBOX' | 'PRODUCTION' } | null) => {
        if (cancelled || !data) return;
        if (data.gatewayMode === 'DOKU' || data.gatewayMode === 'SIMULATOR') {
          setGatewayMode(data.gatewayMode);
        }
        if (data.dokuEnvironment === 'SANDBOX' || data.dokuEnvironment === 'PRODUCTION') {
          setDokuEnvironment(data.dokuEnvironment);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Custom Add-On / Special Feature Request State (strictly inside /billing)
  interface CustomAddOnRequestItem {
    id: string;
    featureName: string;
    details: string;
    contactWa: string;
    createdAt: string;
  }
  const CUSTOM_REQ_STORAGE_KEY = `kasirakun_custom_addon_req_${activeWorkspace.tenant.id}`;
  const [customReqName, setCustomReqName] = useState('');
  const [customReqDetails, setCustomReqDetails] = useState('');
  const [customReqWa, setCustomReqWa] = useState('');
  const [customReqSuccess, setCustomReqSuccess] = useState<string | null>(null);
  const [customRequests, setCustomRequests] = useState<CustomAddOnRequestItem[]>(() => {
    try {
      const raw = window.localStorage.getItem(CUSTOM_REQ_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore storage read error
    }
    return [];
  });

  const handleSubmitCustomAddOn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customReqName.trim() || !customReqDetails.trim()) return;
    const nextItem: CustomAddOnRequestItem = {
      id: `req-${Date.now()}`,
      featureName: customReqName.trim(),
      details: customReqDetails.trim(),
      contactWa: customReqWa.trim(),
      createdAt: new Date().toISOString(),
    };
    const nextList = [nextItem, ...customRequests];
    setCustomRequests(nextList);
    try {
      window.localStorage.setItem(CUSTOM_REQ_STORAGE_KEY, JSON.stringify(nextList));
    } catch {
      // ignore storage write error
    }
    setCustomReqName('');
    setCustomReqDetails('');
    setCustomReqWa('');
    setCustomReqSuccess(
      `Permintaan add-on "${nextItem.featureName}" berhasil dikirim ke tim KasirAkun.`
    );
    window.setTimeout(() => setCustomReqSuccess(null), 5000);
  };

  const sanitizedSelectedAddOns = useMemo(
    () => sanitizeSelectedAddOns(selectedAddOns, frozenAddOnCodes),
    [selectedAddOns, frozenAddOnCodes]
  );

  const pricing = useMemo(
    () =>
      calculateHybridPricing({
        planCode: selectedPlan,
        selectedAddOns: sanitizedSelectedAddOns,
        billingCycle,
        waFonnteQuotaTier,
      }),
    [selectedPlan, sanitizedSelectedAddOns, billingCycle, waFonnteQuotaTier]
  );

  const toggleAddOnSelection = (code: AddOnModuleCode) => {
    setSelectedAddOns((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
    setSavedNotice(null);
  };

  const finalizePaidUpgrade = async (paidInv: SubscriptionInvoice) => {
    if (session?.token) {
      await fetch(`/api/subscriptions/${encodeURIComponent(paidInv.id)}/activate-plan`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.token}`,
        },
        body: JSON.stringify({ tenantId: activeWorkspace.tenant.id }),
      }).catch(() => {});
    }
    switchHybridPlan(
      paidInv.planCode ?? selectedPlan,
      sanitizeSelectedAddOns(paidInv.selectedAddOns ?? sanitizedSelectedAddOns, frozenAddOnCodes),
      {
        waFonnteQuotaTier: paidInv.waFonnteQuotaTier ?? waFonnteQuotaTier,
      }
    );
    setPendingInvoice(null);
    setSavedNotice(
      `Pembayaran (${paidInv.invoiceNumber}) terverifikasi lunas. Paket ${paidInv.planCode ?? selectedPlan} aktif di ${activeWorkspace.tenant.name}.`
    );
  };

  const handleCheckUpgradeStatus = async (silent = false) => {
    if (!pendingInvoice) return;
    if (!silent) {
      setCheckoutError(null);
      setCheckingPayment(true);
    }
    try {
      const res = await fetch(
        `/api/subscriptions/${encodeURIComponent(pendingInvoice.id)}/check-status`,
        { method: 'POST' }
      );
      const data = await res.json();
      if (res.ok && data.verified && data.invoice) {
        await finalizePaidUpgrade(data.invoice);
      } else if (!silent && res.ok && !data.verified) {
        setCheckoutError(
          'Status DOKU masih menunggu pembayaran. Silakan scan QRIS Dinamis DOKU lalu cek ulang.'
        );
      } else if (!silent && !res.ok) {
        setCheckoutError(data.error || 'Gagal memeriksa status pembayaran DOKU.');
      }
    } catch {
      if (!silent) {
        setCheckoutError('Tidak dapat terhubung ke server untuk memeriksa status DOKU.');
      }
    } finally {
      if (!silent) {
        setCheckingPayment(false);
      }
    }
  };

  useEffect(() => {
    if (
      !pendingInvoice ||
      pendingInvoice.paymentStatus === 'VERIFIED_PAID' ||
      pendingInvoice.gatewayProvider !== 'DOKU'
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      void handleCheckUpgradeStatus(true);
    }, 4000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingInvoice?.id, pendingInvoice?.paymentStatus, pendingInvoice?.gatewayProvider]);

  const handleSimulateUpgradeWebhook = async () => {
    if (!pendingInvoice || !simWebhookBody || !simSignature) return;
    setCheckoutError(null);
    setCheckingPayment(true);
    try {
      const res = await fetch('/api/webhooks/subscription', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-qris-signature': simSignature,
        },
        body: JSON.stringify(simWebhookBody),
      });
      const data = await res.json();
      if (!res.ok || !data.verified || !data.invoice) {
        setCheckoutError(data.error || 'Verifikasi pembayaran simulasi gagal.');
        return;
      }
      await finalizePaidUpgrade(data.invoice);
    } catch {
      setCheckoutError('Gagal memverifikasi webhook pembayaran.');
    } finally {
      setCheckingPayment(false);
    }
  };

  const handleApplyPlan = async () => {
    setCheckoutError(null);
    if (isFreeSwitchScope) {
      switchHybridPlan(selectedPlan, sanitizedSelectedAddOns, { waFonnteQuotaTier });
      setSavedNotice(
        `Langganan ${activeWorkspace.tenant.name} berhasil diperbarui ke Paket ${selectedPlan} (${sanitizedSelectedAddOns.length} fitur tambahan aktif).`
      );
      return;
    }

    setCheckoutLoading(true);
    try {
      const res = await fetch('/api/subscriptions/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerEmail: session?.email || 'owner@umkm.id',
          customerName: session?.fullName || activeWorkspace.tenant.name,
          customerPhone: session?.phone || '081200000000',
          tenantId: activeWorkspace.tenant.id,
          billingCycle,
          planCode: selectedPlan,
          selectedAddOns: sanitizedSelectedAddOns,
          waFonnteQuotaTier: sanitizedSelectedAddOns.includes('ADDON_WA_FONNTE')
            ? waFonnteQuotaTier
            : undefined,
          paymentMethod: isQrisFrozen ? 'BANK_TRANSFER' : 'QRIS_DYNAMIC',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.invoice) {
        setCheckoutError(data.error || 'Gagal membuat tagihan langganan.');
        return;
      }
      setPendingInvoice(data.invoice);
      setQrisString(data.qrisString || '');
      setDokuCheckoutUrl(typeof data.dokuCheckoutUrl === 'string' ? data.dokuCheckoutUrl : null);
      setSimWebhookBody(data.simulationWebhookBody || null);
      setSimSignature(data.simulationSignature || '');
      if (data.gatewayMode === 'DOKU' && !isQrisFrozen) {
        setGatewayMode('DOKU');
      }
    } catch {
      setCheckoutError('Tidak dapat terhubung ke layanan pembayaran.');
    } finally {
      setCheckoutLoading(false);
    }
  };

  return (
    <AppShell
      title="Paket Langganan & Fitur Tambahan"
      subtitle="Mulai Rp39.000/bln dengan harga transparan · Pilih Bulanan, Tahunan (Gratis 2 Bln), atau Lifetime 1x Bayar"
    >
      <div className="space-y-6">
        {savedNotice && (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 font-medium">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {savedNotice}
            </span>
            <button
              type="button"
              onClick={() => setSavedNotice(null)}
              className="font-semibold underline"
            >
              Tutup
            </button>
          </div>
        )}

        {/* Billing Cycle Segmented Control */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">1. Pilih Paket Dasar</h2>
            <p className="text-xs text-slate-500">
              Bayar tahunan gratis 2 bulan (LITE Rp32.500/bln, BASIC Rp65.833/bln) atau pilih Lifetime 1x bayar (BASIC Rekomendasi Lifetime).
            </p>
          </div>
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              data-testid="billing-cycle-MONTHLY"
              onClick={() => setBillingCycle('MONTHLY')}
              className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors ${
                billingCycle === 'MONTHLY'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Bulanan
            </button>
            <button
              type="button"
              data-testid="billing-cycle-ANNUAL"
              onClick={() => setBillingCycle('ANNUAL')}
              className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors ${
                billingCycle === 'ANNUAL'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tahunan (Gratis 2 Bln)
            </button>
            <button
              type="button"
              data-testid="billing-cycle-LIFETIME"
              onClick={() => setBillingCycle('LIFETIME')}
              className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors ${
                billingCycle === 'LIFETIME'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Lifetime (1x Bayar)
            </button>
          </div>
        </div>

        {/* 4 Core Plan Cards (LITE / BASIC / PRO / EXPERT) */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
          {visiblePlans.map((plan) => {
            const isSelected = selectedPlan === plan.code;
            const displayPrice =
              billingCycle === 'LIFETIME'
                ? plan.lifetimePrice
                : billingCycle === 'ANNUAL'
                ? plan.annualMonthlyEquivalent
                : plan.monthlyPrice;
            return (
              <div
                key={plan.code}
                className={`rounded-2xl p-6 flex flex-col justify-between gap-5 transition-colors border ${
                  isSelected
                    ? 'bg-emerald-50/40 border-emerald-600 ring-1 ring-emerald-600'
                    : 'bg-white border-slate-200'
                }`}
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-emerald-700">
                        {plan.badge ?? `Maks ${plan.maxStaff} Staf · ${plan.maxBranches} Cabang`}
                      </p>
                      <h3 className="text-lg font-bold text-slate-900 mt-0.5">{plan.name}</h3>
                    </div>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{plan.tagline}</p>
                  <div>
                    <p className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                      {formatRupiah(displayPrice)}
                      <span className="text-xs font-sans font-normal text-slate-500">
                        {billingCycle === 'LIFETIME' ? ' 1x bayar' : '/bulan'}
                      </span>
                    </p>
                    <p className="text-[11px] font-mono text-slate-500 mt-0.5 tabular-nums">
                      {billingCycle === 'LIFETIME'
                        ? `Aktif selamanya (setara bulanan ${formatRupiah(plan.monthlyPrice)}/bln)`
                        : billingCycle === 'ANNUAL'
                        ? `Ditagih ${formatRupiah(plan.annualPrice)}/thn (Gratis 2 bulan)`
                        : `Opsi Lifetime: ${formatRupiah(plan.lifetimePrice)}`}
                    </p>
                  </div>
                  <ul className="space-y-2 pt-3 border-t border-slate-100 text-xs text-slate-700">
                    {plan.highlights.map((h) => (
                      <li key={h} className="flex items-start gap-2">
                        <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                        <span>{h}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setSelectedPlan(plan.code);
                    setSavedNotice(null);
                  }}
                  className={`w-full py-2.5 text-xs font-semibold rounded-lg transition-colors ${
                    isSelected
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-900 text-white hover:bg-slate-800'
                  }`}
                >
                  {isSelected ? 'Paket Terpilih' : `Pilih ${plan.name}`}
                </button>
              </div>
            );
          })}
        </div>

        {/* Modular Add-Ons + Live Invoice Summary */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  2. Tambah Add-On Modular (Opsional)
                </h2>
                <p className="text-xs text-slate-500">
                  Add-On yang sudah tercakup di Paket {selectedPlan} otomatis gratis.
                </p>
              </div>

              <div className="divide-y divide-slate-100">
                {visibleAddOns.map((addon) => {
                  const included = pricing.includedAddOns.includes(addon.code);
                  const checked = included || sanitizedSelectedAddOns.includes(addon.code);
                  const isWaFonnte = addon.code === 'ADDON_WA_FONNTE';
                  const displayedPrice =
                    billingCycle === 'LIFETIME' && addon.supportsLifetime && addon.lifetimePrice
                      ? addon.lifetimePrice
                      : billingCycle === 'ANNUAL'
                      ? addon.annualPrice
                      : isWaFonnte
                      ? resolveWaFonnteMonthlyPrice(waFonnteQuotaTier)
                      : addon.monthlyPrice;
                  const priceSuffix =
                    billingCycle === 'LIFETIME' && addon.supportsLifetime
                      ? ' (1x bayar)'
                      : billingCycle === 'ANNUAL' && addon.supportsLifetime
                      ? '/thn'
                      : '/bln';
                  return (
                    <div key={addon.code} className="py-3 space-y-2.5">
                      <label className="flex items-start justify-between gap-4 cursor-pointer">
                        <div className="flex items-start gap-3 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={included}
                            onChange={() => toggleAddOnSelection(addon.code)}
                            className="mt-1 rounded border-slate-300 text-emerald-600"
                          />
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-xs font-semibold text-slate-900">{addon.name}</p>
                              {addon.badgeLabel && (
                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded border border-emerald-200 bg-emerald-50 text-emerald-800">
                                  {addon.badgeLabel}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500 leading-relaxed mt-0.5">
                              {addon.description}
                            </p>
                            {billingCycle === 'LIFETIME' && !addon.supportsLifetime && addon.lifetimeNote && (
                              <p className="text-[11px] font-medium text-amber-800 mt-1">
                                {addon.lifetimeNote}
                              </p>
                            )}
                          </div>
                        </div>
                        <span className="text-xs font-mono font-semibold tabular-nums whitespace-nowrap shrink-0 text-slate-800">
                          {included ? (
                            <span className="text-emerald-700 font-sans">Termasuk</span>
                          ) : (
                            `+${formatRupiah(displayedPrice)}${priceSuffix}`
                          )}
                        </span>
                      </label>

                      {isWaFonnte && checked && (
                        <div className="pl-7 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            data-testid="billing-wa-tier-1000"
                            onClick={() => setWaFonnteQuotaTier('1000')}
                            className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors ${
                              waFonnteQuotaTier === '1000'
                                ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            1.000 pesan/bln · Rp35.000
                          </button>
                          <button
                            type="button"
                            data-testid="billing-wa-tier-10000"
                            onClick={() => setWaFonnteQuotaTier('10000')}
                            className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors ${
                              waFonnteQuotaTier === '10000'
                                ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            10.000 pesan/bln · Rp70.000
                          </button>
                          <span className="text-[11px] text-slate-500">
                            Butuh lebih? Bisa ajukan tambah limit ke Master Admin
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Request Custom Add-On / Fitur Khusus (Dedicated inside Paket & Add-On page) */}
            <section
              data-testid="custom-addon-request-section"
              className="bg-white border border-stone-200 rounded-2xl p-6 space-y-4"
            >
              <div className="flex items-start gap-2.5">
                <MessageSquarePlus className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" strokeWidth={1.75} />
                <div>
                  <h2 className="text-sm font-bold text-stone-900">
                    3. Request Add-On / Fitur Khusus
                  </h2>
                  <p className="text-xs text-stone-500 mt-0.5 leading-relaxed">
                    Butuh fitur tambahan di luar daftar add-on di atas untuk usaha Anda? Kirimkan
                    kebutuhan spesifik Anda di sini agar tim kami dapat menyiapkan modul yang sesuai.
                  </p>
                </div>
              </div>

              {customReqSuccess && (
                <div
                  role="status"
                  data-testid="custom-addon-request-success"
                  className="px-3.5 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-900 flex items-center gap-2"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" strokeWidth={1.75} />
                  <span>{customReqSuccess}</span>
                </div>
              )}

              <form onSubmit={handleSubmitCustomAddOn} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="custom-addon-name"
                      className="block text-xs font-medium text-stone-700 mb-1"
                    >
                      Nama Add-On / Fitur yang Dibutuhkan *
                    </label>
                    <input
                      id="custom-addon-name"
                      data-testid="custom-addon-name-input"
                      type="text"
                      required
                      value={customReqName}
                      onChange={(e) => setCustomReqName(e.target.value)}
                      placeholder="Contoh: Integrasi Timbangan Digital / Cetak Label Barcode"
                      className="w-full px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="custom-addon-wa"
                      className="block text-xs font-medium text-stone-700 mb-1"
                    >
                      Nomor WhatsApp untuk Konfirmasi
                    </label>
                    <input
                      id="custom-addon-wa"
                      data-testid="custom-addon-wa-input"
                      type="tel"
                      value={customReqWa}
                      onChange={(e) => setCustomReqWa(e.target.value)}
                      placeholder="Contoh: 081234567890"
                      className="w-full px-3 py-2 text-xs font-mono bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="custom-addon-details"
                    className="block text-xs font-medium text-stone-700 mb-1"
                  >
                    Penjelasan Singkat Kebutuhan Usaha *
                  </label>
                  <textarea
                    id="custom-addon-details"
                    data-testid="custom-addon-details-input"
                    required
                    rows={3}
                    value={customReqDetails}
                    onChange={(e) => setCustomReqDetails(e.target.value)}
                    placeholder="Ceritakan alur kerja atau fitur khusus yang ingin Anda tambahkan di usaha Anda..."
                    className="w-full px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    data-testid="custom-addon-submit-btn"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors"
                  >
                    <Send className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>Kirim Request Add-On Khusus</span>
                  </button>
                </div>
              </form>

              {customRequests.length > 0 && (
                <div className="pt-3 border-t border-stone-100 space-y-2">
                  <p className="text-[11px] font-semibold text-stone-500">
                    Riwayat Request Add-On Khusus ({customRequests.length})
                  </p>
                  <div className="divide-y divide-stone-100 border border-stone-200 rounded-xl overflow-hidden">
                    {customRequests.slice(0, 5).map((req) => (
                      <div key={req.id} className="px-3.5 py-2.5 bg-stone-50/50 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-semibold text-stone-900">{req.featureName}</p>
                          <span className="text-[11px] font-medium text-emerald-700 shrink-0">
                            Terkirim
                          </span>
                        </div>
                        <p className="text-[11px] text-stone-600">{req.details}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* Sticky Live Billing Calculator */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <h2 className="text-sm font-bold text-slate-900">Ringkasan Tagihan Hybrid</h2>

            {pricing.smartUpsellRecommendation && (
              <div
                data-testid="billing-pro-upsell-alert"
                className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2"
              >
                <p className="text-xs font-bold text-emerald-900">
                  {pricing.smartUpsellRecommendation}
                </p>
                <button
                  type="button"
                  onClick={() => setSelectedPlan(selectedPlan === 'LITE' ? 'BASIC' : 'PRO')}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                >
                  {selectedPlan === 'LITE'
                    ? 'Beralih ke Paket BASIC sekarang'
                    : 'Beralih ke Paket PRO sekarang'}
                </button>
              </div>
            )}

            <div className="space-y-2 text-xs border-t border-b border-slate-100 py-4">
              {billingCycle === 'LIFETIME' ? (
                <>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Paket &amp; Modul Lifetime (1x Bayar)</span>
                    <span className="font-mono font-semibold tabular-nums text-slate-900">
                      {formatRupiah(pricing.lifetimeBaseSubtotal)}
                    </span>
                  </div>
                  {pricing.recurringOnlyAddOns.length > 0 && (
                    <div className="flex justify-between text-amber-800">
                      <span>Add-On Server/Kuota Bulanan (Bln 1)</span>
                      <span className="font-mono font-semibold tabular-nums">
                        +{formatRupiah(pricing.recurringAddOnsMonthly)}/bln
                      </span>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Paket Dasar ({selectedPlan})</span>
                    <span className="font-mono font-semibold tabular-nums text-slate-900">
                      {formatRupiah(pricing.basePlanMonthly)}/bln
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">
                      Add-On Tambahan ({pricing.billableAddOns.length} aktif)
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-slate-900">
                      {formatRupiah(pricing.paidAddOnsMonthly)}/bln
                    </span>
                  </div>
                  {billingCycle === 'ANNUAL' && (
                    <div className="flex justify-between text-emerald-700">
                      <span>Gratis 2 Bulan (Hemat Tahunan)</span>
                      <span className="font-mono font-semibold tabular-nums">
                        -{formatRupiah(pricing.annualDiscountAmount)}
                      </span>
                    </div>
                  )}
                </>
              )}
              <div className="flex justify-between pt-2 border-t border-slate-100">
                <span className="text-slate-600">
                  Subtotal ({billingCycle === 'LIFETIME' ? 'Lifetime 1x' : billingCycle === 'ANNUAL' ? '12 Bulan' : '1 Bulan'})
                </span>
                <span className="font-mono font-semibold tabular-nums text-slate-900">
                  {formatRupiah(pricing.billingSubtotal)}
                </span>
              </div>
              <div className="flex justify-between text-slate-500">
                <span>DPP Nilai Lain (11/12 · PMK 131/2024)</span>
                <span className="font-mono tabular-nums">{formatRupiah(pricing.dppNilaiLain)}</span>
              </div>
              <div className="flex justify-between text-slate-500">
                <span>PPN 12% × DPP (Efektif 11%)</span>
                <span className="font-mono tabular-nums">{formatRupiah(pricing.ppnAmount)}</span>
              </div>
            </div>

            <div className="flex items-baseline justify-between">
              <span className="text-sm font-bold text-slate-900">Total Tagihan</span>
              <span className="text-xl font-bold font-mono tabular-nums text-emerald-700">
                {formatRupiah(pricing.grandTotal)}
              </span>
            </div>

            {!isFreeSwitchScope && !isQrisFrozen && (
              <div className="flex items-center justify-between text-[11px] bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                <span className="inline-flex items-center gap-1.5 text-slate-700 font-medium">
                  <QrCode className="w-3.5 h-3.5 text-emerald-700" />
                  <span>QRIS Dinamis · DOKU</span>
                </span>
                <span className="font-semibold text-emerald-800">
                  {gatewayMode === 'DOKU' ? `DOKU ${dokuEnvironment} Aktif` : 'Mode Simulasi'}
                </span>
              </div>
            )}

            {checkoutError && (
              <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                {checkoutError}
              </p>
            )}

            <button
              type="button"
              data-testid="apply-hybrid-plan-btn"
              disabled={checkoutLoading}
              onClick={() => void handleApplyPlan()}
              className="w-full py-3 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-colors disabled:opacity-60"
            >
              {checkoutLoading
                ? 'Membuat Tagihan...'
                : isFreeSwitchScope
                ? `Terapkan Paket & Fitur ke ${activeWorkspace.tenant.name}`
                : isQrisFrozen
                ? 'Buat Tagihan & Aktifkan Paket'
                : 'Bayar & Aktifkan via QRIS Dinamis (DOKU)'}
            </button>

            {pendingInvoice && (
              <div
                data-testid="billing-doku-qris-panel"
                className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-center"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono font-semibold text-slate-700">
                    {pendingInvoice.invoiceNumber}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 font-semibold text-[11px]">
                    {isQrisFrozen ? 'MENUNGGU KONFIRMASI' : 'MENUNGGU QRIS DOKU'}
                  </span>
                </div>
                {!isQrisFrozen && (
                  <div className="inline-block p-3 bg-white border border-slate-200 rounded-xl">
                    <QRCodeSVG value={qrisString || pendingInvoice.invoiceNumber} size={156} />
                  </div>
                )}
                {dokuCheckoutUrl && (
                  <div>
                    <a
                      href={dokuCheckoutUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:underline"
                    >
                      <span>Buka Halaman QRIS DOKU</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setPendingInvoice(null)}
                    className="px-3 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-100"
                  >
                    Batal
                  </button>
                  {pendingInvoice.gatewayProvider === 'DOKU' ? (
                    <button
                      type="button"
                      disabled={checkingPayment}
                      onClick={() => void handleCheckUpgradeStatus(false)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-60"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${checkingPayment ? 'animate-spin' : ''}`} />
                      <span>{checkingPayment ? 'Mengecek...' : 'Cek Status Pembayaran DOKU'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={checkingPayment}
                      onClick={() => void handleSimulateUpgradeWebhook()}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-white bg-stone-900 hover:bg-stone-800 rounded-lg disabled:opacity-60"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                      <span>{checkingPayment ? 'Memverifikasi...' : 'Konfirmasi Simulasi Lunas'}</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
