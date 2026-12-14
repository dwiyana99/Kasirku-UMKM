import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHierarchicalTaxonomyFromPresets,
  buildSuggestedProductName,
  CURRENT_TAXONOMY_PRESET_VERSION,
  getAllowedMeasurementUnitsForSelection,
  getBrandsForSelection,
  getProductTypesForCategory,
  getSizesForSelection,
  getUnitsForSelection,
  getVariantsForSelection,
  resolveAutoFilledProductName,
  shouldKeepNameAutoSyncAfterManualEdit,
  upgradeWorkspaceRetailPresetsIfNeeded,
  VERTICAL_TAXONOMY_PRESETS,
} from './taxonomy-presets';
import type { Category, TenantWorkspaceData } from '../../types/domain';
import { createInitialCustomers, createInitialWorkspaces } from '../../data/seedData';
import { ACTIVE_VERTICAL_DEFINITIONS } from '../verticals/vertical-registry';
import { validateBalancedJournal } from '../accounting/journal-engine';

test('Cascading taxonomy filters Kertas & ATK -> A4 / Folio -> Sinar Dunia -> 70 gsm -> rim/dus', () => {
  const categories: Category[] = [
    { id: 'cat-pokok', tenantId: 't1', name: 'Bahan Pokok', sortOrder: 1 },
    { id: 'cat-kertas', tenantId: 't1', name: 'Kertas & ATK', sortOrder: 2 },
  ];

  const taxonomy = buildHierarchicalTaxonomyFromPresets('WARUNG_SEMBAKO', categories);

  // 1. Selecting Kertas & ATK only shows Kertas types (A4, Folio, A3), NOT Beras/Minyak Goreng
  const kertasTypes = getProductTypesForCategory(taxonomy, 'cat-kertas');
  const kertasTypeNames = kertasTypes.map((t) => t.name);
  assert.ok(kertasTypeNames.includes('A4'));
  assert.ok(kertasTypeNames.includes('Folio (F4)'));
  assert.ok(!kertasTypeNames.includes('Beras'));

  // 2. Selecting A4 filters brands to paper brands (Sinar Dunia, PaperOne), NOT Bimoli/Gulaku
  const a4Type = kertasTypes.find((t) => t.name === 'A4')!;
  const a4Brands = getBrandsForSelection(taxonomy, 'cat-kertas', a4Type.id);
  const a4BrandNames = a4Brands.map((b) => b.name);
  assert.ok(a4BrandNames.includes('Sinar Dunia (SiDU)'));
  assert.ok(a4BrandNames.includes('PaperOne'));
  assert.ok(!a4BrandNames.includes('Bimoli'));

  // 3. Selecting A4 puts 70 gsm / 80 gsm sizes first and rim / dus units first
  const a4Sizes = getSizesForSelection(taxonomy, 'cat-kertas', a4Type.id);
  assert.equal(a4Sizes[0].label, '70 gsm');
  const a4Units = getUnitsForSelection(taxonomy, 'cat-kertas', a4Type.id);
  assert.equal(a4Units[0].name, 'rim');
  assert.ok(a4Units.some((u) => u.name === 'dus'));

  // 4. Suggested product name joins cleanly starting from Brand when present
  assert.equal(
    buildSuggestedProductName({
      productType: 'A4',
      brand: 'Sinar Dunia (SiDU)',
      sizeLabel: '70 gsm',
    }),
    'Sinar Dunia (SiDU) 70 gsm'
  );
  assert.equal(
    buildSuggestedProductName({
      productType: 'Permen & Es Krim',
      brand: 'Kopiko',
      variant: 'Coffee Candy',
      sizeLabel: '5 gram',
    }),
    'Kopiko Coffee Candy 5 gram'
  );
});

