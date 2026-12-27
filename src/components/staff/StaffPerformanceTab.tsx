import React, { useMemo, useState } from 'react';
import { Award, Ban, Percent, Receipt, TrendingUp, Users } from 'lucide-react';
import { computeStaffPerformance } from '../../lib/analytics/staff-performance-engine';
import { formatRupiah } from '../../lib/pos/checkout-service';
import type { ActivityLogEntry, Order, StaffAccount } from '../../types/domain';

interface StaffPerformanceTabProps {
  orders: Order[];
  staffAccounts: StaffAccount[];
  activityLogs: ActivityLogEntry[];
  ownerEmail?: string;
  ownerName?: string;
  onOpenAddStaff: () => void;
}

const DATE_RANGE_OPTIONS: Array<{ value: number | 'ALL'; label: string }> = [
  { value: 7, label: '7 Hari Terakhir' },
  { value: 30, label: '30 Hari Terakhir' },
  { value: 90, label: '90 Hari Terakhir' },
  { value: 'ALL', label: 'Semua Waktu' },
];

export function StaffPerformanceTab({
  orders,
  staffAccounts,
  activityLogs,
  ownerEmail,
  ownerName,
  onOpenAddStaff,
}: StaffPerformanceTabProps) {
  const [dateRangeDays, setDateRangeDays] = useState<number | 'ALL'>(30);
  const [commissionRateInput, setCommissionRateInput] = useState<string>('2');

  const commissionRatePct = useMemo(() => {
    const parsed = Number(commissionRateInput.replace(',', '.'));
    if (!Number.isFinite(parsed)) return 0;
    return Math.max(0, Math.min(50, parsed));
  }, [commissionRateInput]);

  const summary = useMemo(
    () =>
      computeStaffPerformance({
        orders,
        staffAccounts,
        activityLogs,
        ownerEmail,
        ownerName,
        commissionRatePct,
        dateRangeDays,
      }),
    [orders, staffAccounts, activityLogs, ownerEmail, ownerName, commissionRatePct, dateRangeDays]
  );

  return (
    <section
      data-testid="staff-performance-panel"
      className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden"
    >
      {/* Header & Controls */}
      <div className="px-5 py-4 border-b border-stone-200 dark:border-stone-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-bold text-stone-900 dark:text-stone-100">
            Rekap Performa Penjualan &amp; Estimasi Komisi Pegawai
          </h2>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 max-w-[65ch] leading-relaxed">
            Pantau jumlah nota, total penjualan, rata-rata belanja, pembatalan (void), dan estimasi komisi tiap kasir atau staf.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-1.5 bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-lg px-2.5 py-1.5 min-h-[40px]">
            <Percent className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" strokeWidth={1.75} />
            <label
              htmlFor="staff-commission-rate-input"
              className="text-xs font-medium text-stone-600 dark:text-stone-300 whitespace-nowrap"
            >
              Komisi Default:
            </label>
            <input
              id="staff-commission-rate-input"
              data-testid="staff-commission-rate-input"
              type="number"
              min={0}
              max={50}
              step={0.5}
              value={commissionRateInput}
              onChange={(e) => setCommissionRateInput(e.target.value)}
              className="w-16 px-2 py-1 text-xs font-mono tabular-nums font-semibold text-stone-900 dark:text-stone-100 bg-white dark:bg-stone-900 border border-stone-300 dark:border-stone-700 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
            <span className="text-xs font-semibold text-stone-500 dark:text-stone-400">%</span>
          </div>

          <select
            aria-label="Rentang waktu performa pegawai"
            data-testid="staff-performance-range-select"
            value={String(dateRangeDays)}
            onChange={(e) =>
              setDateRangeDays(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))
            }
            className="min-h-[40px] px-3 py-1.5 text-xs font-medium text-stone-800 dark:text-stone-200 bg-white dark:bg-stone-950 border border-stone-300 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
          >
            {DATE_RANGE_OPTIONS.map((opt) => (
              <option key={String(opt.value)} value={String(opt.value)}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-stone-200 dark:divide-stone-800 border-b border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-950/60">
        <div className="px-5 py-3.5">
          <div className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400">
            <TrendingUp className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" strokeWidth={1.75} />
            <span>Total Omzet Lunas</span>
          </div>
          <p
            data-testid="staff-perf-total-sales"
            className="text-lg font-bold font-mono tabular-nums text-stone-900 dark:text-stone-100 mt-1"
          >
            {formatRupiah(summary.totalGrossSales)}
          </p>
          <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5 tabular-nums">
            {summary.totalPaidOrders} transaksi lunas
          </p>
        </div>

        <div className="px-5 py-3.5">
          <div className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400">
            <Award className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" strokeWidth={1.75} />
            <span>Kontributor Tertinggi</span>
          </div>
          <p className="text-base font-bold text-stone-900 dark:text-stone-100 mt-1 truncate">
            {summary.topPerformerName ?? 'Belum ada transaksi'}
          </p>
          <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
            Berdasarkan omzet lunas periode ini
          </p>
        </div>

        <div className="px-5 py-3.5">
          <div className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400">
            <Receipt className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" strokeWidth={1.75} />
            <span>Estimasi Total Komisi</span>
          </div>
          <p
            data-testid="staff-perf-total-commission"
            className="text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1"
          >
            {formatRupiah(summary.totalEstimatedCommission)}
          </p>
          <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5 tabular-nums">
            Tarif default {summary.commissionRatePct}% dari omzet
          </p>
        </div>

        <div className="px-5 py-3.5">
          <div className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400">
            <Ban className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" strokeWidth={1.75} />
            <span>Total Nota Dibatalkan</span>
          </div>
          <p className="text-lg font-bold font-mono tabular-nums text-stone-900 dark:text-stone-100 mt-1">
            {summary.totalVoidCount}
          </p>
          <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
            Pantau pembatalan nota secara rutin
          </p>
        </div>
      </div>

      {/* Responsive Table / Mobile Cards */}
      {summary.rows.length === 0 ? (
        <div className="px-6 py-10 text-center">
          <Users className="w-8 h-8 text-stone-400 mx-auto mb-2" strokeWidth={1.75} />
          <p className="text-sm font-semibold text-stone-900 dark:text-stone-100">
            Belum ada data performa pada periode ini
          </p>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-1 max-w-md mx-auto">
            Tambahkan akun pegawai atau selesaikan transaksi kasir agar rekap penjualan dan estimasi komisi muncul otomatis.
          </p>
          <button
            type="button"
            onClick={onOpenAddStaff}
            className="mt-4 inline-flex items-center justify-center px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg min-h-[40px]"
          >
            Tambah Akun Pegawai
          </button>
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-stone-200 dark:border-stone-800 bg-stone-50/50 dark:bg-stone-950/40 text-[11px] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">
                  <th className="py-3 px-5">Nama &amp; Peran</th>
                  <th className="py-3 px-4 text-right">Nota Lunas</th>
                  <th className="py-3 px-4 text-right">Total Omzet</th>
                  <th className="py-3 px-4 text-right">Rata-Rata Nota</th>
                  <th className="py-3 px-4 text-right">Diskon Diberikan</th>
                  <th className="py-3 px-4 text-right">Batal (Void)</th>
                  <th className="py-3 px-5 text-right">Estimasi Komisi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200 dark:divide-stone-800 text-xs">
                {summary.rows.map((row) => (
                  <tr
                    key={row.actorKey}
                    className="hover:bg-stone-50/80 dark:hover:bg-stone-800/40 transition-colors"
                  >
                    <td className="py-3.5 px-5">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-stone-900 dark:text-stone-100">
                          {row.actorName}
                        </span>
                        {!row.isActive && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-stone-200 dark:bg-stone-800 text-stone-600 dark:text-stone-400">
                            Nonaktif
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5 flex items-center gap-2">
                        <span>{row.roleLabel}</span>
                        {row.salesSharePct > 0 && (
                          <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                            · {row.salesSharePct}% porsi omzet
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-stone-900 dark:text-stone-100">
                      {row.paidOrderCount}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-stone-900 dark:text-stone-100">
                      {formatRupiah(row.grossSales)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-stone-700 dark:text-stone-300">
                      {formatRupiah(row.avgBasket)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-stone-600 dark:text-stone-400">
                      {formatRupiah(row.discountGiven)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                      <span
                        className={
                          row.voidCount > 0
                            ? 'font-semibold text-amber-700 dark:text-amber-400'
                            : 'text-stone-500 dark:text-stone-400'
                        }
                      >
                        {row.voidCount}
                      </span>
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <p className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                        {formatRupiah(row.estimatedCommission)}
                      </p>
                      <p className="text-[10px] text-stone-500 dark:text-stone-400">
                        {row.usesExplicitCommission ? 'Komisi layanan khusus' : `Tarif ${summary.commissionRatePct}%`}
                      </p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Stacked Cards */}
          <div className="md:hidden divide-y divide-stone-200 dark:divide-stone-800">
            {summary.rows.map((row) => (
              <div key={row.actorKey} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                      {row.actorName}
                    </p>
                    <p className="text-xs text-stone-500 dark:text-stone-400">
                      {row.roleLabel} · {row.salesSharePct}% porsi
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-bold font-mono tabular-nums text-stone-900 dark:text-stone-100">
                      {formatRupiah(row.grossSales)}
                    </p>
                    <p className="text-[11px] font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      Komisi {formatRupiah(row.estimatedCommission)}
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-stone-100 dark:border-stone-800 text-[11px]">
                  <div>
                    <span className="text-stone-500 dark:text-stone-400 block">Nota Lunas</span>
                    <span className="font-mono tabular-nums font-semibold text-stone-900 dark:text-stone-100">
                      {row.paidOrderCount}
                    </span>
                  </div>
                  <div>
                    <span className="text-stone-500 dark:text-stone-400 block">Rata-Rata</span>
                    <span className="font-mono tabular-nums font-semibold text-stone-900 dark:text-stone-100">
                      {formatRupiah(row.avgBasket)}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-stone-500 dark:text-stone-400 block">Void / Diskon</span>
                    <span className="font-mono tabular-nums font-semibold text-stone-900 dark:text-stone-100">
                      {row.voidCount}x
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
