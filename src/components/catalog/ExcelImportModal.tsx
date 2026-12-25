import React, { useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Upload } from 'lucide-react';
import { ModalShell } from '../ui/ModalShell';
import {
  downloadCatalogXlsxTemplate,
  parseCatalogSpreadsheetBuffer,
  type ParsedExcelCatalogRow,
} from '../../lib/catalog/excel-catalog-engine';
import { formatRupiah } from '../../lib/pos/checkout-service';

interface ExcelImportModalProps {
  open: boolean;
  onClose: () => void;
  onConfirmImport: (rows: ParsedExcelCatalogRow[], filename: string) => void;
}

export function ExcelImportModal({
  open,
  onClose,
  onConfirmImport,
}: ExcelImportModalProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<string>('');
  const [parsedRows, setParsedRows] = useState<ParsedExcelCatalogRow[]>([]);
  const [parseErrors, setParseErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const resetState = () => {
    setSelectedFile('');
    setParsedRows([]);
    setParseErrors([]);
    setBusy(false);
  };

  const handleClose = () => {
    resetState();
    onClose();
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setSelectedFile(file.name);
    try {
      const buf = await file.arrayBuffer();
      const res = parseCatalogSpreadsheetBuffer(buf);
      setParsedRows(res.validRows);
      setParseErrors(
        res.errorRows.map((err) => `Baris ${err.rowNumber} (${err.name || '-'}): ${err.reason}`)
      );
    } catch {
      setParsedRows([]);
      setParseErrors(['File tidak dapat dibaca. Pastikan formatnya adalah .xlsx, .xls, atau .csv yang valid.']);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell
      open={open}
      onClose={handleClose}
      headerId="excel-import-modal-title"
      testId="excel-import-modal"
      title="Impor Katalog dari Excel (.xlsx)"
      subtitle="Unduh template resmi, isi daftar barang sekaligus, lalu unggah untuk pratinjau sebelum disimpan."
      maxWidthClass="max-w-3xl"
      footer={
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-stone-500 dark:text-stone-400">
            {parsedRows.length > 0
              ? `${parsedRows.length} barang siap diimpor`
              : 'Belum ada file dipilih'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClose}
              className="px-3.5 py-2 text-xs font-medium text-stone-700 dark:text-stone-200 bg-white dark:bg-stone-800 hover:bg-stone-50 border border-stone-200 dark:border-stone-700 rounded-lg"
            >
              Batal
            </button>
            <button
              type="button"
              data-testid="excel-import-confirm-btn"
              disabled={parsedRows.length === 0 || busy}
              onClick={() => {
                onConfirmImport(parsedRows, selectedFile || 'katalog.xlsx');
                handleClose();
              }}
              className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 rounded-lg"
            >
              Impor {parsedRows.length > 0 ? `${parsedRows.length} Barang` : 'Barang'}
            </button>
          </div>
        </div>
      }
    >
      <div className="p-5 space-y-4">
        {/* Step 1 & Step 2 Action Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="p-4 rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/50 space-y-2.5">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-emerald-700 dark:text-emerald-400" strokeWidth={1.75} />
              <p className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                1. Unduh Template Excel (.xlsx)
              </p>
            </div>
            <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
              Template sudah berisi contoh kolom Nama Barang, Kategori, Modal, Harga Jual, Stok, dan Barcode.
            </p>
            <button
              type="button"
              data-testid="excel-download-template-btn"
              onClick={() => downloadCatalogXlsxTemplate()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-stone-800 dark:text-stone-100 bg-white dark:bg-stone-800 hover:bg-stone-100 border border-stone-200 dark:border-stone-700 rounded-lg"
            >
              <Download className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
              <span>Unduh Template (.xlsx)</span>
            </button>
          </div>

          <div className="p-4 rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/50 space-y-2.5">
            <div className="flex items-center gap-2">
              <Upload className="w-4 h-4 text-emerald-700 dark:text-emerald-400" strokeWidth={1.75} />
              <p className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                2. Unggah File Excel / CSV Anda
              </p>
            </div>
            <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
              Mendukung file Microsoft Excel (.xlsx, .xls) maupun CSV dari aplikasi kasir sebelumnya.
            </p>
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={(e) => void handleFileSelected(e)}
              className="sr-only"
              aria-label="Pilih file Excel katalog"
            />
            <button
              type="button"
              data-testid="excel-upload-file-btn"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
            >
              <Upload className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>{selectedFile ? 'Ganti File' : 'Pilih File Excel (.xlsx)'}</span>
            </button>
          </div>
        </div>

        {/* Parse Errors */}
        {parseErrors.length > 0 && (
          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-900 dark:text-amber-200">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" strokeWidth={1.75} />
              <span>{parseErrors.length} baris dilewati saat pemeriksaan</span>
            </div>
            <ul className="text-[11px] text-amber-800 dark:text-amber-300 space-y-0.5 pl-5 list-disc">
              {parseErrors.slice(0, 5).map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Live Preview Table */}
        {parsedRows.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" strokeWidth={1.75} />
              <span>
                Pratinjau {parsedRows.length} barang valid dari &ldquo;{selectedFile}&rdquo;
              </span>
            </div>
            <div className="border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden max-h-64 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-stone-50 dark:bg-stone-900 border-b border-stone-200 dark:border-stone-800 text-stone-600 dark:text-stone-400 sticky top-0">
                  <tr>
                    <th className="py-2 px-3">Nama Barang</th>
                    <th className="py-2 px-3">Kategori</th>
                    <th className="py-2 px-3 text-right">Modal</th>
                    <th className="py-2 px-3 text-right">Harga Jual</th>
                    <th className="py-2 px-3 text-right">Stok</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                  {parsedRows.slice(0, 30).map((row, idx) => (
                    <tr key={`${row.sku}-${idx}`} className="bg-white dark:bg-[#1C1917]">
                      <td className="py-2 px-3">
                        <p className="font-medium text-stone-900 dark:text-stone-100">{row.name}</p>
                        <p className="text-[11px] font-mono text-stone-500">
                          {row.sku} {row.barcodeQr ? `· ${row.barcodeQr}` : ''}
                        </p>
                      </td>
                      <td className="py-2 px-3 text-stone-600 dark:text-stone-300">
                        {row.categoryName || 'Umum'}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-stone-600 dark:text-stone-400">
                        {formatRupiah(row.costPriceAvg)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                        {formatRupiah(row.sellingPrice)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-stone-800 dark:text-stone-200">
                        {Number(row.stockQty).toLocaleString('id-ID')} {row.unit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </ModalShell>
  );
}