test('Bahan Pokok -> Minyak Goreng cascades to Bimoli and liter/ml sizes', () => {
  const categories: Category[] = [
    { id: 'cat-pokok', tenantId: 't1', name: 'Bahan Pokok', sortOrder: 1 },
  ];
  const taxonomy = buildHierarchicalTaxonomyFromPresets('WARUNG_SEMBAKO', categories);
  const types = getProductTypesForCategory(taxonomy, 'cat-pokok');
  const minyak = types.find((t) => t.name === 'Minyak Goreng')!;
  const brands = getBrandsForSelection(taxonomy, 'cat-pokok', minyak.id);
  assert.ok(brands.some((b) => b.name === 'Bimoli'));
  const sizes = getSizesForSelection(taxonomy, 'cat-pokok', minyak.id);
  assert.ok(sizes.some((s) => s.label === '2 liter'));
  const units = getUnitsForSelection(taxonomy, 'cat-pokok', minyak.id);
  assert.equal(units[0].name, 'pouch');
});

test('Auto-fill product naming updates live with taxonomy selections and strictly protects manual renames', () => {
  // 1. Live progression as user selects Jenis -> Merek -> Ukuran
  const step1 = resolveAutoFilledProductName({
    currentName: '',
    autoSynced: true,
    productType: 'Minyak Goreng',
  });
  assert.equal(step1.nextName, 'Minyak Goreng');
  assert.equal(step1.wasAutoUpdated, true);

  const step2 = resolveAutoFilledProductName({
    currentName: step1.nextName,
    autoSynced: true,
    productType: 'Minyak Goreng',
    brand: 'Bimoli',
    sizeLabel: '2 liter',
  });
  assert.equal(step2.nextName, 'Bimoli 2 liter');
  assert.equal(step2.wasAutoUpdated, true);

  // 2. Manual rename detaches auto-sync so subsequent dropdown changes NEVER clobber user's name
  const keepAfterCustomEdit = shouldKeepNameAutoSyncAfterManualEdit(
    'Minyak Goreng Bimoli 2 liter Pouch Hemat',
    step2.suggestedName
  );
  assert.equal(keepAfterCustomEdit, false);

  const afterDropdownChange = resolveAutoFilledProductName({
    currentName: 'Minyak Goreng Bimoli 2 liter Pouch Hemat',
    autoSynced: keepAfterCustomEdit,
    productType: 'Minyak Goreng',
    brand: 'Tropical',
    sizeLabel: '1 liter',
  });
  assert.equal(afterDropdownChange.nextName, 'Minyak Goreng Bimoli 2 liter Pouch Hemat');
  assert.equal(afterDropdownChange.suggestedName, 'Tropical 1 liter');
  assert.equal(afterDropdownChange.wasAutoUpdated, false);

  // 3. Clearing name input re-enables auto-sync
  assert.equal(shouldKeepNameAutoSyncAfterManualEdit('', step2.suggestedName), true);

  // 4. Deduplicates repeated tokens (e.g. size already embedded inside productType) and skips Tanpa Merek
  assert.equal(
    buildSuggestedProductName({
      productType: 'Beras 5kg',
      brand: 'Tanpa Merek',
      sizeLabel: '5 kg',
    }),
    'Beras 5kg'
  );
});

test('Cascading getVariantsForSelection exposes Kopiko & Indomie variants accurately', () => {
  const categories: Category[] = VERTICAL_TAXONOMY_PRESETS.WARUNG_SEMBAKO.commonCategories.map(
    (name, idx) => ({
      id: `cat-v-${idx + 1}`,
      tenantId: 't-var',
      name,
      sortOrder: idx + 1,
    })
  );
  const taxonomy = buildHierarchicalTaxonomyFromPresets('WARUNG_SEMBAKO', categories);
  const catCamilan = categories.find((c) => c.name === 'Camilan & Biskuit')!;
  const permenType = getProductTypesForCategory(taxonomy, catCamilan.id).find(
    (t) => t.name === 'Permen & Es Krim'
  )!;
  const kopikoVariants = getVariantsForSelection(
    taxonomy,
    catCamilan.id,
    permenType.id,
    'Kopiko'
  ).map((v) => v.name);
  assert.ok(kopikoVariants.includes('Coffee Candy'));
  assert.ok(kopikoVariants.includes('Cappuccino'));
});

