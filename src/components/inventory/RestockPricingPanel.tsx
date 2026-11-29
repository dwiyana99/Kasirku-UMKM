import React, { useEffect, useMemo, useState } from 'react';
import Decimal from 'decimal.js';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Check,
  Info,
  RotateCcw,
  Sparkles,
  Tag,
} from 'lucide-react';
import type { InventoryMovement, PriceTier, Product } from '../../types/domain';
import { formatRupiah } from '../../lib/pos/checkout-service';
import {
  computeRestockPricingPreview,
  findLastPurchaseSnapshot,
} from '../../lib/inventory/restock-pricing-engine';
import { computeSimpleMarginPrice } from '../../lib/catalog/pricing-simulator';
import { WholesalePricingSection } from '../catalog/WholesalePricingSection';

interface RestockPricingPanelProps {
  product: Product;
  inventoryMovements: InventoryMovement[];
  addedBaseQty: string;
  newBaseUnitCost: string;
  proposedSellingPrice: string;
  onChangeProposedSellingPrice: (val: string) => void;
  /** Optional previous wholesale tier for old-vs-new comparison */
  existingWholesaleTier?: PriceTier | null;
  /** Optional wholesale pricing controls during restock (same UX as Add Product) */
  enableWholesale?: boolean;
  onChangeEnableWholesale?: (enabled: boolean) => void;
  wholesaleMinQty?: string;
  onChangeWholesaleMinQty?: (val: string) => void;
  wholesaleUnitPrice?: string;
  onChangeWholesaleUnitPrice?: (val: string) => void;
}

const QUICK_MARGINS = [10, 15, 20, 25, 30];

/**
 * Reusable Restock Costing & Selling Price Adjustment Panel.
 * - Compares Old Purchase Cost / HPP, New Purchase Cost & Moving Average HPP, and Old Selling/Wholesale Prices.
 * - Single clean Harga Jual Eceran Baru input + green active indicators on quick margin presets (+10%..+30%)
 *   and historical margin suggestions (HPP Rata-Rata / Dari Beli Baru).
 * - Reuses WholesalePricingSection so owners can also update or enable Harga Grosir right during restock.
 */
