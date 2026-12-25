import React, { useMemo, useState } from 'react';
import Decimal from 'decimal.js';
import { CalendarClock, CheckCircle2, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatRupiah } from '../../lib/pos/checkout-service';
import {
  buildStarterRecurringExpenses,
  extractMonthKey,
  formatMonthKeyIndo,
} from '../../lib/accounting/period-lock-engine';

interface RecurringExpensesPanelProps {
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
}

export function RecurringExpensesPanel({ onNotify, onError }: RecurringExpensesPanelProps) {
  const {
    activeWorkspace,
    saveRecurringExpense,
    deleteRecurringExpense,
    payRecurringExpenseNow,
  } = useApp();

  const currentMonthKey = extractMonthKey(new Date().toISOString());
  const recurringList = activeWorkspace.recurringExpenses ?? [];

  const expenseAccounts = useMemo(
    () => activeWorkspace.accounts.filter((a) => a.category === 'EXPENSE' && a.code.startsWith('6')),
    [activeWorkspace.accounts]
  );
  const paymentAccounts = useMemo(
    () => activeWorkspace.accounts.filter((a) => a.code === '1101' || a.code === '1102'),
    [activeWorkspace.accounts]
  );

  const [showAddForm, setShowAddForm] = useState(false);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [dueDay, setDueDay] = useState('5');
  const [expAccId, setExpAccId] = useState(expenseAccounts[0]?.id ?? '');
  const [payAccId, setPayAccId] = useState(paymentAccounts[0]?.id ?? '');

  const handleLoadStarters = () => {
    const starters = buildStarterRecurringExpenses({
      tenantId: activeWorkspace.tenant.id,
      accounts: activeWorkspace.accounts,
    });
    if (starters.length === 0) return;
    for (const s of starters) {
      saveRecurringExpense({
        name: s.name,
        expenseAccountId: s.expenseAccountId,
        paymentAccountId: s.paymentAccountId,
        amount: s.amount,
        dueDayOfMonth: s.dueDayOfMonth,
        isActive: true,
      });
    }
    onNotify(`${starters.length} contoh biaya rutin bulanan berhasil ditambahkan.`);
  };

  const handleCreateTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !amount || Number(amount) <= 0) return;
    const chosenExp = expenseAccounts.find((a) => a.id === expAccId) ?? expenseAccounts[0];
    const chosenPay = paymentAccounts.find((a) => a.id === payAccId) ?? paymentAccounts[0];
    if (!chosenExp || !chosenPay) return;

    saveRecurringExpense({
      name: name.trim(),
      expenseAccountId: chosenExp.id,
      paymentAccountId: chosenPay.id,
      amount: new Decimal(amount).toFixed(4),
      dueDayOfMonth: Math.max(1, Math.min(28, parseInt(dueDay, 10) || 5)),
      isActive: true,
    });
    setName('');
    setAmount('');
    setDueDay('5');
    setShowAddForm(false);
    onNotify(`Template biaya rutin "${name.trim()}" tersimpan.`);
  };

  const handlePayNow = (id: string, tplName: string) => {
    const res = payRecurringExpenseNow(id);
    if (res.ok) {
      onNotify(`Biaya rutin "${tplName}" bulan ${formatMonthKeyIndo(currentMonthKey)} berhasil dicatat & dibayar.`);
    } else {
      onError(res.error || 'Gagal mencatat pembayaran biaya rutin.');
    }
  };

  return (
    <section
      data-testid="recurring-expenses-panel"
      aria-label="Pengeluaran Rutin Bulanan 1-Klik"
      className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden"
    >
      <div className="p-4 sm:px-5 border-b border-stone-200 dark:border-stone-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <CalendarClock className="w-4 h-4 text-emerald-700 dark:text-emerald-400" strokeWidth={1.75} />
          <div>
            <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
              Pengeluaran Rutin Bulanan · {formatMonthKeyIndo(currentMonthKey)}
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Simpan tagihan rutin seperti sewa, listrik, Wi-Fi, dan air agar cukup 1 klik setiap bulan.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {recurringList.length === 0 && (
            <button
              type="button"
              data-testid="recurring-load-starters-btn"
              onClick={handleLoadStarters}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Muat Contoh Biaya Rutin</span>
            </button>
          )}
          <button
            type="button"
            data-testid="recurring-toggle-add-btn"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-stone-700 dark:text-stone-200 bg-stone-50 dark:bg-stone-800 hover:bg-stone-100 border border-stone-200 dark:border-stone-700 rounded-lg whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>{showAddForm ? 'Tutup Form' : 'Tambah Tagihan Rutin'}</span>
          </button>
        </div>
      </div>

      {showAddForm && (
        <form
          onSubmit={handleCreateTemplate}
          data-testid="recurring-add-form"
          className="p-4 bg-stone-50 dark:bg-stone-900/50 border-b border-stone-200 dark:border-stone-800 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
        >
          <div className="sm:col-span-3">
            <label className="block text-[11px] font-medium text-stone-600 mb-1">
              Nama Tagihan *
            </label>
            <input
              type="text"
              required
              data-testid="recurring-name-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Mis. Internet Wi-Fi Toko"
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-stone-200 rounded-lg"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="block text-[11px] font-medium text-stone-600 mb-1">
              Kategori Biaya
            </label>
            <select
              value={expAccId || expenseAccounts[0]?.id || ''}
              onChange={(e) => setExpAccId(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-stone-200 rounded-lg"
            >
              {expenseAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-medium text-stone-600 mb-1">
              Nominal (Rp) *
            </label>
            <input
              type="number"
              required
              min={1000}
              data-testid="recurring-amount-input"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="350000"
              className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-stone-200 rounded-lg"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-medium text-stone-600 mb-1">
              Jatuh Tempo (Tgl)
            </label>
            <input
              type="number"
              min={1}
              max={28}
              value={dueDay}
              onChange={(e) => setDueDay(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-stone-200 rounded-lg"
            />
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              data-testid="recurring-save-btn"
              className="w-full py-1.5 px-3 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
            >
              Simpan
            </button>
          </div>
        </form>
      )}

      {recurringList.length === 0 ? (
        <div className="p-5 text-center text-xs text-stone-500">
          Belum ada daftar pengeluaran rutin. Klik <strong>Muat Contoh Biaya Rutin</strong> atau tambah manual agar pembayaran bulanan lebih cepat.
        </div>
      ) : (
        <div className="divide-y divide-stone-100 dark:divide-stone-800">
          {recurringList.map((tpl) => {
            const paidThisMonth = tpl.lastPaidMonth === currentMonthKey;
            const acc = activeWorkspace.accounts.find((a) => a.id === tpl.expenseAccountId);
            return (
              <div
                key={tpl.id}
                data-testid={`recurring-row-${tpl.id}`}
                className="px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-[#1C1917]"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                    {tpl.name}
                  </p>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400">
                    {acc?.name || 'Beban Usaha'} · Jatuh tempo tiap tanggal {tpl.dueDayOfMonth}
                  </p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-sm font-mono font-bold tabular-nums text-stone-900 dark:text-stone-100">
                    {formatRupiah(tpl.amount)}
                  </span>

                  {paidThisMonth ? (
                    <span
                      data-testid={`recurring-paid-status-${tpl.id}`}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                      <span>Lunas Bulan Ini</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      data-testid={`recurring-pay-btn-${tpl.id}`}
                      onClick={() => handlePayNow(tpl.id, tpl.name)}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg whitespace-nowrap"
                    >
                      Catat &amp; Bayar Bulan Ini
                    </button>
                  )}

                  <button
                    type="button"
                    aria-label={`Hapus ${tpl.name}`}
                    onClick={() => {
                      deleteRecurringExpense(tpl.id);
                      onNotify(`Biaya rutin "${tpl.name}" dihapus.`);
                    }}
                    className="p-1.5 text-stone-400 hover:text-rose-600 rounded-lg"
                  >
                    <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
