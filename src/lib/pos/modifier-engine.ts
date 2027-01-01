/**
 * KasirAkun UMKM — F&B Menu Modifier & Customization Engine
 * Handles Coffee Shop & Premium Restaurant options (Cup Size, Ice/Sugar Level, Spicy Level, Add-ons/Toppings, Special Requests)
 * with exact Decimal.js arithmetic and deterministic cart-line separation.
 */

import Decimal from 'decimal.js';
import type {
  BusinessVertical,
  Product,
  ProductModifierGroup,
  ProductModifierOption,
  SelectedOrderModifier,
} from '../../types/domain.ts';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export type ModifierPresetId = 'COFFEE_DRINK' | 'TEA_NON_COFFEE' | 'FOOD_SPICY' | 'GRILL_SATE';

export interface ModifierPresetTemplate {
  id: ModifierPresetId;
  label: string;
  shortDesc: string;
  groups: ProductModifierGroup[];
}

export function isFoodBeverageVertical(vertical?: BusinessVertical | string): boolean {
  return (
    vertical === 'RESTORAN' ||
    vertical === 'KEDAI_MAKAN' ||
    vertical === 'BAKERY_CAKE' ||
    vertical === 'CATERING'
  );
}

export function hasActiveModifierGroups(
  product?: Pick<Product, 'modifierGroups'> | null
): boolean {
  if (!product?.modifierGroups || product.modifierGroups.length === 0) return false;
  return product.modifierGroups.some(
    (g) => g.options.filter((o) => o.isAvailable !== false).length > 0
  );
}

export function getDefaultSelectedModifiers(
  groups?: ProductModifierGroup[]
): SelectedOrderModifier[] {
  if (!groups || groups.length === 0) return [];
  const selected: SelectedOrderModifier[] = [];

  for (const group of groups) {
    const availableOpts = group.options.filter((o) => o.isAvailable !== false);
    if (availableOpts.length === 0) continue;

    if (group.selectionType === 'SINGLE') {
      const def = availableOpts.find((o) => o.isDefault) ?? (group.required ? availableOpts[0] : undefined);
      if (def) {
        selected.push({
          groupId: group.id,
          groupName: group.name,
          optionId: def.id,
          optionLabel: def.label,
          priceDelta: new Decimal(def.priceDelta || '0').toFixed(4),
        });
      }
    } else {
      const defaults = availableOpts.filter((o) => o.isDefault);
      const capped =
        typeof group.maxSelect === 'number' && group.maxSelect > 0
          ? defaults.slice(0, group.maxSelect)
          : defaults;
      for (const opt of capped) {
        selected.push({
          groupId: group.id,
          groupName: group.name,
          optionId: opt.id,
          optionLabel: opt.label,
          priceDelta: new Decimal(opt.priceDelta || '0').toFixed(4),
          ...(opt.ingredientProductId && opt.ingredientQty
            ? {
                ingredientProductId: opt.ingredientProductId,
                ingredientQty: new Decimal(opt.ingredientQty || '0').toFixed(4),
              }
            : {}),
        });
      }
    }
  }

  return selected;
}

export function isIceLevelGroup(group: Pick<ProductModifierGroup, 'id' | 'name'>): boolean {
  const hay = `${group.id} ${group.name}`.toLowerCase();
  return /level es|tingkat es|ice level|grp-ice|grp-tea-ice/.test(hay);
}

export function isHotTemperatureSelected(selected?: SelectedOrderModifier[]): boolean {
  if (!selected || selected.length === 0) return false;
  return selected.some((s) => {
    const groupHay = `${s.groupId} ${s.groupName}`.toLowerCase();
    const optHay = `${s.optionId} ${s.optionLabel}`.toLowerCase();
    const isTempGroup = /suhu|temp/.test(groupHay);
    return isTempGroup && /\bhot\b|panas|hangat|warm/.test(optHay);
  });
}

