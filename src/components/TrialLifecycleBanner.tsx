import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  Clock,
  CreditCard,
  MessageCircle,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ModalShell } from './ui/ModalShell';
import {
  ADDON_DEFINITIONS,
  HYBRID_PLANS,
  calculateHybridPricing,
  resolveWaFonnteMonthlyPrice,
} from '../lib/saas/hybrid-pricing';
import { formatRupiah } from '../lib/pos/checkout-service';
import { VERTICAL_LABELS_MAP } from '../lib/verticals/vertical-registry';
import type {
  AddOnModuleCode,
  BillingCycle,
  SubscriptionPlanCode,
} from '../types/domain';

interface TrialLifecycleBannerProps {
  onOpenTutorial: () => void;
}

function sanitizeWhatsappNumber(raw?: string): string {
  const digits = (raw ?? '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  return digits;
}

export function TrialLifecycleBanner({ onOpenTutorial }: TrialLifecycleBannerProps) {
  const {
    route,
    navigate,
    activeWorkspace,
    session,
    trialStatus,
    systemDemoConfig,
  } = useApp();

  const [contactModalOpen, setContactModalOpen] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlanCode>(
    activeWorkspace.tenant.subscriptionPlan ?? 'BASIC'
  );
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('LIFETIME');
  const [selectedAddOns, setSelectedAddOns] = useState<AddOnModuleCode[]>(
    activeWorkspace.tenant.activeAddOns ?? []
  );

  const pricing = useMemo(
    () =>
      calculateHybridPricing({
        planCode: selectedPlan,
        selectedAddOns,
        billingCycle,
        waFonnteQuotaTier: activeWorkspace.tenant.settings?.waFonnteQuotaTier ?? '1000',
      }),
    [selectedPlan, selectedAddOns, billingCycle, activeWorkspace.tenant.settings?.waFonnteQuotaTier]
  );

  if (!trialStatus.isRealTrial || session.role === 'MASTER_ADMIN') {
    return null;
  }

  const showGateModal = (trialStatus.isExpired && route !== '/billing') || contactModalOpen;
  const adminWaDigits = sanitizeWhatsappNumber(systemDemoConfig.adminWhatsapp);
  const adminName = systemDemoConfig.adminContactName?.trim() || 'Admin KasirAkun UMKM';
  const verticalLabel = VERTICAL_LABELS_MAP[activeWorkspace.tenant.vertical] ?? activeWorkspace.tenant.vertical;

  const toggleAddOn = (code: AddOnModuleCode) => {
    setSelectedAddOns((prev) =>
      prev.includes(code) ? prev.filter((item) => item !== code) : [...prev, code]
    );
  };

  const buildAdminWhatsappHref = (): string | null => {
    if (!adminWaDigits) return null;
    const cycleLabel =
      billingCycle === 'LIFETIME'
        ? 'Lifetime (1x Bayar Selamanya)'
        : billingCycle === 'ANNUAL'
        ? 'Tahunan (Gratis 2 Bulan)'
        : 'Bulanan';
    const addonLabels =
      pricing.billableAddOns.length > 0
        ? pricing.billableAddOns
            .map((c) => ADDON_DEFINITIONS.find((a) => a.code === c)?.shortLabel ?? c)
            .join(', ')
        : 'Tidak ada add-on tambahan';
    const text = [
      `Halo ${adminName}, saya ingin melanjutkan langganan KasirAkun UMKM setelah Trial 7 Hari.`,
      '',
      `Nama Usaha: ${activeWorkspace.tenant.name}`,
      `Bidang UMKM: ${verticalLabel}`,
      `Akun Pemilik: ${session.fullName} (${session.email})`,
      `Pilihan Paket: Paket ${selectedPlan}`,
      `Siklus Bayar: ${cycleLabel}`,
      `Add-On Tambahan: ${addonLabels}`,
      `Estimasi Total Tagihan: ${formatRupiah(pricing.grandTotal)}${
        billingCycle === 'LIFETIME' && pricing.recurringOnlyAddOns.length > 0
          ? ` (termasuk 1 bulan awal add-on server ${formatRupiah(pricing.recurringAddOnsMonthly)}/bln)`
          : ''
      }`,
      '',
      'Mohon dibantu aktivasi akun usaha saya. Terima kasih.',
    ].join('\n');
    return `https://wa.me/${adminWaDigits}?text=${encodeURIComponent(text)}`;
  };

  const waHref = buildAdminWhatsappHref();

  return (
    <>
      {/* Top Trial Status Bar */}
      <div
        data-testid="real-trial-banner"
        className={`px-4 sm:px-6 lg:px-8 py-2 flex flex-wrap items-center justify-between gap-2 text-xs border-b ${
          trialStatus.isExpired
            ? 'bg-rose-950 text-rose-50 border-rose-900'
            : 'bg-emerald-950 text-emerald-50 border-emerald-900'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Clock
            className={`w-3.5 h-3.5 shrink-0 ${
              trialStatus.isExpired ? 'text-rose-300' : 'text-emerald-300'
            }`}
            strokeWidth={1.75}
          />
          <span className="font-semibold whitespace-nowrap">
            {trialStatus.isExpired
              ? 'Masa Trial 7 Hari Berakhir'
              : `Trial 7 Hari Data Real · Sisa ${trialStatus.daysRemaining} Hari`}
          </span>
          <span className="hidden md:inline text-white/75 truncate">
            {trialStatus.isExpired
              ? 'Data transaksi & barang Anda tetap aman tersimpan. Pilih paket untuk melanjutkan.'
              : 'Data Anda tersimpan real dan otomatis berlanjut saat aktivasi paket.'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onOpenTutorial}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium bg-white/10 hover:bg-white/20 text-white transition-colors"
          >
            <BookOpen className="w-3 h-3" strokeWidth={1.75} />
            <span>Panduan</span>
          </button>
          <button
            type="button"
            data-testid="trial-banner-upgrade-btn"
            onClick={() => setContactModalOpen(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold bg-amber-400 hover:bg-amber-300 text-stone-950 transition-colors"
          >
            <CreditCard className="w-3 h-3" strokeWidth={1.75} />
            <span>Pilih Paket / Hubungi Admin</span>
          </button>
        </div>
      </div>

      {/* Trial Upgrade / Post-Trial Contact Modal */}
      <ModalShell
        open={showGateModal}
        onClose={() => {
          if (!trialStatus.isExpired) {
            setContactModalOpen(false);
          }
        }}
        headerId="trial-upgrade-modal-title"
        title={
          trialStatus.isExpired
            ? 'Masa Trial 7 Hari Anda Telah Selesai'
            : 'Lanjutkan Akun Trial ke Paket Berlangganan'
        }
        subtitle={`Seluruh data ${activeWorkspace.tenant.name} tetap aman. Pilih Bulanan, Tahunan (Gratis 2 Bulan), atau Lifetime 1x bayar.`}
        testId="trial-upgrade-gate-modal"
        maxWidthClass="max-w-3xl"
      >
        <div className="p-6 space-y-5">
          {trialStatus.isExpired && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" strokeWidth={1.75} />
              <div>
                <p className="font-bold">Akses Trial 7 Hari Selesai</p>
                <p className="mt-0.5 leading-relaxed">
                  Untuk membuka kembali kasir, stok, dan laporan Anda, pilih paket di bawah lalu hubungi {adminName} atau bayar langsung lewat QRIS DOKU.
                </p>
              </div>
            </div>
          )}

          {/* Billing Cycle Selector */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-bold text-stone-900">1. Pilih Siklus Pembayaran</span>
            <div className="inline-flex flex-wrap gap-1 p-1 bg-stone-100 border border-stone-200 rounded-lg">
              {([
                { id: 'MONTHLY', label: 'Bulanan' },
                { id: 'ANNUAL', label: 'Tahunan · Gratis 2 Bln' },
                { id: 'LIFETIME', label: 'Lifetime · 1x Bayar' },
              ] as const).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`trial-cycle-${item.id}`}
                  onClick={() => setBillingCycle(item.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                    billingCycle === item.id
                      ? 'bg-emerald-600 text-white'
                      : 'text-stone-700 hover:text-stone-900'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* 4 Core Plans */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {HYBRID_PLANS.map((plan) => {
              const active = selectedPlan === plan.code;
              const priceShown =
                billingCycle === 'LIFETIME'
                  ? plan.lifetimePrice
                  : billingCycle === 'ANNUAL'
                  ? plan.annualPrice
                  : plan.monthlyPrice;
              return (
                <button
                  key={plan.code}
                  type="button"
                  data-testid={`trial-plan-${plan.code}`}
                  onClick={() => setSelectedPlan(plan.code)}
                  className={`text-left p-3.5 rounded-xl border transition-colors flex flex-col justify-between gap-2 ${
                    active
                      ? 'bg-emerald-50 border-emerald-600 ring-1 ring-emerald-600'
                      : 'bg-white border-stone-200 hover:border-stone-300'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-stone-900">{plan.name}</span>
                      {active && <Check className="w-3.5 h-3.5 text-emerald-700" strokeWidth={2} />}
                    </div>
                    {plan.recommendedLifetime && billingCycle === 'LIFETIME' && (
                      <span className="inline-block mt-1 px-1.5 py-0.5 text-[10px] font-semibold bg-emerald-100 text-emerald-800 rounded">
                        Rekomendasi Lifetime
                      </span>
                    )}
                    <p className="font-mono text-sm font-bold tabular-nums text-emerald-800 mt-1.5">
                      {formatRupiah(priceShown)}
                      <span className="font-sans text-[10px] font-normal text-stone-500">
                        {billingCycle === 'LIFETIME'
                          ? ' 1x'
                          : billingCycle === 'ANNUAL'
                          ? '/thn'
                          : '/bln'}
                      </span>
                    </p>
                  </div>
                  <p className="text-[11px] text-stone-500 leading-snug">
                    Maks {plan.maxStaff} staf · {plan.maxBranches} cabang
                  </p>
                </button>
              );
            })}
          </div>

          {/* Key Add-ons Selector */}
          <div className="space-y-2">
            <p className="text-xs font-bold text-stone-900">
              2. Add-On Tambahan (Opsional)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-48 overflow-y-auto pr-1">
              {ADDON_DEFINITIONS.filter((a) => a.code !== 'ADDON_EXTRA_STAFF').map((addon) => {
                const included = pricing.includedAddOns.includes(addon.code);
                const checked = included || selectedAddOns.includes(addon.code);
                const isRecurringOnly = !addon.supportsLifetime;
                const unitPrice =
                  billingCycle === 'LIFETIME' && addon.supportsLifetime && addon.lifetimePrice
                    ? addon.lifetimePrice
                    : billingCycle === 'ANNUAL'
                    ? addon.annualPrice
                    : addon.code === 'ADDON_WA_FONNTE'
                    ? resolveWaFonnteMonthlyPrice(activeWorkspace.tenant.settings?.waFonnteQuotaTier)
                    : addon.monthlyPrice;

                return (
                  <label
                    key={addon.code}
                    className={`flex items-start justify-between gap-2 p-2.5 rounded-lg border text-xs cursor-pointer ${
                      included
                        ? 'bg-emerald-50/50 border-emerald-200 cursor-default'
                        : checked
                        ? 'bg-stone-50 border-stone-400'
                        : 'bg-white border-stone-200'
                    }`}
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={included}
                        onChange={() => toggleAddOn(addon.code)}
                        className="mt-0.5 rounded border-stone-300 text-emerald-600"
                      />
                      <div className="min-w-0">
                        <p className="font-semibold text-stone-900 truncate">{addon.shortLabel}</p>
                        {billingCycle === 'LIFETIME' && isRecurringOnly && (
                          <p className="text-[10px] text-amber-800 font-medium">
                            Wajib bulanan/tahunan (server/kuota aktif)
                          </p>
                        )}
                      </div>
                    </div>
                    <span className="font-mono text-[11px] font-semibold text-emerald-800 whitespace-nowrap">
                      {included
                        ? 'Termasuk'
                        : `${formatRupiah(unitPrice)}${
                            billingCycle === 'LIFETIME' && addon.supportsLifetime
                              ? ' 1x'
                              : billingCycle === 'ANNUAL' && !isRecurringOnly
                              ? '/thn'
                              : '/bln'
                          }`}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Summary */}
          <div className="p-4 rounded-xl bg-stone-50 border border-stone-200 space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-stone-600">
                Estimasi Total (sudah termasuk PPN PMK 131/2024)
              </span>
              <span className="font-mono text-base font-bold tabular-nums text-emerald-700">
                {formatRupiah(pricing.grandTotal)}
              </span>
            </div>
            {billingCycle === 'LIFETIME' && pricing.recurringOnlyAddOns.length > 0 && (
              <p className="text-[11px] text-stone-600">
                Biaya 1x bayar Lifetime ({formatRupiah(pricing.lifetimeBaseSubtotal)}) + bulan pertama add-on server ({formatRupiah(pricing.recurringAddOnsMonthly)}/bln).
              </p>
            )}
          </div>

          {!waHref && (
            <div className="p-3 rounded-lg bg-stone-100 border border-stone-200 text-[11px] text-stone-700 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-stone-500 shrink-0" strokeWidth={1.75} />
              <span>
                Nomor WhatsApp Admin belum diatur di Konsol Master. Anda dapat langsung melakukan pembayaran mandiri melalui QRIS DOKU pada tombol di sebelah kanan.
              </span>
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-stone-200">
            {!trialStatus.isExpired && (
              <button
                type="button"
                onClick={() => setContactModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-stone-600 hover:bg-stone-100 rounded-lg"
              >
                Lanjut Pakai Trial
              </button>
            )}
            {waHref && (
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="trial-contact-admin-wa-btn"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-lg"
              >
                <MessageCircle className="w-4 h-4" strokeWidth={1.75} />
                <span>Hubungi {adminName} via WhatsApp</span>
              </a>
            )}
            <button
              type="button"
              data-testid="trial-goto-billing-btn"
              onClick={() => {
                setContactModalOpen(false);
                navigate('/billing');
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
            >
              <CreditCard className="w-4 h-4" strokeWidth={1.75} />
              <span>Bayar Mandiri via QRIS DOKU</span>
            </button>
          </div>
        </div>
      </ModalShell>
    </>
  );
}
