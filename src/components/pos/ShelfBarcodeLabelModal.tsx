import React, { useEffect, useMemo, useState } from 'react';
import {
  Barcode,
  Bluetooth,
  CheckCircle2,
  FileDown,
  Printer,
  Scale,
  Tag,
} from 'lucide-react';
import { ModalShell } from '../ui/ModalShell';
import { formatRupiah } from '../../lib/pos/checkout-service';
import { isWeightDecimalUnit } from '../../lib/pos/barcode-scanner-engine';
import {
  connectBluetoothThermalPrinter,
  getBluetoothPrinterStatus,
  printBarcodeLabelsIfPrinterConnected,
  type BarcodeLabelPrintItem,
} from '../../lib/pos/bluetooth-escpos';
import {
  downloadBarcodeLabelsPdf,
  resolveUniversalItemBarcode,
  type BarcodeLabelMode,
} from '../../lib/pdf/shelf-label-pdf';
import {
  computePricePer100Gram,
  computeWeightedSubtotal,
  encodeEan13Modules,
  generateScaleWeightBarcode,
} from '../../lib/pos/weight-scale-barcode-engine';
import type { Category, Product } from '../../types/domain';

interface ShelfBarcodeLabelModalProps {
  open: boolean;
  onClose: () => void;
  tenantName: string;
  products: Product[];
  categories?: Category[];
  initialProductId?: string | null;
  onSimulateScanToPos?: (barcode: string) => void;
}

const Ean13BarcodeSvg: React.FC<{ code: string; height?: number }> = ({
  code,
  height = 42,
}) => {
  const modules = encodeEan13Modules(code);
  const barWidth = 1.55;
  const quietZone = 8;

  if (modules) {
    const totalWidth = modules.length * barWidth + quietZone * 2;
    return (
      <div className="flex flex-col items-center" data-keep-light="true">
        <svg
          width={totalWidth}
          height={height}
          viewBox={`0 0 ${totalWidth} ${height}`}
          role="img"
          aria-label={`Barcode ${code}`}
          className="max-w-full bg-white rounded"
        >
          <rect x={0} y={0} width={totalWidth} height={height} fill="#FFFFFF" />
          {modules.split('').map((bit, idx) =>
            bit === '1' ? (
              <rect
                key={idx}
                x={quietZone + idx * barWidth}
                y={2}
                width={barWidth}
                height={height - 4}
                fill="#1C1917"
              />
            ) : null
          )}
        </svg>
        <span className="font-mono tabular-nums text-[11px] tracking-[0.14em] text-stone-900 mt-0.5">
          {code}
        </span>
      </div>
    );
  }

  // Fallback visual bar pattern for non-EAN13 factory/SKU codes
  const safeCode = (code || '000000').toUpperCase();
  const barCount = 42;
  const width = barCount * 3 + 16;
  return (
    <div className="flex flex-col items-center" data-keep-light="true">
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`Barcode ${code}`}
        className="max-w-full bg-white rounded"
      >
        <rect x={0} y={0} width={width} height={height} fill="#FFFFFF" />
        {Array.from({ length: barCount }).map((_, idx) => {
          const ch = safeCode.charCodeAt(idx % safeCode.length);
          const draw = (ch + idx * 3) % 2 === 0 || idx < 2 || idx >= barCount - 2;
          if (!draw) return null;
          const bw = (ch + idx * 7) % 3 === 0 ? 2.2 : 1.3;
          return (
            <rect
              key={idx}
              x={8 + idx * 3}
              y={2}
              width={bw}
              height={height - 4}
              fill="#1C1917"
            />
          );
        })}
      </svg>
      <span className="font-mono tabular-nums text-[11px] tracking-[0.12em] text-stone-900 mt-0.5">
        {code}
      </span>
    </div>
  );
};

