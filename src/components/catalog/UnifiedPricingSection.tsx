import React, { useMemo, useState } from 'react';
import Decimal from 'decimal.js';
import {
  AlertTriangle,
  Calculator,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Percent,
  Sparkles,
} from 'lucide-react';
import {
  canUsePricingSimulator,
  computeSimpleMarginPrice,
  evaluateSellingPriceAgainstCost,
} from '../../lib/catalog/pricing-simulator';
import { formatRupiah } from '../../lib/pos/checkout-service';
import type { AddOnModuleCode, BusinessVertical, SubscriptionPlanCode } from '../../types/domain';
import { SellingPriceSimulator } from './SellingPriceSimulator';

interface UnifiedPricingSectionProps {
  unit: string;
  costPrice: string;
  onChangeCostPrice: (val: string) => void;
  sellingPrice: string;
  onChangeSellingPrice: (val: string) => void;
  /** True for retail merchandise; false for F&B/service items */
  isRetailType?: boolean;
  /** True when cost is locked to BOM recipe calculation */
  costLockedByBom?: boolean;
  /** Optional custom input IDs (defaults to cat-cost & cat-price for AddEditItemModal compatibility) */
  costInputId?: string;
  sellInputId?: string;
  /** Compact density for QuickAddBarcodeProductModal */
  compact?: boolean;
  /** True when parent form is temporarily locked (e.g., active barcode scan or lookup) */
  disabled?: boolean;
  /** Optional plan context for expandable BASIC/PRO/EXPERT anti-loss operational simulator */
  planCode?: SubscriptionPlanCode;
  activeAddOns?: AddOnModuleCode[];
  vertical?: BusinessVertical;
  isPkp?: boolean;
  onUpgradePlan?: () => void;
}

const QUICK_MARGINS = [10, 15, 20, 25, 30];

/**
 * Unified Cost -> Single Selling Price & Quick Margin Preset component.
 * - Eliminates duplicate selling price boxes and buggy editable margin inputs.
 * - Clicking a quick margin preset (+10%..+30%) highlights it in green (active indicator)
 *   and immediately fills the single Harga Jual Eceran input.
 * - Seller can freely type any custom selling price in the same input, with instant live
 *   profit & margin % readout plus a clear below-cost warning.
 */
