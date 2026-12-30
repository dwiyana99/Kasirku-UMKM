import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import Decimal from 'decimal.js';
import { QRCodeSVG } from 'qrcode.react';
import {
  Plus,
  Minus,
  Trash2,
  Printer,
  Search,
  AlertTriangle,
  ScanBarcode,
  CheckCircle2,
  UtensilsCrossed,
  Clock,
  Split,
  ArrowRightLeft,
  Ban,
  PauseCircle,
  ShieldCheck,
  Loader2,
  Scissors,
  MessageCircle,
  Monitor,
  ExternalLink,
  WifiOff,
  X,
  ClipboardCheck,
  Camera,
  Usb,
  User,
  Tag,
  ChevronDown,
  ChevronUp,
  Banknote,
  Play,
  FileDown,
  Share2,
  Scale,
  Maximize2,
  Minimize2,
  SlidersHorizontal,
  Lock,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { ManagerPinAuthModal } from '../components/auth/ManagerPinAuthModal';
import { shouldRequireManagerPin } from '../lib/security/manager-pin-guard';
import {
  BarcodeScannerModal,
  type BarcodeScanFeedback,
  type ScanSource,
} from '../components/BarcodeScannerModal';
import { ThermalReceiptModal } from '../components/ThermalReceiptModal';
import { DailyClosingModal } from '../components/pos/DailyClosingModal';
import { QuickAddBarcodeProductModal } from '../components/pos/QuickAddBarcodeProductModal';
import { ScaleWeightInputModal } from '../components/pos/ScaleWeightInputModal';
import { ShelfBarcodeLabelModal } from '../components/pos/ShelfBarcodeLabelModal';
import { StaticQrisManualModal } from '../components/pos/StaticQrisManualModal';
import { SplitCashQrisModal } from '../components/pos/SplitCashQrisModal';
import { EdcTransferPaymentModal } from '../components/pos/EdcTransferPaymentModal';
import { VariantPickerModal } from '../components/pos/VariantPickerModal';
import {
  getEffectiveVariantPrice,
  type ProductVariantItem,
} from '../lib/catalog/variant-matrix-engine';
import { DirectWaCustomerModal } from '../components/whatsapp/DirectWaCustomerModal';
import { FonnteSendModal } from '../components/whatsapp/FonnteSendModal';
import { OwnerWaReminderModal } from '../components/whatsapp/OwnerWaReminderModal';
import { WaDocShareModal } from '../components/whatsapp/WaDocShareModal';
import { ModalShell, ViewportPortal } from '../components/ui/ModalShell';
import { buildOrderReceiptPublicDocPayload } from '../lib/whatsapp/doc-payload-builders';
import { formatMemberReceiptWaMessage } from '../lib/whatsapp/shareable-wa-doc';
import { SearchableSelect } from '../components/ui/SearchableSelect';
import {
  computePricePer100Gram,
  resolvePosBarcodeInput,
} from '../lib/pos/weight-scale-barcode-engine';
import { triggerHaptic } from '../lib/platform/haptics';
import {
  buildCustomerReceiptWaMessage,
  evaluateWhatsappSendingPolicy,
} from '../lib/messaging/whatsapp-policy';
import {
  buildTransactionReceiptPdfDoc,
  deliverPdfDocument,
  slugifyPdfFilenamePart,
} from '../lib/pdf/pdf-share-service';
import { canAccessRouteWithStaffPermissions } from '../lib/rbac/staff-rbac';
import { useApp } from '../context/AppContext';
import { useSystemFeedback } from '../context/SystemFeedbackContext';
import { StatusStepper } from '../components/ui/SystemStatusKit';
import { RollingNumber, SpringSheetOverlay } from '../components/ui/MotionPrimitives';
import {
  MOTION_DURATION,
  MOTION_EASE_EXIT,
  MOTION_EASE_OUT,
  MOTION_SPRING,
} from '../lib/ui/motion-system';
import type { ProcessStage } from '../lib/ui/system-status';
import { useOnlineStatus } from '../hooks/usePWAInstall';
import { useHardwareBarcodeScanner } from '../hooks/useHardwareBarcodeScanner';
import { calculateOrderTax } from '../lib/tax/indonesia-tax-engine';
import { formatRupiah } from '../lib/pos/checkout-service';
import { calculatePromotionDiscount } from '../lib/pos/advanced-pos-engine';
import { PosPromoListModal } from '../components/pos/PosPromoListModal';
import {
  ModifierPickerModal,
  type ModifierPickerResult,
} from '../components/pos/ModifierPickerModal';
import {
  buildModifierSignature,
  formatModifierSummary,
  hasActiveModifierGroups,
} from '../lib/pos/modifier-engine';
import {
  calculateLoyaltyRedemption,
  resolveLoyaltyConfig,
} from '../lib/crm/loyalty-engine';
import {
  calculateManualPosDiscount,
  evaluateAllPromotionsForCart,
  findBestAutoApplicablePromotion,
  formatPromotionPeriodLabel,
  formatPromotionShortBadge,
  getActiveTargetedPromotionsForProduct,
  isPromotionValidNow,
} from '../lib/pos/promo-engine';
import { getVerticalMeta } from '../lib/verticals/vertical-registry';
import {
  computeLivePosStock,
  filterPosProducts,
  isSearchFirstPosVertical,
} from '../lib/pos/pos-stock-utils';
import {
  computeLiveShiftReconciliation,
  resolveCashierShiftModeEnabled,
} from '../lib/pos/shift-reconciliation';
import {
  buildQuickCashSuggestions,
  calculateCashChange,
  isWeightDecimalUnit,
  matchProductByBarcode,
  normalizeBarcodeCode,
  playScannerBeep,
  resolveManualCartQty,
  upsertCartItemNewestFirst,
  verticalSupportsBarcodeScanner,
} from '../lib/pos/barcode-scanner-engine';
import {
  lookupBarcodeForAutofill,
  type ResolvedBarcodeAutofill,
} from '../lib/catalog/barcode-catalog-lookup';
import {
  computePosCartLineMetrics,
  createHeldCartSnapshot,
  loadHeldCarts,
  saveHeldCarts,
  type HeldPosCart,
} from '../lib/pos/warung-ops-engine';
import {
  PAYMENT_CHANNELS,
  getPaymentChannelMeta,
  type AutoPaymentSession,
} from '../lib/pos/payment-verifier';
import type {
  Order,
  OrderMode,
  PaymentCategory,
  PaymentMethod,
  PaymentTransaction,
  Product,
  SelectedOrderModifier,
} from '../types/domain';

const BARBERSHOP_STYLISTS = [
  { id: 'stylist-raka', name: 'Raka (Senior Barber)', commissionRate: '0.3000', label: 'Raka · Senior Barber (Komisi 30%)' },
  { id: 'stylist-dina', name: 'Dina (Hair Stylist)', commissionRate: '0.2500', label: 'Dina · Hair Stylist (Komisi 25%)' },
  { id: 'stylist-bima', name: 'Bima (Junior Barber)', commissionRate: '0.2000', label: 'Bima · Junior Barber (Komisi 20%)' },
  { id: 'stylist-none', name: '', commissionRate: '0', label: 'Tanpa Kapster (Penjualan Produk Retail)' },
];

interface LocalCartItem {
  product: Product;
  qty: number;
  notes: string;
  variantId?: string;
  variantName?: string;
  variantPriceOverride?: string;
  selectedModifiers?: SelectedOrderModifier[];
  modifierUnitPriceOverride?: string;
}

function getCartItemKey(item: {
  product: { id: string };
  variantId?: string;
  selectedModifiers?: SelectedOrderModifier[];
  notes?: string;
}): string {
  const baseKey = item.variantId ? `${item.product.id}::${item.variantId}` : item.product.id;
  if (item.selectedModifiers && item.selectedModifiers.length > 0) {
    const sig = buildModifierSignature(item.selectedModifiers, item.notes);
    return `${baseKey}::mod:${sig}`;
  }
  return baseKey;
}

export function PosPage() {
  const {
    activeWorkspace,
    activeBranchId,
    session,
    navigate,
    completePosCheckout,
    autoPrintQueue,
    dismissAutoPrint,
    markReceiptPrinted,
    hasAddOn,
    openCashierShift,
    holdOpenBill,
    settleOpenBill,
    splitOpenBill,
    moveOrMergeTable,
    voidOrderWithAudit,
    addCrmCustomer,
    updateTenantProfile,
    updateTenantRegionalAndWa,
    recordSecurityAuditLog,
    regionalTaxRegistry,
  } = useApp();
  const systemFeedback = useSystemFeedback();
  const [checkoutProcessing, setCheckoutProcessing] = useState(false);
  const [checkoutJustSucceeded, setCheckoutJustSucceeded] = useState(false);
  const [checkoutStages, setCheckoutStages] = useState<ProcessStage[]>([]);

  const { tenant, products, categories, tables, customFields, recipes: productRecipes } =
    activeWorkspace;
  const priceTiers = activeWorkspace.priceTiers ?? [];
  const activePromos = useMemo(
    () => (activeWorkspace.promotions ?? []).filter((p) => isPromotionValidNow(p)),
    [activeWorkspace.promotions]
  );
  const crmCustomers = activeWorkspace.crmCustomers ?? [];
  const shifts = activeWorkspace.cashierShifts ?? [];
  const openShift = shifts.find((s) => s.status === 'OPEN') ?? null;
  const openBills = activeWorkspace.orders.filter(
    (o) => o.isOpenBill && o.paymentStatus === 'UNPAID'
  );
  const pendingQrCashOrders = activeWorkspace.orders.filter(
    (o) => o.orderSource === 'QR_SELF_ORDER' && o.paymentStatus === 'UNPAID'
  );
  const isOnline = useOnlineStatus();
  const canUseRestoAdvanced = hasAddOn('ADDON_RESTO_QR_KDS');
  const canUseNonCash = hasAddOn('ADDON_NON_CASH_PAYMENT');
  const canUseThermalPrint = hasAddOn('ADDON_THERMAL_RECEIPT');
  const hasPromoCrmPro = hasAddOn('ADDON_PROMO_CRM');
  const supportsPromoMenu = getVerticalMeta(tenant.vertical).supportsPromoMenu;
  const availablePosPaymentChannels = useMemo(
    () =>
      canUseNonCash
        ? PAYMENT_CHANNELS.filter(
            (c) => c.id === 'CASH' || c.id === 'QRIS_DYNAMIC' || c.id === 'SPLIT_CASH_QRIS'
          )
        : PAYMENT_CHANNELS.filter(
            (c) => c.id === 'CASH' || c.id === 'QRIS_STATIC' || c.id === 'SPLIT_CASH_QRIS'
          ),
    [canUseNonCash]
  );
  const isSingleOwnerLite = false;
  const displayBranchId =
    activeBranchId && activeBranchId !== 'ALL'
      ? activeBranchId
      : activeWorkspace.branches?.[0]?.id || tenant.id;
  const isWarung = tenant.vertical === 'WARUNG_SEMBAKO';
  const isTokoBuahSayur = tenant.vertical === 'TOKO_BUAH_SAYUR';
  const isTokoDupa = tenant.vertical === 'TOKO_DUPA_SEMBAHYANG';
  const isTokoFrozenFood = tenant.vertical === 'TOKO_FROZEN_FOOD';
  const isWeighingCapableVertical = isTokoBuahSayur || isTokoFrozenFood;
  const isNonBarcodeRetail = isTokoBuahSayur || isTokoDupa || isTokoFrozenFood;
  const isRetail =
    tenant.vertical === 'TOKO_RETAIL' ||
    tenant.vertical === 'TOKO_FASHION' ||
    tenant.vertical === 'TOKO_BANGUNAN' ||
    tenant.vertical === 'PET_SHOP';
  const isBarbershop =
    tenant.vertical === 'BARBERSHOP_SALON' ||
    tenant.vertical === 'BARBERSHOP' ||
    tenant.vertical === 'SALON_KECANTIKAN' ||
    tenant.vertical === 'SPA_WELLNESS';
  const isFnb =
    tenant.vertical === 'RESTORAN' ||
    tenant.vertical === 'KEDAI_MAKAN' ||
    tenant.vertical === 'BAKERY_CATERING';
  const isSearchFirst = isSearchFirstPosVertical(tenant.vertical);
  const supportsBarcodeScanner = verticalSupportsBarcodeScanner(tenant.vertical);
  const shiftModeEnabled = resolveCashierShiftModeEnabled(tenant);
  const showShiftToolbar = shiftModeEnabled || Boolean(openShift) || (isFnb && canUseRestoAdvanced);
  const liveShiftRecon = useMemo(
    () =>
      computeLiveShiftReconciliation({
        tenantName: tenant.name,
        shift: openShift,
        orders: activeWorkspace.orders,
        expenses: activeWorkspace.expenses,
      }),
    [tenant.name, openShift, activeWorkspace.orders, activeWorkspace.expenses]
  );

  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [cart, setCart] = useState<LocalCartItem[]>([]);
  const [mobileCartSheetOpen, setMobileCartSheetOpen] = useState(false);
  const [cartQtyDrafts, setCartQtyDrafts] = useState<Record<string, string>>({});
  const [draftQtys, setDraftQtys] = useState<Record<string, number>>({});
  const [customerName, setCustomerName] = useState('');
  const [selectedCrmId, setSelectedCrmId] = useState('');
  const [showCustomerPanel, setShowCustomerPanel] = useState(false);
  const [showDiscountPanel, setShowDiscountPanel] = useState(false);
  const [quickMemberOpen, setQuickMemberOpen] = useState(false);
  const [quickMemberName, setQuickMemberName] = useState('');
  const [quickMemberPhone, setQuickMemberPhone] = useState('');
  const [quickMemberNotes, setQuickMemberNotes] = useState('');
  const [weightPromptState, setWeightPromptState] = useState<{
    product: Product;
    sourceHint?: string;
  } | null>(null);
  const [shelfLabelModalOpen, setShelfLabelModalOpen] = useState(false);
  const [quickMemberSavedMsg, setQuickMemberSavedMsg] = useState<string | null>(null);
  const [orderMode, setOrderMode] = useState<OrderMode>('DINE_IN');
  const [selectedPromoId, setSelectedPromoId] = useState('');
  const [promoSelectionMode, setPromoSelectionMode] = useState<'AUTO' | 'MANUAL'>('AUTO');
  const [promoListModalOpen, setPromoListModalOpen] = useState(false);
  const [selectedTableId, setSelectedTableId] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const qTableId = new URLSearchParams(window.location.search).get('tableId');
      if (qTableId && tables.some((t) => t.id === qTableId)) {
        return qTableId;
      }
    }
    return tables[0]?.id ?? '';
  });
  const [selectedStylistId, setSelectedStylistId] = useState<string>(BARBERSHOP_STYLISTS[0].id);
  const [discountAmount, setDiscountAmount] = useState('0');
  const [manualDiscountMode, setManualDiscountMode] = useState<'FIXED' | 'PERCENT'>('FIXED');
  const [manualDiscountReason, setManualDiscountReason] = useState('');
  const [manualDiscountAuthorized, setManualDiscountAuthorized] = useState(false);
  const [manualDiscountPinModalOpen, setManualDiscountPinModalOpen] = useState(false);
  const [voidPinModalOpen, setVoidPinModalOpen] = useState(false);
  const managerPinRequired = shouldRequireManagerPin(tenant.settings, session);
  const [redeemLoyaltyEnabled, setRedeemLoyaltyEnabled] = useState(false);
  const [redeemLoyaltyPointsInput, setRedeemLoyaltyPointsInput] = useState('');
  const [kasbonPhoneInput, setKasbonPhoneInput] = useState('');
  const [kasbonError, setKasbonError] = useState<string | null>(null);
  const [cashTenderedInput, setCashTenderedInput] = useState('');
  const [lastOrderChangeAmount, setLastOrderChangeAmount] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [staticQrisModalOpen, setStaticQrisModalOpen] = useState(false);
  const [splitPaymentModalOpen, setSplitPaymentModalOpen] = useState(false);
  const [edcTransferModalOpen, setEdcTransferModalOpen] = useState(false);
  const [variantPickerProduct, setVariantPickerProduct] = useState<Product | null>(null);
  const [modifierPickerState, setModifierPickerState] = useState<{
    product: Product;
    editingCartKey?: string;
    initialQty?: number;
    initialSelectedModifiers?: SelectedOrderModifier[];
    initialNotes?: string;
  } | null>(null);
  const [posFullscreen, setPosFullscreen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [waShareReceiptOrder, setWaShareReceiptOrder] = useState<Order | null>(null);
  // Warung Sembako and Paket LITE default to NO-PRINT receipt
  const [autoPrintReceipt, setAutoPrintReceipt] = useState<boolean>(
    tenant.vertical !== 'WARUNG_SEMBAKO' && canUseThermalPrint
  );
  const waPolicy = useMemo(
    () =>
      evaluateWhatsappSendingPolicy({
        businessWhatsappNumber: tenant.settings?.businessWhatsappNumber,
        hasFonnte: hasAddOn('ADDON_WA_FONNTE'),
        preferredChannel: tenant.settings?.whatsappChannelMode,
      }),
    [tenant.settings?.businessWhatsappNumber, tenant.settings?.whatsappChannelMode, hasAddOn]
  );
  const canOpenSettings = canAccessRouteWithStaffPermissions('/settings/custom-fields', session);
  const [lastCompletedOrder, setLastCompletedOrder] = useState<Order | null>(null);
  const [fonnteOrder, setFonnteOrder] = useState<Order | null>(null);
  const [directWaOrder, setDirectWaOrder] = useState<Order | null>(null);
  const [closingModalOpen, setClosingModalOpen] = useState(false);
  const [waReminderModalOpen, setWaReminderModalOpen] = useState(false);
  const [orderCustomAttrs, setOrderCustomAttrs] = useState<Record<string, string>>({});
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanToast, setScanToast] = useState<string | null>(null);
  const [unknownScannedBarcode, setUnknownScannedBarcode] = useState<string | null>(null);
  const [quickAddBarcodeModalCode, setQuickAddBarcodeModalCode] = useState<string | null>(null);
  const [precheckBarcodeLoading, setPrecheckBarcodeLoading] = useState<string | null>(null);
  const [quickAddPrecheckedResult, setQuickAddPrecheckedResult] = useState<{
    barcode: string;
    resolved: ResolvedBarcodeAutofill;
  } | null>(null);
  const [heldCarts, setHeldCarts] = useState<HeldPosCart[]>(() => loadHeldCarts(tenant.id));
  const [showHeldCartsPanel, setShowHeldCartsPanel] = useState(false);
  const [lastScannedProductId, setLastScannedProductId] = useState<string | null>(null);
  const [receiptOrder, setReceiptOrder] = useState<Order | null>(null);
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});
  const [isCheckoutBtnVisible, setIsCheckoutBtnVisible] = useState(false);
  const checkoutBtnRef = useRef<HTMLButtonElement | null>(null);
  const scanToastTimerRef = useRef<number | null>(null);
  // Zero-token Non-Cash Automatic Verification & Multi-Provider Gateway Session State
  const [paymentSession, setPaymentSession] = useState<AutoPaymentSession | null>(null);
  const [gatewayTxn, setGatewayTxn] = useState<PaymentTransaction | null>(null);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentSessionLoading, setPaymentSessionLoading] = useState(false);
  const [paymentVerifying, setPaymentVerifying] = useState(false);
  const [paymentVerifyError, setPaymentVerifyError] = useState<string | null>(null);
  // Shift & Open Bill Modals
  const [shiftModalOpen, setShiftModalOpen] = useState(false);
  const [openingCashInput, setOpeningCashInput] = useState('200000');
  const [openBillsModalOpen, setOpenBillsModalOpen] = useState(false);
  const [moveBillOrder, setMoveBillOrder] = useState<Order | null>(null);
  const [moveTargetTableId, setMoveTargetTableId] = useState('');
  const [voidTargetOrder, setVoidTargetOrder] = useState<Order | null>(null);
  const [voidReason, setVoidReason] = useState('');

  const showTimedToast = useCallback(
    (message: string, durationMs = 3500, unknownCode: string | null = null) => {
      setScanToast(message);
      setUnknownScannedBarcode(unknownCode);
      if (scanToastTimerRef.current) {
        window.clearTimeout(scanToastTimerRef.current);
      }
      scanToastTimerRef.current = window.setTimeout(() => {
        setScanToast(null);
        setUnknownScannedBarcode(null);
        scanToastTimerRef.current = null;
      }, durationMs);
    },
    []
  );

  // Pre-check Master Catalog DB FIRST when clicking "Tambah ke Katalog" from POS
  const handleOpenQuickAddFromPos = useCallback(
    async (rawCode: string) => {
      const normalized = normalizeBarcodeCode(rawCode) || rawCode.trim();
      if (!normalized) return;

      setPrecheckBarcodeLoading(normalized);
      setScanToast(`Mengecek barcode ${normalized} di Katalog Master Lokal...`);
      try {
        const resolved = await lookupBarcodeForAutofill({
          barcode: normalized,
          workspace: activeWorkspace,
          authToken: session.token,
        });

        // If already registered in this store (e.g. matching leading-zero variant), add directly to cart
        if (resolved.source === 'STORE_EXISTING' && resolved.existingStoreProduct) {
          const existingProd = resolved.existingStoreProduct;
          setCart((prev) => upsertCartItemNewestFirst(prev, existingProd, 1));
          setLastScannedProductId(existingProd.id);
          playScannerBeep('success');
          showTimedToast(
            `"${existingProd.name}" sudah ada di katalog toko — langsung ditambahkan ke keranjang.`,
            3500
          );
          return;
        }

        setScanToast(null);
        setUnknownScannedBarcode(null);
        setQuickAddPrecheckedResult({ barcode: normalized, resolved });
        setQuickAddBarcodeModalCode(normalized);
      } catch {
        setScanToast(null);
        setUnknownScannedBarcode(null);
        setQuickAddPrecheckedResult(null);
        setQuickAddBarcodeModalCode(normalized);
      } finally {
        setPrecheckBarcodeLoading(null);
      }
    },
    [activeWorkspace, session.token, showTimedToast]
  );

  useEffect(() => {
    return () => {
      if (scanToastTimerRef.current) {
        window.clearTimeout(scanToastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const target = checkoutBtnRef.current;
    if (cart.length === 0 || !target || typeof IntersectionObserver === 'undefined') {
      setIsCheckoutBtnVisible(false);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsCheckoutBtnVisible(Boolean(entry?.isIntersecting));
      },
      { threshold: 0.25 }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [cart.length]);

  // Keep paymentMethod aligned with active channels: QRIS_STATIC works even without Dynamic QRIS add-on
  useEffect(() => {
    if (paymentMethod === 'QRIS_DYNAMIC' && (!canUseNonCash || !isOnline)) {
      setPaymentMethod('CASH');
    } else if (paymentMethod === 'QRIS_STATIC' && canUseNonCash) {
      setPaymentMethod('QRIS_DYNAMIC');
    }
  }, [canUseNonCash, isOnline, paymentMethod]);

  useEffect(() => {
    if (!canUseThermalPrint && autoPrintReceipt) {
      setAutoPrintReceipt(false);
    }
  }, [canUseThermalPrint, autoPrintReceipt]);

  // Reset local POS state cleanly when switching tenant
  useEffect(() => {
    setCart([]);
    setCartQtyDrafts({});
    setDraftQtys({});
    setSelectedCategoryId('ALL');
    setSearchQuery('');
    setSelectedTableId(tables[0]?.id ?? '');
    setSelectedPromoId('');
    setPromoSelectionMode('AUTO');
    setDiscountAmount('0');
    setCashTenderedInput('');
    setLastOrderChangeAmount(null);
    setOrderCustomAttrs({});
    setAutoPrintReceipt(tenant.vertical !== 'WARUNG_SEMBAKO' && canUseThermalPrint);
    setLastCompletedOrder(null);
    setLastScannedProductId(null);
    setPaymentSession(null);
    setPaymentModalOpen(false);
    setShowCustomerPanel(false);
    setShowDiscountPanel(false);
    setUnknownScannedBarcode(null);
    setQuickAddBarcodeModalCode(null);
    setHeldCarts(loadHeldCarts(tenant.id));
    setShowHeldCartsPanel(false);
  }, [tenant.id, tenant.vertical, tables, canUseThermalPrint]);

  const sellableProducts = useMemo(
    () => products.filter((p) => p.itemType !== 'RAW_MATERIAL' && p.isAvailable),
    [products]
  );

  const filteredProducts = useMemo(
    () =>
      filterPosProducts({
        vertical: tenant.vertical,
        sellableProducts,
        searchQuery,
        selectedCategoryId,
      }),
    [tenant.vertical, sellableProducts, searchQuery, selectedCategoryId]
  );

  const cartEntries = useMemo(
    () =>
      cart.map((c) => ({ productId: c.product.id, qty: c.qty })),
    [cart]
  );

  const getDraftQty = (productId: string) => draftQtys[productId] ?? 1;

  const setDraftQty = (productId: string, nextVal: number) => {
    const clean = Number.isFinite(nextVal) ? Math.max(1, Math.floor(nextVal)) : 1;
    setDraftQtys((prev) => ({ ...prev, [productId]: clean }));
  };

  const addToCart = useCallback(
    (
      product: Product,
      qtyToAdd = 1,
      variant?: ProductVariantItem
    ): { ok: boolean; newQty: number; reason?: string } => {
      if (!variant && product.variantMatrix && product.variantMatrix.length > 0) {
        setVariantPickerProduct(product);
        return { ok: true, newQty: 0 };
      }

      if (!variant && hasActiveModifierGroups(product)) {
        setModifierPickerState({
          product,
          initialQty: Math.max(1, Math.floor(qtyToAdd || 1)),
        });
        return { ok: true, newQty: 0 };
      }

      const allowDecimal = isWeightDecimalUnit(product.unit);
      const safeQty = allowDecimal
        ? Number.isFinite(qtyToAdd) && qtyToAdd > 0
          ? new Decimal(qtyToAdd).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber()
          : 1
        : Math.max(1, Math.floor(qtyToAdd));
      const targetKey = variant ? `${product.id}::${variant.id}` : product.id;
      const existingItem = cart.find((c) => getCartItemKey(c) === targetKey);
      const baseQtyToAdd = safeQty;

      if (variant && product.itemType === 'RETAIL_GOODS') {
        const variantAvail = new Decimal(variant.stockQty || '0').minus(existingItem?.qty ?? 0);
        if (variantAvail.lt(baseQtyToAdd)) {
          triggerHaptic('warning');
          const msg = `Stok varian "${product.name} (${variant.name})" tersisa ${variantAvail.toFixed(0)} ${product.unit}.`;
          showTimedToast(msg, 3500);
          return { ok: false, newQty: existingItem?.qty ?? 0, reason: msg };
        }
      } else {
        const live = computeLivePosStock({
          product,
          allProducts: products,
          productRecipes,
          cart: cartEntries,
          draftQty: baseQtyToAdd,
        });

        if (live.tracksStock && live.exceedsStock) {
          triggerHaptic('warning');
          const stockStr = allowDecimal
            ? live.availableAfterCart.toDecimalPlaces(2).toString()
            : live.availableAfterCart.toFixed(0);
          const msg = `Stok "${product.name}" tidak cukup (tersisa ${stockStr} ${live.unitLabel}).`;
          showTimedToast(msg, 3500);
          return { ok: false, newQty: existingItem?.qty ?? 0, reason: msg };
        }
      }

      const nextQty = new Decimal(existingItem?.qty ?? 0)
        .plus(safeQty)
        .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
        .toNumber();

      if (variant) {
        const variantPrice = getEffectiveVariantPrice(product, variant);
        setCart((prev) => {
          const idx = prev.findIndex((i) => getCartItemKey(i) === targetKey);
          if (idx >= 0) {
            const updated: LocalCartItem = { ...prev[idx], qty: nextQty };
            return [updated, ...prev.filter((_, i) => i !== idx)];
          }
          return [
            {
              product,
              qty: safeQty,
              notes: '',
              variantId: variant.id,
              variantName: variant.name,
              variantPriceOverride: variantPrice,
            },
            ...prev,
          ];
        });
      } else {
        setCart((prev) => upsertCartItemNewestFirst(prev, product, safeQty));
      }
      setLastScannedProductId(product.id);
      triggerHaptic('light');

      // Reset draft qty back to 1 after adding to cart
      setDraftQtys((prev) => ({ ...prev, [product.id]: 1 }));
      return { ok: true, newQty: nextQty };
    },
    [cart, products, productRecipes, cartEntries, showTimedToast]
  );

  const handleConfirmPosModifier = useCallback(
    (product: Product, result: ModifierPickerResult) => {
      const editingKey = modifierPickerState?.editingCartKey;
      const existingEditing = editingKey
        ? cart.find((c) => getCartItemKey(c) === editingKey)
        : undefined;
      const deltaQtyForStock = existingEditing
        ? Math.max(0, result.qty - existingEditing.qty)
        : result.qty;

      if (deltaQtyForStock > 0) {
        const live = computeLivePosStock({
          product,
          allProducts: products,
          productRecipes,
          cart: cartEntries,
          draftQty: deltaQtyForStock,
        });
        if (live.tracksStock && live.exceedsStock) {
          triggerHaptic('warning');
          showTimedToast(
            `Stok "${product.name}" tidak cukup (tersisa ${live.availableAfterCart.toFixed(0)} ${live.unitLabel}).`,
            3500
          );
          return;
        }
      }

      const candidateItem: LocalCartItem = {
        product,
        qty: result.qty,
        notes: result.notes,
        selectedModifiers: result.selectedModifiers,
        modifierUnitPriceOverride: result.effectiveUnitPrice,
      };
      const nextKey = getCartItemKey(candidateItem);

      setCart((prev) => {
        const withoutEditing = editingKey
          ? prev.filter((item) => getCartItemKey(item) !== editingKey)
          : prev;
        const matchIdx = withoutEditing.findIndex((item) => getCartItemKey(item) === nextKey);
        if (matchIdx >= 0) {
          const matched = withoutEditing[matchIdx];
          const merged: LocalCartItem = {
            ...matched,
            qty: editingKey ? result.qty : matched.qty + result.qty,
            notes: result.notes,
            selectedModifiers: result.selectedModifiers,
            modifierUnitPriceOverride: result.effectiveUnitPrice,
          };
          return [merged, ...withoutEditing.filter((_, i) => i !== matchIdx)];
        }
        return [candidateItem, ...withoutEditing];
      });

      setLastScannedProductId(product.id);
      triggerHaptic('light');
      setDraftQtys((prev) => ({ ...prev, [product.id]: 1 }));
      setModifierPickerState(null);
    },
    [cart, cartEntries, modifierPickerState?.editingCartKey, productRecipes, products, showTimedToast]
  );

  const handleBarcodeMatch = useCallback(
    (code: string, source: ScanSource = 'MANUAL'): BarcodeScanFeedback => {
      const clean = code.trim();
      const resolved = resolvePosBarcodeInput({
        products: sellableProducts,
        rawCode: clean,
        promptWeightForShelfItems: isWeighingCapableVertical,
      });

      if (resolved.kind === 'SCALE_BARCODE_AUTO_WEIGHT') {
        const { product: matched, weightKg, weightGrams } = resolved;
        const added = addToCart(matched, weightKg);
        if (added.ok) {
          triggerHaptic('success');
          setLastScannedProductId(matched.id);
          setUnknownScannedBarcode(null);
          setSearchQuery('');
          const lineTotal = new Decimal(matched.sellingPrice)
            .times(weightKg)
            .toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
          showTimedToast(
            `Stiker timbangan terbaca: ${matched.name} · ${weightKg} kg (${weightGrams.toLocaleString('id-ID')} g · ${formatRupiah(lineTotal)})`
          );
          if (source === 'HARDWARE_HID') {
            playScannerBeep('success');
          }
          return {
            ok: true,
            code: clean,
            title: `+${weightKg} kg ${matched.name}`,
            detail: `${weightGrams.toLocaleString('id-ID')} g · ${formatRupiah(lineTotal)}`,
            cartQty: added.newQty,
          };
        }
        return {
          ok: false,
          code: clean,
          title: `Stok ${matched.name} tidak mencukupi`,
          detail: added.reason,
          cartQty: added.newQty,
        };
      }

      if (resolved.kind === 'SHELF_BARCODE_NEEDS_WEIGHT') {
        const matched = resolved.product;
        setUnknownScannedBarcode(null);
        setSearchQuery('');
        setScannerOpen(false);
        setWeightPromptState({
          product: matched,
          sourceHint: `Kode rak / PLU ${matched.pluCode || matched.sku} terbaca. Masukkan berat hasil timbangan di kasir.`,
        });
        if (source === 'HARDWARE_HID') {
          playScannerBeep('handoff');
        }
        return {
          ok: true,
          code: clean,
          title: `Timbang: ${matched.name}`,
          detail: `Masukkan berat timbangan (${formatRupiah(matched.sellingPrice)}/${matched.unit})`,
        };
      }

      if (resolved.kind === 'SCALE_PLU_NOT_FOUND') {
        const errMsg = `Stiker timbangan PLU ${resolved.pluCode} (${resolved.weightGrams} g) belum terdaftar di katalog ${tenant.name}.`;
        showTimedToast(errMsg, 7000, clean);
        if (source === 'HARDWARE_HID') {
          playScannerBeep('error');
        }
        return {
          ok: false,
          isNotFound: true,
          code: clean,
          title: `PLU timbangan ${resolved.pluCode} belum terdaftar`,
          detail: `Berat terbaca ${resolved.weightKg} kg (${resolved.weightGrams} g). Atur Kode PLU ${resolved.pluCode} pada produk di katalog.`,
        };
      }

      if (resolved.kind === 'STANDARD_PRODUCT') {
        const matched = resolved.product;
        const added = addToCart(matched, 1);
        if (added.ok) {
          triggerHaptic('success');
        }
        if (!added.ok) {
          return {
            ok: false,
            code: clean,
            title: `Stok ${matched.name} tidak mencukupi`,
            detail: added.reason,
            cartQty: added.newQty,
          };
        }
        setLastScannedProductId(matched.id);
        setUnknownScannedBarcode(null);
        // Clear search bar if it had a partial barcode from HID gun so catalog stays clean
        setSearchQuery('');
        const sourceLabel =
          source === 'HARDWARE_HID'
            ? 'Scanner USB/BT'
            : source === 'CAMERA'
            ? 'Kamera'
            : 'Scan';
        showTimedToast(`${sourceLabel}: +1 ${matched.name} (${formatRupiah(matched.sellingPrice)})`);
        if (source === 'HARDWARE_HID') {
          playScannerBeep('success');
        }
        return {
          ok: true,
          code: clean,
          title: `+1 ${matched.name}`,
          detail: `${formatRupiah(matched.sellingPrice)} · Kode ${matched.barcodeQr || matched.sku}`,
          cartQty: added.newQty,
        };
      }

      const errMsg = `Kode "${clean}" belum ada di katalog ${tenant.name}.`;
      showTimedToast(errMsg, 7000, clean);
      if (source === 'HARDWARE_HID') {
        playScannerBeep('error');
      }
      return {
        ok: false,
        isNotFound: true,
        code: clean,
        title: `Kode "${clean}" belum terdaftar`,
        detail: 'Ketuk Tambah ke Katalog untuk langsung mendaftarkan barang ini.',
      };
    },
    [sellableProducts, isWeighingCapableVertical, addToCart, showTimedToast, tenant.name]
  );

  // Unified Hardware Barcode Scanner (USB / Bluetooth HID) — works across ALL barcode-capable UMKM verticals!
  const anyModalBlockingHid =
    scannerOpen ||
    paymentModalOpen ||
    shiftModalOpen ||
    openBillsModalOpen ||
    closingModalOpen ||
    shelfLabelModalOpen ||
    edcTransferModalOpen ||
    variantPickerProduct !== null ||
    modifierPickerState !== null ||
    weightPromptState !== null ||
    quickAddBarcodeModalCode !== null;

  const {
    scanMode,
    setScanMode,
    hardwareDetected,
    hardwareDeviceLabel,
  } = useHardwareBarcodeScanner({
    enabled: supportsBarcodeScanner && !anyModalBlockingHid,
    onHardwareScan: (code) => {
      handleBarcodeMatch(code, 'HARDWARE_HID');
    },
  });

  const handleHardwareAutoSwitchFromCamera = useCallback(
    (code: string) => {
      setScanMode('HARDWARE_HID');
      const res = handleBarcodeMatch(code, 'HARDWARE_HID');
      showTimedToast(
        res.ok
          ? `Alat Scanner USB/Bluetooth terdeteksi — kamera dimatikan otomatis. ${res.title}`
          : `Alat Scanner USB/Bluetooth terdeteksi — kamera dimatikan otomatis. ${res.title}`,
        4500
      );
    },
    [handleBarcodeMatch, setScanMode, showTimedToast]
  );

  const updateQty = (cartKey: string, delta: number) => {
    const cartItem = cart.find((c) => getCartItemKey(c) === cartKey);
    if (delta > 0 && cartItem) {
      const target = products.find((p) => p.id === cartItem.product.id);
      if (target) {
        if (cartItem.variantId && target.variantMatrix && target.itemType === 'RETAIL_GOODS') {
          const variant = target.variantMatrix.find((v) => v.id === cartItem.variantId);
          if (variant && new Decimal(variant.stockQty || '0').lt(cartItem.qty + delta)) {
            showTimedToast(
              `Stok varian "${target.name} (${variant.name})" tersisa ${variant.stockQty} ${target.unit}.`,
              3500
            );
            return;
          }
        } else {
          const allowDecimal = isWeightDecimalUnit(target.unit);
          const live = computeLivePosStock({
            product: target,
            allProducts: products,
            productRecipes,
            cart: cartEntries,
            draftQty: delta,
          });
          if (live.tracksStock && live.exceedsStock) {
            const stockStr = allowDecimal
              ? live.availableAfterCart.toDecimalPlaces(2).toString()
              : live.availableAfterCart.toFixed(0);
            showTimedToast(
              `Stok "${target.name}" tidak mencukupi untuk ditambah lagi (sisa ${stockStr} ${live.unitLabel}).`,
              3500
            );
            return;
          }
        }
      }
    }
    setCart((prev) =>
      prev
        .map((item) =>
          getCartItemKey(item) === cartKey
            ? {
                ...item,
                qty: new Decimal(item.qty)
                  .plus(delta)
                  .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
                  .toNumber(),
              }
            : item
        )
        .filter((item) => item.qty > 0)
    );
    setCartQtyDrafts((prev) => {
      if (!(cartKey in prev)) return prev;
      const next = { ...prev };
      delete next[cartKey];
      return next;
    });
  };

  const setCartItemQty = (
    cartKey: string,
    rawInput: string,
    opts?: { commit?: boolean }
  ) => {
    const commit = Boolean(opts?.commit);
    const cartItem = cart.find((c) => getCartItemKey(c) === cartKey);
    const target = cartItem ? products.find((p) => p.id === cartItem.product.id) : undefined;
    if (!cartItem || !target) return;

    const allowDecimal = isWeightDecimalUnit(target.unit);
    const sanitized = allowDecimal
      ? rawInput
          .replace(/,/g, '.')
          .replace(/[^\d.]/g, '')
          .replace(/^(\d*\.\d*).*$/, '$1')
      : rawInput.replace(/[^\d]/g, '');

    const activeUnitLabel = target.unit || 'pcs';

    // Compute total available stock for this product excluding its current cart line
    const otherCartEntries = cart
      .filter((c) => getCartItemKey(c) !== cartKey)
      .map((c) => ({ productId: c.product.id, qty: c.qty }));
    const live = computeLivePosStock({
      product: target,
      allProducts: products,
      productRecipes,
      cart: otherCartEntries,
      draftQty: allowDecimal ? 0.01 : 1,
    });
    const maxAvailableQty = live.availableAfterCart.toNumber();

    if (!commit) {
      setCartQtyDrafts((prev) => ({ ...prev, [cartKey]: sanitized }));
      if (!sanitized || sanitized === '0' || sanitized === '0.' || sanitized.endsWith('.')) return;

      const resolved = resolveManualCartQty({
        rawInput: sanitized,
        currentQty: cartItem.qty,
        tracksStock: live.tracksStock,
        maxAvailableQty,
        allowDecimal,
      });

      if (resolved.action === 'SET') {
        setCart((prev) =>
          prev.map((item) =>
            getCartItemKey(item) === cartKey ? { ...item, qty: resolved.qty } : item
          )
        );
        if (resolved.clampedToStock) {
          setCartQtyDrafts((prev) => ({ ...prev, [cartKey]: String(resolved.qty) }));
          showTimedToast(
            `Stok "${target.name}" tersisa ${resolved.qty} ${activeUnitLabel}. Jumlah disesuaikan otomatis.`,
            3500
          );
        }
      }
      return;
    }

    setCartQtyDrafts((prev) => {
      if (!(cartKey in prev)) return prev;
      const next = { ...prev };
      delete next[cartKey];
      return next;
    });

    const resolved = resolveManualCartQty({
      rawInput: sanitized,
      currentQty: cartItem.qty,
      tracksStock: live.tracksStock,
      maxAvailableQty,
      allowDecimal,
    });

    if (resolved.action === 'REMOVE') {
      setCart((prev) => prev.filter((item) => getCartItemKey(item) !== cartKey));
      showTimedToast(`"${target.name}" dihapus dari keranjang.`, 2500);
      return;
    }

    if (resolved.action === 'SET') {
      setCart((prev) =>
        prev.map((item) =>
          getCartItemKey(item) === cartKey ? { ...item, qty: resolved.qty } : item
        )
      );
      if (resolved.clampedToStock) {
        showTimedToast(
          `Stok "${target.name}" tersisa ${resolved.qty} ${activeUnitLabel}. Jumlah disesuaikan otomatis.`,
          3500
        );
      }
    }
  };

  const updateNotes = (cartKey: string, notes: string) => {
    setCart((prev) =>
      prev.map((item) => (getCartItemKey(item) === cartKey ? { ...item, notes } : item))
    );
  };

  // Real-time Decimal.js cart calculation with automatic Wholesale PriceTier resolution (Eceran vs Grosir)
  const pricedCart = useMemo(
    () =>
      cart.map((item) => {
        const metrics = computePosCartLineMetrics({
          product: item.product,
          qty: item.qty,
          unitMode: 'BASE',
          priceTiers,
        });
        const effectiveUnitPrice =
          item.modifierUnitPriceOverride || item.variantPriceOverride || metrics.effectiveUnitPrice;
        return {
          ...item,
          cartKey: getCartItemKey(item),
          unitLabel: metrics.unitLabel,
          effectiveUnitPrice,
          appliedTierLabel:
            !item.modifierUnitPriceOverride && !item.variantPriceOverride && metrics.isWholesaleApplied
              ? 'Harga Grosir'
              : null,
        };
      }),
    [cart, priceTiers]
  );

  const subtotalDecimal = useMemo(
    () =>
      pricedCart.reduce(
        (sum, item) => sum.plus(new Decimal(item.effectiveUnitPrice).times(item.qty)),
        new Decimal(0)
      ),
    [pricedCart]
  );

  const cartPromoItems = useMemo(
    () =>
      pricedCart.map((c) => ({
        productId: c.product.id,
        qty: String(c.qty),
        unitPrice: c.effectiveUnitPrice,
      })),
    [pricedCart]
  );

  const evaluatedPromos = useMemo(
    () =>
      evaluateAllPromotionsForCart({
        promotions: activeWorkspace.promotions ?? [],
        subtotal: subtotalDecimal.toFixed(4),
        items: cartPromoItems,
      }),
    [activeWorkspace.promotions, subtotalDecimal, cartPromoItems]
  );

  const eligiblePromoCount = useMemo(
    () => evaluatedPromos.filter((p) => p.isEligible).length,
    [evaluatedPromos]
  );

  const bestAutoPromo = useMemo(
    () =>
      findBestAutoApplicablePromotion({
        promotions: activePromos,
        subtotal: subtotalDecimal.toFixed(4),
        items: cartPromoItems,
      }),
    [activePromos, subtotalDecimal, cartPromoItems]
  );

  const selectedPromo = useMemo(() => {
    if (promoSelectionMode === 'MANUAL') {
      return activePromos.find((p) => p.id === selectedPromoId) ?? null;
    }
    return bestAutoPromo?.promo ?? null;
  }, [promoSelectionMode, activePromos, selectedPromoId, bestAutoPromo]);

  const selectedCrmCustomer = useMemo(
    () => (selectedCrmId ? crmCustomers.find((c) => c.id === selectedCrmId) ?? null : null),
    [selectedCrmId, crmCustomers]
  );

  const loyaltyConfig = useMemo(
    () => resolveLoyaltyConfig(tenant.settings?.loyaltyProgram),
    [tenant.settings?.loyaltyProgram]
  );

  const totals = useMemo(() => {
    const subtotal = subtotalDecimal;
    const promoDisc = new Decimal(
      calculatePromotionDiscount({
        promo: selectedPromo,
        subtotal: subtotal.toFixed(4),
        items: cartPromoItems,
      })
    );
    const subtotalAfterPromo = Decimal.max(new Decimal(0), subtotal.minus(promoDisc));
    const manualDisc = new Decimal(
      calculateManualPosDiscount({
        subtotalAfterPromo: subtotalAfterPromo.toFixed(4),
        mode: manualDiscountMode,
        value: discountAmount,
      })
    );
    const baseDiscount = Decimal.min(subtotal, promoDisc.plus(manualDisc));

    const loyaltyEval = selectedCrmCustomer
      ? calculateLoyaltyRedemption({
          availablePoints: selectedCrmCustomer.loyaltyPoints,
          requestedPoints:
            redeemLoyaltyPointsInput.trim() !== ''
              ? Number(redeemLoyaltyPointsInput)
              : null,
          subtotal: subtotal.toFixed(4),
          existingDiscount: baseDiscount.toFixed(4),
          config: loyaltyConfig,
        })
      : null;

    const loyaltyPointsUsed =
      redeemLoyaltyEnabled && loyaltyEval?.canRedeem ? loyaltyEval.pointsUsed : 0;
    const loyaltyDisc =
      redeemLoyaltyEnabled && loyaltyEval?.canRedeem
        ? new Decimal(loyaltyEval.discountAmount)
        : new Decimal(0);

    const discount = Decimal.min(subtotal, baseDiscount.plus(loyaltyDisc));
    const serviceCharge = subtotal
      .minus(discount)
      .times(new Decimal(tenant.serviceChargeRate || '0'))
      .toDecimalPlaces(0, Decimal.ROUND_HALF_UP);

    const tax = calculateOrderTax({
      vertical: tenant.vertical,
      isPkp: tenant.isPkp,
      items: pricedCart.map((c) => ({
        lineSubtotal: new Decimal(c.effectiveUnitPrice).times(c.qty).toFixed(4),
        isLuxuryGoods: c.product.isLuxuryGoods,
        isTaxExempt: c.product.isTaxExempt,
      })),
      discountAmount: discount.toFixed(4),
      serviceCharge: serviceCharge.toFixed(4),
      regionalTax: tenant.settings.regionalTax,
      regionalTaxRegistry,
    });

    const grandTotal = subtotal.minus(discount).plus(serviceCharge).plus(new Decimal(tax.taxAmount));
    return {
      subtotal,
      promoDisc,
      manualDisc,
      loyaltyEval,
      loyaltyPointsUsed,
      loyaltyDisc,
      discount,
      serviceCharge,
      tax,
      grandTotal,
    };
  }, [
    subtotalDecimal,
    pricedCart,
    cartPromoItems,
    selectedPromo,
    discountAmount,
    manualDiscountMode,
    selectedCrmCustomer,
    loyaltyConfig,
    redeemLoyaltyEnabled,
    redeemLoyaltyPointsInput,
    tenant,
    regionalTaxRegistry,
  ]);

  const quickCashSuggestions = useMemo(
    () => buildQuickCashSuggestions(totals.grandTotal),
    [totals.grandTotal]
  );

  const cashChangeInfo = useMemo(
    () => calculateCashChange(totals.grandTotal, cashTenderedInput),
    [totals.grandTotal, cashTenderedInput]
  );

  const orderCustomFields = customFields.filter((f) => f.targetEntity === 'orders');

  const resetPosForNewTransaction = (opts?: {
    keepCompletedBanner?: Order | null;
    keepChangeAmount?: string | null;
  }) => {
    setCart([]);
    setMobileCartSheetOpen(false);
    setCartQtyDrafts({});
    setDraftQtys({});
    setSearchQuery('');
    setSelectedCategoryId('ALL');
    setCustomerName('');
    setSelectedCrmId('');
    setKasbonPhoneInput('');
    setKasbonError(null);
    setSelectedPromoId('');
    setPromoSelectionMode('AUTO');
    setDiscountAmount('0');
    setManualDiscountMode('FIXED');
    setManualDiscountReason('');
    setRedeemLoyaltyEnabled(false);
    setRedeemLoyaltyPointsInput('');
    setCashTenderedInput('');
    setShowCustomerPanel(false);
    setShowDiscountPanel(false);
    setManualDiscountAuthorized(false);
    setLastScannedProductId(null);
    setOrderCustomAttrs({});
    setOrderMode('DINE_IN');
    setPaymentMethod('CASH');
    setPaymentModalOpen(false);
    setPaymentSession(null);
    setGatewayTxn(null);
    setPaymentVerifyError(null);
    if (opts && 'keepCompletedBanner' in opts) {
      setLastCompletedOrder(opts.keepCompletedBanner ?? null);
    } else {
      setLastCompletedOrder(null);
    }
    if (opts && 'keepChangeAmount' in opts) {
      setLastOrderChangeAmount(opts.keepChangeAmount ?? null);
    } else {
      setLastOrderChangeAmount(null);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const playCashierChime = () => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      [587.33, 880].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, ctx.currentTime + i * 0.12);
        g.gain.setValueAtTime(0.001, ctx.currentTime + i * 0.12);
        g.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + i * 0.12 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.12 + 0.28);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(ctx.currentTime + i * 0.12);
        osc.stop(ctx.currentTime + i * 0.12 + 0.3);
      });
    } catch {
      // Ignore audio autoplay block
    }
  };

  const finalizeOrderCheckout = (
    gatewayRefId?: string,
    splitPayment?: { cashAmount: string; qrisAmount?: string },
    paymentNote?: string
  ) => {
    if (!cart.length) return;
    const chosenTable = tables.find((t) => t.id === selectedTableId);
    const chosenStylist = isBarbershop
      ? BARBERSHOP_STYLISTS.find((s) => s.id === selectedStylistId)
      : undefined;
    const matchedCrm = selectedCrmId
      ? crmCustomers.find((c) => c.id === selectedCrmId)
      : undefined;
    const created = completePosCheckout({
      cart: pricedCart.map((c) => ({
        productId: c.product.id,
        qty: c.qty,
        notes: c.notes.trim() || undefined,
        unitPriceOverride: c.effectiveUnitPrice,
        variantId: c.variantId,
        variantName: c.variantName,
        selectedModifiers: c.selectedModifiers,
      })),
      paymentMethod,
      gatewayRefId,
      paymentNote,
      splitPayment,
      stylistName: chosenStylist?.name || undefined,
      stylistCommissionRate:
        chosenStylist && chosenStylist.name ? chosenStylist.commissionRate : undefined,
      customerId: matchedCrm?.id,
      customerPhoneWa: matchedCrm?.phoneWa || kasbonPhoneInput.trim() || undefined,
      customerName:
        customerName.trim() || (chosenTable ? `Meja ${chosenTable.tableNumber}` : 'Pelanggan Umum'),
      tableId: isFnb && orderMode === 'DINE_IN' ? chosenTable?.id ?? null : null,
      tableNumber: isFnb && orderMode === 'DINE_IN' ? chosenTable?.tableNumber : undefined,
      discountAmount: totals.discount.toFixed(4),
      loyaltyPointsRedeemed: totals.loyaltyPointsUsed,
      loyaltyDiscountAmount: totals.loyaltyDisc.toFixed(4),
      customAttributes: {
        ...orderCustomAttrs,
        orderMode,
        ...(selectedPromo && totals.promoDisc.gt(0) ? { promoCode: selectedPromo.code ?? selectedPromo.name } : {}),
        ...(totals.manualDisc.gt(0) && manualDiscountReason.trim()
          ? { manualDiscountReason: manualDiscountReason.trim() }
          : {}),
        ...(totals.loyaltyPointsUsed > 0
          ? { loyaltyPointsRedeemed: totals.loyaltyPointsUsed }
          : {}),
        ...(chosenStylist?.name ? { stylistName: chosenStylist.name } : {}),
      },
    });

    playCashierChime();
    triggerHaptic('success');

    // Reset ALL POS fields so cashier immediately returns to a fresh initial transaction screen
    const shouldPrint = canUseThermalPrint && autoPrintReceipt;
    const changeToDisplay =
      paymentMethod === 'CASH' &&
      cashChangeInfo.hasTenderedInput &&
      cashChangeInfo.changeAmount.gt(0)
        ? cashChangeInfo.changeAmount.toFixed(4)
        : null;
    const methodMeta = getPaymentChannelMeta(created.payment?.paymentMethod ?? paymentMethod);
    const totalItemCount = created.items.reduce((sum, item) => sum + Number(item.qty || 0), 0);
    const proofPayload = {
      id: created.id,
      title: paymentMethod === 'PAY_LATER' ? 'Kasbon Berhasil Dicatat' : 'Pembayaran Berhasil',
      subtitle: `${tenant.name} · ${methodMeta.label}`,
      referenceCode: created.orderNumber,
      timestampIso: created.createdAt || new Date().toISOString(),
      statusLabel:
        paymentMethod === 'PAY_LATER'
          ? 'Piutang & Jurnal Tercatat'
          : 'Lunas, Stok & Jurnal Tercatat',
      amountLabel: 'Total Transaksi',
      amountValue: formatRupiah(created.grandTotal),
      stages: [
        { id: 'process', label: 'Diproses', state: 'done' as const },
        { id: 'ledger', label: 'Stok & Jurnal', state: 'done' as const },
        { id: 'proof', label: 'Bukti Siap', state: 'done' as const },
      ],
      details: [
        { label: 'Pelanggan', value: created.customerName || 'Pelanggan Umum' },
        { label: 'Metode', value: methodMeta.label },
        { label: 'Jumlah Item', value: `${totalItemCount} item`, mono: true },
        ...(changeToDisplay
          ? [
              {
                label: 'Kembalian',
                value: formatRupiah(changeToDisplay),
                mono: true,
                highlight: 'emerald' as const,
              },
            ]
          : []),
        ...(created.payment?.gatewayRefId
          ? [{ label: 'Ref. Pembayaran', value: created.payment.gatewayRefId, mono: true }]
          : []),
      ],
      shareText: buildWhatsappReceiptText(created),
      whatsappPhone: created.customerPhoneWa || undefined,
      primaryActionLabel: 'Cetak / Unduh Struk',
      onPrimaryAction: () => setReceiptOrder(created),
    };

    resetPosForNewTransaction({
      keepCompletedBanner: shouldPrint ? null : created,
      keepChangeAmount: shouldPrint ? null : changeToDisplay,
    });
    if (shouldPrint) {
      setReceiptOrder(created);
      systemFeedback.notify({
        variant: 'success',
        title: `Transaksi ${created.orderNumber} selesai`,
        detail: `${formatRupiah(created.grandTotal)} · Struk siap dicetak atau dibagikan.`,
        proof: proofPayload,
      });
    } else {
      setReceiptOrder(null);
      setScanToast(null);
      systemFeedback.notify({
        variant: 'success',
        title: `Transaksi ${created.orderNumber} tercatat`,
        detail: `${formatRupiah(created.grandTotal)} · ${methodMeta.label}`,
        proof: proofPayload,
      });
      systemFeedback.showProof(proofPayload, tenant.name);
    }

    // Return Customer Facing Display to IDLE after 6 seconds so customer sees PAID animation first
    if (gatewayRefId && paymentMethod === 'QRIS_DYNAMIC') {
      window.setTimeout(() => {
        void fetch(`/api/payments/customer-display/${encodeURIComponent(displayBranchId)}/reset`, {
          method: 'POST',
          headers: session.token ? { Authorization: `Bearer ${session.token}` } : undefined,
        }).catch(() => {});
      }, 6000);
    }
  };

  const mapMethodToGatewayCategory = (
    method: PaymentMethod
  ): { paymentCategory: PaymentCategory; channelCode: string } => {
    switch (method) {
      case 'QRIS_DYNAMIC':
        return { paymentCategory: 'QRIS_DYNAMIC', channelCode: 'QRIS' };
      case 'EWALLET_GOPAY':
        return { paymentCategory: 'EWALLET_DIRECT', channelCode: 'GOPAY' };
      case 'EWALLET_DANA':
        return { paymentCategory: 'EWALLET_DIRECT', channelCode: 'DANA' };
      case 'EWALLET_OVO':
        return { paymentCategory: 'EWALLET_DIRECT', channelCode: 'OVO' };
      case 'EWALLET_SHOPEEPAY':
        return { paymentCategory: 'EWALLET_DIRECT', channelCode: 'SHOPEEPAY' };
      case 'VIRTUAL_ACCOUNT':
        return { paymentCategory: 'VIRTUAL_ACCOUNT', channelCode: 'VA_BCA' };
      case 'BANK_TRANSFER':
        return { paymentCategory: 'MANUAL_TRANSFER', channelCode: 'MANUAL_BANK' };
      default:
        return { paymentCategory: 'QRIS_DYNAMIC', channelCode: 'QRIS' };
    }
  };

  const handleCheckout = async () => {
    if (!cart.length || checkoutProcessing) return;
    if (paymentMethod === 'PAY_LATER') {
      const cleanCustomer = customerName.trim();
      if (!cleanCustomer) {
        setKasbonError('Pilih atau ketik nama pelanggan terlebih dahulu sebelum mencatat Kasbon.');
        showTimedToast('Kasbon wajib mencantumkan nama pelanggan.', 3500);
        return;
      }
      if (!systemFeedback.acquireActionLock('pos-checkout')) return;
      setKasbonError(null);
      setCheckoutProcessing(true);
      setCheckoutStages([
        { id: 'process', label: 'Diproses', state: 'done' },
        { id: 'ledger', label: 'Catat Kasbon', state: 'active' },
        { id: 'proof', label: 'Bukti Siap', state: 'pending' },
      ]);
      try {
        finalizeOrderCheckout(undefined, undefined, `Kasbon / Tempo · ${cleanCustomer}`);
        setCheckoutJustSucceeded(true);
        window.setTimeout(() => setCheckoutJustSucceeded(false), 900);
      } finally {
        setCheckoutProcessing(false);
        setCheckoutStages([]);
        systemFeedback.releaseActionLock('pos-checkout', 700);
      }
      return;
    }
    if (paymentMethod === 'CASH') {
      if (cashChangeInfo.hasTenderedInput && !cashChangeInfo.isSufficient) {
        showTimedToast(
          `Uang diterima masih kurang ${formatRupiah(cashChangeInfo.shortfallAmount)}.`,
          3500
        );
        return;
      }
      if (!systemFeedback.acquireActionLock('pos-checkout')) return;
      setCheckoutProcessing(true);
      setCheckoutStages([
        { id: 'process', label: 'Diproses', state: 'done' },
        { id: 'ledger', label: 'Stok & Jurnal', state: 'active' },
        { id: 'proof', label: 'Bukti Siap', state: 'pending' },
      ]);
      try {
        finalizeOrderCheckout();
        setCheckoutJustSucceeded(true);
        window.setTimeout(() => setCheckoutJustSucceeded(false), 900);
      } finally {
        setCheckoutProcessing(false);
        setCheckoutStages([]);
        systemFeedback.releaseActionLock('pos-checkout', 700);
      }
      return;
    }
    if (paymentMethod === 'SPLIT_CASH_QRIS') {
      setSplitPaymentModalOpen(true);
      return;
    }
    if (paymentMethod === 'EDC_CARD' || paymentMethod === 'BANK_TRANSFER') {
      setEdcTransferModalOpen(true);
      return;
    }
    if (paymentMethod === 'QRIS_STATIC' || !canUseNonCash) {
      setStaticQrisModalOpen(true);
      return;
    }
    if (!systemFeedback.acquireActionLock('pos-checkout-noncash')) return;
    // Mode 1: Counter Screen + Live Customer Facing Display sync via /api/payments/create
    setCheckoutProcessing(true);
    setPaymentVerifyError(null);
    setPaymentSessionLoading(true);
    setPaymentModalOpen(true);
    setGatewayTxn(null);
    const gwTask = systemFeedback.startTask('Menyiapkan sesi pembayaran non-tunai...', [
      { id: 'prepare', label: 'Diproses', state: 'active' },
      { id: 'send', label: 'Kirim ke Gateway', state: 'pending' },
      { id: 'ready', label: 'QR / Tagihan Siap', state: 'pending' },
    ]);
    try {
      const mapped = mapMethodToGatewayCategory(paymentMethod);
      const orderNumDraft = `POS-${Date.now().toString(36).toUpperCase()}`;

      // Parallel: create real gateway transaction (syncs /customer-display/:branchId) + legacy auto-session fallback
      const [gwRes, legacyRes] = await Promise.all([
        fetch('/api/payments/create', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(session.token ? { Authorization: `Bearer ${session.token}` } : {}),
          },
          body: JSON.stringify({
            tenantId: tenant.id,
            branchId: displayBranchId,
            branchName:
              activeWorkspace.branches?.find((b) => b.id === displayBranchId)?.name || 'Kasir Utama',
            orderNumber: orderNumDraft,
            customerName: customerName.trim() || 'Pelanggan Umum',
            checkoutMode: 'COUNTER_SCREEN',
            paymentCategory: mapped.paymentCategory,
            channelCode: mapped.channelCode,
            baseAmount: totals.grandTotal.toFixed(4),
            loyaltyPointsRedeemed: totals.loyaltyPointsUsed > 0 ? totals.loyaltyPointsUsed : undefined,
            loyaltyDiscountAmount: totals.loyaltyDisc.gt(0) ? totals.loyaltyDisc.toFixed(4) : undefined,
            itemsSummary: pricedCart.map((c) => ({
              name: c.product.name,
              qty: c.qty,
              subtotal: new Decimal(c.effectiveUnitPrice).times(c.qty).toFixed(4),
              modifiersSummary:
                c.selectedModifiers && c.selectedModifiers.length > 0
                  ? formatModifierSummary(c.selectedModifiers)
                  : undefined,
              notes: c.notes.trim() || undefined,
            })),
          }),
        }),
        fetch('/api/payments/create-session', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(session.token ? { Authorization: `Bearer ${session.token}` } : {}),
          },
          body: JSON.stringify({
            paymentMethod,
            amount: totals.grandTotal.toFixed(4),
            referenceLabel: tenant.name,
          }),
        }),
      ]);

      if (gwRes.ok) {
        const gwJson = (await gwRes.json()) as { transaction?: PaymentTransaction };
        if (gwJson.transaction) {
          setGatewayTxn(gwJson.transaction);
        }
      }
      gwTask.setStage('send');
      const data = await legacyRes.json();
      if (!legacyRes.ok || !data.session) {
        if (!gwRes.ok) {
          const msg = data.error || 'Gagal membuat sesi pembayaran non-tunai.';
          setPaymentVerifyError(msg);
          gwTask.fail('Gagal menyiapkan pembayaran', msg);
          return;
        }
      } else {
        setPaymentSession(data.session as AutoPaymentSession);
      }
      gwTask.dismiss();
    } catch {
      const msg = 'Tidak dapat terhubung ke layanan verifikasi pembayaran.';
      setPaymentVerifyError(msg);
      gwTask.fail('Koneksi gateway terganggu', msg);
    } finally {
      setPaymentSessionLoading(false);
      setCheckoutProcessing(false);
      systemFeedback.releaseActionLock('pos-checkout-noncash', 650);
    }
  };

  const handleAutoVerifyNonCash = async () => {
    setPaymentVerifyError(null);
    setPaymentVerifying(true);
    try {
      // Trigger real Universal Webhook simulator if gatewayTxn exists (flips Customer Display -> PAID & posts ledger)
      if (gatewayTxn) {
        const simRes = await fetch(
          `/api/payments/${encodeURIComponent(gatewayTxn.id)}/${
            gatewayTxn.paymentCategory === 'MANUAL_TRANSFER' ? 'check-status' : 'simulate-pay'
          }`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(session.token ? { Authorization: `Bearer ${session.token}` } : {}),
            },
            body: JSON.stringify(
              gatewayTxn.paymentCategory === 'MANUAL_TRANSFER'
                ? { action: 'APPROVE_MANUAL' }
                : {}
            ),
          }
        );
        const simJson = (await simRes.json()) as { verified?: boolean; error?: string };
        if (!simRes.ok || !simJson.verified) {
          setPaymentVerifyError(simJson.error || 'Verifikasi webhook pembayaran gagal.');
          return;
        }
        finalizeOrderCheckout(gatewayTxn.gatewayRefId || gatewayTxn.id);
        return;
      }

      if (!paymentSession) return;
      const res = await fetch('/api/payments/verify-auto', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(session.token ? { Authorization: `Bearer ${session.token}` } : {}),
        },
        body: JSON.stringify({
          sessionId: paymentSession.sessionId,
          paymentMethod: paymentSession.paymentMethod,
          amount: paymentSession.payableAmount,
          gatewayRefId: paymentSession.gatewayRefId,
          signature: paymentSession.signature,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.verified) {
        setPaymentVerifyError(data.error || 'Verifikasi pembayaran otomatis gagal.');
        return;
      }
      finalizeOrderCheckout(data.gatewayRefId || paymentSession.gatewayRefId);
    } catch {
      setPaymentVerifyError('Gagal memverifikasi status pembayaran dari gateway.');
    } finally {
      setPaymentVerifying(false);
    }
  };

  const buildWhatsappReceiptText = (ord: Order) => {
    const channelMeta = getPaymentChannelMeta(ord.payment?.paymentMethod ?? 'CASH');
    const lines = [
      `*${tenant.name}*`,
      `No. Transaksi: ${ord.orderNumber}`,
      `Pelanggan: ${ord.customerName}`,
      `Metode: ${channelMeta.label}`,
      ...(ord.stylistName ? [`Kapster/Stylist: ${ord.stylistName}`] : []),
      '---',
      ...ord.items.map((it) => {
        const lineTotal = new Decimal(it.unitPrice).times(it.qty).toFixed(4);
        return `${it.qty}x ${it.itemNameSnapshot} = ${formatRupiah(lineTotal)}`;
      }),
      '---',
      `*Total Bayar: ${formatRupiah(ord.grandTotal)}*`,
      tenant.receiptFooter || 'Terima kasih!',
    ];
    return lines.join('\n');
  };

  const handleHoldOpenBill = () => {
    if (!cart.length) return;
    const chosenTable = tables.find((t) => t.id === selectedTableId);
    const crm = crmCustomers.find((c) => c.id === selectedCrmId);
    const held = holdOpenBill({
      cart: pricedCart.map((c) => ({
        productId: c.product.id,
        qty: c.qty,
        notes: c.notes.trim() || undefined,
      })),
      customerName:
        customerName.trim() || (chosenTable ? `Meja ${chosenTable.tableNumber}` : 'Open Bill'),
      customerPhoneWa: crm?.phoneWa,
      tableId: isFnb && orderMode === 'DINE_IN' ? chosenTable?.id ?? null : null,
      tableNumber: isFnb && orderMode === 'DINE_IN' ? chosenTable?.tableNumber : undefined,
      orderMode,
      discountAmount: totals.discount.toFixed(4),
    });
    setCart([]);
    setCustomerName('');
    setSelectedPromoId('');
    setDiscountAmount('0');
    setScanToast(`Open Bill ${held.orderNumber} berhasil ditahan. Buka daftar Open Bill untuk bayar / split.`);
    window.setTimeout(() => setScanToast(null), 4000);
  };

  const handleHoldCurrentCart = useCallback(() => {
    if (!cart.length) return;
    const snapshot = createHeldCartSnapshot({
      items: cart.map((c) => ({
        product: c.product,
        qty: c.qty,
        notes: c.notes,
        unitMode: 'BASE',
      })),
      customerName,
      discountInput: discountAmount,
      totalAmount: totals.grandTotal.toFixed(4),
      existingCount: heldCarts.length,
    });
    const nextHeld = [snapshot, ...heldCarts];
    setHeldCarts(nextHeld);
    saveHeldCarts(tenant.id, nextHeld);
    setCart([]);
    setCartQtyDrafts({});
    setCustomerName('');
    setSelectedCrmId('');
    setDiscountAmount('0');
    setCashTenderedInput('');
    setLastScannedProductId(null);
    setShowHeldCartsPanel(true);
    setMobileCartSheetOpen(false);
    showTimedToast(
      `Nota "${snapshot.label}" ditahan. Siap melayani pembeli berikutnya.`
    );
  }, [cart, customerName, discountAmount, totals.grandTotal, heldCarts, tenant.id, showTimedToast]);

  // Fast POS Keyboard Shortcuts: F2 focus search, F4 hold cart, F8 checkout, Esc close modals
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      } else if (e.key === 'F4') {
        if (cart.length > 0 && !anyModalBlockingHid) {
          e.preventDefault();
          handleHoldCurrentCart();
        }
      } else if (e.key === 'F8') {
        if (cart.length > 0 && !anyModalBlockingHid) {
          e.preventDefault();
          void handleCheckout();
        }
      } else if (e.key === 'Escape') {
        if (modifierPickerState) setModifierPickerState(null);
        else if (variantPickerProduct) setVariantPickerProduct(null);
        else if (edcTransferModalOpen) setEdcTransferModalOpen(false);
        else if (staticQrisModalOpen) setStaticQrisModalOpen(false);
        else if (splitPaymentModalOpen) setSplitPaymentModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    cart.length,
    anyModalBlockingHid,
    handleHoldCurrentCart,
    modifierPickerState,
    variantPickerProduct,
    edcTransferModalOpen,
    staticQrisModalOpen,
    splitPaymentModalOpen,
  ]);

  const tenantAutoPrints = autoPrintQueue.filter((ap) => ap.order.tenantId === tenant.id);

  return (
    <AppShell
      focusMode={posFullscreen}
      title={
        isTokoBuahSayur
          ? 'Kasir Buah & Sayur'
          : isTokoDupa
          ? 'Kasir Dupa & Altar'
          : isTokoFrozenFood
          ? 'Kasir Frozen Food'
          : 'Kasir POS'
      }
      subtitle={
        isTokoBuahSayur
          ? 'Mode Buah & Sayur · Scan stiker timbangan, label barcode rak, atau ketuk cepat timbang di kasir'
          : isTokoDupa
          ? 'Mode Dupa & Sarana Sembahyang · Ketuk cepat per kategori tanpa barcode'
          : isTokoFrozenFood
          ? 'Mode Campuran · Scan barcode pabrikan sekaligus ketuk cepat & timbang dimsum atau daging repack'
          : isWarung
          ? 'Mode Warung Sembako · Scan barcode atau cari nama barang'
          : isRetail
          ? 'Mode Toko Retail · Scan barcode SKU, cari barang & harga grosir reseller'
          : isBarbershop
          ? 'Mode Barbershop & Salon · Pilih layanan, kapster/komisi & produk'
          : isFnb
          ? 'Mode F&B Visual · Resep otomatis & cetak struk dapur'
          : 'Mode Invoice Jasa Profesional'
      }
      primaryAction={
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="pos-fullscreen-toggle-btn"
            onClick={() => setPosFullscreen((prev) => !prev)}
            title={posFullscreen ? 'Tampilkan sidebar menu kembali' : 'Sembunyikan sidebar agar layar kasir lebih lega'}
            className={`hidden lg:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
              posFullscreen
                ? 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700'
                : 'text-stone-700 dark:text-stone-200 bg-white dark:bg-[#1C1917] hover:bg-stone-50 dark:hover:bg-stone-800 border-stone-200 dark:border-stone-800'
            }`}
          >
            {posFullscreen ? (
              <Minimize2 className="w-3.5 h-3.5" strokeWidth={1.75} />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" strokeWidth={1.75} />
            )}
            <span>{posFullscreen ? 'Keluar Layar Penuh' : 'Layar Penuh'}</span>
          </button>
          {isWeighingCapableVertical && (
            <button
              type="button"
              data-testid="pos-open-shelf-labels-btn"
              onClick={() => setShelfLabelModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-stone-700 dark:text-stone-200 bg-white dark:bg-[#1C1917] hover:bg-stone-50 dark:hover:bg-stone-800 border border-stone-200 dark:border-stone-800 rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
            >
              <Scale className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
              <span>Label Rak &amp; Timbang</span>
            </button>
          )}
          <button
            type="button"
            role="switch"
            aria-checked={shiftModeEnabled}
            data-testid="pos-shift-mode-toggle"
            title="Aktifkan atau nonaktifkan fitur Shift Kasir (Buka/Tutup Kasir) di POS"
            onClick={() => {
              if (shiftModeEnabled && openShift) {
                showTimedToast(
                  'Tutup shift kasir aktif terlebih dahulu sebelum menonaktifkan fitur Shift Kasir.',
                  4000
                );
                return;
              }
              const nextEnabled = !shiftModeEnabled;
              updateTenantProfile({
                settings: {
                  ...tenant.settings,
                  enableCashierShiftMode: nextEnabled,
                },
              });
              showTimedToast(
                nextEnabled
                  ? 'Fitur Shift Kasir (Buka/Tutup Kasir) diaktifkan. Anda dapat mencatat modal laci saat mulai bertugas.'
                  : 'Fitur Shift Kasir dinonaktifkan. POS langsung masuk mode transaksi penjualan tanpa prompt buka/tutup.',
                4000
              );
            }}
            className="hidden sm:inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-stone-700 dark:text-stone-200 bg-white dark:bg-[#1C1917] hover:bg-stone-50 dark:hover:bg-stone-800 border border-stone-200 dark:border-stone-800 rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
          >
            <span
              aria-hidden="true"
              className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full p-0.5 transition-colors duration-150 ${
                shiftModeEnabled ? 'bg-emerald-600' : 'bg-stone-300 dark:bg-stone-700'
              }`}
            >
              <motion.span
                layout
                transition={MOTION_SPRING.toggle}
                className={`inline-block h-3 w-3 rounded-full bg-white shadow-xs ${
                  shiftModeEnabled ? 'ml-auto' : 'mr-auto'
                }`}
              />
            </span>
            <span>Shift Kasir: {shiftModeEnabled ? 'Aktif' : 'Nonaktif'}</span>
          </button>

          <button
            type="button"
            data-testid="pos-daily-closing-btn"
            onClick={() => setClosingModalOpen(true)}
            className={`inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
              openShift
                ? 'text-white bg-emerald-600 hover:bg-emerald-700 font-semibold'
                : 'text-stone-700 dark:text-stone-200 bg-white dark:bg-[#1C1917] hover:bg-stone-100 dark:hover:bg-stone-800 border border-stone-200 dark:border-stone-800'
            }`}
          >
            <ClipboardCheck
              className={`w-4 h-4 ${openShift ? 'text-white' : 'text-emerald-700 dark:text-emerald-400'}`}
              strokeWidth={1.75}
            />
            <span className="sm:hidden">
              {openShift ? 'Tutup Kasir' : 'Rekap'}
            </span>
            <span className="hidden sm:inline">
              {openShift
                ? 'Tutup Kasir & Cek Selisih'
                : shiftModeEnabled
                ? 'Rekap & Tutup Hari Ini'
                : 'Rekap Hari Ini'}
            </span>
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Offline Mode Notice in POS */}
        {!isOnline && (
          <div
            data-testid="pos-offline-cash-notice"
            className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex items-center gap-2.5 text-xs text-amber-950"
          >
            <WifiOff className="w-4 h-4 text-amber-700 shrink-0" strokeWidth={1.75} />
            <span>
              <strong>Internet sedang terputus.</strong> Transaksi Tunai tetap berjalan normal dan otomatis tersinkron saat sinyal kembali.
            </span>
          </div>
        )}

        {/* Unified Cashier Shift Sync Bar (Hidden when owner disables shift mode or on non-counter verticals) */}
        {showShiftToolbar && (
          <div
            data-testid="pos-shift-toolbar"
            className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
          >
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              {openShift ? (
                <>
                  <span className="inline-flex items-center gap-1.5 font-semibold text-stone-900 dark:text-stone-100">
                    <span className="w-2 h-2 rounded-full bg-emerald-500" aria-hidden="true" />
                    <span>
                      Shift Aktif ({openShift.cashierName} · {liveShiftRecon.openedAtLabel ?? '-'})
                    </span>
                  </span>
                  <span className="text-stone-600 dark:text-stone-400">
                    Modal:{' '}
                    <strong className="font-mono tabular-nums text-stone-900 dark:text-stone-100">
                      {formatRupiah(liveShiftRecon.openingCash)}
                    </strong>
                  </span>
                  <span className="text-stone-600 dark:text-stone-400">
                    Tunai:{' '}
                    <strong className="font-mono tabular-nums text-stone-900 dark:text-stone-100">
                      {formatRupiah(liveShiftRecon.cashSales)}
                    </strong>
                  </span>
                  {(canUseNonCash || new Decimal(liveShiftRecon.qrisSales).gt(0)) && (
                    <span className="text-stone-600 dark:text-stone-400">
                      QRIS DOKU:{' '}
                      <strong className="font-mono tabular-nums text-stone-900 dark:text-stone-100">
                        {formatRupiah(liveShiftRecon.qrisSales)}
                      </strong>
                    </span>
                  )}
                  <span className="text-stone-700 dark:text-stone-300">
                    Di Laci:{' '}
                    <strong
                      data-testid="pos-shift-expected-cash"
                      className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400"
                    >
                      {formatRupiah(liveShiftRecon.expectedCashInDrawer)}
                    </strong>
                  </span>
                </>
              ) : shiftModeEnabled ? (
                <span className="inline-flex items-center gap-1.5 text-stone-600 dark:text-stone-300">
                  <Clock className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" strokeWidth={1.75} />
                  <span>Laci kasir belum dibuka (opsional).</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 font-medium text-stone-700 dark:text-stone-200">
                  <UtensilsCrossed className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" strokeWidth={1.75} />
                  <span>Manajemen meja &amp; tagihan terbuka</span>
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isFnb && canUseRestoAdvanced && (
                <button
                  type="button"
                  data-testid="pos-open-bills-btn"
                  onClick={() => setOpenBillsModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-stone-800 bg-stone-100 hover:bg-stone-200 rounded-lg whitespace-nowrap"
                >
                  <PauseCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Open Bill &amp; Split ({openBills.length})</span>
                </button>
              )}
              {!openShift && shiftModeEnabled && (
                <>
                  <button
                    type="button"
                    data-testid="pos-shift-action-btn"
                    onClick={() => setShiftModalOpen(true)}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap text-white bg-emerald-600 hover:bg-emerald-700 transition-colors"
                  >
                    Buka Kasir
                  </button>
                  <button
                    type="button"
                    data-testid="pos-hide-shift-btn"
                    onClick={() => {
                      updateTenantProfile({
                        settings: {
                          ...tenant.settings,
                          enableCashierShiftMode: false,
                        },
                      });
                      showTimedToast(
                        'Mode Buka/Tutup Shift disembunyikan. Anda tetap bisa melihat Rekap Hari Ini atau mengaktifkannya lagi di Pengaturan.',
                        4500
                      );
                    }}
                    className="px-2.5 py-1.5 text-xs font-medium text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800 rounded-lg whitespace-nowrap"
                  >
                    Tanpa Shift
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {/* Incoming QR Self-Order Cash-at-Cashier Queue (Guarded by Mandatory WhatsApp) */}
        {pendingQrCashOrders.map((ord) => (
          <div
            key={ord.id}
            data-testid="pos-pending-qr-cash-banner"
            className="bg-amber-50 border border-amber-300 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-3">
              <Banknote className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="text-sm font-bold text-amber-950">
                  Pesanan QR Meja {ord.tableNumber || '-'} · Bayar Tunai di Kasir ({ord.orderNumber})
                </p>
                <p className="text-xs text-amber-900">
                  Pemesan: <strong>{ord.customerName}</strong> ({ord.items.length} menu) · Total{' '}
                  <strong className="font-mono">{formatRupiah(ord.grandTotal)}</strong>
                  {ord.customerPhoneWa ? (
                    <span className="inline-flex items-center gap-1 ml-2 font-mono text-amber-950">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                      WA: {ord.customerPhoneWa}
                    </span>
                  ) : null}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid={`pos-confirm-qr-cash-${ord.id}`}
                onClick={() => {
                  const settled = settleOpenBill(ord.id, 'CASH');
                  if (settled) {
                    setReceiptOrder(settled);
                    setLastCompletedOrder(settled);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-lg whitespace-nowrap"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Terima Tunai &amp; Proses Dapur</span>
              </button>
            </div>
          </div>
        ))}

        {/* Auto-Print Trigger Banner for Paid QR Self-Orders */}
        {tenantAutoPrints.map((ap) => (
          <div
            key={ap.id}
            className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-emerald-950">
                  Pesanan QR Meja {ap.order.tableNumber} Lunas via QRIS ({ap.order.orderNumber})
                </p>
                <p className="text-xs text-emerald-800">
                  Catatan penjualan &amp; tiket dapur sudah tercatat otomatis. Siap cetak struk kasir.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setReceiptOrder(ap.order);
                  dismissAutoPrint(ap.id);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Cetak Struk Auto-Print</span>
              </button>
              <button
                type="button"
                onClick={() => dismissAutoPrint(ap.id)}
                className="px-2.5 py-2 text-xs text-emerald-800 hover:bg-emerald-100 rounded-lg"
              >
                Tutup
              </button>
            </div>
          </div>
        ))}

        {lastCompletedOrder && (
          <div
            data-testid="pos-completed-no-print-banner"
            className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-emerald-950">
                  Transaksi {lastCompletedOrder.orderNumber} Selesai (
                  {formatRupiah(lastCompletedOrder.grandTotal)})
                  {lastOrderChangeAmount && (
                    <span
                      data-testid="pos-completed-change-amount"
                      className="ml-2 font-mono tabular-nums text-emerald-700"
                    >
                      · Kembalian {formatRupiah(lastOrderChangeAmount)}
                    </span>
                  )}
                </p>
                <p className="text-xs text-emerald-800">
                  Penjualan &amp; stok sudah tercatat via{' '}
                  <strong>
                    {getPaymentChannelMeta(lastCompletedOrder.payment?.paymentMethod ?? 'CASH').label}
                  </strong>
                  {lastCompletedOrder.payment?.gatewayRefId
                    ? ` · Ref: ${lastCompletedOrder.payment.gatewayRefId}`
                    : ''}
                  .
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="pos-banner-open-receipt-btn"
                onClick={() => setReceiptOrder(lastCompletedOrder)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>{canUseThermalPrint ? 'Cetak Struk' : 'Lihat Bukti'}</span>
              </button>
              <button
                type="button"
                data-testid="pos-banner-wa-link-btn"
                onClick={() => setWaShareReceiptOrder(lastCompletedOrder)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-900 bg-white hover:bg-emerald-100 border border-emerald-300 rounded-lg whitespace-nowrap"
              >
                <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Link WA (PDF/Excel)</span>
              </button>
              <button
                type="button"
                data-testid="pos-banner-share-pdf-wa-btn"
                onClick={() => {
                  const doc = buildTransactionReceiptPdfDoc({
                    tenant: activeWorkspace.tenant,
                    order: lastCompletedOrder,
                    cashierName: session.fullName,
                    footerNote: activeWorkspace.tenant.receiptFooter,
                  });
                  const fileName = `Bukti-${slugifyPdfFilenamePart(lastCompletedOrder.orderNumber || lastCompletedOrder.id)}.pdf`;
                  void deliverPdfDocument({
                    doc,
                    fileName,
                    title: `Bukti Transaksi ${lastCompletedOrder.orderNumber}`,
                    shareText: buildCustomerReceiptWaMessage({
                      tenant: activeWorkspace.tenant,
                      order: lastCompletedOrder,
                    }),
                    customerWhatsapp: lastCompletedOrder.customerPhoneWa || undefined,
                    mode: 'share_wa',
                  }).then((r) => showTimedToast(r.message, 4000));
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-stone-700 bg-white hover:bg-stone-100 border border-stone-200 rounded-lg whitespace-nowrap"
              >
                <Share2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Bagikan File PDF</span>
              </button>
              <button
                type="button"
                data-testid="pos-banner-download-pdf-btn"
                onClick={() => {
                  const doc = buildTransactionReceiptPdfDoc({
                    tenant: activeWorkspace.tenant,
                    order: lastCompletedOrder,
                    cashierName: session.fullName,
                    footerNote: activeWorkspace.tenant.receiptFooter,
                  });
                  const fileName = `Bukti-${slugifyPdfFilenamePart(lastCompletedOrder.orderNumber || lastCompletedOrder.id)}.pdf`;
                  void deliverPdfDocument({
                    doc,
                    fileName,
                    title: `Bukti Transaksi ${lastCompletedOrder.orderNumber}`,
                    shareText: buildCustomerReceiptWaMessage({
                      tenant: activeWorkspace.tenant,
                      order: lastCompletedOrder,
                    }),
                    mode: 'download',
                  }).then((r) => showTimedToast(r.message, 3500));
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-stone-700 bg-white hover:bg-stone-100 border border-stone-200 rounded-lg whitespace-nowrap"
              >
                <FileDown className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
                <span>PDF</span>
              </button>
              {waPolicy.canSendCustomerMessage && waPolicy.channel === 'FONNTE' && (
                <button
                  type="button"
                  data-testid="pos-banner-send-wa-btn"
                  onClick={() => setFonnteOrder(lastCompletedOrder)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-900 bg-white hover:bg-emerald-100 border border-emerald-300 rounded-lg whitespace-nowrap"
                >
                  <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>WA Otomatis</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setLastCompletedOrder(null)}
                aria-label="Tutup notifikasi selesai"
                className="p-1.5 text-emerald-800 hover:bg-emerald-100 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {scanToast && (
          <div
            data-testid="pos-scan-toast"
            className="bg-stone-900 text-white text-xs px-4 py-2.5 rounded-lg flex flex-wrap items-center justify-between gap-2"
          >
            <div className="flex items-center gap-2 min-w-0">
              <ScanBarcode className="w-4 h-4 text-emerald-400 shrink-0" strokeWidth={1.75} />
              <span className="truncate">{scanToast}</span>
            </div>
            {unknownScannedBarcode && supportsBarcodeScanner && (
              <button
                type="button"
                data-testid="pos-toast-quick-add-btn"
                disabled={Boolean(precheckBarcodeLoading)}
                onClick={() => {
                  const code = unknownScannedBarcode;
                  void handleOpenQuickAddFromPos(code);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-70 rounded-md shrink-0 whitespace-nowrap"
              >
                {precheckBarcodeLoading === unknownScannedBarcode ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.75} />
                    <span>Cek Database Master...</span>
                  </>
                ) : (
                  <>
                    <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>Tambah ke Katalog</span>
                  </>
                )}
              </button>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 8 Columns: Product / Menu Catalog */}
          <div className="lg:col-span-8 space-y-4">
            {/* Search & Unified Barcode Scanner Bar */}
            <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-xl p-4 space-y-3">
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Search
                    className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2"
                    strokeWidth={1.75}
                  />
                  <label htmlFor="pos-search" className="sr-only">
                    Cari produk atau scan barcode
                  </label>
                  <input
                    ref={searchInputRef}
                    id="pos-search"
                    data-hid-scan-input="true"
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && searchQuery.trim()) {
                        e.preventDefault();
                        const resolved = resolvePosBarcodeInput({
                          products: sellableProducts,
                          rawCode: searchQuery,
                          promptWeightForShelfItems: isWeighingCapableVertical,
                        });
                        if (resolved.kind !== 'NOT_FOUND') {
                          handleBarcodeMatch(searchQuery, 'MANUAL');
                          return;
                        }
                        if (filteredProducts.length === 1) {
                          const only = filteredProducts[0];
                          if (isWeighingCapableVertical && isWeightDecimalUnit(only.unit)) {
                            setWeightPromptState({
                              product: only,
                              sourceHint: 'Masukkan hasil timbangan (gram atau kg) untuk produk ini.',
                            });
                            setSearchQuery('');
                            return;
                          }
                          const res = addToCart(only, getDraftQty(only.id));
                          if (res.ok) {
                            setLastScannedProductId(only.id);
                            setSearchQuery('');
                          }
                        }
                      }
                    }}
                    placeholder={
                      isTokoBuahSayur
                        ? 'Scan stiker timbangan / barcode rak, ketik PLU*gram (101*650), atau cari nama buah...'
                        : isTokoFrozenFood
                        ? 'Scan barcode pabrikan / stiker timbang, atau cari nugget, dimsum, daging, saos...'
                        : isTokoDupa
                        ? 'Cari nama dupa, canang, banten, atau alat altar...'
                        : supportsBarcodeScanner
                        ? 'Ketik nama barang / SKU, atau tembak langsung dengan Scanner USB...'
                        : 'Cari menu atau layanan...'
                    }
                    className="w-full min-h-[42px] pl-9 pr-9 py-2 text-sm bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Hapus pencarian"
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 rounded-md"
                    >
                      <X className="w-4 h-4" strokeWidth={1.75} />
                    </button>
                  )}
                </div>

                {supportsBarcodeScanner && (
                  <button
                    type="button"
                    data-testid="pos-open-camera-scanner-btn"
                    onClick={() => {
                      if (scanMode === 'HARDWARE_HID') {
                        setScanMode('AUTO');
                      }
                      setScannerOpen(true);
                    }}
                    className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <Camera className="w-4 h-4" strokeWidth={1.75} />
                    <span>Scan Kamera</span>
                  </button>
                )}
              </div>

              {/* Unified Hardware / Camera Auto-Switch Status Bar (All Barcode-Capable Verticals) */}
              {supportsBarcodeScanner && (
                <div
                  data-testid="pos-scanner-mode-bar"
                  className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-100 dark:border-stone-800 text-xs"
                >
                  <div className="flex items-center gap-1.5 text-stone-600 dark:text-stone-400 min-w-0">
                    {hardwareDetected || scanMode === 'HARDWARE_HID' ? (
                      <Usb className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" strokeWidth={1.75} />
                    ) : (
                      <ScanBarcode className="w-3.5 h-3.5 text-stone-500 dark:text-stone-400 shrink-0" strokeWidth={1.75} />
                    )}
                    <span className="truncate">
                      {scanMode === 'HARDWARE_HID' || (scanMode === 'AUTO' && hardwareDetected) ? (
                        <>
                          <strong className="text-emerald-800 dark:text-emerald-400">Scanner USB/BT Aktif</strong>
                          <span className="hidden sm:inline"> · Tinggal tembak barcode</span>
                        </>
                      ) : scanMode === 'CAMERA' ? (
                        <>
                          <strong className="text-stone-800 dark:text-stone-200">Mode Kamera HP</strong>
                          <span className="hidden sm:inline"> · Pindai beruntun</span>
                        </>
                      ) : (
                        <>
                          <strong className="text-stone-800 dark:text-stone-200">Scan Otomatis</strong>
                          <span className="hidden sm:inline"> · Kamera HP &amp; Scanner USB/BT</span>
                        </>
                      )}
                    </span>
                  </div>

                  <div className="inline-flex items-center p-0.5 bg-stone-100 dark:bg-stone-900 rounded-lg border border-stone-200 dark:border-stone-800 shrink-0">
                    {(
                      [
                        { id: 'AUTO', label: 'Otomatis' },
                        { id: 'HARDWARE_HID', label: 'Scanner USB' },
                        { id: 'CAMERA', label: 'Kamera HP' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`pos-scan-mode-${opt.id}`}
                        onClick={() => {
                          setScanMode(opt.id);
                          if (opt.id === 'CAMERA') {
                            setScannerOpen(true);
                          }
                        }}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                          scanMode === opt.id
                            ? 'bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 shadow-xs'
                            : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Category Filter Tabs (Shown for grid-based F&B / Services verticals; retail/warung stays clean) */}
              {!isSearchFirst && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  <button
                    type="button"
                    onClick={() => setSelectedCategoryId('ALL')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                      selectedCategoryId === 'ALL'
                        ? 'bg-stone-900 text-white'
                        : 'bg-stone-100 text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    Semua ({sellableProducts.length})
                  </button>
                  {categories
                    .filter((c) => !c.name.toLowerCase().includes('bahan baku'))
                    .map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setSelectedCategoryId(cat.id)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                          selectedCategoryId === cat.id
                            ? 'bg-stone-900 text-white'
                            : 'bg-stone-100 text-stone-600 hover:text-stone-900'
                        }`}
                      >
                        {cat.name}
                      </button>
                    ))}
                </div>
              )}
            </div>

            {/* Catalog View: Clean Search/Scan-Ready State (Zero Suggestions) vs Visual Grid for Restoran/Services */}
            {isSearchFirst ? (
              <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden">
                {!searchQuery.trim() ? (
                  <div
                    data-testid="pos-clean-ready-panel"
                    className="py-12 px-6 text-center space-y-3"
                  >
                    <div className="w-11 h-11 mx-auto rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 flex items-center justify-center text-stone-600 dark:text-stone-300">
                      <ScanBarcode className="w-5 h-5" strokeWidth={1.75} />
                    </div>
                    <div className="space-y-1 max-w-md mx-auto">
                      <p className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                        {sellableProducts.length === 0
                          ? 'Belum ada barang siap jual di katalog'
                          : 'Kasir Siap Melayani Transaksi'}
                      </p>
                      <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
                        {sellableProducts.length === 0
                          ? 'Tambahkan barang pertama di Katalog Barang.'
                          : supportsBarcodeScanner
                          ? 'Tembak barcode, tekan Scan Kamera, atau ketik nama barang di atas.'
                          : 'Ketik nama menu atau SKU di kolom pencarian di atas.'}
                      </p>
                    </div>
                    {sellableProducts.length === 0 && (
                      <button
                        type="button"
                        onClick={() => navigate('/catalog/products')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                      >
                        Tambah Barang Pertama
                      </button>
                    )}
                  </div>
                ) : filteredProducts.length === 0 ? (
                  (() => {
                    const raw = searchQuery.trim();
                    const isBarcodeQuery =
                      /^[a-zA-Z0-9._-]{6,40}$/.test(raw) && /\d/.test(raw);
                    return (
                      <div className="py-10 px-6 text-center space-y-2.5">
                        <p className="text-sm font-semibold text-stone-800">
                          Barang &ldquo;{searchQuery}&rdquo; tidak ditemukan
                        </p>
                        <p className="text-xs text-stone-500">
                          {supportsBarcodeScanner && isBarcodeQuery
                            ? 'Barcode ini belum terdaftar di stok toko. Tambahkan via menu Scan Kamera atau tombol di bawah.'
                            : 'Cek ejaan nama barang. Untuk barang tanpa barcode, tambahkan melalui menu Katalog Barang.'}
                        </p>
                        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                          {supportsBarcodeScanner && isBarcodeQuery ? (
                            <button
                              type="button"
                              data-testid="pos-empty-search-quick-add-btn"
                              disabled={Boolean(precheckBarcodeLoading)}
                              onClick={() => {
                                setSearchQuery('');
                                void handleOpenQuickAddFromPos(raw);
                              }}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-70 rounded-lg"
                            >
                              {precheckBarcodeLoading ? (
                                <>
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.75} />
                                  <span>Mengecek Database Master...</span>
                                </>
                              ) : (
                                <>
                                  <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                                  <span>Tambah ke Katalog</span>
                                </>
                              )}
                            </button>
                          ) : (
                            <button
                              type="button"
                              data-testid="pos-empty-search-goto-catalog-btn"
                              onClick={() => navigate('/catalog/products')}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                            >
                              <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                              <span>Tambah di Katalog Barang</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setSearchQuery('')}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-stone-700 bg-stone-100 hover:bg-stone-200 rounded-lg"
                          >
                            Lihat Semua Barang
                          </button>
                        </div>
                      </div>
                    );
                  })()
                ) : (
                  <>
                    {/* Mobile Touch-Friendly Search Results (Zero horizontal scroll) */}
                    <div className="sm:hidden divide-y divide-stone-100 dark:divide-stone-800">
                      {filteredProducts.map((prod) => {
                        const draftQty = getDraftQty(prod.id);
                        const live = computeLivePosStock({
                          product: prod,
                          allProducts: products,
                          productRecipes,
                          cart: cartEntries,
                          draftQty,
                        });
                        return (
                          <div key={prod.id} className="p-3.5 space-y-2.5">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-stone-900 dark:text-stone-100 leading-snug">
                                  {prod.name}
                                </p>
                                <p className="text-[11px] font-mono text-stone-500 dark:text-stone-400 mt-0.5">
                                  {prod.barcodeQr || prod.sku}
                                  {live.tracksStock && (
                                    <span
                                      className={
                                        live.exceedsStock || live.isLow
                                          ? ' text-rose-600 dark:text-rose-400 font-semibold'
                                          : ''
                                      }
                                    >
                                      {' '}
                                      · Sisa {live.availableAfterCart.toFixed(0)} {live.unitLabel}
                                    </span>
                                  )}
                                </p>
                              </div>
                              <p className="text-sm font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400 shrink-0">
                                {formatRupiah(prod.sellingPrice)}
                              </p>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setDraftQty(prod.id, draftQty - 1)}
                                  aria-label={`Kurangi jumlah ${prod.name}`}
                                  className="w-9 h-9 flex items-center justify-center rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200"
                                >
                                  <Minus className="w-3.5 h-3.5" strokeWidth={1.75} />
                                </button>
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  pattern="[0-9]*"
                                  aria-label={`Jumlah pilih ${prod.name}`}
                                  value={draftQty}
                                  onFocus={(e) => e.currentTarget.select()}
                                  onChange={(e) => {
                                    const digits = e.target.value.replace(/[^\d]/g, '');
                                    if (digits) {
                                      setDraftQty(prod.id, parseInt(digits, 10));
                                    }
                                  }}
                                  className="w-12 h-9 text-center text-xs font-mono font-semibold tabular-nums border border-stone-200 dark:border-stone-700 rounded-lg bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 focus:outline-none focus:border-emerald-600"
                                />
                                <button
                                  type="button"
                                  onClick={() => setDraftQty(prod.id, draftQty + 1)}
                                  aria-label={`Tambah jumlah ${prod.name}`}
                                  className="w-9 h-9 flex items-center justify-center rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200"
                                >
                                  <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                                </button>
                              </div>
                              <button
                                type="button"
                                data-testid={`pos-mobile-add-btn-${prod.id}`}
                                disabled={live.tracksStock && live.exceedsStock}
                                onClick={() => {
                                  const res = addToCart(prod, draftQty);
                                  if (res.ok) setLastScannedProductId(prod.id);
                                }}
                                className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:bg-stone-200 dark:disabled:bg-stone-800 disabled:text-stone-400 rounded-lg"
                              >
                                <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                                <span>Tambah ({draftQty})</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Desktop Compact Search Results Table */}
                    <div className="hidden sm:block overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/70 text-xs font-medium text-stone-500 dark:text-stone-400">
                            <th className="py-3 px-4">Barang &amp; Barcode</th>
                            <th className="py-3 px-4 text-right">Sisa Stok</th>
                            <th className="py-3 px-4 text-right">Harga</th>
                            <th className="py-3 px-4 text-center">Jumlah</th>
                            <th className="py-3 px-4 text-right">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-100 dark:divide-stone-800 text-sm">
                          {filteredProducts.map((prod) => {
                            const draftQty = getDraftQty(prod.id);
                            const live = computeLivePosStock({
                              product: prod,
                              allProducts: products,
                              productRecipes,
                              cart: cartEntries,
                              draftQty,
                            });
                            return (
                              <tr key={prod.id} className="hover:bg-stone-50 dark:hover:bg-stone-800/50 transition-colors">
                                <td className="py-3 px-4">
                                  <p className="font-medium text-stone-900 dark:text-stone-100">{prod.name}</p>
                                  <p className="text-xs font-mono text-stone-500">
                                    {prod.barcodeQr || prod.sku}
                                    {prod.isTaxExempt ? ' · Bebas PPN' : ''}
                                    {live.inCartQty.gt(0) && (
                                      <span className="text-emerald-700 font-sans font-medium">
                                        {' '}
                                        · Di keranjang: {live.inCartQty.toFixed(0)} {live.unitLabel}
                                      </span>
                                    )}
                                  </p>
                                </td>
                                <td
                                  data-testid={`pos-live-stock-${prod.id}`}
                                  className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap"
                                >
                                  {live.tracksStock ? (
                                    <div className="space-y-0.5">
                                      <span
                                        className={
                                          live.exceedsStock || live.isLow
                                            ? 'text-rose-600 font-semibold inline-flex items-center gap-1'
                                            : 'text-stone-900 font-semibold'
                                        }
                                      >
                                        {(live.exceedsStock || live.isLow) && (
                                          <AlertTriangle className="w-3.5 h-3.5" />
                                        )}
                                        {live.projectedAfterDraft.toFixed(0)} {live.unitLabel}
                                      </span>
                                      <p className="text-[11px] font-sans text-stone-500">
                                        {live.exceedsStock
                                          ? `Maks: ${live.availableAfterCart.toFixed(0)}`
                                          : `Tersedia: ${live.availableAfterCart.toFixed(0)}`}
                                      </p>
                                    </div>
                                  ) : (
                                    <span className="text-xs font-sans text-stone-500">
                                      Tersedia
                                    </span>
                                  )}
                                </td>
                                <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-stone-900 whitespace-nowrap">
                                  {formatRupiah(prod.sellingPrice)}
                                </td>
                                <td className="py-3 px-4">
                                  <div className="flex items-center justify-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => setDraftQty(prod.id, draftQty - 1)}
                                      aria-label={`Kurangi jumlah pilih ${prod.name}`}
                                      className="w-7 h-7 flex items-center justify-center rounded-md border border-stone-200 bg-white text-stone-600 hover:bg-stone-100"
                                    >
                                      <Minus className="w-3.5 h-3.5" />
                                    </button>
                                    <input
                                      type="number"
                                      min={1}
                                      aria-label={`Jumlah pilih ${prod.name}`}
                                      data-testid={`pos-draft-qty-${prod.id}`}
                                      value={draftQty}
                                      onChange={(e) =>
                                        setDraftQty(prod.id, parseInt(e.target.value, 10))
                                      }
                                      className="w-14 h-7 text-center text-xs font-mono font-semibold tabular-nums border border-stone-200 rounded-md bg-white focus:outline-none focus:border-emerald-600"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => setDraftQty(prod.id, draftQty + 1)}
                                      aria-label={`Tambah jumlah pilih ${prod.name}`}
                                      className="w-7 h-7 flex items-center justify-center rounded-md border border-stone-200 bg-white text-stone-600 hover:bg-stone-100"
                                    >
                                      <Plus className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                                <td className="py-3 px-4 text-right">
                                  <button
                                    type="button"
                                    disabled={live.tracksStock && live.exceedsStock}
                                    onClick={() => {
                                      const res = addToCart(prod, draftQty);
                                      if (res.ok) setLastScannedProductId(prod.id);
                                    }}
                                    data-testid={`pos-add-btn-${prod.id}`}
                                    aria-label={`Tambah ${draftQty} ${prod.name}`}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:bg-stone-200 disabled:text-stone-400 rounded-lg transition-colors whitespace-nowrap"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                    <span>Tambah ({draftQty})</span>
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>
            ) : filteredProducts.length === 0 ? (
              (() => {
                const raw = searchQuery.trim();
                const isBarcodeQuery =
                  /^[a-zA-Z0-9._-]{6,40}$/.test(raw) && /\d/.test(raw);
                return (
                  <div className="bg-white border border-stone-200 rounded-xl py-10 px-6 text-center space-y-2.5">
                    <p className="text-sm font-semibold text-stone-800">
                      {raw
                        ? `Produk "${raw}" tidak ditemukan`
                        : 'Belum ada produk pada kategori ini'}
                    </p>
                    <p className="text-xs text-stone-500">
                      {supportsBarcodeScanner && isBarcodeQuery
                        ? 'Barcode belum terdaftar. Anda dapat langsung menambahkannya ke katalog.'
                        : supportsBarcodeScanner
                        ? 'Cek kata kunci pencarian. Untuk barang tanpa barcode, tambahkan di menu Katalog Barang.'
                        : 'Cek kata kunci pencarian atau pilih kategori lain.'}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      {supportsBarcodeScanner && raw && isBarcodeQuery ? (
                        <button
                          type="button"
                          data-testid="pos-empty-search-quick-add-btn"
                          disabled={Boolean(precheckBarcodeLoading)}
                          onClick={() => {
                            setSearchQuery('');
                            void handleOpenQuickAddFromPos(raw);
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-70 rounded-lg"
                        >
                          {precheckBarcodeLoading ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.75} />
                              <span>Mengecek Database Master...</span>
                            </>
                          ) : (
                            <>
                              <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                              <span>Tambah ke Katalog</span>
                            </>
                          )}
                        </button>
                      ) : raw ? (
                        <button
                          type="button"
                          data-testid="pos-empty-search-goto-catalog-btn"
                          onClick={() => navigate('/catalog/products')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                        >
                          <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                          <span>
                            {isTokoBuahSayur
                              ? 'Tambah Buah/Sayur di Katalog'
                              : isTokoDupa
                              ? 'Tambah Dupa/Alat di Katalog'
                              : 'Tambah di Katalog Barang'}
                          </span>
                        </button>
                      ) : null}
                      {raw && (
                        <button
                          type="button"
                          onClick={() => setSearchQuery('')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-stone-700 bg-stone-100 hover:bg-stone-200 rounded-lg"
                        >
                          Reset Pencarian
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {filteredProducts.map((prod) => {
                  const targetedPromos = getActiveTargetedPromotionsForProduct(activePromos, prod.id);
                  const primaryPromo = targetedPromos[0] ?? null;
                  const isWeightItem = isWeightDecimalUnit(prod.unit);
                  const live = isNonBarcodeRetail
                    ? computeLivePosStock({
                        product: prod,
                        allProducts: products,
                        productRecipes,
                        cart: cartEntries,
                        draftQty: isWeightItem ? 0.5 : 1,
                      })
                    : null;
                  const firstTier = priceTiers
                    .filter((t) => t.productId === prod.id)
                    .sort((a, b) => Number(a.minQty) - Number(b.minQty))[0];

                  return (
                    <div
                      key={prod.id}
                      data-testid={`pos-grid-card-${prod.id}`}
                      className="group bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 hover:border-emerald-600 rounded-xl overflow-hidden transition-colors flex flex-col"
                    >
                      <button
                        type="button"
                        data-testid={`pos-grid-tap-${prod.id}`}
                        onClick={() => {
                          if (isWeighingCapableVertical && isWeightItem) {
                            setWeightPromptState({
                              product: prod,
                              sourceHint: 'Masukkan berat timbangan (gram atau kg) di kasir.',
                            });
                          } else {
                            addToCart(prod, 1);
                          }
                        }}
                        className="text-left flex-1 flex flex-col focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-600"
                      >
                        {isFnb && (
                          <div className="aspect-[4/3] w-full bg-stone-100 dark:bg-stone-800 overflow-hidden">
                            {prod.imageUrl && !imgErrors[prod.id] ? (
                              <img
                                src={prod.imageUrl}
                                alt={prod.name}
                                referrerPolicy="no-referrer"
                                onError={() => setImgErrors((prev) => ({ ...prev, [prod.id]: true }))}
                                className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center bg-stone-50 dark:bg-stone-900 text-stone-400">
                                <UtensilsCrossed className="w-8 h-8" strokeWidth={1.75} />
                              </div>
                            )}
                          </div>
                        )}
                        <div className="p-4 flex-1 flex flex-col justify-between gap-2 w-full">
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-sm font-semibold text-stone-900 dark:text-stone-100 leading-snug">
                                {prod.name}
                                {prod.variantMatrix && prod.variantMatrix.length > 0 && (
                                  <span className="ml-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                                    ({prod.variantMatrix.length} varian)
                                  </span>
                                )}
                                {hasActiveModifierGroups(prod) && (
                                  <span className="ml-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                                    · Opsi racikan
                                  </span>
                                )}
                              </p>
                              {live?.tracksStock && (
                                <span
                                  className={`text-[11px] font-mono tabular-nums shrink-0 ${
                                    live.isLow || live.exceedsStock
                                      ? 'text-rose-600 font-semibold'
                                      : 'text-stone-500'
                                  }`}
                                >
                                  Sisa {live.availableAfterCart.toDecimalPlaces(2).toString()} {prod.unit}
                                </span>
                              )}
                            </div>
                            {isWeighingCapableVertical && (
                              <p className="text-[11px] font-mono text-stone-500 mt-0.5">
                                {prod.pluCode ? `PLU ${prod.pluCode}` : prod.sku}
                                {isWeightItem
                                  ? ` · ${formatRupiah(computePricePer100Gram(prod.sellingPrice))}/100g`
                                  : prod.barcodeQr
                                  ? ` · Barcode ${prod.barcodeQr}`
                                  : ' · Tanpa Barcode'}
                              </p>
                            )}
                            <p className="text-xs text-stone-500 dark:text-stone-400 mt-1 line-clamp-2">
                              {prod.description}
                            </p>
                            {primaryPromo && (
                              <p
                                data-testid={`pos-card-promo-${prod.id}`}
                                className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 mt-1.5"
                              >
                                Promo {formatPromotionShortBadge(primaryPromo)} ·{' '}
                                {formatPromotionPeriodLabel(primaryPromo)}
                              </p>
                            )}
                          </div>
                          <div className="pt-2 flex items-end justify-between gap-2 border-t border-stone-100 dark:border-stone-800">
                            <div>
                              <span className="text-sm font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400 block">
                                {formatRupiah(prod.sellingPrice)}
                                <span className="text-[11px] font-normal text-stone-400">
                                  /{prod.unit}
                                </span>
                              </span>
                              {firstTier && (
                                <span
                                  data-testid={`pos-card-wholesale-${prod.id}`}
                                  className="text-[11px] font-mono tabular-nums text-emerald-700 dark:text-emerald-400 block"
                                >
                                  Grosir &ge;{Number(firstTier.minQty)}: {formatRupiah(firstTier.tierPrice)}
                                </span>
                              )}
                            </div>
                            {!isWeightItem && (
                              <span className="text-xs font-medium text-stone-500 dark:text-stone-400 group-hover:text-emerald-700 dark:group-hover:text-emerald-400 shrink-0">
                                + Keranjang
                              </span>
                            )}
                          </div>
                        </div>
                      </button>

                      {/* Quick fractional weight tap bar + exact gram input for kg/ons/liter items */}
                      {isWeightItem && (
                        <div className="px-4 pb-3 pt-1 flex items-center gap-1.5 bg-stone-50/70 dark:bg-stone-900/40 border-t border-stone-100 dark:border-stone-800">
                          {[0.25, 0.5, 1].map((w) => (
                            <button
                              key={w}
                              type="button"
                              data-testid={`pos-weight-btn-${prod.id}-${String(w).replace('.', '_')}`}
                              onClick={() => addToCart(prod, w)}
                              className="flex-1 py-1.5 text-[11px] font-mono font-semibold tabular-nums text-stone-700 dark:text-stone-200 bg-white dark:bg-stone-900 hover:bg-emerald-50 hover:text-emerald-800 hover:border-emerald-300 border border-stone-200 dark:border-stone-700 rounded-lg transition-colors"
                            >
                              +{String(w).replace('.', ',')} {prod.unit}
                            </button>
                          ))}
                          {isWeighingCapableVertical && (
                            <button
                              type="button"
                              data-testid={`pos-weigh-custom-btn-${prod.id}`}
                              onClick={() =>
                                setWeightPromptState({
                                  product: prod,
                                  sourceHint: 'Masukkan berat hasil timbangan di kasir (gram atau kg).',
                                })
                              }
                              className="px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap"
                            >
                              Timbang
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right 4 Columns: Streamlined Cart-First Panel & Quick Cash Payment */}
          <div
            id="pos-cart-panel"
            className="lg:col-span-4 bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-xl p-4 sm:p-5 space-y-4 lg:sticky lg:top-24"
          >
            {/* Header + Tahan Transaksi (Saran 4) + Kosongkan */}
            <div className="flex items-center justify-between gap-2 border-b border-stone-100 dark:border-stone-800 pb-3">
              <div className="flex items-center gap-1.5 min-w-0">
                <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100 whitespace-nowrap">
                  Keranjang
                </h2>
                <span className="text-xs font-mono text-stone-500 dark:text-stone-400 tabular-nums whitespace-nowrap">
                  ({cart.length} item)
                </span>
              </div>
              {cart.length > 0 && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    data-testid="pos-hold-cart-btn"
                    onClick={handleHoldCurrentCart}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/50 border border-amber-200 dark:border-amber-800 rounded-lg whitespace-nowrap"
                  >
                    <PauseCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>Tahan Nota</span>
                  </button>
                  <button
                    type="button"
                    data-testid="pos-clear-cart-btn"
                    onClick={() => {
                      setCart([]);
                      setCartQtyDrafts({});
                      setCashTenderedInput('');
                      setLastScannedProductId(null);
                    }}
                    className="text-xs font-medium text-rose-600 dark:text-rose-400 hover:text-rose-700 hover:underline whitespace-nowrap"
                  >
                    Kosongkan
                  </button>
                </div>
              )}
            </div>

            {/* Antrean Nota Ditahan (Held Carts Queue — works on all POS verticals & Paket Basic/Pro) */}
            {heldCarts.length > 0 && (
              <div
                data-testid="pos-held-carts-bar"
                className="bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 rounded-lg overflow-hidden"
              >
                <button
                  type="button"
                  data-testid="pos-held-carts-toggle"
                  onClick={() => setShowHeldCartsPanel((v) => !v)}
                  className="w-full px-3 py-2 flex items-center justify-between gap-2 text-xs font-semibold text-amber-950 dark:text-amber-200 hover:bg-amber-100/60 dark:hover:bg-amber-900/40 transition-colors"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <PauseCircle className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" strokeWidth={1.75} />
                    <span>Nota Ditahan ({heldCarts.length})</span>
                  </span>
                  {showHeldCartsPanel ? (
                    <ChevronUp className="w-4 h-4 text-amber-700 dark:text-amber-400" strokeWidth={1.75} />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-amber-700 dark:text-amber-400" strokeWidth={1.75} />
                  )}
                </button>
                {showHeldCartsPanel && (
                  <div className="border-t border-amber-200/80 dark:border-amber-800/70 divide-y divide-amber-200/60 dark:divide-amber-800/50 bg-white/90 dark:bg-[#141312]">
                    {heldCarts.map((held, hIdx) => (
                      <div
                        key={held.id}
                        data-testid={`pos-held-cart-item-${hIdx}`}
                        className="px-3 py-2 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate">
                            {held.label}{' '}
                            <span className="font-normal text-stone-500 dark:text-stone-400">
                              ({held.items.reduce((s, it) => s + it.qty, 0)} item)
                            </span>
                          </p>
                          <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 font-mono tabular-nums">
                            {formatRupiah(held.totalAmount)}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            data-testid={`pos-resume-held-cart-${hIdx}`}
                            onClick={() => {
                              let nextHeld = heldCarts.filter((h) => h.id !== held.id);
                              // Auto-hold active cart first if cashier has items in progress so zero data is lost
                              if (cart.length > 0) {
                                const autoSnap = createHeldCartSnapshot({
                                  items: cart.map((c) => ({
                                    product: c.product,
                                    qty: c.qty,
                                    notes: c.notes,
                                    unitMode: 'BASE',
                                  })),
                                  customerName,
                                  discountInput: discountAmount,
                                  totalAmount: totals.grandTotal.toFixed(4),
                                  existingCount: nextHeld.length,
                                });
                                nextHeld = [autoSnap, ...nextHeld];
                              }
                              const restored: LocalCartItem[] = [];
                              for (const snapItem of held.items) {
                                const prod = products.find((p) => p.id === snapItem.productId);
                                if (prod && prod.isAvailable) {
                                  restored.push({
                                    product: prod,
                                    qty: snapItem.qty,
                                    notes: snapItem.notes,
                                  });
                                }
                              }
                              setHeldCarts(nextHeld);
                              saveHeldCarts(tenant.id, nextHeld);
                              setCart(restored);
                              setCartQtyDrafts({});
                              setCustomerName(held.customerName);
                              setDiscountAmount(held.discountInput || '0');
                              setCashTenderedInput('');
                              setLastScannedProductId(restored[0]?.product.id ?? null);
                              if (nextHeld.length === 0) {
                                setShowHeldCartsPanel(false);
                              }
                              showTimedToast(`Melanjutkan transaksi "${held.label}".`);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-md"
                          >
                            <Play className="w-3 h-3" strokeWidth={1.75} />
                            <span>Lanjutkan</span>
                          </button>
                          <button
                            type="button"
                            data-testid={`pos-delete-held-cart-${hIdx}`}
                            aria-label={`Hapus antrean ${held.label}`}
                            onClick={() => {
                              const nextHeld = heldCarts.filter((h) => h.id !== held.id);
                              setHeldCarts(nextHeld);
                              saveHeldCarts(tenant.id, nextHeld);
                              if (nextHeld.length === 0) setShowHeldCartsPanel(false);
                            }}
                            className="p-1 text-stone-400 hover:text-rose-600 rounded-md"
                          >
                            <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Vertical-essential selectors that must remain immediate (F&B Dine-In/Table, Barbershop Kapster) */}
            {(isFnb || isBarbershop) && (
              <div className="space-y-2.5">
                {isFnb && (
                  <div className="grid grid-cols-3 gap-1 p-1 bg-stone-100 rounded-lg">
                    {(
                      [
                        { id: 'DINE_IN', label: 'Dine-In' },
                        { id: 'TAKEAWAY', label: 'Takeaway' },
                        { id: 'DELIVERY', label: 'Delivery' },
                      ] as const
                    ).map((mode) => (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => setOrderMode(mode.id)}
                        className={`py-1.5 text-[11px] font-semibold rounded-md transition-colors ${
                          orderMode === mode.id
                            ? 'bg-white text-stone-900 shadow-xs'
                            : 'text-stone-600 hover:text-stone-900'
                        }`}
                      >
                        {mode.label}
                      </button>
                    ))}
                  </div>
                )}

                {isFnb && orderMode === 'DINE_IN' && tables.length > 0 && (
                  <div>
                    <label
                      htmlFor="pos-table-select"
                      className="block text-xs font-medium text-stone-600 mb-1"
                    >
                      Nomor Meja
                    </label>
                    <select
                      id="pos-table-select"
                      value={selectedTableId}
                      onChange={(e) => setSelectedTableId(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                    >
                      <option value="">Tanpa Meja</option>
                      {tables.map((t) => (
                        <option key={t.id} value={t.id}>
                          Meja {t.tableNumber}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {isBarbershop && (
                  <div>
                    <label
                      htmlFor="pos-stylist-select"
                      className="flex items-center gap-1.5 text-xs font-medium text-stone-600 mb-1"
                    >
                      <Scissors className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
                      <span>Kapster / Hair Stylist (Komisi Otomatis)</span>
                    </label>
                    <select
                      id="pos-stylist-select"
                      data-testid="pos-stylist-select"
                      value={selectedStylistId}
                      onChange={(e) => setSelectedStylistId(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-stone-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                    >
                      {BARBERSHOP_STYLISTS.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}

            {/* 1. Cart Items FIRST — Immediately visible for fast warung/retail checkout */}
            {cart.length === 0 ? (
              <div className="py-7 px-4 text-center border border-dashed border-stone-200 rounded-lg">
                <p className="text-xs text-stone-500">
                  {supportsBarcodeScanner
                    ? 'Ketuk barang di kiri atau scan barcode untuk mulai transaksi.'
                    : isTokoBuahSayur
                    ? 'Ketuk buah/sayur atau pilih tombol berat (+0,25 / +0,5 / +1 kg) di kiri.'
                    : 'Ketuk barang di kiri untuk mulai transaksi.'}
                </p>
              </div>
            ) : (
              <div
                data-testid="pos-cart-list"
                className="divide-y divide-stone-100 dark:divide-stone-800 max-h-[280px] overflow-y-auto pr-1"
              >
                <AnimatePresence mode="popLayout" initial={false}>
                {pricedCart.map((item, idx) => {
                  const lineTotal = new Decimal(item.effectiveUnitPrice).times(item.qty);
                  const isNewest = idx === 0 && lastScannedProductId === item.product.id;
                  return (
                    <motion.div
                      key={item.cartKey}
                      layout="position"
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{
                        opacity: 0,
                        scale: 0.97,
                        transition: {
                          duration: MOTION_DURATION.fastExit,
                          ease: MOTION_EASE_EXIT,
                        },
                      }}
                      transition={{
                        duration: MOTION_DURATION.micro,
                        ease: MOTION_EASE_OUT,
                        layout: MOTION_SPRING.layout,
                      }}
                      data-testid={`pos-cart-row-${item.cartKey}`}
                      data-product-name={item.product.name}
                      className={`py-2.5 space-y-2 ${
                        isNewest ? 'bg-emerald-50/50 dark:bg-emerald-950/35 -mx-2 px-2 rounded-lg' : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-stone-900 dark:text-stone-100 truncate">
                            {item.product.name}
                            {item.variantName && (
                              <span className="ml-1 text-xs font-normal text-stone-500 dark:text-stone-400">
                                ({item.variantName})
                              </span>
                            )}
                          </p>
                          <p className="text-xs font-mono text-stone-500 dark:text-stone-400 tabular-nums">
                            {formatRupiah(item.effectiveUnitPrice)}/{item.unitLabel}
                            {item.appliedTierLabel && (
                              <span className="ml-1.5 font-sans text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                                · {item.appliedTierLabel}
                              </span>
                            )}
                            {isNewest && (
                              <span className="ml-1.5 font-sans text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                                · Terbaru
                              </span>
                            )}
                          </p>
                          {item.selectedModifiers && item.selectedModifiers.length > 0 && (
                            <p
                              data-testid={`pos-cart-modifiers-${item.cartKey}`}
                              className="text-[11px] text-emerald-800 dark:text-emerald-300 mt-0.5 leading-snug"
                            >
                              {formatModifierSummary(item.selectedModifiers)}
                            </p>
                          )}
                          {hasActiveModifierGroups(item.product) && (
                            <button
                              type="button"
                              data-testid={`pos-cart-edit-modifier-${item.cartKey}`}
                              onClick={() =>
                                setModifierPickerState({
                                  product: item.product,
                                  editingCartKey: item.cartKey,
                                  initialQty: item.qty,
                                  initialSelectedModifiers: item.selectedModifiers,
                                  initialNotes: item.notes,
                                })
                              }
                              className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-stone-600 dark:text-stone-400 hover:text-emerald-700 dark:hover:text-emerald-400 underline"
                            >
                              <SlidersHorizontal className="w-3 h-3" strokeWidth={1.75} />
                              <span>Ubah Opsi Racikan</span>
                            </button>
                          )}
                          {(() => {
                            const productTiers = priceTiers
                              .filter((t) => t.productId === item.product.id)
                              .sort((a, b) => Number(a.minQty) - Number(b.minQty));
                            const nextTier = productTiers.find((t) => Number(t.minQty) > item.qty);

                            if (!nextTier || item.variantId || item.modifierUnitPriceOverride) return null;
                            return (
                              <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                                <button
                                  type="button"
                                  data-testid={`pos-cart-apply-wholesale-${item.product.id}`}
                                  onClick={() =>
                                    setCartItemQty(
                                      item.cartKey,
                                      String(Math.ceil(Number(nextTier.minQty)))
                                    )
                                  }
                                  className="px-2 py-0.5 text-[11px] font-mono font-medium tabular-nums text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md transition-colors whitespace-nowrap"
                                >
                                  Grosir &ge;{Number(nextTier.minQty)} ({formatRupiah(nextTier.tierPrice)})
                                </button>
                              </div>
                            );
                          })()}
                        </div>
                        <div className="flex flex-col items-end gap-1 shrink-0">
                          {(() => {
                            const allowDecimal = isWeightDecimalUnit(item.product.unit);
                            const step = allowDecimal ? 0.5 : 1;
                            return (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => updateQty(item.cartKey, -step)}
                                  aria-label={`Kurangi ${item.product.name}`}
                                  className="w-7 h-7 flex items-center justify-center rounded-md border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
                                >
                                  {item.qty <= step ? (
                                    <Trash2 className="w-3.5 h-3.5 text-rose-600" strokeWidth={1.75} />
                                  ) : (
                                    <Minus className="w-3.5 h-3.5" strokeWidth={1.75} />
                                  )}
                                </button>
                                <input
                                  type="text"
                                  inputMode={allowDecimal ? 'decimal' : 'numeric'}
                                  pattern={allowDecimal ? undefined : '[0-9]*'}
                                  data-testid={`pos-cart-qty-input-${item.cartKey}`}
                                  aria-label={`Jumlah ${item.product.name}`}
                                  value={cartQtyDrafts[item.cartKey] ?? String(item.qty)}
                                  onFocus={(e) => {
                                    setCartQtyDrafts((prev) => ({
                                      ...prev,
                                      [item.cartKey]: String(item.qty),
                                    }));
                                    e.currentTarget.select();
                                  }}
                                  onChange={(e) =>
                                    setCartItemQty(item.cartKey, e.target.value, { commit: false })
                                  }
                                  onBlur={(e) =>
                                    setCartItemQty(item.cartKey, e.target.value, { commit: true })
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      setCartItemQty(item.cartKey, e.currentTarget.value, {
                                        commit: true,
                                      });
                                      e.currentTarget.blur();
                                    } else if (e.key === 'Escape') {
                                      setCartQtyDrafts((prev) => {
                                        const next = { ...prev };
                                        delete next[item.cartKey];
                                        return next;
                                      });
                                      e.currentTarget.blur();
                                    }
                                  }}
                                  className="w-14 h-7 px-1 text-center text-xs font-mono font-semibold tabular-nums text-stone-900 dark:text-stone-100 bg-white dark:bg-[#141312] border border-stone-200 dark:border-stone-700 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                                />
                                <button
                                  type="button"
                                  onClick={() => updateQty(item.cartKey, step)}
                                  aria-label={`Tambah lagi ${item.product.name}`}
                                  className="w-7 h-7 flex items-center justify-center rounded-md border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
                                >
                                  <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                                </button>
                              </div>
                            );
                          })()}
                          <span className="text-[11px] font-mono font-semibold tabular-nums text-stone-700 dark:text-stone-300">
                            {formatRupiah(lineTotal)}
                          </span>
                        </div>
                      </div>
                      {isFnb && (
                        <input
                          type="text"
                          value={item.notes}
                          onChange={(e) => updateNotes(item.cartKey, e.target.value)}
                          placeholder="Catatan dapur/barista (misal: tanpa bawang, sedotan kertas)..."
                          aria-label={`Catatan untuk ${item.product.name}`}
                          className="w-full px-2.5 py-1 text-xs bg-stone-50 dark:bg-[#141312] text-stone-900 dark:text-stone-100 border border-stone-200 dark:border-stone-700 rounded-md focus:outline-none focus:border-emerald-600"
                        />
                      )}
                    </motion.div>
                  );
                })}
                </AnimatePresence>
              </div>
            )}

            {/* 2. Optional Customer & Discount Disclosure Row (Zero clutter for everyday walk-in buyers!) */}
            <div className="pt-2 border-t border-stone-100 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  data-testid="pos-toggle-customer-panel"
                  onClick={() => setShowCustomerPanel((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 text-stone-700 hover:text-stone-900 font-medium"
                >
                  <User className="w-3.5 h-3.5 text-stone-500" strokeWidth={1.75} />
                  <span>
                    Pelanggan:{' '}
                    <strong className="text-stone-900">
                      {customerName.trim() || 'Umum'}
                    </strong>
                  </span>
                  {showCustomerPanel ? (
                    <ChevronUp className="w-3.5 h-3.5 text-stone-400" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-stone-400" />
                  )}
                </button>

                <div className="flex items-center gap-2">
                  {(supportsPromoMenu || hasPromoCrmPro) && (
                    <button
                      type="button"
                      data-testid="pos-open-promo-list-btn"
                      onClick={() => setPromoListModalOpen(true)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 whitespace-nowrap"
                    >
                      <Tag className="w-3 h-3" strokeWidth={1.75} />
                      <span>
                        Daftar Promo ({evaluatedPromos.length})
                        {eligiblePromoCount > 0 ? ` · ${eligiblePromoCount} cocok` : ''}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    data-testid="pos-toggle-discount-panel"
                    onClick={() => setShowDiscountPanel((prev) => !prev)}
                    className="inline-flex items-center gap-1 text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-stone-100 font-medium whitespace-nowrap"
                  >
                    <span>
                      {totals.discount.gt(0)
                        ? `Diskon -${formatRupiah(totals.discount)}`
                        : 'Diskon Kasir'}
                    </span>
                    {showDiscountPanel ? (
                      <ChevronUp className="w-3.5 h-3.5 text-stone-400" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5 text-stone-400" />
                    )}
                  </button>
                </div>
              </div>

              {quickMemberSavedMsg && (
                <div
                  role="status"
                  data-testid="pos-member-saved-toast"
                  className="px-2.5 py-1.5 text-[11px] font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg"
                >
                  {quickMemberSavedMsg}
                </div>
              )}

              {showCustomerPanel && (
                <div className="p-3 bg-stone-50 border border-stone-200 rounded-lg space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="pos-crm-select" className="text-xs font-medium text-stone-700">
                      Pilih Member / Pelanggan
                    </label>
                    <button
                      type="button"
                      data-testid="pos-new-member-btn"
                      onClick={() => {
                        setQuickMemberOpen((prev) => !prev);
                        setQuickMemberName(customerName.trim());
                      }}
                      className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 hover:underline"
                    >
                      {quickMemberOpen ? 'Tutup Form' : '+ Member Baru'}
                    </button>
                  </div>

                  {quickMemberOpen && (
                    <div
                      data-testid="pos-quick-member-form"
                      className="p-2.5 bg-white border border-stone-200 rounded-lg space-y-2"
                    >
                      <input
                        type="text"
                        data-testid="pos-new-member-name"
                        value={quickMemberName}
                        onChange={(e) => setQuickMemberName(e.target.value)}
                        placeholder="Nama lengkap pelanggan *"
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-stone-200 rounded-md focus:outline-none focus:border-emerald-600"
                      />
                      <input
                        type="tel"
                        data-testid="pos-new-member-phone"
                        value={quickMemberPhone}
                        onChange={(e) => setQuickMemberPhone(e.target.value)}
                        placeholder="Nomor WhatsApp / HP (opsional)"
                        className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-stone-200 rounded-md focus:outline-none focus:border-emerald-600"
                      />
                      <input
                        type="text"
                        value={quickMemberNotes}
                        onChange={(e) => setQuickMemberNotes(e.target.value)}
                        placeholder="Catatan singkat (opsional)"
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-stone-200 rounded-md focus:outline-none focus:border-emerald-600"
                      />
                      <div className="flex items-center justify-end gap-1.5 pt-0.5">
                        <button
                          type="button"
                          onClick={() => setQuickMemberOpen(false)}
                          className="px-2.5 py-1 text-[11px] font-medium text-stone-600 bg-white border border-stone-200 rounded-md hover:bg-stone-100"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          data-testid="pos-save-member-btn"
                          disabled={!quickMemberName.trim()}
                          onClick={() => {
                            const trimmed = quickMemberName.trim();
                            if (!trimmed) return;
                            const created = addCrmCustomer({
                              name: trimmed,
                              phoneWa: quickMemberPhone.trim(),
                              totalSpend: '0.0000',
                              totalSpent: '0.0000',
                              loyaltyPoints: 0,
                              receivableBalance: '0.0000',
                              notes: quickMemberNotes.trim() || undefined,
                            });
                            setSelectedCrmId(created.id);
                            setCustomerName(created.name);
                            setQuickMemberName('');
                            setQuickMemberPhone('');
                            setQuickMemberNotes('');
                            setQuickMemberOpen(false);
                            setQuickMemberSavedMsg(
                              `Member "${created.name}" tersimpan dan dipilih untuk transaksi ini.`
                            );
                            window.setTimeout(() => setQuickMemberSavedMsg(null), 4000);
                          }}
                          className="px-3 py-1 text-[11px] font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 rounded-md"
                        >
                          Simpan &amp; Pilih
                        </button>
                      </div>
                    </div>
                  )}

                  {crmCustomers.length > 0 && (
                    <SearchableSelect
                      testId="pos-crm-select"
                      value={selectedCrmId}
                      onChange={(val) => {
                        setSelectedCrmId(val);
                        setRedeemLoyaltyEnabled(false);
                        setRedeemLoyaltyPointsInput('');
                        const found = crmCustomers.find((c) => c.id === val);
                        if (found) setCustomerName(found.name);
                      }}
                      options={crmCustomers.map((c) => ({
                        value: c.id,
                        label: c.name,
                        sublabel: `${c.loyaltyPoints} poin${c.phoneWa ? ` · ${c.phoneWa}` : ''}`,
                        keywords: `${c.phoneWa ?? ''} ${c.notes ?? ''}`,
                      }))}
                      placeholder="Pelanggan Umum (Opsional)"
                      searchPlaceholder="Cari nama atau no. WA pelanggan..."
                      ariaLabel="Pilih pelanggan opsional"
                    />
                  )}

                  {selectedCrmCustomer && loyaltyConfig.enabled && (
                    <div
                      data-testid="pos-loyalty-redeem-box"
                      className="p-2.5 rounded-lg bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-700 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[11px] font-semibold text-stone-800 dark:text-stone-100">
                            Poin Member: <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{selectedCrmCustomer.loyaltyPoints} poin</span>
                          </p>
                          <p className="text-[10px] text-stone-500 dark:text-stone-400">
                            {totals.loyaltyEval?.canRedeem
                              ? `Bisa tukar maks ${totals.loyaltyEval.maxRedeemablePoints} poin (-${formatRupiah(
                                  new Decimal(totals.loyaltyEval.maxRedeemablePoints).times(loyaltyConfig.pointValueRupiah)
                                )})`
                              : totals.loyaltyEval?.reason || `Minimal ${loyaltyConfig.minRedeemPoints} poin untuk ditukar`}
                          </p>
                        </div>
                        {totals.loyaltyEval?.canRedeem && (
                          <button
                            type="button"
                            data-testid="pos-loyalty-redeem-toggle"
                            onClick={() => setRedeemLoyaltyEnabled((v) => !v)}
                            className={`px-3 py-1.5 min-h-[36px] text-[11px] font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                              redeemLoyaltyEnabled
                                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                                : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100'
                            }`}
                          >
                            {redeemLoyaltyEnabled ? 'Aktif · Batal' : 'Tukar Poin'}
                          </button>
                        )}
                      </div>
                      {redeemLoyaltyEnabled && totals.loyaltyEval?.canRedeem && (
                        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-stone-100 dark:border-stone-800">
                          <label
                            htmlFor="pos-loyalty-points-input"
                            className="text-[11px] text-stone-600 dark:text-stone-300 whitespace-nowrap"
                          >
                            Jumlah poin ditukar:
                          </label>
                          <div className="flex items-center gap-1.5">
                            <input
                              id="pos-loyalty-points-input"
                              data-testid="pos-loyalty-points-input"
                              type="number"
                              min={loyaltyConfig.minRedeemPoints}
                              max={totals.loyaltyEval.maxRedeemablePoints}
                              value={redeemLoyaltyPointsInput}
                              placeholder={String(totals.loyaltyEval.maxRedeemablePoints)}
                              onChange={(e) => setRedeemLoyaltyPointsInput(e.target.value)}
                              className="w-20 px-2 py-1 text-right text-xs font-mono tabular-nums bg-stone-50 dark:bg-[#141312] text-stone-900 dark:text-stone-100 border border-stone-200 dark:border-stone-700 rounded-md"
                            />
                            <span className="text-[11px] font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                              -{formatRupiah(totals.loyaltyDisc)}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  <div>
                    <label htmlFor="pos-customer-name" className="sr-only">
                      Nama Pelanggan
                    </label>
                    <input
                      id="pos-customer-name"
                      type="text"
                      value={customerName}
                      onChange={(e) => {
                        setCustomerName(e.target.value);
                        if (selectedCrmId) {
                          setSelectedCrmId('');
                          setRedeemLoyaltyEnabled(false);
                          setRedeemLoyaltyPointsInput('');
                        }
                      }}
                      placeholder="Ketik nama pelanggan (opsional)"
                      className="w-full px-3 py-1.5 text-xs bg-white dark:bg-[#1C1917] text-stone-900 dark:text-stone-100 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:border-emerald-600"
                    />
                  </div>
                </div>
              )}

              {showDiscountPanel && (
                <div
                  data-testid="pos-discount-panel"
                  className="p-3 bg-stone-50 dark:bg-[#141312] border border-stone-200 dark:border-stone-800 rounded-lg space-y-3"
                >
                  {(supportsPromoMenu || hasPromoCrmPro) && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-stone-800 dark:text-stone-100">
                          Promo Tersimpan ({evaluatedPromos.length})
                        </span>
                        <button
                          type="button"
                          onClick={() => setPromoListModalOpen(true)}
                          className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                        >
                          Lihat Semua Promo
                        </button>
                      </div>
                      <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-md bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-700 text-xs">
                        <span className="truncate text-stone-700 dark:text-stone-200">
                          {selectedPromo
                            ? `${selectedPromo.code || 'PROMO'} · ${selectedPromo.name}`
                            : promoSelectionMode === 'AUTO'
                            ? 'Otomatis (belum ada promo cocok)'
                            : 'Tanpa Promo'}
                        </span>
                        {totals.promoDisc.gt(0) && (
                          <span className="font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400 shrink-0">
                            -{formatRupiah(totals.promoDisc)}
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Diskon Langsung Kasir (Sewaktu-waktu / Ad-hoc) */}
                  <div className="pt-2 border-t border-stone-200 dark:border-stone-800 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="pos-discount" className="text-xs font-semibold text-stone-800 dark:text-stone-100 inline-flex items-center gap-1.5">
                        <span>Diskon Langsung Kasir</span>
                        {managerPinRequired && (
                          <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                            {manualDiscountAuthorized ? '· Disetujui' : '· Kunci PIN'}
                          </span>
                        )}
                      </label>
                      {(!managerPinRequired || manualDiscountAuthorized) && (
                        <div className="inline-flex items-center p-0.5 bg-stone-200/80 dark:bg-stone-800 rounded-md">
                          <button
                            type="button"
                            data-testid="pos-manual-disc-fixed"
                            onClick={() => {
                              setManualDiscountMode('FIXED');
                              setDiscountAmount('0');
                            }}
                            className={`px-2 py-0.5 text-[11px] font-semibold rounded transition-colors ${
                              manualDiscountMode === 'FIXED'
                                ? 'bg-white dark:bg-[#1C1917] text-stone-900 dark:text-stone-100 shadow-xs'
                                : 'text-stone-600 dark:text-stone-400'
                            }`}
                          >
                            Rp
                          </button>
                          <button
                            type="button"
                            data-testid="pos-manual-disc-percent"
                            onClick={() => {
                              setManualDiscountMode('PERCENT');
                              setDiscountAmount('0');
                            }}
                            className={`px-2 py-0.5 text-[11px] font-semibold rounded transition-colors ${
                              manualDiscountMode === 'PERCENT'
                                ? 'bg-white dark:bg-[#1C1917] text-stone-900 dark:text-stone-100 shadow-xs'
                                : 'text-stone-600 dark:text-stone-400'
                            }`}
                          >
                            %
                          </button>
                        </div>
                      )}
                    </div>

                    {managerPinRequired && !manualDiscountAuthorized ? (
                      <div className="rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900/70 p-2.5 flex items-center justify-between gap-2">
                        <span className="text-[11px] text-stone-600 dark:text-stone-300 leading-snug">
                          Perlu PIN Pemilik untuk memberi diskon manual.
                        </span>
                        <button
                          type="button"
                          data-testid="pos-unlock-manual-discount-btn"
                          onClick={() => setManualDiscountPinModalOpen(true)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-md whitespace-nowrap shrink-0 transition-colors"
                        >
                          <Lock className="w-3 h-3" strokeWidth={1.75} />
                          <span>Minta PIN</span>
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center gap-2">
                          <input
                            id="pos-discount"
                            data-testid="pos-manual-discount-input"
                            type="number"
                            min={0}
                            max={manualDiscountMode === 'PERCENT' ? 100 : undefined}
                            value={discountAmount}
                            onChange={(e) => setDiscountAmount(e.target.value)}
                            placeholder={manualDiscountMode === 'PERCENT' ? 'Mis. 10' : 'Mis. 5000'}
                            className="flex-1 px-2.5 py-1.5 text-right text-xs font-mono tabular-nums bg-white dark:bg-[#1C1917] text-stone-900 dark:text-stone-100 border border-stone-200 dark:border-stone-700 rounded-md focus:outline-none focus:border-emerald-600"
                          />
                          <span className="text-xs font-mono text-stone-500 dark:text-stone-400 w-7 text-center">
                            {manualDiscountMode === 'PERCENT' ? '%' : 'Rp'}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1">
                          {manualDiscountMode === 'PERCENT'
                            ? [5, 10, 15, 20].map((pct) => (
                                <button
                                  key={pct}
                                  type="button"
                                  onClick={() => setDiscountAmount(String(pct))}
                                  className="px-2 py-1 text-[11px] font-mono font-semibold text-stone-700 dark:text-stone-200 bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-700 hover:border-emerald-500 rounded"
                                >
                                  {pct}%
                                </button>
                              ))
                            : [2000, 5000, 10000].map((rp) => (
                                <button
                                  key={rp}
                                  type="button"
                                  onClick={() => setDiscountAmount(String(rp))}
                                  className="px-2 py-1 text-[11px] font-mono font-semibold text-stone-700 dark:text-stone-200 bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-700 hover:border-emerald-500 rounded"
                                >
                                  Rp{rp / 1000}rb
                                </button>
                              ))}
                          {totals.manualDisc.gt(0) && (
                            <button
                              type="button"
                              onClick={() => {
                                setDiscountAmount('0');
                                setManualDiscountReason('');
                              }}
                              className="px-2 py-1 text-[11px] font-medium text-rose-600 hover:underline ml-auto"
                            >
                              Reset
                            </button>
                          )}
                        </div>

                        {totals.manualDisc.gt(0) && (
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-[11px] text-emerald-700 dark:text-emerald-400 font-mono font-semibold tabular-nums">
                              <span>Potongan langsung:</span>
                              <span>-{formatRupiah(totals.manualDisc)}</span>
                            </div>
                            <input
                              type="text"
                              value={manualDiscountReason}
                              onChange={(e) => setManualDiscountReason(e.target.value)}
                              placeholder="Alasan singkat (opsional, mis. pelanggan tetap)"
                              className="w-full px-2.5 py-1.5 text-[11px] bg-white dark:bg-[#1C1917] text-stone-900 dark:text-stone-100 border border-stone-200 dark:border-stone-700 rounded-md focus:outline-none focus:border-emerald-600"
                            />
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* Dynamic Custom Fields for Orders */}
              {orderCustomFields.map((cf) => (
                <div key={cf.id}>
                  <label
                    htmlFor={`order-cf-${cf.fieldKey}`}
                    className="block text-xs font-medium text-stone-600 mb-1"
                  >
                    {cf.fieldLabel}
                  </label>
                  <input
                    id={`order-cf-${cf.fieldKey}`}
                    type={cf.fieldType === 'NUMBER' ? 'number' : cf.fieldType === 'DATE' ? 'date' : 'text'}
                    value={orderCustomAttrs[cf.fieldKey] ?? ''}
                    onChange={(e) =>
                      setOrderCustomAttrs((prev) => ({ ...prev, [cf.fieldKey]: e.target.value }))
                    }
                    className="w-full px-3 py-1.5 text-sm border border-stone-200 rounded-lg"
                  />
                </div>
              ))}
            </div>

            {/* 3. Totals, Cash Calculator (Uang Diterima & Kembalian) & Checkout */}
            <div className="pt-3 border-t border-stone-200 space-y-3">
              <div className="space-y-1.5 text-xs">
                {(totals.discount.gt(0) ||
                  totals.serviceCharge.gt(0) ||
                  new Decimal(totals.tax.taxAmount).gt(0)) && (
                  <div className="flex justify-between text-stone-600">
                    <span>Subtotal</span>
                    <span className="font-mono tabular-nums">{formatRupiah(totals.subtotal)}</span>
                  </div>
                )}
                {totals.discount.gt(0) && (
                  <div
                    data-testid="pos-active-promo-row"
                    className="flex items-center justify-between gap-2 text-emerald-700 dark:text-emerald-400"
                  >
                    <span className="truncate">
                      {totals.loyaltyPointsUsed > 0 && totals.promoDisc.eq(0) && totals.manualDisc.eq(0)
                        ? `Tukar ${totals.loyaltyPointsUsed} Poin Member`
                        : selectedPromo && totals.promoDisc.gt(0)
                        ? `Promo ${selectedPromo.code}${promoSelectionMode === 'AUTO' ? ' (Otomatis)' : ''}${totals.loyaltyPointsUsed > 0 ? ` + ${totals.loyaltyPointsUsed} Poin` : ''}`
                        : totals.loyaltyPointsUsed > 0
                        ? `Diskon & Tukar ${totals.loyaltyPointsUsed} Poin`
                        : 'Total Diskon / Promo'}
                    </span>
                    <span className="font-mono tabular-nums shrink-0">
                      -{formatRupiah(totals.discount)}
                    </span>
                  </div>
                )}
                {totals.serviceCharge.gt(0) && (
                  <div className="flex justify-between text-stone-600">
                    <span>Service Charge</span>
                    <span className="font-mono tabular-nums">
                      {formatRupiah(totals.serviceCharge)}
                    </span>
                  </div>
                )}
                {new Decimal(totals.tax.taxAmount).gt(0) && (
                  <>
                    {totals.tax.taxType === 'PPN_11_12' && (
                      <div className="flex justify-between text-stone-500">
                        <span>DPP Nilai Lain (11/12)</span>
                        <span className="font-mono tabular-nums">
                          {formatRupiah(totals.tax.dppNilaiLain)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between text-stone-600">
                      <span>{totals.tax.effectiveRateLabel}</span>
                      <span className="font-mono tabular-nums">
                        {formatRupiah(totals.tax.taxAmount)}
                      </span>
                    </div>
                  </>
                )}
                <div className="flex justify-between items-baseline text-base font-bold text-stone-900 dark:text-stone-100 pt-1">
                  <span>Total Bayar</span>
                  <RollingNumber
                    testId="pos-grand-total"
                    formatted={formatRupiah(totals.grandTotal)}
                    className="text-lg text-emerald-700 dark:text-emerald-400"
                  />
                </div>
              </div>

              {/* Payment Selector: Bayar Tunai or QRIS Instan (when Dynamic QRIS inactive) / QRIS Dinamis (when active) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-stone-700">
                    {!isOnline && canUseNonCash ? 'Metode Bayar (Offline · Tunai)' : 'Metode Pembayaran'}
                  </span>
                  {canUseNonCash && isOnline && (
                    <a
                      href={`/customer-display/${encodeURIComponent(displayBranchId)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 hover:underline"
                    >
                      <Monitor className="w-3 h-3" strokeWidth={1.75} />
                      Layar Pelanggan
                    </a>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {availablePosPaymentChannels.map((ch) => {
                    const active = paymentMethod === ch.id;
                    const disabledByOffline = !isOnline && ch.id === 'QRIS_DYNAMIC';
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        disabled={disabledByOffline}
                        data-testid={`pos-pay-${ch.id}`}
                        onClick={() => setPaymentMethod(ch.id)}
                        title={
                          disabledByOffline
                            ? 'Butuh koneksi internet untuk QRIS Dinamis'
                            : ch.id === 'QRIS_STATIC'
                            ? 'Scan QRIS statis milik toko lalu konfirmasi manual oleh kasir'
                            : ch.id === 'SPLIT_CASH_QRIS'
                            ? 'Bayar sebagian Tunai dan sisanya QRIS Instan dalam 1 struk'
                            : undefined
                        }
                        className={`py-2 px-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                          disabledByOffline
                            ? 'bg-stone-100 dark:bg-stone-900 text-stone-400 border-stone-200 dark:border-stone-800 cursor-not-allowed'
                            : active
                            ? 'bg-stone-900 dark:bg-emerald-600 text-white border-stone-900 dark:border-emerald-600'
                            : 'bg-stone-50 dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-800 hover:border-stone-300 dark:hover:border-stone-700'
                        }`}
                      >
                        {ch.id === 'CASH'
                          ? 'Tunai'
                          : ch.id === 'SPLIT_CASH_QRIS'
                          ? 'Campur'
                          : ch.shortLabel}
                      </button>
                    );
                  })}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['EDC_CARD', 'BANK_TRANSFER', 'PAY_LATER'] as PaymentMethod[]).map((m) => {
                    const active = paymentMethod === m;
                    const label =
                      m === 'EDC_CARD'
                        ? 'Kartu EDC'
                        : m === 'BANK_TRANSFER'
                        ? 'Transfer'
                        : 'Kasbon';
                    return (
                      <button
                        key={m}
                        type="button"
                        data-testid={`pos-pay-${m}`}
                        onClick={() => {
                          setPaymentMethod(m);
                          setKasbonError(null);
                        }}
                        className={`py-1.5 px-2 text-xs font-semibold rounded-lg border whitespace-nowrap ${
                          active
                            ? m === 'PAY_LATER'
                              ? 'bg-amber-700 text-white border-amber-700'
                              : 'bg-stone-900 dark:bg-emerald-600 text-white border-stone-900 dark:border-emerald-600'
                            : 'bg-stone-50 dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-800 hover:border-stone-300 dark:hover:border-stone-700'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
                {paymentMethod === 'QRIS_STATIC' && (
                  <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-snug">
                    Menggunakan QRIS statis milik usaha Anda. Setelah pelanggan scan, kasir cek uang masuk lalu konfirmasi manual.
                  </p>
                )}
                {paymentMethod === 'SPLIT_CASH_QRIS' && (
                  <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-snug">
                    Gabungkan pembayaran Tunai di laci dan sisa tagihan via QRIS Instan dalam satu struk.
                  </p>
                )}
                {(paymentMethod === 'EDC_CARD' || paymentMethod === 'BANK_TRANSFER') && (
                  <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-snug">
                    {paymentMethod === 'EDC_CARD'
                      ? 'Dana tercatat otomatis ke Kas di Bank (1102) dan terpisah dari uang tunai laci.'
                      : 'Catat nama bank pengirim & verifikasi mutasi sebelum menyelesaikan transaksi.'}
                  </p>
                )}
                {paymentMethod === 'PAY_LATER' && (
                  <div
                    data-testid="pos-kasbon-panel"
                    className="p-3 rounded-lg bg-stone-50 dark:bg-[#141312] border border-amber-300 dark:border-amber-800/70 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                        Data Pelanggan Kasbon / Tempo *
                      </span>
                      <span className="text-[10px] font-mono text-amber-800 dark:text-amber-300">
                        Masuk Piutang 1104
                      </span>
                    </div>

                    {crmCustomers.length > 0 && (
                      <SearchableSelect
                        testId="pos-kasbon-crm-select"
                        value={selectedCrmId}
                        onChange={(val) => {
                          setSelectedCrmId(val);
                          setKasbonError(null);
                          const found = crmCustomers.find((c) => c.id === val);
                          if (found) {
                            setCustomerName(found.name);
                            setKasbonPhoneInput(found.phoneWa || '');
                          }
                        }}
                        options={crmCustomers.map((c) => ({
                          value: c.id,
                          label: c.name,
                          sublabel: `Bon saat ini: ${formatRupiah(c.receivableBalance || '0')}${c.phoneWa ? ` · ${c.phoneWa}` : ''}`,
                          keywords: `${c.phoneWa ?? ''} ${c.notes ?? ''}`,
                        }))}
                        placeholder="Pilih pelanggan terdaftar..."
                        searchPlaceholder="Cari nama atau no. WA..."
                        ariaLabel="Pilih pelanggan kasbon"
                      />
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        data-testid="pos-kasbon-customer-name"
                        value={customerName}
                        onChange={(e) => {
                          setCustomerName(e.target.value);
                          setKasbonError(null);
                          if (selectedCrmId) setSelectedCrmId('');
                        }}
                        placeholder="Atau ketik nama pelanggan *"
                        className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#1C1917] text-stone-900 dark:text-stone-100 border border-stone-200 dark:border-stone-700 rounded-md focus:outline-none focus:border-emerald-600"
                      />
                      <input
                        type="tel"
                        data-testid="pos-kasbon-customer-phone"
                        value={kasbonPhoneInput}
                        onChange={(e) => setKasbonPhoneInput(e.target.value)}
                        placeholder="No. WA (untuk tagihan)"
                        className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-[#1C1917] text-stone-900 dark:text-stone-100 border border-stone-200 dark:border-stone-700 rounded-md focus:outline-none focus:border-emerald-600"
                      />
                    </div>

                    {selectedCrmId && (() => {
                      const chosen = crmCustomers.find((c) => c.id === selectedCrmId);
                      if (!chosen) return null;
                      const currentBal = new Decimal(chosen.receivableBalance || '0');
                      const nextBal = currentBal.plus(totals.grandTotal);
                      return (
                        <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-stone-600 dark:text-stone-300 pt-1 border-t border-stone-200 dark:border-stone-800">
                          <span>Total bon setelah transaksi:</span>
                          <span className="font-bold text-amber-800 dark:text-amber-300">
                            {formatRupiah(nextBal)}
                          </span>
                        </div>
                      );
                    })()}

                    <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-snug">
                      Stok berkurang &amp; bon otomatis masuk ke menu Pelanggan &amp; Kasbon. Tidak menambah uang tunai laci.
                    </p>

                    {kasbonError && (
                      <p
                        role="alert"
                        data-testid="pos-kasbon-error"
                        className="text-[11px] font-semibold text-rose-700 dark:text-rose-400"
                      >
                        {kasbonError}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Quick Cash Received & Automatic Change Calculator (ALL Verticals when paying CASH!) */}
              {paymentMethod === 'CASH' && cart.length > 0 && (
                <div
                  data-testid="pos-cash-calculator"
                  className="p-3 rounded-lg bg-stone-50 border border-stone-200 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="pos-cash-tendered"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-800"
                    >
                      <Banknote className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
                      <span>Uang Diterima (Opsional)</span>
                    </label>
                    {cashTenderedInput && (
                      <button
                        type="button"
                        onClick={() => setCashTenderedInput('')}
                        className="text-[11px] text-stone-500 hover:text-stone-800 hover:underline"
                      >
                        Reset
                      </button>
                    )}
                  </div>

                  <input
                    id="pos-cash-tendered"
                    data-testid="pos-cash-tendered-input"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={cashTenderedInput}
                    onChange={(e) => setCashTenderedInput(e.target.value)}
                    placeholder={`Kosongkan = Uang Pas (${formatRupiah(totals.grandTotal)})`}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                  />

                  {quickCashSuggestions.length > 0 && (
                    <div className="grid grid-cols-2 gap-1.5">
                      {quickCashSuggestions.map((amt, idx) => (
                        <button
                          key={amt}
                          type="button"
                          data-testid={`pos-quick-cash-${amt}`}
                          onClick={() => setCashTenderedInput(String(amt))}
                          className={`py-1.5 px-2 text-xs font-mono font-semibold tabular-nums rounded-md border transition-colors whitespace-nowrap ${
                            cashTenderedInput === String(amt)
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-white text-stone-800 border-stone-200 hover:border-emerald-400'
                          }`}
                        >
                          {idx === 0 ? 'Uang Pas' : formatRupiah(amt)}
                        </button>
                      ))}
                    </div>
                  )}

                  {cashChangeInfo.hasTenderedInput && (
                    <div
                      data-testid="pos-cash-change-display"
                      className={`flex items-center justify-between px-2.5 py-2 rounded-md text-xs font-semibold ${
                        cashChangeInfo.isSufficient
                          ? 'bg-emerald-50 border border-emerald-200 text-emerald-900'
                          : 'bg-amber-50 border border-amber-200 text-amber-900'
                      }`}
                    >
                      <span>{cashChangeInfo.isSufficient ? 'Kembalian' : 'Uang Kurang'}</span>
                      <RollingNumber
                        formatted={formatRupiah(
                          cashChangeInfo.isSufficient
                            ? cashChangeInfo.changeAmount
                            : cashChangeInfo.shortfallAmount
                        )}
                        className="text-sm"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Optional Thermal Receipt Print Toggle (Compact) */}
              {canUseThermalPrint && (
                <label className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg bg-stone-50 border border-stone-200 cursor-pointer text-xs">
                  <input
                    type="checkbox"
                    data-testid="pos-toggle-print-receipt"
                    checked={autoPrintReceipt}
                    onChange={(e) => setAutoPrintReceipt(e.target.checked)}
                    className="rounded border-stone-300 text-emerald-600 focus:ring-emerald-600"
                  />
                  <span className="font-medium text-stone-700">
                    {autoPrintReceipt
                      ? 'Cetak struk thermal setelah bayar'
                      : 'Tanpa cetak struk (hemat kertas)'}
                  </span>
                </label>
              )}

              <div className="flex flex-col gap-2">
                {checkoutStages.length > 0 && (
                  <StatusStepper stages={checkoutStages} testId="pos-checkout-stepper" />
                )}
                <button
                  ref={checkoutBtnRef}
                  type="button"
                  data-testid="pos-checkout-btn"
                  data-morph-state={
                    checkoutProcessing
                      ? 'loading'
                      : checkoutJustSucceeded
                      ? 'success'
                      : 'idle'
                  }
                  aria-busy={checkoutProcessing || undefined}
                  disabled={
                    checkoutProcessing ||
                    (!checkoutJustSucceeded && cart.length === 0) ||
                    (paymentMethod === 'CASH' &&
                      cashChangeInfo.hasTenderedInput &&
                      !cashChangeInfo.isSufficient)
                  }
                  onClick={() => void handleCheckout()}
                  className={`ka-press w-full min-h-[46px] py-3 px-4 inline-flex items-center justify-center gap-2 text-sm font-semibold text-white rounded-lg transition-colors whitespace-nowrap overflow-hidden ${
                    checkoutJustSucceeded
                      ? 'bg-emerald-700'
                      : 'bg-emerald-600 hover:bg-emerald-700 disabled:bg-stone-200 dark:disabled:bg-stone-800 disabled:text-stone-400 dark:disabled:text-stone-500'
                  }`}
                >
                  <AnimatePresence mode="wait" initial={false}>
                    {checkoutProcessing ? (
                      <motion.span
                        key="checkout-loading"
                        initial={{ opacity: 0, y: 5 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{
                          opacity: 0,
                          y: -5,
                          transition: { duration: MOTION_DURATION.fastExit, ease: MOTION_EASE_EXIT },
                        }}
                        transition={{ duration: MOTION_DURATION.micro, ease: MOTION_EASE_OUT }}
                        className="inline-flex items-center justify-center gap-2"
                      >
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" strokeWidth={1.75} />
                        <span>Memproses Transaksi...</span>
                      </motion.span>
                    ) : checkoutJustSucceeded ? (
                      <motion.span
                        key="checkout-success"
                        initial={{ opacity: 0, scale: 0.92 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{
                          opacity: 0,
                          scale: 0.96,
                          transition: { duration: MOTION_DURATION.fastExit, ease: MOTION_EASE_EXIT },
                        }}
                        transition={{ duration: MOTION_DURATION.micro, ease: MOTION_EASE_OUT }}
                        className="inline-flex items-center justify-center gap-2"
                      >
                        <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={2} />
                        <span>Transaksi Berhasil</span>
                      </motion.span>
                    ) : (
                      <motion.span
                        key={`checkout-idle-${paymentMethod}-${cart.length > 0 ? 'has' : 'empty'}`}
                        initial={{ opacity: 0, y: 3 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{
                          opacity: 0,
                          y: -3,
                          transition: { duration: MOTION_DURATION.fastExit, ease: MOTION_EASE_EXIT },
                        }}
                        transition={{ duration: MOTION_DURATION.micro, ease: MOTION_EASE_OUT }}
                        className="inline-flex items-center justify-center gap-1.5"
                      >
                        {paymentMethod === 'CASH' ? (
                          cart.length > 0 ? (
                            `Bayar Tunai · ${formatRupiah(totals.grandTotal)}`
                          ) : (
                            'Bayar Tunai'
                          )
                        ) : paymentMethod === 'PAY_LATER' ? (
                          cart.length > 0 ? (
                            `Catat Kasbon · ${formatRupiah(totals.grandTotal)}`
                          ) : (
                            'Catat Kasbon'
                          )
                        ) : cart.length > 0 ? (
                          `Bayar ${getPaymentChannelMeta(paymentMethod).shortLabel} · ${formatRupiah(totals.grandTotal)}`
                        ) : (
                          `Bayar ${getPaymentChannelMeta(paymentMethod).shortLabel}`
                        )}
                      </motion.span>
                    )}
                  </AnimatePresence>
                </button>
                {!canUseThermalPrint && (
                  <p
                    data-testid="pos-lite-no-receipt-notice"
                    className="text-[11px] text-stone-500 text-center"
                  >
                    Pembayaran tunai tercatat otomatis tanpa cetak struk thermal.
                  </p>
                )}
                {isFnb && canUseRestoAdvanced && (
                  <button
                    type="button"
                    disabled={cart.length === 0}
                    onClick={handleHoldOpenBill}
                    className="w-full py-2 px-4 text-xs font-semibold text-stone-800 bg-stone-100 hover:bg-stone-200 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
                  >
                    Simpan ke Open Bill / Tahan Pesanan
                  </button>
                )}
                <p
                  data-testid="pos-shortcut-hint"
                  className="hidden lg:block text-[11px] font-mono text-stone-400 dark:text-stone-500 text-center pt-0.5"
                >
                  Pintasan: F2 Cari · F4 Tahan Nota · F8 Bayar
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Spacer on mobile when sticky jump bar is visible so content stays unobstructed */}
        {cart.length > 0 && !isCheckoutBtnVisible && (
          <div className="h-20 lg:hidden" aria-hidden="true" />
        )}
      </div>

      {/* Sticky Mobile Cart Bar -> Opens 1-Tap Draggable Spring Bottom Sheet Checkout */}
      <AnimatePresence>
        {cart.length > 0 && !isCheckoutBtnVisible && !mobileCartSheetOpen && (
          <motion.div
            key="pos-mobile-checkout-bar"
            data-testid="pos-mobile-checkout-bar"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{
              opacity: 0,
              y: 16,
              transition: { duration: MOTION_DURATION.fastExit, ease: MOTION_EASE_EXIT },
            }}
            transition={{ duration: MOTION_DURATION.enter, ease: MOTION_EASE_OUT }}
            className="lg:hidden fixed bottom-[calc(4rem+env(safe-area-inset-bottom))] inset-x-0 z-30 bg-white/95 dark:bg-[#1C1917]/95 backdrop-blur-md border-t border-stone-200 dark:border-stone-800 px-4 py-2.5 flex items-center justify-between gap-3 shadow-md"
          >
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setMobileCartSheetOpen(true);
              }}
              className="min-w-0 text-left flex-1"
            >
              <p className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
                {cart.reduce((s, i) => s + i.qty, 0)} item · Ketuk untuk bayar
              </p>
              <RollingNumber
                formatted={formatRupiah(totals.grandTotal)}
                className="text-base font-bold text-emerald-700 dark:text-emerald-400 truncate"
              />
            </button>
            <button
              type="button"
              data-testid="pos-mobile-open-sheet-btn"
              onClick={() => {
                triggerHaptic('light');
                setMobileCartSheetOpen(true);
              }}
              className="ka-press min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl whitespace-nowrap shrink-0"
            >
              Bayar ({cart.reduce((s, i) => s + i.qty, 0)})
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mobile Checkout Bottom Sheet (Draggable Spring Physics + Fast Exit) */}
      <ViewportPortal>
        <SpringSheetOverlay
          open={mobileCartSheetOpen && cart.length > 0}
          onClose={() => setMobileCartSheetOpen(false)}
          testId="pos-mobile-bottom-sheet"
          ariaLabelledBy="pos-mobile-sheet-title"
          maxWidthClass="sm:max-w-lg"
          allowSwipeDown
        >
          {/* Drag Handle */}
          <div className="pt-2.5 pb-1 flex justify-center shrink-0">
            <span className="w-10 h-1.5 rounded-full bg-stone-300 dark:bg-stone-700" />
          </div>

          {/* Header */}
          <div className="px-4 pb-3 border-b border-stone-100 dark:border-stone-800 flex items-center justify-between gap-2 shrink-0">
            <div>
              <h2
                id="pos-mobile-sheet-title"
                className="text-sm font-bold text-stone-900 dark:text-stone-100"
              >
                Keranjang ({cart.reduce((s, i) => s + i.qty, 0)} item)
              </h2>
              <p className="text-xs font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400 inline-flex items-baseline gap-1">
                <span>Total</span>
                <RollingNumber formatted={formatRupiah(totals.grandTotal)} />
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-testid="pos-mobile-hold-cart-btn"
                onClick={handleHoldCurrentCart}
                className="ka-press inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded-lg"
              >
                <PauseCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Tahan</span>
              </button>
              <button
                type="button"
                onClick={() => setMobileCartSheetOpen(false)}
                aria-label="Tutup keranjang"
                className="ka-press min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-stone-500 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800"
              >
                <X className="w-5 h-5" strokeWidth={1.75} />
              </button>
            </div>
          </div>

          {/* Scrollable Items + Payment Controls */}
          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3.5">
            <div className="divide-y divide-stone-100 dark:divide-stone-800 border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden">
              <AnimatePresence mode="popLayout" initial={false}>
                {pricedCart.map((item) => (
                  <motion.div
                    key={item.cartKey}
                    layout="position"
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{
                      opacity: 0,
                      scale: 0.96,
                      transition: { duration: MOTION_DURATION.fastExit, ease: MOTION_EASE_EXIT },
                    }}
                    transition={{
                      duration: MOTION_DURATION.micro,
                      ease: MOTION_EASE_OUT,
                      layout: MOTION_SPRING.layout,
                    }}
                    className="px-3 py-2.5 flex items-center justify-between gap-2 bg-white dark:bg-[#141312]"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate">
                        {item.product.name}
                      </p>
                      {item.selectedModifiers && item.selectedModifiers.length > 0 && (
                        <p className="text-[10px] text-emerald-700 dark:text-emerald-400 leading-snug">
                          {formatModifierSummary(item.selectedModifiers)}
                        </p>
                      )}
                      {item.notes && (
                        <p className="text-[10px] text-amber-700 dark:text-amber-400">
                          Catatan: {item.notes}
                        </p>
                      )}
                      <p className="text-[11px] font-mono tabular-nums text-stone-500 dark:text-stone-400">
                        {formatRupiah(item.effectiveUnitPrice)} × {item.qty}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('light');
                          updateQty(item.cartKey, -1);
                        }}
                        aria-label={`Kurangi ${item.product.name}`}
                        className="ka-press h-9 w-9 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 flex items-center justify-center text-stone-700 dark:text-stone-200"
                      >
                        <Minus className="w-3.5 h-3.5" strokeWidth={2} />
                      </button>
                      <span className="w-7 text-center text-xs font-mono font-bold tabular-nums">
                        {item.qty}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('light');
                          updateQty(item.cartKey, 1);
                        }}
                        aria-label={`Tambah ${item.product.name}`}
                        className="ka-press h-9 w-9 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 flex items-center justify-center text-stone-700 dark:text-stone-200"
                      >
                        <Plus className="w-3.5 h-3.5" strokeWidth={2} />
                      </button>
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>

                {/* Payment Method */}
                <div className="space-y-1.5">
                  <div className="grid grid-cols-3 gap-1.5">
                    {availablePosPaymentChannels.map((ch) => {
                      const active = paymentMethod === ch.id;
                      const disabledByOffline = !isOnline && ch.id === 'QRIS_DYNAMIC';
                      return (
                        <button
                          key={ch.id}
                          type="button"
                          disabled={disabledByOffline}
                          onClick={() => {
                            triggerHaptic('light');
                            setPaymentMethod(ch.id);
                          }}
                          className={`min-h-[40px] py-2 px-1.5 text-xs font-semibold rounded-xl border transition-colors whitespace-nowrap ${
                            disabledByOffline
                              ? 'bg-stone-100 dark:bg-stone-900 text-stone-400 border-stone-200 dark:border-stone-800 cursor-not-allowed'
                              : active
                              ? 'bg-stone-900 dark:bg-emerald-600 text-white border-stone-900 dark:border-emerald-600'
                              : 'bg-stone-50 dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-800'
                          }`}
                        >
                          {ch.id === 'CASH'
                            ? 'Tunai'
                            : ch.id === 'SPLIT_CASH_QRIS'
                            ? 'Campur'
                            : ch.shortLabel}
                        </button>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['EDC_CARD', 'BANK_TRANSFER', 'PAY_LATER'] as PaymentMethod[]).map((m) => {
                      const active = paymentMethod === m;
                      return (
                        <button
                          key={m}
                          type="button"
                          onClick={() => {
                            triggerHaptic('light');
                            setPaymentMethod(m);
                            setKasbonError(null);
                          }}
                          className={`min-h-[38px] py-1.5 px-2 text-xs font-semibold rounded-xl border whitespace-nowrap ${
                            active
                              ? m === 'PAY_LATER'
                                ? 'bg-amber-700 text-white border-amber-700'
                                : 'bg-stone-900 dark:bg-emerald-600 text-white border-stone-900 dark:border-emerald-600'
                              : 'bg-stone-50 dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-800'
                          }`}
                        >
                          {m === 'EDC_CARD'
                            ? 'Kartu EDC'
                            : m === 'BANK_TRANSFER'
                            ? 'Transfer'
                            : 'Kasbon'}
                        </button>
                      );
                    })}
                  </div>
                  {paymentMethod === 'PAY_LATER' && (
                    <div className="p-3 rounded-xl bg-stone-50 dark:bg-[#141312] border border-amber-300 dark:border-amber-800/70 space-y-2">
                      <p className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                        Nama Pelanggan Kasbon *
                      </p>
                      <input
                        type="text"
                        value={customerName}
                        onChange={(e) => {
                          setCustomerName(e.target.value);
                          setKasbonError(null);
                          if (selectedCrmId) setSelectedCrmId('');
                        }}
                        placeholder="Ketik nama pelanggan *"
                        className="w-full h-10 px-3 text-xs bg-white dark:bg-[#1C1917] text-stone-900 dark:text-stone-100 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:border-emerald-600"
                      />
                      {kasbonError && (
                        <p className="text-[11px] font-semibold text-rose-700 dark:text-rose-400">
                          {kasbonError}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {/* Quick Cash Denominations (1-Tap Pas / 20rb / 50rb / 100rb) */}
                {paymentMethod === 'CASH' && (
                  <div className="p-3 rounded-xl bg-stone-50 dark:bg-[#141312] border border-stone-200 dark:border-stone-800 space-y-2.5">
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      value={cashTenderedInput}
                      onChange={(e) => setCashTenderedInput(e.target.value)}
                      placeholder={`Uang diterima (Pas: ${formatRupiah(totals.grandTotal)})`}
                      className="w-full h-11 px-3 text-sm font-mono tabular-nums bg-white dark:bg-[#1C1917] text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 border border-stone-200 dark:border-stone-700 rounded-xl focus:outline-none focus:border-emerald-600"
                    />
                    {quickCashSuggestions.length > 0 && (
                      <div className="grid grid-cols-2 gap-1.5">
                        {quickCashSuggestions.map((amt, idx) => (
                          <button
                            key={amt}
                            type="button"
                            onClick={() => {
                              triggerHaptic('light');
                              setCashTenderedInput(String(amt));
                            }}
                            className={`min-h-[40px] px-2 text-xs font-mono font-semibold tabular-nums rounded-lg border transition-colors ${
                              cashTenderedInput === String(amt)
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-white dark:bg-[#1C1917] text-stone-800 dark:text-stone-200 border-stone-200 dark:border-stone-700'
                            }`}
                          >
                            {idx === 0 ? 'Uang Pas' : formatRupiah(amt)}
                          </button>
                        ))}
                      </div>
                    )}
                    {cashChangeInfo.hasTenderedInput && (
                      <div
                        className={`flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold ${
                          cashChangeInfo.isSufficient
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-300'
                            : 'bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-300'
                        }`}
                      >
                        <span>{cashChangeInfo.isSufficient ? 'Kembalian' : 'Kurang'}</span>
                        <span className="font-mono tabular-nums text-sm">
                          {formatRupiah(
                            cashChangeInfo.isSufficient
                              ? cashChangeInfo.changeAmount
                              : cashChangeInfo.shortfallAmount
                          )}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Fixed Bottom Primary Checkout Button */}
              <div className="p-4 border-t border-stone-100 dark:border-stone-800 pb-[max(1rem,env(safe-area-inset-bottom))] shrink-0">
                <button
                  type="button"
                  data-testid="pos-mobile-sheet-checkout-btn"
                  aria-busy={checkoutProcessing || undefined}
                  disabled={
                    checkoutProcessing ||
                    (paymentMethod === 'CASH' &&
                      cashChangeInfo.hasTenderedInput &&
                      !cashChangeInfo.isSufficient)
                  }
                  onClick={() => {
                    setMobileCartSheetOpen(false);
                    void handleCheckout();
                  }}
                  className="ka-press w-full h-12 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-stone-300 dark:disabled:bg-stone-800 disabled:text-stone-500 text-sm font-bold text-white"
                >
                  {checkoutProcessing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" strokeWidth={1.75} />
                      <span>Memproses...</span>
                    </>
                  ) : paymentMethod === 'CASH' ? (
                    `Bayar Tunai · ${formatRupiah(totals.grandTotal)}`
                  ) : paymentMethod === 'PAY_LATER' ? (
                    `Catat Kasbon · ${formatRupiah(totals.grandTotal)}`
                  ) : (
                    `Bayar ${getPaymentChannelMeta(paymentMethod).shortLabel} · ${formatRupiah(totals.grandTotal)}`
                  )}
                </button>
              </div>
        </SpringSheetOverlay>
      </ViewportPortal>

      {/* Simplified 1-Step Buka Kasir Modal (Closing & Variance handled in unified DailyClosingModal) */}
      <ModalShell
        open={shiftModalOpen}
        onClose={() => setShiftModalOpen(false)}
        headerId="pos-shift-modal-title"
        testId="pos-open-shift-modal"
        title="Buka Kasir (Catat Modal Laci)"
        subtitle={
          canUseNonCash
            ? 'Masukkan uang tunai awal di laci sebelum melayani transaksi. Semua penjualan akan tercatat otomatis.'
            : 'Masukkan uang tunai awal di laci sebelum melayani transaksi tunai.'
        }
      >
        <div className="p-6 space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              openCashierShift(new Decimal(openingCashInput || '0').toFixed(4));
              setShiftModalOpen(false);
              showTimedToast(
                canUseNonCash
                  ? 'Kasir dibuka. Semua transaksi kini tercatat ke shift ini.'
                  : 'Kasir dibuka. Semua transaksi tunai kini tercatat ke shift ini.',
                3500
              );
            }}
            className="space-y-4"
          >
            <div>
              <p className="text-xs font-medium text-slate-600 mb-2">Pilih Cepat Modal Awal Laci</p>
              <div className="grid grid-cols-4 gap-2">
                {[
                  { label: 'Rp0', value: '0' },
                  { label: 'Rp100rb', value: '100000' },
                  { label: 'Rp200rb', value: '200000' },
                  { label: 'Rp500rb', value: '500000' },
                ].map((preset) => (
                  <button
                    key={preset.value}
                    type="button"
                    onClick={() => setOpeningCashInput(preset.value)}
                    className={`py-2 px-2 text-xs font-semibold rounded-lg border transition-colors ${
                      openingCashInput === preset.value
                        ? 'bg-emerald-50 border-emerald-400 text-emerald-800'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label
                htmlFor="pos-opening-cash-input"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Modal Awal Kas Laci (Rp)
              </label>
              <input
                id="pos-opening-cash-input"
                data-testid="pos-opening-cash-input"
                type="number"
                min={0}
                step={1000}
                required
                value={openingCashInput}
                onChange={(e) => setOpeningCashInput(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
              />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShiftModalOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Batal
              </button>
              <button
                type="submit"
                data-testid="pos-confirm-open-shift-btn"
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
              >
                Buka Kasir Sekarang
              </button>
            </div>
          </form>
        </div>
      </ModalShell>

      {/* Open Bills, Split Bill, Move Table & Void Modal */}
      <ModalShell
        open={openBillsModalOpen}
        onClose={() => setOpenBillsModalOpen(false)}
        headerId="pos-open-bills-title"
        title="Daftar Open Bill · Split Bill · Pindah Meja"
        subtitle="Kelola tagihan terbuka meja restoran tanpa mengganggu transaksi kasir lainnya."
        maxWidthClass="max-w-3xl"
      >
        <div className="p-6 space-y-4">
          {openBills.length === 0 ? (
            <p className="text-sm text-slate-500 text-center py-6">
              Belum ada Open Bill aktif. Klik &ldquo;Simpan ke Open Bill&rdquo; di kasir untuk menahan pesanan meja.
            </p>
          ) : (
            <div className="space-y-3">
              {openBills.map((ord) => (
                <div
                  key={ord.id}
                  className="border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-0.5">
                    <p className="text-sm font-bold text-slate-900">
                      {ord.customerName} {ord.tableNumber ? `· Meja ${ord.tableNumber}` : ''}
                    </p>
                    <p className="text-xs font-mono text-slate-500">
                      {ord.orderNumber} · {ord.items.length} item ·{' '}
                      <strong className="text-emerald-700">{formatRupiah(ord.grandTotal)}</strong>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const settled = settleOpenBill(ord.id, paymentMethod);
                        if (settled) setReceiptOrder(settled);
                        setOpenBillsModalOpen(false);
                      }}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                    >
                      Bayar Lunas
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        splitOpenBill(ord.id, 'EQUAL', 2);
                        setScanToast(`Open Bill ${ord.orderNumber} berhasil di-split rata menjadi 2 tagihan.`);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                    >
                      <Split className="w-3.5 h-3.5" />
                      <span>Split 2</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMoveBillOrder(ord);
                        setMoveTargetTableId(tables[0]?.id ?? '');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                    >
                      <ArrowRightLeft className="w-3.5 h-3.5" />
                      <span>Pindah Meja</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setVoidTargetOrder(ord);
                        setVoidReason('');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      <span>Void</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {moveBillOrder && (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <p className="text-xs font-bold text-slate-900">
                Pindah / Gabung Meja untuk {moveBillOrder.orderNumber}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={moveTargetTableId}
                  onChange={(e) => setMoveTargetTableId(e.target.value)}
                  className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {tables.map((t) => (
                    <option key={t.id} value={t.id}>Meja {t.tableNumber}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    const tbl = tables.find((t) => t.id === moveTargetTableId);
                    if (tbl) {
                      moveOrMergeTable(moveBillOrder.id, tbl.id, tbl.tableNumber);
                      setMoveBillOrder(null);
                    }
                  }}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg"
                >
                  Konfirmasi Pindah
                </button>
              </div>
            </div>
          )}

          {voidTargetOrder && (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 space-y-3">
              <p className="text-xs font-bold text-rose-900">
                Void Transaksi {voidTargetOrder.orderNumber} (Tercatat di Riwayat Pengawasan Kasir)
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  placeholder="Alasan pembatalan wajib diisi..."
                  value={voidReason}
                  onChange={(e) => setVoidReason(e.target.value)}
                  className="flex-1 px-3 py-1.5 text-xs border border-rose-200 rounded-lg bg-white"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (managerPinRequired) {
                      setVoidPinModalOpen(true);
                      return;
                    }
                    voidOrderWithAudit(voidTargetOrder.id, voidReason || 'Dibatalkan tamu');
                    setVoidTargetOrder(null);
                  }}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-rose-600 rounded-lg"
                >
                  Konfirmasi Void
                </button>
              </div>
            </div>
          )}
        </div>
      </ModalShell>

      {/* Zero-Token Non-Cash Automatic Verification Modal */}
      <ModalShell
        open={paymentModalOpen}
        onClose={() => {
          if (!paymentVerifying) {
            setPaymentModalOpen(false);
            setPaymentSession(null);
          }
        }}
        headerId="pos-auto-payment-title"
        title="Pembayaran QRIS Dinamis · Validasi Otomatis DOKU"
        subtitle="Pelanggan cukup scan QRIS Dinamis di bawah ini atau di Layar Pelanggan — status otomatis lunas via DOKU."
      >
        <div data-testid="pos-auto-payment-modal" className="p-6 space-y-5">
          {paymentSessionLoading ? (
            <div className="py-10 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
              <span>Membuat kode QRIS Dinamis DOKU...</span>
            </div>
          ) : gatewayTxn || paymentSession ? (
            <>
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 flex flex-col items-center text-center space-y-3">
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <p className="text-xs font-semibold text-slate-600">
                    {gatewayTxn
                      ? `${gatewayTxn.provider === 'DOKU' ? 'DOKU QRIS Dinamis' : gatewayTxn.provider} · QRIS`
                      : 'QRIS Dinamis · Otomatis'}
                  </p>
                  <a
                    href={`/customer-display/${encodeURIComponent(displayBranchId)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="pos-modal-customer-display-link"
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-900 text-emerald-400 text-[10px] font-bold hover:bg-slate-800"
                  >
                    <Monitor className="w-3 h-3" />
                    Sinkron Layar Pelanggan
                    <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                </div>

                <p className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                  {formatRupiah(gatewayTxn?.totalPayable ?? paymentSession?.payableAmount ?? '0')}
                </p>

                {gatewayTxn && Number(gatewayTxn.customerAdminFee) > 0 && (
                  <p className="text-[11px] text-amber-700 font-medium">
                    Termasuk biaya MDR QRIS {formatRupiah(gatewayTxn.customerAdminFee)} (Akun Titipan 2109)
                  </p>
                )}

                <div className="p-3 bg-white border-2 border-slate-900 rounded-2xl">
                  {gatewayTxn?.qrImageUrl ? (
                    <img
                      src={gatewayTxn.qrImageUrl}
                      alt="QRIS Dinamis DOKU"
                      className="w-[190px] h-[190px] object-contain"
                    />
                  ) : (
                    <QRCodeSVG
                      value={gatewayTxn?.qrString || paymentSession?.paymentCode || 'QRIS'}
                      size={190}
                    />
                  )}
                </div>

                {gatewayTxn?.deeplinkUrl && (
                  <a
                    href={gatewayTxn.deeplinkUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
                  >
                    <span>Buka Halaman QRIS DOKU</span>
                    <ExternalLink className="w-3 h-3 text-emerald-400" />
                  </a>
                )}

                <div className="flex flex-wrap items-center justify-center gap-1.5">
                  {['GoPay', 'OVO', 'DANA', 'ShopeePay', 'BCA Mobile', 'Livin', 'BRImo'].map(
                    (w) => (
                      <span
                        key={w}
                        className="px-2 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-bold text-slate-600"
                      >
                        {w}
                      </span>
                    )
                  )}
                </div>

                <div className="w-full text-[11px] font-mono text-slate-500 flex items-center justify-between pt-2 border-t border-slate-200">
                  <span>Ref: {gatewayTxn?.gatewayRefId || paymentSession?.gatewayRefId}</span>
                  <span className="text-emerald-700 font-semibold">
                    {gatewayTxn
                      ? gatewayTxn.provider === 'DOKU'
                        ? 'DOKU Live QRIS'
                        : 'Tersinkron Live'
                      : `Sig: ${paymentSession?.signature.slice(0, 8)}`}
                  </span>
                </div>
              </div>

              {paymentVerifyError && (
                <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                  {paymentVerifyError}
                </p>
              )}

              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  disabled={paymentVerifying}
                  onClick={() => {
                    setPaymentModalOpen(false);
                    setPaymentSession(null);
                    setGatewayTxn(null);
                    void fetch(`/api/payments/customer-display/${encodeURIComponent(displayBranchId)}/reset`, {
                      method: 'POST',
                      headers: session.token ? { Authorization: `Bearer ${session.token}` } : undefined,
                    }).catch(() => {});
                  }}
                  className="px-4 py-2.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  Batal
                </button>
                {gatewayTxn?.provider === 'DOKU' && (
                  <button
                    type="button"
                    data-testid="pos-check-doku-status-btn"
                    disabled={paymentVerifying}
                    onClick={async () => {
                      setPaymentVerifyError(null);
                      setPaymentVerifying(true);
                      try {
                        const res = await fetch(
                          `/api/payments/${encodeURIComponent(gatewayTxn.id)}/check-status`,
                          {
                            method: 'POST',
                            headers: {
                              'Content-Type': 'application/json',
                              ...(session.token ? { Authorization: `Bearer ${session.token}` } : {}),
                            },
                          }
                        );
                        const json = (await res.json()) as {
                          verified?: boolean;
                          status?: string;
                          error?: string;
                        };
                        if (json.status === 'PAID' || json.verified) {
                          finalizeOrderCheckout(gatewayTxn.gatewayRefId || gatewayTxn.id);
                          return;
                        }
                        setPaymentVerifyError(
                          'Pembayaran QRIS di DOKU masih berstatus MENUNGGU. Pelanggan dapat scan ulang QRIS atau tunggu notifikasi otomatis DOKU.'
                        );
                      } catch {
                        setPaymentVerifyError('Gagal memeriksa status pembayaran ke DOKU.');
                      } finally {
                        setPaymentVerifying(false);
                      }
                    }}
                    className="px-4 py-2.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg"
                  >
                    Cek Status DOKU
                  </button>
                )}
                <button
                  type="button"
                  data-testid="pos-verify-auto-btn"
                  disabled={paymentVerifying}
                  onClick={() => void handleAutoVerifyNonCash()}
                  className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs sm:text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-lg transition-colors"
                >
                  {paymentVerifying ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ShieldCheck className="w-4 h-4" />
                  )}
                  <span>
                    {paymentVerifying
                      ? 'Memverifikasi Pembayaran...'
                      : 'Verifikasi Pembayaran & Selesaikan'}
                  </span>
                </button>
              </div>
            </>
          ) : (
            <div className="space-y-3 text-center py-4">
              <p className="text-xs text-rose-700">{paymentVerifyError || 'Sesi tidak tersedia.'}</p>
              <button
                type="button"
                onClick={() => setPaymentModalOpen(false)}
                className="px-4 py-2 text-xs font-semibold bg-slate-100 rounded-lg"
              >
                Tutup
              </button>
            </div>
          )}
        </div>
      </ModalShell>

      {scannerOpen && (
        <BarcodeScannerModal
          products={sellableProducts}
          continuousDefault={true}
          hardwareDetected={hardwareDetected}
          onDetected={handleBarcodeMatch}
          onHardwareAutoSwitch={handleHardwareAutoSwitchFromCamera}
          onQuickAddUnknownBarcode={(code) => {
            setUnknownScannedBarcode(null);
            void handleOpenQuickAddFromPos(code);
          }}
          onClose={() => setScannerOpen(false)}
        />
      )}

      <QuickAddBarcodeProductModal
        open={quickAddBarcodeModalCode !== null}
        initialBarcode={quickAddBarcodeModalCode ?? ''}
        initialLookupResult={
          quickAddPrecheckedResult &&
          quickAddBarcodeModalCode &&
          quickAddPrecheckedResult.barcode === quickAddBarcodeModalCode
            ? quickAddPrecheckedResult.resolved
            : null
        }
        onClose={() => {
          setQuickAddBarcodeModalCode(null);
          setQuickAddPrecheckedResult(null);
        }}
        onCreated={(created) => {
          setCart((prev) => upsertCartItemNewestFirst(prev, created, 1));
          setLastScannedProductId(created.id);
          setQuickAddPrecheckedResult(null);
          showTimedToast(
            `"${created.name}" (${formatRupiah(created.sellingPrice)}) disimpan ke katalog & langsung masuk keranjang.`,
            4000
          );
        }}
      />

      {receiptOrder && (
        <ThermalReceiptModal
          order={receiptOrder}
          tenant={tenant}
          onClose={() => {
            setReceiptOrder(null);
            resetPosForNewTransaction();
          }}
          onPrinted={() => markReceiptPrinted(tenant.id, receiptOrder.id)}
        />
      )}

      <FonnteSendModal
        open={Boolean(fonnteOrder)}
        onClose={() => setFonnteOrder(null)}
        title={fonnteOrder ? `Kirim Struk ${fonnteOrder.orderNumber} via Fonnte` : 'Kirim Struk WA'}
        defaultPhone={fonnteOrder?.customerPhoneWa ?? ''}
        defaultMessage={fonnteOrder ? buildWhatsappReceiptText(fonnteOrder) : ''}
        documentType="RECEIPT"
        referenceNo={fonnteOrder?.orderNumber}
      />

      <DirectWaCustomerModal
        open={Boolean(directWaOrder)}
        onClose={() => setDirectWaOrder(null)}
        title={
          directWaOrder
            ? `Kirim Rincian Transaksi ${directWaOrder.orderNumber}`
            : 'Kirim Rincian ke Pelanggan'
        }
        subtitle="Rincian transaksi akan dibuka di aplikasi WhatsApp Anda agar siap dikirim ke pelanggan."
        businessWhatsappNumber={tenant.settings?.businessWhatsappNumber}
        defaultCustomerPhone={directWaOrder?.customerPhoneWa ?? ''}
        defaultCustomerName={directWaOrder?.customerName}
        defaultMessage={
          directWaOrder
            ? buildCustomerReceiptWaMessage({ tenant, order: directWaOrder })
            : ''
        }
      />

      <DailyClosingModal
        open={closingModalOpen}
        onClose={() => setClosingModalOpen(false)}
      />

      <OwnerWaReminderModal
        open={waReminderModalOpen}
        onClose={() => setWaReminderModalOpen(false)}
        contextLabel="ringkasan pesanan kasir"
      />

      <ScaleWeightInputModal
        open={weightPromptState !== null}
        product={weightPromptState?.product ?? null}
        sourceHint={weightPromptState?.sourceHint}
        onClose={() => setWeightPromptState(null)}
        onConfirmWeight={(prod, weightKg, weightGrams) => {
          const added = addToCart(prod, weightKg);
          if (added.ok) {
            const lineTotal = new Decimal(prod.sellingPrice)
              .times(weightKg)
              .toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
            showTimedToast(
              `Ditimbang: ${prod.name} · ${weightKg} kg (${weightGrams.toLocaleString('id-ID')} g · ${formatRupiah(lineTotal)})`
            );
          }
        }}
      />

      <ShelfBarcodeLabelModal
        open={shelfLabelModalOpen}
        onClose={() => setShelfLabelModalOpen(false)}
        tenantName={tenant.name}
        products={sellableProducts}
        onSimulateScanToPos={(barcode) => {
          handleBarcodeMatch(barcode, 'MANUAL');
        }}
      />

      <StaticQrisManualModal
        open={staticQrisModalOpen}
        onClose={() => setStaticQrisModalOpen(false)}
        tenant={tenant}
        totalAmount={totals.grandTotal.toFixed(4)}
        token={session.token}
        onSaveStaticQris={(patch) => updateTenantRegionalAndWa(patch)}
        onConfirmManualVerified={(refNote) => {
          setStaticQrisModalOpen(false);
          finalizeOrderCheckout(refNote);
        }}
      />

      <SplitCashQrisModal
        open={splitPaymentModalOpen}
        onClose={() => setSplitPaymentModalOpen(false)}
        tenant={tenant}
        totalAmount={totals.grandTotal.toFixed(4)}
        token={session.token}
        onSaveStaticQris={(patch) => updateTenantRegionalAndWa(patch)}
        onConfirmSplitPaid={({ cashAmount, qrisAmount, referenceNote }) => {
          setSplitPaymentModalOpen(false);
          finalizeOrderCheckout(referenceNote, { cashAmount, qrisAmount });
        }}
      />

      <EdcTransferPaymentModal
        open={edcTransferModalOpen}
        onClose={() => setEdcTransferModalOpen(false)}
        mode={paymentMethod === 'BANK_TRANSFER' ? 'BANK_TRANSFER' : 'EDC_CARD'}
        grandTotal={totals.grandTotal.toFixed(4)}
        onConfirm={({ bankName, referenceNote }) => {
          setEdcTransferModalOpen(false);
          finalizeOrderCheckout(referenceNote, undefined, `${bankName} · ${referenceNote}`);
        }}
      />

      <VariantPickerModal
        open={Boolean(variantPickerProduct)}
        onClose={() => setVariantPickerProduct(null)}
        product={variantPickerProduct}
        onSelectVariant={(prod, variant) => {
          addToCart(prod, 1, variant);
        }}
      />

      <ModifierPickerModal
        open={Boolean(modifierPickerState)}
        product={modifierPickerState?.product ?? null}
        mode={modifierPickerState?.editingCartKey ? 'EDIT' : 'ADD'}
        initialQty={modifierPickerState?.initialQty ?? 1}
        initialSelectedModifiers={modifierPickerState?.initialSelectedModifiers}
        initialNotes={modifierPickerState?.initialNotes ?? ''}
        onClose={() => setModifierPickerState(null)}
        onConfirm={handleConfirmPosModifier}
      />

      <WaDocShareModal
        open={Boolean(waShareReceiptOrder)}
        onClose={() => setWaShareReceiptOrder(null)}
        title={`Kirim Link Nota ${waShareReceiptOrder?.orderNumber ?? ''} ke WhatsApp`}
        recipientLabel="Nomor WhatsApp Pelanggan / Member"
        defaultPhoneWa={waShareReceiptOrder?.customerPhoneWa || ''}
        payload={
          waShareReceiptOrder
            ? buildOrderReceiptPublicDocPayload({
                order: waShareReceiptOrder,
                tenant: activeWorkspace.tenant,
                customerPhoneWa: waShareReceiptOrder.customerPhoneWa || undefined,
                loyaltyPoints: (activeWorkspace.crmCustomers ?? []).find(
                  (c) =>
                    c.name.trim().toLowerCase() ===
                    (waShareReceiptOrder.customerName || '').trim().toLowerCase()
                )?.loyaltyPoints,
              })
            : null
        }
        buildMessage={(shareUrl) => {
          if (!waShareReceiptOrder) return '';
          const matched = (activeWorkspace.crmCustomers ?? []).find(
            (c) =>
              c.name.trim().toLowerCase() ===
              (waShareReceiptOrder.customerName || '').trim().toLowerCase()
          );
          return formatMemberReceiptWaMessage({
            tenantName: activeWorkspace.tenant.name,
            customerName: waShareReceiptOrder.customerName || 'Pelanggan',
            orderNumber: waShareReceiptOrder.orderNumber,
            grandTotal: waShareReceiptOrder.grandTotal,
            loyaltyPoints: matched?.loyaltyPoints,
            shareUrl,
          });
        }}
        authToken={session.token}
      />
      <PosPromoListModal
        open={promoListModalOpen}
        onClose={() => setPromoListModalOpen(false)}
        evaluatedPromos={evaluatedPromos}
        products={products}
        promoSelectionMode={promoSelectionMode}
        selectedPromoId={selectedPromoId}
        activeAppliedPromoId={selectedPromo && totals.promoDisc.gt(0) ? selectedPromo.id : null}
        onSelectAuto={() => {
          setPromoSelectionMode('AUTO');
          setSelectedPromoId('');
        }}
        onSelectNone={() => {
          setPromoSelectionMode('MANUAL');
          setSelectedPromoId('');
        }}
        onSelectPromo={(promoId) => {
          setPromoSelectionMode('MANUAL');
          setSelectedPromoId(promoId);
        }}
        onNavigateManagePromos={() => navigate('/promo-crm')}
      />
      <ManagerPinAuthModal
        open={manualDiscountPinModalOpen}
        tenantId={tenant.id}
        pinHash={tenant.settings?.ownerAuthorizationPinHash}
        actionTitle="Otorisasi Diskon Langsung Kasir"
        actionDescription="Masukkan PIN Pemilik untuk membuka input diskon manual pada transaksi ini."
        onAuthorized={() => {
          setManualDiscountPinModalOpen(false);
          setManualDiscountAuthorized(true);
          recordSecurityAuditLog(
            'POS_SALE',
            'Otorisasi PIN Pemilik disetujui untuk membuka Diskon Langsung Kasir.'
          );
          showTimedToast('Akses Diskon Langsung dibuka untuk transaksi ini.', 3000);
        }}
        onCancel={() => setManualDiscountPinModalOpen(false)}
      />
      <ManagerPinAuthModal
        open={voidPinModalOpen}
        tenantId={tenant.id}
        pinHash={tenant.settings?.ownerAuthorizationPinHash}
        actionTitle="Otorisasi Void Open Bill"
        actionDescription={
          voidTargetOrder
            ? `Masukkan PIN Pemilik untuk membatalkan pesanan ${voidTargetOrder.orderNumber}.`
            : 'Masukkan PIN Pemilik untuk membatalkan transaksi ini.'
        }
        onAuthorized={() => {
          setVoidPinModalOpen(false);
          if (!voidTargetOrder) return;
          const reason = voidReason.trim() || 'Dibatalkan tamu (Otorisasi Pemilik)';
          voidOrderWithAudit(voidTargetOrder.id, reason);
          recordSecurityAuditLog(
            'VOID_ORDER',
            `Otorisasi PIN Pemilik disetujui untuk Void Open Bill ${voidTargetOrder.orderNumber}: ${reason}`
          );
          setVoidTargetOrder(null);
          showTimedToast(`Pesanan ${voidTargetOrder.orderNumber} dibatalkan (Void).`, 3000);
        }}
        onCancel={() => setVoidPinModalOpen(false)}
      />
    </AppShell>
  );
}