test('Strict 0-AI contextual filtering prevents rim/gsm/karung leaking into Minyak Goreng and narrows by Brand', () => {
  const categories: Category[] = VERTICAL_TAXONOMY_PRESETS.WARUNG_SEMBAKO.commonCategories.map(
    (name, idx) => ({
      id: `cat-${idx + 1}`,
      tenantId: 't-retail',
      name,
      sortOrder: idx + 1,
    })
  );
  const taxonomy = buildHierarchicalTaxonomyFromPresets('WARUNG_SEMBAKO', categories);

  // 1. Minyak Goreng -> ONLY ml/liter sizes and liquid selling units (NEVER rim, 70 gsm, karung, sak)
  const catPokok = categories.find((c) => c.name === 'Bahan Pokok')!;
  const minyakType = getProductTypesForCategory(taxonomy, catPokok.id).find(
    (t) => t.name === 'Minyak Goreng'
  )!;
  const minyakSizes = getSizesForSelection(taxonomy, catPokok.id, minyakType.id, 'Bimoli').map(
    (s) => s.label
  );
  assert.ok(minyakSizes.includes('1 liter'));
  assert.ok(minyakSizes.includes('2 liter'));
  assert.ok(!minyakSizes.includes('70 gsm'));
  assert.ok(!minyakSizes.includes('25 kg'));

  const minyakUnits = getUnitsForSelection(taxonomy, catPokok.id, minyakType.id, 'Bimoli').map(
    (u) => u.name
  );
  assert.deepEqual(minyakUnits, ['pouch', 'botol', 'jerigen', 'dus', 'liter']);
  assert.ok(!minyakUnits.includes('rim'));
  assert.ok(!minyakUnits.includes('karung'));
  assert.ok(!minyakUnits.includes('sak'));

  const minyakMeasureUnits = getAllowedMeasurementUnitsForSelection({
    taxonomy,
    categoryId: catPokok.id,
    productTypeId: minyakType.id,
  });
  assert.deepEqual(minyakMeasureUnits, ['ml', 'liter']);

  // 2. Brand-level narrowing: Bear Brand -> ONLY 189 ml & kaleng/dus/pack
  const catKopiSusu = categories.find((c) => c.name === 'Kopi, Teh & Susu')!;
  const susuType = getProductTypesForCategory(taxonomy, catKopiSusu.id).find(
    (t) => t.name === 'Susu UHT & Steril'
  )!;
  const bearBrandSizes = getSizesForSelection(
    taxonomy,
    catKopiSusu.id,
    susuType.id,
    'Bear Brand'
  ).map((s) => s.label);
  assert.deepEqual(bearBrandSizes, ['189 ml']);
  const bearBrandUnits = getUnitsForSelection(
    taxonomy,
    catKopiSusu.id,
    susuType.id,
    'Bear Brand'
  ).map((u) => u.name);
  assert.deepEqual(bearBrandUnits, ['kaleng', 'dus', 'pack']);

  // 3. Brand-level narrowing: Gas Elpiji -> Elpiji Melon (3 kg / tabung) vs Bright Gas (5.5 kg, 12 kg / tabung)
  const catGas = categories.find((c) => c.name === 'Gas, Galon & Obat Harian')!;
  const gasType = getProductTypesForCategory(taxonomy, catGas.id).find(
    (t) => t.name === 'Gas Elpiji (LPG)'
  )!;
  assert.deepEqual(
    getSizesForSelection(taxonomy, catGas.id, gasType.id, 'Elpiji Melon (Subsidi)').map(
      (s) => s.label
    ),
    ['3 kg']
  );
  assert.deepEqual(
    getSizesForSelection(taxonomy, catGas.id, gasType.id, 'Bright Gas').map((s) => s.label),
    ['5.5 kg', '12 kg']
  );

  // 4. Kertas A4 NEVER leaks ml/liter/pouch
  const catKertas = categories.find((c) => c.name === 'Kertas & ATK')!;
  const a4Type = getProductTypesForCategory(taxonomy, catKertas.id).find((t) => t.name === 'A4')!;
  assert.deepEqual(
    getAllowedMeasurementUnitsForSelection({
      taxonomy,
      categoryId: catKertas.id,
      productTypeId: a4Type.id,
    }),
    ['gsm', 'lembar']
  );
  const a4Units = getUnitsForSelection(taxonomy, catKertas.id, a4Type.id).map((u) => u.name);
  assert.ok(a4Units.includes('rim'));
  assert.ok(!a4Units.includes('pouch'));
});

