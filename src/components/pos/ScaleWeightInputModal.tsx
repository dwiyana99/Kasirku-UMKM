import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Scale } from 'lucide-react';
import { ModalShell } from '../ui/ModalShell';
import { formatRupiah } from '../../lib/pos/checkout-service';
import {
  computePricePer100Gram,
  computeWeightedSubtotal,
} from '../../lib/pos/weight-scale-barcode-engine';
import type { Product } from '../../types/domain';

interface ScaleWeightInputModalProps {
  open: boolean;
  product: Product | null;
  sourceHint?: string;
  onClose: () => void;
  onConfirmWeight: (product: Product, weightKg: number, weightGrams: number) => void;
}

const GRAM_PRESETS = [
  { label: '100 g', grams: 100 },
  { label: '250 g', grams: 250 },
  { label: '500 g', grams: 500 },
  { label: '750 g', grams: 750 },
  { label: '1 kg', grams: 1000 },
  { label: '1,5 kg', grams: 1500 },
  { label: '2 kg', grams: 2000 },
];

export const ScaleWeightInputModal: React.FC<ScaleWeightInputModalProps> = ({
  open,
  product,
  sourceHint,
  onClose,
  onConfirmWeight,
}) => {
  const [inputUnit, setInputUnit] = useState<'gram' | 'kg'>('gram');
  const [rawWeight, setRawWeight] = useState('500');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open && product) {
      setInputUnit('gram');
      setRawWeight('500');
      setErrorMsg(null);
      window.setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 40);
    }
  }, [open, product]);

  const parsedNum = useMemo(() => {
    const clean = rawWeight.replace(',', '.').replace(/[^0-9.]/g, '');
    const n = Number(clean);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }, [rawWeight]);

  const calc = useMemo(() => {
    if (!product || parsedNum <= 0) {
      return { weightKg: 0, weightGrams: 0, subtotalRp: '0' };
    }
    return computeWeightedSubtotal({
      pricePerKg: product.sellingPrice,
      weightValue: parsedNum,
      inputUnit,
    });
  }, [product, parsedNum, inputUnit]);

  const pricePer100g = useMemo(
    () => (product ? computePricePer100Gram(product.sellingPrice) : '0'),
    [product]
  );

  if (!product) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (calc.weightKg <= 0) {
      setErrorMsg('Masukkan berat timbangan lebih dari 0.');
      return;
    }
    onConfirmWeight(product, calc.weightKg, calc.weightGrams);
    onClose();
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      headerId="scale-weight-modal-title"
      title="Input Berat Timbangan di Kasir"
      subtitle={
        sourceHint ||
        'Masukkan hasil timbangan dalam gram atau kg. Total harga dihitung otomatis.'
      }
      maxWidthClass="max-w-md"
    >
      <form onSubmit={handleSubmit} className="p-5 space-y-4">
        <div className="rounded-lg border border-stone-200 bg-stone-50 p-3.5 space-y-1">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-stone-900">{product.name}</p>
              <p className="text-xs text-stone-500 font-mono">
                {product.pluCode ? `PLU ${product.pluCode} · ` : ''}
                SKU {product.sku}
              </p>
            </div>
            <Scale className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" strokeWidth={1.75} />
          </div>
          <div className="flex items-center justify-between pt-2 border-t border-stone-200 text-xs">
            <span className="text-stone-600">
              Harga per 100g:{' '}
              <strong className="font-mono tabular-nums text-stone-900">
                {formatRupiah(pricePer100g)}
              </strong>
            </span>
            <span className="text-stone-600">
              Per 1 kg:{' '}
              <strong className="font-mono tabular-nums text-emerald-700">
                {formatRupiah(product.sellingPrice)}
              </strong>
            </span>
          </div>
        </div>

        {/* Unit switcher: Gram vs Kilogram */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="pos-scale-weight-input"
              className="text-xs font-semibold text-stone-700"
            >
              Berat Hasil Timbangan
            </label>
            <div className="inline-flex rounded-lg bg-stone-100 p-0.5 border border-stone-200">
              <button
                type="button"
                data-testid="scale-unit-gram-btn"
                onClick={() => {
                  if (inputUnit === 'kg' && parsedNum > 0) {
                    setRawWeight(String(Math.round(parsedNum * 1000)));
                  }
                  setInputUnit('gram');
                  setErrorMsg(null);
                }}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md ${
                  inputUnit === 'gram'
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                Gram (g)
              </button>
              <button
                type="button"
                data-testid="scale-unit-kg-btn"
                onClick={() => {
                  if (inputUnit === 'gram' && parsedNum > 0) {
                    setRawWeight(String(Number((parsedNum / 1000).toFixed(3))));
                  }
                  setInputUnit('kg');
                  setErrorMsg(null);
                }}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md ${
                  inputUnit === 'kg'
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                Kilogram (kg)
              </button>
            </div>
          </div>

          <div className="relative">
            <input
              ref={inputRef}
              id="pos-scale-weight-input"
              data-testid="pos-scale-weight-input"
              type="text"
              inputMode="decimal"
              value={rawWeight}
              onChange={(e) => {
                setRawWeight(e.target.value);
                setErrorMsg(null);
              }}
              placeholder={inputUnit === 'gram' ? 'Contoh: 350 atau 650' : 'Contoh: 0.35 atau 1.25'}
              className="w-full px-3.5 py-2.5 pr-14 text-base font-mono tabular-nums font-semibold border border-stone-300 rounded-lg focus:outline-none focus:border-emerald-600"
            />
            <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-stone-500">
              {inputUnit === 'gram' ? 'gram' : 'kg'}
            </span>
          </div>
        </div>

        {/* Quick gram/kg buttons */}
        <div className="grid grid-cols-4 gap-1.5">
          {GRAM_PRESETS.map((preset) => (
            <button
              key={preset.grams}
              type="button"
              data-testid={`scale-preset-${preset.grams}`}
              onClick={() => {
                setInputUnit('gram');
                setRawWeight(String(preset.grams));
                setErrorMsg(null);
              }}
              className="px-2 py-1.5 text-xs font-mono tabular-nums font-medium border border-stone-200 bg-white hover:bg-emerald-50 hover:border-emerald-500 hover:text-emerald-800 text-stone-700 rounded-lg"
            >
              {preset.label}
            </button>
          ))}
        </div>

        {errorMsg && (
          <p role="alert" className="text-xs font-medium text-rose-700">
            {errorMsg}
          </p>
        )}

        {/* Live subtotal preview */}
        <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-medium text-emerald-800">Konversi Berat Masuk Keranjang</p>
            <p className="text-xs font-mono tabular-nums text-emerald-900 font-semibold">
              {calc.weightKg} kg ({calc.weightGrams.toLocaleString('id-ID')} gram)
            </p>
          </div>
          <div className="text-right">
            <p className="text-[11px] font-medium text-emerald-800">Subtotal</p>
            <p
              data-testid="scale-modal-subtotal"
              className="text-base font-bold font-mono tabular-nums text-emerald-800"
            >
              {formatRupiah(calc.subtotalRp)}
            </p>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-stone-100">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-stone-700 bg-stone-100 hover:bg-stone-200 rounded-lg"
          >
            Batal
          </button>
          <button
            type="submit"
            data-testid="scale-confirm-add-btn"
            className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
          >
            Masukkan ke Keranjang
          </button>
        </div>
      </form>
    </ModalShell>
  );
};