export const ShelfBarcodeLabelModal: React.FC<ShelfBarcodeLabelModalProps> = ({
  open,
  onClose,
  tenantName,
  products,
  categories = [],
  initialProductId = null,
  onSimulateScanToPos,
}) => {
  const sellableProducts = useMemo(
    () => products.filter((p) => p.itemType !== 'RAW_MATERIAL' && p.isAvailable),
    [products]
  );
  const weightedProducts = useMemo(
    () => sellableProducts.filter((p) => isWeightDecimalUnit(p.unit)),
    [sellableProducts]
  );

  const [labelType, setLabelType] = useState<'SHELF_TAG' | 'ITEM_TAG' | 'SCALE_STICKER'>('SHELF_TAG');
  const [scope, setScope] = useState<'SINGLE' | 'ALL'>(initialProductId ? 'SINGLE' : 'ALL');
  const [selectedProdId, setSelectedProdId] = useState<string>(
    () => initialProductId || sellableProducts[0]?.id || ''
  );
  const [copiesPerItem, setCopiesPerItem] = useState<number>(1);
  const [stickerGrams, setStickerGrams] = useState<string>('500');
  const [printerStatus, setPrinterStatus] = useState(() => getBluetoothPrinterStatus());
  const [printing, setPrinting] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setPrinterStatus(getBluetoothPrinterStatus());
    setStatusNotice(null);
    if (initialProductId) {
      setScope('SINGLE');
      setSelectedProdId(initialProductId);
      setCopiesPerItem(2);
    } else {
      setScope('ALL');
      setCopiesPerItem(1);
    }
  }, [open, initialProductId]);

  const targetProducts = useMemo(() => {
    if (scope === 'SINGLE') {
      const found = sellableProducts.find((p) => p.id === selectedProdId);
      return found ? [found] : sellableProducts.slice(0, 1);
    }
    return sellableProducts;
  }, [scope, sellableProducts, selectedProdId]);

  const stickerProduct = useMemo(
    () =>
      weightedProducts.find((p) => p.id === selectedProdId) ??
      weightedProducts[0] ??
      sellableProducts[0] ??
      null,
    [weightedProducts, sellableProducts, selectedProdId]
  );

  const parsedStickerGrams = useMemo(() => {
    const n = Math.round(Number(stickerGrams.replace(/[^\d]/g, '')));
    return Number.isFinite(n) && n > 0 ? Math.min(99999, n) : 500;
  }, [stickerGrams]);

  const stickerData = useMemo(() => {
    if (!stickerProduct) return null;
    const idx = sellableProducts.findIndex((p) => p.id === stickerProduct.id);
    const resolved = resolveUniversalItemBarcode(stickerProduct, Math.max(0, idx));
    const scaleBarcode = generateScaleWeightBarcode(resolved.plu, parsedStickerGrams, '20');
    const calc = computeWeightedSubtotal({
      pricePerKg: stickerProduct.sellingPrice,
      weightValue: parsedStickerGrams,
      inputUnit: 'gram',
    });
    return {
      plu: resolved.plu,
      scaleBarcode,
      ...calc,
    };
  }, [stickerProduct, sellableProducts, parsedStickerGrams]);

  const activePdfMode: BarcodeLabelMode = labelType === 'ITEM_TAG' ? 'ITEM_TAG' : 'SHELF_TAG';

  const handleDownloadPdf = (fallbackNote?: string) => {
    const list =
      labelType === 'SCALE_STICKER' && stickerProduct ? [stickerProduct] : targetProducts;
    const filename = downloadBarcodeLabelsPdf({
      tenantName,
      products: list,
      categories,
      mode: activePdfMode,
      copiesPerItem: scope === 'SINGLE' ? copiesPerItem : 1,
    });
    if (filename) {
      setStatusNotice(
        fallbackNote
          ? `${fallbackNote} File "${filename}" otomatis diunduh.`
          : `PDF "${filename}" berhasil diunduh dan siap cetak.`
      );
    }
  };

  const handleConnectBarcodePrinter = async () => {
    setPrinting(true);
    try {
      const res = await connectBluetoothThermalPrinter();
      setPrinterStatus(getBluetoothPrinterStatus());
      setStatusNotice(res.message);
    } finally {
      setPrinting(false);
    }
  };

  const handlePrintViaBarcodePrinter = async () => {
    setPrinting(true);
    try {
      const list =
        labelType === 'SCALE_STICKER' && stickerProduct ? [stickerProduct] : targetProducts;
      const printItems: BarcodeLabelPrintItem[] = list.map((prod, idx) => {
        const resolved = resolveUniversalItemBarcode(prod, idx);
        const code =
          labelType === 'SCALE_STICKER' && stickerData
            ? stickerData.scaleBarcode
            : resolved.code;
        return {
          name: prod.name,
          priceLabel: formatRupiah(prod.sellingPrice),
          unitLabel: prod.unit,
          barcode: code,
          sku: prod.sku,
          mode: activePdfMode,
          copies: scope === 'SINGLE' ? copiesPerItem : 1,
        };
      });

      const res = await printBarcodeLabelsIfPrinterConnected(tenantName, printItems);
      setPrinterStatus(getBluetoothPrinterStatus());
      if (res.ok) {
        setStatusNotice(
          `Berhasil mengirim ${printItems.length} label ke ${res.deviceName || 'Printer Barcode'}.`
        );
      } else {
        // Automatic seamless fallback to PDF when no barcode printer is connected
        handleDownloadPdf('Printer barcode belum tersambung, otomatis dialihkan ke PDF.');
      }
    } finally {
      setPrinting(false);
    }
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      headerId="shelf-barcode-label-modal-title"
      testId="barcode-label-modal"
      title="Cetak Barcode Barang & Label Rak"
      subtitle="Pilih format tempel rak atau tag item. Barang tanpa barcode otomatis dibuatkan barcode custom."
      maxWidthClass="max-w-3xl"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 text-xs text-stone-600 dark:text-stone-400">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                printerStatus.connected ? 'bg-emerald-500' : 'bg-stone-400'
              }`}
            />
            <span>
              {printerStatus.connected
                ? `Printer tersambung: ${printerStatus.deviceName}`
                : 'Printer barcode belum tersambung (otomatis ke PDF)'}
            </span>
            {printerStatus.supported && !printerStatus.connected && (
              <button
                type="button"
                disabled={printing}
                onClick={() => void handleConnectBarcodePrinter()}
                className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold hover:underline"
              >
                <Bluetooth className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Sambungkan</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="barcode-download-pdf-btn"
              onClick={() => handleDownloadPdf()}
              disabled={targetProducts.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-stone-700 dark:text-stone-200 bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 hover:bg-stone-50 rounded-lg disabled:opacity-40"
            >
              <FileDown className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
              <span>Unduh PDF</span>
            </button>
            <button
              type="button"
              data-testid="barcode-print-printer-btn"
              disabled={printing || targetProducts.length === 0}
              onClick={() => void handlePrintViaBarcodePrinter()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg disabled:opacity-40"
            >
              <Printer className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>
                {printerStatus.connected
                  ? 'Cetak ke Printer Barcode'
                  : 'Printer Barcode (Auto PDF)'}
              </span>
            </button>
          </div>
        </div>
      }
    >
      <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
        {statusNotice && (
          <div
            role="status"
            data-testid="barcode-modal-notice"
            className="flex items-center gap-2 px-3.5 py-2.5 text-xs font-medium bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-lg"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" strokeWidth={1.75} />
            <span>{statusNotice}</span>
          </div>
        )}

        {/* Mode Selection: Label Rak vs Tag Tempel Barang vs Stiker Timbangan */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap rounded-lg bg-stone-100 dark:bg-stone-800 p-1 border border-stone-200 dark:border-stone-700">
            <button
              type="button"
              data-testid="label-tab-shelf"
              onClick={() => setLabelType('SHELF_TAG')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md ${
                labelType === 'SHELF_TAG'
                  ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-xs'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900'
              }`}
            >
              <Tag className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Label Rak</span>
            </button>
            <button
              type="button"
              data-testid="label-tab-item-tag"
              onClick={() => setLabelType('ITEM_TAG')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md ${
                labelType === 'ITEM_TAG'
                  ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-xs'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900'
              }`}
            >
              <Barcode className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Tag Tempel Barang</span>
            </button>
            {weightedProducts.length > 0 && (
              <button
                type="button"
                data-testid="label-tab-scale-sticker"
                onClick={() => setLabelType('SCALE_STICKER')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md ${
                  labelType === 'SCALE_STICKER'
                    ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-xs'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-900'
                }`}
              >
                <Scale className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Stiker Timbangan</span>
              </button>
            )}
          </div>

          {labelType !== 'SCALE_STICKER' && (
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Cakupan cetak barang"
                value={scope}
                onChange={(e) => setScope(e.target.value as 'SINGLE' | 'ALL')}
                className="px-2.5 py-1.5 text-xs border border-stone-200 dark:border-stone-700 rounded-lg bg-white dark:bg-stone-900"
              >
                <option value="SINGLE">1 Barang Pilihan</option>
                <option value="ALL">Semua Barang ({sellableProducts.length})</option>
              </select>

              {scope === 'SINGLE' && (
                <>
                  <select
                    aria-label="Pilih barang"
                    value={selectedProdId}
                    onChange={(e) => setSelectedProdId(e.target.value)}
                    className="px-2.5 py-1.5 text-xs border border-stone-200 dark:border-stone-700 rounded-lg bg-white dark:bg-stone-900 max-w-[200px]"
                  >
                    {sellableProducts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Jumlah salinan label"
                    value={copiesPerItem}
                    onChange={(e) => setCopiesPerItem(Number(e.target.value))}
                    className="px-2.5 py-1.5 text-xs font-mono border border-stone-200 dark:border-stone-700 rounded-lg bg-white dark:bg-stone-900"
                  >
                    {[1, 2, 4, 8, 12, 20].map((n) => (
                      <option key={n} value={n}>
                        {n}x cetak
                      </option>
                    ))}
                  </select>
                </>
              )}
            </div>
          )}
        </div>

        {/* Preview Grid */}
        {labelType === 'SHELF_TAG' && (
          <div className="space-y-3" data-testid="shelf-labels-grid">
            <p className="text-xs text-stone-600 dark:text-stone-400">
              Format besar (3x7 per A4) untuk diselipkan di rak pajangan. Menampilkan nama, harga jual, dan barcode.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {targetProducts.slice(0, 12).map((prod, idx) => {
                const resolved = resolveUniversalItemBarcode(prod, idx);
                const isWeighted = isWeightDecimalUnit(prod.unit);
                const pricePer100g = isWeighted ? computePricePer100Gram(prod.sellingPrice) : null;
                return (
                  <div
                    key={prod.id}
                    data-keep-light="true"
                    data-testid={`shelf-label-card-${prod.id}`}
                    className="rounded-xl border border-stone-300 bg-white p-4 space-y-2.5 text-stone-900"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[11px] font-medium text-stone-500">{tenantName}</p>
                        <h4 className="text-sm font-bold text-stone-900 leading-snug truncate">
                          {prod.name}
                        </h4>
                      </div>
                      <span className="text-[11px] font-mono font-semibold text-stone-600 shrink-0">
                        {resolved.isCustomGenerated ? 'Custom' : 'Bawaan'}
                      </span>
                    </div>

                    <div className="flex items-baseline justify-between border-y border-stone-100 py-2">
                      <div>
                        <p className="text-[11px] text-stone-500">Harga ({prod.unit})</p>
                        <p className="text-base font-bold font-mono tabular-nums text-emerald-700">
                          {formatRupiah(prod.sellingPrice)}
                          <span className="text-[11px] font-normal text-stone-500"> /{prod.unit}</span>
                        </p>
                      </div>
                      {pricePer100g && (
                        <div className="text-right">
                          <p className="text-[11px] text-stone-500">Per 100g</p>
                          <p className="text-xs font-bold font-mono tabular-nums text-stone-800">
                            {formatRupiah(pricePer100g)}
                          </p>
                        </div>
                      )}
                    </div>

                    <Ean13BarcodeSvg code={resolved.code} height={38} />

                    {onSimulateScanToPos && (
                      <div className="flex justify-end pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            onSimulateScanToPos(resolved.code);
                            onClose();
                          }}
                          className="text-xs font-semibold text-emerald-700 hover:underline"
                        >
                          Uji scan di Kasir →
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {targetProducts.length > 12 && (
              <p className="text-[11px] text-stone-500 text-center">
                Menampilkan 12 pratinjau pertama dari {targetProducts.length} barang. Semua barang akan masuk saat cetak/unduh PDF.
              </p>
            )}
          </div>
        )}

        {labelType === 'ITEM_TAG' && (
          <div className="space-y-3" data-testid="item-tags-grid">
            <p className="text-xs text-stone-600 dark:text-stone-400">
              Format ringkas (4x10 stiker per A4 / roll label) untuk ditempel langsung pada kemasan atau fisik barang.
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {targetProducts.slice(0, 15).map((prod, idx) => {
                const resolved = resolveUniversalItemBarcode(prod, idx);
                return (
                  <div
                    key={prod.id}
                    data-keep-light="true"
                    data-testid={`item-tag-card-${prod.id}`}
                    className="rounded-lg border border-stone-300 bg-white p-3 space-y-1.5 text-stone-900"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <p className="text-xs font-bold text-stone-900 truncate">{prod.name}</p>
                      <span className="text-[10px] font-mono text-stone-500 shrink-0">
                        {resolved.isCustomGenerated ? 'Custom' : 'EAN'}
                      </span>
                    </div>
                    <p className="text-sm font-bold font-mono tabular-nums text-emerald-700">
                      {formatRupiah(prod.sellingPrice)}
                      <span className="text-[10px] font-normal text-stone-500">/{prod.unit}</span>
                    </p>
                    <Ean13BarcodeSvg code={resolved.code} height={32} />
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {labelType === 'SCALE_STICKER' && (
          <div className="space-y-4" data-testid="scale-sticker-panel">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="scale-sticker-product"
                  className="block text-xs font-semibold text-stone-700 mb-1"
                >
                  Produk Timbang
                </label>
                <select
                  id="scale-sticker-product"
                  value={stickerProduct?.id ?? ''}
                  onChange={(e) => setSelectedProdId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg bg-white"
                >
                  {weightedProducts.map((p, idx) => (
                    <option key={p.id} value={p.id}>
                      PLU {p.pluCode || 101 + idx} · {p.name} ({formatRupiah(p.sellingPrice)}/{p.unit})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="scale-sticker-grams"
                  className="block text-xs font-semibold text-stone-700 mb-1"
                >
                  Berat Timbangan (gram)
                </label>
                <input
                  id="scale-sticker-grams"
                  data-testid="scale-sticker-grams-input"
                  type="text"
                  inputMode="numeric"
                  value={stickerGrams}
                  onChange={(e) => setStickerGrams(e.target.value)}
                  placeholder="Contoh: 650"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-stone-300 rounded-lg"
                />
              </div>
            </div>

            {stickerProduct && stickerData && (
              <div
                data-keep-light="true"
                className="max-w-sm mx-auto rounded-xl border-2 border-dashed border-stone-300 bg-white p-4 space-y-2.5 text-stone-900"
              >
                <div className="text-center border-b border-stone-200 pb-2">
                  <p className="text-[11px] font-semibold text-stone-500 uppercase tracking-wide">
                    {tenantName}
                  </p>
                  <p className="text-sm font-bold text-stone-900 mt-0.5">{stickerProduct.name}</p>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div>
                    <p className="text-[11px] text-stone-500">PLU</p>
                    <p className="font-mono font-bold text-stone-900">{stickerData.plu}</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-stone-500">Berat</p>
                    <p className="font-mono tabular-nums font-bold text-stone-900">
                      {stickerData.weightKg} kg
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-stone-500">Total</p>
                    <p className="font-mono tabular-nums font-bold text-emerald-700">
                      {formatRupiah(stickerData.subtotalRp)}
                    </p>
                  </div>
                </div>

                <div className="pt-1" data-testid="scale-sticker-barcode-preview">
                  <Ean13BarcodeSvg code={stickerData.scaleBarcode} height={46} />
                </div>

                {onSimulateScanToPos && (
                  <button
                    type="button"
                    data-testid="scale-sticker-test-scan-btn"
                    onClick={() => {
                      onSimulateScanToPos(stickerData.scaleBarcode);
                      onClose();
                    }}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                  >
                    <Barcode className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>Uji Scan ke Kasir</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </ModalShell>
  );
};