test('Similar retail verticals (TOKO_RETAIL, TOKO_FASHION, TOKO_BANGUNAN, PET_SHOP) expose rich contextual hierarchies', () => {
  for (const vertical of ['TOKO_RETAIL', 'TOKO_FASHION', 'TOKO_BANGUNAN', 'PET_SHOP'] as const) {
    const cats: Category[] = VERTICAL_TAXONOMY_PRESETS[vertical].commonCategories.map(
      (name, idx) => ({
        id: `${vertical}-cat-${idx + 1}`,
        tenantId: `t-${vertical}`,
        name,
        sortOrder: idx + 1,
      })
    );
    const tx = buildHierarchicalTaxonomyFromPresets(vertical, cats);
    assert.ok((tx.productTypeItems?.length ?? 0) >= 4, `${vertical} must have preset Jenis`);
    assert.ok((tx.brandItems?.length ?? 0) >= 8, `${vertical} must have preset Merek`);
    assert.ok((tx.sizeItems?.length ?? 0) >= 6, `${vertical} must have preset Ukuran`);
    assert.ok((tx.unitItems?.length ?? 0) >= 5, `${vertical} must have preset Satuan`);
  }
});

test('Legacy retail workspace automatically upgrades once to latest Indomaret/Indogrosir presets while preserving custom categories', () => {
  const legacyWorkspace = {
    tenant: {
      id: 't-legacy-warung',
      name: 'Warung Lama Sejahtera',
      slug: 'warung-lama',
      vertical: 'WARUNG_SEMBAKO',
    },
    categories: [
      { id: 'cat-old-1', tenantId: 't-legacy-warung', name: 'Bahan Pokok', sortOrder: 1 },
      { id: 'cat-custom-1', tenantId: 't-legacy-warung', name: 'Jajanan Pasar Bu Ani', sortOrder: 2 },
    ],
    taxonomy: {
      presetVersion: 2,
      productTypes: ['Beras'],
      brands: ['Merek Lokal Saya'],
      sizes: ['1 kg'],
      units: ['kg'],
      productTypeItems: [],
      brandItems: [],
      sizeItems: [],
      unitItems: [],
    },
  } as unknown as TenantWorkspaceData;

  const upgraded = upgradeWorkspaceRetailPresetsIfNeeded(legacyWorkspace);
  assert.equal(upgraded.taxonomy?.presetVersion, CURRENT_TAXONOMY_PRESET_VERSION);
  assert.ok(upgraded.categories.some((c) => c.name === 'Jajanan Pasar Bu Ani'));
  assert.ok(upgraded.categories.some((c) => c.name === 'Jajan & Keripik UMKM'));
  assert.ok(upgraded.categories.some((c) => c.name === 'Perawatan Tubuh & Kosmetik'));
  assert.ok(upgraded.categories.some((c) => c.name === 'Kebersihan Rumah & Laundry'));
  assert.ok(upgraded.categories.length >= 13);

  // Calling upgrade again after user deletes a preset category must NOT restore the deleted category (idempotent)
  const afterUserDelete: TenantWorkspaceData = {
    ...upgraded,
    categories: upgraded.categories.filter((c) => c.name !== 'Kebutuhan Bayi & Anak'),
  };
  const secondPass = upgradeWorkspaceRetailPresetsIfNeeded(afterUserDelete);
  assert.ok(!secondPass.categories.some((c) => c.name === 'Kebutuhan Bayi & Anak'));
});

