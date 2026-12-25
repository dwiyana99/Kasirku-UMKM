import React, { useMemo, useState } from 'react';
import { Barcode, Printer, Scale, Tag } from 'lucide-react';
import { ModalShell } from '../ui/ModalShell';
import { formatRupiah } from '../../lib/pos/checkout-service';
import { isWeightDecimalUnit } from '../../lib/pos/barcode-scanner-engine';
import {
  computePricePer100Gram,
  computeWeightedSubtotal,
  encodeEan13Modules,
  generateScaleWeightBarcode,
  generateShelfPluBarcode,
} from '../../lib/pos/weight-scale-barcode-engine';
import type { Product } from '../../types/domain';

interface ShelfBarcodeLabelModalProps {
  open: boolean;
  onClose: () => void;
  tenantName: string;
  products: Product[];
  onSimulateScanToPos?: (barcode: string) => void;
}

const Ean13BarcodeSvg: React.FC<{ code: string; height?: number }> = ({
  code,
  height = 44,
}) => {
  const modules = encodeEan13Modules(code);
  if (!modules) {
    return (
      <div className="py-2 text-center font-mono text-xs text-stone-500">
        {code}
      </div>
    );
  }
  const barWidth = 1.6;
  const quietZone = 8;
  const totalWidth = modules.length * barWidth + quietZone * 2;

  return (
    <div className="flex flex-col items-center">
      <svg
        width={totalWidth}
        height={height}
        viewBox={`0 0 ${totalWidth} ${height}`}
        role="img"
        aria-label={`Barcode ${code}`}
        className="max-w-full"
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
      <span className="font-mono tabular-nums text-[11px] tracking-[0.14em] text-stone-800 mt-0.5">
        {code}
      </span>
    </div>
  );
};

function resolveShelfBarcodeForProduct(product: Product, index: number): {
  plu: string;
  barcode: string;
} {
  const cleanPlu = (product.pluCode || String(101 + index)).replace(/\D/g, '') || String(101 + index);
  const existing = (product.barcodeQr || '').replace(/\D/g, '');
  if (existing.length === 13) {
    return { plu: cleanPlu, barcode: existing };
  }
  return { plu: cleanPlu, barcode: generateShelfPluBarcode(cleanPlu, '21') };
}

