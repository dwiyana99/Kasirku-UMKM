import React from 'react';
import Decimal from 'decimal.js';
import { Layers, Plus } from 'lucide-react';
import { ModalShell } from '../ui/ModalShell';
import { formatRupiah } from '../../lib/pos/checkout-service';
import {
  getEffectiveVariantPrice,
  type ProductVariantItem,
} from '../../lib/catalog/variant-matrix-engine';
import type { Product } from '../../types/domain';

interface VariantPickerModalProps {
  open: boolean;
  onClose: () => void;
  product: Product | null;
  onSelectVariant: (product: Product, variant: ProductVariantItem) => void;
}

export function VariantPickerModal({
  open,
  onClose,
  product,
  onSelectVariant,
}: VariantPickerModalProps) {
  if (!product) return null;
  const variants = product.variantMatrix ?? [];

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      closeOnEscape={true}
      headerId="pos-variant-picker-title"
      title={`Pilih Varian: ${product.name}`}
      subtitle="Ketuk varian ukuran, warna, atau kemasan untuk menambahkan ke keranjang."
      maxWidthClass="max-w-md"
    >
      <div data-testid="pos-variant-picker-modal" className="p-4 sm:p-5 space-y-2.5">
        {variants.length === 0 ? (
          <p className="text-xs text-stone-500 py-4 text-center">Belum ada varian aktif.</p>
        ) : (
          <div className="divide-y divide-stone-100 dark:divide-stone-800 border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden">
            {variants.map((variant) => {
              const stockDec = new Decimal(variant.stockQty || '0');
              const outOfStock = product.itemType === 'RETAIL_GOODS' && stockDec.lte(0);
              const price = getEffectiveVariantPrice(product, variant);
              return (
                <button
                  key={variant.id}
                  type="button"
                  disabled={outOfStock}
                  data-testid={`pos-variant-opt-${variant.id}`}
                  onClick={() => {
                    onSelectVariant(product, variant);
                    onClose();
                  }}
                  className={`w-full px-4 py-3 text-left flex items-center justify-between gap-3 ${
                    outOfStock
                      ? 'bg-stone-50 dark:bg-stone-900/60 opacity-50 cursor-not-allowed'
                      : 'bg-white dark:bg-[#1C1917] hover:bg-emerald-50/70 dark:hover:bg-emerald-950/40'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Layers className="w-3.5 h-3.5 text-emerald-600 shrink-0" strokeWidth={1.75} />
                      <span className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                        {variant.name}
                      </span>
                    </div>
                    <p className="text-[11px] font-mono tabular-nums text-stone-500 dark:text-stone-400 mt-0.5">
                      {variant.sku}
                      {product.itemType === 'RETAIL_GOODS'
                        ? ` · Stok ${stockDec.toFixed(0)} ${product.unit}`
                        : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className="font-mono text-sm font-bold tabular-nums text-stone-900 dark:text-stone-100">
                      {formatRupiah(price)}
                    </span>
                    {!outOfStock && (
                      <span className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center">
                        <Plus className="w-4 h-4" strokeWidth={2} />
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </ModalShell>
  );
}
