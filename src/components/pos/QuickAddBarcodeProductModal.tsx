import React, { useEffect, useMemo, useRef, useState } from 'react';
import Decimal from 'decimal.js';
import { PackagePlus, ScanBarcode } from 'lucide-react';
import { ModalShell } from '../ui/ModalShell';
import { useApp } from '../../context/AppContext';
import {
  buildSuggestedProductName,
  getBrandsForSelection,
  getEffectiveTaxonomy,
  getProductTypesForCategory,
  getSizesForSelection,
  getUnitsForSelection,
  resolveAutoFilledProductName,
  shouldKeepNameAutoSyncAfterManualEdit,
} from '../../lib/catalog/taxonomy-presets';
import { evaluateWholesalePrice } from '../../lib/catalog/wholesale-pricing-engine';
import { UnifiedPricingSection } from '../catalog/UnifiedPricingSection';
import { WholesalePricingSection } from '../catalog/WholesalePricingSection';
import type { Product } from '../../types/domain';

interface QuickAddBarcodeProductModalProps {
  open: boolean;
  initialBarcode: string;
  onClose: () => void;
  onCreated: (product: Product) => void;
}

export function QuickAddBarcodeProductModal({
  open,
  initialBarcode,
  onClose,
  onCreated,
}: QuickAddBarcodeProductModalProps) {
  const { activeWorkspace, addProduct, replaceProductPriceTiers } = useApp();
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
  const [sizeLabel, setSizeLabel] = useState('');
  const [unit, setUnit] = useState('pcs');
  const [sellingPrice, setSellingPrice] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [stockQty, setStockQty] = useState('20');
  const [isTaxExempt, setIsTaxExempt] = useState(isWarung);
  const [enableWholesale, setEnableWholesale] = useState(false);
  const [wholesaleMinQty, setWholesaleMinQty] = useState('');
  const [wholesaleUnitPrice, setWholesaleUnitPrice] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setBarcode(initialBarcode.trim());
    setName('');
    setIsNameAutoSynced(true);
    setCategoryId(categories[0]?.id ?? '');
    setProductType('');
    setBrand('');
    setSizeLabel('');
    setUnit(taxonomy.units[0] ?? 'pcs');
    setSellingPrice('');
    setCostPrice('');
    setStockQty('20');
    setIsTaxExempt(isWarung);
    setEnableWholesale(false);
    setWholesaleMinQty('');
    setWholesaleUnitPrice('');
    setError(null);
    window.setTimeout(() => {
      nameInputRef.current?.focus();
    }, 60);
  }, [open, initialBarcode, categories, isWarung, taxonomy.units]);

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

  const cascadingSizeItems = useMemo(
    () => getSizesForSelection(taxonomy, categoryId || null, selectedTypeObj?.id ?? null),
    [taxonomy, categoryId, selectedTypeObj]
  );

  const suggestedName = useMemo(
    () => buildSuggestedProductName({ productType, brand, sizeLabel }),
    [productType, brand, sizeLabel]
  );

  useEffect(() => {
    if (!open || !isNameAutoSynced) return;
    const resolved = resolveAutoFilledProductName({
      currentName: name,
      autoSynced: isNameAutoSynced,
      productType,
      brand,
      sizeLabel,
    });
    if (resolved.wasAutoUpdated) {
      setName(resolved.nextName);
    }
  }, [open, isNameAutoSynced, productType, brand, sizeLabel, name]);

  const handleCategoryChange = (nextCategoryId: string) => {
    setCategoryId(nextCategoryId);
    const nextTypes = getProductTypesForCategory(taxonomy, nextCategoryId || null);
    if (!nextTypes.some((t) => t.name.trim().toLowerCase() === productType.trim().toLowerCase())) {
      setProductType('');
      setBrand('');
      setSizeLabel('');
    }
  };

  const handleProductTypeChange = (nextType: string) => {
    setProductType(nextType);
    const matched = cascadingTypeItems.find(
      (t) => t.name.trim().toLowerCase() === nextType.trim().toLowerCase()
    );
    const nextBrands = getBrandsForSelection(taxonomy, categoryId || null, matched?.id ?? null);
    if (!nextBrands.some((b) => b.name.trim().toLowerCase() === brand.trim().toLowerCase())) {
      setBrand('');
    }
    const nextSizes = getSizesForSelection(taxonomy, categoryId || null, matched?.id ?? null);
    if (matched && nextSizes.length > 0 && nextSizes[0].productTypeId === matched.id && !sizeLabel) {
      setSizeLabel(nextSizes[0].label);
    }
    const nextUnits = getUnitsForSelection(taxonomy, categoryId || null, matched?.id ?? null);
    if (matched && nextUnits.length > 0 && nextUnits[0].productTypeId === matched.id) {
      setUnit(nextUnits[0].name);
    }
  };

  const handleManualNameChange = (nextVal: string) => {
    setName(nextVal);
    setIsNameAutoSynced(shouldKeepNameAutoSyncAfterManualEdit(nextVal, suggestedName));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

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
    const cleanBarcode = barcode.trim() || `899${Date.now().toString().slice(-9)}`;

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

    onCreated(created);
    onClose();
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      headerId="quick-add-barcode-modal-header"
      title="Tambah Barang Baru dari Barcode"
      subtitle="Simpan langsung ke katalog dan otomatis masuk ke keranjang belanja."
      maxWidthClass="max-w-lg"
      testId="quick-add-barcode-modal"
    >
      <form onSubmit={handleSubmit} className="p-5 space-y-4">
        {error && (
          <div className="p-3 text-xs font-medium text-rose-800 bg-rose-50 border border-rose-200 rounded-lg">
            {error}
          </div>
        )}

        {/* Pre-filled Barcode Strip */}
        <div className="flex items-center justify-between gap-2 px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg">
          <div className="flex items-center gap-2 min-w-0">
            <ScanBarcode className="w-4 h-4 text-emerald-700 shrink-0" strokeWidth={1.75} />
            <span className="text-xs text-stone-500">Barcode:</span>
          </div>
          <input
            type="text"
            aria-label="Kode Barcode"
            data-testid="quick-add-barcode-input"
            value={barcode}
            onChange={(e) => setBarcode(e.target.value)}
            className="flex-1 text-right text-xs font-mono font-semibold text-stone-900 bg-transparent focus:outline-none"
          />
        </div>

        {/* Cascading Taxonomy Quick Picker -> Auto-fills Nama Barang */}
        <div className="p-3 bg-stone-50 border border-stone-200 rounded-xl space-y-2.5">
          <p className="text-[11px] font-semibold text-stone-700">
            Pilih Kategori, Jenis, Merek &amp; Ukuran (opsional, otomatis isi Nama Barang)
          </p>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="quick-add-cat" className="block text-[11px] font-medium text-stone-600 mb-1">
                Kategori
              </label>
              <select
                id="quick-add-cat"
                data-testid="quick-add-category-select"
                value={categoryId}
                onChange={(e) => handleCategoryChange(e.target.value)}
                className="w-full px-2 py-1.5 text-xs bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600"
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
                value={productType}
                onChange={(e) => handleProductTypeChange(e.target.value)}
                className="w-full px-2 py-1.5 text-xs bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600"
              >
                <option value="">-- Pilih Jenis --</option>
                {cascadingTypeItems.map((t) => (
                  <option key={t.id} value={t.name}>
                    {t.name}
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
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                className="w-full px-2 py-1.5 text-xs bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600"
              >
                <option value="">-- Pilih Merek --</option>
                {cascadingBrandItems.map((b) => (
                  <option key={b.id} value={b.name}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="quick-add-size" className="block text-[11px] font-medium text-stone-600 mb-1">
                Ukuran / Berat
              </label>
              <select
                id="quick-add-size"
                data-testid="quick-add-size-select"
                value={sizeLabel}
                onChange={(e) => setSizeLabel(e.target.value)}
                className="w-full px-2 py-1.5 text-xs bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600"
              >
                <option value="">-- Pilih Ukuran --</option>
                {cascadingSizeItems.map((s) => (
                  <option key={s.id} value={s.label}>
                    {s.label}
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
                onClick={() => {
                  setName(suggestedName);
                  setIsNameAutoSynced(true);
                }}
                className="text-[11px] font-semibold text-emerald-700 hover:underline"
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
            value={name}
            onChange={(e) => handleManualNameChange(e.target.value)}
            placeholder={suggestedName || 'mis. Teh Pucuk Harum 350ml'}
            className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
          />
        </div>

        {/* Unified Harga Beli -> Harga Jual & Margin (%) */}
        <UnifiedPricingSection
          compact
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
              value={stockQty}
              onChange={(e) => setStockQty(e.target.value)}
              className="w-full px-2.5 py-2 text-sm font-mono tabular-nums border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600"
            />
          </div>
          <div>
            <label
              htmlFor="quick-add-unit"
              className="block text-xs font-semibold text-stone-700 mb-1"
            >
              Satuan Jual
            </label>
            <input
              id="quick-add-unit"
              data-testid="quick-add-unit-input"
              type="text"
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              placeholder="pcs"
              className="w-full px-2.5 py-2 text-sm border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600"
            />
          </div>
        </div>

        {/* Optional Eceran Saja vs Eceran & Grosir with Smart Suggestions */}
        <WholesalePricingSection
          compact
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
            checked={isTaxExempt}
            onChange={(e) => setIsTaxExempt(e.target.checked)}
            className="rounded border-stone-300 text-emerald-600 focus:ring-emerald-600"
          />
          <span>Barang kebutuhan pokok bebas PPN (PP 49/2022)</span>
        </label>

        {/* Actions */}
        <div className="pt-2 border-t border-stone-100 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-semibold text-stone-600 hover:bg-stone-100 rounded-lg"
          >
            Batal
          </button>
          <button
            type="submit"
            data-testid="quick-add-submit-btn"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
          >
            <PackagePlus className="w-4 h-4" strokeWidth={1.75} />
            <span>Simpan &amp; Masuk Keranjang</span>
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
