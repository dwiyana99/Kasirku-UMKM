import React from 'react';
import Decimal from 'decimal.js';
import { Layers, Plus, SlidersHorizontal, Trash2, Sparkles } from 'lucide-react';
import type { Product, ProductModifierGroup, ProductModifierOption } from '../../types/domain';
import {
  clonePresetModifierGroups,
  MODIFIER_PRESET_TEMPLATES,
  type ModifierPresetId,
} from '../../lib/pos/modifier-engine';

interface MenuModifiersSectionProps {
  groups: ProductModifierGroup[];
  onChange: (nextGroups: ProductModifierGroup[]) => void;
  disabled?: boolean;
  /** Optional list of raw materials / stock products to link automatic BOM deduction per modifier option */
  ingredientOptions?: Product[];
}

export function MenuModifiersSection({
  groups,
  onChange,
  disabled = false,
  ingredientOptions = [],
}: MenuModifiersSectionProps) {
  const handleApplyPreset = (presetId: ModifierPresetId) => {
    const cloned = clonePresetModifierGroups(presetId);
    onChange(cloned);
  };

  const handleAddCustomGroup = () => {
    const uid = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    const newGroup: ProductModifierGroup = {
      id: `grp-custom-${uid}`,
      name: '',
      selectionType: 'SINGLE',
      required: false,
      options: [
        {
          id: `opt-${uid}-1`,
          label: '',
          priceDelta: '0.0000',
          isDefault: true,
          isAvailable: true,
        },
      ],
    };
    onChange([...groups, newGroup]);
  };

  const handleUpdateGroup = (groupId: string, patch: Partial<ProductModifierGroup>) => {
    onChange(groups.map((g) => (g.id === groupId ? { ...g, ...patch } : g)));
  };

  const handleDeleteGroup = (groupId: string) => {
    onChange(groups.filter((g) => g.id !== groupId));
  };

  const handleAddOption = (groupId: string) => {
    const uid = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    onChange(
      groups.map((g) =>
        g.id === groupId
          ? {
              ...g,
              options: [
                ...g.options,
                {
                  id: `opt-${uid}`,
                  label: '',
                  priceDelta: '0.0000',
                  isDefault: false,
                  isAvailable: true,
                },
              ],
            }
          : g
      )
    );
  };

  const handleUpdateOption = (
    groupId: string,
    optionId: string,
    patch: Partial<ProductModifierOption>
  ) => {
    onChange(
      groups.map((g) => {
        if (g.id !== groupId) return g;
        return {
          ...g,
          options: g.options.map((opt) => {
            if (patch.isDefault && g.selectionType === 'SINGLE') {
              return opt.id === optionId
                ? { ...opt, ...patch, isDefault: true }
                : { ...opt, isDefault: false };
            }
            return opt.id === optionId ? { ...opt, ...patch } : opt;
          }),
        };
      })
    );
  };

  const handleDeleteOption = (groupId: string, optionId: string) => {
    onChange(
      groups.map((g) =>
        g.id === groupId
          ? { ...g, options: g.options.filter((o) => o.id !== optionId) }
          : g
      )
    );
  };

  return (
    <div
      data-testid="catalog-menu-modifiers-section"
      className="pt-3 border-t border-stone-200 dark:border-stone-800 space-y-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
            <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-600" strokeWidth={1.75} />
            <span>Opsi Racikan / Modifier Menu (Ukuran, Gula, Es, Pedas, Topping)</span>
          </p>
          <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
            Saat kasir atau pelanggan QR memilih menu ini, popup opsi akan muncul otomatis dan tambahan harga dihitung ke struk &amp; dapur.
          </p>
        </div>
        <button
          type="button"
          disabled={disabled}
          data-testid="cat-modifier-add-group-btn"
          onClick={handleAddCustomGroup}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors whitespace-nowrap disabled:opacity-50"
        >
          <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
          <span>Tambah Grup</span>
        </button>
      </div>

      {/* 1-Click Preset Templates */}
      <div className="space-y-1.5">
        <p className="text-[11px] font-medium text-stone-500 dark:text-stone-400 flex items-center gap-1">
          <Sparkles className="w-3 h-3 text-emerald-600" strokeWidth={1.75} />
          <span>Isi Cepat dari Paket Preset:</span>
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {MODIFIER_PRESET_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              disabled={disabled}
              data-testid={`cat-modifier-preset-${tpl.id}`}
              onClick={() => handleApplyPreset(tpl.id)}
              className="text-left px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50/80 dark:bg-[#141312] hover:border-emerald-400 dark:hover:border-emerald-700 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/20 transition-colors disabled:opacity-50"
            >
              <p className="text-xs font-semibold text-stone-800 dark:text-stone-100">
                {tpl.label}
              </p>
              <p className="text-[10px] text-stone-500 dark:text-stone-400 line-clamp-1 mt-0.5">
                {tpl.shortDesc}
              </p>
            </button>
          ))}
        </div>
      </div>

      {/* Configured Modifier Groups */}
      {groups.length === 0 ? (
        <div className="px-3.5 py-3 rounded-lg border border-dashed border-stone-200 dark:border-stone-800 text-[11px] text-stone-500 dark:text-stone-400">
          Belum ada opsi racikan. Pilih salah satu preset di atas atau klik <strong>Tambah Grup</strong> jika menu ini punya pilihan ukuran cup, gula, es, level pedas, atau topping.
        </div>
      ) : (
        <div className="space-y-2.5">
          {groups.map((group, gIdx) => (
            <div
              key={group.id}
              data-testid={`cat-modifier-group-${gIdx}`}
              className="p-3 rounded-xl bg-stone-50/70 dark:bg-[#141312] border border-stone-200 dark:border-stone-800 space-y-2.5"
            >
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  disabled={disabled}
                  value={group.name}
                  onChange={(e) => handleUpdateGroup(group.id, { name: e.target.value })}
                  placeholder="Nama grup (mis. Ukuran Cup, Level Gula, Level Pedas)"
                  className="flex-1 min-w-[180px] px-2.5 py-1.5 text-xs font-medium bg-white dark:bg-[#1C1917] text-stone-900 dark:text-stone-100 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
                <div className="inline-flex rounded-lg p-0.5 bg-stone-200/70 dark:bg-stone-800">
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => handleUpdateGroup(group.id, { selectionType: 'SINGLE' })}
                    className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                      group.selectionType === 'SINGLE'
                        ? 'bg-white dark:bg-[#1C1917] text-stone-900 dark:text-stone-100 shadow-xs'
                        : 'text-stone-600 dark:text-stone-400'
                    }`}
                  >
                    Pilih 1
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => handleUpdateGroup(group.id, { selectionType: 'MULTIPLE' })}
                    className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                      group.selectionType === 'MULTIPLE'
                        ? 'bg-white dark:bg-[#1C1917] text-stone-900 dark:text-stone-100 shadow-xs'
                        : 'text-stone-600 dark:text-stone-400'
                    }`}
                  >
                    Pilih Banyak
                  </button>
                </div>
                <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-stone-700 dark:text-stone-300 cursor-pointer whitespace-nowrap">
                  <input
                    type="checkbox"
                    disabled={disabled}
                    checked={group.required}
                    onChange={(e) => handleUpdateGroup(group.id, { required: e.target.checked })}
                    className="rounded border-stone-300 dark:border-stone-700 text-emerald-600"
                  />
                  <span>Wajib</span>
                </label>
                {group.selectionType === 'MULTIPLE' && (
                  <label className="inline-flex items-center gap-1 text-[11px] text-stone-600 dark:text-stone-400 whitespace-nowrap">
                    <span>Maks:</span>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      disabled={disabled}
                      value={group.maxSelect ?? ''}
                      onChange={(e) =>
                        handleUpdateGroup(group.id, {
                          maxSelect: e.target.value ? Math.max(1, Number(e.target.value)) : undefined,
                        })
                      }
                      placeholder="Bebas"
                      className="w-14 px-1.5 py-1 text-[11px] font-mono tabular-nums bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-700 rounded-md"
                    />
                  </label>
                )}
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => handleDeleteGroup(group.id)}
                  aria-label={`Hapus grup ${group.name || gIdx + 1}`}
                  className="p-1.5 text-stone-400 hover:text-rose-600 rounded-lg transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                </button>
              </div>

              {/* Options rows */}
              <div className="space-y-1.5 pl-1">
                {group.options.map((opt, oIdx) => {
                  const deltaInt = new Decimal(opt.priceDelta || '0')
                    .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
                    .toString();
                  const linkedIngredient = opt.ingredientProductId
                    ? ingredientOptions.find((p) => p.id === opt.ingredientProductId)
                    : undefined;
                  return (
                    <div
                      key={opt.id}
                      className="space-y-1.5 rounded-lg p-1.5 bg-white/60 dark:bg-[#1C1917]/60 border border-stone-200/70 dark:border-stone-800/80"
                    >
                      <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5">
                        <input
                          type="text"
                          disabled={disabled}
                          value={opt.label}
                          onChange={(e) =>
                            handleUpdateOption(group.id, opt.id, { label: e.target.value })
                          }
                          placeholder={`Pilihan ${oIdx + 1} (mis. Large, Less Ice, Extra Shot)`}
                          className="flex-1 min-w-[140px] px-2.5 py-1 text-xs bg-white dark:bg-[#1C1917] text-stone-900 dark:text-stone-100 border border-stone-200 dark:border-stone-700 rounded-lg"
                        />
                        <div className="flex items-center gap-1 shrink-0">
                          <span className="text-[11px] text-stone-400">+Rp</span>
                          <input
                            type="number"
                            min={0}
                            step={500}
                            disabled={disabled}
                            value={deltaInt === '0' ? '' : deltaInt}
                            onChange={(e) => {
                              const raw = e.target.value.trim();
                              const val = raw && Number.isFinite(Number(raw)) ? new Decimal(raw).toFixed(4) : '0.0000';
                              handleUpdateOption(group.id, opt.id, { priceDelta: val });
                            }}
                            placeholder="0"
                            className="w-24 px-2 py-1 text-xs font-mono tabular-nums bg-white dark:bg-[#1C1917] text-stone-900 dark:text-stone-100 border border-stone-200 dark:border-stone-700 rounded-lg text-right"
                          />
                        </div>
                        <label className="inline-flex items-center gap-1 text-[11px] text-stone-600 dark:text-stone-400 cursor-pointer shrink-0 whitespace-nowrap">
                          <input
                            type={group.selectionType === 'SINGLE' ? 'radio' : 'checkbox'}
                            name={`def-${group.id}`}
                            disabled={disabled}
                            checked={Boolean(opt.isDefault)}
                            onChange={(e) =>
                              handleUpdateOption(group.id, opt.id, { isDefault: e.target.checked })
                            }
                            className="text-emerald-600"
                          />
                          <span>Default</span>
                        </label>
                        <button
                          type="button"
                          disabled={disabled || group.options.length <= 1}
                          onClick={() => handleDeleteOption(group.id, opt.id)}
                          aria-label={`Hapus pilihan ${opt.label || oIdx + 1}`}
                          className="p-1 text-stone-400 hover:text-rose-600 disabled:opacity-30 rounded"
                        >
                          <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                        </button>
                      </div>

                      {ingredientOptions.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pl-0.5 text-[11px]">
                          <span className="inline-flex items-center gap-1 text-stone-500 dark:text-stone-400 shrink-0">
                            <Layers className="w-3 h-3 text-emerald-600 dark:text-emerald-400" strokeWidth={1.75} />
                            <span>Potong Stok Bahan:</span>
                          </span>
                          <select
                            disabled={disabled}
                            aria-label={`Bahan baku untuk ${opt.label || `pilihan ${oIdx + 1}`}`}
                            value={opt.ingredientProductId || ''}
                            onChange={(e) => {
                              const nextIngId = e.target.value || null;
                              handleUpdateOption(group.id, opt.id, {
                                ingredientProductId: nextIngId,
                                ingredientQty: nextIngId
                                  ? opt.ingredientQty && Number(opt.ingredientQty) > 0
                                    ? opt.ingredientQty
                                    : '1.0000'
                                  : null,
                              });
                            }}
                            className="flex-1 min-w-[140px] max-w-[230px] px-2 py-1 text-[11px] bg-white dark:bg-[#1C1917] text-stone-700 dark:text-stone-200 border border-stone-200 dark:border-stone-700 rounded-md"
                          >
                            <option value="">Tidak potong bahan</option>
                            {ingredientOptions.map((ing) => (
                              <option key={ing.id} value={ing.id}>
                                {ing.name} ({ing.unit})
                              </option>
                            ))}
                          </select>
                          {opt.ingredientProductId && (
                            <div className="inline-flex items-center gap-1 shrink-0">
                              <input
                                type="number"
                                min={0.001}
                                step="any"
                                disabled={disabled}
                                aria-label={`Takaran bahan untuk ${opt.label || `pilihan ${oIdx + 1}`}`}
                                value={opt.ingredientQty ? String(Number(opt.ingredientQty)) : ''}
                                onChange={(e) => {
                                  const raw = e.target.value.trim();
                                  const num = Number(raw);
                                  handleUpdateOption(group.id, opt.id, {
                                    ingredientQty:
                                      raw && Number.isFinite(num) && num > 0
                                        ? new Decimal(num).toFixed(4)
                                        : null,
                                  });
                                }}
                                placeholder="0.02"
                                className="w-20 px-2 py-1 text-[11px] font-mono tabular-nums text-right bg-white dark:bg-[#1C1917] text-stone-900 dark:text-stone-100 border border-stone-200 dark:border-stone-700 rounded-md"
                              />
                              <span className="text-stone-500 dark:text-stone-400">
                                {linkedIngredient?.unit || 'unit'}
                              </span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => handleAddOption(group.id)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 hover:text-emerald-800 dark:hover:text-emerald-300 pt-0.5"
                >
                  <Plus className="w-3 h-3" strokeWidth={2} />
                  <span>Tambah Pilihan</span>
                </button>
              </div>
            </div>
          ))}

          <div className="flex justify-end">
            <button
              type="button"
              disabled={disabled}
              onClick={() => onChange([])}
              className="text-[11px] text-stone-500 hover:text-rose-600 transition-colors"
            >
              Hapus semua opsi racikan
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
