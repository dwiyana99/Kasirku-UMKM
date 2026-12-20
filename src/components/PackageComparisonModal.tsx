import React from 'react';
import { Check, Minus, X, FileText } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  getVisibleAddOnDefinitions,
  getVisibleHybridPlans,
  getVisiblePlanComparisonRows,
} from '../lib/saas/platform-modules';
import { formatRupiah } from '../lib/pos/checkout-service';
import { ViewportPortal, useBodyScrollLock } from './ui/ModalShell';

interface PackageComparisonModalProps {
  open: boolean;
  onClose: () => void;
  onSelectDemo?: () => void;
}

function renderCellValue(val: string | boolean, isHighlighted?: boolean) {
  if (val === true) {
    return (
      <span
        aria-label="Termasuk"
        className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-emerald-50 text-emerald-700"
      >
        <Check className="h-3.5 w-3.5" strokeWidth={2.25} />
      </span>
    );
  }
  if (val === false) {
    return (
      <span aria-label="Tidak termasuk" className="inline-flex h-6 w-6 items-center justify-center text-stone-300">
        <Minus className="h-4 w-4" strokeWidth={1.75} />
      </span>
    );
  }
  return (
    <span
      className={`text-xs leading-snug ${
        isHighlighted ? 'font-semibold text-emerald-800' : 'font-medium text-stone-700'
      }`}
    >
      {val}
    </span>
  );
}

export function PackageComparisonModal({
  open,
  onClose,
  onSelectDemo,
}: PackageComparisonModalProps) {
  const { frozenAddOnCodes, isQrisFrozen } = useApp();
  useBodyScrollLock(open);

  if (!open) return null;

  const visiblePlans = getVisibleHybridPlans(frozenAddOnCodes);
  const visibleRows = getVisiblePlanComparisonRows(frozenAddOnCodes);
  const visibleAddOns = getVisibleAddOnDefinitions(frozenAddOnCodes);
  const groupedCategories = Array.from(new Set(visibleRows.map((r) => r.category)));

  return (
    <ViewportPortal>
      <div
        className="ka-backdrop-enter fixed inset-0 z-[90] flex items-center justify-center bg-stone-900/60 backdrop-blur-[2px] p-2.5 sm:p-6 overscroll-contain"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pkg-compare-title"
      >
        <div className="ka-modal-enter flex max-h-[92dvh] sm:max-h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl sm:rounded-xl border border-stone-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-stone-200 bg-stone-50 px-5 py-4 sm:px-6">
          <div>
            <h2
              id="pkg-compare-title"
              className="text-lg font-bold tracking-[-0.02em] text-stone-900 sm:text-xl"
            >
              Perbandingan Lengkap Paket KasirAkun UMKM
            </h2>
            <p className="mt-1 text-sm text-stone-600">
              Pilih paket sesuai skala usaha Anda. Setiap paket lebih hemat dibanding membeli fitur terpisah.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup perbandingan paket"
            className="rounded-lg border border-stone-200 bg-white p-2 text-stone-600 hover:bg-stone-100 hover:text-stone-900"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          {/* Free PDF & WA share note */}
          <div className="mb-5 flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50/70 p-3.5 text-emerald-950">
            <FileText className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" strokeWidth={1.75} />
            <p className="text-xs leading-relaxed sm:text-sm">
              <strong className="font-semibold">Gratis Bukti Transaksi &amp; Laporan PDF di Semua Paket:</strong>{' '}
              Unduh struk dan laporan dalam bentuk PDF atau bagikan langsung ke WhatsApp pelanggan tanpa biaya tambahan.
            </p>
          </div>

          {/* Comparison Table */}
          <div className="overflow-x-auto rounded-lg border border-stone-200">
            <table className="w-full min-w-[760px] border-collapse text-left">
              <thead>
                <tr className="border-b border-stone-200 bg-stone-50">
                  <th className="w-[34%] px-4 py-3.5 text-xs font-semibold text-stone-600">
                    Fitur &amp; Kemampuan
                  </th>
                  {visiblePlans.map((plan) => {
                    const isPopular = plan.code === 'PRO';
                    return (
                      <th
                        key={plan.code}
                        className={`w-[16.5%] px-3 py-3.5 text-center align-top ${
                          isPopular ? 'bg-emerald-50/60' : ''
                        }`}
                      >
                        <div className="text-sm font-bold text-stone-900">{plan.name}</div>
                        <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-emerald-700">
                          {formatRupiah(plan.monthlyPrice)}
                          <span className="font-sans text-[11px] font-normal text-stone-500">/bln</span>
                        </div>
                        <div className="mt-1 text-[11px] font-normal text-stone-500">
                          {plan.code === 'LITE'
                            ? 'Usaha Perorangan'
                            : plan.code === 'BASIC'
                            ? isQrisFrozen
                              ? 'Toko & Tim Kecil'
                              : 'QRIS & Tim Kecil'
                            : plan.code === 'PRO'
                            ? 'Paling Populer'
                            : 'Laporan & Pajak Lengkap'}
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {groupedCategories.map((cat) => (
                  <React.Fragment key={cat}>
                    <tr className="bg-stone-50/80">
                      <td
                        colSpan={5}
                        className="px-4 py-2 text-xs font-bold text-stone-700"
                      >
                        {cat}
                      </td>
                    </tr>
                    {visibleRows.filter((r) => r.category === cat).map((row) => (
                      <tr key={row.label} className="hover:bg-stone-50/60">
                        <td className="px-4 py-3">
                          <div className="text-sm font-medium text-stone-900">{row.label}</div>
                          {row.hint && (
                            <div className="mt-0.5 text-xs text-stone-500">{row.hint}</div>
                          )}
                        </td>
                        <td className="px-3 py-3 text-center">{renderCellValue(row.lite)}</td>
                        <td className="px-3 py-3 text-center">{renderCellValue(row.basic)}</td>
                        <td className="bg-emerald-50/25 px-3 py-3 text-center">
                          {renderCellValue(row.pro, true)}
                        </td>
                        <td className="px-3 py-3 text-center">{renderCellValue(row.expert)}</td>
                      </tr>
                    ))}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>

          {/* Optional Add-Ons Section */}
          <div className="mt-6">
            <h3 className="text-sm font-bold text-stone-900">
              Daftar Fitur Tambahan
            </h3>
            <p className="mt-0.5 text-xs text-stone-600">
              Pasang hanya fitur yang benar-benar Anda perlukan. Bisa ditambah atau diubah kapan saja.
            </p>
            <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {visibleAddOns.map((addon) => (
                <div
                  key={addon.code}
                  className="flex flex-col justify-between rounded-lg border border-stone-200 bg-stone-50/50 p-3"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-bold text-stone-900">{addon.shortLabel}</span>
                      <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-emerald-700">
                        {addon.code === 'ADDON_WA_FONNTE'
                          ? '+Rp35rb / Rp70rb'
                          : `+${formatRupiah(addon.monthlyPrice)}/bln`}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-stone-600">
                      {addon.description}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-200 bg-stone-50 px-5 py-3.5 sm:px-6">
          <p className="text-xs text-stone-600">
            Harga belum termasuk PPN. Paket tahunan gratis 2 bulan &amp; tersedia pilihan sekali bayar (Lifetime).
          </p>
          <div className="flex items-center gap-2.5">
            {onSelectDemo && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSelectDemo();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                Coba Demo Gratis
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100"
            >
              Tutup
            </button>
          </div>
        </div>
      </div>
      </div>
    </ViewportPortal>
  );
}