export function UnifiedPricingSection({
  unit,
  costPrice,
  onChangeCostPrice,
  sellingPrice,
  onChangeSellingPrice,
  isRetailType = true,
  costLockedByBom = false,
  disabled = false,
  costInputId = 'cat-cost',
  sellInputId = 'cat-price',
  compact = false,
  planCode,
  activeAddOns,
  vertical,
  isPkp = false,
  onUpgradePlan,
}: UnifiedPricingSectionProps) {
  const unitLabel = unit.trim() || 'pcs';
  const [activeMarginPreset, setActiveMarginPreset] = useState<number | null>(null);
  const [lastPresetMargin, setLastPresetMargin] = useState<number>(15);
  const [roundingStep, setRoundingStep] = useState<0 | 100 | 500 | 1000>(500);
  const [showAdvancedSim, setShowAdvancedSim] = useState(false);

  const hasValidCost = useMemo(() => {
    try {
      return new Decimal(costPrice || '0').gt(0);
    } catch {
      return false;
    }
  }, [costPrice]);

  const suggestion = useMemo(
    () => computeSimpleMarginPrice(costPrice, activeMarginPreset ?? lastPresetMargin, roundingStep),
    [costPrice, activeMarginPreset, lastPresetMargin, roundingStep]
  );

  const recommendedRounded = useMemo(() => {
    try {
      return new Decimal(suggestion.recommendedPrice || '0').toFixed(0);
    } catch {
      return '0';
    }
  }, [suggestion.recommendedPrice]);

  const evalResult = useMemo(
    () =>
      evaluateSellingPriceAgainstCost({
        costPrice,
        sellingPrice,
      }),
    [costPrice, sellingPrice]
  );

  const handleApplyPreset = (pct: number) => {
    setActiveMarginPreset(pct);
    setLastPresetMargin(pct);
    if (!hasValidCost) return;
    const calc = computeSimpleMarginPrice(costPrice, pct, roundingStep);
    if (new Decimal(calc.recommendedPrice).gt(0)) {
      onChangeSellingPrice(new Decimal(calc.recommendedPrice).toFixed(0));
    }
  };

  const handleCostInputChange = (nextCost: string) => {
    onChangeCostPrice(nextCost);
    if (activeMarginPreset !== null) {
      const calc = computeSimpleMarginPrice(nextCost, activeMarginPreset, roundingStep);
      if (new Decimal(calc.costPrice).gt(0) && new Decimal(calc.recommendedPrice).gt(0)) {
        onChangeSellingPrice(new Decimal(calc.recommendedPrice).toFixed(0));
      }
    }
  };

  const handleSellingInputChange = (nextSell: string) => {
    setActiveMarginPreset(null);
    onChangeSellingPrice(nextSell);
  };

  const handleRoundingChange = (nextStep: 0 | 100 | 500 | 1000) => {
    setRoundingStep(nextStep);
    if (activeMarginPreset !== null && hasValidCost) {
      const calc = computeSimpleMarginPrice(costPrice, activeMarginPreset, nextStep);
      if (new Decimal(calc.recommendedPrice).gt(0)) {
        onChangeSellingPrice(new Decimal(calc.recommendedPrice).toFixed(0));
      }
    }
  };

  const showApplySuggestionBtn =
    hasValidCost &&
    Number(recommendedRounded) > 0 &&
    sellingPrice.trim() !== recommendedRounded;

  const canShowAdvancedSim =
    !compact && Boolean(planCode) && canUsePricingSimulator(planCode, activeAddOns);

  return (
    <div data-testid="unified-pricing-section" className="space-y-3">
      {/* Step 1: Harga Beli / Modal (HPP) per unit */}
      <div
        data-testid={isRetailType ? 'modal-retail-purchase-price' : 'modal-cost-price'}
        className="space-y-1"
      >
        <label
          htmlFor={costInputId}
          className="block text-xs font-semibold text-stone-800"
        >
          {costLockedByBom
            ? `HPP / Modal per ${unitLabel} (Tersinkron BOM)`
            : isRetailType
            ? `Harga Beli / Kulakan per ${unitLabel} (Rp) *`
            : `HPP / Modal Estimasi per ${unitLabel} (Rp)`}
        </label>
        <input
          id={costInputId}
          data-testid="unified-cost-price-input"
          type="number"
          required={isRetailType && !costLockedByBom}
          min="0"
          step="any"
          disabled={disabled || costLockedByBom}
          value={costPrice}
          onChange={(e) => handleCostInputChange(e.target.value)}
          placeholder="mis. 22000"
          className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600 disabled:bg-stone-100 disabled:text-stone-600 disabled:cursor-not-allowed"
        />
      </div>

      {/* Step 2: Single Unified Selling Price + Quick Margin Presets Panel */}
      <div
        className={`${compact ? 'p-3' : 'p-4'} bg-stone-50 border border-stone-200 rounded-xl space-y-3`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Percent className="w-4 h-4 text-emerald-700 shrink-0" strokeWidth={1.75} />
            <h3 className="text-xs font-semibold text-stone-900">
              Harga Jual Eceran &amp; Saran Cepat Margin
            </h3>
          </div>
          <select
            aria-label="Pembulatan harga jual"
            data-testid="unified-rounding-select"
            disabled={disabled}
            value={roundingStep}
            onChange={(e) => handleRoundingChange(Number(e.target.value) as 0 | 100 | 500 | 1000)}
            className="px-2 py-1 text-[11px] font-medium text-stone-700 bg-white border border-stone-200 rounded-md focus:outline-none focus:border-emerald-600 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <option value={0}>Tanpa pembulatan</option>
            <option value={100}>Bulatkan Rp100</option>
            <option value={500}>Bulatkan Rp500</option>
            <option value={1000}>Bulatkan Rp1.000</option>
          </select>
        </div>

        {/* Quick margin preset buttons with clear green active indicator */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-stone-500 mr-0.5">Saran cepat:</span>
          {QUICK_MARGINS.map((pct) => {
            const isActive = activeMarginPreset === pct;
            return (
              <button
                key={pct}
                type="button"
                data-testid={`unified-margin-preset-${pct}`}
                aria-pressed={isActive}
                disabled={disabled || !hasValidCost}
                onClick={() => handleApplyPreset(pct)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-mono font-semibold tabular-nums rounded-md border transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap ${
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
          {!hasValidCost && (
            <span className="text-[11px] text-stone-400">
              (Isi harga beli dulu untuk saran otomatis)
            </span>
          )}
        </div>

        {/* Single Full-Width Harga Jual Eceran Input (Quick Preset OR Custom Manual Price) */}
        <div>
          <div className="flex items-center justify-between gap-2 mb-1">
            <label
              htmlFor={sellInputId}
              className="block text-xs font-semibold text-stone-800 truncate"
            >
              Harga Jual Eceran / {unitLabel} (Rp) *
            </label>
            {showApplySuggestionBtn ? (
              <button
                type="button"
                data-testid="unified-apply-suggestion-btn"
                disabled={disabled}
                onClick={() => handleApplyPreset(lastPresetMargin)}
                className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold tabular-nums text-emerald-700 hover:text-emerald-800 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                <span>Pakai saran +{lastPresetMargin}% ({formatRupiah(recommendedRounded)})</span>
              </button>
            ) : activeMarginPreset !== null ? (
              <span
                data-testid="unified-active-preset-indicator"
                className="text-[11px] font-medium text-emerald-700 whitespace-nowrap shrink-0"
              >
                Saran +{activeMarginPreset}% aktif · bisa ketik custom
              </span>
            ) : (
              <span className="text-[11px] text-stone-400 whitespace-nowrap shrink-0">
                Pilih saran atau ketik custom
              </span>
            )}
          </div>
          <input
            id={sellInputId}
            data-testid="unified-selling-price-input"
            type="number"
            required
            min="1"
            step="1"
            disabled={disabled}
            value={sellingPrice}
            onChange={(e) => handleSellingInputChange(e.target.value)}
            placeholder={
              hasValidCost && Number(recommendedRounded) > 0
                ? `Saran ${formatRupiah(recommendedRounded)} atau ketik custom`
                : 'Ketik harga jual atau pilih margin di atas'
            }
            className={`w-full px-3 py-2 text-sm font-mono font-semibold tabular-nums bg-white border rounded-lg focus:outline-none focus:ring-2 disabled:bg-stone-100 disabled:text-stone-600 disabled:cursor-not-allowed ${
              evalResult.status === 'BELOW_COST'
                ? 'border-rose-400 bg-rose-50/40 text-rose-900 focus:border-rose-500 focus:ring-rose-500/20'
                : evalResult.status === 'EQUAL_COST'
                ? 'border-amber-400 bg-amber-50/40 text-amber-900 focus:border-amber-500 focus:ring-amber-500/20'
                : 'border-stone-200 text-stone-900 focus:border-emerald-600 focus:ring-emerald-600/20'
            }`}
          />
        </div>

        {/* Live Profit / Margin Readout OR Below-Cost Warning */}
        {evalResult.status === 'BELOW_COST' && (
          <div
            role="alert"
            data-testid="selling-price-below-cost-warning"
            className="flex items-start gap-2 px-3 py-2 rounded-lg border border-rose-200 bg-rose-50 text-xs text-rose-900"
          >
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" strokeWidth={1.75} />
            <p className="leading-snug font-medium">
              Peringatan: Harga jual ({formatRupiah(evalResult.sellingPrice)}) lebih kecil dari harga beli ({formatRupiah(evalResult.costPrice)}). Anda rugi{' '}
              <span className="font-mono font-bold tabular-nums">
                {formatRupiah(new Decimal(evalResult.profitPerUnit).abs())}
              </span>
              /{unitLabel} ({evalResult.marginPct}%).
            </p>
          </div>
        )}

        {evalResult.status === 'EQUAL_COST' && (
          <div
            role="alert"
            data-testid="selling-price-equal-cost-warning"
            className="flex items-start gap-2 px-3 py-2 rounded-lg border border-amber-200 bg-amber-50 text-xs text-amber-900"
          >
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" strokeWidth={1.75} />
            <p className="leading-snug">
              Peringatan: Harga jual sama dengan harga beli ({formatRupiah(evalResult.costPrice)}). Laba Rp0/{unitLabel} (impas).
            </p>
          </div>
        )}

        {evalResult.status === 'PROFITABLE' && hasValidCost && (
          <div
            data-testid="selling-price-profit-summary"
            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border border-emerald-200 bg-emerald-50/80 text-xs text-emerald-900"
          >
            <span className="inline-flex items-center gap-1.5 font-medium">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" strokeWidth={1.75} />
              <span>
                Estimasi untung:{' '}
                <strong className="font-mono tabular-nums">
                  +{formatRupiah(evalResult.profitPerUnit)}/{unitLabel}
                </strong>
              </span>
            </span>
            <span className="font-mono text-[11px] font-semibold tabular-nums text-emerald-800">
              Margin {evalResult.marginPct}% dari harga beli
            </span>
          </div>
        )}

        {/* Optional Collapsible Advanced Operational/Tax Simulator for BASIC/PRO/EXPERT */}
        {canShowAdvancedSim && (
          <div className="pt-2 border-t border-stone-200/80">
            <button
              type="button"
              data-testid="toggle-advanced-pricing-sim-btn"
              onClick={() => setShowAdvancedSim((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-700 hover:text-emerald-700 transition-colors"
            >
              <Calculator className="w-3.5 h-3.5 text-emerald-700 shrink-0" strokeWidth={1.75} />
              <span>Hitung Biaya Operasional, QRIS &amp; Pajak (Simulasi Anti-Rugi)</span>
              {showAdvancedSim ? (
                <ChevronUp className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              )}
            </button>
            {showAdvancedSim && (
              <div className="mt-3">
                <SellingPriceSimulator
                  planCode={planCode}
                  activeAddOns={activeAddOns}
                  vertical={vertical}
                  isPkp={isPkp}
                  costPrice={costPrice}
                  currentSellingPrice={sellingPrice}
                  onApplySellingPrice={(recommended) => handleSellingInputChange(recommended)}
                  onUpgradePlan={onUpgradePlan}
                />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
