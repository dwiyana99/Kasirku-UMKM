import React, { useEffect, useMemo, useRef, useState } from 'react';
import Decimal from 'decimal.js';
import { CheckCircle2, Loader2, PackagePlus, ScanBarcode, Search } from 'lucide-react';
import { ModalShell } from '../ui/ModalShell';
import { useApp } from '../../context/AppContext';
import {
  buildSuggestedProductName,
  getBrandsForSelection,
  getEffectiveTaxonomy,
  getProductTypesForCategory,
  getSizesForSelection,
  getUnitsForSelection,
  getVariantsForSelection,
  resolveAutoFilledProductName,
  shouldKeepNameAutoSyncAfterManualEdit,
} from '../../lib/catalog/taxonomy-presets';
import {
  lookupBarcodeForAutofill,
  mapMasterCatalogHitToAutofill,
  saveLearnedBarcodeMapping,
  searchMasterCatalogRemote,
  type MasterCatalogSearchHit,
  type ResolvedBarcodeAutofill,
} from '../../lib/catalog/barcode-catalog-lookup';
import { evaluateWholesalePrice } from '../../lib/catalog/wholesale-pricing-engine';
import { UnifiedPricingSection } from '../catalog/UnifiedPricingSection';
import { WholesalePricingSection } from '../catalog/WholesalePricingSection';
import type { Product } from '../../types/domain';

interface QuickAddBarcodeProductModalProps {
  open: boolean;
  initialBarcode: string;
  initialLookupResult?: ResolvedBarcodeAutofill | null;
  onClose: () => void;
  onCreated: (product: Product) => void;
}

