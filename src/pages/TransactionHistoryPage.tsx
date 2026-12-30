import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import Decimal from 'decimal.js';
import {
  Ban,
  CheckCircle2,
  CreditCard,
  Eye,
  FileDown,
  MessageCircle,
  Printer,
  Receipt,
  Search,
  Settings,
  Share2,
  Wallet,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { ManagerPinAuthModal } from '../components/auth/ManagerPinAuthModal';
import { ModalShell } from '../components/ui/ModalShell';
import { RollingNumber, SharedTabIndicator } from '../components/ui/MotionPrimitives';
import { MOTION_SPRING } from '../lib/ui/motion-system';
import { MarketplaceSalesModal } from '../components/pos/MarketplaceSalesModal';
import { DirectWaCustomerModal } from '../components/whatsapp/DirectWaCustomerModal';
import { FonnteSendModal } from '../components/whatsapp/FonnteSendModal';
import {
  isOwnerWaReminderDismissed,
  OwnerWaReminderModal,
} from '../components/whatsapp/OwnerWaReminderModal';
import { useApp } from '../context/AppContext';
import { shouldRequireManagerPin } from '../lib/security/manager-pin-guard';
import { formatRupiah } from '../lib/pos/checkout-service';
import { formatModifierSummary } from '../lib/pos/modifier-engine';
import { canAccessRouteWithStaffPermissions } from '../lib/rbac/staff-rbac';
import {
  buildCustomerReceiptWaMessage,
  evaluateWhatsappSendingPolicy,
} from '../lib/messaging/whatsapp-policy';
import {
  buildStructuredReportPdfDoc,
  buildTransactionReceiptPdfDoc,
  deliverPdfDocument,
  slugifyPdfFilenamePart,
} from '../lib/pdf/pdf-share-service';
import type { Order, PaymentMethod } from '../types/domain';

type MethodFilter = 'ALL' | 'CASH' | 'NON_CASH';
type PeriodFilter = 'ALL' | 'TODAY' | '7D' | '30D';

const METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH: 'Tunai',
  QRIS_STATIC: 'QRIS Instan',
  SPLIT_CASH_QRIS: 'Campur (Tunai + QRIS)',
  QRIS_DYNAMIC: 'QRIS Dinamis',
  EDC_CARD: 'Kartu EDC',
  EWALLET_GOPAY: 'GoPay',
  EWALLET_DANA: 'DANA',
  EWALLET_OVO: 'OVO',
  EWALLET_SHOPEEPAY: 'ShopeePay',
  VIRTUAL_ACCOUNT: 'Virtual Account',
  BANK_TRANSFER: 'Transfer Bank',
  PAY_LATER: 'Kasbon / Tempo',
};

