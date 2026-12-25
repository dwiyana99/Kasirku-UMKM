import React, { useMemo, useState } from 'react';
import Decimal from 'decimal.js';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Landmark,
  MessageCircle,
} from 'lucide-react';
import {
  computeQrisBankReconciliation,
} from '../../lib/accounting/reconciliation-and-branch-pnl';
import { downloadExcelWorkbook } from '../../lib/export/excel-spreadsheet';
import { formatRupiah } from '../../lib/pos/checkout-service';
import { buildFinancialReportPublicDocPayload } from '../../lib/whatsapp/doc-payload-builders';
import type { PublicShareDocumentPayload } from '../../lib/whatsapp/shareable-wa-doc';
import type { Order, Tenant } from '../../types/domain';

interface QrisBankReconciliationPanelProps {
  tenant: Tenant;
  orders: Order[];
  onShareViaWa: (args: {
    title: string;
    periodLabel: string;
    highlights: string[];
    payload: PublicShareDocumentPayload;
  }) => void;
  onNotify?: (msg: string) => void;
}

export function QrisBankReconciliationPanel({
  tenant,
  orders,
  onShareViaWa,
  onNotify,
}: QrisBankReconciliationPanelProps) {
  const todayYmd = new Date().toISOString().slice(0, 10);
  const firstOfMonthYmd = `${todayYmd.slice(0, 8)}01`;

  const [dateFrom, setDateFrom] = useState(firstOfMonthYmd);
  const [dateTo, setDateTo] = useState(todayYmd);
  const [mdrPctInput, setMdrPctInput] = useState(() => {
    const raw = new Decimal(tenant.settings?.qrisMdrRate || '0.007');
    return raw.times(100).toDecimalPlaces(2).toString();
  });
  const [actualMutationInput, setActualMutationInput] = useState('');

  const effectiveMdrRate = useMemo(() => {
    try {
      const pct = new Decimal(mdrPctInput || '0');
      if (pct.isFinite() && pct.gte(0) && pct.lte(10)) {
        return pct.div(100).toFixed(4);
      }
    } catch {
      // fallback
    }
    return '0.0070';
  }, [mdrPctInput]);

  const recon = useMemo(
    () =>
      computeQrisBankReconciliation({
        orders,
        dateFromYmd: dateFrom,
        dateToYmd: dateTo,
        qrisMdrRate: effectiveMdrRate,
        actualBankMutationInput: actualMutationInput,
      }),
    [orders, dateFrom, dateTo, effectiveMdrRate, actualMutationInput]
  );

  const handleDownloadExcel = () => {
    const filename = `Rekonsiliasi-Bank-QRIS-${dateFrom}-sd-${dateTo}.xls`;
    downloadExcelWorkbook(filename, [
      {
        name: 'Ringkasan Rekonsiliasi',
        headers: ['Komponen', 'Nominal / Keterangan'],
        rows: [
          ['Periode', recon.periodLabel],
          ['Penjualan QRIS Bruto', Number(new Decimal(recon.qrisGrossTotal).toFixed(0))],
          ['Jumlah Transaksi QRIS', recon.qrisOrderCount],
          ['Tarif MDR QRIS (%)', `${new Decimal(recon.qrisMdrRate).times(100).toFixed(2)}%`],
          ['Estimasi Potongan MDR', Number(new Decimal(recon.estimatedMdrFee).toFixed(0))],
          ['Estimasi Cair QRIS Bersih', Number(new Decimal(recon.expectedQrisNetSettlement).toFixed(0))],
          ['Transfer Bank / Kartu / VA', Number(new Decimal(recon.bankTransferTotal).toFixed(0))],
          ['Total Seharusnya Masuk Rekening', Number(new Decimal(recon.totalExpectedBankInflow).toFixed(0))],
          [
            'Mutasi Bank Aktual (Input)',
            recon.actualBankMutationAmount !== null
              ? Number(new Decimal(recon.actualBankMutationAmount).toFixed(0))
              : 'Belum diisi',
          ],
          ['Selisih Rekonsiliasi', Number(new Decimal(recon.varianceAmount).toFixed(0))],
          ['Status', recon.status],
        ],
      },
      {
        name: 'Rincian Transaksi Non-Tunai',
        headers: ['No. Nota', 'Tanggal', 'Pelanggan', 'Metode', 'Ref Gateway', 'Nominal (Rp)'],
        rows: recon.matchedOrders.map((o) => [
          o.orderNumber,
          o.createdAt.slice(0, 16).replace('T', ' '),
          o.customerName,
          o.method,
          o.gatewayRefId || '-',
          Number(new Decimal(o.amount).toFixed(0)),
        ]),
      },
    ]);
    onNotify?.(`File Excel "${filename}" berhasil diunduh.`);
  };

  const handleShareWa = () => {
    const statusLabel =
      recon.status === 'MATCH'
        ? 'COCOK / PAS'
        : recon.status === 'SURPLUS'
        ? 'LEBIH (SURPLUS)'
        : recon.status === 'SHORTAGE'
        ? 'KURANG (SELISIH)'
        : 'MENUNGGU INPUT MUTASI';

    const payload = buildFinancialReportPublicDocPayload({
      tenant,
      documentNumber: `REKON-${dateTo.replace(/-/g, '')}`,
      title: 'Laporan Rekonsiliasi Mutasi Bank & QRIS',
      subtitle: `Periode ${recon.periodLabel}`,
      statusLabel,
      kpis: [
        { label: 'QRIS Bruto', value: formatRupiah(recon.qrisGrossTotal) },
        { label: 'Potongan MDR', value: `-${formatRupiah(recon.estimatedMdrFee)}` },
        {
          label: 'Seharusnya Masuk Bank',
          value: formatRupiah(recon.totalExpectedBankInflow),
          tone: 'positive',
        },
        {
          label: 'Selisih Mutasi',
          value:
            recon.actualBankMutationAmount !== null
              ? formatRupiah(recon.varianceAmount)
              : 'Belum diisi',
          tone:
            recon.status === 'MATCH'
              ? 'positive'
              : recon.status === 'SHORTAGE'
              ? 'danger'
              : 'warning',
        },
      ],
      sections: [
        {
          title: 'Ringkasan Pencocokan Settlement Bank & QRIS',
          headers: ['Komponen', 'Nominal'],
          rows: [
            { cols: [`Penjualan QRIS (${recon.qrisOrderCount} transaksi)`, formatRupiah(recon.qrisGrossTotal)] },
            { cols: [`Estimasi Potongan MDR (${new Decimal(recon.qrisMdrRate).times(100).toFixed(2)}%)`, `-${formatRupiah(recon.estimatedMdrFee)}`] },
            { cols: ['Cair QRIS Bersih', formatRupiah(recon.expectedQrisNetSettlement)] },
            { cols: [`Transfer Bank / VA / Kartu (${recon.bankTransferOrderCount} transaksi)`, formatRupiah(recon.bankTransferTotal)] },
            { cols: ['TOTAL SEHARUSNYA MASUK REKENING', formatRupiah(recon.totalExpectedBankInflow)], bold: true },
            {
              cols: [
                'Mutasi Aktual di Rekening Bank',
                recon.actualBankMutationAmount !== null
                  ? formatRupiah(recon.actualBankMutationAmount)
                  : 'Belum diinput',
              ],
            },
            {
              cols: ['Selisih (Aktual - Sistem)', formatRupiah(recon.varianceAmount)],
              bold: true,
            },
          ],
        },
        {
          title: 'Daftar Transaksi QRIS & Transfer Bank',
          headers: ['No. Nota', 'Tanggal', 'Pelanggan', 'Metode', 'Nominal'],
          rows: recon.matchedOrders.slice(0, 50).map((o) => ({
            cols: [
              o.orderNumber,
              o.createdAt.slice(0, 10),
              o.customerName,
              o.method,
              formatRupiah(o.amount),
            ],
          })),
        },
      ],
    });

    onShareViaWa({
      title: 'Laporan Rekonsiliasi Bank & QRIS',
      periodLabel: recon.periodLabel,
      highlights: [
        `QRIS Bruto (${recon.qrisOrderCount}x): ${formatRupiah(recon.qrisGrossTotal)}`,
        `Transfer Bank (${recon.bankTransferOrderCount}x): ${formatRupiah(recon.bankTransferTotal)}`,
        `Seharusnya Masuk Rekening: ${formatRupiah(recon.totalExpectedBankInflow)}`,
        `Status Pencocokan: ${statusLabel}`,
      ],
      payload,
    });
  };

  return (
    <div className="space-y-6" data-testid="qris-bank-reconciliation-panel">
      {/* Controls & Export Header */}
      <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-stone-900 flex items-center gap-2">
              <Landmark className="w-4 h-4 text-emerald-700" strokeWidth={1.75} />
              <span>Rekonsiliasi Mutasi Bank &amp; Settlement QRIS</span>
            </h2>
            <p className="text-xs text-stone-500 mt-0.5">
              Cocokkan dana QRIS (setelah potongan MDR) dan transfer bank di sistem dengan mutasi masuk pada rekening koran Anda.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="recon-download-excel-btn"
              onClick={handleDownloadExcel}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-stone-700 bg-white hover:bg-stone-50 border border-stone-200 rounded-lg"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
              <span>Unduh Excel</span>
            </button>
            <button
              type="button"
              data-testid="recon-share-wa-btn"
              onClick={handleShareWa}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg"
            >
              <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Kirim Link WA</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-stone-100">
          <div>
            <label className="block text-[11px] font-semibold text-stone-600 mb-1">Dari Tanggal</label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono border border-stone-300 rounded-lg bg-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-stone-600 mb-1">Sampai Tanggal</label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono border border-stone-300 rounded-lg bg-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-stone-600 mb-1">Tarif MDR QRIS (%)</label>
            <input
              type="number"
              step="0.05"
              min="0"
              max="5"
              value={mdrPctInput}
              onChange={(e) => setMdrPctInput(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono border border-stone-300 rounded-lg bg-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-stone-700 mb-1">
              Mutasi Masuk di Rekening Bank (Rp)
            </label>
            <input
              type="number"
              min="0"
              data-testid="recon-actual-bank-input"
              value={actualMutationInput}
              onChange={(e) => setActualMutationInput(e.target.value)}
              placeholder={`Target: ${new Decimal(recon.totalExpectedBankInflow).toFixed(0)}`}
              className="w-full px-3 py-2 text-xs font-mono border border-emerald-400 rounded-lg bg-white focus:outline-none focus:border-emerald-600"
            />
          </div>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-stone-200 border border-stone-200 rounded-xl overflow-hidden">
        <div className="bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
            QRIS Bruto ({recon.qrisOrderCount}x)
          </p>
          <p className="mt-1 font-mono text-lg font-bold tabular-nums text-stone-900">
            {formatRupiah(recon.qrisGrossTotal)}
          </p>
          <p className="text-[11px] text-stone-500 mt-0.5 font-mono tabular-nums">
            MDR: -{formatRupiah(recon.estimatedMdrFee)}
          </p>
        </div>
        <div className="bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
            Transfer Bank ({recon.bankTransferOrderCount}x)
          </p>
          <p className="mt-1 font-mono text-lg font-bold tabular-nums text-stone-900">
            {formatRupiah(recon.bankTransferTotal)}
          </p>
          <p className="text-[11px] text-stone-500 mt-0.5">Bebas potongan MDR</p>
        </div>
        <div className="bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
            Seharusnya Masuk Bank
          </p>
          <p
            data-testid="recon-expected-inflow"
            className="mt-1 font-mono text-lg font-bold tabular-nums text-emerald-700"
          >
            {formatRupiah(recon.totalExpectedBankInflow)}
          </p>
          <p className="text-[11px] text-stone-500 mt-0.5">QRIS Bersih + Transfer</p>
        </div>
        <div className="bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
            Status Selisih
          </p>
          {recon.status === 'PENDING' ? (
            <>
              <p className="mt-1 text-sm font-bold text-stone-700">Belum Dicocokkan</p>
              <button
                type="button"
                data-testid="recon-fill-exact-btn"
                onClick={() =>
                  setActualMutationInput(
                    new Decimal(recon.totalExpectedBankInflow).toDecimalPlaces(0).toString()
                  )
                }
                className="mt-1 text-[11px] font-semibold text-emerald-700 hover:underline"
              >
                Samakan dengan Sistem
              </button>
            </>
          ) : (
            <>
              <p
                data-testid="recon-status-label"
                className={`mt-1 font-mono text-lg font-bold tabular-nums flex items-center gap-1.5 ${
                  recon.status === 'MATCH'
                    ? 'text-emerald-700'
                    : recon.status === 'SURPLUS'
                    ? 'text-amber-700'
                    : 'text-rose-700'
                }`}
              >
                {recon.status === 'MATCH' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                )}
                <span>
                  {recon.status === 'MATCH'
                    ? 'COCOK / PAS'
                    : formatRupiah(recon.varianceAmount)}
                </span>
              </p>
              <p className="text-[11px] text-stone-500 mt-0.5">
                {recon.status === 'MATCH'
                  ? 'Mutasi bank sesuai catatan kasir'
                  : recon.status === 'SURPLUS'
                  ? 'Dana masuk lebih besar dari sistem'
                  : 'Cek settlement H+1 atau transfer tertunda'}
              </p>
            </>
          )}
        </div>
      </div>

      {/* Matched Transactions Table */}
      <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-stone-200 flex items-center justify-between">
          <h3 className="text-sm font-bold text-stone-900">
            Rincian Transaksi QRIS &amp; Transfer Bank ({recon.matchedOrders.length})
          </h3>
          <span className="text-xs text-stone-500 font-mono">{recon.periodLabel}</span>
        </div>
        {recon.matchedOrders.length === 0 ? (
          <div className="p-8 text-center text-xs text-stone-500">
            Tidak ada transaksi QRIS atau Transfer Bank lunas pada rentang tanggal ini. Coba perluas tanggal pencarian.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-stone-50 border-b border-stone-200 text-[11px] uppercase tracking-wider text-stone-500">
                  <th className="px-4 py-2.5">No. Nota</th>
                  <th className="px-4 py-2.5">Tanggal</th>
                  <th className="px-4 py-2.5">Pelanggan</th>
                  <th className="px-4 py-2.5">Metode</th>
                  <th className="px-4 py-2.5 text-right">Nominal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {recon.matchedOrders.slice(0, 40).map((ord) => (
                  <tr key={ord.orderId} className="hover:bg-stone-50/60">
                    <td className="px-4 py-2.5 font-mono font-semibold text-stone-900">
                      {ord.orderNumber}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-stone-600">
                      {ord.createdAt.slice(0, 16).replace('T', ' ')}
                    </td>
                    <td className="px-4 py-2.5 text-stone-800">{ord.customerName}</td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-stone-600">
                      {ord.method}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-stone-900">
                      {formatRupiah(ord.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
