/**
 * KasirAkun UMKM — Modul Kepatuhan Pajak (PPh Final 0,5% & Rekapitulasi Siap Kirim DJP)
 *
 * Product Mode UI:
 * - Warm Stone (#FAFAF9 / #FFFFFF / #E7E5E4) + Deep Emerald (#059669)
 * - Plus Jakarta Sans + JetBrains Mono with tabular-nums on all Rupiah & tax amounts
 * - Decimal.js exact math per PP No. 20 Tahun 2026 (WP OP Rp500jt cumulative exemption, PT Perorangan 0,5%)
 * - 1-click DJP Monthly Recapitulation PDF, CSV Coretax, JSON archive & KAP/KJS 411128/420 billing copy
 */

import React, { useMemo, useState } from 'react';
import Decimal from 'decimal.js';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Copy,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  Landmark,
  PlusCircle,
  Save,
  Share2,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { useApp } from '../context/AppContext';
import { formatRupiah } from '../lib/pos/checkout-service';
import {
  buildAnnualPphFinalRecap,
  buildDailyTurnoverForMonth,
  buildDjpPphFinalJson,
  DJP_KAP_PPH_FINAL,
  DJP_KJS_UMKM_SETOR_SENDIRI,
  INDONESIAN_MONTHS,
  type MonthlyPphFinalRow,
} from '../lib/tax/pph-final-compliance';
import { downloadExcelWorkbook } from '../lib/export/excel-spreadsheet';
import {
  buildDjpPphFinalRecapPdfDoc,
  downloadDjpPphFinalRecapPdf,
} from '../lib/pdf/djp-pph-recap-pdf';
import { deliverPdfDocument, slugifyPdfFilenamePart } from '../lib/pdf/pdf-share-service';

