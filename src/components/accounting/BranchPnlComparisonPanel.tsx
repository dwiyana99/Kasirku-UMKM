import React, { useMemo, useState } from 'react';
import Decimal from 'decimal.js';
import {
  Building2,
  FileDown,
  FileSpreadsheet,
  MessageCircle,
} from 'lucide-react';
import { computeMonthlyBranchPnlComparison } from '../../lib/accounting/reconciliation-and-branch-pnl';
import { downloadExcelWorkbook } from '../../lib/export/excel-spreadsheet';
import {
  buildStructuredReportPdfDoc,
  slugifyPdfFilenamePart,
} from '../../lib/pdf/pdf-share-service';
import { formatRupiah } from '../../lib/pos/checkout-service';
import { buildFinancialReportPublicDocPayload } from '../../lib/whatsapp/doc-payload-builders';
import type { PublicShareDocumentPayload } from '../../lib/whatsapp/shareable-wa-doc';
import type { Branch, OperationalExpense, Order, Tenant } from '../../types/domain';

interface BranchPnlComparisonPanelProps {
  tenant: Tenant;
  branches: Branch[];
  orders: Order[];
  expenses: OperationalExpense[];
  onShareViaWa: (args: {
    title: string;
    periodLabel: string;
    highlights: string[];
    payload: PublicShareDocumentPayload;
  }) => void;
  onNotify?: (msg: string) => void;
}