test('Jajan & Keripik UMKM supports unbranded/consignment snacks and Mie & Makanan Instan includes Bihun, Soun & Mie Telor Kering', () => {
  for (const vertical of ['WARUNG_SEMBAKO', 'TOKO_RETAIL'] as const) {
    const categories: Category[] = VERTICAL_TAXONOMY_PRESETS[vertical].commonCategories.map(
      (name, idx) => ({
        id: `${vertical}-cat-${idx + 1}`,
        tenantId: `t-${vertical}`,
        name,
        sortOrder: idx + 1,
      })
    );
    const taxonomy = buildHierarchicalTaxonomyFromPresets(vertical, categories);

    // 1. Jajan & Keripik UMKM category & homemade types
    const catJajan = categories.find((c) => c.name === 'Jajan & Keripik UMKM');
    assert.ok(catJajan, `${vertical} must have Jajan & Keripik UMKM`);
    const jajanTypes = getProductTypesForCategory(taxonomy, catJajan.id);
    const jajanTypeNames = jajanTypes.map((t) => t.name);
    for (const expectedType of [
      'Donat & Kue Basah',
      'Jajan 1000-an & 2000-an',
      'Gorengan & Lauk Titipan',
      'Keripik Singkong, Pisang & Tempe',
      'Kerupuk, Peyek & Basreng UMKM',
      'Kacang-Kacangan & Biji Rumahan',
      'Kue Kering & Jajan Toples',
    ]) {
      assert.ok(jajanTypeNames.includes(expectedType), `Missing ${expectedType} in ${vertical}`);
    }

    // Donat & Kue Basah auto-fill cleanly strips 'Tanpa Merek (Titipan UMKM)'
    const donatType = jajanTypes.find((t) => t.name === 'Donat & Kue Basah')!;
    const donatBrands = getBrandsForSelection(taxonomy, catJajan.id, donatType.id).map((b) => b.name);
    assert.ok(donatBrands.includes('Tanpa Merek (Titipan UMKM)'));
    assert.equal(
      buildSuggestedProductName({
        productType: 'Donat & Kue Basah',
        brand: 'Tanpa Merek (Titipan UMKM)',
        sizeLabel: 'Rp2.000-an',
      }),
      'Donat & Kue Basah Rp2.000-an'
    );
    const donatSizes = getSizesForSelection(taxonomy, catJajan.id, donatType.id).map((s) => s.label);
    assert.ok(donatSizes.includes('Rp1.000-an'));
    assert.ok(donatSizes.includes('Rp2.000-an'));

    // 2. Mie & Makanan Instan includes Bihun, Soun & Mie Telor Kering
    const catMie = categories.find((c) => c.name === 'Mie & Makanan Instan')!;
    const mieTypes = getProductTypesForCategory(taxonomy, catMie.id);
    const bihunType = mieTypes.find((t) => t.name === 'Bihun, Soun & Mie Telor Kering');
    assert.ok(bihunType, `Missing Bihun, Soun & Mie Telor Kering in ${vertical}`);
    const bihunBrands = getBrandsForSelection(taxonomy, catMie.id, bihunType.id).map((b) => b.name);
    assert.ok(bihunBrands.includes('Bihun Jagung Padamu'));
    assert.ok(bihunBrands.includes('Bihunku (Instan)'));
    assert.ok(bihunBrands.includes('Mie Burung Dara'));
    assert.ok(bihunBrands.includes('Soun Cap Naga'));

    const padamuSizes = getSizesForSelection(taxonomy, catMie.id, bihunType.id, 'Bihun Jagung Padamu').map((s) => s.label);
    assert.equal(padamuSizes[0], '140 gram');
    assert.ok(!padamuSizes.includes('55 gram'));
    const bihunkuSizes = getSizesForSelection(taxonomy, catMie.id, bihunType.id, 'Bihunku (Instan)').map((s) => s.label);
    assert.deepEqual(bihunkuSizes, ['55 gram', '60 gram', '1 Dus (24 pcs)']);
  }
});

