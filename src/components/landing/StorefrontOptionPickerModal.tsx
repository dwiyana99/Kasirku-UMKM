import React, { useEffect, useMemo, useState } from 'react';
import Decimal from 'decimal.js';
import { Check, Minus, Plus, X } from 'lucide-react';
import { formatRupiah } from '../../lib/pos/checkout-service';
import {
  buildStorefrontLineKey,
  computeStorefrontCustomizedUnitPrice,
  type StorefrontCartLine,
} from '../../lib/storefront/wa-order-cart';
import type { PublicLandingCatalogItem } from '../../types/domain';

interface StorefrontOptionPickerModalProps {
  item: PublicLandingCatalogItem | null;
  accentBgClass: string;
  accentHoverClass: string;
  ctaTextClass: string;
  onClose: () => void;
  onConfirm: (line: Omit<StorefrontCartLine, 'qty'>, qty: number) => void;
}

export function StorefrontOptionPickerModal({
  item,
  accentBgClass,
  accentHoverClass,
  ctaTextClass,
  onClose,
  onConfirm,
}: StorefrontOptionPickerModalProps) {
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);
  const [selectedModifiers, setSelectedModifiers] = useState<Record<string, string[]>>({});
  const [qty, setQty] = useState(1);
  const [itemNotes, setItemNotes] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (!item) return;
    setQty(1);
    setItemNotes('');
    setValidationError(null);

    if (item.variants && item.variants.length > 0) {
      setSelectedVariantId(item.variants[0].id);
    } else {
      setSelectedVariantId(null);
    }

    const initialMods: Record<string, string[]> = {};
    for (const group of item.modifierGroups ?? []) {
      const defaults = group.options.filter((opt) => opt.isDefault).map((opt) => opt.id);
      if (defaults.length > 0) {
        initialMods[group.id] = group.selectionType === 'SINGLE' ? [defaults[0]] : defaults;
      } else if (group.required && group.options.length > 0) {
        initialMods[group.id] = [group.options[0].id];
      } else {
        initialMods[group.id] = [];
      }
    }
    setSelectedModifiers(initialMods);
  }, [item]);

  const selectedVariant = useMemo(() => {
    if (!item?.variants?.length || !selectedVariantId) return null;
    return item.variants.find((v) => v.id === selectedVariantId) ?? null;
  }, [item, selectedVariantId]);

  const selectedModifierOptions = useMemo(() => {
    if (!item?.modifierGroups?.length) return [];
    const list: Array<{ groupName: string; optionId: string; label: string; priceDelta: string }> = [];
    for (const group of item.modifierGroups) {
      const chosenIds = selectedModifiers[group.id] ?? [];
      for (const opt of group.options) {
        if (chosenIds.includes(opt.id)) {
          list.push({
            groupName: group.name,
            optionId: opt.id,
            label: opt.label,
            priceDelta: opt.priceDelta,
          });
        }
      }
    }
    return list;
  }, [item, selectedModifiers]);

  const unitPrice = useMemo(() => {
    if (!item) return '0.0000';
    return computeStorefrontCustomizedUnitPrice({
      basePrice: item.sellingPrice,
      variantPrice: selectedVariant?.sellingPrice,
      modifierPriceDeltas: selectedModifierOptions.map((m) => m.priceDelta),
    });
  }, [item, selectedVariant, selectedModifierOptions]);

  const lineTotal = useMemo(
    () => new Decimal(unitPrice).times(qty).toFixed(4),
    [unitPrice, qty]
  );

  if (!item) return null;

  const toggleModifierOption = (
    groupId: string,
    optionId: string,
    selectionType: 'SINGLE' | 'MULTIPLE',
    maxSelect?: number
  ) => {
    setValidationError(null);
    setSelectedModifiers((prev) => {
      const current = prev[groupId] ?? [];
      if (selectionType === 'SINGLE') {
        return { ...prev, [groupId]: [optionId] };
      }
      if (current.includes(optionId)) {
        return { ...prev, [groupId]: current.filter((id) => id !== optionId) };
      }
      if (maxSelect && current.length >= maxSelect) {
        return prev;
      }
      return { ...prev, [groupId]: [...current, optionId] };
    });
  };

  const handleSubmit = () => {
    for (const group of item.modifierGroups ?? []) {
      const chosen = selectedModifiers[group.id] ?? [];
      if (group.required && chosen.length === 0) {
        setValidationError(`Pilih salah satu opsi pada "${group.name}" terlebih dahulu.`);
        return;
      }
    }

    const modifierIds = selectedModifierOptions.map((m) => m.optionId);
    const modifierSummary = selectedModifierOptions.map((m) => m.label).join(', ');
    const lineKey = buildStorefrontLineKey({
      productId: item.id,
      variantId: selectedVariant?.id,
      modifierOptionIds: modifierIds,
      itemNotes,
    });

    onConfirm(
      {
        lineKey,
        productId: item.id,
        name: item.name,
        unit: item.unit,
        unitPrice,
        variantLabel: selectedVariant?.name,
        modifierSummary: modifierSummary || undefined,
        itemNotes: itemNotes.trim() || undefined,
      },
      qty
    );
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-stone-950/55 flex items-end sm:items-center justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Pilih opsi untuk ${item.name}`}
      data-testid="storefront-option-picker-modal"
    >
      <div className="bg-white border border-stone-200 rounded-t-2xl sm:rounded-xl w-full max-w-md max-h-[88vh] flex flex-col overflow-hidden shadow-xl text-stone-900">
        {/* Header */}
        <div className="px-5 py-4 border-b border-stone-200 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-stone-900 leading-snug">{item.name}</h3>
            <p className="text-xs font-mono tabular-nums text-stone-500 mt-0.5">
              Harga dasar {formatRupiah(item.sellingPrice)} / {item.unit}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pilihan opsi"
            className="p-2 text-stone-400 hover:text-stone-900 rounded-lg shrink-0"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {/* Variant Matrix Picker */}
          {item.variants && item.variants.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-stone-800">Pilih Varian</p>
                <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                  Wajib
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {item.variants.map((variant) => {
                  const active = selectedVariantId === variant.id;
                  return (
                    <button
                      key={variant.id}
                      type="button"
                      onClick={() => setSelectedVariantId(variant.id)}
                      className={`text-left px-3 py-2.5 min-h-[44px] rounded-lg border text-xs transition-colors ${
                        active
                          ? 'border-emerald-600 bg-emerald-50/70 text-emerald-950 font-semibold'
                          : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                      }`}
                    >
                      <span className="block truncate">{variant.name}</span>
                      <span className="block text-[11px] font-mono tabular-nums text-stone-500 mt-0.5">
                        {formatRupiah(variant.sellingPrice)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* F&B Modifier Groups */}
          {(item.modifierGroups ?? []).map((group) => {
            const chosenIds = selectedModifiers[group.id] ?? [];
            return (
              <div key={group.id} className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-stone-800">{group.name}</p>
                  <span className="text-[10px] font-medium text-stone-500">
                    {group.required ? 'Wajib pilih' : 'Opsional'}
                    {group.selectionType === 'MULTIPLE' && group.maxSelect
                      ? ` · Maks ${group.maxSelect}`
                      : ''}
                  </span>
                </div>
                <div className="space-y-1.5">
                  {group.options.map((opt) => {
                    const isSelected = chosenIds.includes(opt.id);
                    const deltaNum = Number(opt.priceDelta || 0);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`storefront-mod-opt-${opt.id}`}
                        onClick={() =>
                          toggleModifierOption(
                            group.id,
                            opt.id,
                            group.selectionType,
                            group.maxSelect
                          )
                        }
                        className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 min-h-[42px] rounded-lg border text-xs transition-colors ${
                          isSelected
                            ? 'border-emerald-600 bg-emerald-50/70 text-emerald-950 font-semibold'
                            : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2 min-w-0">
                          <span
                            className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                              isSelected
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'border-stone-300 bg-white'
                            }`}
                          >
                            {isSelected && <Check className="w-3 h-3" strokeWidth={2.5} />}
                          </span>
                          <span className="truncate">{opt.label}</span>
                        </span>
                        <span className="font-mono tabular-nums text-[11px] text-stone-600 shrink-0">
                          {deltaNum > 0
                            ? `+${formatRupiah(opt.priceDelta)}`
                            : deltaNum < 0
                            ? formatRupiah(opt.priceDelta)
                            : 'Gratis'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {/* Optional per-item note */}
          <div>
            <label
              htmlFor="storefront-item-note-input"
              className="block text-xs font-semibold text-stone-700 mb-1"
            >
              Catatan Khusus Item (opsional)
            </label>
            <input
              id="storefront-item-note-input"
              type="text"
              value={itemNotes}
              onChange={(e) => setItemNotes(e.target.value)}
              placeholder="Contoh: Sambal dipisah, tanpa seledri..."
              className="w-full min-h-[40px] px-3 py-2 text-xs bg-white border border-stone-300 rounded-lg focus:outline-none focus:border-emerald-600"
            />
          </div>

          {validationError && (
            <p role="alert" className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              {validationError}
            </p>
          )}
        </div>

        {/* Footer: Qty Stepper + Confirm CTA */}
        <div className="px-5 py-3.5 border-t border-stone-200 bg-stone-50/70 flex items-center gap-3">
          <div className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white p-0.5 shrink-0">
            <button
              type="button"
              aria-label="Kurangi jumlah"
              onClick={() => setQty((prev) => Math.max(1, prev - 1))}
              className="w-9 h-9 rounded-md flex items-center justify-center text-stone-700 hover:bg-stone-100"
            >
              <Minus className="w-3.5 h-3.5" strokeWidth={2} />
            </button>
            <span className="min-w-[26px] text-center text-xs font-mono font-bold tabular-nums">
              {qty}
            </span>
            <button
              type="button"
              aria-label="Tambah jumlah"
              onClick={() => setQty((prev) => prev + 1)}
              className="w-9 h-9 rounded-md flex items-center justify-center text-stone-700 hover:bg-stone-100"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={2} />
            </button>
          </div>

          <button
            type="button"
            data-testid="storefront-confirm-options-btn"
            onClick={handleSubmit}
            className={`flex-1 min-h-[44px] inline-flex items-center justify-between gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${accentBgClass} ${accentHoverClass} ${ctaTextClass}`}
          >
            <span>Tambah ke Keranjang</span>
            <span className="font-mono tabular-nums font-bold">{formatRupiah(lineTotal)}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
