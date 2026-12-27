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
  Layers,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ManagerPinAuthModal } from '../auth/ManagerPinAuthModal';
import { shouldRequireManagerPin } from '../../lib/security/manager-pin-guard';
import {
  calculateRecipeFormulationMetrics,
  deriveRecipeTemplatesFromWorkspace,
  getVerticalCapabilities,
  isValidProductImageSource,
} from '../../lib/catalog/recipe-bom-utils';
import { uploadImageWithS3Fallback } from '../../lib/catalog/image-upload';
import {
  allowsCatalogItemPhotoUpload,
  allowsDeliveryProofUpload,
  getCatalogPhotoFieldLabel,
} from '../../lib/catalog/media-upload-policy';
import { normalizeWorkspaceSyncPolicy } from '../../lib/offline/daily-backup-scheduler';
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
import {
  computePricePer100Gram,
  generateShelfPluBarcode,
} from '../../lib/pos/weight-scale-barcode-engine';
import { useHardwareBarcodeScanner } from '../../hooks/useHardwareBarcodeScanner';
import {
  isWeightDecimalUnit,
  playScannerBeep,
} from '../../lib/pos/barcode-scanner-engine';
import { BarcodeScannerModal } from '../BarcodeScannerModal';
import { ModalShell } from '../ui/ModalShell';
import { SearchableSelect } from '../ui/SearchableSelect';
import { FieldCharCounter } from '../ui/FormFieldMeta';
import { UnifiedPricingSection } from './UnifiedPricingSection';
import { WholesalePricingSection } from './WholesalePricingSection';
import { evaluateWholesalePrice } from '../../lib/catalog/wholesale-pricing-engine';
import {
  computeTotalVariantStock,
  generateVariantCombinations,
  type ProductVariantItem,
} from '../../lib/catalog/variant-matrix-engine';
import {
  lookupBarcodeForAutofill,
  mapMasterCatalogHitToAutofill,
  saveLearnedBarcodeMapping,
  searchMasterCatalogRemote,
  type MasterCatalogSearchHit,
} from '../../lib/catalog/barcode-catalog-lookup';
import { MenuModifiersSection } from './MenuModifiersSection';
import { isFoodBeverageVertical } from '../../lib/pos/modifier-engine';
import type {
  ItemType,
  Product,
  ProductModifierGroup,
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
    recordSecurityAuditLog,
    navigate,
  } = useApp();
  const [priceEditPinOpen, setPriceEditPinOpen] = useState(false);
  const priceEditAuthorizedRef = useRef(false);
  const pendingSaveActionRef = useRef<(() => void) | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const receiptFileInputRef = useRef<HTMLInputElement | null>(null);

  const vertical = activeWorkspace.tenant.vertical;
  const isWarungSembako = vertical === 'WARUNG_SEMBAKO';
  const isTokoBuahSayur = vertical === 'TOKO_BUAH_SAYUR';
  const isTokoFrozenFood = vertical === 'TOKO_FROZEN_FOOD';
  const isTokoDupa = vertical === 'TOKO_DUPA_SEMBAHYANG';
  const isNonBarcodeVertical = isTokoBuahSayur || isTokoDupa;
  const isWeighingCapableVertical = isTokoBuahSayur || isTokoFrozenFood;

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
  const [pluCode, setPluCode] = useState('');
  const [hasBarcode, setHasBarcode] = useState(!isNonBarcodeVertical);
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
  const [expiryDate, setExpiryDate] = useState('');
  // Product photo (non-Warung Sembako only)
  const [imageUrl, setImageUrl] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  // Purchase receipt proof (Warung Sembako replaces product photo; optional for retail goods)
  const [purchaseReceiptImageUrl, setPurchaseReceiptImageUrl] = useState('');
  const [purchaseReceiptNumber, setPurchaseReceiptNumber] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [uploadingReceipt, setUploadingReceipt] = useState(false);

  const [isTaxExempt, setIsTaxExempt] = useState(isWarungSembako || isTokoBuahSayur);
  const [isLuxuryGoods, setIsLuxuryGoods] = useState(false);
  const [isAvailable, setIsAvailable] = useState(true);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [bomRows, setBomRows] = useState<RecipeTemplateIngredient[]>([]);
  const [customValues, setCustomValues] = useState<Record<string, string | boolean>>({});
  const [localError, setLocalError] = useState<string | null>(null);
  // Multi-Attribute Variant Matrix (Ukuran / Warna / Rasa / Kemasan)
  const [enableVariantMatrix, setEnableVariantMatrix] = useState(false);
  const [variantAttr1Name, setVariantAttr1Name] = useState('Ukuran');
  const [variantAttr1Values, setVariantAttr1Values] = useState('');
  const [variantAttr2Name, setVariantAttr2Name] = useState('Warna');
  const [variantAttr2Values, setVariantAttr2Values] = useState('');
  const [variantMatrixRows, setVariantMatrixRows] = useState<ProductVariantItem[]>([]);
  // F&B Menu Modifiers (Ukuran Cup, Suhu, Level Es, Level Gula, Level Pedas, Topping/Add-on)
  const [modifierGroups, setModifierGroups] = useState<ProductModifierGroup[]>([]);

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
      setPluCode(editingProduct.pluCode ?? '');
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
      setExpiryDate(editingProduct.expiryDate ?? '');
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
      const existingMatrix = editingProduct.variantMatrix ?? [];
      setEnableVariantMatrix(existingMatrix.length > 0);
      setVariantMatrixRows(existingMatrix);
      setVariantAttr1Values('');
      setVariantAttr2Values('');
      setModifierGroups(editingProduct.modifierGroups ? structuredClone(editingProduct.modifierGroups) : []);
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
      setExpiryDate('');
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
      setEnableVariantMatrix(false);
      setVariantMatrixRows([]);
      setVariantAttr1Values('');
      setVariantAttr2Values('');
      setModifierGroups([]);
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
      setPluCode('');
      setHasBarcode(!isNonBarcodeVertical);
      setBarcodeQr('');
      setUnit(
        defType === 'MENU_ITEM'
          ? 'porsi'
          : defType === 'SERVICE_FREELANCE'
          ? 'proyek'
          : isTokoBuahSayur
          ? 'kg'
          : isTokoFrozenFood
          ? 'pack'
          : isTokoDupa
          ? 'bungkus'
          : taxonomy.units[0] ?? 'pcs'
      );
      setEnableWholesale(false);
      setWholesaleMinQty('');
      setWholesaleUnitPrice('');
      setSellingPrice('');
      setCostPriceAvg('');
      setStockQty('25');
      setMinStockAlert('5');
      setExpiryDate('');
      setImageUrl('');
      setPurchaseReceiptImageUrl('');
      setPurchaseReceiptNumber('');
      setSupplierName('');
      setIsTaxExempt(isWarungSembako || isTokoBuahSayur);
      setIsLuxuryGoods(false);
      setIsAvailable(true);
      setSelectedTemplateId('');
      setBomRows([]);
      setCustomValues({});
      setModifierGroups([]);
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
      const syncPolicy = normalizeWorkspaceSyncPolicy(activeWorkspace.tenant.settings?.syncPolicy);
      const uploaded = await uploadImageWithS3Fallback(file, {
        tenantId: activeWorkspace.tenant.id,
        folder: 'products',
        authToken: session.token,
        maxDim: 800,
        deferUntilBackup: syncPolicy.mode === 'DAILY_SCHEDULED',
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
      const syncPolicy = normalizeWorkspaceSyncPolicy(activeWorkspace.tenant.settings?.syncPolicy);
      const uploaded = await uploadImageWithS3Fallback(file, {
        tenantId: activeWorkspace.tenant.id,
        folder: 'receipts',
        authToken: session.token,
        maxDim: 960,
        allowPdf: true,
        deferUntilBackup: syncPolicy.mode === 'DAILY_SCHEDULED',
      });
      setPurchaseReceiptImageUrl(uploaded.url);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Gagal memproses bukti pembelian (JPG/PNG/PDF).');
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

    const activeVariantMatrix =
      enableVariantMatrix && variantMatrixRows.length > 0 ? variantMatrixRows : undefined;
    const cleanedModifierGroups: ProductModifierGroup[] | undefined = (() => {
      const sanitized = modifierGroups
        .map((g) => ({
          ...g,
          name: g.name.trim(),
          options: g.options
            .map((o) => ({
              ...o,
              label: o.label.trim(),
              priceDelta: new Decimal(o.priceDelta || '0').toFixed(4),
              isAvailable: o.isAvailable !== false,
              ...(o.ingredientProductId && o.ingredientQty && Number(o.ingredientQty) > 0
                ? {
                    ingredientProductId: o.ingredientProductId,
                    ingredientQty: new Decimal(o.ingredientQty).toFixed(4),
                  }
                : { ingredientProductId: undefined, ingredientQty: undefined }),
            }))
            .filter((o) => o.label.length > 0),
        }))
        .filter((g) => g.name.length > 0 && g.options.length > 0);
      return sanitized.length > 0 ? sanitized : undefined;
    })();
    const syncedStockQty =
      itemType === 'RETAIL_GOODS'
        ? activeVariantMatrix
          ? computeTotalVariantStock(activeVariantMatrix)
          : new Decimal(stockQty || '0').toFixed(4)
        : '0.0000';

    const payload: Omit<Product, 'id' | 'tenantId' | 'createdAt'> = {
      categoryId: categoryId || null,
      productType: productType.trim() || undefined,
      brand: brand.trim() || undefined,
      variant: variant.trim() || undefined,
      sizeLabel: sizeLabel.trim() || undefined,
      sku: sku.trim() || `SKU-${Date.now().toString().slice(-4)}`,
      pluCode: pluCode.trim() || undefined,
      barcodeQr: isRetailType && !hasBarcode ? '' : barcodeQr.trim(),
      name: effectiveName,
      description:
        description.trim() ||
        (itemType === 'MENU_ITEM'
          ? 'Menu siap saji.'
          : itemType === 'SERVICE_FREELANCE'
          ? 'Layanan profesional.'
          : [productType, brand, variant, sizeLabel].filter(Boolean).join(' · ') || 'Barang dagangan ritel.'),
      // Product photo is enabled ONLY for visual showcase verticals (Resto, Kedai, Villa, Jasa, Fashion, dll.)
      imageUrl: allowsCatalogItemPhotoUpload(vertical) ? imageUrl.trim() || undefined : undefined,
      purchaseReceiptImageUrl: allowsDeliveryProofUpload()
        ? purchaseReceiptImageUrl.trim() || undefined
        : undefined,
      purchaseReceiptNumber: purchaseReceiptNumber.trim() || undefined,
      supplierName: supplierName.trim() || undefined,
      itemType,
      unit: unit.trim() || (itemType === 'MENU_ITEM' ? 'porsi' : 'pcs'),
      secondaryUnit: undefined,
      secondaryUnitRatio: undefined,
      secondaryUnitSellingPrice: undefined,
      sellingPrice: sellDec.toFixed(4),
      costPriceAvg: effectiveCost,
      stockQty: syncedStockQty,
      minStockAlert:
        itemType === 'RETAIL_GOODS'
          ? new Decimal(minStockAlert || '5').toFixed(4)
          : '0.0000',
      isLuxuryGoods,
      isTaxExempt,
      isAvailable,
      expiryDate: expiryDate.trim() || undefined,
      recipeTemplateId: itemType === 'MENU_ITEM' ? selectedTemplateId || null : null,
      variantMatrix: activeVariantMatrix,
      modifierGroups: cleanedModifierGroups,
      customAttributes: cleanAttrs,
    };

    const executeSave = () => {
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
            `"${payload.name}" tersimpan dengan Resep Bahan (${validBomRows.length} bahan, modal ${formatRupiah(res.unitCost)}).`
          );
        } else {
          onNotify(
            editingProduct
              ? `Item "${payload.name}" berhasil diperbarui.`
              : `Item "${payload.name}" berhasil ditambahkan ke katalog.`
          );
        }
        priceEditAuthorizedRef.current = false;
        onClose();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal menyimpan item.';
        setLocalError(msg);
        onError(msg);
      }
    };

    // Gate sellingPrice edits on existing items behind Owner/Manager PIN when active
    const priceChanged =
      Boolean(editingProduct) &&
      !new Decimal(editingProduct!.sellingPrice || '0').eq(sellDec);
    if (
      priceChanged &&
      shouldRequireManagerPin(activeWorkspace.tenant.settings, session) &&
      !priceEditAuthorizedRef.current
    ) {
      pendingSaveActionRef.current = executeSave;
      setPriceEditPinOpen(true);
      return;
    }

    executeSave();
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
          : isTokoBuahSayur
          ? 'Tambah Buah & Sayur Baru'
          : isTokoFrozenFood
          ? 'Tambah Produk Frozen Food Baru'
          : isTokoDupa
          ? 'Tambah Dupa & Alat Sembahyang Baru'
          : 'Tambah Item Katalog Baru'
      }
      subtitle={
        isWarungSembako
          ? 'Pilih kategori, merek, ukuran & satuan barang. Catat No. Nota pembelian bila diperlukan.'
          : isTokoBuahSayur
          ? 'Isi harga per kg/pack dan kode PLU bila memakai timbangan label atau barcode rak. Bisa juga langsung tanpa barcode.'
          : isTokoFrozenFood
          ? 'Scan barcode pabrik untuk nugget/sosis/saos, atau centang Tanpa Barcode untuk dimsum/daging repack mandiri.'
          : isTokoDupa
          ? 'Tanpa barcode secara bawaan agar tampil rapi per kategori di kasir. Centang barcode hanya bila barang punya kode kemasan.'
          : 'Lengkapi data barang atau menu. Barcode boleh dikosongkan bila tidak ada.'
      }
      testId="add-item-modal"
      maxWidthClass="max-w-2xl"
      error={localError}
      onDismissError={() => setLocalError(null)}
    >
      <form onSubmit={handleSubmit} className="px-6 py-5 space-y-5">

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

        {/* Quick Factory Barcode Auto-Fill Strip (hidden by default for non-barcode retail unless user enables barcode) */}
        {isRetailType && !editingProduct && (!isNonBarcodeVertical || hasBarcode) && (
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
                maxLength={128}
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
                placeholder="Scan pakai scanner / kamera, atau kosongkan bila tanpa barcode"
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
            <FieldCharCounter value={barcodeQr} max={128} optional />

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
              <span className="block text-[11px] font-semibold text-stone-700 mb-1">
                1. Jenis ({typeOptions.length}) · Opsional
              </span>
              <SearchableSelect
                testId="select-product-type"
                disabled={isScanOrLookupLocked}
                value={productType}
                onChange={handleProductTypeChange}
                options={typeOptions.map((opt) => ({ value: opt, label: opt }))}
                placeholder={typeOptions.length > 0 ? 'Pilih jenis...' : 'Belum ada jenis'}
                searchPlaceholder="Cari jenis barang..."
                ariaLabel="Pilih jenis produk opsional"
              />
            </div>

            <div>
              <span className="block text-[11px] font-semibold text-stone-700 mb-1">
                2. Merek ({brandOptions.length}) · Opsional
              </span>
              <SearchableSelect
                testId="select-brand"
                disabled={isScanOrLookupLocked}
                value={brand}
                onChange={handleBrandChange}
                options={brandOptions.map((opt) => ({ value: opt, label: opt }))}
                placeholder="Tanpa merek / pilih..."
                searchPlaceholder="Cari merek..."
                ariaLabel="Pilih merek opsional"
              />
            </div>

            <div>
              <span className="block text-[11px] font-semibold text-stone-700 mb-1">
                3. Varian ({variantOptions.length}) · Opsional
              </span>
              <SearchableSelect
                testId="select-variant"
                disabled={isScanOrLookupLocked}
                value={variant}
                onChange={setVariant}
                options={variantOptions.map((opt) => ({ value: opt, label: opt }))}
                placeholder="Tanpa varian / pilih..."
                searchPlaceholder="Cari varian..."
                ariaLabel="Pilih varian opsional"
              />
            </div>

            <div>
              <span className="block text-[11px] font-semibold text-stone-700 mb-1">
                4. Ukuran / Berat · Opsional
              </span>
              <SearchableSelect
                testId="select-size"
                disabled={isScanOrLookupLocked}
                value={sizeLabel}
                onChange={setSizeLabel}
                options={sizeOptions.map((opt) => ({ value: opt, label: opt }))}
                placeholder="Pilih ukuran..."
                searchPlaceholder="Cari ukuran / berat..."
                ariaLabel="Pilih ukuran atau berat opsional"
              />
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
            className="p-4 bg-stone-50 border border-stone-200 rounded-xl grid grid-cols-1 sm:grid-cols-3 gap-3"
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
            <div className="sm:col-span-3">
              <label
                htmlFor="cat-expiry-date"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Tanggal Kedaluwarsa / Expired (Opsional)
              </label>
              <input
                id="cat-expiry-date"
                data-testid="cat-expiry-date-input"
                type="date"
                disabled={isScanOrLookupLocked}
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full sm:w-64 px-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg disabled:bg-stone-100 disabled:opacity-60"
              />
              <p className="text-[11px] text-stone-500 mt-1">
                Jika diisi, sistem otomatis memberi peringatan di Ringkasan mulai 30 hari sebelum tanggal kedaluwarsa.
              </p>
            </div>
            <div className="sm:col-span-3">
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
                  {isNonBarcodeVertical
                    ? 'Tanpa barcode · langsung tampil di kasir'
                    : 'Disimpan tanpa kode barcode'}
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

            {isWeighingCapableVertical && (
              <div className="sm:col-span-2 lg:col-span-4 pt-3 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="cat-plu" className="block text-xs font-semibold text-slate-700 mb-1">
                    Kode PLU Timbangan / Rak (Opsional)
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      id="cat-plu"
                      data-testid="cat-plu-input"
                      type="text"
                      maxLength={10}
                      disabled={isScanOrLookupLocked}
                      value={pluCode}
                      onChange={(e) => setPluCode(e.target.value.replace(/[^0-9]/g, ''))}
                      placeholder="Contoh: 101"
                      className="flex-1 min-w-0 px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-lg disabled:bg-stone-100 disabled:opacity-60"
                    />
                    <button
                      type="button"
                      data-testid="cat-generate-shelf-barcode-btn"
                      disabled={isScanOrLookupLocked || !pluCode.trim()}
                      onClick={() => {
                        try {
                          const shelfEan = generateShelfPluBarcode(pluCode.trim());
                          setHasBarcode(true);
                          setBarcodeQr(shelfEan);
                        } catch {
                          setLocalError('Kode PLU harus berisi 1 sampai 5 digit angka (mis. 101).');
                        }
                      }}
                      className="px-2.5 py-2 text-xs font-semibold text-stone-800 bg-white hover:bg-stone-100 disabled:opacity-50 border border-stone-300 rounded-lg shrink-0"
                    >
                      Buat Barcode Rak
                    </button>
                  </div>
                  <p className="text-[11px] text-stone-500 mt-1">
                    Dipakai untuk stiker timbangan barcode (DIGI/CAS) atau scan label harga di rak.
                  </p>
                </div>

                <div className="flex flex-col justify-center bg-white border border-slate-200 rounded-lg px-3 py-2">
                  <p className="text-[11px] font-medium text-stone-500">
                    Patokan Harga Eceran di Rak
                  </p>
                  {isWeightDecimalUnit(unit) &&
                  unit.trim().toLowerCase() === 'kg' &&
                  sellingPrice &&
                  Number(sellingPrice) > 0 ? (
                    <div className="mt-0.5 space-y-0.5 font-mono tabular-nums">
                      <p className="text-sm font-bold text-emerald-700">
                        {formatRupiah(computePricePer100Gram(sellingPrice))} / 100 gram
                      </p>
                      <p className="text-[11px] text-stone-600">
                        {formatRupiah(sellingPrice)} / {unit}
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs text-stone-600 mt-0.5">
                      {isTokoFrozenFood
                        ? 'Satuan pack/pcs langsung jual per kemasan. Ubah satuan ke kg untuk produk curah timbang.'
                        : 'Pilih satuan kg dan isi harga jual untuk melihat harga per 100 gram otomatis.'}
                    </p>
                  )}
                </div>
              </div>
            )}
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

        {/* Product/Menu Photo Upload: ONLY for visual showcase verticals (Restoran/Kedai Kopi/Villa/Fashion/Jasa) */}
        {allowsCatalogItemPhotoUpload(vertical) ? (
          <div data-testid="modal-product-photo-section" className="space-y-2">
            <span className="block text-xs font-semibold text-stone-700">
              {getCatalogPhotoFieldLabel(vertical)}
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
        ) : (
          <div
            data-testid="modal-manual-archive-info"
            className="p-3.5 bg-stone-50 border border-stone-200 rounded-xl space-y-3"
          >
            <div className="flex items-start gap-2">
              <FileText className="w-4 h-4 text-stone-500 shrink-0 mt-0.5" strokeWidth={1.75} />
              <div>
                <p className="text-xs font-semibold text-stone-800">
                  Catatan Supplier &amp; No. Nota Pembelian (Opsional)
                </p>
                <p className="text-[11px] text-stone-500 mt-0.5">
                  Modul unggah foto produk tidak diaktifkan untuk jenis usaha ini agar input barang lebih cepat. Upload berkas bukti pengiriman/nota sementara ditutup, silakan simpan berkas fisiknya secara manual.
                </p>
              </div>
            </div>

            {isRetailType && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="item-receipt-number"
                    className="block text-[11px] font-semibold text-stone-700 mb-1"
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
                    className="w-full px-3 py-1.5 text-xs font-mono bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600 disabled:bg-stone-100 disabled:opacity-60"
                  />
                </div>
                <div>
                  <label
                    htmlFor="item-supplier-name"
                    className="block text-[11px] font-semibold text-stone-700 mb-1"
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
                    className="w-full px-3 py-1.5 text-xs bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600 disabled:bg-stone-100 disabled:opacity-60"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* Matriks Varian Produk (Ukuran / Warna / Rasa / Kemasan) */}
        {itemType !== 'SERVICE_FREELANCE' && (
          <div className="pt-3 border-t border-stone-200 dark:border-stone-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-emerald-700 dark:text-emerald-400" strokeWidth={1.75} />
                <div>
                  <p className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                    Matriks Varian (Ukuran / Warna / Rasa)
                  </p>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400">
                    Opsional. Kelola stok dan harga tiap kombinasi varian dalam satu barang induk.
                  </p>
                </div>
              </div>
              <button
                type="button"
                data-testid="cat-variant-toggle"
                onClick={() => setEnableVariantMatrix((prev) => !prev)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border whitespace-nowrap ${
                  enableVariantMatrix
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                }`}
              >
                {enableVariantMatrix ? 'Aktif' : 'Tambah Varian'}
              </button>
            </div>

            {enableVariantMatrix && (
              <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-stone-900/50 border border-stone-200 dark:border-stone-800 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-stone-600 mb-1">
                      Atribut 1 (mis. Ukuran / Rasa)
                    </label>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={variantAttr1Name}
                        onChange={(e) => setVariantAttr1Name(e.target.value)}
                        placeholder="Ukuran"
                        className="w-24 px-2 py-1.5 text-xs bg-white border border-stone-200 rounded-lg"
                      />
                      <input
                        type="text"
                        data-testid="cat-variant-attr1-values"
                        value={variantAttr1Values}
                        onChange={(e) => setVariantAttr1Values(e.target.value)}
                        placeholder="S, M, L, XL"
                        className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-stone-200 rounded-lg"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-stone-600 mb-1">
                      Atribut 2 Opsional (mis. Warna / Kemasan)
                    </label>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={variantAttr2Name}
                        onChange={(e) => setVariantAttr2Name(e.target.value)}
                        placeholder="Warna"
                        className="w-24 px-2 py-1.5 text-xs bg-white border border-stone-200 rounded-lg"
                      />
                      <input
                        type="text"
                        data-testid="cat-variant-attr2-values"
                        value={variantAttr2Values}
                        onChange={(e) => setVariantAttr2Values(e.target.value)}
                        placeholder="Hitam, Putih"
                        className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-stone-200 rounded-lg"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    data-testid="cat-variant-generate-btn"
                    onClick={() => {
                      const groups = [
                        {
                          name: variantAttr1Name.trim() || 'Varian',
                          values: variantAttr1Values
                            .split(',')
                            .map((v) => v.trim())
                            .filter(Boolean),
                        },
                        {
                          name: variantAttr2Name.trim() || 'Pilihan',
                          values: variantAttr2Values
                            .split(',')
                            .map((v) => v.trim())
                            .filter(Boolean),
                        },
                      ].filter((g) => g.values.length > 0);
                      if (groups.length === 0) return;
                      const generated = generateVariantCombinations({
                        baseSku: sku.trim() || 'VAR',
                        baseSellingPrice: sellingPrice || '0',
                        baseCostPrice: costPriceAvg || '0',
                        groups,
                        existingVariants: variantMatrixRows,
                      });
                      setVariantMatrixRows(generated);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                  >
                    <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>Buat Kombinasi Varian</span>
                  </button>
                  {variantMatrixRows.length > 0 && (
                    <span className="text-[11px] font-mono tabular-nums text-stone-600">
                      Total Stok Varian: {Number(computeTotalVariantStock(variantMatrixRows)).toLocaleString('id-ID')} {unit}
                    </span>
                  )}
                </div>

                {variantMatrixRows.length > 0 && (
                  <div className="border border-stone-200 rounded-lg overflow-hidden bg-white">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-stone-50 border-b border-stone-200 text-stone-600">
                        <tr>
                          <th className="py-1.5 px-2.5">Varian</th>
                          <th className="py-1.5 px-2.5">SKU</th>
                          <th className="py-1.5 px-2.5 text-right">Harga Khusus</th>
                          <th className="py-1.5 px-2.5 text-right">Stok</th>
                          <th className="py-1.5 px-2 text-right"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100">
                        {variantMatrixRows.map((row, idx) => (
                          <tr key={row.id}>
                            <td className="py-1.5 px-2.5 font-medium text-stone-900">{row.name}</td>
                            <td className="py-1.5 px-2.5">
                              <input
                                type="text"
                                value={row.sku}
                                onChange={(e) =>
                                  setVariantMatrixRows((prev) =>
                                    prev.map((r, i) => (i === idx ? { ...r, sku: e.target.value } : r))
                                  )
                                }
                                className="w-28 px-2 py-1 text-[11px] font-mono border border-stone-200 rounded"
                              />
                            </td>
                            <td className="py-1.5 px-2.5 text-right">
                              <input
                                type="number"
                                value={row.sellingPrice ? Number(row.sellingPrice) : ''}
                                placeholder="Ikut induk"
                                onChange={(e) =>
                                  setVariantMatrixRows((prev) =>
                                    prev.map((r, i) =>
                                      i === idx
                                        ? {
                                            ...r,
                                            sellingPrice: e.target.value.trim()
                                              ? new Decimal(e.target.value).toFixed(4)
                                              : undefined,
                                          }
                                        : r
                                    )
                                  )
                                }
                                className="w-24 px-2 py-1 text-right text-[11px] font-mono tabular-nums border border-stone-200 rounded"
                              />
                            </td>
                            <td className="py-1.5 px-2.5 text-right">
                              <input
                                type="number"
                                min={0}
                                value={Number(row.stockQty || '0')}
                                onChange={(e) =>
                                  setVariantMatrixRows((prev) =>
                                    prev.map((r, i) =>
                                      i === idx
                                        ? {
                                            ...r,
                                            stockQty: new Decimal(e.target.value || '0').toFixed(4),
                                          }
                                        : r
                                    )
                                  )
                                }
                                className="w-16 px-2 py-1 text-right text-[11px] font-mono tabular-nums border border-stone-200 rounded"
                              />
                            </td>
                            <td className="py-1.5 px-2 text-right">
                              <button
                                type="button"
                                aria-label={`Hapus varian ${row.name}`}
                                onClick={() =>
                                  setVariantMatrixRows((prev) => prev.filter((_, i) => i !== idx))
                                }
                                className="p-1 text-stone-400 hover:text-rose-600"
                              >
                                <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* F&B Menu Modifiers & Customizations (Ukuran Cup, Gula, Es, Level Pedas, Topping) */}
        {(itemType === 'MENU_ITEM' || isFoodBeverageVertical(vertical)) && (
          <MenuModifiersSection
            groups={modifierGroups}
            onChange={setModifierGroups}
            disabled={isScanOrLookupLocked}
            ingredientOptions={activeWorkspace.products.filter(
              (p) =>
                p.id !== editingProduct?.id &&
                (p.itemType === 'RAW_MATERIAL' || p.itemType === 'RETAIL_GOODS')
            )}
          />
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
      <ManagerPinAuthModal
        open={priceEditPinOpen}
        tenantId={activeWorkspace.tenant.id}
        pinHash={activeWorkspace.tenant.settings?.ownerAuthorizationPinHash}
        actionTitle="Otorisasi Ubah Harga Jual"
        actionDescription={
          editingProduct
            ? `Harga jual "${editingProduct.name}" diubah dari ${formatRupiah(editingProduct.sellingPrice)} menjadi ${formatRupiah(sellingPrice || '0')}. Masukkan PIN Pemilik untuk menyimpan.`
            : 'Masukkan PIN Pemilik untuk mengubah harga jual produk.'
        }
        onAuthorized={() => {
          setPriceEditPinOpen(false);
          priceEditAuthorizedRef.current = true;
          if (editingProduct) {
            recordSecurityAuditLog(
              'SETTINGS_UPDATE',
              `Otorisasi PIN Pemilik disetujui untuk ubah harga jual "${editingProduct.name}" (${formatRupiah(editingProduct.sellingPrice)} → ${formatRupiah(sellingPrice || '0')}).`
            );
          }
          const fn = pendingSaveActionRef.current;
          pendingSaveActionRef.current = null;
          fn?.();
        }}
        onCancel={() => {
          setPriceEditPinOpen(false);
          pendingSaveActionRef.current = null;
        }}
      />
    </ModalShell>
  );
}
