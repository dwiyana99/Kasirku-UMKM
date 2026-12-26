import React, { useEffect, useMemo, useState } from 'react';
import Decimal from 'decimal.js';
import { AlertCircle, Check, Minus, Plus, SlidersHorizontal, UtensilsCrossed } from 'lucide-react';
import { ModalShell } from '../ui/ModalShell';
import { formatRupiah } from '../../lib/pos/checkout-service';
import {
  calculateEffectiveModifiedUnitPrice,
  calculateModifierPriceDelta,
  getDefaultSelectedModifiers,
  getFoodBeverageQuickNotes,
  getVisibleModifierGroups,
  toggleModifierSelection,
  validateModifierSelections,
} from '../../lib/pos/modifier-engine';
import type { Product, SelectedOrderModifier } from '../../types/domain';

export interface ModifierPickerResult {
  qty: number;
  selectedModifiers: SelectedOrderModifier[];
  notes: string;
  effectiveUnitPrice: string;
}

interface ModifierPickerModalProps {
  open: boolean;
  product: Product | null;
  mode?: 'ADD' | 'EDIT';
  initialQty?: number;
  initialSelectedModifiers?: SelectedOrderModifier[];
  initialNotes?: string;
  onClose: () => void;
  onConfirm: (product: Product, result: ModifierPickerResult) => void;
}

