import React, { useEffect, useMemo, useRef } from 'react';
import { AlertTriangle, CheckCircle2, Sparkles } from 'lucide-react';
import { formatRupiah } from '../../lib/pos/checkout-service';
import {
  computeWholesaleUnitSuggestion,
  evaluateWholesalePrice,
} from '../../lib/catalog/wholesale-pricing-engine';

interface WholesalePricingSectionProps {
  unit: string;
  costPrice: string;
  sellingPrice: string;
  enableWholesale: boolean;
  onChangeEnableWholesale: (enabled: boolean) => void;
  // Wholesale by minimum qty (PriceTier)
  wholesaleMinQty: string;
  onChangeWholesaleMinQty: (val: string) => void;
  wholesaleUnitPrice: string;
  onChangeWholesaleUnitPrice: (val: string) => void;
  compact?: boolean;
  disabled?: boolean;
}

/**
 * Shared, user-friendly Retail vs Wholesale selector for Add/Edit Product and Quick-Add Barcode.
 * - Default mode ("Eceran Saja") completely hides all wholesale fields and removes wholesale options in POS.
 * - Wholesale mode ("Eceran & Grosir") sells purely by minimum quantity (e.g. 6 pcs, 10 pcs, or 20 bungkus/slop)
 *   and auto-suggests safe wholesale prices strictly between purchase cost and retail selling price.
 */
