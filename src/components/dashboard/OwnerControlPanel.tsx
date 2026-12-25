import React, { useMemo, useState } from 'react';
import Decimal from 'decimal.js';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Pencil,
  ShieldAlert,
  ShieldCheck,
  Target,
  TrendingDown,
} from 'lucide-react';
import { formatRupiah } from '../../lib/pos/checkout-service';
import {
  analyzeProductExpiryAndMargins,
  computeRevenueTargetProgress,
  detectCashierLeakageAlerts,
  type TargetPaceStatus,
} from '../../lib/analytics/owner-control-engine';
import type {
  AuditLog,
  CashierShift,
  Order,
  Product,
  SalesReturnRecord,
  Tenant,
} from '../../types/domain';

interface OwnerControlPanelProps {
  tenant: Tenant;
  orders: Order[];
  products: Product[];
  salesReturns?: SalesReturnRecord[];
  cashierShifts?: CashierShift[];
  auditLogs?: AuditLog[];
  onSaveRevenueTargets: (targets: {
    dailyRevenueTarget?: string;
    monthlyRevenueTarget?: string;
  }) => void;
  onNavigate: (path: string) => void;
}

function getPaceBadge(status: TargetPaceStatus): { label: string; className: string } {
  switch (status) {
    case 'TERCAPAI':
      return {
        label: 'Tercapai',
        className:
          'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
      };
    case 'SESUAI_TARGET':
      return {
        label: 'Sesuai Jalur',
        className:
          'bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700',
      };
    case 'PERLU_DORONGAN':
      return {
        label: 'Perlu Dorongan',
        className:
          'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800',
      };
    default:
      return {
        label: 'Belum Diatur',
        className:
          'bg-stone-50 dark:bg-stone-900 text-stone-500 dark:text-stone-400 border-stone-200 dark:border-stone-800',
      };
  }
}