export function TaxCompliancePage() {
  const { activeWorkspace, updateTenantRegionalAndWa, navigate, hasAddOn } = useApp();
  const { tenant, orders } = activeWorkspace;

  // Determine default year & month from latest order (or current date) so real data is immediately visible
  const defaultPeriod = useMemo(() => {
    const paidDates = orders
      .filter((o) => o.paymentStatus === 'PAID')
      .map((o) => new Date(o.createdAt))
      .filter((d) => !Number.isNaN(d.getTime()))
      .sort((a, b) => b.getTime() - a.getTime());
    if (paidDates.length > 0) {
      return {
        year: paidDates[0].getFullYear(),
        monthIndex: paidDates[0].getMonth() + 1,
      };
    }
    const now = new Date();
    return { year: now.getFullYear(), monthIndex: now.getMonth() + 1 };
  }, [orders]);

  const [selectedYear, setSelectedYear] = useState<number>(defaultPeriod.year);
  const [selectedMonthIndex, setSelectedMonthIndex] = useState<number>(defaultPeriod.monthIndex);
  const [includePriorYtd, setIncludePriorYtd] = useState<boolean>(true);
  const [manualInputVal, setManualInputVal] = useState<string>('');
  const [editingManualMonth, setEditingManualMonth] = useState<boolean>(false);
  const [notice, setNotice] = useState<string | null>(null);

  const manualAdjustments = tenant.settings.manualMonthlyTurnoverAdjustments ?? {};

  const recap = useMemo(
    () =>
      buildAnnualPphFinalRecap({
        year: selectedYear,
        vertical: tenant.vertical,
        taxEntity: tenant.taxEntity,
        orders,
        manualMonthlyAdjustments: manualAdjustments,
        openingPriorMonthsTurnover: includePriorYtd ? tenant.cumulativeTurnoverPriorMonths : '0',
      }),
    [
      selectedYear,
      tenant.vertical,
      tenant.taxEntity,
      tenant.cumulativeTurnoverPriorMonths,
      orders,
      manualAdjustments,
      includePriorYtd,
    ]
  );

  const selectedMonth: MonthlyPphFinalRow =
    recap.months.find((m) => m.monthIndex === selectedMonthIndex) ?? recap.months[0];

  const dailyRows = useMemo(
    () => buildDailyTurnoverForMonth(orders, selectedYear, selectedMonth.monthIndex),
    [orders, selectedYear, selectedMonth.monthIndex]
  );

  const flashNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 4500);
  };

  const handleOpenManualEditor = () => {
    const existing = manualAdjustments[selectedMonth.monthKey] ?? '';
    setManualInputVal(existing ? new Decimal(existing).toFixed(0) : '');
    setEditingManualMonth(true);
  };

  const handleSaveManualAdjustment = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualInputVal.replace(/\D/g, '');
    const nextMap = { ...manualAdjustments };
    if (!cleaned || cleaned === '0') {
      delete nextMap[selectedMonth.monthKey];
    } else {
      nextMap[selectedMonth.monthKey] = new Decimal(cleaned).toFixed(4);
    }
    updateTenantRegionalAndWa({ manualMonthlyTurnoverAdjustments: nextMap });
    setEditingManualMonth(false);
    flashNotice(
      `Omzet tambahan masa pajak ${selectedMonth.monthLabel} berhasil disimpan dan dihitung ulang.`
    );
  };

  const handleDownloadPdf = () => {
    const fileName = downloadDjpPphFinalRecapPdf({
      tenantName: tenant.name,
      npwp16: tenant.npwp16,
      nitku22: tenant.nitku22,
      address: tenant.address,
      recap,
      selectedMonth,
      dailyRows,
    });
    flashNotice(`Laporan rekap pajak PDF berhasil diunduh (${fileName}).`);
  };

  const handleSharePdfWa = async () => {
    const doc = buildDjpPphFinalRecapPdfDoc({
      tenantName: tenant.name,
      npwp16: tenant.npwp16,
      nitku22: tenant.nitku22,
      address: tenant.address,
      recap,
      selectedMonth,
      dailyRows,
    });
    const fileName = `Rekap-Pajak-${slugifyPdfFilenamePart(tenant.name)}-${selectedMonth.monthKey}.pdf`;
    const shareText = `Rekap Pajak PPh Final UMKM ${tenant.name} Masa ${selectedMonth.monthLabel} ${selectedYear}. Omzet: ${formatRupiah(selectedMonth.grossTurnover)}, Pajak Terutang: ${formatRupiah(selectedMonth.pphFinalPayable)}.`;
    const res = await deliverPdfDocument({
      doc,
      fileName,
      title: `Rekap Pajak ${tenant.name}`,
      shareText,
      customerWhatsapp: tenant.settings?.businessWhatsappNumber || undefined,
      mode: 'share_wa',
    });
    flashNotice(res.message);
  };

  const handleDownloadExcel = (onlySelectedMonth: boolean) => {
    const targetMonths = onlySelectedMonth ? [selectedMonth] : recap.months;
    const filename = onlySelectedMonth
      ? `rekap-pph-final-djp-${tenant.slug}-${selectedMonth.monthKey}.xls`
      : `rekap-pph-final-djp-${tenant.slug}-${selectedYear}-tahunan.xls`;

    downloadExcelWorkbook(filename, [
      {
        name: onlySelectedMonth ? `PPh ${selectedMonth.monthLabel}` : `Rekap PPh ${selectedYear}`,
        headers: [
          'Masa Pajak',
          'NPWP/NIK',
          'Jumlah Transaksi',
          'Omzet Bruto (Rp)',
          'Omzet Kumulatif (Rp)',
          'DPP Kena Pajak (Rp)',
          'PPh Final 0,5% (Rp)',
          'Jatuh Tempo Setor',
          'Status',
        ],
        rows: targetMonths.map((m) => [
          m.monthLabel,
          tenant.npwp16 || '-',
          m.orderCount,
          Number(new Decimal(m.grossTurnover).toFixed(0)),
          Number(new Decimal(m.cumulativeAfter).toFixed(0)),
          Number(new Decimal(m.taxableTurnover).toFixed(0)),
          Number(new Decimal(m.pphFinalPayable).toFixed(0)),
          m.dueDateLabel,
          m.statusLabel,
        ]),
      },
      {
        name: `Rincian Harian ${selectedMonth.monthLabel.slice(0, 12)}`,
        headers: ['Tanggal', 'Jumlah Trx', 'Omzet Bruto (Rp)', 'Pajak Dipisahkan PB1/PPN (Rp)'],
        rows: dailyRows.map((d) => [
          d.dateLabel,
          d.orderCount,
          Number(new Decimal(d.grossTurnover).toFixed(0)),
          Number(new Decimal(d.taxExcluded).toFixed(0)),
        ]),
      },
    ]);

    flashNotice(
      onlySelectedMonth
        ? `Excel DJP masa pajak ${selectedMonth.monthLabel} berhasil diunduh.`
        : `Excel rekapitulasi tahunan ${selectedYear} siap kirim DJP berhasil diunduh.`
    );
  };

  const handleDownloadJson = () => {
    const json = buildDjpPphFinalJson({
      tenantName: tenant.name,
      npwp16: tenant.npwp16,
      nitku22: tenant.nitku22,
      address: tenant.address,
      recap,
      selectedMonthIndex: selectedMonth.monthIndex,
    });
    const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `coretax-pph-final-${tenant.slug}-${selectedMonth.monthKey}.json`;
    link.click();
    URL.revokeObjectURL(url);
    flashNotice(`Arsip JSON Coretax masa pajak ${selectedMonth.monthLabel} berhasil diunduh.`);
  };

  const handleCopyBillingCode = async () => {
    const summaryText = [
      `KAP: ${DJP_KAP_PPH_FINAL} (PPh Final)`,
      `KJS: ${DJP_KJS_UMKM_SETOR_SENDIRI} (UMKM Setor Sendiri PP 20/2026)`,
      `NPWP/NIK: ${tenant.npwp16 || '-'}`,
      `Masa Pajak: ${selectedMonth.monthLabel}`,
      `Omzet Bruto: ${formatRupiah(selectedMonth.grossTurnover)}`,
      `DPP Kena Pajak: ${formatRupiah(selectedMonth.taxableTurnover)}`,
      `PPh Final 0,5% Terutang: ${formatRupiah(selectedMonth.pphFinalPayable)}`,
      `Jatuh Tempo Setor: ${selectedMonth.dueDateLabel}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(summaryText);
      flashNotice('Rincian kode e-Billing DJP (KAP 411128 / KJS 420) berhasil disalin.');
    } catch {
      flashNotice('Salin manual: KAP 411128 · KJS 420.');
    }
  };

  const yearOptions = Array.from(
    new Set([defaultPeriod.year - 1, defaultPeriod.year, defaultPeriod.year + 1, 2026])
  ).sort((a, b) => b - a);

  return (
    <AppShell
      title="Kepatuhan Pajak (PPh Final 0,5%)"
      subtitle="Hitung otomatis PPh Final UMKM 0,5% berdasarkan omzet bulanan & buat laporan rekapitulasi siap kirim ke DJP"
      primaryAction={
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="tax-share-pdf-wa-btn"
            onClick={() => void handleSharePdfWa()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap"
          >
            <Share2 className="w-4 h-4" strokeWidth={1.75} />
            <span>Bagikan PDF ke WA</span>
          </button>
          <button
            type="button"
            data-testid="djp-download-pdf-btn"
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
          >
            <Download className="w-4 h-4" strokeWidth={1.75} />
            <span>Unduh Rekap PDF</span>
          </button>
        </div>
      }
    >
      <div data-testid="tax-compliance-page" className="space-y-6">
        {notice && (
          <div
            role="status"
            data-testid="tax-compliance-notice"
            className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 text-xs font-medium text-emerald-900 flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" strokeWidth={1.75} />
            <span>{notice}</span>
          </div>
        )}

        {/* Top Control Bar: Fiscal Year, Masa Pajak, Entity Badge & Export Tools */}
        <section className="bg-white border border-stone-200 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-stone-500" strokeWidth={1.75} />
              <label htmlFor="pph-year-select" className="text-xs font-semibold text-stone-700">
                Tahun Pajak
              </label>
              <select
                id="pph-year-select"
                data-testid="pph-year-select"
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                className="px-2.5 py-1.5 text-xs font-mono font-semibold text-stone-900 bg-stone-50 border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              >
                {yearOptions.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="pph-month-select" className="text-xs font-semibold text-stone-700">
                Masa Pajak
              </label>
              <select
                id="pph-month-select"
                data-testid="pph-month-select"
                value={selectedMonth.monthIndex}
                onChange={(e) => setSelectedMonthIndex(Number(e.target.value))}
                className="px-2.5 py-1.5 text-xs font-semibold text-stone-900 bg-stone-50 border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              >
                {INDONESIAN_MONTHS.map((label, idx) => (
                  <option key={label} value={idx + 1}>
                    {label} {selectedYear}
                  </option>
                ))}
              </select>
            </div>

            {new Decimal(tenant.cumulativeTurnoverPriorMonths || '0').gt(0) && (
              <label className="inline-flex items-center gap-1.5 text-xs text-stone-700 cursor-pointer pl-1">
                <input
                  type="checkbox"
                  checked={includePriorYtd}
                  onChange={(e) => setIncludePriorYtd(e.target.checked)}
                  className="rounded border-stone-300 text-emerald-600 focus:ring-emerald-600"
                />
                <span>Sertakan saldo omzet awal ({formatRupiah(tenant.cumulativeTurnoverPriorMonths)})</span>
              </label>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="djp-export-excel-btn"
              onClick={() => handleDownloadExcel(false)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-stone-800 bg-white hover:bg-stone-50 border border-stone-300 rounded-lg transition-colors"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
              <span>Ekspor Excel DJP (12 Bln)</span>
            </button>
            <button
              type="button"
              data-testid="djp-export-json-btn"
              onClick={handleDownloadJson}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-stone-800 bg-white hover:bg-stone-50 border border-stone-300 rounded-lg transition-colors"
            >
              <FileJson className="w-3.5 h-3.5 text-stone-600" strokeWidth={1.75} />
              <span>JSON Coretax</span>
            </button>
            <button
              type="button"
              data-testid="djp-copy-billing-btn"
              onClick={() => void handleCopyBillingCode()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors"
            >
              <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Salin e-Billing 411128/420</span>
            </button>
          </div>
        </section>

        {/* Entity Eligibility Notice (for Freelance / Kost / CV / PT Biasa) */}
        {!recap.isEligibleFinal05 && recap.ineligibilityReason && (
          <div
            role="note"
            className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex items-start gap-3 text-xs text-amber-950"
          >
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" strokeWidth={1.75} />
            <div className="space-y-1">
              <p className="font-bold">Catatan Regulasi DJP untuk Entitas / Bidang Usaha Anda</p>
              <p className="leading-relaxed">{recap.ineligibilityReason}</p>
              <p className="text-amber-900">
                Rekapitulasi omzet bulanan tetap kami susun rapi di bawah ini sebagai lampiran pencatatan SPT Anda.
              </p>
            </div>
          </div>
        )}

        {/* 4-Column Hairline KPI Strip for Selected Masa Pajak */}
        <section className="bg-white border border-stone-200 rounded-xl overflow-hidden">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-stone-200">
            <div className="p-5">
              <p className="text-xs font-medium text-stone-500">
                Omzet Bruto · {selectedMonth.monthLabel}
              </p>
              <p
                data-testid="pph-selected-month-turnover"
                className="text-2xl font-bold font-mono tabular-nums text-stone-900 mt-1.5"
              >
                {formatRupiah(selectedMonth.grossTurnover)}
              </p>
              <p className="text-[11px] text-stone-500 mt-1">
                {selectedMonth.orderCount} transaksi lunas (non-PB1/PPN)
              </p>
            </div>

            <div className="p-5">
              <p className="text-xs font-medium text-stone-500">Akumulasi Omzet YTD ({selectedYear})</p>
              <p
                data-testid="pph-ytd-turnover"
                className="text-2xl font-bold font-mono tabular-nums text-stone-900 mt-1.5"
              >
                {formatRupiah(selectedMonth.cumulativeAfter)}
              </p>
              <p className="text-[11px] text-stone-500 mt-1">
                {recap.hasWpOpExemption500M
                  ? `Sisa kuota bebas Rp500jt: ${formatRupiah(recap.remainingWpOpExemption)}`
                  : 'Entitas ' + tenant.taxEntity + ' · Batas UMKM Rp4,8M'}
              </p>
            </div>

            <div className="p-5 bg-emerald-50/40">
              <p className="text-xs font-semibold text-emerald-800">
                PPh Final 0,5% Terutang ({selectedMonth.monthShortName})
              </p>
              <p
                data-testid="pph-selected-month-payable"
                className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1.5"
              >
                {formatRupiah(selectedMonth.pphFinalPayable)}
              </p>
              <p className="text-[11px] text-stone-600 mt-1">
                DPP Kena Pajak: <span className="font-mono tabular-nums">{formatRupiah(selectedMonth.taxableTurnover)}</span>
              </p>
            </div>

            <div className="p-5">
              <p className="text-xs font-medium text-stone-500">Kode Setoran &amp; Jatuh Tempo DJP</p>
              <p className="text-xl font-bold font-mono tabular-nums text-stone-900 mt-1.5">
                {selectedMonth.kap} / {selectedMonth.kjs}
              </p>
              <p className="text-[11px] text-stone-500 mt-1">
                Batas setor: <strong className="text-stone-800">{selectedMonth.dueDateLabel}</strong>
              </p>
            </div>
          </div>

          {/* WP OP Rp500 Juta Cumulative Progress Bar (PP 20/2026) */}
          {recap.hasWpOpExemption500M && (
            <div className="px-5 py-4 border-t border-stone-200 bg-stone-50/60 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-stone-800">
                  Pelacak Batas Bebas PPh Final WP Orang Pribadi (PP No. 20 Tahun 2026: Rp500.000.000/tahun)
                </span>
                <span className="font-mono font-semibold tabular-nums text-stone-900">
                  {recap.exemptionUsedPct}% terpakai
                </span>
              </div>
              <div className="w-full h-2.5 bg-stone-200 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    recap.exemptionUsedPct >= 95 ? 'bg-amber-500' : 'bg-emerald-600'
                  }`}
                  style={{ width: `${Math.min(100, recap.exemptionUsedPct)}%` }}
                />
              </div>
              <p className="text-[11px] text-stone-500">
                Selama akumulasi omzet setahun belum melewati Rp500 juta, PPh Final terutang otomatis{' '}
                <strong>Rp0</strong>. Tarif <strong>0,5%</strong> hanya dikenakan atas kelebihan omzet di atas Rp500 juta.
              </p>
            </div>
          )}
        </section>

        {/* Manual Off-App Turnover Adjustment Strip */}
        <section className="bg-white border border-stone-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-0.5">
            <h2 className="text-sm font-bold text-stone-900">
              Penyesuaian Omzet Luar Aplikasi ({selectedMonth.monthLabel})
            </h2>
            <p className="text-xs text-stone-600 max-w-[65ch]">
              Punya penjualan manual/marketplace di luar KasirAkun? Tambahkan di sini agar laporan
              rekapitulasi ke DJP mencakup 100% omzet bruto usaha Anda.
            </p>
          </div>

          {!editingManualMonth ? (
            <div className="flex items-center gap-3 shrink-0">
              <span className="text-xs font-mono tabular-nums text-stone-700">
                Saat ini: <strong>{formatRupiah(selectedMonth.manualAdjustment)}</strong>
              </span>
              <button
                type="button"
                data-testid="pph-edit-manual-btn"
                onClick={handleOpenManualEditor}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-stone-800 bg-stone-100 hover:bg-stone-200 border border-stone-200 rounded-lg transition-colors"
              >
                <PlusCircle className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
                <span>Ubah Omzet Tambahan</span>
              </button>
            </div>
          ) : (
            <form
              onSubmit={handleSaveManualAdjustment}
              className="flex flex-wrap items-center gap-2 shrink-0"
            >
              <input
                type="text"
                inputMode="numeric"
                data-testid="pph-manual-turnover-input"
                value={manualInputVal}
                onChange={(e) => setManualInputVal(e.target.value.replace(/\D/g, ''))}
                placeholder="Nominal Rp (mis. 5000000)"
                className="w-48 px-3 py-2 text-xs font-mono tabular-nums text-stone-900 bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
              <button
                type="submit"
                data-testid="pph-manual-turnover-save"
                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
              >
                <Save className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Simpan</span>
              </button>
              <button
                type="button"
                onClick={() => setEditingManualMonth(false)}
                className="px-3 py-2 text-xs font-medium text-stone-600 hover:bg-stone-100 rounded-lg"
              >
                Batal
              </button>
            </form>
          )}
        </section>

        {/* 12-Month PPh Final 0.5% Recapitulation Table */}
        <section
          data-testid="pph-monthly-recap-table"
          className="bg-white border border-stone-200 rounded-xl overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-stone-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-stone-900">
                Rekapitulasi Omzet &amp; PPh Final 0,5% Bulanan ({selectedYear})
              </h2>
              <p className="text-xs text-stone-500 mt-0.5">
                Klik salah satu bulan untuk melihat rincian harian dan mengunduh laporan masa pajak tersebut.
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-stone-600">
              Total PPh {selectedYear}:{' '}
              <strong className="text-emerald-700">
                {formatRupiah(recap.totalAnnualPphPayable)}
              </strong>
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-stone-50 border-b border-stone-200 text-[11px] font-semibold uppercase tracking-wide text-stone-500">
                  <th className="py-3 px-4">Masa Pajak</th>
                  <th className="py-3 px-3 text-right">Trx</th>
                  <th className="py-3 px-3 text-right">Omzet Bruto</th>
                  <th className="py-3 px-3 text-right">Akumulasi YTD</th>
                  <th className="py-3 px-3 text-right">Bebas 500jt</th>
                  <th className="py-3 px-3 text-right">DPP Kena Pajak</th>
                  <th className="py-3 px-3 text-right">PPh Final 0,5%</th>
                  <th className="py-3 px-3">Jatuh Tempo</th>
                  <th className="py-3 px-4 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {recap.months.map((row) => {
                  const isSelected = row.monthIndex === selectedMonth.monthIndex;
                  const hasPayable = new Decimal(row.pphFinalPayable).gt(0);
                  return (
                    <tr
                      key={row.monthKey}
                      data-testid={`pph-month-row-${row.monthIndex}`}
                      onClick={() => setSelectedMonthIndex(row.monthIndex)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-emerald-50/60'
                          : 'hover:bg-stone-50'
                      }`}
                    >
                      <td className="py-3 px-4 font-semibold text-stone-900 whitespace-nowrap">
                        {row.monthLabel}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-stone-600">
                        {row.orderCount}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-stone-900 whitespace-nowrap">
                        {formatRupiah(row.grossTurnover)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-stone-600 whitespace-nowrap">
                        {formatRupiah(row.cumulativeAfter)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-stone-500 whitespace-nowrap">
                        {formatRupiah(row.exemptPortion)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-stone-800 whitespace-nowrap">
                        {formatRupiah(row.taxableTurnover)}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono tabular-nums font-bold whitespace-nowrap ${
                          hasPayable ? 'text-emerald-700' : 'text-stone-500'
                        }`}
                      >
                        {formatRupiah(row.pphFinalPayable)}
                      </td>
                      <td className="py-3 px-3 font-mono text-[11px] text-stone-600 whitespace-nowrap">
                        {row.dueDateLabel}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <span
                          className={`inline-block text-[11px] font-semibold px-2 py-0.5 rounded border ${
                            row.status === 'WAJIB_SETOR'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : row.status === 'BEBAS_500JT'
                              ? 'bg-stone-100 text-stone-700 border-stone-200'
                              : row.status === 'NON_FINAL_05'
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-white text-stone-400 border-stone-200'
                          }`}
                        >
                          {row.statusLabel}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-stone-900 text-white font-semibold">
                  <td className="py-3 px-4">TOTAL TAHUN {selectedYear}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">
                    {recap.totalOrders}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                    {formatRupiah(recap.totalAnnualGrossTurnover)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                    {formatRupiah(recap.totalAnnualGrossTurnover)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                    {formatRupiah(recap.totalExemptPortion)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                    {formatRupiah(recap.totalTaxableTurnover)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-300 whitespace-nowrap">
                    {formatRupiah(recap.totalAnnualPphPayable)}
                  </td>
                  <td colSpan={2} className="py-3 px-4 text-right text-[11px] text-stone-300">
                    KAP {DJP_KAP_PPH_FINAL} · KJS {DJP_KJS_UMKM_SETOR_SENDIRI}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>

        {/* Bottom 2-Column Section: Daily Breakdown + DJP Submission Guide */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Selected Month Daily Breakdown */}
          <div className="lg:col-span-7 bg-white border border-stone-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-stone-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-emerald-700" strokeWidth={1.75} />
                <h3 className="text-sm font-bold text-stone-900">
                  Rincian Omzet Harian · {selectedMonth.monthLabel}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => handleDownloadExcel(true)}
                className="text-xs font-semibold text-emerald-700 hover:underline"
              >
                Excel Bulan Ini
              </button>
            </div>
            {dailyRows.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <p className="text-xs font-medium text-stone-600">
                  Belum ada transaksi lunas pada masa pajak {selectedMonth.monthLabel}.
                </p>
                <p className="text-[11px] text-stone-500">
                  Setiap transaksi lunas di Kasir POS otomatis tercatat harian di sini sebagai lampiran DJP.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-stone-50 border-b border-stone-200 text-[11px] font-semibold text-stone-500">
                      <th className="py-2.5 px-4">Tanggal</th>
                      <th className="py-2.5 px-3 text-right">Jumlah Trx</th>
                      <th className="py-2.5 px-3 text-right">Omzet Bruto</th>
                      <th className="py-2.5 px-4 text-right">Pajak Dipisahkan (PB1/PPN)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {dailyRows.map((d) => (
                      <tr key={d.dateIso}>
                        <td className="py-2.5 px-4 font-mono text-stone-800">{d.dateLabel}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-stone-600">
                          {d.orderCount}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-stone-900">
                          {formatRupiah(d.grossTurnover)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-stone-500">
                          {formatRupiah(d.taxExcluded)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* DJP Filing Checklist & Identity Summary */}
          <div className="lg:col-span-5 bg-white border border-stone-200 rounded-xl p-5 space-y-4">
            <div className="flex items-start gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0">
                <Landmark className="w-4 h-4" strokeWidth={1.75} />
              </div>
              <div>
                <h3 className="text-sm font-bold text-stone-900">
                  Panduan Setor &amp; Lapor ke Coretax DJP
                </h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  Data identitas wajib pajak dan langkah praktis pelaporan bulanan
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-stone-200 bg-stone-50 p-3.5 space-y-1.5 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-stone-500">Nama Usaha</span>
                <span className="font-semibold text-stone-900 text-right">{tenant.name}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-stone-500">NPWP 16-Digit / NIK</span>
                <span className="font-mono text-stone-900">{tenant.npwp16 || 'Belum diisi'}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-stone-500">Entitas Pajak</span>
                <span className="font-semibold text-stone-900">{tenant.taxEntity}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-stone-500">KAP / KJS e-Billing</span>
                <span className="font-mono font-bold text-emerald-700">
                  {DJP_KAP_PPH_FINAL} / {DJP_KJS_UMKM_SETOR_SENDIRI}
                </span>
              </div>
            </div>

            <ol className="space-y-2 text-xs text-stone-600 list-decimal pl-4 leading-relaxed">
              <li>
                Unduh <strong>Rekap DJP (PDF)</strong> atau <strong>Excel DJP</strong> untuk arsip
                peredaran bruto bulanan Anda.
              </li>
              <li>
                Jika PPh Final 0,5% terutang lebih dari Rp0, buat Kode Billing di Portal Coretax DJP
                dengan KAP <span className="font-mono font-semibold text-stone-900">411128</span> dan
                KJS <span className="font-mono font-semibold text-stone-900">420</span> paling lambat{' '}
                <strong>{selectedMonth.dueDateLabel}</strong>.
              </li>
              <li>
                Jika omzet WP Orang Pribadi kumulatif masih di bawah Rp500 juta, tidak ada pajak yang
                perlu disetor (tetap simpan file PDF/Excel rekapitulasi ini untuk lampiran SPT Tahunan).
              </li>
            </ol>

            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-stone-100">
              <button
                type="button"
                onClick={() => navigate('/settings/custom-fields')}
                className="px-3 py-1.5 text-xs font-semibold text-stone-700 bg-stone-100 hover:bg-stone-200 rounded-lg transition-colors"
              >
                Lengkapi NPWP / Entitas
              </button>
              {hasAddOn('ADDON_TAX_CORETAX') && (
                <button
                  type="button"
                  onClick={() => navigate('/tax')}
                  className="px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors"
                >
                  Buka Coretax &amp; Pajak Daerah
                </button>
              )}
            </div>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
