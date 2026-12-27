import React, { useMemo } from 'react';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Building2,
  CalendarClock,
  CheckCircle2,
  ShieldAlert,
  Wallet,
} from 'lucide-react';
import {
  computeCashflowRadar,
  computeMultiBranchComparison,
} from '../../lib/analytics/cashflow-radar-engine';
import { formatRupiah } from '../../lib/pos/checkout-service';
import type { TenantWorkspaceData } from '../../types/domain';

interface OwnerCashflowRadarCardProps {
  workspace: TenantWorkspaceData;
  currentCashAndBank: string;
  onNavigate: (path: string) => void;
}

export function OwnerCashflowRadarCard({
  workspace,
  currentCashAndBank,
  onNavigate,
}: OwnerCashflowRadarCardProps) {
  const radar = useMemo(
    () => computeCashflowRadar(workspace, currentCashAndBank),
    [workspace, currentCashAndBank]
  );

  const branchRows = useMemo(
    () => computeMultiBranchComparison(workspace),
    [workspace]
  );

  const healthMeta =
    radar.healthStatus === 'SEHAT'
      ? {
          label: 'Kas Sehat',
          cls: 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800',
        }
      : radar.healthStatus === 'PANTAU'
      ? {
          label: 'Perlu Pantau',
          cls: 'text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800',
        }
      : {
          label: 'Waspada Arus Kas',
          cls: 'text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800',
        };

  return (
    <section
      data-testid="owner-cashflow-radar-card"
      aria-label="Radar Arus Kas dan Jatuh Tempo"
      className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-xl p-5 space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Wallet className="w-4 h-4" strokeWidth={1.75} />
          </div>
          <div>
            <h2 className="text-sm font-bold text-stone-900 dark:text-stone-50">
              Radar Kas &amp; Tagihan Jatuh Tempo
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
              Ringkasan posisi kas, piutang pelanggan, dan kewajiban tempo usaha Anda.
            </p>
          </div>
        </div>
        <span
          data-testid="cashflow-radar-health-badge"
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold border rounded-md ${healthMeta.cls}`}
        >
          {radar.healthStatus === 'SEHAT' ? (
            <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />
          ) : (
            <ShieldAlert className="w-3.5 h-3.5" strokeWidth={1.75} />
          )}
          <span>{healthMeta.label}</span>
        </span>
      </div>

      {/* 4-column responsive KPI grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-lg bg-stone-50 dark:bg-[#141312] border border-stone-200 dark:border-stone-800">
          <p className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
            Saldo Kas &amp; Bank
          </p>
          <p className="text-base font-bold font-mono tabular-nums text-stone-900 dark:text-stone-50 mt-1">
            {formatRupiah(radar.currentCashAndBank)}
          </p>
          <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
            Siap dipakai operasional
          </p>
        </div>

        <div className="p-3.5 rounded-lg bg-stone-50 dark:bg-[#141312] border border-stone-200 dark:border-stone-800">
          <p className="text-[11px] font-medium text-stone-500 dark:text-stone-400 flex items-center gap-1">
            <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600" strokeWidth={1.75} />
            <span>Piutang Belum Masuk</span>
          </p>
          <p className="text-base font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
            {formatRupiah(radar.totalReceivables)}
          </p>
          <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5 tabular-nums">
            {radar.receivablesCount} tagihan / kasbon aktif
          </p>
        </div>

        <div className="p-3.5 rounded-lg bg-stone-50 dark:bg-[#141312] border border-stone-200 dark:border-stone-800">
          <p className="text-[11px] font-medium text-stone-500 dark:text-stone-400 flex items-center gap-1">
            <ArrowUpRight className="w-3.5 h-3.5 text-rose-600" strokeWidth={1.75} />
            <span>Hutang Supplier Tempo</span>
          </p>
          <p
            className={`text-base font-bold font-mono tabular-nums mt-1 ${
              radar.overduePayablesCount > 0
                ? 'text-rose-700 dark:text-rose-400'
                : 'text-stone-900 dark:text-stone-50'
            }`}
          >
            {formatRupiah(radar.totalSupplierPayables)}
          </p>
          <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5 tabular-nums">
            {radar.overduePayablesCount > 0
              ? `${radar.overduePayablesCount} lewat jatuh tempo`
              : `${radar.payablesCount} nota tempo aktif`}
          </p>
        </div>

        <div className="p-3.5 rounded-lg bg-stone-50 dark:bg-[#141312] border border-stone-200 dark:border-stone-800">
          <p className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
            Proyeksi Kas Bersih
          </p>
          <p className="text-base font-bold font-mono tabular-nums text-stone-900 dark:text-stone-50 mt-1">
            {formatRupiah(radar.projectedNetCash)}
          </p>
          <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
            Kas + piutang − hutang
          </p>
        </div>
      </div>

      {/* Actionable Urgent Due-Date & Receivables List */}
      {radar.urgentItems.length > 0 ? (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-stone-700 dark:text-stone-300 flex items-center gap-1.5">
            <CalendarClock className="w-3.5 h-3.5 text-stone-500" strokeWidth={1.75} />
            <span>Perlu Tindak Lanjut Terdekat</span>
          </p>
          <div className="divide-y divide-stone-100 dark:divide-stone-800 border border-stone-200 dark:border-stone-800 rounded-lg overflow-hidden">
            {radar.urgentItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.targetPath)}
                className="w-full min-h-[48px] px-3.5 py-2.5 bg-white dark:bg-[#141312] hover:bg-stone-50 dark:hover:bg-stone-900 flex items-center justify-between gap-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-600"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded ${
                        item.urgency === 'OVERDUE'
                          ? 'bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300'
                          : item.urgency === 'DUE_SOON'
                          ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300'
                          : item.direction === 'INFLOW'
                          ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                          : 'bg-stone-200 dark:bg-stone-800 text-stone-700 dark:text-stone-300'
                      }`}
                    >
                      {item.urgency === 'OVERDUE'
                        ? 'Lewat Tempo'
                        : item.urgency === 'DUE_SOON'
                        ? 'Segera'
                        : item.direction === 'INFLOW'
                        ? 'Masuk'
                        : 'Keluar'}
                    </span>
                    <p className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate">
                      {item.title}
                    </p>
                  </div>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate mt-0.5">
                    {item.subtitle}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`text-xs font-mono tabular-nums font-bold ${
                      item.direction === 'INFLOW'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {item.direction === 'INFLOW' ? '+' : '-'}
                    {formatRupiah(item.amount)}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-stone-400" strokeWidth={1.75} />
                </div>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="px-3.5 py-3 rounded-lg bg-stone-50 dark:bg-[#141312] border border-stone-200 dark:border-stone-800 text-xs text-stone-600 dark:text-stone-400 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" strokeWidth={1.75} />
          <span>Tidak ada hutang tempo supplier atau tagihan jatuh tempo yang tertunggak saat ini.</span>
        </div>
      )}

      {/* Multi-Branch Comparison (ONLY shown when business has > 1 branch) */}
      {branchRows.length > 1 && (
        <div
          data-testid="multi-branch-comparison-section"
          className="pt-4 border-t border-stone-100 dark:border-stone-800 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-stone-800 dark:text-stone-200 flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-emerald-600" strokeWidth={1.75} />
              <span>Perbandingan Omzet Antar Cabang ({branchRows.length} Lokasi)</span>
            </p>
            <button
              type="button"
              onClick={() => onNavigate('/reports/sales')}
              className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
            >
              Lihat Laporan
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {branchRows.map((row) => (
              <div
                key={row.branchId}
                className="p-3 rounded-lg bg-stone-50 dark:bg-[#141312] border border-stone-200 dark:border-stone-800 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate">
                    {row.branchName}
                  </p>
                  <span className="text-[11px] font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                    {row.revenueSharePct}%
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-stone-200 dark:bg-stone-800 overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 rounded-full"
                    style={{ width: `${Math.min(100, Math.max(4, row.revenueSharePct))}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-stone-500 dark:text-stone-400 font-mono tabular-nums">
                  <span>{row.paidOrderCount} nota lunas</span>
                  <span className="font-semibold text-stone-800 dark:text-stone-200">
                    {formatRupiah(row.grossRevenue)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
