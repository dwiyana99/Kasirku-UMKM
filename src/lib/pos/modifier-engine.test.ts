import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildModifierSignature,
  calculateEffectiveModifiedUnitPrice,
  calculateModifierPriceDelta,
  clonePresetModifierGroups,
  formatModifierSummary,
  getDefaultSelectedModifiers,
  toggleModifierSelection,
  validateModifierSelections,
} from './modifier-engine';
import { processOrderCheckout } from './checkout-service';
import { buildWhatsAppReceiptUrl } from './advanced-pos-engine';
import { createInitialWorkspaces } from '../../data/seedData';

test('getDefaultSelectedModifiers picks default single options cleanly for Coffee preset', () => {
  const groups = clonePresetModifierGroups('COFFEE_DRINK', 't1');
  const defaults = getDefaultSelectedModifiers(groups);

  // 4 required single groups (Cup Size, Suhu, Level Es, Level Gula) -> 4 defaults, 0 optional add-ons
  assert.equal(defaults.length, 4);
  assert.equal(calculateModifierPriceDelta(defaults), '0.0000');

  const val = validateModifierSelections(groups, defaults);
  assert.equal(val.isValid, true);
});

test('toggleModifierSelection computes Large + Oat Milk + Extra Shot price delta accurately', () => {
  const groups = clonePresetModifierGroups('COFFEE_DRINK', 't2');
  let selected = getDefaultSelectedModifiers(groups);

  const cupGroup = groups[0];
  const largeOpt = cupGroup.options.find((o) => o.label.includes('Large'))!;
  selected = toggleModifierSelection(groups, selected, cupGroup.id, largeOpt);

  const addonGroup = groups[4];
  const oatOpt = addonGroup.options.find((o) => o.label.includes('Oat Milk'))!;
  const shotOpt = addonGroup.options.find((o) => o.label.includes('Extra Espresso'))!;
  selected = toggleModifierSelection(groups, selected, addonGroup.id, oatOpt);
  selected = toggleModifierSelection(groups, selected, addonGroup.id, shotOpt);

  // +5000 (Large) + 8000 (Oat Milk) + 6000 (Extra Shot) = +19000
  assert.equal(calculateModifierPriceDelta(selected), '19000.0000');
  assert.equal(calculateEffectiveModifiedUnitPrice('26000.0000', selected), '45000.0000');

  const summary = formatModifierSummary(selected, { includePriceDelta: true });
  assert.ok(summary.includes('Large (16 oz) (+Rp5.000)'));
  assert.ok(summary.includes('Ganti Oat Milk (+Rp8.000)'));
  assert.ok(summary.includes('Extra Espresso Shot (+Rp6.000)'));
});

test('validateModifierSelections rejects missing required group and enforces maxSelect', () => {
  const groups = clonePresetModifierGroups('FOOD_SPICY', 't3');
  const emptyValidation = validateModifierSelections(groups, []);
  assert.equal(emptyValidation.isValid, false);
  assert.deepEqual(emptyValidation.missingGroupNames, ['Level Pedas']);

  const spicyGroup = groups[0];
  const addonGroup = groups[2];
  let selected = toggleModifierSelection(groups, [], spicyGroup.id, spicyGroup.options[2]);
  assert.equal(validateModifierSelections(groups, selected).isValid, true);

  // Enforce maxSelect cap on multiple group
  const cappedGroup = { ...addonGroup, maxSelect: 1 };
  const customGroups = [spicyGroup, cappedGroup];
  selected = toggleModifierSelection(customGroups, selected, cappedGroup.id, cappedGroup.options[0]);
  selected = toggleModifierSelection(customGroups, selected, cappedGroup.id, cappedGroup.options[1]);
  assert.equal(selected.filter((s) => s.groupId === cappedGroup.id).length, 1);
});

test('buildModifierSignature separates distinct drink customizations and merges identical ones', () => {
  const groups = clonePresetModifierGroups('COFFEE_DRINK', 't4');
  const cupGroup = groups[0];
  const iceGroup = groups[2];

  const base = getDefaultSelectedModifiers(groups);
  const drinkA = toggleModifierSelection(
    groups,
    toggleModifierSelection(groups, base, cupGroup.id, cupGroup.options[1]),
    iceGroup.id,
    iceGroup.options[1] // Less Ice
  );
  // Same selections added in different order
  const drinkASame = toggleModifierSelection(
    groups,
    toggleModifierSelection(groups, base, iceGroup.id, iceGroup.options[1]),
    cupGroup.id,
    cupGroup.options[1]
  );
  const drinkBDiff = toggleModifierSelection(groups, base, iceGroup.id, iceGroup.options[2]); // No Ice

  assert.equal(
    buildModifierSignature(drinkA, 'Sedotan kertas'),
    buildModifierSignature(drinkASame, '  sedotan kertas  ')
  );
  assert.notEqual(
    buildModifierSignature(drinkA),
    buildModifierSignature(drinkBDiff)
  );
});