export function WholesalePricingSection({
  unit,
  costPrice,
  sellingPrice,
  enableWholesale,
  onChangeEnableWholesale,
  wholesaleMinQty,
  onChangeWholesaleMinQty,
  wholesaleUnitPrice,
  onChangeWholesaleUnitPrice,
  compact = false,
  disabled = false,
}: WholesalePricingSectionProps) {
  const unitLabel = unit.trim() || 'pcs';
  const unitPriceManualRef = useRef<boolean>(Boolean(wholesaleUnitPrice));

  // Sync manual flag if external form resets fields to empty
  useEffect(() => {
    if (!wholesaleUnitPrice) {
      unitPriceManualRef.current = false;
    }
  }, [wholesaleUnitPrice]);

  const unitSuggestion = useMemo(
    () =>
      computeWholesaleUnitSuggestion({
        costPrice,
        retailPrice: sellingPrice,
        minQty: wholesaleMinQty || '6',
      }),
    [costPrice, sellingPrice, wholesaleMinQty]
  );

  const unitEval = useMemo(
    () =>
      evaluateWholesalePrice({
        costPrice,
        retailPrice: sellingPrice,
        wholesalePrice: wholesaleUnitPrice,
      }),
    [costPrice, sellingPrice, wholesaleUnitPrice]
  );

  // Auto-fill suggested wholesale unit price when minQty >= 2 and user hasn't manually overridden it
  useEffect(() => {
    if (!enableWholesale) return;
    const minQtyNum = Math.floor(Number(wholesaleMinQty || 0));
    if (minQtyNum < 2 || !unitSuggestion.canSuggest) return;
    if (!unitPriceManualRef.current && wholesaleUnitPrice !== unitSuggestion.suggestedUnitPrice) {
      onChangeWholesaleUnitPrice(unitSuggestion.suggestedUnitPrice);
    }
  }, [
    enableWholesale,
    wholesaleMinQty,
    unitSuggestion.canSuggest,
    unitSuggestion.suggestedUnitPrice,
    wholesaleUnitPrice,
    onChangeWholesaleUnitPrice,
  ]);

  const handleSelectMode = (wholesale: boolean) => {
    onChangeEnableWholesale(wholesale);
    if (!wholesale) {
      unitPriceManualRef.current = false;
    }
  };

  return (
    <div
      data-testid="wholesale-pricing-section"
      className={`${compact ? 'p-3' : 'p-4'} bg-stone-50 border border-stone-200 rounded-xl space-y-3`}
    >
      {/* Top Mode Selector: Eceran Saja vs Eceran & Grosir */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-stone-900">Cara Penjualan di Kasir</p>
          <p className="text-[11px] text-stone-500 mt-0.5">
            {enableWholesale
              ? `Harga grosir aktif otomatis di kasir POS saat beli mencapai minimal jumlah (mis. 10 ${unitLabel} atau 20 ${unitLabel}).`
              : 'Hanya dijual eceran. Opsi grosir disembunyikan di form dan kasir POS.'}
          </p>
        </div>

        <div
          role="group"
          aria-label="Pilih cara penjualan"
          className="inline-flex items-center p-1 bg-stone-200/70 rounded-lg shrink-0 self-start sm:self-auto"
        >
          <button
            type="button"
            data-testid="sales-mode-retail-only"
            disabled={disabled}
            aria-pressed={!enableWholesale}
            onClick={() => handleSelectMode(false)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 ${
              !enableWholesale
                ? 'bg-white text-stone-900 shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            Eceran Saja
          </button>
          <button
            type="button"
            data-testid="sales-mode-wholesale"
            disabled={disabled}
            aria-pressed={enableWholesale}
            onClick={() => handleSelectMode(true)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 ${
              enableWholesale
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            Eceran &amp; Grosir
          </button>
        </div>
      </div>

      {/* Expanded Wholesale Controls (Only rendered when Eceran & Grosir is selected) */}
      {enableWholesale && (
        <div
          data-testid="wholesale-section-fields"
          className="pt-3 border-t border-stone-200 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-stone-800">
              Harga Grosir Minimal Beli ({unitLabel})
            </p>
            {unitSuggestion.canSuggest &&
              wholesaleUnitPrice !== unitSuggestion.suggestedUnitPrice && (
                <button
                  type="button"
                  data-testid="wholesale-apply-suggestion-btn"
                  disabled={disabled}
                  onClick={() => {
                    unitPriceManualRef.current = false;
                    onChangeWholesaleUnitPrice(unitSuggestion.suggestedUnitPrice);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold font-mono tabular-nums text-emerald-800 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 border border-emerald-200 rounded-md whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                  <span>Pakai Saran: {formatRupiah(unitSuggestion.suggestedUnitPrice)}</span>
                </button>
              )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="wholesale-min-qty"
                className="block text-xs font-medium text-stone-700 mb-1"
              >
                Minimal Qty Grosir ({unitLabel})
              </label>
              <input
                id="wholesale-min-qty"
                data-testid="wholesale-min-qty-input"
                type="number"
                min="2"
                step="1"
                disabled={disabled}
                value={wholesaleMinQty}
                onChange={(e) => onChangeWholesaleMinQty(e.target.value)}
                placeholder="mis. 10 atau 20"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600 disabled:bg-stone-100 disabled:cursor-not-allowed"
              />
            </div>
            <div>
              <label
                htmlFor="wholesale-unit-price"
                className="block text-xs font-medium text-stone-700 mb-1"
              >
                Harga Grosir / {unitLabel} (Rp)
              </label>
              <input
                id="wholesale-unit-price"
                data-testid="wholesale-unit-price-input"
                type="number"
                min="1"
                step="1"
                disabled={disabled}
                value={wholesaleUnitPrice}
                onChange={(e) => {
                  unitPriceManualRef.current = true;
                  onChangeWholesaleUnitPrice(e.target.value);
                }}
                placeholder={
                  unitSuggestion.canSuggest
                    ? `Saran ${formatRupiah(unitSuggestion.suggestedUnitPrice)}`
                    : 'Isi harga jual eceran dulu'
                }
                className={`w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border rounded-lg focus:outline-none disabled:bg-stone-100 disabled:cursor-not-allowed ${
                  unitEval.status === 'BELOW_OR_EQUAL_COST'
                    ? 'border-rose-300 bg-rose-50/40 focus:border-rose-500'
                    : unitEval.status === 'ABOVE_OR_EQUAL_RETAIL'
                    ? 'border-amber-300 bg-amber-50/40 focus:border-amber-500'
                    : 'border-stone-200 focus:border-emerald-600'
                }`}
              />
            </div>
          </div>

          {/* Live validation & profit guidance for min-qty wholesale */}
          {!unitSuggestion.canSuggest && unitSuggestion.reason && Number(wholesaleMinQty) >= 2 && (
            <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" strokeWidth={1.75} />
              <span>{unitSuggestion.reason}</span>
            </p>
          )}

          {unitEval.status === 'BELOW_OR_EQUAL_COST' && (
            <p
              role="alert"
              data-testid="wholesale-price-error"
              className="text-[11px] text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-1.5 flex items-center gap-1.5"
            >
              <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" strokeWidth={1.75} />
              <span>{unitEval.message}</span>
            </p>
          )}

          {unitEval.status === 'ABOVE_OR_EQUAL_RETAIL' && (
            <p
              role="alert"
              data-testid="wholesale-price-warning"
              className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5 flex items-center gap-1.5"
            >
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" strokeWidth={1.75} />
              <span>{unitEval.message}</span>
            </p>
          )}

          {unitEval.status === 'VALID' && Number(wholesaleMinQty) >= 2 && (
            <p
              data-testid="wholesale-price-summary"
              className="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-1.5 font-mono tabular-nums flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" strokeWidth={1.75} />
              <span>
                Beli min. {Math.floor(Number(wholesaleMinQty))} {unitLabel}:{' '}
                {formatRupiah(wholesaleUnitPrice)}/{unitLabel} · {unitEval.message}
              </span>
            </p>
          )}
        </div>
      )}
    </div>
  );
}