export function RestockPricingPanel({
  product,
  inventoryMovements,
  addedBaseQty,
  newBaseUnitCost,
  proposedSellingPrice,
  onChangeProposedSellingPrice,
  existingWholesaleTier = null,
  enableWholesale,
  onChangeEnableWholesale,
  wholesaleMinQty,
  onChangeWholesaleMinQty,
  wholesaleUnitPrice,
  onChangeWholesaleUnitPrice,
}: RestockPricingPanelProps) {
  const [roundingStep, setRoundingStep] = useState<0 | 100 | 500 | 1000>(500);
  const [activeMarginPreset, setActiveMarginPreset] = useState<number | null>(null);
  const [activeHistoricalMode, setActiveHistoricalMode] = useState<'AVG' | 'LATEST' | null>(null);

  // Reset preset highlights when switching target product
  useEffect(() => {
    setActiveMarginPreset(null);
    setActiveHistoricalMode(null);
  }, [product.id]);

  const lastPurchase = useMemo(
    () => findLastPurchaseSnapshot(product.id, inventoryMovements),
    [product.id, inventoryMovements]
  );

  const preview = useMemo(
    () =>
      computeRestockPricingPreview({
        currentStockQty: product.stockQty,
        currentAvgCost: product.costPriceAvg,
        lastPurchaseUnitCost: lastPurchase?.unitCost ?? null,
        currentSellingPrice: product.sellingPrice,
        addedBaseQty,
        newBaseUnitCost,
        proposedSellingPrice: proposedSellingPrice || product.sellingPrice,
        roundingStep,
      }),
    [
      product.stockQty,
      product.costPriceAvg,
      product.sellingPrice,
      lastPurchase?.unitCost,
      addedBaseQty,
      newBaseUnitCost,
      proposedSellingPrice,
      roundingStep,
    ]
  );

  const oldSellRounded = new Decimal(product.sellingPrice || '0').toFixed(0);
  const recAvgRounded = new Decimal(preview.recommendedSellingPriceFromAvg || '0').toFixed(0);
  const recLatestRounded = new Decimal(preview.recommendedSellingPriceFromLatest || '0').toFixed(0);
  const isRawMaterial = product.itemType === 'RAW_MATERIAL';

  // Cost basis for quick margin presets & wholesale guardrails during restock: new Moving Average HPP
  const effectiveNewCost = useMemo(() => {
    const avg = new Decimal(preview.newAvgCost || '0');
    if (avg.gt(0)) return avg.toFixed(4);
    return new Decimal(preview.newBaseUnitCost || '0').toFixed(4);
  }, [preview.newAvgCost, preview.newBaseUnitCost]);

  const hasEffectiveCost = new Decimal(effectiveNewCost).gt(0);

  // If a quick margin preset is active and the user changes purchase qty/cost or rounding,
  // keep the selling price cleanly synced to that active preset!
  useEffect(() => {
    if (activeMarginPreset === null || !hasEffectiveCost) return;
    const calc = computeSimpleMarginPrice(effectiveNewCost, activeMarginPreset, roundingStep);
    const nextPrice = new Decimal(calc.recommendedPrice || '0').toFixed(0);
    if (Number(nextPrice) > 0 && nextPrice !== proposedSellingPrice) {
      onChangeProposedSellingPrice(nextPrice);
    }
  }, [
    activeMarginPreset,
    effectiveNewCost,
    hasEffectiveCost,
    roundingStep,
    proposedSellingPrice,
    onChangeProposedSellingPrice,
  ]);

  const handleApplyQuickMargin = (pct: number) => {
    setActiveHistoricalMode(null);
    setActiveMarginPreset(pct);
    if (!hasEffectiveCost) return;
    const calc = computeSimpleMarginPrice(effectiveNewCost, pct, roundingStep);
    if (new Decimal(calc.recommendedPrice).gt(0)) {
      onChangeProposedSellingPrice(new Decimal(calc.recommendedPrice).toFixed(0));
    }
  };

  const handleApplyHistoricalRec = (mode: 'AVG' | 'LATEST', price: string) => {
    setActiveMarginPreset(null);
    setActiveHistoricalMode(mode);
    onChangeProposedSellingPrice(price);
  };

  const handleManualSellChange = (val: string) => {
    setActiveMarginPreset(null);
    setActiveHistoricalMode(null);
    onChangeProposedSellingPrice(val);
  };

  return (
    <div
      data-testid="restock-pricing-panel"
      className="rounded-xl border border-stone-200 bg-stone-50/80 p-4 space-y-3.5"
    >
      {/* Header + Costing Method */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Tag className="w-4 h-4 text-emerald-700 shrink-0" strokeWidth={1.75} />
          <p className="text-xs font-semibold text-stone-900">
            {isRawMaterial
              ? 'Perbandingan HPP Bahan Lama vs Baru'
              : 'Perbandingan Harga Lama vs Baru & Penentuan Harga Jual'}
          </p>
        </div>
        <span className="text-[11px] font-medium text-stone-500">
          HPP Rata-Rata Tertimbang
        </span>
      </div>

      {/* 3-column Old vs New Comparison Strip */}
      <div
        className={`grid grid-cols-1 ${
          isRawMaterial ? 'sm:grid-cols-2' : 'sm:grid-cols-3'
        } gap-2.5`}
      >
        {/* 1. Harga Beli / HPP Lama */}
        <div className="bg-white border border-stone-200 rounded-lg px-3 py-2.5">
          <p className="text-[11px] text-stone-500">Harga Beli Lama (HPP)</p>
          <p
            data-testid="restock-prev-cost"
            className="text-sm font-mono font-bold tabular-nums text-stone-900 mt-0.5"
          >
            {formatRupiah(preview.currentAvgCost)}
            <span className="text-[11px] font-normal text-stone-400">/{product.unit}</span>
          </p>
          <p className="text-[10px] text-stone-500 mt-1 tabular-nums leading-snug">
            {lastPurchase
              ? `Nota terakhir: ${formatRupiah(lastPurchase.unitCost)}`
              : `Stok lama: ${new Decimal(product.stockQty || '0').toFixed(0)} ${product.unit}`}
          </p>
        </div>

        {/* 2. Harga Beli Baru & HPP Rata-Rata */}
        <div className="bg-white border border-stone-200 rounded-lg px-3 py-2.5">
          <p className="text-[11px] text-stone-500">HPP Baru (Rata-Rata)</p>
          {(() => {
            const oldAvgDec = new Decimal(preview.currentAvgCost || '0');
            const newAvgDec = new Decimal(preview.newAvgCost || '0');
            const avgDeltaDec = newAvgDec.minus(oldAvgDec);
            const avgDeltaPct = oldAvgDec.gt(0)
              ? avgDeltaDec.div(oldAvgDec).times(100)
              : new Decimal(0);
            const avgTrend = avgDeltaDec.gt(new Decimal('0.01'))
              ? 'UP'
              : avgDeltaDec.lt(new Decimal('-0.01'))
              ? 'DOWN'
              : 'SAME';
            return (
              <div className="flex items-baseline gap-1.5 mt-0.5 flex-wrap">
                <p
                  data-testid="restock-new-avg-cost"
                  className="text-sm font-mono font-bold tabular-nums text-stone-900"
                >
                  {formatRupiah(preview.newAvgCost)}
                </p>
                {avgTrend === 'UP' && (
                  <span
                    data-testid="restock-cost-trend-up"
                    className="inline-flex items-center text-[10px] font-mono font-semibold text-amber-700 whitespace-nowrap"
                  >
                    <ArrowUpRight className="w-3 h-3" strokeWidth={1.75} />
                    +{avgDeltaPct.toFixed(1)}%
                  </span>
                )}
                {avgTrend === 'DOWN' && (
                  <span
                    data-testid="restock-cost-trend-down"
                    className="inline-flex items-center text-[10px] font-mono font-semibold text-emerald-700 whitespace-nowrap"
                  >
                    <ArrowDownRight className="w-3 h-3" strokeWidth={1.75} />
                    {avgDeltaPct.toFixed(1)}%
                  </span>
                )}
              </div>
            );
          })()}
          <p className="text-[10px] text-stone-500 mt-1 tabular-nums leading-snug">
            Beli baru {formatRupiah(preview.newBaseUnitCost)} · Total {new Decimal(preview.newStockQty).toFixed(0)} {product.unit}
          </p>
        </div>

        {/* 3. Harga Jual Eceran (& Grosir) Lama */}
        {!isRawMaterial && (
          <div className="bg-white border border-stone-200 rounded-lg px-3 py-2.5">
            <p className="text-[11px] text-stone-500">Harga Jual Lama</p>
            <p
              data-testid="restock-prev-sell"
              className="text-sm font-mono font-bold tabular-nums text-stone-900 mt-0.5"
            >
              {formatRupiah(preview.currentSellingPrice)}
              <span className="text-[11px] font-normal text-stone-400">/{product.unit}</span>
            </p>
            <p className="text-[10px] text-stone-500 mt-1 tabular-nums leading-snug">
              Margin {preview.oldMarginPct}% · jadi{' '}
              <span
                className={
                  Number(preview.projectedMarginWithOldSellPct) <= 0
                    ? 'font-semibold text-rose-700'
                    : 'font-semibold text-stone-700'
                }
              >
                {preview.projectedMarginWithOldSellPct}%
              </span>
            </p>
            {existingWholesaleTier && (
              <p
                data-testid="restock-prev-wholesale"
                className="text-[10px] font-mono tabular-nums text-emerald-700 mt-0.5 leading-snug"
              >
                Grosir &ge;{Number(existingWholesaleTier.minQty)}: {formatRupiah(existingWholesaleTier.tierPrice)}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Sellable Product Price Adjustment Controls */}
      {!isRawMaterial && (
        <div className="space-y-3 pt-2 border-t border-stone-200">
          {/* Loss / below-cost alert */}
          {(preview.isBelowNewAvgCost || preview.isBelowNewBuyCost) && (
            <div
              role="alert"
              data-testid="restock-loss-risk-warning"
              className="flex items-start gap-2 px-3 py-2 rounded-lg border border-rose-200 bg-rose-50 text-xs text-rose-900"
            >
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" strokeWidth={1.75} />
              <p className="leading-snug font-medium">
                {preview.isBelowNewAvgCost
                  ? `Peringatan: Harga jual (${formatRupiah(proposedSellingPrice || product.sellingPrice)}) lebih rendah atau sama dengan HPP baru (${formatRupiah(preview.newAvgCost)}). Segera naikkan agar tidak rugi.`
                  : `Peringatan: Harga beli kulakan baru (${formatRupiah(preview.newBaseUnitCost)}) melebihi atau sama dengan harga jual (${formatRupiah(proposedSellingPrice || product.sellingPrice)}). Disarankan sesuaikan harga jual.`}
              </p>
            </div>
          )}

          {/* Quick margin presets with unmistakable green active indicator + rounding */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-stone-500">Saran cepat:</span>
              {QUICK_MARGINS.map((pct) => {
                const isActive = activeMarginPreset === pct;
                return (
                  <button
                    key={pct}
                    type="button"
                    data-testid={`restock-margin-preset-${pct}`}
                    aria-pressed={isActive}
                    disabled={!hasEffectiveCost}
                    onClick={() => handleApplyQuickMargin(pct)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-mono font-semibold tabular-nums rounded-md border transition-colors disabled:opacity-40 whitespace-nowrap ${
                      isActive
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-stone-700 border-stone-200 hover:bg-emerald-50 hover:border-emerald-300 hover:text-emerald-800'
                    }`}
                  >
                    {isActive && <Check className="w-3 h-3 shrink-0" strokeWidth={2.25} />}
                    <span>+{pct}%</span>
                  </button>
                );
              })}
            </div>
            <select
              aria-label="Pembulatan harga jual baru"
              data-testid="restock-rounding-select"
              value={roundingStep}
              onChange={(e) => setRoundingStep(Number(e.target.value) as 0 | 100 | 500 | 1000)}
              className="px-2 py-1 text-[11px] text-stone-700 bg-white border border-stone-200 rounded-md focus:outline-none focus:border-emerald-600"
            >
              <option value={0}>Tanpa bulat</option>
              <option value={100}>Bulat Rp100</option>
              <option value={500}>Bulat Rp500</option>
              <option value={1000}>Bulat Rp1.000</option>
            </select>
          </div>

          {/* Single Full-Width Harga Jual Eceran Baru Input (No redundant Margin input!) */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label
                htmlFor="restock-new-sell-price"
                className="block text-xs font-semibold text-stone-800 truncate"
              >
                Harga Jual Eceran Baru / {product.unit} (Rp)
              </label>
              <div className="flex items-center gap-2 shrink-0">
                {activeMarginPreset !== null && (
                  <span
                    data-testid="restock-active-preset-indicator"
                    className="text-[11px] font-semibold text-emerald-700 whitespace-nowrap"
                  >
                    Saran +{activeMarginPreset}% aktif
                  </span>
                )}
                {preview.sellingPriceChanged ? (
                  <button
                    type="button"
                    data-testid="restock-reset-old-sell-btn"
                    onClick={() => handleManualSellChange(oldSellRounded)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-500 hover:text-stone-900 whitespace-nowrap"
                  >
                    <RotateCcw className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                    <span>Tetap Lama</span>
                  </button>
                ) : (
                  <span className="text-[11px] text-stone-400 whitespace-nowrap">
                    Pilih saran atau ketik custom
                  </span>
                )}
              </div>
            </div>
            <input
              id="restock-new-sell-price"
              data-testid="restock-new-sell-input"
              type="number"
              min="0"
              step="1"
              value={proposedSellingPrice}
              onChange={(e) => handleManualSellChange(e.target.value)}
              className={`w-full px-3 py-2 text-sm font-mono font-semibold tabular-nums bg-white border rounded-lg focus:outline-none focus:ring-2 ${
                preview.isBelowNewAvgCost || preview.isBelowNewBuyCost
                  ? 'border-rose-400 bg-rose-50/40 text-rose-900 focus:border-rose-500 focus:ring-rose-500/20'
                  : 'border-stone-200 text-stone-900 focus:border-emerald-600 focus:ring-emerald-600/20'
              }`}
            />
          </div>

          {/* Live Profit & Margin Readout Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-white border border-stone-200 rounded-lg">
            <div className="flex items-center gap-2 text-xs">
              <span className="text-stone-500">Estimasi Laba / {product.unit}:</span>
              <span
                data-testid="restock-new-margin-readout"
                className={`font-mono font-bold tabular-nums whitespace-nowrap ${
                  new Decimal(preview.newProfitPerUnit).lte(0)
                    ? 'text-rose-700'
                    : 'text-emerald-700'
                }`}
              >
                {formatRupiah(preview.newProfitPerUnit)} (Margin {preview.newMarginPct}%)
              </span>
            </div>
            {preview.sellingPriceChanged && (
              <span className="text-[11px] font-semibold text-emerald-800 whitespace-nowrap">
                Harga Eceran Diubah
              </span>
            )}
          </div>

          {/* 1-click historical margin suggestions with active green indicator */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-stone-500 inline-flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-emerald-700" strokeWidth={1.75} />
              <span>Jaga margin lama ({preview.targetMarginPct}%):</span>
            </span>
            {Number(recAvgRounded) > 0 && (
              <button
                type="button"
                data-testid="restock-apply-rec-avg-btn"
                aria-pressed={activeHistoricalMode === 'AVG'}
                onClick={() => handleApplyHistoricalRec('AVG', recAvgRounded)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-mono font-semibold tabular-nums rounded-md border transition-colors ${
                  activeHistoricalMode === 'AVG'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border-emerald-200'
                }`}
              >
                {activeHistoricalMode === 'AVG' && (
                  <Check className="w-3 h-3 shrink-0" strokeWidth={2.25} />
                )}
                <span>HPP Rata-Rata: {formatRupiah(recAvgRounded)}</span>
              </button>
            )}
            {Number(recLatestRounded) > 0 && recLatestRounded !== recAvgRounded && (
              <button
                type="button"
                data-testid="restock-apply-rec-latest-btn"
                aria-pressed={activeHistoricalMode === 'LATEST'}
                onClick={() => handleApplyHistoricalRec('LATEST', recLatestRounded)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-mono font-semibold tabular-nums rounded-md border transition-colors ${
                  activeHistoricalMode === 'LATEST'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'text-stone-800 bg-white hover:bg-stone-100 border-stone-300'
                }`}
              >
                {activeHistoricalMode === 'LATEST' && (
                  <Check className="w-3 h-3 shrink-0" strokeWidth={2.25} />
                )}
                <span>Dari Beli Baru: {formatRupiah(recLatestRounded)}</span>
              </button>
            )}
          </div>

          {/* Optional Wholesale Pricing Adjustment right inside Restock */}
          {!isRawMaterial &&
            enableWholesale !== undefined &&
            onChangeEnableWholesale &&
            wholesaleMinQty !== undefined &&
            onChangeWholesaleMinQty &&
            wholesaleUnitPrice !== undefined &&
            onChangeWholesaleUnitPrice && (
              <div className="pt-2 border-t border-stone-200 space-y-2">
                {existingWholesaleTier && (
                  <p className="text-[11px] text-stone-600 font-mono tabular-nums">
                    Grosir sebelumnya: min. {Number(existingWholesaleTier.minQty)} {product.unit} ·{' '}
                    {formatRupiah(existingWholesaleTier.tierPrice)}/{product.unit}
                  </p>
                )}
                <WholesalePricingSection
                  compact
                  unit={product.unit}
                  costPrice={effectiveNewCost}
                  sellingPrice={proposedSellingPrice || product.sellingPrice}
                  enableWholesale={enableWholesale}
                  onChangeEnableWholesale={onChangeEnableWholesale}
                  wholesaleMinQty={wholesaleMinQty}
                  onChangeWholesaleMinQty={onChangeWholesaleMinQty}
                  wholesaleUnitPrice={wholesaleUnitPrice}
                  onChangeWholesaleUnitPrice={onChangeWholesaleUnitPrice}
                />
              </div>
            )}

          {/* Concise CPA guidance note */}
          <p className="text-[11px] text-stone-500 flex items-start gap-1.5 leading-relaxed">
            <Info className="w-3.5 h-3.5 text-stone-400 shrink-0 mt-0.5" strokeWidth={1.75} />
            <span>
              Pembukuan memakai HPP Rata-Rata Tertimbang (Moving Average, standar SAK EMKM &amp; DJP) agar satu barcode tetap punya satu harga jual rapi di kasir. Secara fisik di rak, tetap dahulukan stok lama keluar lebih dulu (FIFO).
            </span>
          </p>
        </div>
      )}
    </div>
  );
}
