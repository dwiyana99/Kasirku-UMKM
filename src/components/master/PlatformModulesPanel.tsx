import React, { useMemo, useState } from 'react';
import { CheckCircle2, Lock, RotateCcw, Save, Sliders, Unlock } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ADDON_DEFINITIONS } from '../../lib/saas/hybrid-pricing';
import { ADDON_UI_META } from '../../lib/saas/addon-catalog-ui';
import { DEFAULT_FROZEN_ADDON_CODES } from '../../lib/saas/platform-modules';
import { formatRupiah } from '../../lib/pos/checkout-service';
import type { AddOnModuleCode } from '../../types/domain';

export function PlatformModulesPanel() {
  const { frozenAddOnCodes, updatePlatformModules } = useApp();
  const [draftFrozen, setDraftFrozen] = useState<AddOnModuleCode[]>(frozenAddOnCodes);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const hasChanges = useMemo(() => {
    const a = [...draftFrozen].sort().join(',');
    const b = [...frozenAddOnCodes].sort().join(',');
    return a !== b;
  }, [draftFrozen, frozenAddOnCodes]);

  const toggleModule = (code: AddOnModuleCode) => {
    setFeedback(null);
    setDraftFrozen((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    const res = await updatePlatformModules(draftFrozen);
    setSaving(false);
    if (res.ok) {
      setFeedback({
        type: 'ok',
        text: 'Pengaturan modul berhasil disimpan dan langsung diterapkan ke Landing Page, Demo, Pembelian, Kasir, dan QR Meja.',
      });
    } else {
      setFeedback({
        type: 'err',
        text: res.error || 'Gagal menyimpan pengaturan modul.',
      });
    }
  };

  const frozenCount = draftFrozen.length;
  const activeCount = ADDON_DEFINITIONS.length - frozenCount;

  return (
    <div className="space-y-6" data-testid="master-platform-modules-panel">
      {/* Header & Summary Strip */}
      <div className="rounded-xl border border-[#E7E5E4] bg-white p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-[#059669]">
              <Sliders className="h-5 w-5" strokeWidth={1.75} />
            </div>
            <div>
              <h2 className="text-lg font-bold tracking-[-0.02em] text-[#1C1917]">
                Kontrol Aktif &amp; Bekukan Modul Aplikasi
              </h2>
              <p className="mt-0.5 max-w-[65ch] text-xs leading-relaxed text-[#57534E]">
                Modul yang dibekukan otomatis disembunyikan dari Landing Page, Coba Demo,
                halaman Pembelian, Pengaturan pengguna, Kasir POS, dan QR Meja agar tidak
                menimbulkan salah paham bagi pelanggan.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                setDraftFrozen([...DEFAULT_FROZEN_ADDON_CODES]);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E7E5E4] bg-white px-3 text-xs font-semibold text-[#1C1917] hover:bg-stone-50"
            >
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Default (Bekukan QRIS &amp; WA)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                setDraftFrozen([]);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E7E5E4] bg-white px-3 text-xs font-semibold text-[#1C1917] hover:bg-stone-50"
            >
              <Unlock className="h-3.5 w-3.5 text-[#059669]" strokeWidth={1.75} />
              <span>Aktifkan Semua</span>
            </button>
            <button
              type="button"
              data-testid="master-save-modules-btn"
              disabled={saving || !hasChanges}
              onClick={() => void handleSave()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#059669] px-4 text-xs font-semibold text-white hover:bg-[#047857] disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>{saving ? 'Menyimpan...' : 'Simpan Perubahan'}</span>
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-[#E7E5E4] pt-4 text-xs text-[#57534E]">
          <span>
            Modul Aktif:{' '}
            <strong className="font-mono tabular-nums text-[#059669]">{activeCount}</strong>
          </span>
          <span>
            Modul Dibekukan:{' '}
            <strong className="font-mono tabular-nums text-rose-700">{frozenCount}</strong>
          </span>
          <span>
            Status Kasir &amp; QR Meja:{' '}
            <strong className="text-[#1C1917]">
              {draftFrozen.includes('ADDON_NON_CASH_PAYMENT')
                ? 'Tunai & QRIS Instan Statis (Verifikasi Manual Kasir)'
                : 'Tunai, QRIS Instan & QRIS Dinamis DOKU Aktif'}
            </strong>
          </span>
        </div>

        {/* Active Platform Policies Strip */}
        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 border-t border-[#E7E5E4] pt-3 text-[11px] text-[#57534E]">
          <div className="rounded-lg bg-stone-50 border border-[#E7E5E4] px-3 py-2">
            <p className="font-semibold text-[#1C1917]">WhatsApp Gratis (Default)</p>
            <p className="mt-0.5">wa.me + Link Dokumen 30 hari (unduh PDF/Excel)</p>
          </div>
          <div className="rounded-lg bg-stone-50 border border-[#E7E5E4] px-3 py-2">
            <p className="font-semibold text-[#1C1917]">Format Ekspor Laporan</p>
            <p className="mt-0.5">PDF &amp; Excel (.xls) saja (tanpa CSV)</p>
          </div>
          <div className="rounded-lg bg-stone-50 border border-[#E7E5E4] px-3 py-2">
            <p className="font-semibold text-[#1C1917]">Kebijakan Upload Media</p>
            <p className="mt-0.5">Bukti kirim ditutup · Foto khusus usaha visual</p>
          </div>
          <div className="rounded-lg bg-stone-50 border border-[#E7E5E4] px-3 py-2">
            <p className="font-semibold text-[#1C1917]">Mode Hemat Neon</p>
            <p className="mt-0.5">Backup harian 00:00 WITA + susul otomatis</p>
          </div>
        </div>

        {feedback && (
          <div
            role="status"
            className={`mt-4 flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
              feedback.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-rose-200 bg-rose-50 text-rose-800'
            }`}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            <span>{feedback.text}</span>
          </div>
        )}
      </div>

      {/* Modules Grid */}
      <div className="rounded-xl border border-[#E7E5E4] bg-white divide-y divide-[#E7E5E4]">
        {ADDON_DEFINITIONS.map((addon) => {
          const isFrozen = draftFrozen.includes(addon.code);
          const meta = ADDON_UI_META[addon.code];
          const isPriorityPaymentOrWa =
            addon.code === 'ADDON_NON_CASH_PAYMENT' || addon.code === 'ADDON_WA_FONNTE';

          return (
            <div
              key={addon.code}
              data-testid={`master-module-row-${addon.code}`}
              className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold text-[#1C1917]">{addon.name}</h3>
                  {isPriorityPaymentOrWa && (
                    <span className="text-[11px] font-medium text-[#57534E]">
                      · Modul Utama
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs leading-relaxed text-[#57534E]">
                  {meta?.benefitHeadline || addon.description}
                </p>
                <p className="mt-1 text-[11px] text-[#57534E] font-mono tabular-nums">
                  {formatRupiah(addon.monthlyPrice)}/bln
                  {addon.lifetimePrice ? ` · Lifetime ${formatRupiah(addon.lifetimePrice)}` : ''}
                  {addon.includedInPlans.length > 0
                    ? ` · Termasuk di paket ${addon.includedInPlans.join(', ')}`
                    : ' · Modul Tambahan'}
                </p>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <span
                  className={`text-xs font-semibold ${
                    isFrozen ? 'text-rose-700' : 'text-[#059669]'
                  }`}
                >
                  {isFrozen ? 'Dibekukan' : 'Aktif'}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={!isFrozen}
                  aria-label={`Ubah status modul ${addon.shortLabel}`}
                  data-testid={`master-module-toggle-${addon.code}`}
                  onClick={() => toggleModule(addon.code)}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                    isFrozen
                      ? 'border-stone-300 bg-stone-100 text-[#1C1917] hover:bg-emerald-50 hover:border-emerald-300 hover:text-[#059669]'
                      : 'border-emerald-200 bg-emerald-50 text-[#059669] hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700'
                  }`}
                >
                  {isFrozen ? (
                    <>
                      <Lock className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>Aktifkan</span>
                    </>
                  ) : (
                    <>
                      <Unlock className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>Bekukan</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