function formatDateTimeId(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function TransactionHistoryPage() {
  const {
    activeWorkspace,
    navigate,
    session,
    hasAddOn,
    isQrisFrozen,
    completePosCheckout,
    voidOrderWithAudit,
    recordSecurityAuditLog,
  } = useApp();
  const hasThermalReceipt = hasAddOn('ADDON_THERMAL_RECEIPT');
  const hasNonCash = hasAddOn('ADDON_NON_CASH_PAYMENT');
  const hasWaFonnte = hasAddOn('ADDON_WA_FONNTE');
  const managerPinRequired = shouldRequireManagerPin(activeWorkspace.tenant.settings, session);
  const canOpenSettings = canAccessRouteWithStaffPermissions('/settings/custom-fields', session);
  const waPolicy = useMemo(
    () =>
      evaluateWhatsappSendingPolicy({
        businessWhatsappNumber: activeWorkspace.tenant.settings?.businessWhatsappNumber,
        hasFonnte: hasWaFonnte,
        preferredChannel: activeWorkspace.tenant.settings?.whatsappChannelMode,
      }),
    [
      activeWorkspace.tenant.settings?.businessWhatsappNumber,
      activeWorkspace.tenant.settings?.whatsappChannelMode,
      hasWaFonnte,
    ]
  );

  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState<MethodFilter>('ALL');
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>('ALL');
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [directWaOrder, setDirectWaOrder] = useState<Order | null>(null);
  const [voidFormOpen, setVoidFormOpen] = useState(false);
  const [voidReasonInput, setVoidReasonInput] = useState('');
  const [voidPinModalOpen, setVoidPinModalOpen] = useState(false);
  const [fonnteOrder, setFonnteOrder] = useState<Order | null>(null);
  const [waReminderModalOpen, setWaReminderModalOpen] = useState(false);
  const [marketplaceModalOpen, setMarketplaceModalOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (
      canOpenSettings &&
      waPolicy.needsOwnerWaReminder &&
      !isOwnerWaReminderDismissed(activeWorkspace.tenant.id)
    ) {
      setWaReminderModalOpen(true);
    } else if (!waPolicy.needsOwnerWaReminder) {
      setWaReminderModalOpen(false);
    }
  }, [canOpenSettings, waPolicy.needsOwnerWaReminder, activeWorkspace.tenant.id]);

  const sortedOrders = useMemo(() => {
    return [...activeWorkspace.orders].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [activeWorkspace.orders]);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    const now = Date.now();
    const startToday = new Date();
    startToday.setHours(0, 0, 0, 0);

    return sortedOrders.filter((ord) => {
      const method = ord.payment?.paymentMethod ?? 'CASH';
      if (methodFilter === 'CASH' && method !== 'CASH') return false;
      if (methodFilter === 'NON_CASH' && method === 'CASH') return false;

      if (periodFilter !== 'ALL') {
        const ts = new Date(ord.createdAt).getTime();
        if (periodFilter === 'TODAY' && ts < startToday.getTime()) return false;
        if (periodFilter === '7D' && now - ts > 7 * 86_400_000) return false;
        if (periodFilter === '30D' && now - ts > 30 * 86_400_000) return false;
      }

      if (!q) return true;
      const inItems = ord.items.some((i) => i.itemNameSnapshot.toLowerCase().includes(q));
      return (
        ord.orderNumber.toLowerCase().includes(q) ||
        ord.customerName.toLowerCase().includes(q) ||
        (ord.cashierEmail || '').toLowerCase().includes(q) ||
        inItems
      );
    });
  }, [sortedOrders, search, methodFilter, periodFilter]);

  const totals = useMemo(() => {
    let paidCount = 0;
    let totalAmount = new Decimal(0);
    let cashAmount = new Decimal(0);
    let nonCashAmount = new Decimal(0);

    for (const o of filteredOrders) {
      if (o.paymentStatus !== 'PAID') continue;
      paidCount += 1;
      const amt = new Decimal(o.grandTotal || '0');
      totalAmount = totalAmount.plus(amt);
      const method = o.payment?.paymentMethod ?? 'CASH';
      if (method === 'CASH') {
        cashAmount = cashAmount.plus(amt);
      } else {
        nonCashAmount = nonCashAmount.plus(amt);
      }
    }

    return {
      paidCount,
      totalAmount: totalAmount.toFixed(4),
      cashAmount: cashAmount.toFixed(4),
      nonCashAmount: nonCashAmount.toFixed(4),
    };
  }, [filteredOrders]);

  const showNoticeMessage = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 4500);
  };

  const handleDeliverHistoryPdf = async (mode: 'download' | 'share_wa') => {
    const periodLabel =
      periodFilter === 'TODAY'
        ? 'Hari Ini'
        : periodFilter === '7D'
        ? '7 Hari Terakhir'
        : periodFilter === '30D'
        ? '30 Hari Terakhir'
        : 'Semua Periode';

    const doc = buildStructuredReportPdfDoc({
      tenantName: activeWorkspace.tenant.name,
      reportTitle: 'Laporan Riwayat Transaksi',
      periodLabel,
      kpis: [
        {
          label: 'Total Penjualan',
          value: formatRupiah(totals.totalAmount),
          sub: `${totals.paidCount} transaksi lunas`,
        },
        {
          label: 'Pembayaran Tunai',
          value: formatRupiah(totals.cashAmount),
          sub: 'Masuk laci kasir',
        },
        ...(!isQrisFrozen
          ? [
              {
                label: 'Non-Tunai',
                value: formatRupiah(totals.nonCashAmount),
              },
            ]
          : []),
      ],
      sections: [
        {
          title: `Daftar Transaksi (${filteredOrders.length} nota)`,
          rows:
            filteredOrders.length === 0
              ? [{ label: 'Belum ada transaksi pada filter ini.', value: '-' }]
              : filteredOrders.slice(0, 60).map((ord) => ({
                  label: `${ord.orderNumber} · ${ord.customerName} (${formatDateTimeId(ord.createdAt)})`,
                  value: formatRupiah(ord.grandTotal),
                })),
        },
      ],
    });

    const fileName = `Riwayat-Transaksi-${slugifyPdfFilenamePart(activeWorkspace.tenant.name)}-${new Date().toISOString().slice(0, 10)}.pdf`;
    const shareText = `Halo, berikut Laporan Riwayat Transaksi ${activeWorkspace.tenant.name} (${periodLabel}). Total ${totals.paidCount} transaksi senilai ${formatRupiah(totals.totalAmount)}.`;
    const res = await deliverPdfDocument({
      doc,
      fileName,
      title: `Laporan Transaksi ${activeWorkspace.tenant.name}`,
      shareText,
      customerWhatsapp: activeWorkspace.tenant.settings?.businessWhatsappNumber || undefined,
      mode,
    });
    showNoticeMessage(res.message);
  };

  const handleDeliverOrderReceiptPdf = async (order: Order, mode: 'download' | 'share_wa') => {
    const doc = buildTransactionReceiptPdfDoc({
      tenant: activeWorkspace.tenant,
      order,
      cashierName: session.fullName,
      footerNote: activeWorkspace.tenant.receiptFooter,
    });
    const fileName = `Bukti-${slugifyPdfFilenamePart(order.orderNumber || order.id)}.pdf`;
    const shareText = buildCustomerReceiptWaMessage({
      tenant: activeWorkspace.tenant,
      order,
    });
    const res = await deliverPdfDocument({
      doc,
      fileName,
      title: `Bukti Transaksi ${order.orderNumber}`,
      shareText,
      customerWhatsapp: order.customerPhoneWa || undefined,
      mode,
    });
    showNoticeMessage(res.message);
  };

  return (
    <AppShell
      title="Riwayat Transaksi"
      subtitle="Daftar lengkap transaksi penjualan yang tercatat, rincian barang dibeli, dan metode pembayarannya."
      primaryAction={
        <div className="flex items-center gap-2">
          {![
            'KOST_KONTRAKAN',
            'SEWA_GARASI',
            'HOMESTAY_VILLA',
            'RENTAL_KENDARAAN',
            'SEWA_LAPANGAN',
            'BIMBEL_KURSUS_GYM',
            'FREELANCE',
            'BARBERSHOP',
            'SALON_KECANTIKAN',
            'SPA_WELLNESS',
            'BARBERSHOP_SALON',
            'CUCI_KENDARAAN',
            'LAUNDRY',
          ].includes(activeWorkspace.tenant.vertical) && (
            <button
              type="button"
              data-testid="tx-open-marketplace-btn"
              onClick={() => setMarketplaceModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800 rounded-lg whitespace-nowrap"
            >
              <span>Catat Marketplace</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              const v = activeWorkspace.tenant.vertical;
              if (v === 'KOST_KONTRAKAN') navigate('/kost');
              else if (v === 'PETERNAKAN_PERTANIAN') navigate('/agro');
              else if (
                v === 'RENTAL_KENDARAAN' ||
                v === 'HOMESTAY_VILLA' ||
                v === 'SEWA_GARASI' ||
                v === 'BIMBEL_KURSUS_GYM'
              ) {
                navigate('/operations');
              } else {
                navigate('/pos');
              }
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap"
          >
            <Receipt className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>
              {activeWorkspace.tenant.vertical === 'KOST_KONTRAKAN'
                ? 'Kamar & Tagihan Kost'
                : activeWorkspace.tenant.vertical === 'RENTAL_KENDARAAN' ||
                  activeWorkspace.tenant.vertical === 'HOMESTAY_VILLA' ||
                  activeWorkspace.tenant.vertical === 'SEWA_GARASI' ||
                  activeWorkspace.tenant.vertical === 'BIMBEL_KURSUS_GYM'
                ? 'Buka Operasional'
                : 'Transaksi Baru'}
            </span>
          </button>
        </div>
      }
    >
      <div className="space-y-6" data-testid="transaction-history-page">
        {notice && (
          <div
            role="status"
            className="flex items-center gap-2 px-4 py-3 text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-xl"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" strokeWidth={1.75} />
            <span>{notice}</span>
          </div>
        )}

        {waPolicy.needsOwnerWaReminder && (
          <section
            data-testid="tx-history-owner-wa-reminder"
            className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2.5 text-xs text-amber-950">
              <MessageCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" strokeWidth={1.75} />
              <div>
                <p className="font-semibold">Nomor WhatsApp Pemilik belum dikonfigurasi</p>
                <p className="text-amber-900/90 mt-0.5 leading-relaxed">
                  Tombol kirim rincian transaksi ke WhatsApp disembunyikan sementara. Lengkapi Nomor
                  WA Pemilik untuk mengaktifkan kirim nota langsung ke pelanggan.
                </p>
              </div>
            </div>
            {canOpenSettings ? (
              <button
                type="button"
                data-testid="tx-history-open-wa-reminder-btn"
                onClick={() => setWaReminderModalOpen(true)}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-amber-950 bg-white hover:bg-amber-100 border border-amber-300 rounded-lg whitespace-nowrap shrink-0"
              >
                <Settings className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Atur WhatsApp</span>
              </button>
            ) : (
              <span className="text-xs font-medium text-amber-900 shrink-0">
                Hubungi Pemilik Usaha untuk mengisi
              </span>
            )}
          </section>
        )}

        {/* Summary KPI Strip with Rolling Numbers */}
        <section className={`grid grid-cols-1 ${isQrisFrozen ? 'sm:grid-cols-2' : 'sm:grid-cols-3'} gap-4`}>
          <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-xl p-4">
            <p className="text-xs text-stone-500 dark:text-stone-400">Total Penjualan (Filter Aktif)</p>
            <p className="text-2xl font-bold text-stone-900 dark:text-stone-50 mt-1">
              <RollingNumber formatted={formatRupiah(totals.totalAmount)} />
            </p>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
              <RollingNumber value={totals.paidCount} suffix=" transaksi lunas" />
            </p>
          </div>
          <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-xl p-4">
            <div className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400">
              <Wallet className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" strokeWidth={1.75} />
              <span>Pembayaran Tunai</span>
            </div>
            <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-1">
              <RollingNumber formatted={formatRupiah(totals.cashAmount)} />
            </p>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">Masuk langsung ke laci kasir</p>
          </div>
          {!isQrisFrozen && (
            <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-xl p-4">
              <div className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400">
                <CreditCard className="w-3.5 h-3.5 text-stone-600 dark:text-stone-400" strokeWidth={1.75} />
                <span>Pembayaran Non-Tunai</span>
              </div>
              <p className="text-2xl font-bold text-stone-900 dark:text-stone-50 mt-1">
                <RollingNumber formatted={formatRupiah(totals.nonCashAmount)} />
              </p>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                {hasNonCash ? 'Pembayaran non-tunai otomatis' : 'Riwayat pembayaran non-tunai'}
              </p>
            </div>
          )}
        </section>

        {/* Filters + Table */}
        <section className="bg-white border border-stone-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-stone-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search
                className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2"
                strokeWidth={1.75}
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari no. struk, nama pembeli, atau barang..."
                data-testid="tx-history-search"
                className="w-full pl-9 pr-3 py-2 text-xs bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-600"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex p-0.5 border border-stone-200 dark:border-stone-700 rounded-lg bg-stone-100 dark:bg-stone-900">
                {(
                  [
                    { id: 'ALL', label: 'Semua' },
                    { id: 'TODAY', label: 'Hari Ini' },
                    { id: '7D', label: '7 Hari' },
                    { id: '30D', label: '30 Hari' },
                  ] as const
                ).map((p) => {
                  const active = periodFilter === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setPeriodFilter(p.id)}
                      className={`relative px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
                        active
                          ? 'text-white'
                          : 'text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white'
                      }`}
                    >
                      {active && (
                        <SharedTabIndicator
                          layoutId="tx-period-filter-bg"
                          className="absolute inset-0 rounded-md bg-emerald-600"
                        />
                      )}
                      <span className="relative z-10">{p.label}</span>
                    </button>
                  );
                })}
              </div>

              {hasNonCash && (
                <select
                  aria-label="Filter metode pembayaran"
                  value={methodFilter}
                  onChange={(e) => setMethodFilter(e.target.value as MethodFilter)}
                  className="px-2.5 py-1.5 text-xs bg-white border border-stone-200 rounded-lg text-stone-700"
                >
                  <option value="ALL">Semua Metode</option>
                  <option value="CASH">Tunai saja</option>
                  <option value="NON_CASH">Non-Tunai saja</option>
                </select>
              )}

              <button
                type="button"
                data-testid="tx-history-download-pdf-btn"
                onClick={() => void handleDeliverHistoryPdf('download')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-stone-700 bg-white hover:bg-stone-50 border border-stone-200 rounded-lg whitespace-nowrap"
              >
                <FileDown className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
                <span>Unduh PDF</span>
              </button>

              <button
                type="button"
                data-testid="tx-history-share-pdf-wa-btn"
                onClick={() => void handleDeliverHistoryPdf('share_wa')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg whitespace-nowrap"
              >
                <Share2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Bagikan PDF ke WA</span>
              </button>
            </div>
          </div>

          {filteredOrders.length === 0 ? (
            <div className="py-12 px-6 text-center space-y-2">
              <p className="text-sm font-medium text-stone-800">
                Belum ada transaksi yang sesuai filter
              </p>
              <p className="text-xs text-stone-500">
                Ubah kata kunci pencarian atau mulai catat penjualan di layar Kasir (POS).
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-stone-50 border-b border-stone-200 text-stone-600">
                  <tr>
                    <th className="py-3 px-4">No. Transaksi &amp; Waktu</th>
                    <th className="py-3 px-4">Pembeli &amp; Ringkasan Barang</th>
                    <th className="py-3 px-4">Pembayaran</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Total</th>
                    <th className="py-3 px-4 text-right">Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                  {filteredOrders.map((ord) => {
                    const method = ord.payment?.paymentMethod ?? 'CASH';
                    return (
                      <motion.tr
                        key={ord.id}
                        layout="position"
                        transition={MOTION_SPRING.layout}
                        className="hover:bg-stone-50/70 dark:hover:bg-stone-800/50 transition-colors"
                        data-testid={`tx-row-${ord.id}`}
                      >
                        <td className="py-3 px-4">
                          <p className="font-mono font-semibold text-stone-900 dark:text-stone-100">
                            {ord.orderNumber}
                          </p>
                          <p className="text-[11px] text-stone-500 dark:text-stone-400">
                            {formatDateTimeId(ord.createdAt)}
                          </p>
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-medium text-stone-900 dark:text-stone-100">{ord.customerName}</p>
                          <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate max-w-xs">
                            {ord.items
                              .map((i) => `${i.itemNameSnapshot} (${Number(i.qty)})`)
                              .join(', ')}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-stone-700 dark:text-stone-300 font-medium whitespace-nowrap">
                          {METHOD_LABELS[method] || method}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`text-xs font-semibold ${
                              ord.paymentStatus === 'PAID'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : ord.paymentStatus === 'VOID'
                                ? 'text-rose-700 dark:text-rose-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {ord.paymentStatus === 'PAID'
                              ? 'Lunas'
                              : ord.paymentStatus === 'VOID'
                              ? 'Dibatalkan'
                              : 'Menunggu'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-stone-900 dark:text-stone-100 whitespace-nowrap">
                          {formatRupiah(ord.grandTotal)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <motion.button
                            layoutId={`tx-detail-${ord.id}`}
                            type="button"
                            onClick={() => setSelectedOrder(ord)}
                            className="ka-press inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-stone-700 dark:text-stone-200 bg-white dark:bg-stone-800 hover:bg-stone-100 dark:hover:bg-stone-700 border border-stone-200 dark:border-stone-700 rounded-lg"
                          >
                            <Eye className="w-3.5 h-3.5" strokeWidth={1.75} />
                            <span>Rincian</span>
                          </motion.button>
                        </td>
                      </motion.tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Transaction Detail Modal (Shared-Element growth from tapped Rincian button) */}
      <ModalShell
        open={Boolean(selectedOrder)}
        onClose={() => setSelectedOrder(null)}
        closeOnEscape={true}
        layoutId={selectedOrder ? `tx-detail-${selectedOrder.id}` : undefined}
        headerId="tx-detail-modal-header"
        testId="tx-detail-modal"
        title={selectedOrder ? `Rincian Transaksi ${selectedOrder.orderNumber}` : 'Rincian'}
        subtitle={selectedOrder ? formatDateTimeId(selectedOrder.createdAt) : undefined}
        maxWidthClass="max-w-lg"
        footer={
          selectedOrder ? (
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                data-testid="tx-detail-download-pdf-btn"
                onClick={() => void handleDeliverOrderReceiptPdf(selectedOrder, 'download')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-stone-700 bg-white hover:bg-stone-50 border border-stone-200 rounded-lg"
              >
                <FileDown className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
                <span>Unduh PDF</span>
              </button>
              <button
                type="button"
                data-testid="tx-detail-share-pdf-wa-btn"
                onClick={() => void handleDeliverOrderReceiptPdf(selectedOrder, 'share_wa')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg"
              >
                <Share2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Bagikan PDF ke WA</span>
              </button>
              {waPolicy.canSendCustomerMessage && waPolicy.channel === 'FONNTE' && (
                <button
                  type="button"
                  data-testid="tx-detail-send-wa-btn"
                  onClick={() => setFonnteOrder(selectedOrder)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg"
                >
                  <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Kirim WA Otomatis</span>
                </button>
              )}
              {hasThermalReceipt && (
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                >
                  <Printer className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Cetak Struk</span>
                </button>
              )}
              {selectedOrder.paymentStatus !== 'VOID' && (
                <button
                  type="button"
                  data-testid="tx-detail-void-btn"
                  onClick={() => {
                    setVoidFormOpen((prev) => !prev);
                    setVoidReasonInput('');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg"
                >
                  <Ban className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Batalkan / Void</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setSelectedOrder(null);
                  setVoidFormOpen(false);
                }}
                className="px-3.5 py-2 text-xs font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 rounded-lg"
              >
                Tutup
              </button>
            </div>
          ) : null
        }
      >
        {selectedOrder && (
          <div className="p-6 space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 bg-stone-50 border border-stone-200 rounded-lg p-3">
              <div>
                <p className="text-stone-500">Pelanggan</p>
                <p className="font-semibold text-stone-900">{selectedOrder.customerName}</p>
              </div>
              <div className="text-right">
                <p className="text-stone-500">Metode Pembayaran</p>
                <p className="font-semibold text-stone-900">
                  {METHOD_LABELS[selectedOrder.payment?.paymentMethod ?? 'CASH']}
                </p>
              </div>
            </div>

            <div className="border border-stone-200 rounded-lg overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-stone-50 border-b border-stone-200 text-stone-600">
                  <tr>
                    <th className="py-2 px-3">Barang / Layanan</th>
                    <th className="py-2 px-3 text-right">Qty</th>
                    <th className="py-2 px-3 text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {selectedOrder.items.map((item) => (
                    <tr key={item.id}>
                      <td className="py-2 px-3">
                        <p className="font-medium text-stone-900 dark:text-stone-100">{item.itemNameSnapshot}</p>
                        {item.selectedModifiers && item.selectedModifiers.length > 0 && (
                          <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                            {formatModifierSummary(item.selectedModifiers)}
                          </p>
                        )}
                        {item.notes && (
                          <p className="text-[11px] text-amber-700 dark:text-amber-400">
                            Catatan: {item.notes}
                          </p>
                        )}
                        <p className="text-[11px] font-mono tabular-nums text-stone-500 dark:text-stone-400">
                          @ {formatRupiah(item.unitPrice)}
                        </p>
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {Number(item.qty)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-semibold tabular-nums">
                        {formatRupiah(
                          new Decimal(item.unitPrice || '0').times(new Decimal(item.qty || '0'))
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="space-y-1.5 border-t border-stone-200 pt-3">
              <div className="flex justify-between text-stone-600">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums">
                  {formatRupiah(selectedOrder.subtotal)}
                </span>
              </div>
              {new Decimal(selectedOrder.discountAmount || '0').gt(0) && (
                <div className="flex justify-between text-rose-700">
                  <span>Diskon</span>
                  <span className="font-mono tabular-nums">
                    -{formatRupiah(selectedOrder.discountAmount)}
                  </span>
                </div>
              )}
              {new Decimal(selectedOrder.taxAmount || '0').gt(0) && (
                <div className="flex justify-between text-stone-600">
                  <span>Pajak</span>
                  <span className="font-mono tabular-nums">
                    {formatRupiah(selectedOrder.taxAmount)}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-sm font-bold text-stone-900 pt-1.5 border-t border-stone-100">
                <span>Total Dibayar</span>
                <span className="font-mono tabular-nums text-emerald-700">
                  {formatRupiah(selectedOrder.grandTotal)}
                </span>
              </div>
            </div>

            {voidFormOpen && selectedOrder.paymentStatus !== 'VOID' && (
              <div
                data-testid="tx-void-confirm-panel"
                className="rounded-lg bg-rose-50 border border-rose-200 p-3.5 space-y-2.5"
              >
                <p className="text-xs font-semibold text-rose-900">
                  Batalkan (Void) Nota {selectedOrder.orderNumber}
                </p>
                <p className="text-[11px] text-rose-800">
                  Pembukuan penjualan nota ini akan dibalik otomatis agar laporan kas tetap akurat.
                  {managerPinRequired ? ' Memerlukan PIN Pemilik untuk konfirmasi.' : ''}
                </p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    data-testid="tx-void-reason-input"
                    value={voidReasonInput}
                    onChange={(e) => setVoidReasonInput(e.target.value)}
                    placeholder="Alasan pembatalan (contoh: salah input menu)..."
                    className="flex-1 min-h-[38px] px-3 py-1.5 text-xs bg-white border border-rose-200 rounded-lg focus:outline-none focus:border-rose-500"
                  />
                  <button
                    type="button"
                    data-testid="tx-void-confirm-btn"
                    onClick={() => {
                      if (managerPinRequired) {
                        setVoidPinModalOpen(true);
                        return;
                      }
                      const reason = voidReasonInput.trim() || 'Pembatalan nota oleh kasir';
                      voidOrderWithAudit(selectedOrder.id, reason);
                      recordSecurityAuditLog(
                        'VOID_ORDER',
                        `Nota ${selectedOrder.orderNumber} dibatalkan (Void): ${reason}`
                      );
                      setVoidFormOpen(false);
                      setSelectedOrder(null);
                      showNoticeMessage(`Nota ${selectedOrder.orderNumber} berhasil dibatalkan (Void).`);
                    }}
                    className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg whitespace-nowrap"
                  >
                    Konfirmasi Void
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </ModalShell>

      <ManagerPinAuthModal
        open={voidPinModalOpen}
        tenantId={activeWorkspace.tenant.id}
        pinHash={activeWorkspace.tenant.settings?.ownerAuthorizationPinHash}
        actionTitle="Otorisasi Batalkan (Void) Nota"
        actionDescription={
          selectedOrder
            ? `Masukkan PIN Pemilik untuk membatalkan nota ${selectedOrder.orderNumber} (${formatRupiah(selectedOrder.grandTotal)}).`
            : 'Masukkan PIN Pemilik untuk membatalkan nota ini.'
        }
        onAuthorized={() => {
          setVoidPinModalOpen(false);
          if (!selectedOrder) return;
          const reason = voidReasonInput.trim() || 'Pembatalan nota dengan otorisasi Pemilik';
          voidOrderWithAudit(selectedOrder.id, reason);
          recordSecurityAuditLog(
            'VOID_ORDER',
            `Otorisasi PIN Pemilik disetujui untuk Void nota ${selectedOrder.orderNumber}: ${reason}`
          );
          setVoidFormOpen(false);
          setSelectedOrder(null);
          showNoticeMessage(`Nota ${selectedOrder.orderNumber} berhasil dibatalkan dengan PIN Pemilik.`);
        }}
        onCancel={() => setVoidPinModalOpen(false)}
      />

      <DirectWaCustomerModal
        open={Boolean(directWaOrder)}
        onClose={() => setDirectWaOrder(null)}
        title={
          directWaOrder
            ? `Kirim Rincian Transaksi ${directWaOrder.orderNumber}`
            : 'Kirim Rincian ke Pelanggan'
        }
        subtitle="Rincian transaksi akan dibuka di WhatsApp Anda agar siap dikirim ke pelanggan."
        businessWhatsappNumber={activeWorkspace.tenant.settings?.businessWhatsappNumber}
        defaultCustomerPhone={directWaOrder?.customerPhoneWa ?? ''}
        defaultCustomerName={directWaOrder?.customerName}
        defaultMessage={
          directWaOrder
            ? buildCustomerReceiptWaMessage({
                tenant: activeWorkspace.tenant,
                order: directWaOrder,
              })
            : ''
        }
      />

      <FonnteSendModal
        open={Boolean(fonnteOrder)}
        onClose={() => setFonnteOrder(null)}
        title={fonnteOrder ? `Kirim Struk ${fonnteOrder.orderNumber} via Fonnte` : 'Kirim Struk WA'}
        defaultPhone={fonnteOrder?.customerPhoneWa ?? ''}
        defaultMessage={
          fonnteOrder
            ? buildCustomerReceiptWaMessage({
                tenant: activeWorkspace.tenant,
                order: fonnteOrder,
              })
            : ''
        }
        documentType="RECEIPT"
        referenceNo={fonnteOrder?.orderNumber}
      />

      <MarketplaceSalesModal
        open={marketplaceModalOpen}
        onClose={() => setMarketplaceModalOpen(false)}
        products={activeWorkspace.products}
        onSubmitOrder={({
          salesChannel,
          customerName: mpCustomer,
          orderRef,
          channelCommissionFee,
          items,
        }) => {
          const created = completePosCheckout({
            cart: items.map((it) => ({ productId: it.productId, qty: it.qty })),
            paymentMethod: 'BANK_TRANSFER',
            gatewayRefId: orderRef,
            paymentNote: `${salesChannel} · ${orderRef}`,
            salesChannel,
            channelCommissionFee,
            customerName: mpCustomer,
            discountAmount: '0.0000',
          });
          showNoticeMessage(
            `Penjualan ${salesChannel} (${created.orderNumber}) berhasil dicatat. Stok terpotong otomatis.`
          );
        }}
      />

      <OwnerWaReminderModal
        open={waReminderModalOpen}
        onClose={() => setWaReminderModalOpen(false)}
        contextLabel="ringkasan transaksi"
        onSaved={(num) => {
          setNotice(`Nomor WhatsApp Pemilik (${num}) berhasil disimpan. Tombol kirim WhatsApp kini aktif.`);
          window.setTimeout(() => setNotice(null), 5000);
        }}
      />
    </AppShell>
  );
}
