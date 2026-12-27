import React, { useEffect, useState } from 'react';
import { Award, CheckCircle2, Save } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatRupiah } from '../../lib/pos/checkout-service';
import { resolveLoyaltyConfig } from '../../lib/crm/loyalty-engine';
import type { LoyaltyProgramConfig } from '../../types/domain';

export function LoyaltySettingsCard() {
  const { activeWorkspace, updateTenantUiPreferences } = useApp();
  const resolved = resolveLoyaltyConfig(activeWorkspace.tenant.settings?.loyaltyProgram);

  const [enabled, setEnabled] = useState(resolved.enabled);
  const [earnPerRupiah, setEarnPerRupiah] = useState(resolved.earnPerRupiah);
  const [pointValueRupiah, setPointValueRupiah] = useState(resolved.pointValueRupiah);
  const [minRedeemPoints, setMinRedeemPoints] = useState(String(resolved.minRedeemPoints));
  const [maxRedeemPercent, setMaxRedeemPercent] = useState(String(resolved.maxRedeemPercent));
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    const next = resolveLoyaltyConfig(activeWorkspace.tenant.settings?.loyaltyProgram);
    setEnabled(next.enabled);
    setEarnPerRupiah(next.earnPerRupiah);
    setPointValueRupiah(next.pointValueRupiah);
    setMinRedeemPoints(String(next.minRedeemPoints));
    setMaxRedeemPercent(String(next.maxRedeemPercent));
  }, [activeWorkspace.tenant.id, activeWorkspace.tenant.settings?.loyaltyProgram]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned: LoyaltyProgramConfig = resolveLoyaltyConfig({
      enabled,
      earnPerRupiah,
      pointValueRupiah,
      minRedeemPoints: Number(minRedeemPoints),
      maxRedeemPercent: Number(maxRedeemPercent),
    });
    updateTenantUiPreferences({ loyaltyProgram: cleaned });
    setSavedMsg('Aturan Poin Member disimpan dan langsung aktif di Kasir POS.');
    window.setTimeout(() => setSavedMsg(null), 4000);
  };

  const sampleEarn = Number(earnPerRupiah) > 0 ? Number(earnPerRupiah) : 10000;
  const sampleVal = Number(pointValueRupiah) > 0 ? Number(pointValueRupiah) : 100;
  const effectiveCashbackPct = ((sampleVal / sampleEarn) * 100).toFixed(2).replace(/\.00$/, '');

  return (
    <form
      onSubmit={handleSave}
      data-testid="crm-loyalty-settings-card"
      className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-xl p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Award className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" strokeWidth={1.75} />
            <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
              Program Poin Member &amp; Tukar Poin di Kasir
            </h3>
          </div>
          <p className="text-xs text-stone-500 dark:text-stone-400 max-w-[65ch]">
            Pelanggan terdaftar otomatis mengumpulkan poin setiap belanja lunas dan bisa menukarnya menjadi potongan harga langsung saat pembayaran di kasir.
          </p>
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-medium text-stone-700 dark:text-stone-200 cursor-pointer min-h-[40px]">
          <input
            type="checkbox"
            data-testid="loyalty-enabled-toggle"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            className="w-4 h-4 rounded border-stone-300 dark:border-stone-700 accent-emerald-600 text-emerald-600 focus:ring-emerald-500"
          />
          <span>{enabled ? 'Program Poin Aktif' : 'Nonaktif'}</span>
        </label>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <label
            htmlFor="loyalty-earn-rp"
            className="block text-[11px] font-medium text-stone-600 dark:text-stone-400 mb-1"
          >
            Belanja per 1 Poin (Rp)
          </label>
          <input
            id="loyalty-earn-rp"
            type="number"
            min={1000}
            step={1000}
            disabled={!enabled}
            value={earnPerRupiah}
            onChange={(e) => setEarnPerRupiah(e.target.value)}
            className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white dark:bg-[#141312] text-stone-900 dark:text-stone-100 border border-stone-200 dark:border-stone-700 rounded-lg disabled:opacity-50"
          />
        </div>

        <div>
          <label
            htmlFor="loyalty-val-rp"
            className="block text-[11px] font-medium text-stone-600 dark:text-stone-400 mb-1"
          >
            Nilai Tukar 1 Poin (Rp)
          </label>
          <input
            id="loyalty-val-rp"
            type="number"
            min={10}
            step={50}
            disabled={!enabled}
            value={pointValueRupiah}
            onChange={(e) => setPointValueRupiah(e.target.value)}
            className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white dark:bg-[#141312] text-stone-900 dark:text-stone-100 border border-stone-200 dark:border-stone-700 rounded-lg disabled:opacity-50"
          />
        </div>

        <div>
          <label
            htmlFor="loyalty-min-pts"
            className="block text-[11px] font-medium text-stone-600 dark:text-stone-400 mb-1"
          >
            Minimal Poin Tukar
          </label>
          <input
            id="loyalty-min-pts"
            type="number"
            min={1}
            step={5}
            disabled={!enabled}
            value={minRedeemPoints}
            onChange={(e) => setMinRedeemPoints(e.target.value)}
            className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white dark:bg-[#141312] text-stone-900 dark:text-stone-100 border border-stone-200 dark:border-stone-700 rounded-lg disabled:opacity-50"
          />
        </div>

        <div>
          <label
            htmlFor="loyalty-max-pct"
            className="block text-[11px] font-medium text-stone-600 dark:text-stone-400 mb-1"
          >
            Batas Maks Potongan (%)
          </label>
          <input
            id="loyalty-max-pct"
            type="number"
            min={5}
            max={100}
            step={5}
            disabled={!enabled}
            value={maxRedeemPercent}
            onChange={(e) => setMaxRedeemPercent(e.target.value)}
            className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white dark:bg-[#141312] text-stone-900 dark:text-stone-100 border border-stone-200 dark:border-stone-700 rounded-lg disabled:opacity-50"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-stone-100 dark:border-stone-800">
        <p className="text-[11px] text-stone-500 dark:text-stone-400 tabular-nums">
          Simulasi: Belanja {formatRupiah(sampleEarn)} dapat 1 poin · 100 poin = potongan{' '}
          <strong className="text-stone-800 dark:text-stone-200">{formatRupiah(sampleVal * 100)}</strong>{' '}
          (setara cashback {effectiveCashbackPct}%).
        </p>

        <div className="flex items-center gap-2">
          {savedMsg && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>{savedMsg}</span>
            </span>
          )}
          <button
            type="submit"
            data-testid="loyalty-save-btn"
            className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Simpan Aturan Poin</span>
          </button>
        </div>
      </div>
    </form>
  );
}
