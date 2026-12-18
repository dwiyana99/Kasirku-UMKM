import React, { useEffect, useMemo, useRef, useState } from 'react';
import Decimal from 'decimal.js';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  FileText,
  FlaskConical,
  ImagePlus,
  Loader2,
  Plus,
  ScanBarcode,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  calculateRecipeFormulationMetrics,
  deriveRecipeTemplatesFromWorkspace,
  getVerticalCapabilities,
  isValidProductImageSource,
} from '../../lib/catalog/recipe-bom-utils';
import { uploadImageWithS3Fallback } from '../../lib/catalog/image-upload';
import {
  buildSuggestedProductName,
  getAllowedMeasurementUnitsForSelection,
  getBrandsForSelection,
  getEffectiveTaxonomy,
  getProductTypesForCategory,
  getSizesForSelection,
  getUnitsForSelection,
  getVariantsForSelection,
  resolveAutoFilledProductName,
  shouldKeepNameAutoSyncAfterManualEdit,
} from '../../lib/catalog/taxonomy-presets';
import { formatRupiah } from '../../lib/pos/checkout-service';
import { useHardwareBarcodeScanner } from '../../hooks/useHardwareBarcodeScanner';
import { playScannerBeep } from '../../lib/pos/barcode-scanner-engine';
import { BarcodeScannerModal } from '../BarcodeScannerModal';
import { ModalShell } from '../ui/ModalShell';
import { UnifiedPricingSection } from './UnifiedPricingSection';
import { WholesalePricingSection } from './WholesalePricingSection';
import { evaluateWholesalePrice } from '../../lib/catalog/wholesale-pricing-engine';
import {
  lookupBarcodeForAutofill,
  mapMasterCatalogHitToAutofill,
  saveLearnedBarcodeMapping,
  searchMasterCatalogRemote,
  type MasterCatalogSearchHit,
} from '../../lib/catalog/barcode-catalog-lookup';
import type {
  ItemType,
  Product,
  RecipeTemplate,
  RecipeTemplateIngredient,
} from '../../types/domain';

interface AddEditItemModalProps {
  open: boolean;
  editingProduct: Product | null;
  preselectedTemplate?: RecipeTemplate | null;
  onClose: () => void;
  onSwitchToEditProduct?: (product: Product) => void;
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
  onGoToBomTab?: () => void;
  onGoToCategoriesTab?: () => void;
}