export function ModifierPickerModal({
  open,
  product,
  mode = 'ADD',
  initialQty = 1,
  initialSelectedModifiers,
  initialNotes = '',
  onClose,
  onConfirm,
}: ModifierPickerModalProps) {
  const groups = useMemo(() => product?.modifierGroups ?? [], [product]);
  const [selected, setSelected] = useState<SelectedOrderModifier[]>([]);
  const [qty, setQty] = useState<number>(1);
  const [notes, setNotes] = useState<string>('');
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !product) return;
    setValidationError(null);
    setQty(Math.max(1, initialQty || 1));
    setNotes(initialNotes || '');
    if (initialSelectedModifiers && initialSelectedModifiers.length > 0) {
      setSelected(initialSelectedModifiers);
    } else {
      setSelected(getDefaultSelectedModifiers(product.modifierGroups));
    }
  }, [open, product, initialQty, initialNotes, initialSelectedModifiers]);

  const visibleGroups = useMemo(
    () => getVisibleModifierGroups(groups, selected),
    [groups, selected]
  );
  const modifierDelta = useMemo(() => calculateModifierPriceDelta(selected), [selected]);
  const effectiveUnitPrice = useMemo(
    () => (product ? calculateEffectiveModifiedUnitPrice(product.sellingPrice, selected) : '0.0000'),
    [product, selected]
  );
  const lineTotal = useMemo(
    () => new Decimal(effectiveUnitPrice).times(Math.max(1, qty)).toFixed(4),
    [effectiveUnitPrice, qty]
  );

  const quickNotes = useMemo(() => getFoodBeverageQuickNotes(product), [product]);

  if (!product) return null;

  const handleToggleOption = (groupId: string, optionId: string) => {
    const group = groups.find((g) => g.id === groupId);
    const opt = group?.options.find((o) => o.id === optionId);
    if (!group || !opt) return;
    setValidationError(null);
    setSelected((prev) => toggleModifierSelection(groups, prev, groupId, opt));
  };

  const handleAppendQuickNote = (chip: string) => {
    setNotes((prev) => {
      const clean = prev.trim();
      if (!clean) return chip;
      if (clean.toLowerCase().includes(chip.toLowerCase())) return clean;
      return `${clean}, ${chip}`;
    });
  };

  const handleSubmit = () => {
    const check = validateModifierSelections(groups, selected);
    if (!check.isValid) {
      setValidationError(check.error || 'Lengkapi pilihan opsi wajib terlebih dahulu.');
      return;
    }
    onConfirm(product, {
      qty: Math.max(1, qty),
      selectedModifiers: selected,
      notes: notes.trim(),
      effectiveUnitPrice,
    });
  };

  const hasDelta = new Decimal(modifierDelta).gt(0);

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      headerId="pos-modifier-picker-title"
      title={product.name}
      subtitle={`Harga dasar ${formatRupiah(product.sellingPrice)} / ${product.unit}`}
      maxWidthClass="max-w-lg"
    >
      <div
        data-testid="pos-modifier-picker-modal"
        className="flex flex-col max-h-[80vh]"
      >
        {/* Scrollable Modifier Options Body */}
        <div className="p-4 sm:p-5 space-y-5 overflow-y-auto flex-1">
          {/* Compact Product Header Strip */}
          <div className="flex items-center gap-3 pb-3 border-b border-stone-200 dark:border-stone-800">
            {product.imageUrl ? (
              <img
                src={product.imageUrl}
                alt={product.name}
                referrerPolicy="no-referrer"
                className="w-12 h-12 rounded-lg object-cover border border-stone-200 dark:border-stone-800 shrink-0"
              />
            ) : (
              <div className="w-12 h-12 rounded-lg bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 flex items-center justify-center shrink-0">
                <UtensilsCrossed className="w-5 h-5 text-stone-400" strokeWidth={1.75} />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-xs text-stone-600 dark:text-stone-300 line-clamp-2">
                {product.description || 'Pilih racikan, ukuran, atau permintaan khusus untuk menu ini.'}
              </p>
              <div className="flex items-center gap-2 mt-1 text-xs font-mono tabular-nums text-stone-500 dark:text-stone-400">
                <span>Dasar {formatRupiah(product.sellingPrice)}</span>
                {hasDelta && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                      Tambahan +{formatRupiah(modifierDelta)}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          {validationError && (
            <div
              role="alert"
              data-testid="modifier-validation-error"
              className="flex items-start gap-2 px-3 py-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
              <span>{validationError}</span>
            </div>
          )}

          {/* Modifier Groups */}
          {visibleGroups.map((group) => {
            const availableOpts = group.options.filter((o) => o.isAvailable !== false);
            if (availableOpts.length === 0) return null;
            const chosenCount = selected.filter((s) => s.groupId === group.id).length;

            return (
              <section
                key={group.id}
                data-testid={`modifier-group-${group.id}`}
                className="space-y-2.5"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                    {group.name}
                  </h3>
                  <span className="text-[11px] text-stone-500 dark:text-stone-400 whitespace-nowrap">
                    {group.required ? (
                      <strong className="text-rose-600 dark:text-rose-400 font-semibold">Wajib</strong>
                    ) : (
                      'Opsional'
                    )}
                    <span aria-hidden="true"> · </span>
                    {group.selectionType === 'SINGLE'
                      ? 'Pilih 1'
                      : group.maxSelect
                      ? `Maks ${group.maxSelect} (${chosenCount}/${group.maxSelect})`
                      : 'Pilih banyak'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {availableOpts.map((opt) => {
                    const isSelected = selected.some(
                      (s) => s.groupId === group.id && s.optionId === opt.id
                    );
                    const deltaDec = new Decimal(opt.priceDelta || '0');
                    const isMaxReached =
                      group.selectionType === 'MULTIPLE' &&
                      !isSelected &&
                      typeof group.maxSelect === 'number' &&
                      group.maxSelect > 0 &&
                      chosenCount >= group.maxSelect;

                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={isMaxReached}
                        aria-pressed={isSelected}
                        data-testid={`modifier-opt-${opt.id}`}
                        onClick={() => handleToggleOption(group.id, opt.id)}
                        className={`min-h-[44px] px-3 py-2 rounded-lg border text-left flex items-center justify-between gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 disabled:opacity-45 ${
                          isSelected
                            ? 'bg-emerald-50/90 dark:bg-emerald-950/40 border-emerald-600 dark:border-emerald-500 text-stone-900 dark:text-stone-50'
                            : 'bg-white dark:bg-[#141312] border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-200 hover:border-stone-300 dark:hover:border-stone-700'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-4 h-4 shrink-0 flex items-center justify-center border ${
                              group.selectionType === 'SINGLE' ? 'rounded-full' : 'rounded'
                            } ${
                              isSelected
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'border-stone-300 dark:border-stone-600 bg-transparent'
                            }`}
                          >
                            {isSelected && <Check className="w-3 h-3" strokeWidth={2.5} />}
                          </span>
                          <span className="text-xs font-medium truncate">{opt.label}</span>
                        </div>
                        {deltaDec.gt(0) && (
                          <span className="text-[11px] font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0">
                            +{formatRupiah(deltaDec)}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}

          {/* Special Kitchen / Barista Request Note */}
          <section className="space-y-2 pt-3 border-t border-stone-200 dark:border-stone-800">
            <div className="flex items-baseline justify-between gap-2">
              <label
                htmlFor="modifier-special-notes"
                className="text-sm font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-1.5"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-stone-500" strokeWidth={1.75} />
                <span>Catatan / Request Khusus</span>
              </label>
              <span className="text-[11px] text-stone-500 dark:text-stone-400">Opsional</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {quickNotes.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => handleAppendQuickNote(chip)}
                  className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#141312] text-stone-700 dark:text-stone-300 hover:border-emerald-500 hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors"
                >
                  + {chip}
                </button>
              ))}
            </div>
            <input
              id="modifier-special-notes"
              type="text"
              data-testid="modifier-special-notes-input"
              maxLength={140}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Misal: tanpa bawang, kuah dipisah, alergi kacang, sedotan kertas..."
              className="w-full px-3 py-2 text-xs bg-white dark:bg-[#141312] text-stone-900 dark:text-stone-100 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/30"
            />
          </section>
        </div>

        {/* Sticky Footer with Qty Stepper + Exact Price CTA */}
        <div className="px-4 sm:px-5 py-3.5 border-t border-stone-200 dark:border-stone-800 bg-stone-50/90 dark:bg-[#141312] flex items-center justify-between gap-3">
          <div className="inline-flex items-center border border-stone-200 dark:border-stone-700 rounded-lg bg-white dark:bg-[#1C1917]">
            <button
              type="button"
              aria-label="Kurangi jumlah"
              data-testid="modifier-qty-minus"
              onClick={() => setQty((prev) => Math.max(1, prev - 1))}
              className="w-9 h-9 flex items-center justify-center text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white"
            >
              <Minus className="w-3.5 h-3.5" strokeWidth={2} />
            </button>
            <span
              data-testid="modifier-qty-value"
              className="w-8 text-center text-sm font-mono font-bold tabular-nums text-stone-900 dark:text-stone-100"
            >
              {qty}
            </span>
            <button
              type="button"
              aria-label="Tambah jumlah"
              data-testid="modifier-qty-plus"
              onClick={() => setQty((prev) => prev + 1)}
              className="w-9 h-9 flex items-center justify-center text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={2} />
            </button>
          </div>

          <button
            type="button"
            data-testid="modifier-confirm-btn"
            onClick={handleSubmit}
            className="flex-1 min-h-[42px] px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors flex items-center justify-between gap-2 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
          >
            <span>{mode === 'EDIT' ? 'Simpan Opsi' : 'Tambah Pesanan'}</span>
            <span className="font-mono tabular-nums">{formatRupiah(lineTotal)}</span>
          </button>
        </div>
      </div>
    </ModalShell>
  );
}