export function OwnerControlPanel({
  tenant,
  orders,
  products,
  salesReturns,
  cashierShifts,
  auditLogs,
  onSaveRevenueTargets,
  onNavigate,
}: OwnerControlPanelProps) {
  const [editingTargets, setEditingTargets] = useState(false);
  const [dailyDraft, setDailyDraft] = useState<string>(() =>
    tenant.settings?.dailyRevenueTarget
      ? new Decimal(tenant.settings.dailyRevenueTarget).toFixed(0)
      : ''
  );
  const [monthlyDraft, setMonthlyDraft] = useState<string>(() =>
    tenant.settings?.monthlyRevenueTarget
      ? new Decimal(tenant.settings.monthlyRevenueTarget).toFixed(0)
      : ''
  );
  const [targetSavedFlash, setTargetSavedFlash] = useState(false);

  const targetProgress = useMemo(
    () =>
      computeRevenueTargetProgress({
        orders,
        dailyTarget: tenant.settings?.dailyRevenueTarget,
        monthlyTarget: tenant.settings?.monthlyRevenueTarget,
      }),
    [orders, tenant.settings?.dailyRevenueTarget, tenant.settings?.monthlyRevenueTarget]
  );

  const productHealth = useMemo(
    () =>
      analyzeProductExpiryAndMargins({
        products,
      }),
    [products]
  );

  const leakageAlerts = useMemo(
    () =>
      detectCashierLeakageAlerts({
        orders,
        salesReturns,
        cashierShifts,
        auditLogs,
      }),
    [orders, salesReturns, cashierShifts, auditLogs]
  );

  const handleOpenEditTargets = () => {
    setDailyDraft(
      tenant.settings?.dailyRevenueTarget && new Decimal(tenant.settings.dailyRevenueTarget).gt(0)
        ? new Decimal(tenant.settings.dailyRevenueTarget).toFixed(0)
        : ''
    );
    setMonthlyDraft(
      tenant.settings?.monthlyRevenueTarget &&
        new Decimal(tenant.settings.monthlyRevenueTarget).gt(0)
        ? new Decimal(tenant.settings.monthlyRevenueTarget).toFixed(0)
        : ''
    );
    setEditingTargets(true);
  };

  const handleSaveTargets = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNum = (val: string): string | undefined => {
      const digits = val.replace(/[^\d]/g, '');
      if (!digits) return undefined;
      const dec = new Decimal(digits);
      return dec.gt(0) ? dec.toFixed(4) : undefined;
    };
    onSaveRevenueTargets({
      dailyRevenueTarget: cleanNum(dailyDraft),
      monthlyRevenueTarget: cleanNum(monthlyDraft),
    });
    setEditingTargets(false);
    setTargetSavedFlash(true);
    window.setTimeout(() => setTargetSavedFlash(false), 3000);
  };

  const dailyBadge = getPaceBadge(targetProgress.daily.status);
  const monthlyBadge = getPaceBadge(targetProgress.monthly.status);

  return (
    <section
      data-testid="owner-control-panel"
      aria-label="Target Omzet dan Kendali Pemilik"
      className="space-y-4"
    >
      {/* 1. Target Omzet Harian & Bulanan */}
      <div
        data-testid="revenue-targets-card"
        className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-stone-100 dark:border-stone-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Target className="w-4 h-4 text-emerald-600 shrink-0" strokeWidth={1.75} />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                Target Omzet Harian &amp; Bulanan
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Progres otomatis dihitung dari transaksi lunas ({targetProgress.monthLabel}).
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {targetSavedFlash && (
              <span
                data-testid="revenue-target-saved-badge"
                className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400"
              >
                <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Tersimpan</span>
              </span>
            )}
            {!editingTargets && (
              <button
                type="button"
                data-testid="edit-revenue-targets-btn"
                onClick={handleOpenEditTargets}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-stone-700 dark:text-stone-200 bg-stone-50 dark:bg-stone-900 hover:bg-stone-100 dark:hover:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg transition-colors whitespace-nowrap"
              >
                <Pencil className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Atur Target</span>
              </button>
            )}
          </div>
        </div>

        {editingTargets && (
          <form
            onSubmit={handleSaveTargets}
            data-testid="revenue-targets-form"
            className="px-5 py-4 bg-stone-50/70 dark:bg-[#141312] border-b border-stone-200 dark:border-stone-800 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
          >
            <div>
              <label
                htmlFor="owner-daily-target-input"
                className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1"
              >
                Target Omzet Harian (Rp)
              </label>
              <input
                id="owner-daily-target-input"
                data-testid="owner-daily-target-input"
                type="number"
                inputMode="numeric"
                min={0}
                value={dailyDraft}
                onChange={(e) => setDailyDraft(e.target.value)}
                placeholder="Contoh: 1500000"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-[#1C1917] text-stone-900 dark:text-stone-100 border border-stone-300 dark:border-stone-700 rounded-lg focus:outline-none focus:border-emerald-600"
              />
            </div>
            <div>
              <label
                htmlFor="owner-monthly-target-input"
                className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1"
              >
                Target Omzet Bulanan (Rp)
              </label>
              <input
                id="owner-monthly-target-input"
                data-testid="owner-monthly-target-input"
                type="number"
                inputMode="numeric"
                min={0}
                value={monthlyDraft}
                onChange={(e) => setMonthlyDraft(e.target.value)}
                placeholder="Contoh: 45000000"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-[#1C1917] text-stone-900 dark:text-stone-100 border border-stone-300 dark:border-stone-700 rounded-lg focus:outline-none focus:border-emerald-600"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="submit"
                data-testid="save-revenue-targets-btn"
                className="flex-1 sm:flex-none px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap"
              >
                Simpan Target
              </button>
              <button
                type="button"
                onClick={() => setEditingTargets(false)}
                className="px-3 py-2 text-xs font-medium text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 rounded-lg"
              >
                Batal
              </button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-stone-200 dark:divide-stone-800">
          {/* Daily Progress */}
          <div className="p-5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                Target Harian ({targetProgress.anchorDateYmd})
              </span>
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${dailyBadge.className}`}
              >
                {dailyBadge.label}
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <p
                data-testid="daily-target-achieved"
                className="text-lg font-bold font-mono tabular-nums text-stone-900 dark:text-stone-100"
              >
                {formatRupiah(targetProgress.daily.achieved)}
              </p>
              <span className="text-xs font-mono tabular-nums text-stone-500 dark:text-stone-400">
                {targetProgress.daily.status === 'BELUM_DIATUR'
                  ? 'Target belum diisi'
                  : `dari ${formatRupiah(targetProgress.daily.target)} (${targetProgress.daily.progressPct}%)`}
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-stone-100 dark:bg-stone-800 overflow-hidden">
              <div
                data-testid="daily-target-bar"
                className={`h-full rounded-full transition-all duration-200 ${
                  targetProgress.daily.status === 'TERCAPAI'
                    ? 'bg-emerald-600'
                    : targetProgress.daily.status === 'PERLU_DORONGAN'
                    ? 'bg-amber-500'
                    : 'bg-emerald-500'
                }`}
                style={{ width: `${targetProgress.daily.clampedBarPct}%` }}
              />
            </div>
            <p className="text-[11px] text-stone-500 dark:text-stone-400 font-mono tabular-nums">
              {targetProgress.daily.status === 'BELUM_DIATUR'
                ? `${targetProgress.daily.orderCount} nota hari ini · Klik Atur Target untuk memantau pencapaian`
                : new Decimal(targetProgress.daily.remaining).gt(0)
                ? `Kurang ${formatRupiah(targetProgress.daily.remaining)} lagi dari target harian`
                : `Target harian terlampaui (${targetProgress.daily.orderCount} nota lunas)`}
            </p>
          </div>

          {/* Monthly Progress */}
          <div className="p-5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                Target Bulanan ({targetProgress.monthLabel})
              </span>
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${monthlyBadge.className}`}
              >
                {monthlyBadge.label}
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <p
                data-testid="monthly-target-achieved"
                className="text-lg font-bold font-mono tabular-nums text-stone-900 dark:text-stone-100"
              >
                {formatRupiah(targetProgress.monthly.achieved)}
              </p>
              <span className="text-xs font-mono tabular-nums text-stone-500 dark:text-stone-400">
                {targetProgress.monthly.status === 'BELUM_DIATUR'
                  ? 'Target belum diisi'
                  : `dari ${formatRupiah(targetProgress.monthly.target)} (${targetProgress.monthly.progressPct}%)`}
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-stone-100 dark:bg-stone-800 overflow-hidden">
              <div
                data-testid="monthly-target-bar"
                className={`h-full rounded-full transition-all duration-200 ${
                  targetProgress.monthly.status === 'TERCAPAI'
                    ? 'bg-emerald-600'
                    : targetProgress.monthly.status === 'PERLU_DORONGAN'
                    ? 'bg-amber-500'
                    : 'bg-emerald-500'
                }`}
                style={{ width: `${targetProgress.monthly.clampedBarPct}%` }}
              />
            </div>
            <p className="text-[11px] text-stone-500 dark:text-stone-400 font-mono tabular-nums">
              {targetProgress.monthly.status === 'BELUM_DIATUR'
                ? `${targetProgress.monthly.orderCount} nota bulan ini · Atur target bulanan untuk pantau laju omzet`
                : new Decimal(targetProgress.monthly.remaining).gt(0)
                ? `Sisa ${formatRupiah(targetProgress.monthly.remaining)} · Laju waktu bulan ini ${targetProgress.monthly.expectedPacePct ?? 0}%`
                : `Target bulanan tercapai (${targetProgress.monthly.orderCount} nota lunas)`}
            </p>
          </div>
        </div>
      </div>

      {/* 2. Stok Kedaluwarsa Mendekat & Margin Produk Terendah */}
      <div
        data-testid="expiry-margin-card"
        className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-xl grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-stone-200 dark:divide-stone-800"
      >
        {/* Left: Approaching Expiry */}
        <div className="p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <CalendarClock className="w-4 h-4 text-amber-600 shrink-0" strokeWidth={1.75} />
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                  Barang Kedaluwarsa Mendekat (≤ 30 Hari)
                </h3>
                <p className="text-[11px] text-stone-500 dark:text-stone-400">
                  Deteksi otomatis stok mendekati atau melewati tanggal kedaluwarsa.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/catalog')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap"
            >
              <span>Katalog</span>
              <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>
          </div>

          {productHealth.expiringItems.length === 0 ? (
            <div className="rounded-lg bg-stone-50 dark:bg-[#141312] border border-stone-200 dark:border-stone-800 p-3.5 text-xs text-stone-600 dark:text-stone-400 space-y-1">
              <p className="font-medium text-stone-800 dark:text-stone-200">
                {productHealth.trackedExpiryProductCount > 0
                  ? `Semua ${productHealth.trackedExpiryProductCount} produk bertanggal aman (> 30 hari).`
                  : 'Belum ada stok mendekati kedaluwarsa.'}
              </p>
              <p className="leading-relaxed">
                Anda bisa mengisi kolom Tanggal Kedaluwarsa (opsional) saat menambah atau mengubah barang di Katalog.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-600 dark:text-stone-400">
                <span>
                  {productHealth.expiredCount > 0
                    ? `${productHealth.expiredCount} lewat tanggal · `
                    : ''}
                  {productHealth.critical7dCount} kritis (≤ 7 hr) · {productHealth.warning30dCount} waspada
                </span>
                <span className="font-mono font-semibold tabular-nums text-amber-800 dark:text-amber-300">
                  Risiko {formatRupiah(productHealth.totalExpiryValueAtRisk)}
                </span>
              </div>
              <div className="divide-y divide-stone-100 dark:divide-stone-800 border border-stone-200 dark:border-stone-800 rounded-lg overflow-hidden">
                {productHealth.expiringItems.slice(0, 4).map((item) => (
                  <div
                    key={item.productId}
                    className="px-3 py-2 flex items-center justify-between gap-2 bg-white dark:bg-[#141312]"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate">
                        {item.name}
                      </p>
                      <p className="text-[11px] text-stone-500 dark:text-stone-400 font-mono tabular-nums">
                        Exp {item.expiryDate} · Stok {Number(item.stockQty)} {item.unit}
                      </p>
                    </div>
                    <span
                      className={`text-[11px] font-mono font-semibold tabular-nums px-2 py-0.5 rounded border whitespace-nowrap ${
                        item.severity === 'EXPIRED'
                          ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                          : item.severity === 'CRITICAL_7D'
                          ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                          : 'bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                      }`}
                    >
                      {item.daysRemaining < 0
                        ? `Lewat ${Math.abs(item.daysRemaining)} hr`
                        : item.daysRemaining === 0
                        ? 'Hari ini'
                        : `${item.daysRemaining} hr lagi`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right: Lowest Margin Products */}
        <div className="p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <TrendingDown className="w-4 h-4 text-rose-600 shrink-0" strokeWidth={1.75} />
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                  Margin Produk Terendah (&lt; 15% atau Rugi)
                </h3>
                <p className="text-[11px] text-stone-500 dark:text-stone-400">
                  Bantu tinjau harga jual produk yang labanya terlalu tipis dibanding HPP.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/catalog')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap"
            >
              <span>Tinjau Harga</span>
              <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>
          </div>

          {productHealth.lowMarginItems.length === 0 ? (
            <div className="rounded-lg bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 p-3.5 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" strokeWidth={1.75} />
              <span>
                Seluruh produk aktif memiliki margin kotor minimal 15%. Tidak ada barang dijual di bawah harga modal.
              </span>
            </div>
          ) : (
            <div className="divide-y divide-stone-100 dark:divide-stone-800 border border-stone-200 dark:border-stone-800 rounded-lg overflow-hidden">
              {productHealth.lowMarginItems.slice(0, 4).map((item) => (
                <div
                  key={item.productId}
                  className="px-3 py-2 flex items-center justify-between gap-2 bg-white dark:bg-[#141312]"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate">
                      {item.name}
                    </p>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400 font-mono tabular-nums">
                      Jual {formatRupiah(item.sellingPrice)} · HPP {formatRupiah(item.costPriceAvg)}
                    </p>
                  </div>
                  <span
                    className={`text-[11px] font-mono font-bold tabular-nums px-2 py-0.5 rounded border whitespace-nowrap ${
                      item.severity === 'RUGI'
                        ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                        : 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                    }`}
                  >
                    {item.severity === 'RUGI' ? `Rugi (${item.marginPct}%)` : `${item.marginPct}%`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 3. Peringatan Kebocoran Kasir (Diskon, Retur & Selisih Kas) */}
      <div
        data-testid="cashier-leakage-card"
        className={`rounded-xl border p-5 space-y-3 ${
          leakageAlerts.length > 0
            ? 'bg-rose-50/70 dark:bg-rose-950/25 border-rose-200 dark:border-rose-800/70'
            : 'bg-white dark:bg-[#1C1917] border-stone-200 dark:border-stone-800'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {leakageAlerts.length > 0 ? (
              <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" strokeWidth={1.75} />
            ) : (
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" strokeWidth={1.75} />
            )}
            <div>
              <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                Pantauan Kebocoran Kasir (Diskon, Retur &amp; Selisih Kas)
              </h3>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Pemeriksaan otomatis terhadap diskon ≥ 20%, lonjakan retur/batal 7 hari, dan selisih laci minus.
              </p>
            </div>
          </div>
          {leakageAlerts.length === 0 && (
            <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              Terpantau Wajar
            </span>
          )}
        </div>

        {leakageAlerts.length === 0 ? (
          <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
            Tidak ditemukan transaksi dengan diskon manual berlebih, lonjakan retur/pembatalan, atau selisih kas laci minus.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {leakageAlerts.map((al) => (
              <div
                key={al.id}
                className="bg-white dark:bg-[#141312] border border-rose-200 dark:border-rose-800/70 rounded-lg p-3.5 flex flex-col justify-between gap-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-xs font-bold text-rose-900 dark:text-rose-300 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" strokeWidth={1.75} />
                      <span>{al.title}</span>
                    </p>
                    <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                      {al.detail}
                    </p>
                  </div>
                  <span className="text-xs font-mono font-bold tabular-nums text-rose-700 dark:text-rose-300 shrink-0">
                    {al.metricValue}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate(al.actionRoute)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-rose-800 dark:text-rose-300 hover:underline w-fit"
                >
                  <span>{al.actionLabel}</span>
                  <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