export function AddEditItemModal({
  open,
  editingProduct,
  preselectedTemplate,
  onClose,
  onSwitchToEditProduct,
  onNotify,
  onError,
  onGoToBomTab,
  onGoToCategoriesTab,
}: AddEditItemModalProps) {
  const {
    activeWorkspace,
    session,
    addProduct,
    updateProduct,
    saveProductRecipes,
    replaceProductPriceTiers,
    navigate,
  } = useApp();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const receiptFileInputRef = useRef<HTMLInputElement | null>(null);

  const isWarungSembako = activeWorkspace.tenant.vertical === 'WARUNG_SEMBAKO';

  const verticalCaps = useMemo(
    () => getVerticalCapabilities(activeWorkspace.tenant.vertical),
    [activeWorkspace.tenant.vertical]
  );

  const taxonomy = useMemo(
    () => getEffectiveTaxonomy(activeWorkspace),
    [activeWorkspace]
  );

  const recipeTemplates = useMemo(
    () => deriveRecipeTemplatesFromWorkspace(activeWorkspace),
    [activeWorkspace]
  );

  const rawMaterials = useMemo(
    () => activeWorkspace.products.filter((p) => p.itemType === 'RAW_MATERIAL'),
    [activeWorkspace.products]
  );

  const productCustomFields = useMemo(
    () => activeWorkspace.customFields.filter((f) => f.targetEntity === 'products'),
    [activeWorkspace.customFields]
  );

  // Form state
  const [itemType, setItemType] = useState<ItemType>(verticalCaps.defaultSellableItemType);
  const [name, setName] = useState('');
  const [isNameAutoSynced, setIsNameAutoSynced] = useState(true);
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState<string>(activeWorkspace.categories[0]?.id ?? '');
  const [productType, setProductType] = useState('');
  const [brand, setBrand] = useState('');
  const [variant, setVariant] = useState('');
  const [sizeLabel, setSizeLabel] = useState('');
  const [customSizeAmount, setCustomSizeAmount] = useState('');
  const [customSizeUnit, setCustomSizeUnit] = useState('gram');
  const [sku, setSku] = useState('');
  const [hasBarcode, setHasBarcode] = useState(true);
  const [barcodeQr, setBarcodeQr] = useState('');
  const [barcodeScannerOpen, setBarcodeScannerOpen] = useState(false);
  const [barcodeLookupStatus, setBarcodeLookupStatus] = useState<
    'IDLE' | 'LOADING' | 'FOUND' | 'DUPLICATE' | 'NOT_FOUND'
  >('IDLE');
  const [barcodeLookupMessage, setBarcodeLookupMessage] = useState<string | null>(null);
  const [duplicateProduct, setDuplicateProduct] = useState<Product | null>(null);
  const lookupAbortRef = useRef<AbortController | null>(null);
  const [masterSearchQuery, setMasterSearchQuery] = useState('');
  const [masterSearchHits, setMasterSearchHits] = useState<MasterCatalogSearchHit[]>([]);
  const [masterSearchBusy, setMasterSearchBusy] = useState(false);
  const [masterSearchEmpty, setMasterSearchEmpty] = useState(false);
  const [unit, setUnit] = useState('pcs');

  const isScanOrLookupLocked =
    barcodeScannerOpen || barcodeLookupStatus === 'LOADING' || masterSearchBusy;

  const handleSafeClose = () => {
    lookupAbortRef.current?.abort();
    setBarcodeScannerOpen(false);
    onClose();
  };

  const runMasterCatalogNameSearch = async (rawQ: string) => {
    const clean = rawQ.trim();
    if (!clean) {
      setMasterSearchHits([]);
      setMasterSearchEmpty(false);
      return;
    }
    setMasterSearchBusy(true);
    setMasterSearchEmpty(false);
    try {
      const hits = await searchMasterCatalogRemote({
        query: clean,
        authToken: session.token,
        limit: 8,
      });
      setMasterSearchHits(hits);
      setMasterSearchEmpty(hits.length === 0);
    } finally {
      setMasterSearchBusy(false);
    }
  };

  const applyMasterCatalogHitToForm = (hit: MasterCatalogSearchHit) => {
    if (hit.itemType === 'RAW_MATERIAL' && verticalCaps.supportsRawMaterialsAndBom) {
      setItemType('RETAIL_GOODS');
    }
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
    if (typeof mapped.isTaxExempt === 'boolean') {
      setIsTaxExempt(mapped.isTaxExempt);
    }
    if (hit.barcode && !hit.barcode.startsWith('REF-')) {
      setHasBarcode(true);
      setBarcodeQr(hit.barcode);
    } else if (!barcodeQr.trim()) {
      setHasBarcode(false);
      setBarcodeQr('');
    }
    setMasterSearchHits([]);
    setMasterSearchEmpty(false);
    setBarcodeLookupStatus('FOUND');
    setBarcodeLookupMessage(
      `Terisi otomatis dari Database Katalog Pusat (${hit.name}). Silakan isi Harga Beli, Harga Jual, & Stok.`
    );
  };

  const runBarcodeAutofill = async (rawCode: string) => {
    const clean = rawCode.trim();
    if (clean.length < 4) {
      setDuplicateProduct(null);
      setBarcodeLookupStatus('NOT_FOUND');
      setBarcodeLookupMessage('Masukkan minimal 4 karakter/angka barcode untuk cek otomatis.');
      return;
    }

    setBarcodeQr(clean);
    lookupAbortRef.current?.abort();
    const controller = new AbortController();
    lookupAbortRef.current = controller;

    setBarcodeLookupStatus('LOADING');
    setBarcodeLookupMessage(
      'Mencari data produk di Katalog Master Lokal & Web (tanpa membangunkan DB)...'
    );
    setDuplicateProduct(null);

    const resolved = await lookupBarcodeForAutofill({
      barcode: clean,
      workspace: activeWorkspace,
      excludeProductId: editingProduct?.id ?? null,
      authToken: session.token,
      signal: controller.signal,
    });

    if (controller.signal.aborted) return;

    if (resolved.source === 'STORE_EXISTING' && resolved.existingStoreProduct) {
      setDuplicateProduct(resolved.existingStoreProduct);
      setBarcodeLookupStatus('DUPLICATE');
      setBarcodeLookupMessage(
        `Barcode ${clean} sudah terdaftar di toko ini sebagai "${resolved.existingStoreProduct.name}".`
      );
      return;
    }

    if (resolved.found) {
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
      if (typeof resolved.isTaxExempt === 'boolean' && itemType === 'RETAIL_GOODS') {
        setIsTaxExempt(resolved.isTaxExempt);
      }

      const sourceLabel =
        resolved.source === 'MASTER_CATALOG_DB'
          ? 'Database Katalog Pusat'
          : resolved.source === 'VERIFIED_ID_REGISTRY'
          ? 'Katalog FMCG Indonesia'
          : resolved.source === 'LEARNED_STORE_CACHE'
          ? 'Riwayat Barcode Toko'
          : resolved.source === 'GOOGLE_WEB_SEARCH'
          ? 'Pencarian Web/Google (Tanpa Kuota AI)'
          : 'Katalog Produk Publik';

      setBarcodeLookupStatus('FOUND');
      setBarcodeLookupMessage(
        `Terisi otomatis dari ${sourceLabel}. Silakan periksa & isi Harga Beli, Harga Jual, dan Stok.`
      );
      window.setTimeout(() => {
        const costEl = document.getElementById('cat-cost') as HTMLInputElement | null;
        costEl?.focus({ preventScroll: true });
      }, 60);
      return;
    }

    setBarcodeLookupStatus('NOT_FOUND');
    setBarcodeLookupMessage(
      `Barcode ${clean} belum ada di katalog lokal perangkat. Silakan tambah barang manual — data disimpan lokal & otomatis disinkronkan ke Master Katalog Neon saat jadwal backup/koneksi DB aktif.`
    );
  };

  const { hardwareDetected } = useHardwareBarcodeScanner({
    enabled: open && !barcodeScannerOpen,
    onHardwareScan: (code) => {
      setBarcodeQr(code);
      playScannerBeep('success');
      if (!editingProduct) {
        void runBarcodeAutofill(code);
      } else {
        onNotify(`Barcode "${code}" otomatis terisi dari Scanner USB/Bluetooth.`);
      }
    },
  });
  const [sellingPrice, setSellingPrice] = useState('');
  const [costPriceAvg, setCostPriceAvg] = useState('');
  const [enableWholesale, setEnableWholesale] = useState(false);
  const [wholesaleMinQty, setWholesaleMinQty] = useState('');
  const [wholesaleUnitPrice, setWholesaleUnitPrice] = useState('');
  const [stockQty, setStockQty] = useState('25');
  const [minStockAlert, setMinStockAlert] = useState('5');
  // Product photo (non-Warung Sembako only)
  const [imageUrl, setImageUrl] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  // Purchase receipt proof (Warung Sembako replaces product photo; optional for retail goods)
  const [purchaseReceiptImageUrl, setPurchaseReceiptImageUrl] = useState('');
  const [purchaseReceiptNumber, setPurchaseReceiptNumber] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [uploadingReceipt, setUploadingReceipt] = useState(false);

  const [isTaxExempt, setIsTaxExempt] = useState(isWarungSembako);
  const [isLuxuryGoods, setIsLuxuryGoods] = useState(false);
  const [isAvailable, setIsAvailable] = useState(true);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [bomRows, setBomRows] = useState<RecipeTemplateIngredient[]>([]);
  const [customValues, setCustomValues] = useState<Record<string, string | boolean>>({});
  const [localError, setLocalError] = useState<string | null>(null);

  // Initialize form whenever modal opens
  useEffect(() => {
    if (!open) {
      lookupAbortRef.current?.abort();
      return;
    }
    setLocalError(null);
    setBarcodeLookupStatus('IDLE');
    setBarcodeLookupMessage(null);
    setDuplicateProduct(null);
    setMasterSearchQuery('');
    setMasterSearchHits([]);
    setMasterSearchEmpty(false);

    if (editingProduct) {
      setItemType(editingProduct.itemType);
      setName(editingProduct.name);
      setIsNameAutoSynced(false);
      setDescription(editingProduct.description);
      setCategoryId(editingProduct.categoryId ?? '');
      setProductType(editingProduct.productType ?? '');
      setBrand(editingProduct.brand ?? '');
      setVariant(editingProduct.variant ?? '');
      setSizeLabel(editingProduct.sizeLabel ?? '');
      setSku(editingProduct.sku);
      setHasBarcode(Boolean(editingProduct.barcodeQr?.trim()));
      setBarcodeQr(editingProduct.barcodeQr);
      setUnit(editingProduct.unit);
      const existingTiers = (activeWorkspace.priceTiers ?? [])
        .filter((t) => t.productId === editingProduct.id)
        .sort((a, b) => Number(a.minQty) - Number(b.minQty));
      const firstTier = existingTiers[0] ?? null;
      setEnableWholesale(Boolean(firstTier));
      setWholesaleMinQty(
        firstTier ? new Decimal(firstTier.minQty || '0').toFixed(0) : ''
      );
      setWholesaleUnitPrice(
        firstTier ? new Decimal(firstTier.tierPrice || '0').toFixed(0) : ''
      );
      setSellingPrice(new Decimal(editingProduct.sellingPrice || '0').toFixed(0));
      setCostPriceAvg(new Decimal(editingProduct.costPriceAvg || '0').toFixed(0));
      setStockQty(new Decimal(editingProduct.stockQty || '0').toFixed(2));
      setMinStockAlert(new Decimal(editingProduct.minStockAlert || '5').toFixed(2));
      setImageUrl(editingProduct.imageUrl ?? '');
      setPurchaseReceiptImageUrl(editingProduct.purchaseReceiptImageUrl ?? '');
      setPurchaseReceiptNumber(editingProduct.purchaseReceiptNumber ?? '');
      setSupplierName(editingProduct.supplierName ?? '');
      setIsTaxExempt(editingProduct.isTaxExempt);
      setIsLuxuryGoods(editingProduct.isLuxuryGoods);
      setIsAvailable(editingProduct.isAvailable);
      setSelectedTemplateId(editingProduct.recipeTemplateId ?? '');

      const existingRecipes = activeWorkspace.recipes
        .filter((r) => r.menuProductId === editingProduct.id)
        .map((r) => ({
          ingredientProductId: r.ingredientProductId,
          quantityRequired: new Decimal(r.quantityRequired).toString(),
        }));
      setBomRows(existingRecipes);

      const attrs: Record<string, string | boolean> = {};
      for (const [k, v] of Object.entries(editingProduct.customAttributes || {})) {
        attrs[k] = typeof v === 'boolean' ? v : String(v);
      }
      setCustomValues(attrs);
    } else if (preselectedTemplate) {
      const m = calculateRecipeFormulationMetrics(
        preselectedTemplate.ingredients,
        activeWorkspace.products,
        preselectedTemplate.yieldPortions
      );
      setItemType('MENU_ITEM');
      setName(preselectedTemplate.name.replace(/^Resep\s+/i, ''));
      setIsNameAutoSynced(false);
      setDescription(preselectedTemplate.description);
      setCategoryId(activeWorkspace.categories[0]?.id ?? '');
      setProductType('');
      setBrand('');
      setVariant('');
      setSizeLabel('');
      setSku('');
      setBarcodeQr('');
      setUnit('porsi');
      setEnableWholesale(false);
      setWholesaleMinQty('');
      setWholesaleUnitPrice('');
      const suggested = new Decimal(m.unitCost).times(2.2).div(1000).ceil().times(1000);
      setSellingPrice(suggested.gt(0) ? suggested.toFixed(0) : '');
      setCostPriceAvg(new Decimal(m.unitCost).toFixed(0));
      setStockQty('0');
      setMinStockAlert('0');
      setImageUrl('');
      setPurchaseReceiptImageUrl('');
      setPurchaseReceiptNumber('');
      setSupplierName('');
      setIsTaxExempt(false);
      setIsLuxuryGoods(false);
      setIsAvailable(true);
      setSelectedTemplateId(preselectedTemplate.id);
      setBomRows(
        preselectedTemplate.ingredients.map((i) => ({
          ingredientProductId: i.ingredientProductId,
          quantityRequired: i.quantityRequired,
        }))
      );
      setCustomValues({});
    } else {
      const defType = verticalCaps.defaultSellableItemType;
      setItemType(defType);
      setName('');
      setIsNameAutoSynced(true);
      setDescription('');
      setCategoryId(activeWorkspace.categories[0]?.id ?? '');
      setProductType('');
      setBrand('');
      setVariant('');
      setSizeLabel('');
      setSku('');
      setHasBarcode(true);
      setBarcodeQr('');
      setUnit(
        defType === 'MENU_ITEM'
          ? 'porsi'
          : defType === 'SERVICE_FREELANCE'
          ? 'proyek'
          : taxonomy.units[0] ?? 'pcs'
      );
      setEnableWholesale(false);
      setWholesaleMinQty('');
      setWholesaleUnitPrice('');
      setSellingPrice('');
      setCostPriceAvg('');
      setStockQty('25');
      setMinStockAlert('5');
      setImageUrl('');
      setPurchaseReceiptImageUrl('');
      setPurchaseReceiptNumber('');
      setSupplierName('');
      setIsTaxExempt(isWarungSembako);
      setIsLuxuryGoods(false);
      setIsAvailable(true);
      setSelectedTemplateId('');
      setBomRows([]);
      setCustomValues({});
    }
  }, [
    open,
    editingProduct,
    preselectedTemplate,
    activeWorkspace.categories,
    activeWorkspace.recipes,
    activeWorkspace.products,
    activeWorkspace.priceTiers,
    isWarungSembako,
    taxonomy.units,
    verticalCaps.defaultSellableItemType,
  ]);

  const bomMetrics = useMemo(() => {
    if (itemType !== 'MENU_ITEM' || bomRows.length === 0) return null;
    const validRows = bomRows.filter(
      (r) => r.ingredientProductId && new Decimal(r.quantityRequired || '0').gt(0)
    );
    if (validRows.length === 0) return null;
    return calculateRecipeFormulationMetrics(validRows, activeWorkspace.products, 1);
  }, [itemType, bomRows, activeWorkspace.products]);

  const suggestedName = useMemo(
    () => buildSuggestedProductName({ productType, brand, variant, sizeLabel }),
    [productType, brand, variant, sizeLabel]
  );

  // Live auto-fill Nama Produk from selected Merek, Varian & Ukuran while user hasn't manually renamed it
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

  const handleManualNameChange = (nextVal: string) => {
    setName(nextVal);
    setIsNameAutoSynced(shouldKeepNameAutoSyncAfterManualEdit(nextVal, suggestedName));
  };

  const handleApplySuggestedName = () => {
    if (!suggestedName) return;
    setName(suggestedName);
    setIsNameAutoSynced(true);
  };

  // Cascading / Nesting taxonomy derivation: Kategori -> Jenis -> Merek -> Varian -> Ukuran -> Satuan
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

  const allowedMeasurementUnits = useMemo(
    () =>
      getAllowedMeasurementUnitsForSelection({
        taxonomy,
        categoryId: categoryId || null,
        productTypeId: selectedTypeObj?.id ?? null,
        productTypeName: productType || null,
      }),
    [taxonomy, categoryId, selectedTypeObj, productType]
  );

  useEffect(() => {
    if (allowedMeasurementUnits.length > 0 && !allowedMeasurementUnits.includes(customSizeUnit)) {
      setCustomSizeUnit(allowedMeasurementUnits[0]);
    }
  }, [allowedMeasurementUnits, customSizeUnit]);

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
    return base;
  }, [cascadingUnitItems, unit]);

  const handleCategoryChange = (nextCategoryId: string) => {
    setCategoryId(nextCategoryId);
    const nextTypes = getProductTypesForCategory(taxonomy, nextCategoryId || null);
    const matchedType = nextTypes.find(
      (t) => t.name.trim().toLowerCase() === productType.trim().toLowerCase()
    );
    if (!matchedType) {
      setProductType('');
      setBrand('');
      setVariant('');
      setSizeLabel('');
    } else {
      const nextBrands = getBrandsForSelection(
        taxonomy,
        nextCategoryId || null,
        matchedType.id
      );
      if (!nextBrands.some((b) => b.name.trim().toLowerCase() === brand.trim().toLowerCase())) {
        setBrand('');
      }
    }
    const nextUnits = getUnitsForSelection(
      taxonomy,
      nextCategoryId || null,
      matchedType?.id ?? null
    );
    if (nextUnits.length > 0 && itemType === 'RETAIL_GOODS') {
      setUnit(nextUnits[0].name);
    }
  };

  const handleProductTypeChange = (nextTypeName: string) => {
    setProductType(nextTypeName);
    const matched = cascadingTypeItems.find(
      (t) => t.name.trim().toLowerCase() === nextTypeName.trim().toLowerCase()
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
    if (!nextTypeName) {
      setVariant('');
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
    const sizeStillValid = nextSizes.some(
      (s) => s.label.trim().toLowerCase() === sizeLabel.trim().toLowerCase()
    );
    if (!nextTypeName) {
      setSizeLabel('');
    } else if (matched && nextSizes.length > 0 && (!sizeLabel || !sizeStillValid)) {
      setSizeLabel(nextSizes[0].label);
    } else if (!sizeStillValid) {
      setSizeLabel('');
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
    const nextAllowedMu = getAllowedMeasurementUnitsForSelection({
      taxonomy,
      categoryId: categoryId || null,
      productTypeId: matched?.id ?? null,
      productTypeName: nextTypeName || null,
    });
    if (nextAllowedMu.length > 0 && !nextAllowedMu.includes(customSizeUnit)) {
      setCustomSizeUnit(nextAllowedMu[0]);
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

  const applyCustomWeightSize = () => {
    const cleanAmt = customSizeAmount.trim();
    if (!cleanAmt) return;
    setSizeLabel(`${cleanAmt} ${customSizeUnit}`);
    setCustomSizeAmount('');
  };

  const handleItemTypeChange = (nextType: ItemType) => {
    setItemType(nextType);
    if (nextType === 'MENU_ITEM') {
      setUnit('porsi');
      setIsTaxExempt(false);
    } else if (nextType === 'RETAIL_GOODS') {
      setUnit(taxonomy.units[0] ?? 'pcs');
      setSelectedTemplateId('');
      setBomRows([]);
    } else if (nextType === 'SERVICE_FREELANCE') {
      setUnit('proyek');
      setSelectedTemplateId('');
      setBomRows([]);
    }
  };

  const handleSelectBomTemplate = (tplId: string) => {
    setSelectedTemplateId(tplId);
    const tpl = recipeTemplates.find((t) => t.id === tplId);
    if (!tpl) {
      setBomRows([]);
      return;
    }
    setBomRows(
      tpl.ingredients.map((i) => ({
        ingredientProductId: i.ingredientProductId,
        quantityRequired: i.quantityRequired,
      }))
    );
    const m = calculateRecipeFormulationMetrics(
      tpl.ingredients,
      activeWorkspace.products,
      tpl.yieldPortions
    );
    setCostPriceAvg(new Decimal(m.unitCost).toFixed(0));
  };

  const addBomRow = () => {
    if (rawMaterials.length === 0) return;
    setSelectedTemplateId('');
    setBomRows((prev) => [
      ...prev,
      { ingredientProductId: rawMaterials[0].id, quantityRequired: '0.05' },
    ]);
  };

  const updateBomRow = (index: number, patch: Partial<RecipeTemplateIngredient>) => {
    setSelectedTemplateId('');
    setBomRows((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  };

  const removeBomRow = (index: number) => {
    setSelectedTemplateId('');
    setBomRows((prev) => prev.filter((_, i) => i !== index));
  };

  const handleUploadProductImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    setLocalError(null);
    try {
      const uploaded = await uploadImageWithS3Fallback(file, {
        tenantId: activeWorkspace.tenant.id,
        folder: 'products',
        authToken: session.token,
        maxDim: 640,
      });
      setImageUrl(uploaded.url);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Gagal memproses file gambar.');
    } finally {
      setUploadingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleUploadReceiptImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingReceipt(true);
    setLocalError(null);
    try {
      const uploaded = await uploadImageWithS3Fallback(file, {
        tenantId: activeWorkspace.tenant.id,
        folder: 'receipts',
        authToken: session.token,
        maxDim: 800,
      });
      setPurchaseReceiptImageUrl(uploaded.url);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Gagal memproses foto bukti pembelian.');
    } finally {
      setUploadingReceipt(false);
      if (receiptFileInputRef.current) receiptFileInputRef.current.value = '';
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isScanOrLookupLocked) return;
    setLocalError(null);

    const effectiveName = name.trim() || suggestedName;
    if (!effectiveName) {
      setLocalError('Nama produk / item wajib diisi (atau pilih Jenis + Merek + Varian + Ukuran).');
      return;
    }
    const sellDec = new Decimal(sellingPrice || '0');
    if (sellDec.lte(0)) {
      setLocalError('Harga jual harus lebih besar dari Rp0.');
      return;
    }

    const validBomRows =
      itemType === 'MENU_ITEM'
        ? bomRows.filter(
            (r) => r.ingredientProductId && new Decimal(r.quantityRequired || '0').gt(0)
          )
        : [];

    const effectiveCost =
      itemType === 'MENU_ITEM' && bomMetrics
        ? bomMetrics.unitCost
        : new Decimal(costPriceAvg || '0').toFixed(4);

    // Wholesale guardrails when Eceran & Grosir is active
    const useWholesale = itemType === 'RETAIL_GOODS' && enableWholesale;
    const hasQtyWholesale =
      useWholesale && Number(wholesaleMinQty) >= 2 && Number(wholesaleUnitPrice) > 0;
    if (hasQtyWholesale) {
      const evalUnit = evaluateWholesalePrice({
        costPrice: effectiveCost,
        retailPrice: sellDec.toString(),
        wholesalePrice: wholesaleUnitPrice,
      });
      if (evalUnit.status === 'BELOW_OR_EQUAL_COST' || evalUnit.status === 'ABOVE_OR_EQUAL_RETAIL') {
        setLocalError(evalUnit.message);
        return;
      }
    }

    const cleanAttrs: Record<string, string | number | boolean> = {};
    for (const [k, v] of Object.entries(customValues)) {
      cleanAttrs[k] = v;
    }

    const payload: Omit<Product, 'id' | 'tenantId' | 'createdAt'> = {
      categoryId: categoryId || null,
      productType: productType.trim() || undefined,
      brand: brand.trim() || undefined,
      variant: variant.trim() || undefined,
      sizeLabel: sizeLabel.trim() || undefined,
      sku: sku.trim() || `SKU-${Date.now().toString().slice(-4)}`,
      barcodeQr: isRetailType && !hasBarcode ? '' : barcodeQr.trim(),
      name: effectiveName,
      description:
        description.trim() ||
        (itemType === 'MENU_ITEM'
          ? 'Menu siap saji.'
          : itemType === 'SERVICE_FREELANCE'
          ? 'Layanan profesional.'
          : [productType, brand, variant, sizeLabel].filter(Boolean).join(' · ') || 'Barang dagangan ritel.'),
      // Warung Sembako omits product photo and stores purchase receipt proof instead
      imageUrl: isWarungSembako ? undefined : imageUrl.trim() || undefined,
      purchaseReceiptImageUrl: purchaseReceiptImageUrl.trim() || undefined,
      purchaseReceiptNumber: purchaseReceiptNumber.trim() || undefined,
      supplierName: supplierName.trim() || undefined,
      itemType,
      unit: unit.trim() || (itemType === 'MENU_ITEM' ? 'porsi' : 'pcs'),
      secondaryUnit: undefined,
      secondaryUnitRatio: undefined,
      secondaryUnitSellingPrice: undefined,
      sellingPrice: sellDec.toFixed(4),
      costPriceAvg: effectiveCost,
      stockQty:
        itemType === 'RETAIL_GOODS'
          ? new Decimal(stockQty || '0').toFixed(4)
          : '0.0000',
      minStockAlert:
        itemType === 'RETAIL_GOODS'
          ? new Decimal(minStockAlert || '5').toFixed(4)
          : '0.0000',
      isLuxuryGoods,
      isTaxExempt,
      isAvailable,
      recipeTemplateId: itemType === 'MENU_ITEM' ? selectedTemplateId || null : null,
      customAttributes: cleanAttrs,
    };

    try {
      let targetId: string;
      if (editingProduct) {
        updateProduct(editingProduct.id, payload);
        targetId = editingProduct.id;
      } else {
        const created = addProduct(payload);
        targetId = created.id;
      }

      if (itemType === 'RETAIL_GOODS') {
        if (hasQtyWholesale) {
          const minQtyInt = Math.floor(Number(wholesaleMinQty));
          replaceProductPriceTiers(targetId, [
            {
              label: `Grosir >= ${minQtyInt}`,
              minQty: String(minQtyInt),
              tierPrice: wholesaleUnitPrice,
            },
          ]);
        } else {
          // Clear any old wholesale tiers when switched to Eceran Saja or qty tier cleared
          replaceProductPriceTiers(targetId, []);
        }
      }

      if (itemType === 'RETAIL_GOODS' && hasBarcode && barcodeQr.trim().length >= 6) {
        const selectedCategoryName =
          activeWorkspace.categories.find((c) => c.id === payload.categoryId)?.name ?? '';
        saveLearnedBarcodeMapping({
          barcode: payload.barcodeQr,
          name: payload.name,
          categoryName: selectedCategoryName,
          productType: payload.productType,
          brand: payload.brand,
          variant: payload.variant,
          sizeLabel: payload.sizeLabel,
          unit: payload.unit,
          isTaxExempt: payload.isTaxExempt,
          authToken: session.token,
        });
      }

      if (itemType === 'MENU_ITEM' && validBomRows.length > 0) {
        const res = saveProductRecipes(
          targetId,
          validBomRows.map((row) => ({
            ingredientProductId: row.ingredientProductId,
            quantityRequired: new Decimal(row.quantityRequired).toFixed(4),
          }))
        );
        onNotify(
          `"${payload.name}" tersimpan dengan Resep BOM (${validBomRows.length} bahan, HPP ${formatRupiah(res.unitCost)}).`
        );
      } else {
        onNotify(
          editingProduct
            ? `Item "${payload.name}" berhasil diperbarui.`
            : `Item "${payload.name}" berhasil ditambahkan ke katalog.`
        );
      }
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menyimpan item.';
      setLocalError(msg);
      onError(msg);
    }
  };

  const isMenuType = itemType === 'MENU_ITEM';
  const isRetailType = itemType === 'RETAIL_GOODS';

  return (
    <ModalShell
      open={open}
      onClose={handleSafeClose}
      headerId="add-item-modal-header"
      title={
        editingProduct
          ? `Edit Item: ${editingProduct.name}`
          : isWarungSembako
          ? 'Tambah Barang Sembako Baru'
          : 'Tambah Item Katalog Baru'
      }
      subtitle={
        isWarungSembako
          ? 'Pilih kategori, jenis, merek, varian, ukuran & satuan dari master. Unggah bukti nota pembelian bila ada.'
          : 'Kolom formulir otomatis menyesuaikan jenis item (Menu BOM vs Barang Ritel/Stok).'
      }
      testId="add-item-modal"
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="px-6 py-5 space-y-5">
        {localError && (
          <div
            role="alert"
            className="px-3.5 py-2.5 text-xs font-medium text-rose-800 bg-rose-50 border border-rose-200 rounded-lg"
          >
            {localError}
          </div>
        )}

        {isScanOrLookupLocked && (
          <div
            data-testid="modal-scan-lock-banner"
            className="flex items-center gap-2 px-3.5 py-2.5 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-200 rounded-lg"
          >
            <Loader2 className="w-4 h-4 animate-spin text-amber-700 shrink-0" strokeWidth={1.75} />
            <span>
              {barcodeScannerOpen
                ? 'Kamera pemindai barcode sedang aktif. Tombol dan form dikunci sementara hingga pemindaian selesai.'
                : 'Sedang mencari data produk di Database Katalog Pusat. Tombol dan form dikunci sementara agar tidak terjadi kesalahan input.'}
            </span>
          </div>
        )}

        {/* Quick Factory Barcode Auto-Fill Strip (for adding retail/sembako items fast) */}
        {isRetailType && !editingProduct && (
          <div
            data-testid="modal-barcode-autofill-bar"
            className="p-3.5 bg-stone-50 border border-stone-200 rounded-xl space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ScanBarcode className="w-4 h-4 text-emerald-700 shrink-0" strokeWidth={1.75} />
                <span className="text-xs font-semibold text-stone-900">
                  Scan / Cek Barcode Pabrik (Isi Otomatis)
                </span>
              </div>
              <span className="text-[11px] text-stone-500">
                Nama, Kategori, Jenis, Merek, Varian &amp; Ukuran terisi otomatis bila tersedia
              </span>
            </div>

            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
              <input
                type="text"
                data-testid="quick-barcode-lookup-input"
                aria-label="Scan atau ketik kode barcode produk"
                disabled={isScanOrLookupLocked}
                value={barcodeQr}
                onChange={(e) => setBarcodeQr(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void runBarcodeAutofill(barcodeQr);
                  }
                }}
                placeholder="Scan pakai scanner / kamera, atau ketik 899..."
                className="flex-1 min-w-[180px] px-3 py-2 text-xs font-mono tabular-nums bg-white border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600 disabled:bg-stone-100 disabled:opacity-60"
              />
              <button
                type="button"
                data-testid="quick-barcode-lookup-btn"
                disabled={isScanOrLookupLocked || !barcodeQr.trim()}
                onClick={() => void runBarcodeAutofill(barcodeQr)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-stone-800 bg-white hover:bg-stone-100 disabled:opacity-50 border border-stone-300 rounded-lg shrink-0"
              >
                {barcodeLookupStatus === 'LOADING' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-700" strokeWidth={1.75} />
                ) : (
                  <Search className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
                )}
                <span>Cek Barcode</span>
              </button>
              <button
                type="button"
                data-testid="quick-barcode-scan-camera-btn"
                disabled={isScanOrLookupLocked}
                onClick={() => setBarcodeScannerOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-lg shrink-0"
              >
                <Camera className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Scan Kamera</span>
              </button>
            </div>

            {barcodeLookupStatus === 'FOUND' && barcodeLookupMessage && (
              <div
                data-testid="barcode-autofill-success-banner"
                className="flex items-start gap-2 px-3 py-2 rounded-lg border border-emerald-200 bg-emerald-50 text-xs text-emerald-900"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" strokeWidth={1.75} />
                <span>{barcodeLookupMessage}</span>
              </div>
            )}

            {barcodeLookupStatus === 'DUPLICATE' && barcodeLookupMessage && (
              <div
                data-testid="barcode-autofill-duplicate-banner"
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border border-amber-300 bg-amber-50 text-xs text-amber-950"
              >
                <div className="flex items-start gap-2 min-w-0">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" strokeWidth={1.75} />
                  <span>{barcodeLookupMessage}</span>
                </div>
                {duplicateProduct && onSwitchToEditProduct && (
                  <button
                    type="button"
                    data-testid="barcode-switch-to-edit-btn"
                    disabled={isScanOrLookupLocked}
                    onClick={() => onSwitchToEditProduct(duplicateProduct)}
                    className="px-2.5 py-1 text-[11px] font-semibold text-amber-950 bg-white hover:bg-amber-100 disabled:opacity-50 border border-amber-300 rounded-md shrink-0"
                  >
                    Edit Barang Ini
                  </button>
                )}
              </div>
            )}

            {barcodeLookupStatus === 'NOT_FOUND' && barcodeLookupMessage && (
              <div
                data-testid="barcode-autofill-notfound-banner"
                className="px-3 py-2 rounded-lg border border-stone-200 bg-white text-[11px] text-stone-600"
              >
                {barcodeLookupMessage}
              </div>
            )}

            {/* DB-First Master Catalog Name Search */}
            <div className="pt-2 border-t border-stone-200/80 space-y-2">
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                <input
                  type="text"
                  data-testid="modal-master-catalog-search-input"
                  aria-label="Cari nama barang di Database Katalog Pusat"
                  disabled={isScanOrLookupLocked}
                  value={masterSearchQuery}
                  onChange={(e) => setMasterSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void runMasterCatalogNameSearch(masterSearchQuery);
                    }
                  }}
                  placeholder="Atau cari nama barang / bahan baku / bumbu di Katalog Pusat..."
                  className="flex-1 min-w-[200px] px-3 py-1.5 text-xs bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600 disabled:bg-stone-100 disabled:opacity-60"
                />
                <button
                  type="button"
                  data-testid="modal-master-catalog-search-btn"
                  disabled={isScanOrLookupLocked || !masterSearchQuery.trim()}
                  onClick={() => void runMasterCatalogNameSearch(masterSearchQuery)}
                  className="px-3 py-1.5 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 border border-emerald-200 rounded-lg shrink-0"
                >
                  {masterSearchBusy ? 'Mencari...' : 'Cari di Database'}
                </button>
              </div>
              {masterSearchHits.length > 0 && (
                <div
                  data-testid="modal-master-catalog-search-results"
                  className="max-h-40 overflow-y-auto bg-white border border-stone-200 rounded-lg divide-y divide-stone-100"
                >
                  {masterSearchHits.map((hit) => (
                    <button
                      key={hit.id}
                      type="button"
                      disabled={isScanOrLookupLocked}
                      onClick={() => applyMasterCatalogHitToForm(hit)}
                      className="w-full px-3 py-2 text-left hover:bg-emerald-50 disabled:opacity-50 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-stone-900 truncate">{hit.name}</p>
                        <p className="text-[11px] text-stone-500 truncate">
                          {hit.categoryName} · {hit.unit} · {hit.barcode}
                        </p>
                      </div>
                      <span className="text-[11px] font-semibold text-emerald-700 shrink-0">
                        Pakai Data Ini
                      </span>
                    </button>
                  ))}
                </div>
              )}
              {masterSearchEmpty && (
                <p className="text-[11px] text-stone-500 px-1">
                  Produk belum ditemukan di Database Pusat. Silakan lengkapi formulir di bawah secara manual.
                </p>
              )}
            </div>
          </div>
        )}

        {/* Row 1: Item Type & Category */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="cat-item-type" className="block text-xs font-semibold text-slate-700 mb-1">
              Jenis Produk / Layanan *
            </label>
            <select
              id="cat-item-type"
              disabled={isScanOrLookupLocked}
              value={itemType}
              onChange={(e) => handleItemTypeChange(e.target.value as ItemType)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600 disabled:bg-stone-100 disabled:opacity-60"
            >
              {verticalCaps.supportsRawMaterialsAndBom && (
                <option value="MENU_ITEM">Menu Masakan / Racikan (Potong Bahan)</option>
              )}
              <option value="RETAIL_GOODS">Barang Stok / Eceran</option>
              {verticalCaps.vertical === 'FREELANCE' && (
                <option value="SERVICE_FREELANCE">Paket Jasa / Layanan</option>
              )}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label htmlFor="cat-category" className="block text-xs font-semibold text-slate-700">
                Kategori *
              </label>
              {onGoToCategoriesTab && (
                <button
                  type="button"
                  disabled={isScanOrLookupLocked}
                  onClick={() => {
                    onClose();
                    onGoToCategoriesTab();
                  }}
                  className="text-[11px] font-semibold text-emerald-700 hover:underline disabled:opacity-50"
                >
                  Atur Master →
                </button>
              )}
            </div>
            <select
              id="cat-category"
              data-testid="select-category"
              disabled={isScanOrLookupLocked}
              value={categoryId}
              onChange={(e) => handleCategoryChange(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600 disabled:bg-stone-100 disabled:opacity-60"
            >
              <option value="">-- Pilih Kategori --</option>
              {activeWorkspace.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Structured Cascading Classification (Kategori -> Jenis -> Merek -> Varian -> Ukuran/Berat -> Satuan) */}
        <div
          data-testid="modal-taxonomy-selectors"
          className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-slate-800">
                Spesifikasi Bertingkat (Kategori → Jenis → Merek → Varian → Ukuran/Berat → Satuan)
              </p>
              <p className="text-[11px] text-slate-500">
                Pilihan otomatis tersaring sesuai Kategori, dan Nama Produk langsung terisi otomatis dari Merek + Varian + Ukuran (tetap bisa diubah manual).
              </p>
            </div>
            {suggestedName && name.trim() !== suggestedName && (
              <button
                type="button"
                disabled={isScanOrLookupLocked}
                onClick={handleApplySuggestedName}
                data-testid="compose-suggested-name-btn"
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 border border-emerald-200 rounded-md"
              >
                <Sparkles className="w-3 h-3" strokeWidth={1.75} />
                <span>Ikuti Pilihan: &ldquo;{suggestedName}&rdquo;</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label htmlFor="cat-product-type" className="block text-[11px] font-semibold text-slate-700 mb-1">
                1. Jenis ({typeOptions.length})
              </label>
              <select
                id="cat-product-type"
                data-testid="select-product-type"
                disabled={isScanOrLookupLocked}
                value={productType}
                onChange={(e) => handleProductTypeChange(e.target.value)}
                className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600 disabled:bg-stone-100 disabled:opacity-60"
              >
                <option value="">
                  {typeOptions.length > 0 ? '-- Pilih Jenis --' : '-- Belum ada jenis di kategori ini --'}
                </option>
                {typeOptions.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="cat-brand" className="block text-[11px] font-semibold text-slate-700 mb-1">
                2. Merek ({brandOptions.length})
              </label>
              <select
                id="cat-brand"
                data-testid="select-brand"
                disabled={isScanOrLookupLocked}
                value={brand}
                onChange={(e) => handleBrandChange(e.target.value)}
                className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600 disabled:bg-stone-100 disabled:opacity-60"
              >
                <option value="">
                  {brandOptions.length > 0 ? '-- Tanpa Merek / Pilih Merek --' : '-- Tanpa Merek --'}
                </option>
                {brandOptions.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="cat-variant" className="block text-[11px] font-semibold text-slate-700 mb-1">
                3. Varian ({variantOptions.length})
              </label>
              <select
                id="cat-variant"
                data-testid="select-variant"
                disabled={isScanOrLookupLocked}
                value={variant}
                onChange={(e) => setVariant(e.target.value)}
                className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600 disabled:bg-stone-100 disabled:opacity-60"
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
              <label htmlFor="cat-size" className="block text-[11px] font-semibold text-slate-700 mb-1">
                4. Ukuran / Berat
              </label>
              <select
                id="cat-size"
                data-testid="select-size"
                disabled={isScanOrLookupLocked}
                value={sizeLabel}
                onChange={(e) => setSizeLabel(e.target.value)}
                className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600 disabled:bg-stone-100 disabled:opacity-60"
              >
                <option value="">-- Pilih Ukuran --</option>
                {sizeOptions.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="cat-unit" className="block text-[11px] font-semibold text-slate-700 mb-1">
                5. Satuan Jual *
              </label>
              <select
                id="cat-unit"
                data-testid="select-unit"
                disabled={isScanOrLookupLocked}
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600 disabled:bg-stone-100 disabled:opacity-60"
              >
                {unitOptions.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Inline quick custom variant & custom weight/volume composers */}
          <div className="pt-2 border-t border-slate-200/80 grid grid-cols-1 lg:grid-cols-2 gap-2.5 items-center">
            <div className="flex flex-wrap items-center gap-2">
              <label
                htmlFor="cat-custom-variant"
                className="text-[11px] font-medium text-slate-600 shrink-0"
              >
                Ketik varian baru:
              </label>
              <input
                id="cat-custom-variant"
                data-testid="input-custom-variant"
                type="text"
                disabled={isScanOrLookupLocked}
                value={variant}
                onChange={(e) => setVariant(e.target.value)}
                placeholder="Mis. Coffee Candy, Rendang, Jasmine..."
                className="flex-1 min-w-[160px] px-2.5 py-1 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:border-emerald-600 disabled:bg-stone-100 disabled:opacity-60"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-medium text-slate-600">
                Ukuran cepat:
              </span>
              <input
                type="number"
                step="any"
                min="0"
                disabled={isScanOrLookupLocked}
                value={customSizeAmount}
                onChange={(e) => setCustomSizeAmount(e.target.value)}
                placeholder="Mis. 500"
                aria-label="Angka ukuran berat atau volume"
                className="w-24 px-2.5 py-1 text-xs font-mono bg-white border border-slate-200 rounded-md focus:outline-none focus:border-emerald-600 disabled:bg-stone-100 disabled:opacity-60"
              />
              <select
                disabled={isScanOrLookupLocked}
                value={customSizeUnit}
                onChange={(e) => setCustomSizeUnit(e.target.value)}
                aria-label="Satuan berat atau volume"
                data-testid="select-custom-size-unit"
                className="px-2 py-1 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:border-emerald-600 disabled:bg-stone-100 disabled:opacity-60"
              >
                {allowedMeasurementUnits.map((mu) => (
                  <option key={mu} value={mu}>
                    {mu}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={applyCustomWeightSize}
                disabled={isScanOrLookupLocked || !customSizeAmount.trim()}
                className="px-2.5 py-1 text-[11px] font-semibold text-slate-800 bg-white hover:bg-slate-100 disabled:opacity-50 border border-slate-300 rounded-md"
              >
                Pakai Ukuran
              </button>
              {sizeLabel && (
                <span className="text-[11px] font-mono text-emerald-700 font-semibold">
                  {sizeLabel}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Row 2: Name & Description */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label htmlFor="cat-prod-name" className="block text-xs font-semibold text-slate-700">
                Nama Produk / Barang *
              </label>
              {isNameAutoSynced && name.trim().length > 0 && suggestedName && (
                <span
                  data-testid="product-name-autosync-badge"
                  className="text-[11px] font-medium text-emerald-700"
                >
                  Terisi otomatis · bisa diubah
                </span>
              )}
            </div>
            <input
              id="cat-prod-name"
              data-testid="cat-prod-name-input"
              type="text"
              required
              disabled={isScanOrLookupLocked}
              value={name}
              onChange={(e) => handleManualNameChange(e.target.value)}
              placeholder={
                suggestedName ||
                (isRetailType
                  ? 'Mis. Kopiko Coffee Candy 5 gram'
                  : isMenuType
                  ? 'Mis. Es Matcha Susu Spesial'
                  : 'Mis. Paket Desain Logo UMKM')
              }
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600 disabled:bg-stone-100 disabled:opacity-60"
            />
          </div>

          <div>
            <label htmlFor="cat-prod-desc" className="block text-xs font-semibold text-slate-700 mb-1">
              Deskripsi Singkat
            </label>
            <input
              id="cat-prod-desc"
              type="text"
              disabled={isScanOrLookupLocked}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Keterangan singkat yang tampil di kasir..."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600 disabled:bg-stone-100 disabled:opacity-60"
            />
          </div>
        </div>

        {/* DYNAMIC SECTION A: MENU_ITEM -> Recipe / BOM Inputs */}
        {isMenuType && (
          <div
            data-testid="modal-bom-section"
            className="p-4 bg-emerald-50/70 border border-emerald-200 rounded-xl space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <FlaskConical className="w-4 h-4 text-emerald-700" />
                <h3 className="text-xs font-bold text-emerald-950">
                  Resep / Komposisi Bahan Baku (BOM)
                </h3>
              </div>
              <div className="flex items-center gap-2">
                {onGoToBomTab && (
                  <button
                    type="button"
                    disabled={isScanOrLookupLocked}
                    onClick={() => {
                      onClose();
                      onGoToBomTab();
                    }}
                    className="text-[11px] font-semibold text-emerald-800 hover:underline disabled:opacity-50"
                  >
                    Kelola Pustaka Resep →
                  </button>
                )}
              </div>
            </div>

            <div>
              <label htmlFor="prod-bom-template" className="block text-[11px] font-medium text-emerald-900 mb-1">
                Pilih dari Formulasi Resep Tersimpan (Opsional)
              </label>
              <select
                id="prod-bom-template"
                disabled={isScanOrLookupLocked}
                value={selectedTemplateId}
                onChange={(e) => handleSelectBomTemplate(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-emerald-300 rounded-lg focus:outline-none focus:border-emerald-600 disabled:bg-stone-100 disabled:opacity-60"
              >
                <option value="">-- Racik bahan langsung di bawah atau HPP manual --</option>
                {recipeTemplates.map((tpl) => {
                  const m = calculateRecipeFormulationMetrics(
                    tpl.ingredients,
                    activeWorkspace.products,
                    tpl.yieldPortions
                  );
                  return (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.name} · HPP {formatRupiah(m.unitCost)} · Sisa {m.maxCraftablePortions} porsi
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-emerald-900">
                  Komposisi Bahan Mentah per 1 Porsi
                </span>
                <button
                  type="button"
                  disabled={isScanOrLookupLocked || rawMaterials.length === 0}
                  onClick={addBomRow}
                  data-testid="modal-add-bom-ingredient-btn"
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-900 bg-white hover:bg-emerald-100 border border-emerald-300 rounded-md disabled:opacity-50"
                >
                  <Plus className="w-3 h-3" />
                  <span>Tambah Bahan</span>
                </button>
              </div>

              {bomRows.length > 0 ? (
                <div className="space-y-2">
                  {bomRows.map((row, idx) => {
                    const raw = rawMaterials.find((r) => r.id === row.ingredientProductId);
                    return (
                      <div key={`${row.ingredientProductId}-${idx}`} className="flex items-center gap-2">
                        <select
                          aria-label={`Bahan baku baris ${idx + 1}`}
                          disabled={isScanOrLookupLocked}
                          value={row.ingredientProductId}
                          onChange={(e) =>
                            updateBomRow(idx, { ingredientProductId: e.target.value })
                          }
                          className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-emerald-200 rounded-lg disabled:bg-stone-100 disabled:opacity-60"
                        >
                          {rawMaterials.map((rm) => (
                            <option key={rm.id} value={rm.id}>
                              {rm.name} (Stok: {new Decimal(rm.stockQty).toFixed(2)} {rm.unit})
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          aria-label={`Takaran bahan baris ${idx + 1}`}
                          disabled={isScanOrLookupLocked}
                          value={row.quantityRequired}
                          onChange={(e) =>
                            updateBomRow(idx, { quantityRequired: e.target.value })
                          }
                          className="w-24 px-2.5 py-1.5 text-xs font-mono bg-white border border-emerald-200 rounded-lg disabled:bg-stone-100 disabled:opacity-60"
                        />
                        <span className="text-[11px] text-slate-600 w-10 truncate">
                          {raw?.unit || 'unit'}
                        </span>
                        <button
                          type="button"
                          disabled={isScanOrLookupLocked}
                          onClick={() => removeBomRow(idx)}
                          aria-label={`Hapus bahan baris ${idx + 1}`}
                          className="p-1.5 text-slate-400 hover:text-rose-600 disabled:opacity-50 rounded"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-[11px] text-emerald-800">
                  {rawMaterials.length === 0
                    ? 'Belum ada bahan mentah terdaftar. Tambahkan bahan di tab 1. Bahan Mentah terlebih dahulu.'
                    : 'Belum ada bahan dipilih. Klik "Tambah Bahan" atau pilih Formulasi Resep di atas.'}
                </p>
              )}

              {bomMetrics && (
                <div className="pt-2 border-t border-emerald-200/80 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-emerald-900">
                    HPP Otomatis dari BOM:{' '}
                    <strong className="font-mono">{formatRupiah(bomMetrics.unitCost)}</strong>
                  </span>
                  <span className="text-emerald-800 font-mono">
                    Sisa kapasitas produksi: <strong>{bomMetrics.maxCraftablePortions} porsi</strong>
                  </span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* DYNAMIC SECTION B: Unified Cost -> Single Selling Price & Margin (%) Panel */}
        <UnifiedPricingSection
          disabled={isScanOrLookupLocked}
          unit={unit}
          costPrice={bomMetrics ? new Decimal(bomMetrics.unitCost).toFixed(0) : costPriceAvg}
          onChangeCostPrice={setCostPriceAvg}
          sellingPrice={sellingPrice}
          onChangeSellingPrice={setSellingPrice}
          isRetailType={isRetailType}
          costLockedByBom={Boolean(bomMetrics)}
          costInputId="cat-cost"
          sellInputId="cat-price"
          planCode={activeWorkspace.tenant.subscriptionPlan}
          activeAddOns={activeWorkspace.tenant.activeAddOns}
          vertical={activeWorkspace.tenant.vertical}
          isPkp={activeWorkspace.tenant.isPkp}
          onUpgradePlan={() => {
            onClose();
            navigate('/subscription');
          }}
        />

        {/* RETAIL_GOODS ONLY: Mode Penjualan Eceran Saja vs Eceran & Grosir (Saran Harga Cerdas) */}
        {isRetailType && (
          <WholesalePricingSection
            disabled={isScanOrLookupLocked}
            unit={unit}
            costPrice={costPriceAvg}
            sellingPrice={sellingPrice}
            enableWholesale={enableWholesale}
            onChangeEnableWholesale={setEnableWholesale}
            wholesaleMinQty={wholesaleMinQty}
            onChangeWholesaleMinQty={setWholesaleMinQty}
            wholesaleUnitPrice={wholesaleUnitPrice}
            onChangeWholesaleUnitPrice={setWholesaleUnitPrice}
          />
        )}

        {/* RETAIL_GOODS ONLY: Stock Level, Min Alert, SKU & Barcode */}
        {isRetailType ? (
          <div
            data-testid="modal-retail-stock-section"
            className="p-4 bg-slate-50 border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
          >
            <div>
              <label htmlFor="cat-stock" className="block text-xs font-semibold text-slate-700 mb-1">
                Stok Awal ({unit || 'pcs'}) *
              </label>
              <input
                id="cat-stock"
                type="number"
                step="any"
                min="0"
                required
                disabled={isScanOrLookupLocked}
                value={stockQty}
                onChange={(e) => setStockQty(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg disabled:bg-stone-100 disabled:opacity-60"
              />
            </div>
            <div>
              <label htmlFor="cat-min-stock" className="block text-xs font-semibold text-slate-700 mb-1">
                Batas Alert Min
              </label>
              <input
                id="cat-min-stock"
                type="number"
                step="any"
                min="0"
                disabled={isScanOrLookupLocked}
                value={minStockAlert}
                onChange={(e) => setMinStockAlert(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg disabled:bg-stone-100 disabled:opacity-60"
              />
            </div>
            <div>
              <label htmlFor="cat-sku" className="block text-xs font-semibold text-slate-700 mb-1">
                Kode SKU
              </label>
              <input
                id="cat-sku"
                type="text"
                disabled={isScanOrLookupLocked}
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="Otomatis"
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg disabled:bg-stone-100 disabled:opacity-60"
              />
            </div>
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label htmlFor="cat-barcode" className="block text-xs font-semibold text-slate-700">
                  Barcode Kemasan
                </label>
                <label className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-600 cursor-pointer">
                  <input
                    type="checkbox"
                    data-testid="cat-no-barcode-checkbox"
                    disabled={isScanOrLookupLocked}
                    checked={!hasBarcode}
                    onChange={(e) => {
                      const noBarcode = e.target.checked;
                      setHasBarcode(!noBarcode);
                      if (noBarcode) setBarcodeQr('');
                    }}
                    className="rounded border-slate-300 text-emerald-600 disabled:opacity-60"
                  />
                  <span>Tanpa Barcode</span>
                </label>
              </div>
              {!hasBarcode ? (
                <div className="px-3 py-2 text-xs text-stone-500 bg-white border border-dashed border-stone-300 rounded-lg">
                  Disimpan tanpa kode barcode
                </div>
              ) : (
                <div className="flex gap-1.5">
                  <input
                    id="cat-barcode"
                    data-hid-scan-input="true"
                    type="text"
                    disabled={isScanOrLookupLocked}
                    value={barcodeQr}
                    onChange={(e) => setBarcodeQr(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void runBarcodeAutofill(barcodeQr);
                      }
                    }}
                    placeholder="Scan / 899..."
                    className="flex-1 min-w-0 px-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg disabled:bg-stone-100 disabled:opacity-60"
                  />
                  <button
                    type="button"
                    onClick={() => void runBarcodeAutofill(barcodeQr)}
                    disabled={isScanOrLookupLocked || !barcodeQr.trim()}
                    title="Cek data produk dari barcode"
                    aria-label="Cek data produk dari barcode"
                    className="px-2.5 py-2 text-xs font-semibold text-stone-700 bg-white hover:bg-stone-100 disabled:opacity-50 border border-stone-200 rounded-lg inline-flex items-center gap-1 shrink-0"
                  >
                    <Search className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>Cek</span>
                  </button>
                  <button
                    type="button"
                    data-testid="catalog-scan-barcode-btn"
                    disabled={isScanOrLookupLocked}
                    onClick={() => setBarcodeScannerOpen(true)}
                    title="Scan barcode kemasan pakai kamera HP"
                    aria-label="Scan barcode kemasan dengan kamera"
                    className="px-2.5 py-2 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 border border-emerald-200 rounded-lg inline-flex items-center gap-1 shrink-0"
                  >
                    <Camera className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>Scan</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="cat-sku" className="block text-xs font-semibold text-slate-700 mb-1">
                Kode SKU
              </label>
              <input
                id="cat-sku"
                type="text"
                disabled={isScanOrLookupLocked}
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="Otomatis"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg disabled:bg-stone-100 disabled:opacity-60"
              />
            </div>
            <div>
              <label htmlFor="cat-barcode-alt" className="block text-xs font-semibold text-slate-700 mb-1">
                Barcode (Opsional)
              </label>
              <div className="flex gap-1.5">
                <input
                  id="cat-barcode-alt"
                  data-hid-scan-input="true"
                  type="text"
                  disabled={isScanOrLookupLocked}
                  value={barcodeQr}
                  onChange={(e) => setBarcodeQr(e.target.value)}
                  placeholder="Scan / 899..."
                  className="flex-1 min-w-0 px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg disabled:bg-stone-100 disabled:opacity-60"
                />
                <button
                  type="button"
                  data-testid="catalog-scan-barcode-btn"
                  disabled={isScanOrLookupLocked}
                  onClick={() => setBarcodeScannerOpen(true)}
                  title="Scan barcode pakai kamera HP"
                  aria-label="Scan barcode dengan kamera"
                  className="px-2.5 py-2 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 border border-emerald-200 rounded-lg inline-flex items-center gap-1 shrink-0"
                >
                  <Camera className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Scan</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* WARUNG SEMBAKO: Replace Product Photo with Purchase Receipt Proof Upload */}
        {isWarungSembako ? (
          <div
            data-testid="modal-sembako-purchase-receipt-section"
            className="p-4 bg-amber-50/60 border border-amber-200 rounded-xl space-y-3"
          >
            <div className="flex items-start gap-2">
              <FileText className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-bold text-amber-950">
                  Foto Bukti Pembelian / Nota Supplier (Opsional — Cross-Check &amp; Pajak)
                </p>
                <p className="text-[11px] text-amber-900/80">
                  Khusus Warung Sembako, unggahan foto produk ditiadakan agar input cepat. Lampirkan
                  foto nota pembelian supplier bila tersedia untuk arsip cross-check &amp; pelaporan pajak.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="item-receipt-number"
                  className="block text-[11px] font-semibold text-slate-700 mb-1"
                >
                  No. Nota / Faktur Pembelian (Opsional)
                </label>
                <input
                  id="item-receipt-number"
                  type="text"
                  disabled={isScanOrLookupLocked}
                  value={purchaseReceiptNumber}
                  onChange={(e) => setPurchaseReceiptNumber(e.target.value)}
                  placeholder="Mis. INV-GROSIR-2026-01"
                  className="w-full px-3 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600 disabled:bg-stone-100 disabled:opacity-60"
                />
              </div>
              <div>
                <label
                  htmlFor="item-supplier-name"
                  className="block text-[11px] font-semibold text-slate-700 mb-1"
                >
                  Nama Agen / Supplier (Opsional)
                </label>
                <input
                  id="item-supplier-name"
                  type="text"
                  disabled={isScanOrLookupLocked}
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                  placeholder="Mis. Agen Sembako Jaya Makmur"
                  className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600 disabled:bg-stone-100 disabled:opacity-60"
                />
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="w-20 h-20 rounded-xl border border-amber-200 bg-white overflow-hidden flex items-center justify-center shrink-0">
                {isValidProductImageSource(purchaseReceiptImageUrl) ? (
                  <img
                    src={purchaseReceiptImageUrl}
                    alt="Pratinjau bukti nota pembelian"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <FileText className="w-6 h-6 text-amber-300" />
                )}
              </div>
              <div className="flex-1 space-y-2 min-w-0">
                <input
                  ref={receiptFileInputRef}
                  id="sembako-receipt-file"
                  data-testid="sembako-receipt-file-input"
                  type="file"
                  accept="image/*"
                  disabled={isScanOrLookupLocked}
                  onChange={(e) => void handleUploadReceiptImage(e)}
                  className="sr-only"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isScanOrLookupLocked || uploadingReceipt}
                    onClick={() => receiptFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-950 bg-white hover:bg-amber-100 disabled:opacity-50 border border-amber-300 rounded-lg transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {uploadingReceipt
                        ? 'Memproses Nota...'
                        : 'Unggah Foto Bukti Pembelian / Nota'}
                    </span>
                  </button>
                  {purchaseReceiptImageUrl && (
                    <button
                      type="button"
                      disabled={isScanOrLookupLocked}
                      onClick={() => setPurchaseReceiptImageUrl('')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-rose-600 hover:bg-rose-50 disabled:opacity-50 rounded-lg"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Hapus Nota</span>
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-amber-900/75">
                  {purchaseReceiptImageUrl
                    ? 'Bukti nota berhasil dilampirkan & siap dicross-check di menu Kulakan & Pajak ✓'
                    : 'Format JPG/PNG/WebP. Otomatis terkompresi dan tercatat di arsip bukti pembelian.'}
                </p>
              </div>
            </div>
          </div>
        ) : (
          /* NON-WARUNG SEMBAKO (Kedai/Restoran/Jasa): Retain Product/Menu Photo Upload */
          <div data-testid="modal-product-photo-section" className="space-y-2">
            <span className="block text-xs font-semibold text-stone-700">
              Foto Produk / Menu (Opsional)
            </span>
            <div className="flex items-start gap-3">
              <div className="w-20 h-20 rounded-xl border border-stone-200 bg-stone-50 overflow-hidden flex items-center justify-center shrink-0">
                {isValidProductImageSource(imageUrl) ? (
                  <img
                    src={imageUrl}
                    alt={name || 'Pratinjau foto produk'}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <ImagePlus className="w-6 h-6 text-stone-300" />
                )}
              </div>
              <div className="flex-1 space-y-2 min-w-0">
                <input
                  ref={fileInputRef}
                  id="prod-image-file"
                  type="file"
                  accept="image/*"
                  disabled={isScanOrLookupLocked}
                  onChange={(e) => void handleUploadProductImage(e)}
                  className="sr-only"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isScanOrLookupLocked || uploadingImage}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-stone-800 bg-stone-100 hover:bg-stone-200 disabled:opacity-50 rounded-lg transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingImage ? 'Memproses foto...' : 'Unggah Foto dari Perangkat'}</span>
                  </button>
                  {imageUrl && (
                    <button
                      type="button"
                      disabled={isScanOrLookupLocked}
                      onClick={() => setImageUrl('')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-rose-600 hover:bg-rose-50 disabled:opacity-50 rounded-lg"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Hapus Foto</span>
                    </button>
                  )}
                </div>
                <input
                  id="cat-img-url"
                  type="text"
                  aria-label="Atau tempel tautan foto produk (opsional)"
                  disabled={isScanOrLookupLocked}
                  value={imageUrl.startsWith('data:image/') ? '' : imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  placeholder={
                    imageUrl.startsWith('data:image/')
                      ? 'Foto produk berhasil dipasang'
                      : 'Atau tempel tautan foto (opsional)...'
                  }
                  className="w-full px-2.5 py-1.5 text-xs border border-stone-200 rounded-lg disabled:bg-stone-100 disabled:opacity-60"
                />
              </div>
            </div>
          </div>
        )}

        {/* Flags */}
        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700 pt-1">
          {isRetailType && (
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={isScanOrLookupLocked}
                checked={isTaxExempt}
                onChange={(e) => setIsTaxExempt(e.target.checked)}
                className="rounded border-slate-300 disabled:opacity-60"
              />
              <span>Bebas PPN Sembako (PP 49/2022)</span>
            </label>
          )}
          {activeWorkspace.tenant.isPkp && (
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={isScanOrLookupLocked}
                checked={isLuxuryGoods}
                onChange={(e) => setIsLuxuryGoods(e.target.checked)}
                className="rounded border-slate-300 disabled:opacity-60"
              />
              <span>Barang Mewah (PPN 12% Penuh)</span>
            </label>
          )}
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              disabled={isScanOrLookupLocked}
              checked={isAvailable}
              onChange={(e) => setIsAvailable(e.target.checked)}
              className="rounded border-slate-300 disabled:opacity-60"
            />
            <span>Tampil &amp; Aktif di Kasir POS</span>
          </label>
        </div>

        {/* Keterangan Tambahan Produk */}
        {productCustomFields.length > 0 && (
          <div className="pt-3 border-t border-slate-100 space-y-2.5">
            <p className="text-xs font-semibold text-slate-700">
              Keterangan Tambahan Produk
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {productCustomFields.map((cf) => (
                <div key={cf.id}>
                  <label
                    htmlFor={`modal-cf-${cf.fieldKey}`}
                    className="block text-[11px] font-medium text-slate-600 mb-1"
                  >
                    {cf.fieldLabel}
                  </label>
                  {cf.fieldType === 'BOOLEAN' ? (
                    <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                      <input
                        id={`modal-cf-${cf.fieldKey}`}
                        type="checkbox"
                        disabled={isScanOrLookupLocked}
                        checked={Boolean(customValues[cf.fieldKey])}
                        onChange={(e) =>
                          setCustomValues((prev) => ({
                            ...prev,
                            [cf.fieldKey]: e.target.checked,
                          }))
                        }
                      />
                      <span>Ya</span>
                    </label>
                  ) : (
                    <input
                      id={`modal-cf-${cf.fieldKey}`}
                      type={cf.fieldType === 'NUMBER' ? 'number' : cf.fieldType === 'DATE' ? 'date' : 'text'}
                      disabled={isScanOrLookupLocked}
                      value={String(customValues[cf.fieldKey] ?? '')}
                      onChange={(e) =>
                        setCustomValues((prev) => ({
                          ...prev,
                          [cf.fieldKey]: e.target.value,
                        }))
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg disabled:bg-stone-100 disabled:opacity-60"
                    />
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Footer Buttons */}
        <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={handleSafeClose}
            data-testid="modal-cancel-item-btn"
            className="px-4 py-2 text-xs sm:text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
          >
            Batal
          </button>
          <button
            type="submit"
            data-testid="modal-save-item-btn"
            disabled={isScanOrLookupLocked}
            className="inline-flex items-center gap-2 px-5 py-2 text-xs sm:text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-lg transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>{editingProduct ? 'Simpan Perubahan' : 'Simpan ke Katalog'}</span>
          </button>
        </div>
      </form>
      {barcodeScannerOpen && (
        <BarcodeScannerModal
          title="Scan Barcode Kemasan Produk"
          continuousDefault={false}
          hardwareDetected={hardwareDetected}
          onDetected={(code) => {
            setBarcodeQr(code);
            if (!editingProduct) {
              void runBarcodeAutofill(code);
            }
            return {
              ok: true,
              code,
              title: `Barcode ${code} terisi`,
              detail: editingProduct
                ? 'Siap disimpan ke katalog barang.'
                : 'Mencocokkan nama, kategori, merek & varian secara otomatis.',
            };
          }}
          onHardwareAutoSwitch={(code) => {
            setBarcodeQr(code);
            playScannerBeep('handoff');
            if (!editingProduct) {
              void runBarcodeAutofill(code);
            } else {
              onNotify(`Scanner USB/Bluetooth terdeteksi, barcode "${code}" otomatis terisi.`);
            }
          }}
          onClose={() => setBarcodeScannerOpen(false)}
        />
      )}
    </ModalShell>
  );
}