test('All 22 active UMKM demo accounts map 1-to-1 with unique emails, non-empty taxonomies, and TOKO_RETAIL is Minimarket (not Boutique)', () => {
  const customers = createInitialCustomers();
  const workspaces = createInitialWorkspaces();

  const seenEmails = new Set<string>();

  for (const def of ACTIVE_VERTICAL_DEFINITIONS) {
    // 1. Unique demo email per vertical
    const emailLower = def.demoEmail.toLowerCase();
    assert.ok(!seenEmails.has(emailLower), `Duplicate demo email ${emailLower}`);
    seenEmails.add(emailLower);

    // 2. Customer account exists and points to matching vertical workspace
    const customer = customers.find((c) => c.email.toLowerCase() === emailLower);
    assert.ok(customer, `Missing demo customer for ${def.id} (${def.demoEmail})`);
    const matchingWs = workspaces.find(
      (ws) => customer.tenantIds.includes(ws.tenant.id) && ws.tenant.vertical === def.id
    );
    assert.ok(matchingWs, `Customer ${def.demoEmail} does not own a ${def.id} workspace`);
    assert.equal(matchingWs.tenant.name, def.demoBusinessName);

    // 3. Complete hierarchical taxonomy presets exist for every vertical
    const preset = VERTICAL_TAXONOMY_PRESETS[def.id];
    assert.ok(preset, `Missing taxonomy preset for ${def.id}`);
    assert.ok(
      preset.hierarchicalPresets.length > 0,
      `Expected non-empty hierarchicalPresets for ${def.id}`
    );

    // 4. All seeded journals for every demo workspace are strictly balanced
    for (const j of matchingWs.journalEntries) {
      const bal = validateBalancedJournal(
        j.lines.map((l) => ({
          accountCode: l.accountCodeSnapshot,
          debit: l.debit,
          credit: l.credit,
        }))
      );
      assert.equal(bal.valid, true, `Unbalanced journal in ${def.id}: ${bal.error}`);
    }
  }

  // 5. TOKO_RETAIL specific regression check: Modern Minimarket (broader than Warung Sembako, zero boutique items)
  const retailWs = workspaces.find((ws) => ws.tenant.vertical === 'TOKO_RETAIL')!;
  assert.equal(retailWs.tenant.name, 'Minimarket & Retail Sentosa');
  assert.ok(
    !retailWs.products.some((p) => /kemeja|boutique|chino/i.test(p.name)),
    'TOKO_RETAIL must NOT contain legacy boutique fashion items'
  );
  assert.ok(
    retailWs.categories.some((c) => c.name === 'Frozen Food, Es Krim & Chiller'),
    'TOKO_RETAIL must include modern minimarket categories'
  );
  assert.ok(
    VERTICAL_TAXONOMY_PRESETS.TOKO_RETAIL.commonCategories.length >
      VERTICAL_TAXONOMY_PRESETS.WARUNG_SEMBAKO.commonCategories.length,
    'TOKO_RETAIL should have broader category coverage than WARUNG_SEMBAKO'
  );
  for (const ord of retailWs.orders) {
    if (ord.payment) {
      assert.ok(
        ord.payment.paymentMethod === 'CASH' || ord.payment.paymentMethod === 'QRIS_DYNAMIC',
        `TOKO_RETAIL demo payment must only use CASH or QRIS_DYNAMIC, got ${ord.payment.paymentMethod}`
      );
    }
  }
});