export function BranchPnlComparisonPanel({
  tenant,
  branches,
  orders,
  expenses,
  onShareViaWa,
  onNotify,
}: BranchPnlComparisonPanelProps) {
  const defaultMonth = useMemo(() => {
    const latestOrderDate = orders[0]?.createdAt?.slice(0, 7);
    return latestOrderDate || new Date().toISOString().slice(0, 7);
  }, [orders]);

  const [periodMonth, setPeriodMonth] = useState(defaultMonth);
  const [showAllMonths, setShowAllMonths] = useState(false);

  const report = useMemo(
    () =>
      computeMonthlyBranchPnlComparison({
        branches,
        orders,
        expenses,
        periodMonth: showAllMonths ? '' : periodMonth,
        fallbackBranchName: tenant.name,
      }),
    [branches, orders, expenses, periodMonth, showAllMonths, tenant.name]
  );

  const periodLabel = showAllMonths ? 'Semua Periode (Akumulasi)' : `Bulan ${periodMonth}`;

  const handleDownloadExcel = () => {
    const filename = `Laba-Rugi-Cabang-${slugifyPdfFilenamePart(tenant.name)}-${
      showAllMonths ? 'semua' : periodMonth
    }.xls`;
    downloadExcelWorkbook(filename, [
      {
        name: 'Laba Rugi Per Cabang',
        headers: [
          'Kode Cabang',
          'Nama Cabang',
          'Jumlah Transaksi',
          'Omzet (Rp)',
          'HPP / Modal Barang (Rp)',
          'Laba Kotor (Rp)',
          'Biaya Operasional (Rp)',
          'Laba Bersih (Rp)',
          'Margin Bersih (%)',
        ],
        rows: [
          ...report.rows.map((r) => [
            r.branchCode,
            r.branchName,
            r.orderCount,
            Number(new Decimal(r.grossSales).toFixed(0)),
            Number(new Decimal(r.totalCogs).toFixed(0)),
            Number(new Decimal(r.grossProfit).toFixed(0)),
            Number(new Decimal(r.operationalExpenses).toFixed(0)),
            Number(new Decimal(r.netProfit).toFixed(0)),
            `${r.netMarginPct}%`,
          ]),
          [
            'TOTAL',
            'KONSOLIDASI SEMUA CABANG',
            report.totals.orderCount,
            Number(new Decimal(report.totals.grossSales).toFixed(0)),
            Number(new Decimal(report.totals.totalCogs).toFixed(0)),
            Number(new Decimal(report.totals.grossProfit).toFixed(0)),
            Number(new Decimal(report.totals.operationalExpenses).toFixed(0)),
            Number(new Decimal(report.totals.netProfit).toFixed(0)),
            `${report.totals.netMarginPct}%`,
          ],
        ],
      },
    ]);
    onNotify?.(`File Excel "${filename}" berhasil diunduh.`);
  };

  const handleDownloadPdf = () => {
    const doc = buildStructuredReportPdfDoc({
      tenantName: tenant.name,
      reportTitle: 'Laporan Perbandingan Laba Rugi Antar Cabang',
      periodLabel,
      kpis: [
        { label: 'Total Cabang', value: `${report.rows.length} cabang` },
        { label: 'Total Omzet', value: formatRupiah(report.totals.grossSales) },
        { label: 'Total Biaya', value: formatRupiah(report.totals.operationalExpenses) },
        { label: 'Total Laba Bersih', value: formatRupiah(report.totals.netProfit) },
      ],
      sections: [
        {
          title: 'Perbandingan Kinerja per Cabang',
          rows: [
            ...report.rows.map((r) => ({
              label: `${r.branchName} (${r.orderCount} trx · Margin ${r.netMarginPct}%)`,
              value: `Omzet ${formatRupiah(r.grossSales)} | Laba ${formatRupiah(r.netProfit)}`,
            })),
            {
              label: `TOTAL KONSOLIDASI (${report.totals.orderCount} trx · Margin ${report.totals.netMarginPct}%)`,
              value: formatRupiah(report.totals.netProfit),
              bold: true,
              tone: 'positive',
            },
          ],
        },
      ],
    });
    const filename = `Laba-Rugi-Cabang-${slugifyPdfFilenamePart(tenant.name)}-${
      showAllMonths ? 'semua' : periodMonth
    }.pdf`;
    doc.save(filename);
    onNotify?.(`File PDF "${filename}" berhasil diunduh.`);
  };

  const handleShareWa = () => {
    const payload = buildFinancialReportPublicDocPayload({
      tenant,
      documentNumber: `PNL-CBG-${(showAllMonths ? 'ALL' : periodMonth).replace(/-/g, '')}`,
      title: 'Perbandingan Laba Rugi Antar Cabang',
      subtitle: periodLabel,
      kpis: [
        { label: 'Jumlah Cabang', value: `${report.rows.length} cabang` },
        { label: 'Omzet Konsolidasi', value: formatRupiah(report.totals.grossSales) },
        { label: 'Total Biaya', value: formatRupiah(report.totals.operationalExpenses) },
        {
          label: 'Laba Bersih Konsolidasi',
          value: formatRupiah(report.totals.netProfit),
          tone: new Decimal(report.totals.netProfit).gte(0) ? 'positive' : 'danger',
        },
      ],
      sections: [
        {
          title: `Rincian Laba Rugi per Cabang (${periodLabel})`,
          headers: ['Cabang', 'Trx', 'Omzet', 'HPP', 'Biaya', 'Laba Bersih', 'Margin'],
          rows: [
            ...report.rows.map((r) => ({
              cols: [
                r.branchName,
                r.orderCount,
                formatRupiah(r.grossSales),
                formatRupiah(r.totalCogs),
                formatRupiah(r.operationalExpenses),
                formatRupiah(r.netProfit),
                `${r.netMarginPct}%`,
              ],
            })),
            {
              cols: [
                'TOTAL KONSOLIDASI',
                report.totals.orderCount,
                formatRupiah(report.totals.grossSales),
                formatRupiah(report.totals.totalCogs),
                formatRupiah(report.totals.operationalExpenses),
                formatRupiah(report.totals.netProfit),
                `${report.totals.netMarginPct}%`,
              ],
              bold: true,
            },
          ],
        },
      ],
    });

    onShareViaWa({
      title: 'Laporan Laba Rugi Per Cabang',
      periodLabel,
      highlights: [
        `Jumlah Cabang: ${report.rows.length} cabang`,
        `Total Omzet: ${formatRupiah(report.totals.grossSales)}`,
        `Total Laba Bersih: ${formatRupiah(report.totals.netProfit)} (Margin ${report.totals.netMarginPct}%)`,
      ],
      payload,
    });
  };

  return (
    <div className="space-y-6" data-testid="branch-pnl-comparison-panel">
      {/* Header & Period Filter */}
      <div className="bg-white border border-stone-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-stone-900 flex items-center gap-2">
            <Building2 className="w-4 h-4 text-emerald-700" strokeWidth={1.75} />
            <span>Laporan Perbandingan Untung Rugi Antar Cabang</span>
          </h2>
          <p className="text-xs text-stone-500 mt-0.5">
            Bandingkan omzet, modal barang (HPP), biaya operasional, dan margin untung bersih tiap cabang per bulan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            value={periodMonth}
            disabled={showAllMonths}
            onChange={(e) => setPeriodMonth(e.target.value)}
            className="px-3 py-1.5 text-xs font-mono border border-stone-300 rounded-lg bg-white disabled:bg-stone-100"
          />
          <label className="inline-flex items-center gap-1.5 text-xs text-stone-700 px-2.5 py-1.5 border border-stone-200 rounded-lg bg-stone-50 cursor-pointer">
            <input
              type="checkbox"
              checked={showAllMonths}
              onChange={(e) => setShowAllMonths(e.target.checked)}
              className="rounded border-stone-300 text-emerald-600 focus:ring-emerald-600"
            />
            <span>Semua Bulan</span>
          </label>
          <button
            type="button"
            data-testid="branch-pnl-excel-btn"
            onClick={handleDownloadExcel}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-stone-700 bg-white hover:bg-stone-50 border border-stone-200 rounded-lg"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
            <span>Excel</span>
          </button>
          <button
            type="button"
            data-testid="branch-pnl-pdf-btn"
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-stone-700 bg-white hover:bg-stone-50 border border-stone-200 rounded-lg"
          >
            <FileDown className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
            <span>PDF</span>
          </button>
          <button
            type="button"
            data-testid="branch-pnl-wa-btn"
            onClick={handleShareWa}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg"
          >
            <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Kirim WA</span>
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-stone-200 border border-stone-200 rounded-xl overflow-hidden">
        <div className="bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
            Omzet Konsolidasi
          </p>
          <p className="mt-1 font-mono text-lg font-bold tabular-nums text-stone-900">
            {formatRupiah(report.totals.grossSales)}
          </p>
          <p className="text-[11px] text-stone-500 mt-0.5">{report.totals.orderCount} transaksi lunas</p>
        </div>
        <div className="bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
            Total Modal Barang (HPP)
          </p>
          <p className="mt-1 font-mono text-lg font-bold tabular-nums text-stone-900">
            {formatRupiah(report.totals.totalCogs)}
          </p>
          <p className="text-[11px] text-stone-500 mt-0.5">
            Laba Kotor: {formatRupiah(report.totals.grossProfit)}
          </p>
        </div>
        <div className="bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
            Biaya Operasional
          </p>
          <p className="mt-1 font-mono text-lg font-bold tabular-nums text-rose-700">
            {formatRupiah(report.totals.operationalExpenses)}
          </p>
          <p className="text-[11px] text-stone-500 mt-0.5">Listrik, gaji, sewa, dll.</p>
        </div>
        <div className="bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
            Untung Bersih Total
          </p>
          <p className="mt-1 font-mono text-lg font-bold tabular-nums text-emerald-700">
            {formatRupiah(report.totals.netProfit)}
          </p>
          <p className="text-[11px] text-stone-500 mt-0.5 font-mono tabular-nums">
            Margin Bersih: {report.totals.netMarginPct}%
          </p>
        </div>
      </div>

      {/* Comparison Table */}
      <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-stone-50 border-b border-stone-200 text-[11px] uppercase tracking-wider text-stone-500">
                <th className="px-4 py-3">Cabang / Outlet</th>
                <th className="px-4 py-3 text-right">Trx</th>
                <th className="px-4 py-3 text-right">Omzet</th>
                <th className="px-4 py-3 text-right">Modal (HPP)</th>
                <th className="px-4 py-3 text-right">Laba Kotor</th>
                <th className="px-4 py-3 text-right">Biaya Usaha</th>
                <th className="px-4 py-3 text-right">Laba Bersih</th>
                <th className="px-4 py-3 text-right">Margin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {report.rows.map((row) => {
                const netDec = new Decimal(row.netProfit);
                return (
                  <tr key={row.branchId} className="hover:bg-stone-50/70">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-stone-900">{row.branchName}</p>
                      <p className="text-[11px] font-mono text-stone-500">{row.branchCode}</p>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-stone-700">
                      {row.orderCount}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-stone-900">
                      {formatRupiah(row.grossSales)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-stone-600">
                      {formatRupiah(row.totalCogs)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-stone-800">
                      {formatRupiah(row.grossProfit)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-rose-700">
                      {formatRupiah(row.operationalExpenses)}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono font-bold tabular-nums ${
                        netDec.gte(0) ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {formatRupiah(row.netProfit)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-stone-700">
                      {row.netMarginPct}%
                    </td>
                  </tr>
                );
              })}
              <tr className="bg-stone-50 border-t border-stone-200 font-bold text-stone-900">
                <td className="px-4 py-3">TOTAL KONSOLIDASI</td>
                <td className="px-4 py-3 text-right font-mono tabular-nums">
                  {report.totals.orderCount}
                </td>
                <td className="px-4 py-3 text-right font-mono tabular-nums">
                  {formatRupiah(report.totals.grossSales)}
                </td>
                <td className="px-4 py-3 text-right font-mono tabular-nums">
                  {formatRupiah(report.totals.totalCogs)}
                </td>
                <td className="px-4 py-3 text-right font-mono tabular-nums">
                  {formatRupiah(report.totals.grossProfit)}
                </td>
                <td className="px-4 py-3 text-right font-mono tabular-nums text-rose-700">
                  {formatRupiah(report.totals.operationalExpenses)}
                </td>
                <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700">
                  {formatRupiah(report.totals.netProfit)}
                </td>
                <td className="px-4 py-3 text-right font-mono tabular-nums">
                  {report.totals.netMarginPct}%
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