export const ShelfBarcodeLabelModal: React.FC<ShelfBarcodeLabelModalProps> = ({
  open,
  onClose,
  tenantName,
  products,
  onSimulateScanToPos,
}) => {
  const [activeTab, setActiveTab] = useState<'SHELF_TAG' | 'SCALE_STICKER'>('SHELF_TAG');
  const sellableProducts = useMemo(
    () => products.filter((p) => p.itemType !== 'RAW_MATERIAL' && p.isAvailable),
    [products]
  );
  const weightedProducts = useMemo(
    () => sellableProducts.filter((p) => isWeightDecimalUnit(p.unit)),
    [sellableProducts]
  );
  const stickerCandidates = weightedProducts.length > 0 ? weightedProducts : sellableProducts;

  const [selectedProdId, setSelectedProdId] = useState<string>(
    () => stickerCandidates[0]?.id ?? ''
  );
  const [stickerGrams, setStickerGrams] = useState<string>('650');

  const selectedProduct = useMemo(
    () =>
      stickerCandidates.find((p) => p.id === selectedProdId) ??
      stickerCandidates[0] ??
      null,
    [stickerCandidates, selectedProdId]
  );

  const parsedStickerGrams = useMemo(() => {
    const n = Math.round(Number(stickerGrams.replace(/[^\d]/g, '')));
    return Number.isFinite(n) && n > 0 ? Math.min(99999, n) : 500;
  }, [stickerGrams]);

  const stickerData = useMemo(() => {
    if (!selectedProduct) return null;
    const idx = sellableProducts.findIndex((p) => p.id === selectedProduct.id);
    const plu =
      (selectedProduct.pluCode || String(101 + Math.max(0, idx))).replace(/\D/g, '') || '101';
    const scaleBarcode = generateScaleWeightBarcode(plu, parsedStickerGrams, '20');
    const calc = computeWeightedSubtotal({
      pricePerKg: selectedProduct.sellingPrice,
      weightValue: parsedStickerGrams,
      inputUnit: 'gram',
    });
    const pricePer100g = computePricePer100Gram(selectedProduct.sellingPrice);
    return {
      plu,
      scaleBarcode,
      ...calc,
      pricePer100g,
    };
  }, [selectedProduct, sellableProducts, parsedStickerGrams]);

  const handlePrintSheet = () => {
    if (typeof window === 'undefined') return;
    window.print();
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      headerId="shelf-barcode-label-modal-title"
      title="Label Harga Rak & Stiker Barcode Timbangan"
      subtitle="Cetak kartu harga rak (per 100g / per kg / per pack + barcode) atau buat stiker timbangan EAN-13 yang langsung terbaca beratnya saat di-scan di kasir."
      maxWidthClass="max-w-3xl"
    >
      <div className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
        {/* Segmented tab bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-lg bg-stone-100 p-1 border border-stone-200">
            <button
              type="button"
              data-testid="label-tab-shelf"
              onClick={() => setActiveTab('SHELF_TAG')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md ${
                activeTab === 'SHELF_TAG'
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Tag className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Label Harga Rak ({sellableProducts.length})</span>
            </button>
            <button
              type="button"
              data-testid="label-tab-scale-sticker"
              onClick={() => setActiveTab('SCALE_STICKER')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md ${
                activeTab === 'SCALE_STICKER'
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Scale className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Stiker Barcode Timbangan</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handlePrintSheet}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-stone-700 bg-white border border-stone-300 hover:bg-stone-50 rounded-lg"
          >
            <Printer className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Cetak Label</span>
          </button>
        </div>

        {activeTab === 'SHELF_TAG' ? (
          <div className="space-y-3" data-testid="shelf-labels-grid">
            <p className="text-xs text-stone-600 leading-relaxed">
              Pasang label ini di rak pajangan. Saat barcode rak di-scan di kasir untuk barang curah (kg), kasir otomatis diminta mengisi berat timbangan.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {sellableProducts.map((prod, idx) => {
                const { plu, barcode } = resolveShelfBarcodeForProduct(prod, idx);
                const isWeighted = isWeightDecimalUnit(prod.unit);
                const pricePer100g = isWeighted ? computePricePer100Gram(prod.sellingPrice) : null;
                return (
                  <div
                    key={prod.id}
                    data-testid={`shelf-label-card-${prod.id}`}
                    className="rounded-xl border border-stone-300 bg-white p-4 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-medium text-stone-500">{tenantName}</p>
                        <h4 className="text-sm font-bold text-stone-900 leading-snug">
                          {prod.name}
                        </h4>
                      </div>
                      <span className="text-xs font-mono font-semibold text-stone-600 shrink-0">
                        PLU {plu}
                      </span>
                    </div>

                    <div className="flex items-baseline justify-between border-y border-stone-100 py-2">
                      {pricePer100g ? (
                        <>
                          <div>
                            <p className="text-[11px] text-stone-500">Harga per 100 gram</p>
                            <p className="text-base font-bold font-mono tabular-nums text-emerald-700">
                              {formatRupiah(pricePer100g)}
                              <span className="text-[11px] font-normal text-stone-500"> /100g</span>
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="text-[11px] text-stone-500">Harga per 1 kg</p>
                            <p className="text-sm font-bold font-mono tabular-nums text-stone-900">
                              {formatRupiah(prod.sellingPrice)}
                              <span className="text-[11px] font-normal text-stone-500"> /kg</span>
                            </p>
                          </div>
                        </>
                      ) : (
                        <div>
                          <p className="text-[11px] text-stone-500">Harga Jual ({prod.unit})</p>
                          <p className="text-base font-bold font-mono tabular-nums text-emerald-700">
                            {formatRupiah(prod.sellingPrice)}
                            <span className="text-[11px] font-normal text-stone-500"> /{prod.unit}</span>
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="pt-1">
                      <Ean13BarcodeSvg code={barcode} height={38} />
                    </div>

                    {onSimulateScanToPos && (
                      <div className="flex justify-end pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            onSimulateScanToPos(barcode);
                            onClose();
                          }}
                          className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 hover:underline"
                        >
                          Uji scan kode rak ini di Kasir →
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="space-y-4" data-testid="scale-sticker-panel">
            <p className="text-xs text-stone-600 leading-relaxed">
              Format standar timbangan digital label barcode (DIGI / CAS / Rongta): awalan <span className="font-mono font-semibold">20</span> + 5 digit PLU + 5 digit berat (gram) + digit cek EAN-13. Saat di-scan di kasir, jenis barang dan berat langsung terbaca otomatis.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="scale-sticker-product"
                  className="block text-xs font-semibold text-stone-700 mb-1"
                >
                  Pilih Produk &amp; Kode PLU
                </label>
                <select
                  id="scale-sticker-product"
                  value={selectedProduct?.id ?? ''}
                  onChange={(e) => setSelectedProdId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg bg-white"
                >
                  {stickerCandidates.map((p, idx) => (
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
                  Berat Hasil Timbangan (gram)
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

            {selectedProduct && stickerData && (
              <div className="max-w-sm mx-auto rounded-xl border-2 border-dashed border-stone-300 bg-white p-4 space-y-2.5">
                <div className="text-center border-b border-stone-200 pb-2">
                  <p className="text-[11px] font-semibold text-stone-500 uppercase tracking-wide">
                    {tenantName}
                  </p>
                  <p className="text-sm font-bold text-stone-900 mt-0.5">
                    {selectedProduct.name}
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div>
                    <p className="text-[11px] text-stone-500">Kode PLU</p>
                    <p className="font-mono font-bold text-stone-900">{stickerData.plu}</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-stone-500">Berat</p>
                    <p className="font-mono tabular-nums font-bold text-stone-900">
                      {stickerData.weightKg} kg
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-stone-500">Harga/kg</p>
                    <p className="font-mono tabular-nums font-semibold text-stone-700">
                      {formatRupiah(selectedProduct.sellingPrice)}
                    </p>
                  </div>
                </div>

                <div className="rounded-lg bg-stone-50 border border-stone-200 py-2 text-center">
                  <p className="text-[11px] text-stone-500">Total Harga Stiker</p>
                  <p className="text-lg font-bold font-mono tabular-nums text-emerald-700">
                    {formatRupiah(stickerData.subtotalRp)}
                  </p>
                </div>

                <div className="pt-1" data-testid="scale-sticker-barcode-preview">
                  <Ean13BarcodeSvg code={stickerData.scaleBarcode} height={48} />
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
                    <span>Uji Scan Stiker Ini ke Keranjang Kasir</span>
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
