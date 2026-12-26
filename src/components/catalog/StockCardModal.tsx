import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  FileDown,
  FileSpreadsheet,
  History,
  MessageCircle,
} from 'lucide-react';
import { ModalShell } from '../ui/ModalShell';
import {
  buildProductStockCard,
  exportStockCardToExcel,
  formatMovementTypeIndonesian,
} from '../../lib/inventory/stock-card-engine';
import {
  buildStructuredReportPdfDoc,
  deliverPdfDocument,
  slugifyPdfFilenamePart,
} from '../../lib/pdf/pdf-share-service';
import type { InventoryMovement, Product } from '../../types/domain';

interface StockCardModalProps {
  open: boolean;
  onClose: () => void;
  product: Product | null;
  movements: InventoryMovement[];
  tenantName: string;
}

export function StockCardModal({
  open,
  onClose,
  product,
  movements,
  tenantName,
}: StockCardModalProps) {
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [exportMsg, setExportMsg] = useState<string | null>(null);

  const report = useMemo(() => {
    if (!product) return null;
    return buildProductStockCard({
      product,
      inventoryMovements: movements,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
    });
  }, [product, movements, startDate, endDate]);

  if (!product || !report) return null;

  const periodLabel =
    startDate || endDate
      ? `${startDate || 'Awal'} s/d ${endDate || 'Hari Ini'}`
      : 'Semua Periode';

  const handleExportPdfOrWa = async (mode: 'download' | 'share_wa') => {
    const doc = buildStructuredReportPdfDoc({
      tenantName,
      reportTitle: `Kartu Stok & Pergerakan Barang: ${product.name}`,
      periodLabel,
      kpis: [
        {
          label: 'Stok Awal',
          value: `${Number(report.openingBalance).toLocaleString('id-ID')} ${product.unit}`,
        },
        {
          label: 'Jumlah Masuk',
          value: `+${Number(report.totalIn).toLocaleString('id-ID')} ${product.unit}`,
        },
        {
          label: 'Jumlah Keluar',
          value: `-${Number(report.totalOut).toLocaleString('id-ID')} ${product.unit}`,
        },
        {
          label: 'Sisa Stok Akhir',
          value: `${Number(report.closingBalance).toLocaleString('id-ID')} ${product.unit}`,
        },
      ],
      sections: [
        {
          title: `Riwayat Pergerakan (${report.rows.length} catatan)`,
          rows:
            report.rows.length > 0
              ? report.rows.slice(0, 60).map((entry) => {
                  const inQty = Number(entry.qtyIn);
                  const outQty = Number(entry.qtyOut);
                  const deltaLabel =
                    inQty > 0
                      ? `Masuk +${inQty.toLocaleString('id-ID')} ${product.unit}`
                      : outQty > 0
                      ? `Keluar -${outQty.toLocaleString('id-ID')} ${product.unit}`
                      : `0 ${product.unit}`;
                  return {
                    label: `${entry.createdAt.slice(0, 10)} · ${formatMovementTypeIndonesian(entry.movementType)} (${entry.notes || '-'})`.slice(
                      0,
                      68
                    ),
                    value: `${deltaLabel} | Sisa: ${Number(entry.runningBalance).toLocaleString('id-ID')} ${product.unit}`,
                    tone: inQty > 0 ? 'positive' : outQty > 0 ? 'negative' : 'neutral',
                  };
                })
              : [{ label: 'Belum ada pergerakan stok pada periode ini', value: '-' }],
        },
      ],
    });

    const fileName = `kartu-stok-${slugifyPdfFilenamePart(product.sku || product.name)}.pdf`;
    const shareText = `Kartu Stok ${product.name} (${tenantName})\nPeriode: ${periodLabel}\nMasuk: +${Number(report.totalIn).toLocaleString('id-ID')} ${product.unit} | Keluar: -${Number(report.totalOut).toLocaleString('id-ID')} ${product.unit} | Sisa Stok: ${Number(report.closingBalance).toLocaleString('id-ID')} ${product.unit}.`;
    const res = await deliverPdfDocument({
      doc,
      fileName,
      title: `Kartu Stok ${product.name}`,
      shareText,
      mode,
    });
    setExportMsg(res.message);
    window.setTimeout(() => setExportMsg(null), 4000);
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      closeOnEscape={true}
      headerId="stock-card-modal-title"
      testId="stock-card-modal"
      title={`Kartu Stok: ${product.name}`}
      subtitle={`SKU ${product.sku} · Satuan ${product.unit}`}
      maxWidthClass="max-w-4xl"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-stone-500 dark:text-stone-400">
            {exportMsg || `${report.rows.length} catatan pergerakan`}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="stock-card-export-excel-btn"
              onClick={() => {
                exportStockCardToExcel(report, tenantName);
                setExportMsg('File Excel Kartu Stok berhasil diunduh.');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-stone-700 dark:text-stone-200 bg-white dark:bg-stone-800 hover:bg-stone-50 border border-stone-200 dark:border-stone-700 rounded-lg"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
              <span>Excel</span>
            </button>
            <button
              type="button"
              data-testid="stock-card-export-pdf-btn"
              onClick={() => void handleExportPdfOrWa('download')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-stone-700 dark:text-stone-200 bg-white dark:bg-stone-800 hover:bg-stone-50 border border-stone-200 dark:border-stone-700 rounded-lg"
            >
              <FileDown className="w-3.5 h-3.5 text-rose-600" strokeWidth={1.75} />
              <span>PDF</span>
            </button>
            <button
              type="button"
              data-testid="stock-card-share-wa-btn"
              onClick={() => void handleExportPdfOrWa('share_wa')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
            >
              <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Kirim PDF via WA</span>
            </button>
          </div>
        </div>
      }
    >
      <div className="p-5 space-y-4">
        {/* Date Filter & KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="flex items-center gap-2">
            <div className="flex-1">
              <label
                htmlFor="stock-card-start"
                className="block text-[11px] font-medium text-stone-500 dark:text-stone-400 mb-1"
              >
                Dari Tanggal
              </label>
              <input
                id="stock-card-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-lg text-stone-900 dark:text-stone-100"
              />
            </div>
            <div className="flex-1">
              <label
                htmlFor="stock-card-end"
                className="block text-[11px] font-medium text-stone-500 dark:text-stone-400 mb-1"
              >
                Sampai Tanggal
              </label>
              <input
                id="stock-card-end"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-lg text-stone-900 dark:text-stone-100"
              />
            </div>
            {(startDate || endDate) && (
              <button
                type="button"
                onClick={() => {
                  setStartDate('');
                  setEndDate('');
                }}
                className="mt-4 px-2.5 py-1.5 text-xs font-medium text-stone-600 dark:text-stone-300 hover:underline whitespace-nowrap"
              >
                Reset
              </button>
            )}
          </div>

          <div className="grid grid-cols-4 gap-2 bg-stone-50 dark:bg-stone-900/60 border border-stone-200 dark:border-stone-800 rounded-xl p-2.5">
            <div>
              <p className="text-[10px] font-medium text-stone-500 dark:text-stone-400">Stok Awal</p>
              <p className="text-sm font-mono font-bold tabular-nums text-stone-800 dark:text-stone-100">
                {Number(report.openingBalance).toLocaleString('id-ID')}{' '}
                <span className="text-[10px] font-normal">{product.unit}</span>
              </p>
            </div>
            <div>
              <p className="text-[10px] font-medium text-emerald-700 dark:text-emerald-400">Jumlah Masuk</p>
              <p className="text-sm font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                +{Number(report.totalIn).toLocaleString('id-ID')}{' '}
                <span className="text-[10px] font-normal">{product.unit}</span>
              </p>
            </div>
            <div>
              <p className="text-[10px] font-medium text-rose-700 dark:text-rose-400">Jumlah Keluar</p>
              <p className="text-sm font-mono font-bold tabular-nums text-rose-700 dark:text-rose-400">
                -{Number(report.totalOut).toLocaleString('id-ID')}{' '}
                <span className="text-[10px] font-normal">{product.unit}</span>
              </p>
            </div>
            <div>
              <p className="text-[10px] font-medium text-stone-500 dark:text-stone-400">Sisa Stok</p>
              <p
                data-testid="stock-card-closing-balance"
                className="text-sm font-mono font-bold tabular-nums text-stone-900 dark:text-white"
              >
                {Number(report.closingBalance).toLocaleString('id-ID')}{' '}
                <span className="text-[10px] font-normal">{product.unit}</span>
              </p>
            </div>
          </div>
        </div>

        {/* Chronological Ledger */}
        <div className="border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden max-h-[52vh] overflow-y-auto">
          {report.rows.length === 0 ? (
            <div className="py-10 px-6 text-center space-y-2">
              <History className="w-6 h-6 text-stone-400 mx-auto" strokeWidth={1.75} />
              <p className="text-sm font-semibold text-stone-800 dark:text-stone-200">
                Belum ada catatan pergerakan barang pada periode ini
              </p>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Transaksi kasir, kulakan, retur, dan stok opname tercatat otomatis di kartu ini.
              </p>
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-stone-50 dark:bg-stone-900 border-b border-stone-200 dark:border-stone-800 text-stone-600 dark:text-stone-400 sticky top-0">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Waktu</th>
                  <th className="py-2.5 px-3 font-semibold">Aktivitas</th>
                  <th className="py-2.5 px-3 font-semibold">Keterangan</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Jumlah Masuk</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Jumlah Keluar</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Sisa Barang</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                {report.rows.map((entry) => {
                  const qtyInNum = Number(entry.qtyIn);
                  const qtyOutNum = Number(entry.qtyOut);
                  return (
                    <tr
                      key={entry.id}
                      className="bg-white dark:bg-[#1C1917] hover:bg-stone-50 dark:hover:bg-stone-800/50"
                    >
                      <td className="py-2.5 px-3 font-mono tabular-nums text-stone-600 dark:text-stone-400 whitespace-nowrap">
                        {entry.createdAt.slice(0, 10)} {entry.createdAt.slice(11, 16)}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-stone-900 dark:text-stone-100 whitespace-nowrap">
                        {formatMovementTypeIndonesian(entry.movementType)}
                      </td>
                      <td className="py-2.5 px-3 text-stone-600 dark:text-stone-300">
                        <span>{entry.notes || '-'}</span>
                        {entry.variantName && (
                          <span className="ml-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                            ({entry.variantName})
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                        {qtyInNum > 0 ? (
                          <span className="inline-flex items-center justify-end gap-0.5">
                            <ArrowDownLeft className="w-3 h-3" strokeWidth={1.75} />
                            {qtyInNum.toLocaleString('id-ID')} {product.unit}
                          </span>
                        ) : (
                          '-'
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-rose-600 dark:text-rose-400 whitespace-nowrap">
                        {qtyOutNum > 0 ? (
                          <span className="inline-flex items-center justify-end gap-0.5">
                            <ArrowUpRight className="w-3 h-3" strokeWidth={1.75} />
                            {qtyOutNum.toLocaleString('id-ID')} {product.unit}
                          </span>
                        ) : (
                          '-'
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-stone-900 dark:text-stone-100 whitespace-nowrap">
                        {Number(entry.runningBalance).toLocaleString('id-ID')} {product.unit}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </ModalShell>
  );
}
