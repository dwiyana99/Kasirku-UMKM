import React from 'react';
import Decimal from 'decimal.js';
import { Boxes, Package } from 'lucide-react';
import { formatRupiah } from '../../lib/pos/checkout-service';
import type {
  RestockPackPurchaseResult,
  RestockPurchaseMode,
} from '../../lib/inventory/restock-pricing-engine';

interface RestockPurchaseInputProps {
  unit: string;
  mode: RestockPurchaseMode;
  onChangeMode: (mode: RestockPurchaseMode) => void;
  // Satuan fields
  unitQty: string;
  onChangeUnitQty: (val: string) => void;
  unitCost: string;
  onChangeUnitCost: (val: string) => void;
  // Per Dus / Karton fields
  packCount: string;
  onChangePackCount: (val: string) => void;
  unitsPerPack: string;
  onChangeUnitsPerPack: (val: string) => void;
  pricePerPack: string;
  onChangePricePerPack: (val: string) => void;
  // Computed preview
  calc: RestockPackPurchaseResult;
  idPrefix?: string;
}

/**
 * Shared Kulakan / Restock purchase input supporting both:
 * - Beli Satuan (e.g. 10 pcs @ Rp2.800/pcs)
 * - Beli Per Dus / Karton (e.g. 2 dus × 40 pcs/dus @ Rp112.000/dus -> otomatis 80 pcs @ Rp2.800/pcs)
 */
export function RestockPurchaseInput({
  unit,
  mode,
  onChangeMode,
  unitQty,
  onChangeUnitQty,
  unitCost,
  onChangeUnitCost,
  packCount,
  onChangePackCount,
  unitsPerPack,
  onChangeUnitsPerPack,
  pricePerPack,
  onChangePricePerPack,
  calc,
  idPrefix = 'restock',
}: RestockPurchaseInputProps) {
  const unitLabel = unit.trim() || 'pcs';
  const totalQtyNum = new Decimal(calc.totalBaseQty || '0');
  const formattedTotalQty = totalQtyNum.isInteger()
    ? totalQtyNum.toFixed(0)
    : totalQtyNum.toFixed(2);

  return (
    <div data-testid="restock-purchase-input" className="space-y-3">
      {/* Mode Switcher: Beli Satuan vs Beli Per Dus / Karton */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-stone-900">Cara Beli / Kulakan dari Supplier</p>
          <p className="text-[11px] text-stone-500">
            {mode === 'PACK'
              ? `Isi jumlah dus, isi per dus, dan harga per dus. Harga beli per ${unitLabel} dihitung otomatis.`
              : `Masukkan jumlah beli dan harga beli langsung per ${unitLabel}.`}
          </p>
        </div>

        <div
          role="group"
          aria-label="Pilih cara beli kulakan"
          className="inline-flex items-center p-1 bg-stone-200/70 rounded-lg shrink-0 self-start sm:self-auto"
        >
          <button
            type="button"
            data-testid="restock-buy-mode-unit"
            aria-pressed={mode === 'UNIT'}
            onClick={() => onChangeMode('UNIT')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              mode === 'UNIT'
                ? 'bg-white text-stone-900 shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <Package className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
            <span>Beli Satuan ({unitLabel})</span>
          </button>
          <button
            type="button"
            data-testid="restock-buy-mode-pack"
            aria-pressed={mode === 'PACK'}
            onClick={() => onChangeMode('PACK')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              mode === 'PACK'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <Boxes className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
            <span>Beli Per Dus / Karton</span>
          </button>
        </div>
      </div>

      {/* Inputs based on selected mode */}
      {mode === 'UNIT' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor={`${idPrefix}-qty`}
              className="block text-xs font-semibold text-stone-700 mb-1"
            >
              Jumlah Beli ({unitLabel}) *
            </label>
            <input
              id={`${idPrefix}-qty`}
              data-testid="restock-unit-qty-input"
              type="number"
              step="any"
              min="0.0001"
              required
              value={unitQty}
              onChange={(e) => onChangeUnitQty(e.target.value)}
              placeholder="mis. 20"
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600"
            />
          </div>
          <div>
            <label
              htmlFor={`${idPrefix}-cost`}
              className="block text-xs font-semibold text-stone-700 mb-1"
            >
              Harga Beli / {unitLabel} (Rp) *
            </label>
            <input
              id={`${idPrefix}-cost`}
              data-testid="restock-unit-cost-input"
              type="number"
              min="0"
              step="any"
              required
              value={unitCost}
              onChange={(e) => onChangeUnitCost(e.target.value)}
              placeholder="mis. 2800"
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600"
            />
          </div>
        </div>
      ) : (
        <div className="space-y-2.5 p-3.5 bg-stone-50 border border-stone-200 rounded-xl">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor={`${idPrefix}-pack-count`}
                className="block text-xs font-semibold text-stone-700 mb-1"
              >
                Jumlah Dus / Karton *
              </label>
              <input
                id={`${idPrefix}-pack-count`}
                data-testid="restock-pack-count-input"
                type="number"
                min="1"
                step="any"
                required
                value={packCount}
                onChange={(e) => onChangePackCount(e.target.value)}
                placeholder="mis. 2"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600"
              />
            </div>
            <div>
              <label
                htmlFor={`${idPrefix}-units-per-pack`}
                className="block text-xs font-semibold text-stone-700 mb-1"
              >
                Isi 1 Dus ({unitLabel}) *
              </label>
              <input
                id={`${idPrefix}-units-per-pack`}
                data-testid="restock-units-per-pack-input"
                type="number"
                min="1"
                step="1"
                required
                value={unitsPerPack}
                onChange={(e) => onChangeUnitsPerPack(e.target.value)}
                placeholder="mis. 40"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600"
              />
            </div>
            <div>
              <label
                htmlFor={`${idPrefix}-price-per-pack`}
                className="block text-xs font-semibold text-stone-700 mb-1"
              >
                Harga Beli / Dus (Rp) *
              </label>
              <input
                id={`${idPrefix}-price-per-pack`}
                data-testid="restock-price-per-pack-input"
                type="number"
                min="0"
                step="1"
                required
                value={pricePerPack}
                onChange={(e) => onChangePricePerPack(e.target.value)}
                placeholder="mis. 112000"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600"
              />
            </div>
          </div>

          {/* Auto-computed per-pcs summary strip */}
          <div
            data-testid="restock-pack-calc-summary"
            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-emerald-50/80 border border-emerald-200 rounded-lg text-xs text-emerald-950"
          >
            <span className="font-mono tabular-nums">
              Stok masuk:{' '}
              <strong>
                +{formattedTotalQty} {unitLabel}
              </strong>
            </span>
            <span className="font-mono tabular-nums">
              Harga beli otomatis:{' '}
              <strong data-testid="restock-pack-auto-unit-cost" className="text-emerald-800">
                {formatRupiah(calc.baseUnitCost)}/{unitLabel}
              </strong>
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
