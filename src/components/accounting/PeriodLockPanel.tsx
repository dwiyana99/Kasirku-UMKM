import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Lock, Unlock } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  evaluateMonthlyClosingReadiness,
  extractMonthKey,
  formatMonthKeyIndo,
} from '../../lib/accounting/period-lock-engine';
import { formatRupiah } from '../../lib/pos/checkout-service';

interface PeriodLockPanelProps {
  onNotify: (msg: string) => void;
}

export function PeriodLockPanel({ onNotify }: PeriodLockPanelProps) {
  const { activeWorkspace, lockAccountingPeriod, unlockAccountingPeriod } = useApp();

  const [selectedMonth, setSelectedMonth] = useState<string>(() =>
    extractMonthKey(new Date().toISOString())
  );
  const [closingNote, setClosingNote] = useState('');

  const closedPeriods = activeWorkspace.closedAccountingPeriods ?? [];

  const readiness = useMemo(
    () =>
      evaluateMonthlyClosingReadiness({
        monthKey: selectedMonth,
        orders: activeWorkspace.orders,
        expenses: activeWorkspace.expenses,
        cashierShifts: activeWorkspace.cashierShifts ?? [],
        recurringExpenses: activeWorkspace.recurringExpenses ?? [],
        closedPeriods,
      }),
    [
      selectedMonth,
      activeWorkspace.orders,
      activeWorkspace.expenses,
      activeWorkspace.cashierShifts,
      activeWorkspace.recurringExpenses,
      closedPeriods,
    ]
  );

  const handleLock = () => {
    const res = lockAccountingPeriod(selectedMonth, closingNote.trim() || undefined);
    if (res.ok) {
      setClosingNote('');
      onNotify(
        `Periode ${formatMonthKeyIndo(selectedMonth)} berhasil dikunci. Data transaksi bulan tersebut kini terlindungi.`
      );
    } else {
      onNotify(res.error || 'Periode tidak dapat dikunci.');
    }
  };

  return (
    <section
      data-testid="period-lock-panel"
      aria-label="Kunci Periode Akuntansi Bulanan"
      className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden"
    >
      <div className="p-4 sm:px-5 border-b border-stone-200 dark:border-stone-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Lock className="w-4 h-4 text-emerald-700 dark:text-emerald-400" strokeWidth={1.75} />
          <div>
            <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
              Tutup Buku &amp; Kunci Periode Bulanan
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Kunci laporan bulanan yang sudah final agar tidak berubah akibat input mundur tanpa sengaja.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="period-lock-month" className="text-xs font-medium text-stone-600 dark:text-stone-400">
            Bulan:
          </label>
          <input
            id="period-lock-month"
            data-testid="period-lock-month-input"
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-lg text-stone-900 dark:text-stone-100"
          />
        </div>
      </div>

      <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Readiness & Lock Action */}
        <div className="lg:col-span-7 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-stone-50 dark:bg-stone-900/50 border border-stone-200 dark:border-stone-800 rounded-xl p-3.5">
            <div className="min-w-0">
              <p className="text-[11px] text-stone-500 dark:text-stone-400">Penjualan</p>
              <p className="text-sm font-mono font-bold tabular-nums text-stone-900 dark:text-stone-100 mt-0.5 truncate">
                {formatRupiah(readiness.monthRevenue)}
              </p>
            </div>
            <div className="min-w-0">
              <p className="text-[11px] text-stone-500 dark:text-stone-400">Biaya Operasional</p>
              <p className="text-sm font-mono font-bold tabular-nums text-stone-900 dark:text-stone-100 mt-0.5 truncate">
                {formatRupiah(readiness.monthExpense)}
              </p>
            </div>
            <div className="min-w-0">
              <p className="text-[11px] text-stone-500 dark:text-stone-400">Transaksi Lunas</p>
              <p className="text-sm font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5 truncate">
                {readiness.paidOrderCount} nota
              </p>
            </div>
          </div>

          {readiness.openShiftCount > 0 && (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" strokeWidth={1.75} />
              <span>
                Masih ada {readiness.openShiftCount} shift kasir yang belum ditutup pada bulan ini. Sebaiknya tutup shift kasir terlebih dahulu sebelum mengunci buku.
              </span>
            </div>
          )}

          {readiness.isLocked ? (
            <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-900 dark:text-emerald-300">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" strokeWidth={1.75} />
                <span>Periode {formatMonthKeyIndo(selectedMonth)} sudah terkunci.</span>
              </div>
              <button
                type="button"
                data-testid="period-unlock-selected-btn"
                onClick={() => {
                  unlockAccountingPeriod(selectedMonth);
                  onNotify(`Kunci periode ${formatMonthKeyIndo(selectedMonth)} dibuka kembali.`);
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-stone-700 bg-white hover:bg-stone-50 border border-stone-200 rounded-lg whitespace-nowrap"
              >
                <Unlock className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Buka Kunci</span>
              </button>
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={closingNote}
                onChange={(e) => setClosingNote(e.target.value)}
                placeholder="Catatan tutup buku opsional (mis. Sudah cek mutasi BCA)..."
                className="flex-1 px-3 py-2 text-xs bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-lg"
              />
              <button
                type="button"
                data-testid="period-lock-submit-btn"
                onClick={handleLock}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg whitespace-nowrap"
              >
                <Lock className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Kunci Periode {formatMonthKeyIndo(selectedMonth)}</span>
              </button>
            </div>
          )}
        </div>

        {/* Locked Periods History */}
        <div className="lg:col-span-5 space-y-2">
          <p className="text-xs font-semibold text-stone-800 dark:text-stone-200">
            Riwayat Periode Terkunci ({closedPeriods.length})
          </p>
          {closedPeriods.length === 0 ? (
            <div className="p-4 rounded-xl bg-stone-50 dark:bg-stone-900/50 border border-stone-200 dark:border-stone-800 text-xs text-stone-500">
              Belum ada periode bulanan yang dikunci.
            </div>
          ) : (
            <div className="border border-stone-200 dark:border-stone-800 rounded-xl divide-y divide-stone-100 dark:divide-stone-800 overflow-hidden">
              {closedPeriods.map((cp) => (
                <div
                  key={cp.monthKey}
                  data-testid={`locked-period-row-${cp.monthKey}`}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-2 bg-white dark:bg-[#1C1917]"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                      {formatMonthKeyIndo(cp.monthKey)}
                    </p>
                    <p className="text-[11px] text-stone-500 truncate">
                      Dikunci {cp.closedAt.slice(0, 10)} · {cp.closedBy}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      unlockAccountingPeriod(cp.monthKey);
                      onNotify(`Kunci periode ${formatMonthKeyIndo(cp.monthKey)} dibuka.`);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-stone-600 hover:text-stone-900 bg-stone-50 hover:bg-stone-100 border border-stone-200 rounded-md whitespace-nowrap"
                  >
                    <Unlock className="w-3 h-3" strokeWidth={1.75} />
                    <span>Buka</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