export function getVisibleModifierGroups(
  groups: ProductModifierGroup[] | undefined,
  selected: SelectedOrderModifier[] | undefined
): ProductModifierGroup[] {
  if (!groups || groups.length === 0) return [];
  const hotSelected = isHotTemperatureSelected(selected);
  return groups.filter((g) => !(hotSelected && isIceLevelGroup(g)));
}

export function toggleModifierSelection(
  groups: ProductModifierGroup[],
  currentSelected: SelectedOrderModifier[],
  groupId: string,
  option: ProductModifierOption
): SelectedOrderModifier[] {
  const group = groups.find((g) => g.id === groupId);
  if (!group || option.isAvailable === false) return currentSelected;

  const isAlreadySelected = currentSelected.some(
    (s) => s.groupId === groupId && s.optionId === option.id
  );

  let nextSelected: SelectedOrderModifier[];

  if (group.selectionType === 'SINGLE') {
    if (isAlreadySelected) {
      if (!group.required) {
        nextSelected = currentSelected.filter(
          (s) => !(s.groupId === groupId && s.optionId === option.id)
        );
      } else {
        return currentSelected;
      }
    } else {
      const others = currentSelected.filter((s) => s.groupId !== groupId);
      nextSelected = [
        ...others,
        {
          groupId: group.id,
          groupName: group.name,
          optionId: option.id,
          optionLabel: option.label,
          priceDelta: new Decimal(option.priceDelta || '0').toFixed(4),
          ...(option.ingredientProductId && option.ingredientQty
            ? {
                ingredientProductId: option.ingredientProductId,
                ingredientQty: new Decimal(option.ingredientQty || '0').toFixed(4),
              }
            : {}),
        },
      ];
    }
  } else if (isAlreadySelected) {
    nextSelected = currentSelected.filter(
      (s) => !(s.groupId === groupId && s.optionId === option.id)
    );
  } else {
    const currentInGroup = currentSelected.filter((s) => s.groupId === groupId);
    if (
      typeof group.maxSelect === 'number' &&
      group.maxSelect > 0 &&
      currentInGroup.length >= group.maxSelect
    ) {
      return currentSelected;
    }
    nextSelected = [
      ...currentSelected,
      {
        groupId: group.id,
        groupName: group.name,
        optionId: option.id,
        optionLabel: option.label,
        priceDelta: new Decimal(option.priceDelta || '0').toFixed(4),
        ...(option.ingredientProductId && option.ingredientQty
          ? {
              ingredientProductId: option.ingredientProductId,
              ingredientQty: new Decimal(option.ingredientQty || '0').toFixed(4),
            }
          : {}),
      },
    ];
  }

  // Smart F&B rule: Selecting "Hot (Panas)" strips "Level Es"; switching back to Iced restores default Ice
  const iceGroups = groups.filter((g) => isIceLevelGroup(g));
  if (iceGroups.length > 0) {
    if (isHotTemperatureSelected(nextSelected)) {
      const iceIds = new Set(iceGroups.map((g) => g.id));
      nextSelected = nextSelected.filter((s) => !iceIds.has(s.groupId));
    } else {
      for (const iceGrp of iceGroups) {
        const hasIceSel = nextSelected.some((s) => s.groupId === iceGrp.id);
        if (!hasIceSel && iceGrp.required) {
          const avail = iceGrp.options.filter((o) => o.isAvailable !== false);
          const defIce = avail.find((o) => o.isDefault) ?? avail[0];
          if (defIce) {
            nextSelected = [
              ...nextSelected,
              {
                groupId: iceGrp.id,
                groupName: iceGrp.name,
                optionId: defIce.id,
                optionLabel: defIce.label,
                priceDelta: new Decimal(defIce.priceDelta || '0').toFixed(4),
                ...(defIce.ingredientProductId && defIce.ingredientQty
                  ? {
                      ingredientProductId: defIce.ingredientProductId,
                      ingredientQty: new Decimal(defIce.ingredientQty || '0').toFixed(4),
                    }
                  : {}),
              },
            ];
          }
        }
      }
    }
  }

  return nextSelected;
}

