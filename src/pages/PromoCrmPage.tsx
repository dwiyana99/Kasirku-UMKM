import React, { useEffect, useMemo, useRef, useState } from 'react';
import Decimal from 'decimal.js';
import {
  AlertCircle,
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Edit3,
  Infinity as InfinityIcon,
  Layers,
  MessageCircle,
  Package,
  Plus,
  Search,
  ShieldAlert,
  Sparkles,
  Tag,
  Trash2,
  Users,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { CrmRetentionPanel } from '../components/crm/CrmRetentionPanel';
import { LiteSimpleCrmView } from '../components/crm/LiteSimpleCrmView';
import { LoyaltySettingsCard } from '../components/crm/LoyaltySettingsCard';
import { FeatureGuard } from '../components/FeatureGuard';
import { DataTable, type DataTableColumn } from '../components/ui/DataTable';
import { ModalShell } from '../components/ui/ModalShell';
import { WaDocShareModal } from '../components/whatsapp/WaDocShareModal';
import { useApp } from '../context/AppContext';
import { useUrlSyncedTab } from '../lib/navigation/url-tab-sync';
import { getCrmVerticalCopy } from '../lib/crm/customer-history-engine';
import {
  computeWholesaleUnitSuggestion,
  evaluateWholesalePrice,
} from '../lib/catalog/wholesale-pricing-engine';
import { formatRupiah } from '../lib/pos/checkout-service';
import {
  formatLocalDateYmd,
  formatPromotionPeriodLabel,
  formatPromotionShortBadge,
  getPromotionScheduleStatus,
  getPromotionTypeLabel,
  isPromotionPermanent,
  type PromotionScheduleStatus,
} from '../lib/pos/promo-engine';
import { buildKasbonReceiptPublicDocPayload } from '../lib/whatsapp/doc-payload-builders';
import {
  formatKasbonReceiptWaMessage,
  type PublicShareDocumentPayload,
} from '../lib/whatsapp/shareable-wa-doc';
import type { CrmCustomer, PriceTier, Promotion } from '../types/domain';

type PromoTab = 'PROMOS' | 'TIERS' | 'CRM';
type PromoStatusFilter = 'ALL' | 'ACTIVE' | 'PERMANENT' | 'SCHEDULED' | 'ENDED';

function addDaysYmd(baseDate: Date, days: number): string {
  const next = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + days);
  return formatLocalDateYmd(next);
}

const STATUS_META: Record<
  PromotionScheduleStatus,
  { label: string; textClass: string }
> = {
  ACTIVE: { label: 'Aktif Sekarang', textClass: 'text-emerald-700' },
  SCHEDULED: { label: 'Terjadwal', textClass: 'text-amber-700' },
  EXPIRED: { label: 'Periode Berakhir', textClass: 'text-stone-500' },
  INACTIVE: { label: 'Nonaktif', textClass: 'text-stone-400' },
};