test('processOrderCheckout preserves selectedModifiers, computes exact subtotal/tax, and includes modifiers in WA receipt', () => {
  const workspaces = createInitialWorkspaces();
  const kedai = workspaces.find((w) => w.tenant.vertical === 'KEDAI_MAKAN')!;
  const kopi = kedai.products.find((p) => p.id === 'prod-k-kopi')!;
  const groups = clonePresetModifierGroups('COFFEE_DRINK', 't5');
  const defaults = getDefaultSelectedModifiers(groups);
  const largeSel = toggleModifierSelection(groups, defaults, groups[0].id, groups[0].options[1]); // +5000
  const oatSel = toggleModifierSelection(groups, largeSel, groups[4].id, groups[4].options[1]); // +8000
  const modUnitPrice = calculateEffectiveModifiedUnitPrice(kopi.sellingPrice, oatSel); // 26000 + 13000 = 39000

  const result = processOrderCheckout({
    tenant: kedai.tenant,
    products: kedai.products,
    recipes: kedai.recipes,
    accounts: kedai.accounts,
    cart: [
      {
        productId: kopi.id,
        qty: 2,
        unitPriceOverride: modUnitPrice,
        selectedModifiers: oatSel,
        notes: 'Sedotan kertas',
      },
    ],
    orderSource: 'POS_CASHIER',
    paymentMethod: 'CASH',
    customerName: 'Tamu Coffee Shop',
    journalSeqStart: 50,
  });

  assert.equal(result.order.subtotal, '78000.0000');
  assert.equal(result.order.items.length, 1);
  assert.equal(result.order.items[0].selectedModifiers?.length, 5);
  assert.equal(result.order.items[0].notes, 'Sedotan kertas');

  const waUrl = buildWhatsAppReceiptUrl({
    businessName: kedai.tenant.name,
    address: kedai.tenant.address,
    order: result.order,
    receiptFooter: kedai.tenant.receiptFooter,
  });
  const decoded = decodeURIComponent(waUrl);
  assert.ok(decoded.includes('Large (16 oz)'));
  assert.ok(decoded.includes('Ganti Oat Milk'));
  assert.ok(decoded.includes('Sedotan kertas'));
});

test('selecting Hot (Panas) automatically strips and hides Level Es, and switching back to Iced restores default Ice', () => {
  const groups = clonePresetModifierGroups('COFFEE_DRINK', 't6');
  const tempGroup = groups.find((g) => g.name.includes('Suhu'))!;
  const hotOpt = tempGroup.options.find((o) => o.label.includes('Hot'))!;
  const icedOpt = tempGroup.options.find((o) => o.label.includes('Iced'))!;

  let selected = getDefaultSelectedModifiers(groups);
  assert.ok(selected.some((s) => s.groupName === 'Level Es'));

  // Switch to Hot -> Level Es stripped, validation still passes!
  selected = toggleModifierSelection(groups, selected, tempGroup.id, hotOpt);
  assert.equal(selected.some((s) => s.groupName === 'Level Es'), false);
  assert.equal(validateModifierSelections(groups, selected).isValid, true);

  // Switch back to Iced -> Normal Ice restored automatically!
  selected = toggleModifierSelection(groups, selected, tempGroup.id, icedOpt);
  assert.equal(selected.some((s) => s.groupName === 'Level Es' && s.optionLabel === 'Normal Ice'), true);
});

test('processOrderCheckout automatically deducts linked raw material BOM stock and increments COGS for selected modifiers', () => {
  const workspaces = createInitialWorkspaces();
  const resto = workspaces.find((w) => w.tenant.id === 'tenant-resto-pak-budi')!;
  const kopi = resto.products.find((p) => p.id === 'prod-resto-kopi')!;
  const rawKopiBefore = resto.products.find((p) => p.id === 'prod-resto-raw-kopi')!;

  const groups = kopi.modifierGroups!;
  let selected = getDefaultSelectedModifiers(groups);
  const addonGroup = groups.find((g) => g.name.includes('Tambahan'))!;
  const shotOpt = addonGroup.options.find((o) => o.label.includes('Extra Espresso Shot'))!;
  assert.equal(shotOpt.ingredientProductId, 'prod-resto-raw-kopi');
  selected = toggleModifierSelection(groups, selected, addonGroup.id, shotOpt);

  const res = processOrderCheckout({
    tenant: resto.tenant,
    products: resto.products,
    recipes: resto.recipes,
    accounts: resto.accounts,
    cart: [
      {
        productId: kopi.id,
        qty: 2,
        unitPriceOverride: calculateEffectiveModifiedUnitPrice(kopi.sellingPrice, selected),
        selectedModifiers: selected,
      },
    ],
    orderSource: 'POS_CASHIER',
    paymentMethod: 'CASH',
    customerName: 'Tamu BOM Test',
    journalSeqStart: 90,
  });

  const rawKopiAfter = res.updatedProducts.find((p) => p.id === 'prod-resto-raw-kopi')!;
  const modMov = res.newInventoryMovements.find((m) => m.notes?.includes('Extra Espresso Shot'));
  assert.ok(modMov, 'Expected OUT_RECIPE movement for Extra Espresso Shot modifier');
  assert.equal(modMov?.qtyChange, '-0.0360'); // 0.0180 * 2 cups
  assert.ok(
    Number(rawKopiAfter.stockQty) < Number(rawKopiBefore.stockQty),
    'Raw coffee stock should decrease by base recipe + modifier BOM'
  );
});


