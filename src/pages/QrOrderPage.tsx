/**
 * Mode 2: Smart Mobile Self-Order & Checkout (/order/:tenantSlug/:qrToken & /order/:qrToken/status/:orderId)
 * Supports:
 * - Dynamic QRIS (DOKU) with "Download / Simpan Gambar QRIS" & live SSE webhook confirmation
 * - Bayar Tunai di Kasir with mandatory Indonesian WhatsApp number as anti-spam security confirmation
 * - Live Kitchen Progress Stepper: Menunggu -> Dimasak -> Siap Saji
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Decimal from 'decimal.js';
import { QRCodeSVG } from 'qrcode.react';
import {
  Plus,
  Minus,
  CheckCircle2,
  ArrowLeft,
  UtensilsCrossed,
  QrCode,
  ChefHat,
  ShieldCheck,
  Download,
  RefreshCw,
  ExternalLink,
  Banknote,
  Phone,
  Clock,
  SlidersHorizontal,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { calculateOrderTax } from '../lib/tax/indonesia-tax-engine';
import { formatRupiah, processOrderCheckout } from '../lib/pos/checkout-service';
import { getFrequentlyBoughtTogether } from '../lib/pos/advanced-pos-engine';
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
  normalizeIndonesianWhatsApp,
  type QrCheckoutPaymentChoice,
} from '../lib/payments/qr-cashier-guard';
import { subscribeRealtimeChannel } from '../lib/realtime/realtime-client';
import {
  buildTransactionReceiptPdfDoc,
  deliverPdfDocument,
} from '../lib/pdf/pdf-share-service';
import { isQrisDokuFrozen } from '../lib/saas/platform-modules';
import type {
  Category,
  Order,
  PaymentCategory,
  PaymentTransaction,
  Product,
  RestaurantTable,
  SelectedOrderModifier,
  Tenant,
} from '../types/domain';

interface QrOrderPageProps {
  tenantSlug: string;
  qrToken: string;
  initialStatusOrderId?: string;
}

interface ActiveMobilePayment {
  order: Order;
  transaction: PaymentTransaction;
  instructions: string;
}

interface PublicTenantProjection {
  tenant: Tenant;
  categories: Category[];
  products: Product[];
  tables: RestaurantTable[];
}

export function QrOrderPage({
  tenantSlug,
  qrToken,
  initialStatusOrderId,
}: QrOrderPageProps) {
  const {
    findWorkspaceBySlug,
    workspaces,
    createPendingQrOrder,
    finalizeQrOrderViaWebhook,
    switchTenant,
    navigate,
    regionalTaxRegistry,
    isQrisFrozen: ctxQrisFrozen,
  } = useApp();

  const [serverQrisFrozen, setServerQrisFrozen] = useState<boolean | null>(null);
  const effectiveQrisFrozen = serverQrisFrozen ?? ctxQrisFrozen;

  const localWorkspace =
    findWorkspaceBySlug(tenantSlug) ??
    workspaces.find((w) => w.tables.some((t) => t.qrToken === qrToken)) ??
    workspaces[0];

  const [publicProjection, setPublicProjection] = useState<PublicTenantProjection | null>(null);

  // Fetch public catalog from server (ram/SSE node; hydrates Neon once only on Vercel cold start)
  useEffect(() => {
    let alive = true;
    const loadPublicCatalog = async () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      try {
        const res = await fetch(`/api/public/tenant/${encodeURIComponent(tenantSlug)}`);
        if (!res.ok) return;
        const json = (await res.json()) as Partial<PublicTenantProjection>;
        if (!alive || !json.tenant || !Array.isArray(json.products)) return;
        setPublicProjection({
          tenant: json.tenant,
          categories: Array.isArray(json.categories) ? json.categories : [],
          products: json.products,
          tables: Array.isArray(json.tables) ? json.tables : [],
        });
      } catch {
        // Silent offline fallback to local seed/IndexedDB workspace
      }
    };
    void loadPublicCatalog();
    // Also fetch public platform module freeze state so guest mobile devices always see live policy
    fetch('/api/platform/modules')
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { frozenAddOnCodes?: string[]; qrisDokuFrozen?: boolean } | null) => {
        if (!alive || !json) return;
        if (typeof json.qrisDokuFrozen === 'boolean') {
          setServerQrisFrozen(json.qrisDokuFrozen);
        } else if (Array.isArray(json.frozenAddOnCodes)) {
          setServerQrisFrozen(isQrisDokuFrozen(json.frozenAddOnCodes as never[]));
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [tenantSlug]);

  const effectiveTenant = publicProjection?.tenant ?? localWorkspace.tenant;
  const effectiveProducts = useMemo(() => {
    if (publicProjection?.products && publicProjection.products.length > 0) {
      const localById = new Map(localWorkspace.products.map((p) => [p.id, p]));
      return publicProjection.products.map((p) => {
        if (p.modifierGroups && p.modifierGroups.length > 0) return p;
        const localMatch = localById.get(p.id);
        return localMatch?.modifierGroups?.length
          ? { ...p, modifierGroups: localMatch.modifierGroups }
          : p;
      });
    }
    return localWorkspace.products;
  }, [localWorkspace.products, publicProjection?.products]);
  const effectiveTables =
    publicProjection?.tables && publicProjection.tables.length > 0
      ? publicProjection.tables
      : localWorkspace.tables;

  const table =
    effectiveTables.find((t) => t.qrToken === qrToken) ??
    effectiveTables[0] ?? {
      id: 'tbl-default',
      tenantId: effectiveTenant.id,
      tableNumber: '04',
      qrToken,
      isActive: true,
    };

  const menuItems = useMemo(
    () =>
      effectiveProducts.filter((p) => p.itemType !== 'RAW_MATERIAL' && p.isAvailable),
    [effectiveProducts]
  );

  const [cart, setCart] = useState<
    Array<{
      cartKey: string;
      product: Product;
      qty: number;
      notes: string;
      selectedModifiers?: SelectedOrderModifier[];
      effectiveUnitPrice: string;
    }>
  >([]);
  const [modifierPickerState, setModifierPickerState] = useState<{
    product: Product;
    editingCartKey?: string;
    initialQty?: number;
    initialSelectedModifiers?: SelectedOrderModifier[];
    initialNotes?: string;
  } | null>(null);
  const [customerName, setCustomerName] = useState('');
  const [customerPhoneWa, setCustomerPhoneWa] = useState('');
  const [selectedPayOption, setSelectedPayOption] = useState<QrCheckoutPaymentChoice>(() =>
    effectiveQrisFrozen ? 'CASH_AT_CASHIER' : 'QRIS'
  );
  const [activePayment, setActivePayment] = useState<ActiveMobilePayment | null>(null);

  useEffect(() => {
    if (effectiveQrisFrozen) {
      setSelectedPayOption('CASH_AT_CASHIER');
      setActivePayment(null);
    }
  }, [effectiveQrisFrozen]);
  const [pendingCashOrder, setPendingCashOrder] = useState<{
    order: Order;
    maskedWhatsapp: string;
  } | null>(null);
  const [paidOrder, setPaidOrder] = useState<Order | null>(null);
  const [paidTxn, setPaidTxn] = useState<PaymentTransaction | null>(null);
  const [kitchenStatus, setKitchenStatus] = useState<'PENDING' | 'COOKING' | 'READY' | 'SERVED'>(
    'PENDING'
  );
  const [loading, setLoading] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});
  const qrContainerRef = useRef<HTMLDivElement | null>(null);

  const trackedOrderId =
    initialStatusOrderId ||
    pendingCashOrder?.order.id ||
    activePayment?.order.id ||
    paidOrder?.id ||
    paidTxn?.orderId ||
    paidTxn?.id ||
    null;

  // Real-time zero-DB SSE updates for QR payment confirmation (QRIS or Kasir Tunai) and kitchen progress
  useEffect(() => {
    if (!trackedOrderId) return undefined;
    const unsub = subscribeRealtimeChannel<{
      orderId?: string;
      order?: Order;
      transaction?: PaymentTransaction;
      paymentStatus?: string;
      kitchenStatus?: 'PENDING' | 'COOKING' | 'READY' | 'SERVED';
    }>({
      channel: `order:${trackedOrderId}`,
      onEvent: (evt) => {
        const payload = evt.payload ?? {};
        if (evt.type === 'ORDER_PAYMENT_UPDATE' && payload.paymentStatus === 'PAID') {
          if (payload.transaction) {
            setPaidTxn(payload.transaction);
          }
          const confirmedOrder =
            payload.order ?? pendingCashOrder?.order ?? activePayment?.order ?? null;
          if (confirmedOrder) {
            setPaidOrder({
              ...confirmedOrder,
              paymentStatus: 'PAID',
              kitchenStatus: payload.kitchenStatus ?? confirmedOrder.kitchenStatus ?? 'PENDING',
            });
          }
          setPendingCashOrder(null);
          setActivePayment(null);
          if (payload.kitchenStatus) {
            setKitchenStatus(payload.kitchenStatus);
          }
        } else if (evt.type === 'KITCHEN_TICKET_UPDATE' && payload.kitchenStatus) {
          setKitchenStatus(payload.kitchenStatus);
        }
      },
    });
    return () => unsub();
  }, [activePayment?.order, pendingCashOrder?.order, trackedOrderId]);

  // If landed via App-to-App callback URL (/order/.../status/:orderId), fetch live status immediately
  useEffect(() => {
    if (!initialStatusOrderId) return;
    let alive = true;
    const poll = async () => {
      try {
        const res = await fetch(
          `/api/payments/transactions/${encodeURIComponent(initialStatusOrderId)}`
        );
        if (!res.ok) return;
        const json = (await res.json()) as {
          transaction?: PaymentTransaction;
          kitchenStatus?: 'PENDING' | 'COOKING' | 'READY' | 'SERVED' | null;
        };
        if (!alive || !json.transaction) return;
        if (json.transaction.status === 'PAID' || json.transaction.status === 'SETTLED') {
          setPaidTxn(json.transaction);
          const localOrd = localWorkspace.orders.find(
            (o) => o.id === json.transaction?.orderId || o.orderNumber === json.transaction?.orderNumber
          );
          if (localOrd) setPaidOrder(localOrd);
          if (json.kitchenStatus) setKitchenStatus(json.kitchenStatus);
        }
      } catch {
        // silent poll retry
      }
    };
    void poll();
    const t = window.setInterval(poll, 15_000);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, [initialStatusOrderId, localWorkspace.orders]);

  // Low-frequency fallback polling while guest waits at cashier for Cash confirmation (primary arrives via SSE)
  useEffect(() => {
    if (!pendingCashOrder) return undefined;
    let alive = true;
    const timer = window.setInterval(async () => {
      try {
        const res = await fetch(
          `/api/qr-orders/${encodeURIComponent(pendingCashOrder.order.id)}/status`
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          paymentStatus?: string;
          kitchenStatus?: 'PENDING' | 'COOKING' | 'READY' | 'SERVED';
        };
        if (!alive) return;
        if (data.paymentStatus === 'PAID') {
          setPaidOrder({
            ...pendingCashOrder.order,
            paymentStatus: 'PAID',
            kitchenStatus: data.kitchenStatus ?? 'PENDING',
          });
          setPendingCashOrder(null);
          if (data.kitchenStatus) setKitchenStatus(data.kitchenStatus);
        }
      } catch {
        // silent retry
      }
    }, 15_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [pendingCashOrder]);

  // Low-frequency fallback sync for kitchen progress once paid (primary updates arrive via SSE)
  useEffect(() => {
    if (!paidTxn?.id) return;
    let alive = true;
    const timer = window.setInterval(async () => {
      try {
        const res = await fetch(`/api/payments/transactions/${encodeURIComponent(paidTxn.id)}`);
        if (!res.ok) return;
        const data = (await res.json()) as {
          kitchenStatus?: 'PENDING' | 'COOKING' | 'READY' | 'SERVED' | null;
        };
        if (alive && data.kitchenStatus) setKitchenStatus(data.kitchenStatus);
      } catch {
        // ignore
      }
    }, 15_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [paidTxn?.id]);

  const addItem = (product: Product) => {
    if (hasActiveModifierGroups(product)) {
      setModifierPickerState({ product, initialQty: 1 });
      return;
    }
    const cartKey = product.id;
    setCart((prev) => {
      const existing = prev.find((i) => i.cartKey === cartKey);
      if (existing) {
        return prev.map((i) => (i.cartKey === cartKey ? { ...i, qty: i.qty + 1 } : i));
      }
      return [
        ...prev,
        {
          cartKey,
          product,
          qty: 1,
          notes: '',
          effectiveUnitPrice: product.sellingPrice,
        },
      ];
    });
  };

  const handleConfirmQrModifier = (product: Product, result: ModifierPickerResult) => {
    const sig = buildModifierSignature(result.selectedModifiers, result.notes);
    const nextKey = sig ? `${product.id}::mod:${sig}` : product.id;
    const editingKey = modifierPickerState?.editingCartKey;

    setCart((prev) => {
      const withoutEditing = editingKey ? prev.filter((i) => i.cartKey !== editingKey) : prev;
      const existing = withoutEditing.find((i) => i.cartKey === nextKey);
      if (existing) {
        return withoutEditing.map((i) =>
          i.cartKey === nextKey
            ? {
                ...i,
                qty: editingKey ? result.qty : i.qty + result.qty,
                notes: result.notes,
                selectedModifiers: result.selectedModifiers,
                effectiveUnitPrice: result.effectiveUnitPrice,
              }
            : i
        );
      }
      return [
        ...withoutEditing,
        {
          cartKey: nextKey,
          product,
          qty: result.qty,
          notes: result.notes,
          selectedModifiers: result.selectedModifiers,
          effectiveUnitPrice: result.effectiveUnitPrice,
        },
      ];
    });
    setModifierPickerState(null);
  };

  const changeQty = (cartKey: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((i) => (i.cartKey === cartKey ? { ...i, qty: i.qty + delta } : i))
        .filter((i) => i.qty > 0)
    );
  };

  const updateNote = (cartKey: string, notes: string) => {
    setCart((prev) =>
      prev.map((i) => (i.cartKey === cartKey ? { ...i, notes } : i))
    );
  };

  const totals = useMemo(() => {
    const subtotal = cart.reduce(
      (sum, item) => sum.plus(new Decimal(item.effectiveUnitPrice).times(item.qty)),
      new Decimal(0)
    );
    const serviceCharge = subtotal
      .times(new Decimal(effectiveTenant.serviceChargeRate || '0'))
      .toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
    const tax = calculateOrderTax({
      vertical: effectiveTenant.vertical,
      isPkp: effectiveTenant.isPkp,
      items: cart.map((c) => ({
        lineSubtotal: new Decimal(c.effectiveUnitPrice).times(c.qty).toFixed(4),
        isLuxuryGoods: c.product.isLuxuryGoods,
        isTaxExempt: c.product.isTaxExempt,
      })),
      discountAmount: '0',
      serviceCharge: serviceCharge.toFixed(4),
      regionalTax: effectiveTenant.settings.regionalTax,
      regionalTaxRegistry,
    });
    const grandTotal = subtotal.plus(serviceCharge).plus(new Decimal(tax.taxAmount));
    return { subtotal, serviceCharge, tax, grandTotal };
  }, [cart, effectiveTenant, regionalTaxRegistry]);

  const upsellSuggestions = useMemo(
    () =>
      getFrequentlyBoughtTogether({
        cartProductIds: cart.map((c) => c.product.id),
        orders: localWorkspace.orders,
        products: menuItems,
        limit: 3,
      }),
    [cart, localWorkspace.orders, menuItems]
  );

  const resolveOptionCategory = (): PaymentCategory => 'QRIS_DYNAMIC';

  const handleCreateMobilePayment = async () => {
    if (!cart.length) return;
    setErrorMsg(null);

    // Branch A: Bayar Tunai di Kasir with mandatory Indonesian WhatsApp number safeguard
    if (selectedPayOption === 'CASH_AT_CASHIER') {
      const waCheck = normalizeIndonesianWhatsApp(customerPhoneWa);
      if (!waCheck.ok) {
        setErrorMsg(waCheck.error);
        return;
      }

      setLoading(true);
      try {
        const res = await fetch('/api/qr-orders/cashier-submit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tenantId: effectiveTenant.id,
            tableId: table.id,
            tableNumber: table.tableNumber,
            customerName: customerName.trim() || `Tamu Meja ${table.tableNumber}`,
            customerPhoneWa: waCheck.normalized,
            cart: cart.map((c) => ({
              productId: c.product.id,
              qty: c.qty,
              unitPriceOverride: c.effectiveUnitPrice,
              selectedModifiers: c.selectedModifiers,
              notes: c.notes.trim() || undefined,
            })),
          }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          submitted?: boolean;
          order?: Order;
          maskedWhatsapp?: string;
          error?: string;
        };
        if (!res.ok || (!data.ok && !data.submitted) || !data.order) {
          throw new Error(data.error || 'Gagal mengirim pesanan ke kasir.');
        }

        setPendingCashOrder({
          order: data.order,
          maskedWhatsapp: data.maskedWhatsapp || waCheck.masked,
        });
        setKitchenStatus('PENDING');
        setCart([]);
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'Gagal mengirim pesanan tunai ke kasir.'
        );
      } finally {
        setLoading(false);
      }
      return;
    }

    if (effectiveQrisFrozen) {
      setSelectedPayOption('CASH_AT_CASHIER');
      setErrorMsg('Pembayaran QRIS Dinamis sedang dibekukan sementara. Silakan pilih Bayar Tunai di Kasir.');
      return;
    }

    // Branch B: QRIS Dinamis (DOKU) + zero-DB SSE settlement payload
    setLoading(true);
    try {
      const hasLocalWs = workspaces.some((w) => w.tenant.id === effectiveTenant.id);
      const pendingOrder = hasLocalWs
        ? createPendingQrOrder({
            tenantId: effectiveTenant.id,
            tableId: table.id,
            tableNumber: table.tableNumber,
            customerName: customerName.trim() || `Tamu Meja ${table.tableNumber}`,
            cart: cart.map((c) => ({
              productId: c.product.id,
              qty: c.qty,
              unitPriceOverride: c.effectiveUnitPrice,
              selectedModifiers: c.selectedModifiers,
              notes: c.notes.trim() || undefined,
            })),
          })
        : processOrderCheckout({
            tenant: effectiveTenant,
            products: effectiveProducts,
            recipes: localWorkspace.recipes,
            accounts: localWorkspace.accounts,
            cart: cart.map((c) => ({
              productId: c.product.id,
              qty: c.qty,
              unitPriceOverride: c.effectiveUnitPrice,
              selectedModifiers: c.selectedModifiers,
              notes: c.notes.trim() || undefined,
            })),
            orderSource: 'QR_SELF_ORDER',
            paymentMethod: 'QRIS_DYNAMIC',
            customerName: customerName.trim() || `Tamu Meja ${table.tableNumber}`,
            tableId: table.id,
            tableNumber: table.tableNumber,
            markPaidImmediately: false,
            journalSeqStart: 1,
            regionalTaxRegistry,
          }).order;

      const returnUrl = `${window.location.origin}/order/${encodeURIComponent(
        effectiveTenant.slug
      )}/${encodeURIComponent(table.qrToken)}/status/${encodeURIComponent(pendingOrder.id)}`;

      const res = await fetch('/api/payments/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenantId: effectiveTenant.id,
          orderId: pendingOrder.id,
          orderNumber: pendingOrder.orderNumber,
          customerName: pendingOrder.customerName,
          tableNumber: table.tableNumber,
          checkoutMode: 'MOBILE_SELF_ORDER',
          paymentCategory: resolveOptionCategory(),
          channelCode: selectedPayOption,
          baseAmount: pendingOrder.grandTotal,
          returnUrl,
          pendingOrder,
        }),
      });

      const data = (await res.json()) as {
        transaction?: PaymentTransaction;
        instructions?: string;
        error?: string;
      };
      if (!res.ok || !data.transaction) {
        throw new Error(data.error || 'Gagal membuat tagihan pembayaran.');
      }

      setActivePayment({
        order: pendingOrder,
        transaction: data.transaction,
        instructions: data.instructions || 'Selesaikan pembayaran sesuai instruksi di bawah ini.',
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghubungi layanan pembayaran.');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmOrSimulatePayment = async () => {
    if (!activePayment) return;
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await fetch(
        `/api/payments/${encodeURIComponent(activePayment.transaction.id)}/simulate-pay`,
        { method: 'POST', headers: { 'Content-Type': 'application/json' } }
      );
      const data = (await res.json()) as {
        verified?: boolean;
        transaction?: PaymentTransaction;
        error?: string;
      };
      if (!res.ok || !data.verified || !data.transaction) {
        throw new Error(data.error || 'Verifikasi webhook gagal.');
      }

      const finalized = finalizeQrOrderViaWebhook({
        tenantId: effectiveTenant.id,
        orderId: activePayment.order.id,
        gatewayRefId: data.transaction.gatewayRefId || data.transaction.id,
        mdrFee: data.transaction.gatewayMdrFee,
        paidAt: data.transaction.paidAt || new Date().toISOString(),
      });

      setPaidTxn(data.transaction);
      setPaidOrder(finalized ?? activePayment.order);
      setKitchenStatus('PENDING');
      setCart([]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memverifikasi pembayaran.');
    } finally {
      setLoading(false);
    }
  };

  const handleCheckPaymentStatus = async () => {
    if (!activePayment) return;
    setCheckingStatus(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/payments/${encodeURIComponent(activePayment.transaction.id)}/check-status`,
        { method: 'POST', headers: { 'Content-Type': 'application/json' } }
      );
      const json = (await res.json()) as { status?: string; transaction?: PaymentTransaction };
      if (json.status === 'PAID' && json.transaction) {
        setPaidTxn(json.transaction);
        setPaidOrder(activePayment.order);
      } else {
        setErrorMsg('Status masih MENUNGGU pembayaran. Silakan selesaikan pembayaran di aplikasi Anda.');
      }
    } catch {
      setErrorMsg('Gagal memeriksa status pembayaran.');
    } finally {
      setCheckingStatus(false);
    }
  };

  const handleCheckCashierConfirmStatus = async () => {
    if (!pendingCashOrder) return;
    setCheckingStatus(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/qr-orders/${encodeURIComponent(pendingCashOrder.order.id)}/status`
      );
      const data = (await res.json()) as {
        paymentStatus?: string;
        kitchenStatus?: 'PENDING' | 'COOKING' | 'READY' | 'SERVED';
      };
      if (data.paymentStatus === 'PAID') {
        setPaidOrder({
          ...pendingCashOrder.order,
          paymentStatus: 'PAID',
          kitchenStatus: data.kitchenStatus ?? 'PENDING',
        });
        setPendingCashOrder(null);
        if (data.kitchenStatus) setKitchenStatus(data.kitchenStatus);
      } else {
        setErrorMsg('Pesanan masih menunggu konfirmasi pembayaran tunai di kasir.');
      }
    } catch {
      setErrorMsg('Gagal memeriksa status konfirmasi kasir.');
    } finally {
      setCheckingStatus(false);
    }
  };

  const handleDownloadQrisImage = () => {
    const svgEl = qrContainerRef.current?.querySelector('svg');
    if (!svgEl) return;
    const serializer = new XMLSerializer();
    const svgStr = serializer.serializeToString(svgEl);
    const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `QRIS-${activePayment?.order.orderNumber || 'pesanan'}.svg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const kitchenStepIdx =
    kitchenStatus === 'SERVED' || kitchenStatus === 'READY'
      ? 2
      : kitchenStatus === 'COOKING'
        ? 1
        : 0;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-28">
      {/* Compact Mobile-First Header */}
      <header className="sticky top-0 z-20 bg-white border-b border-slate-200 px-4 h-14 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => {
              switchTenant(effectiveTenant.id);
              navigate('/dashboard');
            }}
            aria-label="Kembali ke Workspace"
            className="p-1.5 -ml-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900 truncate">{effectiveTenant.name}</p>
            <p className="text-[11px] text-emerald-700 font-medium">
              Pesan dari Meja · Meja {table.tableNumber}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            switchTenant(effectiveTenant.id);
            navigate('/kitchen');
          }}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap shrink-0"
        >
          <ChefHat className="w-3.5 h-3.5" />
          <span>Dapur</span>
        </button>
      </header>

      <main className="max-w-xl mx-auto px-4 pt-5 space-y-5">
        {/* Paid Status + Real-Time Kitchen Progress */}
        {paidTxn || paidOrder ? (
          <section
            data-testid="qr-order-paid-status"
            className="bg-white border border-emerald-200 rounded-2xl p-6 space-y-5"
          >
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-7 h-7 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <h1 className="text-lg font-bold text-slate-900">
                  Pembayaran Terverifikasi LUNAS!
                </h1>
                <p className="text-xs text-slate-600 mt-0.5">
                  Pesanan{' '}
                  <span className="font-mono font-semibold">
                    {paidOrder?.orderNumber || paidTxn?.orderNumber}
                  </span>{' '}
                  untuk Meja {table.tableNumber} sudah masuk ke dapur &amp; tercatat otomatis di pembukuan.
                </p>
              </div>
            </div>

            {/* Live Kitchen Progress Stepper */}
            <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-4 space-y-3">
              <p className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
                <ChefHat className="w-4 h-4 text-emerald-700" />
                Progres Pesanan Dapur (Real-Time)
              </p>
              <div className="grid grid-cols-3 gap-2">
                {['Menunggu', 'Dimasak', 'Siap Saji'].map((label, idx) => {
                  const reached = idx <= kitchenStepIdx;
                  return (
                    <div
                      key={label}
                      className={`p-2.5 rounded-xl text-center border text-xs font-bold ${
                        reached
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white text-slate-400 border-slate-200'
                      }`}
                    >
                      {idx + 1}. {label}
                    </div>
                  );
                })}
              </div>
            </div>

            {paidTxn ? (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2 text-xs">
                <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-700" />
                  <span>Bukti Pelunasan Otomatis ({paidTxn.provider})</span>
                </p>
                <div className="flex justify-between text-slate-600">
                  <span>Metode</span>
                  <span className="font-bold text-slate-900">{paidTxn.channelCode}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Total Dibayar</span>
                  <span className="font-mono font-bold text-emerald-700">
                    {formatRupiah(paidTxn.totalPayable)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Referensi Gateway</span>
                  <span className="font-mono text-[11px] text-slate-900">
                    {paidTxn.gatewayRefId || paidTxn.id}
                  </span>
                </div>
              </div>
            ) : (
              paidOrder && (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2 text-xs">
                  <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                    <Banknote className="w-4 h-4 text-emerald-700" />
                    <span>Bukti Konfirmasi Pembayaran Kasir</span>
                  </p>
                  <div className="flex justify-between text-slate-600">
                    <span>Metode</span>
                    <span className="font-bold text-slate-900">TUNAI DI KASIR</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Total Dibayar</span>
                    <span className="font-mono font-bold text-emerald-700">
                      {formatRupiah(paidOrder.grandTotal)}
                    </span>
                  </div>
                </div>
              )
            )}

            {paidOrder && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid="qr-receipt-download-pdf"
                  onClick={() => {
                    const doc = buildTransactionReceiptPdfDoc({
                      tenant: effectiveTenant,
                      order: paidOrder,
                    });
                    void deliverPdfDocument({
                      doc,
                      fileName: `Bukti-${paidOrder.orderNumber}.pdf`,
                      title: `Bukti Pesanan ${paidOrder.orderNumber}`,
                      shareText: `Bukti pesanan ${paidOrder.orderNumber} dari ${effectiveTenant.name}.`,
                      mode: 'download',
                    });
                  }}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-semibold text-stone-800 bg-white hover:bg-stone-50 border border-stone-300 rounded-lg"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Unduh Bukti PDF</span>
                </button>
                <button
                  type="button"
                  data-testid="qr-receipt-share-wa"
                  onClick={() => {
                    const doc = buildTransactionReceiptPdfDoc({
                      tenant: effectiveTenant,
                      order: paidOrder,
                    });
                    void deliverPdfDocument({
                      doc,
                      fileName: `Bukti-${paidOrder.orderNumber}.pdf`,
                      title: `Bukti Pesanan ${paidOrder.orderNumber}`,
                      customerWhatsapp: customerPhoneWa || undefined,
                      shareText: `Halo, berikut bukti pesanan ${paidOrder.orderNumber} dari ${effectiveTenant.name} sebesar ${formatRupiah(paidOrder.grandTotal)}.`,
                      mode: 'share_wa',
                    });
                  }}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg"
                >
                  <Phone className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Bagikan PDF ke WA</span>
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  switchTenant(effectiveTenant.id);
                  navigate('/kitchen');
                }}
                className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
              >
                Lihat di Layar Dapur
              </button>
              <button
                type="button"
                onClick={() => {
                  setPaidOrder(null);
                  setPaidTxn(null);
                  setActivePayment(null);
                  setPendingCashOrder(null);
                }}
                className="w-full py-2.5 px-4 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Pesan Menu Tambahan
              </button>
            </div>
          </section>
        ) : pendingCashOrder ? (
          /* Pending Cashier Confirmation Screen (Pay Cash at Cashier with WA Security) */
          <section
            data-testid="qr-cashier-pending-screen"
            className="bg-white border border-amber-200 rounded-2xl p-6 space-y-5 text-center"
          >
            <div className="space-y-1.5">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-50 text-amber-800 text-[11px] font-bold">
                <Clock className="w-3.5 h-3.5" />
                Menunggu Pembayaran Tunai di Kasir · Meja {table.tableNumber}
              </span>
              <h1 className="text-2xl font-extrabold font-mono text-slate-900">
                {formatRupiah(pendingCashOrder.order.grandTotal)}
              </h1>
              <p className="text-xs text-slate-600">
                Nomor Pesanan:{' '}
                <span className="font-mono font-bold text-slate-900">
                  {pendingCashOrder.order.orderNumber}
                </span>
              </p>
            </div>

            <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-4 text-left space-y-2 text-xs">
              <p className="font-semibold text-amber-950 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0" />
                <span>Pengaman WhatsApp Terdaftar: {pendingCashOrder.maskedWhatsapp}</span>
              </p>
              <p className="text-amber-900 leading-relaxed">
                Silakan menuju meja kasir dan sebutkan{' '}
                <strong>{pendingCashOrder.order.orderNumber}</strong> atau nama{' '}
                <strong>{pendingCashOrder.order.customerName}</strong>. Pesanan otomatis masuk ke
                dapur dan layar ini berubah menjadi <strong>LUNAS</strong> begitu kasir mengonfirmasi
                pembayaran tunai Anda.
              </p>
            </div>

            {errorMsg && (
              <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-3">
                {errorMsg}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                data-testid="qr-cashier-check-status-btn"
                disabled={checkingStatus}
                onClick={() => void handleCheckCashierConfirmStatus()}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 px-4 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checkingStatus ? 'animate-spin' : ''}`} />
                <span>Periksa Status Kasir</span>
              </button>
              <button
                type="button"
                onClick={() => setPendingCashOrder(null)}
                className="py-2.5 px-4 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl"
              >
                Pesan Menu Lagi
              </button>
            </div>
          </section>
        ) : activePayment ? (
          /* Mode 2 Smart Mobile Checkout Screen (Dynamic QRIS DOKU) */
          <section
            data-testid="qr-mobile-payment-screen"
            className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5 text-center"
          >
            <div className="space-y-1">
              <span className="inline-block px-2.5 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 text-[11px] font-bold">
                {activePayment.transaction.channelCode} · Meja {table.tableNumber}
              </span>
              <h1 className="text-2xl font-extrabold font-mono text-slate-900">
                {formatRupiah(activePayment.transaction.totalPayable)}
              </h1>
              {Number(activePayment.transaction.customerAdminFee) > 0 && (
                <p className="text-[11px] text-amber-700">
                  Termasuk biaya layanan pembayaran{' '}
                  {formatRupiah(activePayment.transaction.customerAdminFee)}
                </p>
              )}
              <p className="text-xs text-slate-500">{activePayment.instructions}</p>
            </div>

            {/* Dynamic QRIS + Download QRIS Image + Optional DOKU Checkout Link */}
            <div className="space-y-3">
              <div
                ref={qrContainerRef}
                className="inline-flex p-4 bg-white border-2 border-slate-900 rounded-2xl"
              >
                {activePayment.transaction.qrImageUrl ? (
                  <img
                    src={activePayment.transaction.qrImageUrl}
                    alt="QRIS Dinamis DOKU"
                    className="w-[210px] h-[210px] object-contain"
                  />
                ) : (
                  <QRCodeSVG
                    value={activePayment.transaction.qrString || 'QRIS'}
                    size={210}
                    level="M"
                  />
                )}
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  data-testid="btn-download-qris"
                  onClick={handleDownloadQrisImage}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-bold hover:bg-slate-50"
                >
                  <Download className="w-4 h-4 text-emerald-600" />
                  Download / Simpan Gambar QRIS
                </button>
                {activePayment.transaction.deeplinkUrl && (
                  <a
                    href={activePayment.transaction.deeplinkUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="mobile-deeplink-btn"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800"
                  >
                    Buka QRIS DOKU
                    <ExternalLink className="w-3.5 h-3.5 text-emerald-400" />
                  </a>
                )}
              </div>
            </div>

            {errorMsg && (
              <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-3">
                {errorMsg}
              </p>
            )}

            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                data-testid="mobile-simulate-paid-btn"
                disabled={loading}
                onClick={() => void handleConfirmOrSimulatePayment()}
                className="w-full py-3 px-4 text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-xl transition-colors"
              >
                {loading
                  ? 'Memverifikasi Pembayaran...'
                  : 'Simulasi Bayar Lunas Sekarang (Webhook)'}
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={checkingStatus}
                  onClick={() => void handleCheckPaymentStatus()}
                  className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checkingStatus ? 'animate-spin' : ''}`} />
                  Cek Status Pembayaran
                </button>
                <button
                  type="button"
                  onClick={() => setActivePayment(null)}
                  className="py-2 px-3 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded-xl"
                >
                  Ganti Metode / Menu
                </button>
              </div>
            </div>
          </section>
        ) : (
          /* Mobile-First Menu Browsing + Smart Payment Method Selector */
          <>
            <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h1 className="text-base font-bold text-slate-900">Pesan Langsung dari Meja</h1>
                <span className="text-xs font-mono text-slate-500">Meja {table.tableNumber}</span>
              </div>
              <div>
                <label htmlFor="qr-customer-name" className="block text-xs text-slate-600 mb-1">
                  Nama Pemesan (Opsional)
                </label>
                <input
                  id="qr-customer-name"
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder={`Tamu Meja ${table.tableNumber}`}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                />
              </div>
            </section>

            {/* Menu List */}
            <section className="space-y-3" aria-label="Daftar Menu">
              {menuItems.map((item) => {
                const itemCartLines = cart.filter((c) => c.product.id === item.id);
                const totalItemQty = itemCartLines.reduce((sum, c) => sum + c.qty, 0);
                const simpleLine = !hasActiveModifierGroups(item) ? itemCartLines[0] : undefined;
                const hasMods = hasActiveModifierGroups(item);
                return (
                  <article
                    key={item.id}
                    className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col"
                  >
                    <div className="flex gap-3.5 p-3.5">
                      <div className="w-24 h-24 rounded-xl overflow-hidden bg-slate-100 shrink-0">
                        {item.imageUrl && !imgErrors[item.id] ? (
                          <img
                            src={item.imageUrl}
                            alt={item.name}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setImgErrors((prev) => ({ ...prev, [item.id]: true }))
                            }
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-slate-400">
                            <UtensilsCrossed className="w-6 h-6" />
                          </div>
                        )}
                      </div>

                      <div className="flex-1 min-w-0 flex flex-col justify-between">
                        <div>
                          <h2 className="text-sm font-semibold text-slate-900 leading-snug">
                            {item.name}
                          </h2>
                          <p className="text-xs text-slate-500 mt-1 line-clamp-2">
                            {item.description}
                          </p>
                          {hasMods && (
                            <p className="text-[11px] font-medium text-emerald-700 mt-1 flex items-center gap-1">
                              <SlidersHorizontal className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                              <span>
                                Bisa pilih {(item.modifierGroups ?? []).slice(0, 3).map((g) => g.name).join(', ')}
                              </span>
                            </p>
                          )}
                        </div>

                        <div className="pt-2 flex items-center justify-between gap-2">
                          <span className="text-sm font-mono font-bold tabular-nums text-emerald-700">
                            {formatRupiah(item.sellingPrice)}
                          </span>

                          {simpleLine ? (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => changeQty(simpleLine.cartKey, -1)}
                                aria-label={`Kurangi ${item.name}`}
                                className="w-8 h-8 rounded-lg border border-slate-200 flex items-center justify-center text-slate-700"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <span className="text-xs font-mono font-bold tabular-nums w-5 text-center">
                                {simpleLine.qty}
                              </span>
                              <button
                                type="button"
                                onClick={() => changeQty(simpleLine.cartKey, 1)}
                                aria-label={`Tambah ${item.name}`}
                                className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              data-testid={`qr-order-add-${item.id}`}
                              onClick={() => addItem(item)}
                              aria-label={`Pesan ${item.name}`}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors whitespace-nowrap"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>
                                {hasMods
                                  ? totalItemQty > 0
                                    ? `Tambah Varian (${totalItemQty})`
                                    : 'Pilih Opsi'
                                  : 'Tambah'}
                              </span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {simpleLine && (
                      <div className="px-3.5 pb-3.5 pt-0">
                        <input
                          type="text"
                          value={simpleLine.notes}
                          onChange={(e) => updateNote(simpleLine.cartKey, e.target.value)}
                          placeholder="Catatan khusus (misal: pedas sedang, tanpa acar)..."
                          aria-label={`Catatan untuk ${item.name}`}
                          className="w-full px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                        />
                      </div>
                    )}

                    {hasMods && itemCartLines.length > 0 && (
                      <div className="px-3.5 pb-3.5 pt-0 space-y-2">
                        {itemCartLines.map((line) => (
                          <div
                            key={line.cartKey}
                            data-testid={`qr-cart-line-${line.cartKey}`}
                            className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0 flex-1">
                              {line.selectedModifiers && line.selectedModifiers.length > 0 && (
                                <p className="text-[11px] font-medium text-slate-800">
                                  {formatModifierSummary(line.selectedModifiers)}
                                </p>
                              )}
                              {line.notes && (
                                <p className="text-[11px] text-amber-800 mt-0.5">
                                  Catatan: {line.notes}
                                </p>
                              )}
                              <div className="flex items-center gap-2 mt-1">
                                <span className="text-[11px] font-mono font-semibold tabular-nums text-emerald-700">
                                  {formatRupiah(line.effectiveUnitPrice)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setModifierPickerState({
                                      product: item,
                                      editingCartKey: line.cartKey,
                                      initialQty: line.qty,
                                      initialSelectedModifiers: line.selectedModifiers,
                                      initialNotes: line.notes,
                                    })
                                  }
                                  className="text-[11px] font-semibold text-slate-600 hover:text-emerald-700 underline"
                                >
                                  Ubah Opsi
                                </button>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => changeQty(line.cartKey, -1)}
                                aria-label={`Kurangi ${item.name}`}
                                className="w-7 h-7 rounded-lg border border-slate-200 bg-white flex items-center justify-center text-slate-700"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <span className="text-xs font-mono font-bold tabular-nums w-5 text-center">
                                {line.qty}
                              </span>
                              <button
                                type="button"
                                onClick={() => changeQty(line.cartKey, 1)}
                                aria-label={`Tambah ${item.name}`}
                                className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </article>
                );
              })}
            </section>

            {/* Payment Option Picker: Dynamic QRIS OR Cash at Cashier with WA Safeguard */}
            {cart.length > 0 && (
              <section
                data-testid="mobile-payment-method-picker"
                className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3"
              >
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    {effectiveQrisFrozen ? 'Pembayaran Tunai di Kasir' : 'Pilih Metode Pembayaran'}
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    {effectiveQrisFrozen
                      ? 'Pembayaran dilakukan tunai di meja kasir. Masukkan nomor WhatsApp Anda lalu kirim pesanan.'
                      : 'Bayar lewat QRIS dari HP Anda, atau bayar tunai di meja kasir dengan nomor WhatsApp.'}
                  </p>
                </div>

                <div className="space-y-2.5">
                  {!effectiveQrisFrozen && (
                    <button
                      type="button"
                      data-testid="mobile-opt-QRIS"
                      onClick={() => {
                        setSelectedPayOption('QRIS');
                        setErrorMsg(null);
                      }}
                      className={`w-full text-left p-3 rounded-xl border-2 flex items-center justify-between transition-colors ${
                        selectedPayOption === 'QRIS'
                          ? 'border-emerald-600 bg-emerald-50/70'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <QrCode
                          className={`w-5 h-5 shrink-0 ${
                            selectedPayOption === 'QRIS' ? 'text-emerald-700' : 'text-slate-500'
                          }`}
                        />
                        <div>
                          <p className="text-xs font-bold text-slate-900">
                            QRIS Dinamis · Otomatis Lunas
                          </p>
                          <p className="text-[10px] text-slate-600">
                            Nominal otomatis terisi &amp; langsung masuk dapur setelah lunas
                          </p>
                        </div>
                      </div>
                      <CheckCircle2
                        className={`w-4 h-4 shrink-0 ${
                          selectedPayOption === 'QRIS' ? 'text-emerald-600' : 'text-slate-300'
                        }`}
                      />
                    </button>
                  )}

                  <button
                    type="button"
                    data-testid="mobile-opt-CASH_AT_CASHIER"
                    onClick={() => {
                      setSelectedPayOption('CASH_AT_CASHIER');
                      setErrorMsg(null);
                    }}
                    className={`w-full text-left p-3 rounded-xl border-2 flex items-center justify-between transition-colors ${
                      selectedPayOption === 'CASH_AT_CASHIER'
                        ? 'border-amber-600 bg-amber-50/70'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <Banknote
                        className={`w-5 h-5 shrink-0 ${
                          selectedPayOption === 'CASH_AT_CASHIER'
                            ? 'text-amber-700'
                            : 'text-slate-500'
                        }`}
                      />
                      <div>
                        <p className="text-xs font-bold text-slate-900">
                          Bayar Tunai di Kasir (Wajib No. WhatsApp)
                        </p>
                        <p className="text-[10px] text-slate-600">
                          Pesanan dikirim ke kasir · diproses ke dapur setelah dibayar di kasir
                        </p>
                      </div>
                    </div>
                    <CheckCircle2
                      className={`w-4 h-4 shrink-0 ${
                        selectedPayOption === 'CASH_AT_CASHIER'
                          ? 'text-amber-600'
                          : 'text-slate-300'
                      }`}
                    />
                  </button>
                </div>

                {selectedPayOption === 'CASH_AT_CASHIER' && (
                  <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3 space-y-1.5">
                    <label
                      htmlFor="qr-customer-wa"
                      className="flex items-center gap-1.5 text-xs font-semibold text-amber-950"
                    >
                      <Phone className="w-3.5 h-3.5 text-amber-700" />
                      <span>Nomor WhatsApp Aktif (Wajib untuk Keamanan Pesanan)</span>
                    </label>
                    <input
                      id="qr-customer-wa"
                      data-testid="qr-customer-wa-input"
                      type="tel"
                      inputMode="tel"
                      value={customerPhoneWa}
                      onChange={(e) => setCustomerPhoneWa(e.target.value)}
                      placeholder="Contoh: 081234567890"
                      className="w-full px-3 py-2 text-sm bg-white border border-amber-300 rounded-lg focus:outline-none focus:border-amber-600 font-mono"
                    />
                    <p className="text-[10px] text-amber-800">
                      Digunakan kasir untuk verifikasi &amp; mencegah pesanan fiktif sebelum
                      makanan dimasak.
                    </p>
                  </div>
                )}

                {errorMsg && (
                  <p
                    data-testid="qr-checkout-error"
                    className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2.5"
                  >
                    {errorMsg}
                  </p>
                )}
              </section>
            )}

            {/* 0-Token SQL Smart Upselling */}
            {upsellSuggestions.length > 0 && (
              <section
                data-testid="qr-smart-upsell-section"
                className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-4 space-y-3"
              >
                <div>
                  <h2 className="text-xs font-bold text-emerald-950">Sering Dipesan Bersama</h2>
                  <p className="text-[11px] text-emerald-800">
                    Rekomendasi otomatis berdasarkan riwayat pesanan tamu lainnya.
                  </p>
                </div>
                <div className="grid grid-cols-1 gap-2">
                  {upsellSuggestions.map((s) => (
                    <div
                      key={s.product.id}
                      className="bg-white border border-emerald-200/80 rounded-xl p-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 truncate">
                          {s.product.name}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {s.reason} ·{' '}
                          <span className="font-mono font-semibold text-emerald-700">
                            {formatRupiah(s.product.sellingPrice)}
                          </span>
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => addItem(s.product)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shrink-0 whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Tambah</span>
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </main>

      {/* Sticky Bottom Checkout Bar */}
      {!activePayment && !pendingCashOrder && !paidTxn && !paidOrder && cart.length > 0 && (
        <div className="fixed bottom-0 inset-x-0 z-20 bg-white border-t border-slate-200 px-4 py-3">
          <div className="max-w-xl mx-auto flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[11px] text-slate-500">
                {cart.reduce((s, c) => s + c.qty, 0)} item ·{' '}
                {selectedPayOption === 'CASH_AT_CASHIER' ? 'Tunai di Kasir' : 'QRIS Dinamis'}
              </p>
              <p className="text-base font-bold font-mono tabular-nums text-slate-900">
                {formatRupiah(totals.grandTotal)}
              </p>
            </div>
            <button
              type="button"
              data-testid="mobile-checkout-submit-btn"
              disabled={loading}
              onClick={() => void handleCreateMobilePayment()}
              className={`inline-flex items-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-bold text-white rounded-xl transition-colors whitespace-nowrap shrink-0 ${
                selectedPayOption === 'CASH_AT_CASHIER'
                  ? 'bg-amber-600 hover:bg-amber-700'
                  : 'bg-emerald-600 hover:bg-emerald-700'
              }`}
            >
              {selectedPayOption === 'CASH_AT_CASHIER' ? (
                <Banknote className="w-4 h-4" />
              ) : (
                <QrCode className="w-4 h-4" />
              )}
              <span>
                {loading
                  ? 'Memproses...'
                  : selectedPayOption === 'CASH_AT_CASHIER'
                    ? 'Kirim Pesanan ke Kasir'
                    : 'Bayar (QRIS Dinamis)'}
              </span>
            </button>
          </div>
        </div>
      )}

      <ModifierPickerModal
        open={Boolean(modifierPickerState)}
        product={modifierPickerState?.product ?? null}
        mode={modifierPickerState?.editingCartKey ? 'EDIT' : 'ADD'}
        initialQty={modifierPickerState?.initialQty ?? 1}
        initialSelectedModifiers={modifierPickerState?.initialSelectedModifiers}
        initialNotes={modifierPickerState?.initialNotes ?? ''}
        onClose={() => setModifierPickerState(null)}
        onConfirm={handleConfirmQrModifier}
      />
    </div>
  );
}