export function PromoCrmPage({ initialTab = 'PROMOS' }: { initialTab?: PromoTab }) {
  const {
    activeWorkspace,
    hasAddOn,
    addPromotion,
    updatePromotion,
    deletePromotion,
    togglePromotion,
    addPriceTier,
    deletePriceTier,
    addCrmCustomer,
    recordCrmReceivablePayment,
  } = useApp();

  const hasPromoCrmPro = hasAddOn('ADDON_PROMO_CRM');
  const liteCrmCopy = useMemo(
    () => getCrmVerticalCopy(activeWorkspace.tenant.vertical),
    [activeWorkspace.tenant.vertical]
  );

  const [activeTab, setActiveTab] = useUrlSyncedTab<PromoTab>({
    allowedTabs: ['PROMOS', 'TIERS', 'CRM'],
    defaultTab: initialTab,
    paramKey: 'tab',
  });
  const prevInitialTabRef = useRef<PromoTab>(initialTab);
  useEffect(() => {
    if (prevInitialTabRef.current !== initialTab) {
      prevInitialTabRef.current = initialTab;
      setActiveTab(initialTab);
    }
  }, [initialTab, setActiveTab]);

  const [promoStatusFilter, setPromoStatusFilter] = useState<PromoStatusFilter>('ALL');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Create / Edit Promo Modal
  const [promoModalOpen, setPromoModalOpen] = useState(false);
  const [editingPromoId, setEditingPromoId] = useState<string | null>(null);
  const [promoName, setPromoName] = useState('');
  const [promoCode, setPromoCode] = useState('');
  const [promoType, setPromoType] = useState<Promotion['promoType']>('PERCENT');
  const [discountValue, setDiscountValue] = useState('10');
  const [bundlePrice, setBundlePrice] = useState('');
  const [promoDescription, setPromoDescription] = useState('');
  const [minPurchase, setMinPurchase] = useState('0');
  const [buyQty, setBuyQty] = useState('2');
  const [getQty, setGetQty] = useState('1');
  const [targetScope, setTargetScope] = useState<'ALL' | 'SPECIFIC'>('SPECIFIC');
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [productSearch, setProductSearch] = useState('');
  const [promoDurationMode, setPromoDurationMode] = useState<'PERMANENT' | 'SCHEDULED'>('PERMANENT');
  const [startDate, setStartDate] = useState(() => formatLocalDateYmd(new Date()));
  const [endDate, setEndDate] = useState(() => addDaysYmd(new Date(), 3));
  const [autoApply, setAutoApply] = useState(true);
  const [promoModalError, setPromoModalError] = useState<string | null>(null);

  // Price Tier Modal
  const [tierModalOpen, setTierModalOpen] = useState(false);
  const [tierProductId, setTierProductId] = useState('');
  const [tierLabel, setTierLabel] = useState('Harga Grosir (>= 6)');
  const [tierMinQty, setTierMinQty] = useState('6');
  const [tierPrice, setTierPrice] = useState('16500');

  // CRM Customer Modal
  const [crmModalOpen, setCrmModalOpen] = useState(false);
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custReceivable, setCustReceivable] = useState('0');
  const [custNotes, setCustNotes] = useState('');

  // Receivable Payment Modal (Partial Cicilan & Full Settlement)
  const [payCust, setPayCust] = useState<CrmCustomer | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payAccount, setPayAccount] = useState<'1101' | '1102'>('1101');
  const [payNotes, setPayNotes] = useState('');

  // Zero-API WA Share Modal for Kasbon Receipt
  const [waKasbonReceipt, setWaKasbonReceipt] = useState<{
    customerName: string;
    customerPhoneWa: string;
    receiptNumber: string;
    paidNow: string;
    remainingBalance: string;
    paymentMethodLabel: string;
    payload: PublicShareDocumentPayload;
  } | null>(null);

  const promos = activeWorkspace.promotions ?? [];
  const priceTiers = activeWorkspace.priceTiers ?? [];
  const crmCustomers = activeWorkspace.crmCustomers ?? [];
  const products = activeWorkspace.products;
  const sellableProducts = useMemo(
    () => products.filter((p) => p.itemType !== 'RAW_MATERIAL'),
    [products]
  );

  const productMap = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  );

  const promoStats = useMemo(() => {
    let activeNow = 0;
    let permanent = 0;
    let scheduled = 0;
    let productScoped = 0;
    for (const p of promos) {
      const st = getPromotionScheduleStatus(p);
      if (st === 'ACTIVE') activeNow += 1;
      if (isPromotionPermanent(p) && p.isActive) permanent += 1;
      if (st === 'SCHEDULED') scheduled += 1;
      if ((p.applicableProductIds?.length ?? 0) > 0) productScoped += 1;
    }
    return { activeNow, permanent, scheduled, productScoped };
  }, [promos]);

  const filteredPromos = useMemo(() => {
    return promos.filter((p) => {
      const st = getPromotionScheduleStatus(p);
      if (promoStatusFilter === 'ACTIVE') return st === 'ACTIVE';
      if (promoStatusFilter === 'PERMANENT') return isPromotionPermanent(p) && p.isActive;
      if (promoStatusFilter === 'SCHEDULED') return st === 'SCHEDULED';
      if (promoStatusFilter === 'ENDED') return st === 'EXPIRED' || st === 'INACTIVE';
      return true;
    });
  }, [promos, promoStatusFilter]);

  const bundleRegularTotal = useMemo(() => {
    return selectedProductIds.reduce((sum, id) => {
      const prod = productMap.get(id);
      return prod ? sum.plus(new Decimal(prod.sellingPrice || '0')) : sum;
    }, new Decimal(0));
  }, [selectedProductIds, productMap]);

  const bundleSavingsPreview = useMemo(() => {
    if (promoType !== 'COMBO' || selectedProductIds.length < 2) return new Decimal(0);
    const bp = /^\d+(\.\d+)?$/.test(bundlePrice.trim()) ? new Decimal(bundlePrice.trim()) : new Decimal(0);
    if (bp.gt(0)) {
      return Decimal.max(new Decimal(0), bundleRegularTotal.minus(bp));
    }
    const dv = /^\d+(\.\d+)?$/.test(discountValue.trim()) ? new Decimal(discountValue.trim()) : new Decimal(0);
    return Decimal.min(bundleRegularTotal, dv);
  }, [promoType, selectedProductIds.length, bundlePrice, bundleRegularTotal, discountValue]);

  const filteredModalProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return sellableProducts;
    return sellableProducts.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.brand ?? '').toLowerCase().includes(q)
    );
  }, [sellableProducts, productSearch]);

  const totalReceivables = useMemo(
    () =>
      crmCustomers
        .reduce((acc, c) => acc.plus(new Decimal(c.receivableBalance || '0')), new Decimal(0))
        .toFixed(4),
    [crmCustomers]
  );

  const openCreatePromoModal = () => {
    const today = new Date();
    setEditingPromoId(null);
    setPromoName('');
    setPromoCode('');
    setPromoType('PERCENT');
    setDiscountValue('10');
    setBundlePrice('');
    setPromoDescription('');
    setMinPurchase('0');
    setBuyQty('2');
    setGetQty('1');
    setTargetScope(sellableProducts.length > 0 ? 'SPECIFIC' : 'ALL');
    setSelectedProductIds([]);
    setProductSearch('');
    setPromoDurationMode('PERMANENT');
    setStartDate(formatLocalDateYmd(today));
    setEndDate(addDaysYmd(today, 3));
    setAutoApply(true);
    setPromoModalError(null);
    setPromoModalOpen(true);
  };

  const openEditPromoModal = (promo: Promotion) => {
    setEditingPromoId(promo.id);
    setPromoName(promo.name);
    setPromoCode(promo.code ?? '');
    setPromoType(promo.promoType);
    setDiscountValue(new Decimal(promo.discountValue || '0').toDecimalPlaces(0).toString());
    setBundlePrice(
      promo.bundlePrice && new Decimal(promo.bundlePrice).gt(0)
        ? new Decimal(promo.bundlePrice).toDecimalPlaces(0).toString()
        : ''
    );
    setPromoDescription(promo.description ?? '');
    setMinPurchase(new Decimal(promo.minPurchase || '0').toDecimalPlaces(0).toString());
    setBuyQty(String(promo.buyQty ?? 2));
    setGetQty(String(promo.getQty ?? 1));
    const hasScoped = (promo.applicableProductIds?.length ?? 0) > 0;
    setTargetScope(hasScoped || promo.promoType === 'COMBO' ? 'SPECIFIC' : 'ALL');
    setSelectedProductIds(promo.applicableProductIds ?? []);
    setProductSearch('');
    const permanent = isPromotionPermanent(promo);
    setPromoDurationMode(permanent ? 'PERMANENT' : 'SCHEDULED');
    const today = new Date();
    setStartDate(promo.startDate ?? formatLocalDateYmd(today));
    setEndDate(promo.endDate ?? addDaysYmd(today, 3));
    setAutoApply(Boolean(promo.autoApply));
    setPromoModalError(null);
    setPromoModalOpen(true);
  };

  const applyDurationPreset = (days: number) => {
    const today = new Date();
    setPromoDurationMode('SCHEDULED');
    setStartDate(formatLocalDateYmd(today));
    setEndDate(addDaysYmd(today, days));
    setPromoModalError(null);
  };

  const toggleSelectedProduct = (productId: string) => {
    setPromoModalError(null);
    setSelectedProductIds((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId]
    );
  };

  const handleSavePromo = (e: React.FormEvent) => {
    e.preventDefault();
    setPromoModalError(null);
    const cleanName = promoName.trim();
    if (!cleanName) {
      setPromoModalError('Isi nama promo terlebih dahulu.');
      return;
    }

    const isPermanent = promoDurationMode === 'PERMANENT';
    if (!isPermanent && startDate && endDate && endDate < startDate) {
      setPromoModalError('Tanggal berakhir promo tidak boleh lebih awal dari tanggal mulai.');
      return;
    }

    if (promoType === 'COMBO') {
      if (selectedProductIds.length < 2) {
        setPromoModalError('Paket Bundling wajib memilih minimal 2 barang/menu penyusun paket.');
        return;
      }
      const bpDec = bundlePrice.trim() ? new Decimal(bundlePrice.trim()) : new Decimal(0);
      const dvDec = discountValue.trim() ? new Decimal(discountValue.trim()) : new Decimal(0);
      if (bpDec.lte(0) && dvDec.lte(0)) {
        setPromoModalError('Isi Harga Paket Bundling (Rp) atau Potongan Paket (Rp) lebih dari 0.');
        return;
      }
      if (bpDec.gt(0) && bundleRegularTotal.gt(0) && bpDec.gte(bundleRegularTotal)) {
        setPromoModalError(
          `Harga Paket Bundling harus lebih murah dari total harga normal (${formatRupiah(bundleRegularTotal)}).`
        );
        return;
      }
    } else if (targetScope === 'SPECIFIC' && selectedProductIds.length === 0) {
      setPromoModalError('Pilih minimal 1 barang/layanan untuk promo barang tertentu, atau pilih Semua Barang / Menu.');
      return;
    }

    const generatedCode =
      promoCode.trim().toUpperCase() ||
      cleanName
        .replace(/[^a-zA-Z0-9]/g, '')
        .slice(0, 8)
        .toUpperCase() ||
      `PROMO${Date.now().toString().slice(-4)}`;

    const effectiveBundlePrice =
      promoType === 'COMBO' && bundlePrice.trim() && new Decimal(bundlePrice.trim()).gt(0)
        ? new Decimal(bundlePrice.trim()).toFixed(4)
        : undefined;

    const payload: Omit<Promotion, 'id' | 'tenantId' | 'createdAt'> = {
      name: cleanName,
      code: generatedCode,
      promoType,
      discountValue:
        promoType === 'COMBO' && effectiveBundlePrice
          ? bundleSavingsPreview.toFixed(4)
          : new Decimal(discountValue || '0').toFixed(4),
      bundlePrice: effectiveBundlePrice,
      description: promoDescription.trim() || undefined,
      minPurchase: new Decimal(minPurchase || '0').toFixed(4),
      buyQty: promoType === 'BUY_X_GET_Y' ? Math.max(1, Number(buyQty || 2)) : undefined,
      getQty: promoType === 'BUY_X_GET_Y' ? Math.max(1, Number(getQty || 1)) : undefined,
      applicableProductIds:
        promoType === 'COMBO' || targetScope === 'SPECIFIC' ? selectedProductIds : undefined,
      isPermanent,
      startDate: isPermanent ? undefined : startDate.trim() || undefined,
      endDate: isPermanent ? undefined : endDate.trim() || undefined,
      autoApply,
      isActive: true,
    };

    if (editingPromoId) {
      updatePromotion(editingPromoId, payload);
      setFeedback({
        type: 'success',
        text: `Pengaturan promo "${cleanName}" berhasil diperbarui.`,
      });
    } else {
      addPromotion(payload);
      setFeedback({
        type: 'success',
        text: `Promo "${cleanName}" (${isPermanent ? 'Permanen' : 'Berjangka'}) berhasil disimpan dan tampil di Daftar Promo Kasir.`,
      });
    }

    setPromoModalOpen(false);
    setEditingPromoId(null);
  };

  const selectedTierProduct = useMemo(
    () => products.find((p) => p.id === tierProductId) ?? null,
    [products, tierProductId]
  );

  const tierSuggestion = useMemo(
    () =>
      computeWholesaleUnitSuggestion({
        costPrice: selectedTierProduct?.costPriceAvg ?? '0',
        retailPrice: selectedTierProduct?.sellingPrice ?? '0',
        minQty: tierMinQty || '6',
      }),
    [selectedTierProduct, tierMinQty]
  );

  const tierEval = useMemo(
    () =>
      evaluateWholesalePrice({
        costPrice: selectedTierProduct?.costPriceAvg ?? '0',
        retailPrice: selectedTierProduct?.sellingPrice ?? '0',
        wholesalePrice: tierPrice,
      }),
    [selectedTierProduct, tierPrice]
  );

  const handleAddTier = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tierProductId) return;
    if (tierEval.status === 'BELOW_OR_EQUAL_COST' || tierEval.status === 'ABOVE_OR_EQUAL_RETAIL') {
      setFeedback({ type: 'error', text: tierEval.message });
      return;
    }
    addPriceTier({
      productId: tierProductId,
      label: tierLabel.trim() || `Grosir >= ${tierMinQty}`,
      minQty: new Decimal(tierMinQty || '1').toFixed(4),
      tierPrice: new Decimal(tierPrice || '0').toFixed(4),
    });
    setTierModalOpen(false);
    setFeedback({ type: 'success', text: 'Harga grosir bertingkat berhasil disimpan.' });
  };

  const handleAddCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!custName.trim()) return;
    addCrmCustomer({
      name: custName.trim(),
      phoneWa: custPhone.trim(),
      totalSpent: '0.0000',
      totalSpend: '0.0000',
      loyaltyPoints: 0,
      receivableBalance: new Decimal(custReceivable || '0').toFixed(4),
      notes: custNotes.trim() || undefined,
    });
    setCrmModalOpen(false);
    setCustName('');
    setCustPhone('');
    setCustReceivable('0');
    setCustNotes('');
    setFeedback({ type: 'success', text: 'Pelanggan baru berhasil ditambahkan ke database CRM.' });
  };

  const handlePayReceivable = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payCust) return;
    try {
      const prevBal = new Decimal(payCust.receivableBalance || '0').toFixed(4);
      const res = recordCrmReceivablePayment(
        payCust.id,
        new Decimal(payAmount || '0').toFixed(4),
        payAccount,
        payNotes.trim() || undefined
      );
      if (!res) {
        setFeedback({ type: 'error', text: 'Nominal pembayaran harus lebih dari Rp0.' });
        return;
      }
      const paymentLabel =
        payAccount === '1101' ? 'Kas Tunai (1101)' : 'Transfer Bank / QRIS (1102)';
      const paidAt = new Date().toISOString();
      const updatedHistory = [
        {
          receiptNumber: res.receiptNumber,
          paidAt,
          amount: res.paidAmount,
          paymentLabel,
          remainingAfter: res.remainingAfter,
        },
        ...(payCust.kasbonPayments ?? []).map((kp) => ({
          receiptNumber: kp.receiptNumber,
          paidAt: kp.paidAt,
          amount: kp.amount,
          paymentLabel: kp.paymentLabel,
          remainingAfter: kp.remainingAfter,
        })),
      ];
      const payload = buildKasbonReceiptPublicDocPayload({
        tenant: activeWorkspace.tenant,
        customerName: payCust.name,
        customerPhoneWa: payCust.phoneWa,
        receiptNumber: res.receiptNumber,
        paidAmount: res.paidAmount,
        previousBalance: prevBal,
        remainingBalance: res.remainingAfter,
        paymentLabel,
        notes: payNotes.trim() || undefined,
        paidAt,
        recentHistory: updatedHistory,
      });

      const targetName = payCust.name;
      const targetPhone = payCust.phoneWa || '';
      setPayCust(null);
      setPayAmount('');
      setPayNotes('');
      setFeedback({
        type: 'success',
        text: `Pembayaran kasbon ${targetName} (${formatRupiah(res.paidAmount)}, No. ${res.receiptNumber}) berhasil dicatat & dijurnal (Dr Kas/Bank, Cr Piutang 1104). Sisa: ${formatRupiah(res.remainingAfter)}.`,
      });
      setWaKasbonReceipt({
        customerName: targetName,
        customerPhoneWa: targetPhone,
        receiptNumber: res.receiptNumber,
        paidNow: res.paidAmount,
        remainingBalance: res.remainingAfter,
        paymentMethodLabel: paymentLabel,
        payload,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal mencatat pembayaran kasbon.',
      });
    }
  };

  const tierColumns: DataTableColumn<PriceTier>[] = [
    {
      key: 'product',
      header: 'Produk',
      render: (t) => {
        const prod = products.find((p) => p.id === t.productId);
        return (
          <div>
            <p className="font-semibold text-stone-900">{prod?.name ?? t.productId}</p>
            <p className="text-[11px] text-stone-500">
              Harga Eceran: {prod ? formatRupiah(prod.sellingPrice) : '-'}
            </p>
          </div>
        );
      },
    },
    {
      key: 'label',
      header: 'Label Grosir',
      render: (t) => <span className="font-medium text-stone-800">{t.label}</span>,
    },
    {
      key: 'minQty',
      header: 'Min Qty',
      align: 'right',
      render: (t) => (
        <span className="font-mono font-semibold tabular-nums text-stone-800">
          &ge; {new Decimal(t.minQty).toDecimalPlaces(0).toString()}
        </span>
      ),
    },
    {
      key: 'price',
      header: 'Harga Grosir / Unit',
      align: 'right',
      render: (t) => (
        <span className="font-mono font-bold tabular-nums text-emerald-700">
          {formatRupiah(t.tierPrice)}
        </span>
      ),
    },
    {
      key: 'del',
      header: 'Aksi',
      align: 'right',
      render: (t) => (
        <button
          type="button"
          onClick={() => deletePriceTier(t.id)}
          aria-label={`Hapus harga grosir ${t.label}`}
          className="p-1.5 text-stone-400 hover:text-rose-600 rounded-md"
        >
          <Trash2 className="w-4 h-4" strokeWidth={1.75} />
        </button>
      ),
    },
  ];

  const crmColumns: DataTableColumn<CrmCustomer>[] = [
    {
      key: 'name',
      header: 'Pelanggan',
      render: (c) => (
        <div>
          <p className="font-semibold text-stone-900">{c.name}</p>
          {c.notes && <p className="text-[11px] text-stone-500">{c.notes}</p>}
        </div>
      ),
    },
    {
      key: 'wa',
      header: 'WhatsApp',
      render: (c) => <span className="font-mono text-stone-700">{c.phoneWa || '-'}</span>,
    },
    {
      key: 'spend',
      header: 'Total Belanja',
      align: 'right',
      render: (c) => (
        <span className="font-mono tabular-nums text-stone-800">
          {formatRupiah(c.totalSpent ?? c.totalSpend ?? '0')}
        </span>
      ),
    },
    {
      key: 'points',
      header: 'Poin Loyalitas',
      align: 'right',
      render: (c) => (
        <span className="font-mono font-semibold tabular-nums text-emerald-700">
          {c.loyaltyPoints} pts
        </span>
      ),
    },
    {
      key: 'receivable',
      header: 'Saldo Piutang / Bon',
      align: 'right',
      render: (c) => {
        const bal = new Decimal(c.receivableBalance || '0');
        return (
          <span
            className={`font-mono font-semibold tabular-nums ${
              bal.gt(0) ? 'text-rose-700' : 'text-stone-500'
            }`}
          >
            {formatRupiah(c.receivableBalance || '0')}
          </span>
        );
      },
    },
    {
      key: 'action',
      header: 'Aksi',
      align: 'right',
      render: (c) => {
        const hasDebt = new Decimal(c.receivableBalance || '0').gt(0);
        const cleanPhone = (c.phoneWa || '').replace(/\D/g, '');
        const waNum = cleanPhone.startsWith('0') ? `62${cleanPhone.slice(1)}` : cleanPhone;
        const waText = hasDebt
          ? `Halo ${c.name}, kami dari ${activeWorkspace.tenant.name} ingin mengingatkan catatan bon/piutang sebesar ${formatRupiah(c.receivableBalance || '0')}. Terima kasih.`
          : `Halo ${c.name}, terima kasih sudah menjadi pelanggan setia ${activeWorkspace.tenant.name}!`;
        return (
          <div className="inline-flex items-center justify-end gap-1.5">
            {waNum && (
              <a
                href={`https://wa.me/${waNum}?text=${encodeURIComponent(waText)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg whitespace-nowrap"
              >
                <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>WA</span>
              </a>
            )}
            {hasDebt ? (
              <button
                type="button"
                data-testid={`crm-pay-kasbon-btn-${c.id}`}
                onClick={() => {
                  setPayCust(c);
                  setPayAmount(new Decimal(c.receivableBalance || '0').toDecimalPlaces(0).toString());
                  setPayNotes('');
                }}
                className="px-2.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg whitespace-nowrap"
              >
                Bayar / Cicil Bon
              </button>
            ) : (c.kasbonPayments?.length ?? 0) > 0 ? (
              <button
                type="button"
                onClick={() => {
                  const last = c.kasbonPayments![0];
                  const payload = buildKasbonReceiptPublicDocPayload({
                    tenant: activeWorkspace.tenant,
                    customerName: c.name,
                    customerPhoneWa: c.phoneWa,
                    receiptNumber: last.receiptNumber,
                    paidAmount: last.amount,
                    previousBalance: new Decimal(last.remainingAfter).plus(last.amount).toFixed(4),
                    remainingBalance: last.remainingAfter,
                    paymentLabel: last.paymentLabel,
                    notes: last.notes,
                    paidAt: last.paidAt,
                    recentHistory: (c.kasbonPayments ?? []).map((kp) => ({
                      receiptNumber: kp.receiptNumber,
                      paidAt: kp.paidAt,
                      amount: kp.amount,
                      paymentLabel: kp.paymentLabel,
                      remainingAfter: kp.remainingAfter,
                    })),
                  });
                  setWaKasbonReceipt({
                    customerName: c.name,
                    customerPhoneWa: c.phoneWa || '',
                    receiptNumber: last.receiptNumber,
                    paidNow: last.amount,
                    remainingBalance: last.remainingAfter,
                    paymentMethodLabel: last.paymentLabel,
                    payload,
                  });
                }}
                className="px-2.5 py-1.5 text-xs font-semibold text-stone-700 bg-stone-100 hover:bg-stone-200 rounded-lg whitespace-nowrap"
              >
                Kuitansi WA
              </button>
            ) : (
              <span className="text-xs text-stone-400 px-1">Lunas</span>
            )}
          </div>
        );
      },
    },
  ];

  const vertical = activeWorkspace.tenant.vertical;
  const isNonKasbonVertical =
    vertical === 'KOST_KONTRAKAN' ||
    vertical === 'HOMESTAY_VILLA' ||
    vertical === 'RENTAL_KENDARAAN' ||
    vertical === 'SEWA_GARASI' ||
    vertical === 'BIMBEL_KURSUS_GYM' ||
    vertical === 'FREELANCE';

  // Kost & Kontrakan: if /crm is opened directly, show real Penghuni Kost directory (NEVER Warung Kasbon!)
  if (initialTab === 'CRM' && vertical === 'KOST_KONTRAKAN') {
    const roomsById = new Map((activeWorkspace.boardingRooms ?? []).map((r) => [r.id, r]));
    const activeTenants = (activeWorkspace.boardingTenants ?? []).filter((t) => t.isActive);
    return (
      <AppShell
        title="Daftar Penghuni Kost"
        subtitle="Data penghuni kamar aktif, nomor WhatsApp, dan status sewa bulanan."
      >
        <div className="space-y-4">
          <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                Penghuni Aktif ({activeTenants.length})
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                Untuk tambah penghuni baru (check-in), pindah kamar, atau catat tagihan sewa, buka menu Kelola Kost.
              </p>
            </div>
            <a
              href="/kost/tenants"
              className="inline-flex items-center justify-center px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shrink-0"
            >
              Kelola Penghuni &amp; Check-In
            </a>
          </div>
          {activeTenants.length === 0 ? (
            <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-8 text-center text-xs text-stone-500">
              Belum ada penghuni aktif terdaftar. Tambahkan penghuni dari menu Kelola Kost → Penghuni Aktif.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {activeTenants.map((tenant) => {
                const room = tenant.roomId ? roomsById.get(tenant.roomId) : undefined;
                const cleanWa = (tenant.phoneWa || '').replace(/\D/g, '');
                const waUrl = cleanWa
                  ? `https://wa.me/${cleanWa.startsWith('0') ? `62${cleanWa.slice(1)}` : cleanWa}`
                  : null;
                return (
                  <div
                    key={tenant.id}
                    className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-4 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm font-bold text-stone-900 dark:text-stone-100 truncate">
                        {tenant.fullName}
                      </p>
                      <p className="text-xs text-stone-500 dark:text-stone-400">
                        Kamar {room?.roomNumber ?? '-'} · Masuk {tenant.checkInDate}
                      </p>
                      <p className="text-xs font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {formatRupiah(room?.monthlyPrice ?? tenant.depositAmount)} / bulan
                      </p>
                    </div>
                    {waUrl && (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs font-semibold shrink-0"
                      >
                        <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                        <span>WA</span>
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </AppShell>
    );
  }

  // Non-kasbon service/rental/property verticals & Lite/Basic plans: clean domain directory without Warung Kasbon
  if (initialTab === 'CRM' && (!hasPromoCrmPro || isNonKasbonVertical)) {
    return (
      <AppShell title={liteCrmCopy.pageTitle} subtitle={liteCrmCopy.pageSubtitle}>
        <LiteSimpleCrmView />
      </AppShell>
    );
  }

  const pageTitle =
    activeTab === 'CRM'
      ? liteCrmCopy.pageTitle
      : hasPromoCrmPro
      ? 'Promo, Diskon & Harga Grosir'
      : 'Pengaturan Promo & Diskon';

  const pageSubtitle =
    activeTab === 'CRM'
      ? liteCrmCopy.pageSubtitle
      : 'Atur promo permanen atau berjangka waktu (Diskon %, Rp, Beli X Gratis Y, Bundling).';

  return (
    <AppShell title={pageTitle} subtitle={pageSubtitle}>
      <div className="space-y-6">
        {feedback && (
          <div
            className={`p-4 rounded-xl border text-xs flex items-center justify-between gap-3 ${
              feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            <span className="flex items-center gap-2 font-medium">
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={1.75} />
              ) : (
                <ShieldAlert className="w-4 h-4 shrink-0" strokeWidth={1.75} />
              )}
              {feedback.text}
            </span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-xs font-semibold underline shrink-0"
            >
              Tutup
            </button>
          </div>
        )}

        {/* Summary Strip (clean solid surface, hairline divider) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 bg-white border border-stone-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-stone-200">
          <div className="p-5">
            <p className="text-xs text-stone-500">Promo Aktif Sekarang</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
              {promoStats.activeNow}{' '}
              <span className="text-sm font-normal text-stone-400">/ {promos.length}</span>
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs text-stone-500">
              {hasPromoCrmPro ? 'Aturan Harga Grosir' : 'Promo Khusus Barang Tertentu'}
            </p>
            <p className="text-2xl font-bold font-mono tabular-nums text-stone-900 mt-1">
              {hasPromoCrmPro ? priceTiers.length : promoStats.productScoped}
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs text-stone-500">
              {hasPromoCrmPro ? 'Total Buku Piutang Pelanggan' : 'Promo Terjadwal Mendatang'}
            </p>
            <p
              className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
                hasPromoCrmPro ? 'text-rose-700' : 'text-stone-900'
              }`}
            >
              {hasPromoCrmPro ? formatRupiah(totalReceivables) : promoStats.scheduled}
            </p>
          </div>
        </div>

        {/* Navigation Tabs (Pro/Add-on shows 3 tabs; Lite/Basic shows clean status filters directly) + Primary Action */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          {hasPromoCrmPro ? (
            <div className="inline-flex items-center gap-1 p-1 bg-stone-100 rounded-lg">
              {(
                [
                  { id: 'PROMOS', label: 'Promo & Diskon', icon: Tag },
                  { id: 'TIERS', label: 'Harga Grosir Bertingkat', icon: Layers },
                  { id: 'CRM', label: 'Pelanggan CRM & Piutang', icon: Users },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    activeTab === tab.id
                      ? 'bg-white text-stone-900 shadow-xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          ) : (
            <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-stone-100 dark:bg-stone-800 rounded-lg">
              {(
                [
                  { id: 'ALL', label: `Semua (${promos.length})` },
                  { id: 'ACTIVE', label: `Aktif (${promoStats.activeNow})` },
                  { id: 'PERMANENT', label: `Permanen (${promoStats.permanent})` },
                  { id: 'SCHEDULED', label: `Terjadwal (${promoStats.scheduled})` },
                  { id: 'ENDED', label: 'Berakhir / Nonaktif' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setPromoStatusFilter(f.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    promoStatusFilter === f.id
                      ? 'bg-white dark:bg-[#1C1917] text-stone-900 dark:text-stone-100 shadow-xs'
                      : 'text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-stone-100'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          )}

          {activeTab === 'PROMOS' && (
            <button
              type="button"
              data-testid="promo-create-btn"
              onClick={openCreatePromoModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Buat Promo Baru</span>
            </button>
          )}
          {activeTab === 'TIERS' && hasPromoCrmPro && (
            <button
              type="button"
              onClick={() => {
                setTierProductId(products[0]?.id ?? '');
                setTierModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Tambah Harga Grosir</span>
            </button>
          )}
          {activeTab === 'CRM' && hasPromoCrmPro && (
            <button
              type="button"
              onClick={() => setCrmModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Tambah Pelanggan</span>
            </button>
          )}
        </div>

        {/* Status Filter Strip when Pro user is on PROMOS tab */}
        {activeTab === 'PROMOS' && hasPromoCrmPro && (
          <div className="flex flex-wrap items-center gap-1 p-1 bg-stone-100 dark:bg-stone-800 rounded-lg w-fit">
            {(
              [
                { id: 'ALL', label: `Semua (${promos.length})` },
                { id: 'ACTIVE', label: `Aktif (${promoStats.activeNow})` },
                { id: 'PERMANENT', label: `Permanen (${promoStats.permanent})` },
                { id: 'SCHEDULED', label: `Terjadwal (${promoStats.scheduled})` },
                { id: 'ENDED', label: 'Berakhir / Nonaktif' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setPromoStatusFilter(f.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  promoStatusFilter === f.id
                    ? 'bg-white dark:bg-[#1C1917] text-stone-900 dark:text-stone-100 shadow-xs'
                    : 'text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-stone-100'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        )}

        {/* TAB 1: PROMO & DISKON (TERBUKA UNTUK SEMUA PAKET: LITE, BASIC, PRO, EXPERT) */}
        {activeTab === 'PROMOS' && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4" data-testid="promo-list-grid">
            {filteredPromos.length === 0 ? (
              <div className="md:col-span-2 lg:col-span-3 bg-white border border-stone-200 rounded-xl p-10 text-center space-y-3">
                <p className="text-sm font-semibold text-stone-800">
                  {promos.length === 0
                    ? 'Belum ada promo atau diskon berjangka waktu'
                    : 'Tidak ada promo pada filter status ini'}
                </p>
                <p className="text-xs text-stone-500 max-w-md mx-auto">
                  Atur diskon khusus untuk barang, buah, menu, atau layanan tertentu pada tanggal yang Anda tentukan. Promo otomatis berhenti setelah tanggal berakhir.
                </p>
                {promos.length === 0 && (
                  <button
                    type="button"
                    onClick={openCreatePromoModal}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                  >
                    <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>Buat Promo Pertama</span>
                  </button>
                )}
              </div>
            ) : (
              filteredPromos.map((promo) => {
                const status = getPromotionScheduleStatus(promo);
                const statusInfo = STATUS_META[status];
                const scopedIds = promo.applicableProductIds?.filter(Boolean) ?? [];
                const scopedNames = scopedIds
                  .map((id) => productMap.get(id)?.name)
                  .filter((n): n is string => Boolean(n));
                const periodLabel = formatPromotionPeriodLabel(promo);

                const permanent = isPromotionPermanent(promo);
                const typeLabel = getPromotionTypeLabel(promo.promoType);

                return (
                  <div
                    key={promo.id}
                    data-testid={`promo-card-${promo.code || promo.id}`}
                    className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-xl p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-mono font-bold text-stone-800 dark:text-stone-100 truncate">
                            {promo.code || 'PROMO'}
                          </span>
                          <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 whitespace-nowrap">
                            {typeLabel}
                          </span>
                        </div>
                        <span className={`font-semibold shrink-0 ${statusInfo.textClass}`}>
                          {statusInfo.label}
                        </span>
                      </div>

                      <div>
                        <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100 leading-snug">
                          {promo.name}
                        </h3>
                        <p className="text-xs text-emerald-700 dark:text-emerald-400 font-mono font-semibold tabular-nums mt-1">
                          {formatPromotionShortBadge(promo)}
                          {new Decimal(promo.minPurchase || '0').gt(0)
                            ? ` · Min. ${formatRupiah(promo.minPurchase)}`
                            : ' · Tanpa min. belanja'}
                        </p>
                        {promo.description && (
                          <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-1">
                            {promo.description}
                          </p>
                        )}
                      </div>

                      <div className="pt-2 border-t border-stone-100 dark:border-stone-800 space-y-1.5 text-xs text-stone-600 dark:text-stone-300">
                        <div className="flex items-center gap-1.5">
                          {permanent ? (
                            <InfinityIcon className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" strokeWidth={1.75} />
                          ) : (
                            <CalendarClock className="w-3.5 h-3.5 text-stone-400 shrink-0" strokeWidth={1.75} />
                          )}
                          <span className={`font-mono text-[11px] tabular-nums ${permanent ? 'font-semibold text-emerald-700 dark:text-emerald-400' : ''}`}>
                            {periodLabel}
                          </span>
                        </div>
                        <p className="text-[11px] text-stone-500 dark:text-stone-400">
                          <span className="font-semibold text-stone-700 dark:text-stone-200">
                            {promo.promoType === 'COMBO' ? 'Isi Paket Bundling:' : 'Berlaku untuk:'}
                          </span>{' '}
                          {scopedIds.length === 0
                            ? 'Semua barang / layanan'
                            : scopedNames.length > 0
                            ? `${scopedNames.slice(0, 3).join(' + ')}${
                                scopedNames.length > 3 ? ` +${scopedNames.length - 3} lainnya` : ''
                              }`
                            : `${scopedIds.length} produk terpilih`}
                        </p>
                        <p className="text-[11px] text-stone-500 dark:text-stone-400">
                          <span className="font-semibold text-stone-700 dark:text-stone-200">Kasir:</span>{' '}
                          {promo.autoApply
                            ? 'Otomatis aktif saat syarat terpenuhi'
                            : 'Dipilih kasir dari Daftar Promo'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-2 border-t border-stone-100">
                      <button
                        type="button"
                        onClick={() => togglePromotion(promo.id)}
                        className="flex-1 py-2 text-xs font-semibold text-stone-700 bg-stone-50 hover:bg-stone-100 border border-stone-200 rounded-lg whitespace-nowrap"
                      >
                        {promo.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditPromoModal(promo)}
                        aria-label={`Ubah promo ${promo.name}`}
                        className="p-2 text-stone-600 hover:text-stone-900 bg-stone-50 hover:bg-stone-100 border border-stone-200 rounded-lg"
                      >
                        <Edit3 className="w-3.5 h-3.5" strokeWidth={1.75} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          deletePromotion(promo.id);
                          setFeedback({
                            type: 'success',
                            text: `Promo "${promo.name}" telah dihapus.`,
                          });
                        }}
                        aria-label={`Hapus promo ${promo.name}`}
                        className="p-2 text-stone-500 hover:text-rose-600 bg-stone-50 hover:bg-rose-50 border border-stone-200 rounded-lg"
                      >
                        <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* TAB 2: HARGA GROSIR BERTINGKAT (PRO / ADDON_PROMO_CRM) */}
        {activeTab === 'TIERS' && (
          <FeatureGuard moduleCode="ADDON_PROMO_CRM">
            <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
              <DataTable
                data={priceTiers}
                columns={tierColumns}
                getRowKey={(t) => t.id}
                testId="price-tiers-table"
                emptyState={
                  <p className="text-sm text-stone-500">
                    Belum ada harga grosir bertingkat. Saat pembeli mencapai minimal jumlah di Kasir, harga otomatis turun.
                  </p>
                }
              />
            </div>
          </FeatureGuard>
        )}

        {/* TAB 3: CRM PRO & PIUTANG (PRO / ADDON_PROMO_CRM) */}
        {activeTab === 'CRM' && (
          <FeatureGuard moduleCode="ADDON_PROMO_CRM">
            <div className="space-y-4">
              <LoyaltySettingsCard />
              <CrmRetentionPanel
                businessName={activeWorkspace.tenant.name}
                customers={crmCustomers}
                orders={activeWorkspace.orders}
                promotions={promos}
              />
              <p className="text-xs text-stone-500 dark:text-stone-400 px-1">
                Kasbon baru dicatat otomatis dari metode bayar <strong className="text-stone-700 dark:text-stone-200">Kasbon / Tempo</strong> di Kasir; pelunasan dicatat lewat tombol <strong className="text-stone-700 dark:text-stone-200">Bayar / Cicil Bon</strong>.
              </p>
              <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden">
                <DataTable
                  data={crmCustomers}
                  columns={crmColumns}
                  getRowKey={(c) => c.id}
                  testId="crm-customers-table"
                  emptyState={
                    <p className="text-sm text-stone-500">
                      Belum ada pelanggan CRM tercatat.
                    </p>
                  }
                />
              </div>
            </div>
          </FeatureGuard>
        )}
      </div>

      {/* Modal Buat / Ubah Promo (Permanen / Berjangka, Diskon %, Potongan Rp, Beli X Gratis Y, Paket Bundling) */}
      <ModalShell
        open={promoModalOpen}
        onClose={() => setPromoModalOpen(false)}
        headerId="add-promo-modal-title"
        title={editingPromoId ? 'Ubah Promo & Diskon' : 'Buat Promo & Diskon Baru'}
        subtitle="Pilih promo permanen (selamanya) atau berjangka waktu. Diskon sewaktu-waktu diinput langsung di layar Kasir."
      >
        <form onSubmit={handleSavePromo} className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="promo-name-input" className="block text-xs font-semibold text-stone-700 dark:text-stone-200 mb-1">
                Nama Promo
              </label>
              <input
                id="promo-name-input"
                type="text"
                required
                placeholder="Misal: Beli 2 Gratis 1 Kopi / Paket Hemat Sembako"
                value={promoName}
                onChange={(e) => setPromoName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-[#141312] text-stone-900 dark:text-stone-100 border border-stone-300 dark:border-stone-700 rounded-lg focus:outline-none focus:border-emerald-600"
              />
            </div>
            <div>
              <label htmlFor="promo-code-input" className="block text-xs font-semibold text-stone-700 dark:text-stone-200 mb-1">
                Kode Promo
              </label>
              <input
                id="promo-code-input"
                type="text"
                required
                placeholder="Misal: B2G1 / PAKETHEMAT / DISKON10"
                value={promoCode}
                onChange={(e) => setPromoCode(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono uppercase bg-white dark:bg-[#141312] text-stone-900 dark:text-stone-100 border border-stone-300 dark:border-stone-700 rounded-lg focus:outline-none focus:border-emerald-600"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="promo-type-select" className="block text-xs font-semibold text-stone-700 dark:text-stone-200 mb-1.5">
                Jenis Promo / Diskon
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" role="radiogroup" aria-label="Jenis Promo">
                {(
                  [
                    { id: 'PERCENT', title: 'Diskon %', hint: 'Potong persen' },
                    { id: 'FIXED', title: 'Potongan Rp', hint: 'Potong nominal' },
                    { id: 'BUY_X_GET_Y', title: 'Beli X Gratis Y', hint: 'Mis. Beli 2 Gratis 1' },
                    { id: 'COMBO', title: 'Paket Bundling', hint: 'Gabung 2+ item' },
                  ] as const
                ).map((opt) => {
                  const active = promoType === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`promo-type-opt-${opt.id}`}
                      onClick={() => {
                        setPromoType(opt.id);
                        if (opt.id === 'COMBO') {
                          setTargetScope('SPECIFIC');
                        }
                        setPromoModalError(null);
                      }}
                      className={`text-left px-3 py-2 rounded-lg border transition-colors ${
                        active
                          ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-600 text-emerald-900 dark:text-emerald-200'
                          : 'bg-white dark:bg-[#141312] border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300 hover:border-stone-300'
                      }`}
                    >
                      <span className="block text-xs font-semibold">{opt.title}</span>
                      <span className="block text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                        {opt.hint}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {promoType === 'PERCENT' && (
              <div>
                <label htmlFor="promo-value-input" className="block text-xs font-semibold text-stone-700 dark:text-stone-200 mb-1">
                  Besar Diskon (%)
                </label>
                <input
                  id="promo-value-input"
                  type="number"
                  min="1"
                  max="100"
                  required
                  value={discountValue}
                  onChange={(e) => setDiscountValue(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-[#141312] text-stone-900 dark:text-stone-100 border border-stone-300 dark:border-stone-700 rounded-lg"
                />
              </div>
            )}

            {promoType === 'FIXED' && (
              <div>
                <label htmlFor="promo-value-input" className="block text-xs font-semibold text-stone-700 dark:text-stone-200 mb-1">
                  Besar Potongan (Rp)
                </label>
                <input
                  id="promo-value-input"
                  type="number"
                  min="1"
                  required
                  value={discountValue}
                  onChange={(e) => setDiscountValue(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-[#141312] text-stone-900 dark:text-stone-100 border border-stone-300 dark:border-stone-700 rounded-lg"
                />
              </div>
            )}

            {promoType === 'BUY_X_GET_Y' && (
              <>
                <div>
                  <label htmlFor="promo-buy-qty" className="block text-xs font-semibold text-stone-700 dark:text-stone-200 mb-1">
                    Jumlah Beli (X)
                  </label>
                  <input
                    id="promo-buy-qty"
                    type="number"
                    min="1"
                    value={buyQty}
                    onChange={(e) => setBuyQty(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-[#141312] text-stone-900 dark:text-stone-100 border border-stone-300 dark:border-stone-700 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="promo-get-qty" className="block text-xs font-semibold text-stone-700 dark:text-stone-200 mb-1">
                    Jumlah Gratis (Y)
                  </label>
                  <input
                    id="promo-get-qty"
                    type="number"
                    min="1"
                    value={getQty}
                    onChange={(e) => setGetQty(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-[#141312] text-stone-900 dark:text-stone-100 border border-stone-300 dark:border-stone-700 rounded-lg"
                  />
                </div>
                <p className="sm:col-span-2 text-[11px] text-stone-500 dark:text-stone-400 -mt-1">
                  Contoh Beli {buyQty || '2'} Gratis {getQty || '1'}: kasir input total {Number(buyQty || 2) + Number(getQty || 1)} pcs di keranjang, sistem otomatis memotong harga {getQty || '1'} pcs termurah.
                </p>
              </>
            )}

            {promoType === 'COMBO' && (
              <>
                <div>
                  <label htmlFor="promo-bundle-price" className="block text-xs font-semibold text-stone-700 dark:text-stone-200 mb-1">
                    Harga Paket Bundling (Rp)
                  </label>
                  <input
                    id="promo-bundle-price"
                    data-testid="promo-bundle-price-input"
                    type="number"
                    min="0"
                    placeholder="Misal: 35000"
                    value={bundlePrice}
                    onChange={(e) => setBundlePrice(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-[#141312] text-stone-900 dark:text-stone-100 border border-stone-300 dark:border-stone-700 rounded-lg"
                  />
                </div>
                <div className="flex flex-col justify-end">
                  <div className="px-3 py-2 rounded-lg bg-stone-50 dark:bg-[#141312] border border-stone-200 dark:border-stone-700 text-xs">
                    <div className="flex items-center justify-between gap-2 text-stone-600 dark:text-stone-300">
                      <span className="inline-flex items-center gap-1">
                        <Package className="w-3.5 h-3.5 text-stone-400" strokeWidth={1.75} />
                        Harga Normal ({selectedProductIds.length} item)
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-stone-900 dark:text-stone-100">
                        {formatRupiah(bundleRegularTotal)}
                      </span>
                    </div>
                    {bundleSavingsPreview.gt(0) && (
                      <p className="text-[11px] font-mono font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5 text-right">
                        Hemat {formatRupiah(bundleSavingsPreview)} / paket
                      </p>
                    )}
                  </div>
                </div>
              </>
            )}

            <div>
              <label htmlFor="promo-min-purchase" className="block text-xs font-semibold text-stone-700 dark:text-stone-200 mb-1">
                Minimal Belanja (Rp, 0 = tanpa syarat)
              </label>
              <input
                id="promo-min-purchase"
                type="number"
                min="0"
                value={minPurchase}
                onChange={(e) => setMinPurchase(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-[#141312] text-stone-900 dark:text-stone-100 border border-stone-300 dark:border-stone-700 rounded-lg"
              />
            </div>

            <div className={promoType === 'PERCENT' || promoType === 'FIXED' ? 'sm:col-span-2' : ''}>
              <label htmlFor="promo-desc-input" className="block text-xs font-semibold text-stone-700 dark:text-stone-200 mb-1">
                Catatan Singkat untuk Kasir (Opsional)
              </label>
              <input
                id="promo-desc-input"
                type="text"
                placeholder="Misal: Khusus pembelian bawa pulang / member"
                value={promoDescription}
                onChange={(e) => setPromoDescription(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-[#141312] text-stone-900 dark:text-stone-100 border border-stone-300 dark:border-stone-700 rounded-lg focus:outline-none focus:border-emerald-600"
              />
            </div>
          </div>

          {/* Masa Berlaku: Permanen (Selamanya) vs Berjangka Waktu */}
          <div className="pt-4 border-t border-stone-200 dark:border-stone-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-stone-800 dark:text-stone-100">
                Masa Berlaku Promo
              </p>
              <div className="inline-flex items-center gap-1 p-1 bg-stone-100 dark:bg-stone-800 rounded-lg">
                <button
                  type="button"
                  data-testid="promo-duration-permanent"
                  onClick={() => {
                    setPromoDurationMode('PERMANENT');
                    setPromoModalError(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    promoDurationMode === 'PERMANENT'
                      ? 'bg-white dark:bg-[#1C1917] text-emerald-700 dark:text-emerald-400 shadow-xs'
                      : 'text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-stone-100'
                  }`}
                >
                  <InfinityIcon className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Permanen (Selamanya)</span>
                </button>
                <button
                  type="button"
                  data-testid="promo-duration-scheduled"
                  onClick={() => {
                    setPromoDurationMode('SCHEDULED');
                    setPromoModalError(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    promoDurationMode === 'SCHEDULED'
                      ? 'bg-white dark:bg-[#1C1917] text-stone-900 dark:text-stone-100 shadow-xs'
                      : 'text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-stone-100'
                  }`}
                >
                  <CalendarClock className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Berjangka Waktu</span>
                </button>
              </div>
            </div>

            {promoDurationMode === 'PERMANENT' ? (
              <p className="text-xs text-stone-500 dark:text-stone-400 bg-stone-50 dark:bg-[#141312] border border-stone-200 dark:border-stone-800 rounded-lg px-3 py-2.5">
                Promo berlaku terus-menerus tanpa batas tanggal sampai Anda menonaktifkannya secara manual.
              </p>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    { label: 'Hari Ini', days: 0 },
                    { label: '3 Hari', days: 3 },
                    { label: '7 Hari', days: 7 },
                    { label: '30 Hari', days: 30 },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => applyDurationPreset(preset.days)}
                      className="px-2.5 py-1 text-[11px] font-medium text-stone-700 dark:text-stone-200 bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 rounded-md whitespace-nowrap"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="promo-start-date" className="block text-xs text-stone-600 dark:text-stone-300 mb-1">
                      Tanggal Mulai
                    </label>
                    <input
                      id="promo-start-date"
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-[#141312] text-stone-900 dark:text-stone-100 border border-stone-300 dark:border-stone-700 rounded-lg"
                    />
                  </div>
                  <div>
                    <label htmlFor="promo-end-date" className="block text-xs text-stone-600 dark:text-stone-300 mb-1">
                      Tanggal Berakhir
                    </label>
                    <input
                      id="promo-end-date"
                      type="date"
                      value={endDate}
                      min={startDate || undefined}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-[#141312] text-stone-900 dark:text-stone-100 border border-stone-300 dark:border-stone-700 rounded-lg"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Target Barang / Layanan Tertentu */}
          <div className="pt-4 border-t border-stone-200 dark:border-stone-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-stone-800 dark:text-stone-100">
                {promoType === 'COMBO'
                  ? 'Pilih Minimal 2 Produk Penyusun Paket Bundling'
                  : 'Berlaku untuk Barang / Menu / Layanan'}
              </p>
            </div>
            {promoType !== 'COMBO' && (
              <div className="inline-flex items-center gap-1 p-1 bg-stone-100 dark:bg-stone-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => setTargetScope('SPECIFIC')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    targetScope === 'SPECIFIC'
                      ? 'bg-white dark:bg-[#1C1917] text-stone-900 dark:text-stone-100 shadow-xs'
                      : 'text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-stone-100'
                  }`}
                >
                  Pilih Barang Tertentu ({selectedProductIds.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTargetScope('ALL')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    targetScope === 'ALL'
                      ? 'bg-white dark:bg-[#1C1917] text-stone-900 dark:text-stone-100 shadow-xs'
                      : 'text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-stone-100'
                  }`}
                >
                  Semua Barang / Menu
                </button>
              </div>
            )}

            {(promoType === 'COMBO' || targetScope === 'SPECIFIC') && (
              <div className="border border-stone-200 dark:border-stone-700 rounded-xl overflow-hidden bg-stone-50/50 dark:bg-[#141312]">
                <div className="p-2.5 border-b border-stone-200 dark:border-stone-700 bg-white dark:bg-[#1C1917] flex items-center gap-2">
                  <Search className="w-3.5 h-3.5 text-stone-400 shrink-0" strokeWidth={1.75} />
                  <input
                    type="text"
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder="Cari nama barang, menu, atau layanan..."
                    className="w-full text-xs bg-transparent text-stone-900 dark:text-stone-100 focus:outline-none"
                  />
                  {selectedProductIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedProductIds([])}
                      className="text-[11px] font-medium text-rose-600 hover:underline whitespace-nowrap"
                    >
                      Reset ({selectedProductIds.length})
                    </button>
                  )}
                </div>
                <div className="max-h-44 overflow-y-auto divide-y divide-stone-100 dark:divide-stone-800 bg-white dark:bg-[#141312]">
                  {filteredModalProducts.length === 0 ? (
                    <p className="p-3 text-xs text-stone-500 text-center">
                      Belum ada barang/layanan ditemukan.
                    </p>
                  ) : (
                    filteredModalProducts.map((prod) => {
                      const checked = selectedProductIds.includes(prod.id);
                      return (
                        <label
                          key={prod.id}
                          className="flex items-center justify-between gap-3 px-3 py-2 text-xs hover:bg-stone-50 dark:hover:bg-stone-800/50 cursor-pointer"
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleSelectedProduct(prod.id)}
                              className="w-4 h-4 rounded border-stone-300 text-emerald-600 focus:ring-emerald-600"
                            />
                            <span className="font-medium text-stone-900 dark:text-stone-100 truncate">
                              {prod.name}
                            </span>
                          </span>
                          <span className="font-mono tabular-nums text-stone-500 dark:text-stone-400 shrink-0">
                            {formatRupiah(prod.sellingPrice)}/{prod.unit}
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Auto-Apply di Kasir */}
          <label className="flex items-start gap-2.5 p-3 bg-stone-50 dark:bg-[#141312] border border-stone-200 dark:border-stone-800 rounded-lg cursor-pointer">
            <input
              type="checkbox"
              checked={autoApply}
              onChange={(e) => setAutoApply(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded border-stone-300 text-emerald-600 focus:ring-emerald-600"
            />
            <span className="text-xs text-stone-700 dark:text-stone-300 leading-relaxed">
              <strong className="text-stone-900 dark:text-stone-100 block">Terapkan otomatis di Kasir</strong>
              Potongan langsung aktif begitu syarat terpenuhi. Jika dimatikan, kasir tetap bisa memilihnya dari tombol Daftar Promo di Kasir.
            </span>
          </label>

          {promoModalError && (
            <div
              role="alert"
              data-testid="promo-modal-error"
              className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" strokeWidth={1.75} />
              <span>{promoModalError}</span>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-stone-100">
            <button
              type="button"
              onClick={() => setPromoModalOpen(false)}
              className="px-4 py-2 text-xs font-semibold text-stone-700 bg-stone-100 hover:bg-stone-200 rounded-lg"
            >
              Batal
            </button>
            <button
              type="submit"
              data-testid="promo-save-submit-btn"
              className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
            >
              {editingPromoId ? 'Simpan Perubahan' : 'Simpan Promo'}
            </button>
          </div>
        </form>
      </ModalShell>

      {/* Modal Harga Grosir Bertingkat */}
      <ModalShell
        open={tierModalOpen}
        onClose={() => setTierModalOpen(false)}
        headerId="add-tier-modal-title"
        title="Tambah Harga Grosir Bertingkat"
      >
        <form onSubmit={handleAddTier} className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">Pilih Produk</label>
            <select
              required
              value={tierProductId}
              onChange={(e) => {
                const nextId = e.target.value;
                setTierProductId(nextId);
                const prod = products.find((p) => p.id === nextId);
                if (prod) {
                  const rec = computeWholesaleUnitSuggestion({
                    costPrice: prod.costPriceAvg,
                    retailPrice: prod.sellingPrice,
                    minQty: tierMinQty || '6',
                  });
                  if (rec.canSuggest) setTierPrice(rec.suggestedUnitPrice);
                }
              }}
              className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg bg-white"
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} (Eceran: {formatRupiah(p.sellingPrice)} · Beli: {formatRupiah(p.costPriceAvg)})
                </option>
              ))}
            </select>
          </div>
          {selectedTierProduct && (
            <div className="px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-mono tabular-nums text-stone-600">
                Beli: <strong className="text-stone-900">{formatRupiah(selectedTierProduct.costPriceAvg)}</strong> · Eceran:{' '}
                <strong className="text-stone-900">{formatRupiah(selectedTierProduct.sellingPrice)}</strong>
              </span>
              {tierSuggestion.canSuggest && (
                <button
                  type="button"
                  onClick={() => setTierPrice(tierSuggestion.suggestedUnitPrice)}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold font-mono text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md whitespace-nowrap"
                >
                  <Sparkles className="w-3 h-3" strokeWidth={1.75} />
                  <span>Saran Grosir: {formatRupiah(tierSuggestion.suggestedUnitPrice)}</span>
                </button>
              )}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Label Tier</label>
              <input
                type="text"
                required
                value={tierLabel}
                onChange={(e) => setTierLabel(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Minimal Qty</label>
              <input
                type="number"
                min="2"
                required
                value={tierMinQty}
                onChange={(e) => {
                  const nextQty = e.target.value;
                  setTierMinQty(nextQty);
                  if (selectedTierProduct && Number(nextQty) >= 2) {
                    const rec = computeWholesaleUnitSuggestion({
                      costPrice: selectedTierProduct.costPriceAvg,
                      retailPrice: selectedTierProduct.sellingPrice,
                      minQty: nextQty,
                    });
                    if (rec.canSuggest) setTierPrice(rec.suggestedUnitPrice);
                  }
                }}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-stone-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Harga Grosir (Rp)</label>
              <input
                type="number"
                min="1"
                required
                value={tierPrice}
                onChange={(e) => setTierPrice(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-stone-300 rounded-lg"
              />
            </div>
          </div>
          {(tierEval.status === 'BELOW_OR_EQUAL_COST' || tierEval.status === 'ABOVE_OR_EQUAL_RETAIL') && (
            <p className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" strokeWidth={1.75} />
              <span>{tierEval.message}</span>
            </p>
          )}
          {tierEval.status === 'VALID' && (
            <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 font-mono tabular-nums">
              {tierEval.message}
            </p>
          )}
          <div className="flex justify-end gap-2 pt-3 border-t border-stone-100">
            <button
              type="button"
              onClick={() => setTierModalOpen(false)}
              className="px-4 py-2 text-xs font-semibold text-stone-700 bg-stone-100 rounded-lg"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
            >
              Simpan Harga Grosir
            </button>
          </div>
        </form>
      </ModalShell>

      {/* Modal Tambah Pelanggan CRM */}
      <ModalShell
        open={crmModalOpen}
        onClose={() => setCrmModalOpen(false)}
        headerId="add-crm-modal-title"
        title="Tambah Pelanggan CRM"
      >
        <form onSubmit={handleAddCustomer} className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Nama Pelanggan</label>
              <input
                type="text"
                required
                value={custName}
                onChange={(e) => setCustName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Nomor WhatsApp</label>
              <input
                type="tel"
                value={custPhone}
                onChange={(e) => setCustPhone(e.target.value)}
                placeholder="0812..."
                className="w-full px-3 py-2 text-sm font-mono border border-stone-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Saldo Awal Piutang / Bon (Rp)</label>
              <input
                type="number"
                min="0"
                value={custReceivable}
                onChange={(e) => setCustReceivable(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-stone-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Catatan</label>
              <input
                type="text"
                value={custNotes}
                onChange={(e) => setCustNotes(e.target.value)}
                placeholder="Langganan grosir mingguan"
                className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-stone-100">
            <button
              type="button"
              onClick={() => setCrmModalOpen(false)}
              className="px-4 py-2 text-xs font-semibold text-stone-700 bg-stone-100 rounded-lg"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg"
            >
              Simpan Pelanggan
            </button>
          </div>
        </form>
      </ModalShell>

      {/* Modal Pembayaran / Cicilan Kasbon + Kuitansi WA */}
      <ModalShell
        open={Boolean(payCust)}
        onClose={() => setPayCust(null)}
        headerId="pay-receivable-modal-title"
        title={`Bayar / Cicil Kasbon · ${payCust?.name ?? ''}`}
        subtitle="Bisa dibayar sebagian (cicilan) atau langsung lunas. Jurnal otomatis & kuitansi WA (PDF/Excel) langsung siap dikirim."
      >
        <form onSubmit={handlePayReceivable} className="p-6 space-y-4">
          {payCust && (() => {
            const curBal = new Decimal(payCust.receivableBalance || '0');
            let payDec = new Decimal(0);
            try {
              payDec = new Decimal(payAmount || '0');
            } catch {
              payDec = new Decimal(0);
            }
            const nextBal = Decimal.max(new Decimal(0), curBal.minus(payDec.gt(0) ? payDec : 0));
            return (
              <div className="rounded-lg border border-stone-200 bg-stone-50 p-3.5 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-stone-600">Saldo Bon Saat Ini</span>
                  <span className="font-mono font-bold tabular-nums text-rose-700">
                    {formatRupiah(curBal.toFixed(4))}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-stone-600">Estimasi Sisa Setelah Bayar</span>
                  <span
                    data-testid="kasbon-remaining-preview"
                    className={`font-mono font-bold tabular-nums ${
                      nextBal.lte(0) ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {nextBal.lte(0) ? 'LUNAS (Rp0)' : formatRupiah(nextBal.toFixed(4))}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  <button
                    type="button"
                    data-testid="kasbon-quick-half-btn"
                    onClick={() =>
                      setPayAmount(curBal.div(2).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toString())
                    }
                    className="px-2.5 py-1 text-[11px] font-semibold text-stone-700 bg-white border border-stone-200 hover:bg-stone-100 rounded-md"
                  >
                    Cicil 50%
                  </button>
                  <button
                    type="button"
                    data-testid="kasbon-quick-full-btn"
                    onClick={() => setPayAmount(curBal.toDecimalPlaces(0).toString())}
                    className="px-2.5 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-md"
                  >
                    Bayar Lunas
                  </button>
                </div>
              </div>
            );
          })()}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Nominal Bayar (Rp)</label>
              <input
                type="number"
                min="1"
                required
                data-testid="kasbon-pay-amount-input"
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-stone-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Masuk ke Akun</label>
              <select
                value={payAccount}
                onChange={(e) => setPayAccount(e.target.value as '1101' | '1102')}
                className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg bg-white"
              >
                <option value="1101">Kas Tunai (1101)</option>
                <option value="1102">Bank / Transfer / QRIS (1102)</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-stone-700 mb-1">Catatan Cicilan (Opsional)</label>
              <input
                type="text"
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
                placeholder="Contoh: Cicilan tahap 1 via transfer BCA"
                className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg"
              />
            </div>
          </div>

          {payCust && (payCust.kasbonPayments?.length ?? 0) > 0 && (
            <div className="border-t border-stone-100 pt-3 space-y-1.5">
              <p className="text-[11px] font-semibold text-stone-600 uppercase tracking-wider">
                Riwayat Cicilan Sebelumnya
              </p>
              <div className="max-h-28 overflow-y-auto divide-y divide-stone-100 text-xs">
                {payCust.kasbonPayments!.slice(0, 5).map((kp) => (
                  <div key={kp.id} className="py-1.5 flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-stone-600">
                      {kp.paidAt.slice(0, 10)} · {kp.receiptNumber}
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-emerald-700">
                      {formatRupiah(kp.amount)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-stone-100">
            <button
              type="button"
              onClick={() => setPayCust(null)}
              className="px-4 py-2 text-xs font-semibold text-stone-700 bg-stone-100 rounded-lg"
            >
              Batal
            </button>
            <button
              type="submit"
              data-testid="kasbon-pay-submit-btn"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
            >
              <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Simpan &amp; Siapkan Kuitansi WA</span>
            </button>
          </div>
        </form>
      </ModalShell>

      {/* Zero-API WhatsApp Share Modal for Kasbon Receipt */}
      <WaDocShareModal
        open={Boolean(waKasbonReceipt)}
        onClose={() => setWaKasbonReceipt(null)}
        title={`Kirim Kuitansi ${waKasbonReceipt?.receiptNumber ?? ''} ke WhatsApp`}
        recipientLabel="Nomor WhatsApp Pelanggan"
        defaultPhoneWa={waKasbonReceipt?.customerPhoneWa || ''}
        payload={waKasbonReceipt?.payload || null}
        buildMessage={(shareUrl) =>
          waKasbonReceipt
            ? formatKasbonReceiptWaMessage({
                tenantName: activeWorkspace.tenant.name,
                customerName: waKasbonReceipt.customerName,
                receiptNumber: waKasbonReceipt.receiptNumber,
                paidNow: waKasbonReceipt.paidNow,
                remainingBalance: waKasbonReceipt.remainingBalance,
                paymentMethodLabel: waKasbonReceipt.paymentMethodLabel,
                shareUrl,
              })
            : ''
        }
      />
    </AppShell>
  );
}