export interface ModifierValidationResult {
  isValid: boolean;
  missingGroupIds: string[];
  missingGroupNames: string[];
  error?: string;
}

export function validateModifierSelections(
  groups: ProductModifierGroup[] | undefined,
  selected: SelectedOrderModifier[] | undefined
): ModifierValidationResult {
  if (!groups || groups.length === 0) {
    return { isValid: true, missingGroupIds: [], missingGroupNames: [] };
  }

  const sel = selected ?? [];
  const missingGroupIds: string[] = [];
  const missingGroupNames: string[] = [];

  const visibleGroups = getVisibleModifierGroups(groups, selected);
  for (const group of visibleGroups) {
    const availableOpts = group.options.filter((o) => o.isAvailable !== false);
    if (availableOpts.length === 0) continue;

    const chosenInGroup = sel.filter((s) => s.groupId === group.id);
    if (group.required && chosenInGroup.length === 0) {
      missingGroupIds.push(group.id);
      missingGroupNames.push(group.name);
    }
    if (
      group.selectionType === 'MULTIPLE' &&
      typeof group.maxSelect === 'number' &&
      group.maxSelect > 0 &&
      chosenInGroup.length > group.maxSelect
    ) {
      return {
        isValid: false,
        missingGroupIds,
        missingGroupNames,
        error: `Maksimal ${group.maxSelect} pilihan untuk "${group.name}".`,
      };
    }
  }

  if (missingGroupNames.length > 0) {
    return {
      isValid: false,
      missingGroupIds,
      missingGroupNames,
      error: `Pilih opsi wajib terlebih dahulu: ${missingGroupNames.join(', ')}.`,
    };
  }

  return { isValid: true, missingGroupIds: [], missingGroupNames: [] };
}

export function calculateModifierPriceDelta(selected?: SelectedOrderModifier[]): string {
  if (!selected || selected.length === 0) return '0.0000';
  let sum = new Decimal(0);
  for (const mod of selected) {
    const delta = new Decimal(mod.priceDelta || '0');
    if (delta.isFinite()) {
      sum = sum.plus(delta);
    }
  }
  return sum.toFixed(4);
}

export function calculateEffectiveModifiedUnitPrice(
  baseUnitPrice: string | number,
  selected?: SelectedOrderModifier[]
): string {
  const base = new Decimal(baseUnitPrice || '0');
  const delta = new Decimal(calculateModifierPriceDelta(selected));
  const total = base.plus(delta);
  return (total.lt(0) ? new Decimal(0) : total).toFixed(4);
}

/**
 * Deterministic signature used as part of cart-line keys so identical customizations
 * increment qty on the same row while different cup/ice/sugar/spicy/topping combos
 * cleanly split into separate cart lines.
 */
export function buildModifierSignature(
  selected?: SelectedOrderModifier[],
  notes?: string
): string {
  const parts = (selected ?? [])
    .map((m) => `${m.groupId}:${m.optionId}`)
    .sort((a, b) => a.localeCompare(b));
  const cleanNotes = (notes ?? '').trim().toLowerCase();
  if (parts.length === 0 && !cleanNotes) return '';
  return cleanNotes ? `${parts.join('|')}#n:${cleanNotes}` : parts.join('|');
}

function formatShortRupiahDelta(deltaStr: string): string {
  const d = new Decimal(deltaStr || '0').toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  if (d.eq(0)) return '';
  const absFormatted = d.abs().toNumber().toLocaleString('id-ID');
  return d.gt(0) ? `+Rp${absFormatted}` : `-Rp${absFormatted}`;
}

export function formatModifierSummary(
  selected?: SelectedOrderModifier[],
  options?: { includePriceDelta?: boolean; separator?: string }
): string {
  if (!selected || selected.length === 0) return '';
  const sep = options?.separator ?? ' · ';
  return selected
    .map((m) => {
      if (options?.includePriceDelta) {
        const priceTag = formatShortRupiahDelta(m.priceDelta);
        return priceTag ? `${m.optionLabel} (${priceTag})` : m.optionLabel;
      }
      return m.optionLabel;
    })
    .join(sep);
}

