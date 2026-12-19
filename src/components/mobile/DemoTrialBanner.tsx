import React from 'react';
import { ArrowRight, Clock, Lock, LogOut, ShoppingBag } from 'lucide-react';
import {
  buildUpgradeFromTrialUrl,
  type DemoTrialEvaluation,
} from '../../lib/platform/app-experience';
import type { AddOnModuleCode, BusinessVertical, SubscriptionPlanCode } from '../../types/domain';

interface DemoTrialBannerProps {
  evaluation: DemoTrialEvaluation;
  vertical?: BusinessVertical;
  plan?: SubscriptionPlanCode;
  addOns?: AddOnModuleCode[];
  waTier?: string;
  onUpgrade: (url: string) => void;
}

export function DemoTrialBanner({
  evaluation,
  vertical,
  plan,
  addOns,
  waTier,
  onUpgrade,
}: DemoTrialBannerProps) {
  if (!evaluation.hasExpiry || evaluation.isExpired) return null;
  const urgent = evaluation.urgency === 'ending_soon';

  return (
    <div
      data-testid="demo-trial-banner"
      className={`mb-4 flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs ${
        urgent
          ? 'border-amber-200 bg-amber-50 text-amber-900'
          : 'border-emerald-200 bg-emerald-50 text-emerald-900'
      }`}
    >
      <div className="flex min-w-0 items-center gap-2">
        <Clock
          className={`h-4 w-4 shrink-0 ${urgent ? 'text-amber-700' : 'text-emerald-700'}`}
          strokeWidth={1.75}
        />
        <div className="min-w-0 leading-tight">
          <span className="block font-semibold tabular-nums sm:inline">
            {evaluation.shortLabel}
          </span>
          {evaluation.expiresAtLabel ? (
            <span className="block text-[11px] opacity-85 sm:inline sm:text-xs sm:opacity-100">
              <span className="hidden sm:inline"> · </span>s.d. {evaluation.expiresAtLabel}
            </span>
          ) : null}
        </div>
      </div>
      <button
        type="button"
        data-testid="demo-trial-upgrade-btn"
        onClick={() =>
          onUpgrade(
            buildUpgradeFromTrialUrl({
              vertical,
              plan,
              addOns,
              waTier,
              reason: 'upgrade',
            }),
          )
        }
        className={`ka-press inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
          urgent
            ? 'bg-amber-700 text-white hover:bg-amber-800'
            : 'bg-emerald-600 text-white hover:bg-emerald-700'
        }`}
      >
        <span>Beli Paket</span>
        <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
      </button>
    </div>
  );
}

interface TrialExpiredPaywallProps {
  evaluation: DemoTrialEvaluation;
  businessName?: string;
  vertical?: BusinessVertical;
  plan?: SubscriptionPlanCode;
  addOns?: AddOnModuleCode[];
  waTier?: string;
  onBuyPlan: (url: string) => void;
  onLogout: () => void;
}

export function TrialExpiredPaywall({
  evaluation,
  businessName,
  vertical,
  plan,
  addOns,
  waTier,
  onBuyPlan,
  onLogout,
}: TrialExpiredPaywallProps) {
  return (
    <div
      data-testid="trial-expired-paywall"
      className="mx-auto my-6 max-w-md rounded-2xl border border-stone-200 bg-white p-6 text-center sm:my-12 sm:p-8"
    >
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-200 bg-amber-50 text-amber-700">
        <Lock className="h-7 w-7" strokeWidth={1.75} />
      </div>

      <h2 className="mt-5 text-xl font-bold tracking-[-0.02em] text-stone-900">
        Masa Percobaan 7 Hari Berakhir
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-stone-600">
        Akses demo{' '}
        {businessName ? <strong className="text-stone-900">{businessName}</strong> : 'usaha Anda'}{' '}
        telah selesai{evaluation.expiresAtLabel ? ` pada ${evaluation.expiresAtLabel}` : ''}. Pilih
        paket langganan untuk lanjut menggunakan aplikasi dengan data usaha asli.
      </p>

      <div className="mt-6 rounded-xl border border-stone-200 bg-stone-50 p-4 text-left text-xs text-stone-700 space-y-1.5">
        <p className="font-semibold text-stone-900">Yang Anda dapat setelah membeli paket:</p>
        <p>· Kasir POS penuh tanpa batas waktu dan tanpa label demo</p>
        <p>· Sinkronisasi cloud otomatis, cetak struk &amp; QRIS Dinamis</p>
        <p>· Laporan keuangan, stok &amp; kepatuhan pajak UMKM</p>
      </div>

      <div className="mt-6 flex flex-col gap-2.5">
        <button
          type="button"
          data-testid="trial-expired-buy-btn"
          onClick={() =>
            onBuyPlan(
              buildUpgradeFromTrialUrl({
                vertical,
                plan,
                addOns,
                waTier,
                reason: 'expired',
              }),
            )
          }
          className="ka-press flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          <ShoppingBag className="h-4 w-4" strokeWidth={1.75} />
          <span>Pilih &amp; Beli Paket Langganan</span>
        </button>

        <button
          type="button"
          data-testid="trial-expired-logout-btn"
          onClick={onLogout}
          className="ka-press flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-stone-200 bg-white px-4 text-xs font-semibold text-stone-700 hover:bg-stone-50"
        >
          <LogOut className="h-4 w-4" strokeWidth={1.75} />
          <span>Keluar dari Akun Demo</span>
        </button>
      </div>
    </div>
  );
}