export function QuickAddBarcodeProductModal({
  open,
  initialBarcode,
  initialLookupResult = null,
  onClose,
  onCreated,
}: QuickAddBarcodeProductModalProps) {
  const { activeWorkspace, session, addProduct, replaceProductPriceTiers } = useApp();
  const { tenant, categories } = activeWorkspace;
  const isWarung = tenant.vertical === 'WARUNG_SEMBAKO';
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  const taxonomy = useMemo(
    () => getEffectiveTaxonomy(activeWorkspace),
    [activeWorkspace]
  );

  const [barcode, setBarcode] = useState(initialBarcode);
  const [name, setName] = useState('');
  const [isNameAutoSynced, setIsNameAutoSynced] = useState(true);
  const [categoryId, setCategoryId] = useState<string>(categories[0]?.id ?? '');
  const [productType, setProductType] = useState('');
  const [brand, setBrand] = useState('');
  const [variant, setVariant] = useState('');
  const [sizeLabel, setSizeLabel] = useState('');
  const [unit, setUnit] = useState('pcs');
  const [sellingPrice, setSellingPrice] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [stockQty, setStockQty] = useState('20');
  const [isTaxExempt, setIsTaxExempt] = useState(isWarung);
  const [enableWholesale, setEnableWholesale] = useState(false);
  const [wholesaleMinQty, setWholesaleMinQty] = useState('');
  const [wholesaleUnitPrice, setWholesaleUnitPrice] = useState('');
  const [lookupStatus, setLookupStatus] = useState<'IDLE' | 'LOADING' | 'FOUND' | 'NOT_FOUND'>('IDLE');
  const [lookupMessage, setLookupMessage] = useState<string | null>(null);
  const lookupAbortRef = useRef<AbortController | null>(null);
  const [masterSearchQuery, setMasterSearchQuery] = useState('');
  const [masterSearchHits, setMasterSearchHits] = useState<MasterCatalogSearchHit[]>([]);
  const [masterSearching, setMasterSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isFormLocked = lookupStatus === 'LOADING' || masterSearching;

  const handleSafeClose = () => {
    lookupAbortRef.current?.abort();
    onClose();
  };

  const runMasterCatalogSearch = async (rawQ: string) => {
    const clean = rawQ.trim();
    if (!clean) {
      setMasterSearchHits([]);
      return;
    }
    setMasterSearching(true);
    try {
      const hits = await searchMasterCatalogRemote({
        query: clean,
        authToken: session.token,
        limit: 6,
      });
      setMasterSearchHits(hits);
    } finally {
      setMasterSearching(false);
    }
  };

  const applyMasterCatalogHit = (hit: MasterCatalogSearchHit) => {
    const mapped = mapMasterCatalogHitToAutofill(hit, activeWorkspace);
    if (mapped.categoryId) setCategoryId(mapped.categoryId);
    if (mapped.productType) setProductType(mapped.productType);
    if (mapped.brand) setBrand(mapped.brand);
    setVariant(mapped.variant ?? '');
    if (mapped.sizeLabel) setSizeLabel(mapped.sizeLabel);
    if (mapped.unit) setUnit(mapped.unit);

    const nextName = mapped.name || hit.name;
    const expectedSuggested = buildSuggestedProductName({
      productType: mapped.productType || hit.productType,
      brand: mapped.brand || hit.brand,
      variant: mapped.variant ?? hit.variant,
      sizeLabel: mapped.sizeLabel || hit.sizeLabel,
    });
    setIsNameAutoSynced(Boolean(expectedSuggested && nextName.trim() === expectedSuggested));
    setName(nextName);

    if (typeof mapped.isTaxExempt === 'boolean') setIsTaxExempt(mapped.isTaxExempt);
    if (hit.barcode && !hit.barcode.startsWith('REF-')) {
      setBarcode(hit.barcode);
    }
    setMasterSearchHits([]);
    setLookupStatus('FOUND');
    setLookupMessage('Terisi dari Database Katalog Pusat. Tinggal isi Harga Beli & Harga Jual.');
  };

  const applyResolvedAutofill = (resolved: ResolvedBarcodeAutofill) => {
    if (resolved.found && resolved.source !== 'STORE_EXISTING') {
      if (resolved.categoryId) setCategoryId(resolved.categoryId);
      if (resolved.productType) setProductType(resolved.productType);
      if (resolved.brand) setBrand(resolved.brand);
      setVariant(resolved.variant ?? '');
      if (resolved.sizeLabel) setSizeLabel(resolved.sizeLabel);
      if (resolved.unit) setUnit(resolved.unit);
      if (resolved.name) {
        const expectedSuggested = buildSuggestedProductName({
          productType: resolved.productType,
          brand: resolved.brand,
          variant: resolved.variant,
          sizeLabel: resolved.sizeLabel,
        });
        setIsNameAutoSynced(Boolean(expectedSuggested && resolved.name.trim() === expectedSuggested));
        setName(resolved.name);
      }
      if (typeof resolved.isTaxExempt === 'boolean') {
        setIsTaxExempt(resolved.isTaxExempt);
      }
      setLookupStatus('FOUND');
      const foundBanner =
        resolved.source === 'MASTER_CATALOG_DB'
          ? 'Ditemukan di Database Master Katalog — form terisi otomatis. Tinggal isi Harga Beli, Harga Jual & Stok.'
          : resolved.source === 'VERIFIED_ID_REGISTRY'
          ? 'Ditemukan di Katalog FMCG Indonesia — form terisi otomatis. Tinggal isi Harga Beli, Harga Jual & Stok.'
          : resolved.source === 'LEARNED_STORE_CACHE'
          ? 'Ditemukan di Riwayat Barcode Toko — form terisi otomatis. Tinggal isi Harga Beli & Harga Jual.'
          : resolved.source === 'GOOGLE_WEB_SEARCH'
          ? 'Ditemukan lewat Pencarian Web/Google (Tanpa Kuota AI). Periksa data & isi Harga Beli / Jual.'
          : resolved.source === 'OPEN_FOOD_FACTS' ||
            resolved.source === 'OPEN_BEAUTY_FACTS' ||
            resolved.source === 'OPEN_PRODUCTS_FACTS' ||
            resolved.source === 'OPEN_PET_FOOD_FACTS' ||
            resolved.source === 'UPC_ITEM_DB'
          ? 'Ditemukan di Katalog Produk Publik. Tinggal isi Harga Beli & Harga Jual.'
          : 'Data produk ditemukan otomatis. Tinggal isi Harga Beli & Harga Jual.';
      setLookupMessage(foundBanner);
      window.setTimeout(() => {
        const costEl = document.getElementById('quick-add-cost') as HTMLInputElement | null;
        costEl?.focus({ preventScroll: true });
      }, 60);
      return;
    }

    setLookupStatus('NOT_FOUND');
    setLookupMessage(
      'Barcode tidak ditemukan di Database Master maupun pencarian Web. Silakan lengkapi data barang manual (otomatis tersimpan ke Database Master saat disimpan).'
    );
    window.setTimeout(() => {
      nameInputRef.current?.focus({ preventScroll: true });
    }, 60);
  };

  const runQuickBarcodeLookup = async (rawCode: string) => {
    const clean = rawCode.trim();
    if (clean.length < 4) {
      setLookupStatus('NOT_FOUND');
      setLookupMessage(null);
      return;
    }

    lookupAbortRef.current?.abort();
    const controller = new AbortController();
    lookupAbortRef.current = controller;

    setLookupStatus('LOADING');
    setLookupMessage('Mengecek barcode di Database Master Katalog & Web/Google (tanpa kuota AI)...');

    const resolved = await lookupBarcodeForAutofill({
      barcode: clean,
      workspace: activeWorkspace,
      authToken: session.token,
      signal: controller.signal,
    });

    if (controller.signal.aborted) return;

    applyResolvedAutofill(resolved);
  };

  useEffect(() => {
    if (!open) {
      lookupAbortRef.current?.abort();
      return;
    }
    const cleanInit = initialBarcode.trim();
    setBarcode(cleanInit);
    setName('');
    setIsNameAutoSynced(true);
    setCategoryId(categories[0]?.id ?? '');
    setProductType('');
    setBrand('');
    setVariant('');
    setSizeLabel('');
    setUnit(taxonomy.units[0] ?? 'pcs');
    setSellingPrice('');
    setCostPrice('');
    setStockQty('20');
    setIsTaxExempt(isWarung);
    setEnableWholesale(false);
    setWholesaleMinQty('');
    setWholesaleUnitPrice('');
    setLookupStatus('IDLE');
    setLookupMessage(null);
    setMasterSearchQuery('');
    setMasterSearchHits([]);
    setError(null);

    if (initialLookupResult && cleanInit.length >= 4) {
      applyResolvedAutofill(initialLookupResult);
    } else if (cleanInit.length >= 4) {
      void runQuickBarcodeLookup(cleanInit);
    } else {
      window.setTimeout(() => {
        nameInputRef.current?.focus();
      }, 60);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialBarcode, initialLookupResult]);

  const cascadingTypeItems = useMemo(
    () => getProductTypesForCategory(taxonomy, categoryId || null),
    [taxonomy, categoryId]
  );

  const selectedTypeObj = useMemo(
    () =>
      cascadingTypeItems.find(
        (t) => t.name.trim().toLowerCase() === productType.trim().toLowerCase()
      ) ?? null,
    [cascadingTypeItems, productType]
  );

  const cascadingBrandItems = useMemo(
    () => getBrandsForSelection(taxonomy, categoryId || null, selectedTypeObj?.id ?? null),
    [taxonomy, categoryId, selectedTypeObj]
  );

  const cascadingVariantItems = useMemo(
    () =>
      getVariantsForSelection(
        taxonomy,
        categoryId || null,
        selectedTypeObj?.id ?? null,
        brand || null
      ),
    [taxonomy, categoryId, selectedTypeObj, brand]
  );

  const cascadingSizeItems = useMemo(
    () =>
      getSizesForSelection(
        taxonomy,
        categoryId || null,
        selectedTypeObj?.id ?? null,
        brand || null
      ),
    [taxonomy, categoryId, selectedTypeObj, brand]
  );

  const cascadingUnitItems = useMemo(
    () =>
      getUnitsForSelection(
        taxonomy,
        categoryId || null,
        selectedTypeObj?.id ?? null,
        brand || null
      ),
    [taxonomy, categoryId, selectedTypeObj, brand]
  );

  const typeOptions = useMemo(() => {
    const base = cascadingTypeItems.map((t) => t.name);
    if (productType && !base.some((b) => b.toLowerCase() === productType.trim().toLowerCase())) {
      base.unshift(productType);
    }
    return base;
  }, [cascadingTypeItems, productType]);

  const brandOptions = useMemo(() => {
    const base = cascadingBrandItems.map((b) => b.name);
    if (brand && !base.some((b) => b.toLowerCase() === brand.trim().toLowerCase())) {
      base.unshift(brand);
    }
    return base;
  }, [cascadingBrandItems, brand]);

  const variantOptions = useMemo(() => {
    const base = cascadingVariantItems.map((v) => v.name);
    const cleanVariant = variant.trim();
    if (cleanVariant && !base.some((v) => v.trim().toLowerCase() === cleanVariant.toLowerCase())) {
      base.unshift(cleanVariant);
    }
    return base;
  }, [cascadingVariantItems, variant]);

  const sizeOptions = useMemo(() => {
    const base = cascadingSizeItems.map((s) => s.label);
    if (sizeLabel && !base.some((s) => s.toLowerCase() === sizeLabel.trim().toLowerCase())) {
      base.unshift(sizeLabel);
    }
    return base;
  }, [cascadingSizeItems, sizeLabel]);

  const unitOptions = useMemo(() => {
    const base = cascadingUnitItems.map((u) => u.name);
    if (unit && !base.some((u) => u.toLowerCase() === unit.trim().toLowerCase())) {
      base.unshift(unit);
    }
    return base.length > 0 ? base : ['pcs'];
  }, [cascadingUnitItems, unit]);

  const suggestedName = useMemo(
    () => buildSuggestedProductName({ productType, brand, variant, sizeLabel }),
    [productType, brand, variant, sizeLabel]
  );

  useEffect(() => {
    if (!open || !isNameAutoSynced) return;
    const resolved = resolveAutoFilledProductName({
      currentName: name,
      autoSynced: isNameAutoSynced,
      productType,
      brand,
      variant,
      sizeLabel,
    });
    if (resolved.wasAutoUpdated) {
      setName(resolved.nextName);
    }
  }, [open, isNameAutoSynced, productType, brand, variant, sizeLabel, name]);

  const handleCategoryChange = (nextCategoryId: string) => {
    setCategoryId(nextCategoryId);
    const nextTypes = getProductTypesForCategory(taxonomy, nextCategoryId || null);
    const matched = nextTypes.find(
      (t) => t.name.trim().toLowerCase() === productType.trim().toLowerCase()
    );
    if (!matched) {
      setProductType('');
      setBrand('');
      setVariant('');
      setSizeLabel('');
    }
    const nextUnits = getUnitsForSelection(taxonomy, nextCategoryId || null, matched?.id ?? null);
    if (nextUnits.length > 0) {
      setUnit(nextUnits[0].name);
    }
  };

  const handleProductTypeChange = (nextType: string) => {
    setProductType(nextType);
    const matched = cascadingTypeItems.find(
      (t) => t.name.trim().toLowerCase() === nextType.trim().toLowerCase()
    );
    const nextBrands = getBrandsForSelection(taxonomy, categoryId || null, matched?.id ?? null);
    const nextBrand = nextBrands.some(
      (b) => b.name.trim().toLowerCase() === brand.trim().toLowerCase()
    )
      ? brand
      : '';
    if (nextBrand !== brand) {
      setBrand('');
    }
    const nextVariants = getVariantsForSelection(
      taxonomy,
      categoryId || null,
      matched?.id ?? null,
      nextBrand || null
    );
    if (!nextType) {
      setVariant('');
      setSizeLabel('');
    } else if (
      variant &&
      cascadingVariantItems.some((v) => v.name.trim().toLowerCase() === variant.trim().toLowerCase()) &&
      !nextVariants.some((v) => v.name.trim().toLowerCase() === variant.trim().toLowerCase())
    ) {
      setVariant('');
    }

    const nextSizes = getSizesForSelection(
      taxonomy,
      categoryId || null,
      matched?.id ?? null,
      nextBrand || null
    );
    if (
      nextType &&
      matched &&
      nextSizes.length > 0 &&
      (!sizeLabel || !nextSizes.some((s) => s.label.trim().toLowerCase() === sizeLabel.trim().toLowerCase()))
    ) {
      setSizeLabel(nextSizes[0].label);
    }
    const nextUnits = getUnitsForSelection(
      taxonomy,
      categoryId || null,
      matched?.id ?? null,
      nextBrand || null
    );
    if (matched && nextUnits.length > 0) {
      setUnit(nextUnits[0].name);
    }
  };

  const handleBrandChange = (nextBrand: string) => {
    setBrand(nextBrand);
    const nextVariants = getVariantsForSelection(
      taxonomy,
      categoryId || null,
      selectedTypeObj?.id ?? null,
      nextBrand || null
    );
    if (
      variant &&
      cascadingVariantItems.some((v) => v.name.trim().toLowerCase() === variant.trim().toLowerCase()) &&
      !nextVariants.some((v) => v.name.trim().toLowerCase() === variant.trim().toLowerCase())
    ) {
      setVariant('');
    }

    const nextSizes = getSizesForSelection(
      taxonomy,
      categoryId || null,
      selectedTypeObj?.id ?? null,
      nextBrand || null
    );
    if (
      nextSizes.length > 0 &&
      !nextSizes.some((s) => s.label.trim().toLowerCase() === sizeLabel.trim().toLowerCase())
    ) {
      setSizeLabel(nextSizes[0].label);
    }
    const nextUnits = getUnitsForSelection(
      taxonomy,
      categoryId || null,
      selectedTypeObj?.id ?? null,
      nextBrand || null
    );
    if (
      nextUnits.length > 0 &&
      !nextUnits.some((u) => u.name.trim().toLowerCase() === unit.trim().toLowerCase())
    ) {
      setUnit(nextUnits[0].name);
    }
  };

  const handleManualNameChange = (nextVal: string) => {
    setName(nextVal);
    setIsNameAutoSynced(shouldKeepNameAutoSyncAfterManualEdit(nextVal, suggestedName));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isFormLocked) return;
    setError(null);

    const cleanBarcode = barcode.trim();
    if (!cleanBarcode) {
      setError(
        'Masukkan atau pindai kode barcode kemasan. Untuk barang curah/tanpa barcode, tambahkan dari menu Katalog Barang.'
      );
      return;
    }

    const cleanName = name.trim();
    if (!cleanName) {
      setError('Nama barang wajib diisi.');
      return;
    }

    const sellDec = new Decimal(sellingPrice || '0');
    if (sellDec.lte(0)) {
      setError('Harga jual harus lebih dari Rp0.');
      return;
    }

    const costDec = new Decimal(costPrice || '0');
    const stockDec = Decimal.max(1, new Decimal(stockQty || '1'));

    const hasQtyWholesale =
      enableWholesale && Number(wholesaleMinQty) >= 2 && Number(wholesaleUnitPrice) > 0;
    if (hasQtyWholesale) {
      const evalUnit = evaluateWholesalePrice({
        costPrice: costDec.toString(),
        retailPrice: sellDec.toString(),
        wholesalePrice: wholesaleUnitPrice,
      });
      if (evalUnit.status === 'BELOW_OR_EQUAL_COST' || evalUnit.status === 'ABOVE_OR_EQUAL_RETAIL') {
        setError(evalUnit.message);
        return;
      }
    }

    const created = addProduct({
      categoryId: categoryId || null,
      productType: productType.trim() || undefined,
      brand: brand.trim() || undefined,
      variant: variant.trim() || undefined,
      sizeLabel: sizeLabel.trim() || undefined,
      sku: `BRG-${Date.now().toString().slice(-5)}`,
      barcodeQr: cleanBarcode,
      name: cleanName,
      description: 'Ditambahkan cepat dari Kasir POS.',
      itemType: 'RETAIL_GOODS',
      unit: unit.trim() || 'pcs',
      sellingPrice: sellDec.toFixed(4),
      costPriceAvg: costDec.gte(0) ? costDec.toFixed(4) : '0.0000',
      stockQty: stockDec.toFixed(4),
      minStockAlert: '5.0000',
      isLuxuryGoods: false,
      isTaxExempt,
      isAvailable: true,
      customAttributes: {},
    });

    if (hasQtyWholesale) {
      const minQtyInt = Math.floor(Number(wholesaleMinQty));
      replaceProductPriceTiers(created.id, [
        {
          label: `Grosir >= ${minQtyInt}`,
          minQty: String(minQtyInt),
          tierPrice: wholesaleUnitPrice,
        },
      ]);
    }

    if (cleanBarcode.length >= 6) {
      const catName = categories.find((c) => c.id === created.categoryId)?.name ?? '';
      saveLearnedBarcodeMapping({
        barcode: created.barcodeQr,
        name: created.name,
        categoryName: catName,
        productType: created.productType,
        brand: created.brand,
        variant: created.variant,
        sizeLabel: created.sizeLabel,
        unit: created.unit,
        isTaxExempt: created.isTaxExempt,
        authToken: session.token,
      });
    }

    onCreated(created);
    onClose();
  };

  return (
    <ModalShell
      open={open}
      onClose={handleSafeClose}
      headerId="quick-add-barcode-modal-header"
      title="Tambah Barang Baru dari Barcode"
      subtitle="Cek master katalog lewat barcode, lalu simpan langsung ke katalog & keranjang. Barang tanpa barcode dikelola dari Katalog Barang."
      maxWidthClass="max-w-lg"
      testId="quick-add-barcode-modal"
    >
      <form onSubmit={handleSubmit} className="p-5 space-y-4">
        {error && (
          <div className="p-3 text-xs font-medium text-rose-800 bg-rose-50 border border-rose-200 rounded-lg">
            {error}
          </div>
        )}

        {isFormLocked && (
          <div
            data-testid="quick-add-lock-banner"
            className="flex items-center gap-2 px-3 py-2 rounded-lg border border-amber-200 bg-amber-50 text-xs font-medium text-amber-900"
          >
            <Loader2 className="w-4 h-4 animate-spin text-amber-700 shrink-0" strokeWidth={1.75} />
            <span>
              Sedang mencari data barcode di Database Katalog Pusat. Form dikunci sementara untuk mencegah salah input.
            </span>
          </div>
        )}

        {/* Barcode Strip + Lookup Status */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg">
            <div className="flex items-center gap-2 min-w-0">
              <ScanBarcode className="w-4 h-4 text-emerald-700 shrink-0" strokeWidth={1.75} />
              <span className="text-xs text-stone-500">Barcode *:</span>
            </div>
            <input
              type="text"
              aria-label="Kode Barcode"
              data-testid="quick-add-barcode-input"
              disabled={isFormLocked}
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void runQuickBarcodeLookup(barcode);
                }
              }}
              placeholder="Scan atau ketik kode barcode..."
              className="flex-1 text-right text-xs font-mono font-semibold text-stone-900 bg-transparent focus:outline-none disabled:opacity-60"
            />
            <button
              type="button"
              data-testid="quick-add-lookup-btn"
              disabled={isFormLocked || barcode.trim().length < 4}
              onClick={() => void runQuickBarcodeLookup(barcode)}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-stone-700 bg-white hover:bg-stone-100 disabled:opacity-50 border border-stone-200 rounded-md shrink-0"
            >
              {lookupStatus === 'LOADING' ? (
                <Loader2 className="w-3 h-3 animate-spin text-emerald-700" strokeWidth={1.75} />
              ) : (
                <Search className="w-3 h-3 text-emerald-700" strokeWidth={1.75} />
              )}
              <span>Cek</span>
            </button>
          </div>

          {lookupStatus === 'FOUND' && lookupMessage && (
            <div
              data-testid="quick-add-autofill-found"
              className="flex items-start gap-2 px-3 py-2 rounded-lg border border-emerald-200 bg-emerald-50 text-[11px] text-emerald-900"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" strokeWidth={1.75} />
              <span>{lookupMessage}</span>
            </div>
          )}

          {lookupStatus === 'NOT_FOUND' && lookupMessage && (
            <p className="text-[11px] text-stone-500 px-1">{lookupMessage}</p>
          )}
        </div>

        {/* Inline Master Catalog Search (DB-First before Manual) */}
        <div className="p-2.5 bg-white border border-stone-200 rounded-lg space-y-2">
          <div className="flex items-center gap-2">
            <input
              type="text"
              data-testid="quick-add-master-search-input"
              aria-label="Cari produk di Katalog Pusat"
              disabled={isFormLocked}
              value={masterSearchQuery}
              onChange={(e) => setMasterSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void runMasterCatalogSearch(masterSearchQuery);
                }
              }}
              placeholder="Atau cari di Katalog Pusat (mis. kopiko, saori, indomie)..."
              className="flex-1 px-2.5 py-1.5 text-xs bg-stone-50 border border-stone-200 rounded-md focus:outline-none focus:bg-white focus:border-emerald-600 disabled:opacity-60"
            />
            <button
              type="button"
              data-testid="quick-add-master-search-btn"
              disabled={isFormLocked || !masterSearchQuery.trim()}
              onClick={() => void runMasterCatalogSearch(masterSearchQuery)}
              className="px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 border border-emerald-200 rounded-md shrink-0"
            >
              {masterSearching ? 'Mencari...' : 'Cari Katalog'}
            </button>
          </div>
          {masterSearchHits.length > 0 && (
            <div className="max-h-36 overflow-y-auto divide-y divide-stone-100 border border-stone-200 rounded-md">
              {masterSearchHits.map((hit) => (
                <button
                  key={hit.id}
                  type="button"
                  disabled={isFormLocked}
                  onClick={() => applyMasterCatalogHit(hit)}
                  className="w-full px-2.5 py-2 text-left hover:bg-emerald-50 disabled:opacity-50 flex items-center justify-between gap-2 text-[11px]"
                >
                  <span className="min-w-0 truncate">
                    <strong className="text-stone-900">{hit.name}</strong>{' '}
                    <span className="text-stone-500">· {hit.categoryName}</span>
                  </span>
                  <span className="text-emerald-700 font-semibold shrink-0">Pilih</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Cascading Taxonomy Quick Picker -> Auto-fills Nama Barang */}
        <div className="p-3 bg-stone-50 border border-stone-200 rounded-xl space-y-2.5">
          <p className="text-[11px] font-semibold text-stone-700">
            Pilih Kategori, Jenis, Merek, Varian &amp; Ukuran (otomatis isi Nama Barang dari Merek)
          </p>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="quick-add-cat" className="block text-[11px] font-medium text-stone-600 mb-1">
                Kategori
              </label>
              <select
                id="quick-add-cat"
                data-testid="quick-add-category-select"
                disabled={isFormLocked}
                value={categoryId}
                onChange={(e) => handleCategoryChange(e.target.value)}
                className="w-full px-2 py-1.5 text-xs bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600 disabled:opacity-60"
              >
                <option value="">Umum</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="quick-add-type" className="block text-[11px] font-medium text-stone-600 mb-1">
                Jenis Barang
              </label>
              <select
                id="quick-add-type"
                data-testid="quick-add-type-select"
                disabled={isFormLocked}
                value={productType}
                onChange={(e) => handleProductTypeChange(e.target.value)}
                className="w-full px-2 py-1.5 text-xs bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600 disabled:opacity-60"
              >
                <option value="">-- Pilih Jenis --</option>
                {typeOptions.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="quick-add-brand" className="block text-[11px] font-medium text-stone-600 mb-1">
                Merek
              </label>
              <select
                id="quick-add-brand"
                data-testid="quick-add-brand-select"
                disabled={isFormLocked}
                value={brand}
                onChange={(e) => handleBrandChange(e.target.value)}
                className="w-full px-2 py-1.5 text-xs bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600 disabled:opacity-60"
              >
                <option value="">-- Tanpa Merek / Pilih Merek --</option>
                {brandOptions.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="quick-add-variant" className="block text-[11px] font-medium text-stone-600 mb-1">
                Varian / Rasa / Seri
              </label>
              <select
                id="quick-add-variant"
                data-testid="quick-add-variant-select"
                disabled={isFormLocked}
                value={variant}
                onChange={(e) => setVariant(e.target.value)}
                className="w-full px-2 py-1.5 text-xs bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600 disabled:opacity-60"
              >
                <option value="">-- Tanpa / Pilih Varian --</option>
                {variantOptions.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="quick-add-variant-custom" className="block text-[11px] font-medium text-stone-600 mb-1">
                Ketik Varian Baru (opsional)
              </label>
              <input
                id="quick-add-variant-custom"
                data-testid="quick-add-variant-custom-input"
                type="text"
                disabled={isFormLocked}
                value={variant}
                onChange={(e) => setVariant(e.target.value)}
                placeholder="Mis. Coffee Candy, Pedas..."
                className="w-full px-2 py-1.5 text-xs bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600 disabled:opacity-60"
              />
            </div>
            <div>
              <label htmlFor="quick-add-size" className="block text-[11px] font-medium text-stone-600 mb-1">
                Ukuran / Berat
              </label>
              <select
                id="quick-add-size"
                data-testid="quick-add-size-select"
                disabled={isFormLocked}
                value={sizeLabel}
                onChange={(e) => setSizeLabel(e.target.value)}
                className="w-full px-2 py-1.5 text-xs bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600 disabled:opacity-60"
              >
                <option value="">-- Pilih Ukuran --</option>
                {sizeOptions.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Nama Barang */}
        <div>
          <div className="flex items-center justify-between gap-2 mb-1">
            <label
              htmlFor="quick-add-name"
              className="block text-xs font-semibold text-stone-700"
            >
              Nama Barang *
            </label>
            {isNameAutoSynced && name.trim().length > 0 && suggestedName ? (
              <span className="text-[11px] font-medium text-emerald-700">
                Terisi otomatis · bisa diubah
              </span>
            ) : !isNameAutoSynced && suggestedName && name.trim() !== suggestedName ? (
              <button
                type="button"
                disabled={isFormLocked}
                onClick={() => {
                  setName(suggestedName);
                  setIsNameAutoSynced(true);
                }}
                className="text-[11px] font-semibold text-emerald-700 hover:underline disabled:opacity-50"
              >
                Ikuti pilihan: {suggestedName}
              </button>
            ) : null}
          </div>
          <input
            ref={nameInputRef}
            id="quick-add-name"
            data-testid="quick-add-name-input"
            type="text"
            required
            disabled={isFormLocked}
            value={name}
            onChange={(e) => handleManualNameChange(e.target.value)}
            placeholder={suggestedName || 'mis. Kopiko Coffee Candy 5 gram'}
            className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600 disabled:bg-stone-100 disabled:opacity-60"
          />
        </div>

        {/* Unified Harga Beli -> Harga Jual & Margin (%) */}
        <UnifiedPricingSection
          compact
          disabled={isFormLocked}
          unit={unit}
          costPrice={costPrice}
          onChangeCostPrice={setCostPrice}
          sellingPrice={sellingPrice}
          onChangeSellingPrice={setSellingPrice}
          isRetailType
          costInputId="quick-add-cost"
          sellInputId="quick-add-sell"
        />

        {/* Stok & Satuan */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="quick-add-stock"
              className="block text-xs font-semibold text-stone-700 mb-1"
            >
              Stok Awal
            </label>
            <input
              id="quick-add-stock"
              data-testid="quick-add-stock-input"
              type="number"
              min="1"
              disabled={isFormLocked}
              value={stockQty}
              onChange={(e) => setStockQty(e.target.value)}
              className="w-full px-2.5 py-2 text-sm font-mono tabular-nums border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600 disabled:bg-stone-100 disabled:opacity-60"
            />
          </div>
          <div>
            <label
              htmlFor="quick-add-unit"
              className="block text-xs font-semibold text-stone-700 mb-1"
            >
              Satuan Jual
            </label>
            <select
              id="quick-add-unit"
              data-testid="quick-add-unit-input"
              disabled={isFormLocked}
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              className="w-full px-2.5 py-2 text-sm bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600 disabled:opacity-60"
            >
              {unitOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Optional Eceran Saja vs Eceran & Grosir with Smart Suggestions */}
        <WholesalePricingSection
          compact
          disabled={isFormLocked}
          unit={unit}
          costPrice={costPrice}
          sellingPrice={sellingPrice}
          enableWholesale={enableWholesale}
          onChangeEnableWholesale={setEnableWholesale}
          wholesaleMinQty={wholesaleMinQty}
          onChangeWholesaleMinQty={setWholesaleMinQty}
          wholesaleUnitPrice={wholesaleUnitPrice}
          onChangeWholesaleUnitPrice={setWholesaleUnitPrice}
        />

        {/* Tax exempt toggle */}
        <label className="flex items-center gap-2 text-xs text-stone-600 cursor-pointer">
          <input
            type="checkbox"
            disabled={isFormLocked}
            checked={isTaxExempt}
            onChange={(e) => setIsTaxExempt(e.target.checked)}
            className="rounded border-stone-300 text-emerald-600 focus:ring-emerald-600 disabled:opacity-60"
          />
          <span>Barang kebutuhan pokok bebas PPN (PP 49/2022)</span>
        </label>

        {/* Actions */}
        <div className="pt-2 border-t border-stone-100 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={handleSafeClose}
            className="px-3.5 py-2 text-xs font-semibold text-stone-600 hover:bg-stone-100 rounded-lg"
          >
            Batal
          </button>
          <button
            type="submit"
            data-testid="quick-add-submit-btn"
            disabled={isFormLocked}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-lg"
          >
            <PackagePlus className="w-4 h-4" strokeWidth={1.75} />
            <span>Simpan &amp; Masuk Keranjang</span>
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