export function isLikelyBeverageProduct(
  product?: Pick<Product, 'name' | 'productType' | 'unit'> | null
): boolean {
  if (!product) return false;
  const hay = `${product.name} ${product.productType ?? ''} ${product.unit ?? ''}`.toLowerCase();
  return /kopi|coffee|espresso|latte|matcha|teh|tea|jus|juice|boba|minum|es |iced|coklat|chocolate|milk|gelas|cup|botol/.test(
    hay
  );
}

export function getFoodBeverageQuickNotes(
  product?: Pick<Product, 'name' | 'productType' | 'unit'> | null
): string[] {
  if (isLikelyBeverageProduct(product)) {
    return ['Pisah es batu', 'Sedotan kertas', 'Cup dibungkus', 'Kurangi manis', 'Tanpa sedotan'];
  }
  return ['Pisah sambal', 'Tanpa bawang', 'Tanpa acar', 'Kuah dipisah', 'Tanpa MSG'];
}

export const MODIFIER_PRESET_TEMPLATES: ModifierPresetTemplate[] = [
  {
    id: 'COFFEE_DRINK',
    label: 'Minuman Kopi / Coffee Shop',
    shortDesc: 'Ukuran Cup, Suhu, Level Es, Level Gula, & Add-on (Oat Milk / Extra Shot)',
    groups: [
      {
        id: 'grp-cup-size',
        name: 'Ukuran Cup',
        selectionType: 'SINGLE',
        required: true,
        options: [
          { id: 'opt-cup-reg', label: 'Regular (12 oz)', priceDelta: '0.0000', isDefault: true, isAvailable: true },
          { id: 'opt-cup-lrg', label: 'Large (16 oz)', priceDelta: '5000.0000', isDefault: false, isAvailable: true },
        ],
      },
      {
        id: 'grp-temp',
        name: 'Suhu Penyajian',
        selectionType: 'SINGLE',
        required: true,
        options: [
          { id: 'opt-temp-iced', label: 'Iced (Dingin)', priceDelta: '0.0000', isDefault: true, isAvailable: true },
          { id: 'opt-temp-hot', label: 'Hot (Panas)', priceDelta: '0.0000', isDefault: false, isAvailable: true },
        ],
      },
      {
        id: 'grp-ice',
        name: 'Level Es',
        selectionType: 'SINGLE',
        required: true,
        options: [
          { id: 'opt-ice-normal', label: 'Normal Ice', priceDelta: '0.0000', isDefault: true, isAvailable: true },
          { id: 'opt-ice-less', label: 'Less Ice', priceDelta: '0.0000', isDefault: false, isAvailable: true },
          { id: 'opt-ice-no', label: 'No Ice', priceDelta: '0.0000', isDefault: false, isAvailable: true },
          { id: 'opt-ice-extra', label: 'Extra Ice', priceDelta: '0.0000', isDefault: false, isAvailable: true },
        ],
      },
      {
        id: 'grp-sugar',
        name: 'Level Gula',
        selectionType: 'SINGLE',
        required: true,
        options: [
          { id: 'opt-sugar-100', label: 'Normal (100%)', priceDelta: '0.0000', isDefault: true, isAvailable: true },
          { id: 'opt-sugar-75', label: 'Sedikit Manis (75%)', priceDelta: '0.0000', isDefault: false, isAvailable: true },
          { id: 'opt-sugar-50', label: 'Less Sugar (50%)', priceDelta: '0.0000', isDefault: false, isAvailable: true },
          { id: 'opt-sugar-25', label: 'Tipis (25%)', priceDelta: '0.0000', isDefault: false, isAvailable: true },
          { id: 'opt-sugar-0', label: 'No Sugar (0%)', priceDelta: '0.0000', isDefault: false, isAvailable: true },
        ],
      },
      {
        id: 'grp-coffee-addon',
        name: 'Tambahan / Add-on',
        selectionType: 'MULTIPLE',
        required: false,
        maxSelect: 4,
        options: [
          { id: 'opt-add-shot', label: 'Extra Espresso Shot', priceDelta: '6000.0000', isAvailable: true },
          { id: 'opt-add-oat', label: 'Ganti Oat Milk', priceDelta: '8000.0000', isAvailable: true },
          { id: 'opt-add-caramel', label: 'Sirup Karamel', priceDelta: '5000.0000', isAvailable: true },
          { id: 'opt-add-whip', label: 'Whipped Cream', priceDelta: '5000.0000', isAvailable: true },
        ],
      },
    ],
  },
  {
    id: 'TEA_NON_COFFEE',
    label: 'Minuman Teh / Boba / Non-Kopi',
    shortDesc: 'Ukuran Cup, Level Es, Level Gula, & Topping (Boba / Cheese Foam)',
    groups: [
      {
        id: 'grp-tea-size',
        name: 'Ukuran Cup',
        selectionType: 'SINGLE',
        required: true,
        options: [
          { id: 'opt-tea-reg', label: 'Regular', priceDelta: '0.0000', isDefault: true, isAvailable: true },
          { id: 'opt-tea-lrg', label: 'Large', priceDelta: '4000.0000', isDefault: false, isAvailable: true },
        ],
      },
      {
        id: 'grp-tea-ice',
        name: 'Level Es',
        selectionType: 'SINGLE',
        required: true,
        options: [
          { id: 'opt-tice-norm', label: 'Normal Ice', priceDelta: '0.0000', isDefault: true, isAvailable: true },
          { id: 'opt-tice-less', label: 'Less Ice', priceDelta: '0.0000', isDefault: false, isAvailable: true },
          { id: 'opt-tice-no', label: 'No Ice', priceDelta: '0.0000', isDefault: false, isAvailable: true },
        ],
      },
      {
        id: 'grp-tea-sugar',
        name: 'Level Gula',
        selectionType: 'SINGLE',
        required: true,
        options: [
          { id: 'opt-tsug-100', label: 'Normal (100%)', priceDelta: '0.0000', isDefault: true, isAvailable: true },
          { id: 'opt-tsug-50', label: 'Less Sugar (50%)', priceDelta: '0.0000', isDefault: false, isAvailable: true },
          { id: 'opt-tsug-0', label: 'No Sugar (0%)', priceDelta: '0.0000', isDefault: false, isAvailable: true },
        ],
      },
      {
        id: 'grp-tea-top',
        name: 'Topping',
        selectionType: 'MULTIPLE',
        required: false,
        maxSelect: 3,
        options: [
          { id: 'opt-top-boba', label: 'Brown Sugar Boba', priceDelta: '4000.0000', isAvailable: true },
          { id: 'opt-top-jelly', label: 'Grass Jelly / Cincau', priceDelta: '4000.0000', isAvailable: true },
          { id: 'opt-top-cheese', label: 'Cheese Foam', priceDelta: '6000.0000', isAvailable: true },
        ],
      },
    ],
  },
  {
    id: 'FOOD_SPICY',
    label: 'Makanan & Level Pedas',
    shortDesc: 'Level Pedas (0–Extra), Request Masakan, & Tambahan Lauk',
    groups: [
      {
        id: 'grp-spicy',
        name: 'Level Pedas',
        selectionType: 'SINGLE',
        required: true,
        options: [
          { id: 'opt-spicy-0', label: 'Tidak Pedas', priceDelta: '0.0000', isDefault: false, isAvailable: true },
          { id: 'opt-spicy-1', label: 'Sedang (Lv 1)', priceDelta: '0.0000', isDefault: true, isAvailable: true },
          { id: 'opt-spicy-2', label: 'Pedas (Lv 2)', priceDelta: '0.0000', isDefault: false, isAvailable: true },
          { id: 'opt-spicy-3', label: 'Extra Pedas (Lv 3)', priceDelta: '0.0000', isDefault: false, isAvailable: true },
        ],
      },
      {
        id: 'grp-cook-req',
        name: 'Request Penyajian',
        selectionType: 'MULTIPLE',
        required: false,
        maxSelect: 3,
        options: [
          { id: 'opt-req-sambal', label: 'Sambal Dipisah', priceDelta: '0.0000', isAvailable: true },
          { id: 'opt-req-nobawang', label: 'Tanpa Bawang Goreng', priceDelta: '0.0000', isAvailable: true },
          { id: 'opt-req-noacar', label: 'Tanpa Acar', priceDelta: '0.0000', isAvailable: true },
        ],
      },
      {
        id: 'grp-food-addon',
        name: 'Tambahan Lauk / Topping',
        selectionType: 'MULTIPLE',
        required: false,
        maxSelect: 4,
        options: [
          { id: 'opt-add-telur', label: 'Telur Mata Sapi', priceDelta: '5000.0000', isAvailable: true },
          { id: 'opt-add-kerupuk', label: 'Kerupuk Udang', priceDelta: '3000.0000', isAvailable: true },
          { id: 'opt-add-nasi', label: 'Extra Porsi Nasi', priceDelta: '6000.0000', isAvailable: true },
        ],
      },
    ],
  },
  {
    id: 'GRILL_SATE',
    label: 'Sate / Bakar / Kuah Restoran',
    shortDesc: 'Pilihan Bumbu, Level Pedas, & Tambahan Lontong / Nasi / Emping',
    groups: [
      {
        id: 'grp-bumbu',
        name: 'Pilihan Bumbu',
        selectionType: 'SINGLE',
        required: true,
        options: [
          { id: 'opt-bumbu-kacang', label: 'Bumbu Kacang', priceDelta: '0.0000', isDefault: true, isAvailable: true },
          { id: 'opt-bumbu-kecap', label: 'Bumbu Kecap Pedas', priceDelta: '0.0000', isDefault: false, isAvailable: true },
          { id: 'opt-bumbu-pisah', label: 'Bumbu Dipisah', priceDelta: '0.0000', isDefault: false, isAvailable: true },
        ],
      },
      {
        id: 'grp-grill-spicy',
        name: 'Level Pedas',
        selectionType: 'SINGLE',
        required: true,
        options: [
          { id: 'opt-gsp-0', label: 'Tidak Pedas', priceDelta: '0.0000', isDefault: false, isAvailable: true },
          { id: 'opt-gsp-1', label: 'Sedang', priceDelta: '0.0000', isDefault: true, isAvailable: true },
          { id: 'opt-gsp-2', label: 'Pedas', priceDelta: '0.0000', isDefault: false, isAvailable: true },
          { id: 'opt-gsp-3', label: 'Extra Pedas', priceDelta: '0.0000', isDefault: false, isAvailable: true },
        ],
      },
      {
        id: 'grp-grill-addon',
        name: 'Tambahan',
        selectionType: 'MULTIPLE',
        required: false,
        maxSelect: 3,
        options: [
          { id: 'opt-gadd-lontong', label: 'Tambah Lontong', priceDelta: '5000.0000', isAvailable: true },
          { id: 'opt-gadd-nasi', label: 'Tambah Nasi Putih', priceDelta: '6000.0000', isAvailable: true },
          { id: 'opt-gadd-emping', label: 'Extra Emping Melinjo', priceDelta: '4000.0000', isAvailable: true },
        ],
      },
    ],
  },
];

export function clonePresetModifierGroups(
  presetId: ModifierPresetId,
  idSuffix?: string
): ProductModifierGroup[] {
  const tpl = MODIFIER_PRESET_TEMPLATES.find((p) => p.id === presetId);
  if (!tpl) return [];
  const suffix = idSuffix || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
  return tpl.groups.map((g, gIdx) => ({
    ...g,
    id: `${g.id}-${suffix}-${gIdx}`,
    options: g.options.map((o, oIdx) => ({
      ...o,
      id: `${o.id}-${suffix}-${gIdx}-${oIdx}`,
    })),
  }));
}
