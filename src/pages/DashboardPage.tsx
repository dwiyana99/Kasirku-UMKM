import React, { useEffect, useMemo, useState } from 'react';
import Decimal from 'decimal.js';
import {
  AlertTriangle,
  ArrowRight,
  BedDouble,
  Printer,
  QrCode,
  ChefHat,
  ShieldAlert,
  ShoppingBag,
  Sprout,
  BookOpen,
  Calculator,
  Package,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  TrendingUp,
  TrendingDown,
  Bell,
  History,
  FileSignature,
  LayoutDashboard,
  MessageCircle,
  Receipt,
  CalendarClock,
  ExternalLink,
  UserCheck,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { RollingNumber } from '../components/ui/MotionPrimitives';
import { ThermalReceiptModal } from '../components/ThermalReceiptModal';
import { D3RevenueTrendChart } from '../components/dashboard/D3RevenueTrendChart';
import { OwnerCashflowRadarCard } from '../components/dashboard/OwnerCashflowRadarCard';
import { OwnerControlPanel } from '../components/dashboard/OwnerControlPanel';
import { SalesIntelligencePanel } from '../components/dashboard/SalesIntelligencePanel';
import { MarketplaceSalesModal } from '../components/pos/MarketplaceSalesModal';
import { LowStockAlertWidget } from '../components/inventory/LowStockAlertWidget';
import { StockForecastingPanel } from '../components/inventory/StockForecastingPanel';
import { DailyClosingModal } from '../components/pos/DailyClosingModal';
import { resolveCashierShiftModeEnabled } from '../lib/pos/shift-reconciliation';
import { OwnerWaReminderModal } from '../components/whatsapp/OwnerWaReminderModal';
import { useApp } from '../context/AppContext';
import {
  computeCashReconciliationBreakdown,
  generateThreeTierFinancialReport,
} from '../lib/accounting/journal-engine';
import { calculatePPhCompliance } from '../lib/tax/indonesia-tax-engine';
import { formatRupiah } from '../lib/pos/checkout-service';
import { detectAntiFraudAnomalies } from '../lib/pos/advanced-pos-engine';
import { canUsePricingSimulator } from '../lib/catalog/pricing-simulator';
import {
  computeDueReminders,
  computeOwnerEveningBrief,
  computeProductPerformanceSummary,
} from '../lib/analytics/owner-insights-engine';
import { buildDailyRevenueSeries } from '../lib/analytics/dashboard-analytics';
import {
  buildDashboardTrendPdfDoc,
  downloadDashboardTrendPdf,
} from '../lib/pdf/tier1-report-pdf';
import { deliverPdfDocument, slugifyPdfFilenamePart } from '../lib/pdf/pdf-share-service';
import { tenantHasAddOn } from '../lib/saas/hybrid-pricing';
import { getVerticalMeta, VERTICAL_LABELS_MAP } from '../lib/verticals/vertical-registry';
import {
  buildAdaptiveQuickStartSteps,
  buildDashboardQuickActions,
  type QuickActionIconKey,
} from '../lib/navigation/quick-actions';
import { evaluateWhatsappSendingPolicy } from '../lib/messaging/whatsapp-policy';
import { canAccessRouteWithStaffPermissions } from '../lib/rbac/staff-rbac';
import type { Order } from '../types/domain';

const VERTICAL_FRIENDLY_LABELS = VERTICAL_LABELS_MAP;

const QUICK_ACTION_ICON_MAP: Record<
  QuickActionIconKey,
  React.ComponentType<{ className?: string; strokeWidth?: number }>
> = {
  dashboard: LayoutDashboard,
  pos: ShoppingBag,
  catalog: Package,
  accounting: BookOpen,
  kost: BedDouble,
  agro: Sprout,
  operations: ClipboardList,
  history: History,
  contracts: FileSignature,
};

export function DashboardPage() {
  const {
    activeWorkspace,
    activeBranchId,
    navigate,
    markReceiptPrinted,
    updateTenantProfile,
    completePosCheckout,
    session,
    hasAddOn,
    isQrisFrozen,
  } = useApp();
  const [receiptOrder, setReceiptOrder] = useState<Order | null>(null);
  const [closingModalOpen, setClosingModalOpen] = useState(false);
  const [marketplaceModalOpen, setMarketplaceModalOpen] = useState(false);
  const [waReminderModalOpen, setWaReminderModalOpen] = useState(false);
  const [pdfDownloadNotice, setPdfDownloadNotice] = useState<string | null>(null);
  const [waQuotaStatus, setWaQuotaStatus] = useState<{
    monthlyUsed: number;
    monthlyQuota: number;
    lowQuotaWarning: boolean;
    quotaExhausted: boolean;
  } | null>(null);
  const hasWaFonnteAddOn = hasAddOn('ADDON_WA_FONNTE');

  useEffect(() => {
    if (!hasWaFonnteAddOn || !session.token) {
      setWaQuotaStatus(null);
      return;
    }
    let cancelled = false;
    fetch(`/api/tenant/fonnte-config?tenantId=${encodeURIComponent(activeWorkspace.tenant.id)}`, {
      headers: { Authorization: `Bearer ${session.token}` },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            config?: {
              monthlyUsed?: number;
              monthlyQuota?: number;
              lowQuotaWarning?: boolean;
              quotaExhausted?: boolean;
            };
          } | null
        ) => {
          if (cancelled || !data?.config) return;
          setWaQuotaStatus({
            monthlyUsed: data.config.monthlyUsed ?? 0,
            monthlyQuota: data.config.monthlyQuota ?? 1000,
            lowQuotaWarning: Boolean(data.config.lowQuotaWarning),
            quotaExhausted: Boolean(data.config.quotaExhausted),
          });
        }
      )
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeWorkspace.tenant.id, hasWaFonnteAddOn, session.token]);

  const dismissKey = `kasirakun_quickstart_dismissed_${activeWorkspace.tenant.id}`;
  const [onboardingDismissed, setOnboardingDismissed] = useState<boolean>(() => {
    if (activeWorkspace.tenant.settings?.quickOnboardingDismissed) return true;
    try {
      return typeof window !== 'undefined' && window.localStorage.getItem(dismissKey) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (activeWorkspace.tenant.settings?.quickOnboardingDismissed) {
      setOnboardingDismissed(true);
      return;
    }
    try {
      setOnboardingDismissed(
        typeof window !== 'undefined' && window.localStorage.getItem(dismissKey) === '1'
      );
    } catch {
      setOnboardingDismissed(false);
    }
  }, [dismissKey, activeWorkspace.tenant.settings?.quickOnboardingDismissed]);

  const handleDismissOnboarding = () => {
    setOnboardingDismissed(true);
    updateTenantProfile({ settings: { quickOnboardingDismissed: true } });
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(dismissKey, '1');
      }
    } catch {
      // Ignore storage quota errors in private mode
    }
  };

  const branches = useMemo(
    () => activeWorkspace.branches ?? [],
    [activeWorkspace.branches]
  );
  const activeBranch = branches.find((b) => b.id === activeBranchId) ?? null;

  const filteredOrders = useMemo(
    () =>
      activeBranchId === 'ALL'
        ? activeWorkspace.orders
        : activeWorkspace.orders.filter((o) => !o.branchId || o.branchId === activeBranchId),
    [activeWorkspace.orders, activeBranchId]
  );

  const filteredJournals = useMemo(
    () =>
      activeBranchId === 'ALL'
        ? activeWorkspace.journalEntries
        : activeWorkspace.journalEntries.filter(
            (j) => !j.branchId || j.branchId === activeBranchId
          ),
    [activeWorkspace.journalEntries, activeBranchId]
  );

  const filteredExpenses = useMemo(
    () =>
      activeBranchId === 'ALL'
        ? activeWorkspace.expenses
        : activeWorkspace.expenses.filter((e) => !e.branchId || e.branchId === activeBranchId),
    [activeWorkspace.expenses, activeBranchId]
  );

  const report = useMemo(
    () =>
      generateThreeTierFinancialReport(
        activeWorkspace.accounts,
        filteredJournals,
        filteredOrders,
        filteredExpenses,
        activeWorkspace.fixedAssets
      ),
    [activeWorkspace.accounts, filteredJournals, filteredOrders, filteredExpenses, activeWorkspace.fixedAssets]
  );

  const cashRecon = useMemo(
    () => computeCashReconciliationBreakdown(filteredJournals),
    [filteredJournals]
  );

  const taxSummary = useMemo(
    () =>
      calculatePPhCompliance({
        vertical: activeWorkspace.tenant.vertical,
        taxEntity: activeWorkspace.tenant.taxEntity,
        priorCumulativeTurnover: activeWorkspace.tenant.cumulativeTurnoverPriorMonths,
        currentMonthTurnover: report.tier1.grossSales,
        currentMonthNetProfit: report.tier1.netProfit,
      }),
    [activeWorkspace.tenant, report.tier1.grossSales, report.tier1.netProfit]
  );

  const antiFraudAlerts = useMemo(
    () =>
      detectAntiFraudAnomalies({
        orders: filteredOrders,
        shifts: activeWorkspace.cashierShifts ?? [],
        auditLogs: activeWorkspace.auditLogs ?? [],
      }),
    [filteredOrders, activeWorkspace.cashierShifts, activeWorkspace.auditLogs]
  );

  const kostSummary = useMemo(() => {
    if (activeWorkspace.tenant.vertical !== 'KOST_KONTRAKAN') return null;
    const rooms = activeWorkspace.boardingRooms ?? [];
    const occupied = rooms.filter((r) => r.status === 'OCCUPIED').length;
    const activeTenants = (activeWorkspace.boardingTenants ?? []).filter((t) => t.isActive);
    const depositTotal = activeTenants.reduce(
      (s, t) => s.plus(new Decimal(t.depositAmount || '0')),
      new Decimal(0)
    );
    const unpaid = (activeWorkspace.boardingInvoices ?? []).filter((i) => i.paymentStatus !== 'PAID').length;
    const todayStart = new Date();
    const todayUtc = Date.UTC(todayStart.getFullYear(), todayStart.getMonth(), todayStart.getDate());
    const dueSoonCount = activeTenants.filter((t) => {
      if (!t.nextDueDate) return false;
      const m = t.nextDueDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (!m) return false;
      const diff = Math.round((Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) - todayUtc) / 86_400_000);
      return diff <= 7;
    }).length;
    return { total: rooms.length, occupied, depositTotal: depositTotal.toFixed(4), unpaid, dueSoonCount };
  }, [activeWorkspace]);

  const agroSummary = useMemo(() => {
    if (activeWorkspace.tenant.vertical !== 'PETERNAKAN_PERTANIAN') return null;
    const batches = activeWorkspace.agroBatches ?? [];
    const activeCount = batches.filter((b) => b.status === 'ACTIVE').length;
    const wipTotal = batches
      .filter((b) => b.status === 'ACTIVE')
      .reduce((s, b) => s.plus(new Decimal(b.accumulatedCost || '0')), new Decimal(0));
    return { total: batches.length, activeCount, wipTotal: wipTotal.toFixed(4) };
  }, [activeWorkspace]);

  const lowStockCount = useMemo(() => {
    return activeWorkspace.products.filter(
      (p) =>
        p.itemType !== 'SERVICE_FREELANCE' &&
        new Decimal(p.stockQty || '0').lte(new Decimal(p.minStockAlert || '5'))
    ).length;
  }, [activeWorkspace.products]);

  const activeKitchenOrders = useMemo(
    () =>
      filteredOrders.filter(
        (o) => o.paymentStatus === 'PAID' && o.kitchenStatus !== 'SERVED'
      ),
    [filteredOrders]
  );

  const firstTable = activeWorkspace.tables[0];
  const branchSubtitle =
    branches.length > 1
      ? activeBranch
        ? `Cabang: ${activeBranch.name}`
        : `Gabungan ${branches.length} Cabang`
      : null;

  const friendlyVertical =
    VERTICAL_FRIENDLY_LABELS[activeWorkspace.tenant.vertical] ??
    activeWorkspace.tenant.vertical.replace(/_/g, ' ');
  const friendlyTaxEntity =
    activeWorkspace.tenant.taxEntity === 'WP_OP' ? 'Usaha Perorangan' : 'Badan Usaha (PT/CV)';
  const canSimulatePricing = canUsePricingSimulator(
    activeWorkspace.tenant.subscriptionPlan,
    activeWorkspace.tenant.activeAddOns
  );
  const hasThermalReceipt = tenantHasAddOn(activeWorkspace.tenant, 'ADDON_THERMAL_RECEIPT');
  const activeVerticalMeta = getVerticalMeta(activeWorkspace.tenant.vertical);
  const supportsProductPerf =
    activeWorkspace.tenant.vertical === 'WARUNG_SEMBAKO' ||
    activeWorkspace.tenant.vertical === 'TOKO_RETAIL' ||
    activeWorkspace.tenant.vertical === 'TOKO_FASHION' ||
    activeWorkspace.tenant.vertical === 'TOKO_BANGUNAN' ||
    activeWorkspace.tenant.vertical === 'TOKO_BUAH_SAYUR' ||
    activeWorkspace.tenant.vertical === 'TOKO_DUPA_SEMBAHYANG' ||
    activeWorkspace.tenant.vertical === 'TOKO_FROZEN_FOOD' ||
    activeWorkspace.tenant.vertical === 'KEDAI_MAKAN' ||
    activeWorkspace.tenant.vertical === 'RESTORAN' ||
    activeWorkspace.tenant.vertical === 'BAKERY_CATERING' ||
    activeWorkspace.tenant.vertical === 'BARBERSHOP' ||
    activeWorkspace.tenant.vertical === 'SALON_KECANTIKAN' ||
    activeWorkspace.tenant.vertical === 'SPA_WELLNESS' ||
    activeWorkspace.tenant.vertical === 'BARBERSHOP_SALON' ||
    activeWorkspace.tenant.vertical === 'PET_SHOP' ||
    activeWorkspace.tenant.vertical === 'MANUFAKTUR_KECIL';

  const productPerf = useMemo(
    () =>
      supportsProductPerf
        ? computeProductPerformanceSummary(activeWorkspace.products, filteredOrders)
        : null,
    [supportsProductPerf, activeWorkspace.products, filteredOrders]
  );

  const dueReminders = useMemo(
    () => computeDueReminders(activeWorkspace),
    [activeWorkspace]
  );

  const eveningBrief = useMemo(
    () =>
      computeOwnerEveningBrief({
        workspace: activeWorkspace,
        activeBranchId,
      }),
    [activeWorkspace, activeBranchId]
  );

  const currentPlan = activeWorkspace.tenant.subscriptionPlan ?? 'BASIC';
  const waPolicy = useMemo(
    () =>
      evaluateWhatsappSendingPolicy({
        businessWhatsappNumber: activeWorkspace.tenant.settings?.businessWhatsappNumber,
        hasFonnte: hasAddOn('ADDON_WA_FONNTE'),
        preferredChannel: activeWorkspace.tenant.settings?.whatsappChannelMode,
      }),
    [
      activeWorkspace.tenant.settings?.businessWhatsappNumber,
      activeWorkspace.tenant.settings?.whatsappChannelMode,
      hasAddOn,
    ]
  );
  const canOpenSettings = canAccessRouteWithStaffPermissions('/settings/custom-fields', session);

  const dashboardQuickActions = useMemo(
    () =>
      buildDashboardQuickActions({
        vertical: activeWorkspace.tenant.vertical,
        plan: currentPlan,
        hasAddOn,
        session,
      }),
    [activeWorkspace.tenant.vertical, currentPlan, hasAddOn, session]
  );

  const quickStartSteps = useMemo(
    () =>
      buildAdaptiveQuickStartSteps({
        workspace: activeWorkspace,
        plan: currentPlan,
        hasAddOn,
        orderCount: filteredOrders.length,
      }),
    [activeWorkspace, currentPlan, hasAddOn, filteredOrders.length]
  );
  const quickStartDoneCount = quickStartSteps.filter((s) => s.done).length;
  const allQuickStartDone = quickStartDoneCount >= quickStartSteps.length;

  const handlePrintManagementReport = () => {
    const series = buildDailyRevenueSeries(filteredOrders);
    const fileName = downloadDashboardTrendPdf({
      tenantName: activeWorkspace.tenant.name,
      monthLabel: series.monthLabel,
      points: series.points,
      totalRevenue: series.totalRevenue,
      totalOrders: series.totalOrders,
    });
    setPdfDownloadNotice(`Laporan penjualan PDF berhasil diunduh (${fileName}).`);
    window.setTimeout(() => setPdfDownloadNotice(null), 4500);
  };

  const handleShareManagementReportWa = async () => {
    const series = buildDailyRevenueSeries(filteredOrders);
    const doc = buildDashboardTrendPdfDoc({
      tenantName: activeWorkspace.tenant.name,
      monthLabel: series.monthLabel,
      points: series.points,
      totalRevenue: series.totalRevenue,
      totalOrders: series.totalOrders,
    });
    const fileName = `Laporan-Penjualan-${slugifyPdfFilenamePart(activeWorkspace.tenant.name)}-${new Date().toISOString().slice(0, 10)}.pdf`;
    const shareText = `Laporan Penjualan ${activeWorkspace.tenant.name} (${series.monthLabel}): Total Omzet ${formatRupiah(series.totalRevenue)} dari ${series.totalOrders} transaksi.`;
    const res = await deliverPdfDocument({
      doc,
      fileName,
      title: `Laporan Penjualan ${activeWorkspace.tenant.name}`,
      shareText,
      customerWhatsapp: activeWorkspace.tenant.settings?.businessWhatsappNumber || undefined,
      mode: 'share_wa',
    });
    setPdfDownloadNotice(res.message);
    window.setTimeout(() => setPdfDownloadNotice(null), 5000);
  };

  const primaryCta =
    activeWorkspace.tenant.vertical === 'KOST_KONTRAKAN' ? (
      <button
        type="button"
        onClick={() => navigate('/kost')}
        className="ka-press inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg whitespace-nowrap"
      >
        <BedDouble className="w-4 h-4" strokeWidth={1.75} />
        <span>Kamar &amp; Tagihan Kost</span>
      </button>
    ) : activeWorkspace.tenant.vertical === 'PETERNAKAN_PERTANIAN' ? (
      <button
        type="button"
        onClick={() => navigate('/agro')}
        className="ka-press inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg whitespace-nowrap"
      >
        <Sprout className="w-4 h-4" strokeWidth={1.75} />
        <span>Siklus Ternak &amp; Panen</span>
      </button>
    ) : activeVerticalMeta.dedicatedRoute === '/operations' ? (
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => navigate('/operations')}
          className="ka-press inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg whitespace-nowrap"
        >
          <ClipboardList className="w-4 h-4" strokeWidth={1.75} />
          <span>{activeVerticalMeta.dedicatedMenuLabel || 'Operasional Usaha'}</span>
        </button>
        {activeVerticalMeta.supportsPos && (
          <button
            type="button"
            onClick={() => navigate('/pos')}
            className="ka-press inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-stone-700 bg-white border border-stone-300 hover:bg-stone-50 rounded-lg whitespace-nowrap"
          >
            <ShoppingBag className="w-4 h-4" strokeWidth={1.75} />
            <span>Kasir</span>
          </button>
        )}
      </div>
    ) : (
      <div className="flex items-center gap-2">
        <button
          type="button"
          data-testid="dashboard-daily-closing-btn"
          onClick={() => setClosingModalOpen(true)}
          className="ka-press inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium text-stone-700 bg-white hover:bg-stone-100 border border-stone-200 rounded-lg whitespace-nowrap"
        >
          <ClipboardCheck className="w-4 h-4 text-emerald-700" strokeWidth={1.75} />
          <span>
            {resolveCashierShiftModeEnabled(activeWorkspace.tenant)
              ? 'Tutup Kasir'
              : 'Rekap Hari Ini'}
          </span>
        </button>
        <button
          type="button"
          onClick={() => navigate('/pos')}
          className="ka-press inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg whitespace-nowrap"
        >
          <ShoppingBag className="w-4 h-4" strokeWidth={1.75} />
          <span>Buka Kasir</span>
        </button>
      </div>
    );

  return (
    <AppShell
      title="Ringkasan Usaha"
      subtitle={`${friendlyVertical} · ${friendlyTaxEntity} · ${activeWorkspace.tenant.isPkp ? 'PKP' : 'Non-PKP'}${branchSubtitle ? ` · ${branchSubtitle}` : ''}`}
      primaryAction={primaryCta}
    >
      <div className="space-y-6">
        {pdfDownloadNotice && (
          <div
            role="status"
            data-testid="dashboard-pdf-status"
            className="flex items-center justify-between gap-2 px-4 py-3 text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-xl"
          >
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" strokeWidth={1.75} />
              <span>{pdfDownloadNotice}</span>
            </span>
            <button
              type="button"
              onClick={() => setPdfDownloadNotice(null)}
              className="text-xs font-semibold underline shrink-0"
            >
              Tutup
            </button>
          </div>
        )}

        {/* Pengingat Wajib Nomor WhatsApp Pemilik (Muncul jika nomor WA belum diisi & belum pakai Add-On Fonnte) */}
        {waPolicy.needsOwnerWaReminder && (
          <section
            data-testid="dashboard-owner-wa-reminder"
            aria-label="Pengingat Nomor WhatsApp Pemilik"
            className="bg-amber-50/80 border border-amber-200 rounded-xl px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-amber-100 border border-amber-200 text-amber-800 flex items-center justify-center shrink-0 mt-0.5">
                <MessageCircle className="w-4 h-4" strokeWidth={1.75} />
              </div>
              <div className="min-w-0 space-y-0.5">
                <p className="text-sm font-semibold text-stone-900">
                  Lengkapi Nomor WhatsApp Pemilik Usaha
                </p>
                <p className="text-xs text-stone-600 leading-relaxed max-w-[65ch]">
                  Tambahkan nomor WhatsApp pemilik terlebih dahulu di Pengaturan agar fitur kirim rekap tutup kasir dan kirim rincian transaksi ke pelanggan langsung aktif.
                </p>
              </div>
            </div>
            {canOpenSettings ? (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-testid="dashboard-wa-quick-modal-btn"
                  onClick={() => setWaReminderModalOpen(true)}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
                >
                  <span>Isi Cepat di Sini</span>
                </button>
                <button
                  type="button"
                  data-testid="dashboard-wa-reminder-cta"
                  onClick={() => navigate('/settings/custom-fields?tab=payments_wa')}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-amber-950 bg-white hover:bg-amber-100 border border-amber-300 rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
                >
                  <span>Pengaturan</span>
                  <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                </button>
              </div>
            ) : (
              <span className="text-xs font-medium text-amber-900 whitespace-nowrap shrink-0">
                Hubungi Pemilik Usaha untuk mengisi
              </span>
            )}
          </section>
        )}

        {/* Monitoring Kuota WA Fonnte saat Pemakaian >= 80% atau Habis */}
        {hasWaFonnteAddOn &&
          waQuotaStatus &&
          (waQuotaStatus.lowQuotaWarning || waQuotaStatus.quotaExhausted) && (
            <section
              data-testid="dashboard-wa-quota-alert"
              className={`rounded-xl border px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                waQuotaStatus.quotaExhausted
                  ? 'bg-rose-50/85 border-rose-200'
                  : 'bg-amber-50/85 border-amber-200'
              }`}
            >
              <div className="flex items-start gap-3 min-w-0">
                <div
                  className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${
                    waQuotaStatus.quotaExhausted
                      ? 'bg-rose-100 border-rose-200 text-rose-700'
                      : 'bg-amber-100 border-amber-200 text-amber-800'
                  }`}
                >
                  <MessageCircle className="w-4 h-4" strokeWidth={1.75} />
                </div>
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm font-semibold text-stone-900">
                    {waQuotaStatus.quotaExhausted
                      ? 'Kuota WA Fonnte Bulan Ini Sudah Habis'
                      : 'Kuota WA Fonnte Bulan Ini Hampir Habis'}
                  </p>
                  <p className="text-xs text-stone-700 leading-relaxed max-w-[65ch]">
                    Terpakai{' '}
                    <strong className="font-mono">
                      {waQuotaStatus.monthlyUsed.toLocaleString('id-ID')} /{' '}
                      {waQuotaStatus.monthlyQuota.toLocaleString('id-ID')}
                    </strong>{' '}
                    pesan. Anda bisa mengajukan tambah limit ke Master Admin atau tingkatkan paket
                    ke 10.000 pesan/bulan (Rp70rb).
                  </p>
                </div>
              </div>
              {canOpenSettings && (
                <button
                  type="button"
                  onClick={() => navigate('/settings/custom-fields?tab=payments_wa')}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-stone-900 bg-white hover:bg-stone-50 border border-stone-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Pantau &amp; Ajukan Limit</span>
                  <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                </button>
              )}
            </section>
          )}

        {/* 3 Aksi Utama Konsisten (Kasir/Operasional, Stok/Katalog, Laporan) Adaptif Paket & Jenis UMKM */}
        {dashboardQuickActions.length > 0 && (
          <section
            data-testid="dashboard-primary-actions"
            aria-label="Menu Aksi Utama"
            className="grid grid-cols-3 gap-2.5 md:gap-3"
          >
            {dashboardQuickActions.map((action, idx) => {
              const Icon = QUICK_ACTION_ICON_MAP[action.iconKey];
              const isPrimary = action.emphasis === 'primary';
              return (
                <button
                  key={action.id}
                  type="button"
                  style={{ '--stagger': idx } as React.CSSProperties}
                  data-testid={`dashboard-action-${action.id}`}
                  onClick={() => navigate(action.path)}
                  className={`ka-stagger ka-card-interactive group min-h-[72px] sm:min-h-[68px] p-3 md:p-4 rounded-xl border text-center md:text-left flex flex-col md:flex-row items-center justify-center md:justify-between gap-2 md:gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
                    isPrimary
                      ? 'bg-emerald-50/70 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 hover:border-emerald-500 dark:hover:border-emerald-600'
                      : 'bg-white dark:bg-[#1C1917] border-stone-200 dark:border-stone-800 hover:bg-stone-50 dark:hover:bg-stone-800/70 hover:border-stone-300 dark:hover:border-stone-700'
                  }`}
                >
                  <div className="flex flex-col md:flex-row items-center md:items-start gap-1.5 md:gap-3 min-w-0 w-full md:w-auto">
                    <div
                      className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 md:mt-0.5 ${
                        isPrimary
                          ? 'bg-emerald-600 text-white'
                          : 'bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-200 group-hover:bg-stone-200/80 dark:group-hover:bg-stone-700'
                      }`}
                    >
                      <Icon className="w-4 h-4" strokeWidth={1.75} />
                    </div>
                    <div className="min-w-0 w-full">
                      <p className="text-xs md:text-sm font-semibold text-stone-900 dark:text-stone-50 truncate md:hidden">
                        {action.shortLabel}
                      </p>
                      <p className="hidden md:block text-sm font-semibold tracking-[-0.01em] text-stone-900 dark:text-stone-50 truncate">
                        {action.label}
                      </p>
                      <p className="hidden md:block text-xs text-stone-500 dark:text-stone-400 mt-0.5 line-clamp-2 leading-relaxed">
                        {action.description}
                      </p>
                    </div>
                  </div>
                  <ArrowRight
                    className={`hidden md:block w-4 h-4 shrink-0 transition-transform duration-150 ease-out group-hover:translate-x-0.5 ${
                      isPrimary
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-stone-400 dark:text-stone-500 group-hover:text-stone-700 dark:group-hover:text-stone-200'
                    }`}
                    strokeWidth={1.75}
                  />
                </button>
              );
            })}
          </section>
        )}

        {/* Panduan 3 Langkah Pertama (Adaptif Paket & Jenis UMKM, hilang otomatis bila selesai atau ditutup) */}
        {!allQuickStartDone && onboardingDismissed && (
          <div className="flex justify-end">
            <button
              type="button"
              data-testid="dashboard-onboarding-restore"
              onClick={() => {
                setOnboardingDismissed(false);
                try {
                  window.localStorage.removeItem(dismissKey);
                } catch {
                  // ignore storage errors
                }
              }}
              className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
            >
              Tampilkan panduan mulai cepat ({quickStartDoneCount}/{quickStartSteps.length})
            </button>
          </div>
        )}

        {!allQuickStartDone && !onboardingDismissed && (
          <section
            data-testid="dashboard-onboarding-checklist"
            className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-xl p-5 space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  Mulai Cepat · {quickStartDoneCount} dari {quickStartSteps.length} langkah selesai
                </p>
                <h2 className="text-base font-bold text-stone-900 dark:text-stone-50">
                  3 Langkah Siap Pakai untuk {activeWorkspace.tenant.name}
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  Ikuti urutan singkat ini agar operasional {friendlyVertical} dan laporan langsung berjalan rapi.
                </p>
              </div>
              <button
                type="button"
                data-testid="dashboard-onboarding-dismiss"
                onClick={handleDismissOnboarding}
                className="text-xs font-medium text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200"
              >
                Sembunyikan
              </button>
            </div>
            <div className="w-full h-1.5 bg-stone-100 dark:bg-stone-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-600 rounded-full transition-all duration-200"
                style={{
                  width: `${Math.round((quickStartDoneCount / Math.max(1, quickStartSteps.length)) * 100)}%`,
                }}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {quickStartSteps.map((step, idx) => (
                <button
                  key={step.id}
                  type="button"
                  style={{ '--stagger': idx } as React.CSSProperties}
                  onClick={() => navigate(step.path)}
                  className={`ka-stagger ka-card-interactive min-h-[56px] p-3.5 rounded-lg border text-left flex items-start gap-3 ${
                    step.done
                      ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/30'
                      : 'border-stone-200 dark:border-stone-800 bg-stone-50/60 dark:bg-[#141312] hover:border-emerald-400 dark:hover:border-emerald-700'
                  }`}
                >
                  <span
                    className={`w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 ${
                      step.done
                        ? 'bg-emerald-600 text-white'
                        : 'bg-stone-200 dark:bg-stone-800 text-stone-700 dark:text-stone-200'
                    }`}
                  >
                    {step.stepNumber}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-stone-900 dark:text-stone-100">{step.title}</p>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5 leading-relaxed">
                      {step.description}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Peringatan Pemeriksaan Kasir (0-Token, tampil hanya jika ada selisih/anomali) */}
        {antiFraudAlerts.length > 0 && (
          <section
            data-testid="anti-fraud-alert-widget"
            aria-label="Peringatan Pemeriksaan Kasir"
            className="bg-rose-50 border border-rose-200 rounded-xl p-5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-rose-900">
                <ShieldAlert className="w-5 h-5 text-rose-700 shrink-0" strokeWidth={1.75} />
                <div>
                  <h2 className="text-sm font-bold">
                    Perlu Diperiksa di Kasir
                  </h2>
                  <p className="text-xs text-rose-700">
                    Ada {antiFraudAlerts.length} catatan selisih kas atau pembatalan yang sebaiknya Anda cek.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  navigate(
                    activeWorkspace.tenant.vertical === 'KOST_KONTRAKAN'
                      ? '/kost'
                      : activeWorkspace.tenant.vertical === 'PETERNAKAN_PERTANIAN'
                      ? '/agro'
                      : activeVerticalMeta.supportsPos
                      ? '/pos'
                      : '/transactions'
                  )
                }
                className="text-xs font-semibold text-rose-800 hover:text-rose-950 underline whitespace-nowrap"
              >
                {activeVerticalMeta.supportsPos ? 'Cek Shift Kasir' : 'Cek Riwayat Transaksi'}
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {antiFraudAlerts.map((al, idx) => (
                <div
                  key={`${al.code}-${idx}`}
                  className="bg-white border border-rose-200 rounded-lg p-3.5 flex items-start justify-between gap-3"
                >
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-xs font-bold text-rose-900 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" strokeWidth={1.75} />
                      <span>{al.title}</span>
                    </p>
                    <p className="text-xs text-stone-600 leading-relaxed">{al.detail}</p>
                  </div>
                  <span className="text-xs font-mono font-bold tabular-nums text-rose-700 shrink-0">
                    {al.metricValue}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Vertical-Adaptive Highlight Strip for Kost & Agro */}
        {kostSummary && (
          <section className="bg-white border border-stone-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-6">
              <div>
                <p className="text-xs text-stone-500">Kamar Terisi</p>
                <p className="text-lg font-bold font-mono tabular-nums text-stone-900">
                  {kostSummary.occupied} / {kostSummary.total} Kamar
                </p>
              </div>
              <div>
                <p className="text-xs text-stone-500">Uang Jaminan / Deposit Penghuni</p>
                <p className="text-lg font-bold font-mono tabular-nums text-stone-900">
                  {formatRupiah(kostSummary.depositTotal)}
                </p>
              </div>
              <div>
                <p className="text-xs text-stone-500">Tagihan Belum Dibayar</p>
                <p className="text-lg font-bold font-mono tabular-nums text-amber-700">
                  {kostSummary.unpaid} Tagihan
                </p>
              </div>
              {kostSummary.dueSoonCount > 0 && (
                <div>
                  <p className="text-xs text-stone-500">Jatuh Tempo ≤ 7 Hari</p>
                  <p className="text-lg font-bold font-mono tabular-nums text-rose-700">
                    {kostSummary.dueSoonCount} Penghuni
                  </p>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => navigate('/kost')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-stone-900 hover:bg-stone-800 rounded-lg"
            >
              <span>Kelola Kamar &amp; Tagihan</span>
              <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>
          </section>
        )}

        {agroSummary && (
          <section className="bg-white border border-stone-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-6">
              <div>
                <p className="text-xs text-stone-500">Siklus Ternak / Lahan Aktif</p>
                <p className="text-lg font-bold font-mono tabular-nums text-stone-900">
                  {agroSummary.activeCount} Aktif ({agroSummary.total} Total)
                </p>
              </div>
              <div>
                <p className="text-xs text-stone-500">Modal Siklus Berjalan</p>
                <p className="text-lg font-bold font-mono tabular-nums text-emerald-700">
                  {formatRupiah(agroSummary.wipTotal)}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate('/agro')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-stone-900 hover:bg-stone-800 rounded-lg"
            >
              <span>Catat Pakan / Pupuk &amp; Panen</span>
              <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>
          </section>
        )}

        {/* Printable Management Executive Report Container */}
        <div id="management-report-printable" className="space-y-6">
          {/* Print-only Management Report Header */}
          <div className="hidden print:block border-b border-stone-300 pb-3 mb-4">
            <h1 className="text-lg font-bold text-stone-900">
              Laporan Ringkasan Usaha · {activeWorkspace.tenant.name}
            </h1>
            <p className="text-xs text-stone-600">
              Dicetak pada {new Date().toLocaleString('id-ID')} · {friendlyVertical} ·{' '}
              {branchSubtitle || 'Outlet Utama'}
            </p>
          </div>

          {/* Unified Hairline-Divided 4-Column KPI Strip (Clean 2x2 grid on phones, 4-col on desktop) */}
          <section
            aria-label="Ringkasan Keuangan"
            className="bg-stone-200 dark:bg-stone-800 border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden grid grid-cols-2 lg:grid-cols-4 gap-px"
          >
            <div className="bg-white dark:bg-[#1C1917] p-4 sm:p-5 flex flex-col justify-between">
              <div>
                <p className="text-xs font-medium text-stone-500 dark:text-stone-400">Total Penjualan</p>
                <p className="text-lg sm:text-xl lg:text-2xl font-bold tracking-[-0.02em] text-stone-900 dark:text-stone-50 mt-1.5 break-all">
                  <RollingNumber
                    testId="dashboard-kpi-gross-sales"
                    formatted={formatRupiah(report.tier1.grossSales)}
                  />
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 mt-2.5">
                <p className="text-[11px] sm:text-xs text-stone-500 dark:text-stone-400">
                  {filteredOrders.filter((o) => o.paymentStatus === 'PAID').length} transaksi lunas
                </p>
                <button
                  type="button"
                  data-testid="dashboard-view-sales-breakdown"
                  onClick={() => navigate('/transactions')}
                  className="ka-press text-[11px] sm:text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:text-emerald-800 dark:hover:text-emerald-300 hover:underline whitespace-nowrap"
                >
                  Lihat rincian →
                </button>
              </div>
            </div>

            <div className="bg-white dark:bg-[#1C1917] p-4 sm:p-5 flex flex-col justify-between">
              <div>
                <p className="text-xs font-medium text-stone-500 dark:text-stone-400">Untung Bersih</p>
                <p
                  className={`text-lg sm:text-xl lg:text-2xl font-bold tracking-[-0.02em] mt-1.5 break-all ${
                    new Decimal(report.tier1.netProfit).lt(0)
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-emerald-700 dark:text-emerald-400'
                  }`}
                >
                  <RollingNumber
                    testId="dashboard-kpi-net-profit"
                    formatted={formatRupiah(report.tier1.netProfit)}
                  />
                </p>
              </div>
              <p className="text-[11px] sm:text-xs text-stone-500 dark:text-stone-400 mt-2.5 leading-snug">
                Margin kotor {report.tier3.ratios.grossProfitMarginPct}% · Modal{' '}
                {formatRupiah(report.tier1.totalHpp)}
              </p>
            </div>

            <div className="bg-white dark:bg-[#1C1917] p-4 sm:p-5 flex flex-col justify-between">
              <div>
                <p className="text-xs font-medium text-stone-500 dark:text-stone-400">Saldo Uang &amp; Rekening</p>
                <p className="text-lg sm:text-xl lg:text-2xl font-bold tracking-[-0.02em] text-stone-900 dark:text-stone-50 mt-1.5 break-all">
                  <RollingNumber
                    testId="dashboard-kpi-ending-cash"
                    formatted={formatRupiah(report.tier3.endingCashBalance)}
                  />
                </p>
              </div>
              <div className="mt-2.5 space-y-1.5">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-stone-500 dark:text-stone-400 font-mono tabular-nums leading-relaxed">
                  <span>Kas {formatRupiah(cashRecon.endingKas)}</span>
                  <span aria-hidden="true">·</span>
                  <span>Bank {formatRupiah(cashRecon.endingBank)}</span>
                  {!isQrisFrozen && new Decimal(cashRecon.endingQris).gt(0) && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>Non-Tunai {formatRupiah(cashRecon.endingQris)}</span>
                    </>
                  )}
                </div>
                <button
                  type="button"
                  data-testid="dashboard-view-cash-origin"
                  onClick={() => navigate('/accounting')}
                  className="ka-press inline-flex items-center min-h-[32px] text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:text-emerald-800 dark:hover:text-emerald-300 hover:underline"
                >
                  Asal saldo →
                </button>
              </div>
            </div>

            <div className="bg-white dark:bg-[#1C1917] p-4 sm:p-5 flex flex-col justify-between">
              <div>
                <p className="text-xs font-medium text-stone-500 dark:text-stone-400">Perkiraan Pajak Bulan Ini</p>
                <p className="text-lg sm:text-xl lg:text-2xl font-bold font-mono tracking-[-0.02em] tabular-nums text-stone-900 dark:text-stone-50 mt-1.5 break-all">
                  {formatRupiah(taxSummary.estimatedTaxPayable)}
                </p>
              </div>
              <p className="text-[11px] sm:text-xs text-stone-500 dark:text-stone-400 mt-2.5 truncate">
                {taxSummary.regimeTitle}
              </p>
            </div>
          </section>

          {/* Evaluasi Harian Pemilik (Hari Ini vs Kemarin, Tagih Kasbon WA 1-Klik, Jadwal Pajak & Kehadiran Pegawai) */}
          <section
            data-testid="owner-evening-brief"
            aria-label="Evaluasi Harian Pemilik"
            className="bg-white border border-stone-200 rounded-xl grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-stone-200"
          >
            {/* 1. Hari Ini vs Kemarin */}
            <div className="p-5 space-y-2.5 flex flex-col justify-between">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-stone-900">
                    Evaluasi Hari Ini vs Kemarin
                  </p>
                  <span className="text-[11px] font-mono text-stone-500">
                    {eveningBrief.anchorDateYmd}
                  </span>
                </div>
                <div className="flex items-baseline gap-2.5 pt-0.5">
                  <p
                    className={`text-xl font-bold font-mono tabular-nums ${
                      new Decimal(eveningBrief.todayNetProfit).lt(0)
                        ? 'text-rose-600'
                        : 'text-emerald-700'
                    }`}
                  >
                    {formatRupiah(eveningBrief.todayNetProfit)}
                  </p>
                  {eveningBrief.profitTrend === 'UP' && eveningBrief.profitDeltaPct !== null && (
                    <span className="inline-flex items-center gap-0.5 text-xs font-mono font-semibold text-emerald-700">
                      <TrendingUp className="w-3.5 h-3.5" strokeWidth={1.75} />
                      +{eveningBrief.profitDeltaPct}%
                    </span>
                  )}
                  {eveningBrief.profitTrend === 'DOWN' && eveningBrief.profitDeltaPct !== null && (
                    <span className="inline-flex items-center gap-0.5 text-xs font-mono font-semibold text-rose-600">
                      <TrendingDown className="w-3.5 h-3.5" strokeWidth={1.75} />
                      {eveningBrief.profitDeltaPct}%
                    </span>
                  )}
                  {eveningBrief.profitTrend === 'NEW' && (
                    <span className="text-xs font-medium text-emerald-700">
                      Aktif hari ini
                    </span>
                  )}
                </div>
                <p className="text-xs text-stone-500 leading-relaxed">
                  Omzet hari ini{' '}
                  <span className="font-mono font-semibold tabular-nums text-stone-800">
                    {formatRupiah(eveningBrief.todaySales)}
                  </span>{' '}
                  ({eveningBrief.todayOrderCount} nota) · Kemarin{' '}
                  <span className="font-mono tabular-nums text-stone-700">
                    {formatRupiah(eveningBrief.yesterdayNetProfit)}
                  </span>
                </p>
              </div>
              {activeVerticalMeta.supportsPos && (
                <button
                  type="button"
                  onClick={() => setClosingModalOpen(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:text-emerald-800 hover:underline w-fit pt-1"
                >
                  <ClipboardCheck className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Tutup Kasir &amp; Hitung Uang Laci</span>
                  <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                </button>
              )}
            </div>

            {/* 2. Tagihan Sewa Kost (KOST_KONTRAKAN) atau Kasbon Pelanggan & Tagih WA 1-Klik */}
            {activeWorkspace.tenant.vertical === 'KOST_KONTRAKAN' ? (() => {
              const unpaidKostInvoices = (activeWorkspace.boardingInvoices ?? []).filter(
                (inv) => inv.paymentStatus !== 'PAID'
              );
              const totalUnpaidKost = unpaidKostInvoices.reduce(
                (sum, inv) => sum + Number(inv.totalAmount || 0),
                0
              );
              const roomMap = new Map(
                (activeWorkspace.boardingRooms ?? []).map((r) => [r.id, r.roomNumber])
              );
              const tenantMap = new Map(
                (activeWorkspace.boardingTenants ?? []).map((t) => [t.id, t.fullName])
              );
              return (
                <div className="p-5 space-y-2.5 flex flex-col justify-between">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-stone-900">
                        Tagihan Sewa Kost ({unpaidKostInvoices.length})
                      </p>
                      {totalUnpaidKost > 0 && (
                        <span className="text-xs font-mono font-bold tabular-nums text-amber-700">
                          {formatRupiah(String(totalUnpaidKost))}
                        </span>
                      )}
                    </div>
                    {unpaidKostInvoices.length === 0 ? (
                      <p className="text-xs text-stone-500 leading-relaxed">
                        Semua tagihan sewa kamar periode ini sudah lunas.
                      </p>
                    ) : (
                      <ul className="space-y-1.5">
                        {unpaidKostInvoices.slice(0, 3).map((inv) => (
                          <li
                            key={inv.id}
                            className="flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-medium text-stone-800 truncate">
                                {tenantMap.get(inv.boardingTenantId) ?? 'Penghuni'} · Kamar{' '}
                                {roomMap.get(inv.roomId) ?? '-'}
                              </p>
                              <p className="text-[11px] font-mono tabular-nums text-amber-700">
                                {formatRupiah(inv.totalAmount)} · Jatuh tempo {inv.dueDate}
                              </p>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('/kost/billing')}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800 hover:underline w-fit pt-1"
                  >
                    <span>Kelola Tagihan Sewa Kost</span>
                    <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                  </button>
                </div>
              );
            })() : (
            <div className="p-5 space-y-2.5 flex flex-col justify-between">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-stone-900">
                    Kasbon Pelanggan ({eveningBrief.kasbonDebtorCount})
                  </p>
                  {eveningBrief.kasbonDebtorCount > 0 && (
                    <span className="text-xs font-mono font-bold tabular-nums text-amber-700">
                      {formatRupiah(eveningBrief.totalKasbonOutstanding)}
                    </span>
                  )}
                </div>

                {eveningBrief.topKasbonDebtors.length === 0 ? (
                  <p className="text-xs text-stone-500 leading-relaxed">
                    Semua transaksi tercatat lunas. Belum ada kasbon pelanggan yang perlu ditagih.
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {eveningBrief.topKasbonDebtors.slice(0, 3).map((debtor) => (
                      <li
                        key={debtor.customerId}
                        className="flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-stone-800 truncate">{debtor.name}</p>
                          <p className="text-[11px] font-mono tabular-nums text-amber-700">
                            {formatRupiah(debtor.balance)}
                          </p>
                        </div>
                        {debtor.waUrl ? (
                          <a
                            href={debtor.waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            data-testid={`dashboard-kasbon-wa-${debtor.customerId}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md whitespace-nowrap shrink-0"
                          >
                            <MessageCircle className="w-3 h-3" strokeWidth={1.75} />
                            <span>Tagih WA</span>
                            <ExternalLink className="w-2.5 h-2.5" strokeWidth={1.75} />
                          </a>
                        ) : (
                          <button
                            type="button"
                            onClick={() => navigate('/crm')}
                            className="text-[11px] font-semibold text-stone-600 hover:text-stone-900 underline shrink-0"
                          >
                            Lengkapi WA
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <button
                type="button"
                onClick={() => navigate('/crm')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800 hover:underline w-fit pt-1"
              >
                <span>Kelola Pelanggan &amp; Kasbon</span>
                <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
              </button>
            </div>
            )}

            {/* 3. Jadwal Setor Pajak + Ringkasan Pegawai Kondisional */}
            <div className="p-5 space-y-3 flex flex-col justify-between">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-stone-900 inline-flex items-center gap-1.5">
                    <CalendarClock className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
                    <span>Jadwal Setor Pajak</span>
                  </p>
                  <span className="text-[11px] font-mono font-semibold text-stone-700">
                    H-{eveningBrief.daysUntilTaxDue} · {eveningBrief.nextTaxDueLabel}
                  </span>
                </div>
                <p className="text-xs text-stone-600 leading-relaxed">
                  {new Decimal(taxSummary.estimatedTaxPayable || '0').eq(0)
                    ? `Masih bebas PPh Final (sisa batas ${formatRupiah(taxSummary.exemptRemainingRp500M)} dari Rp500 juta).`
                    : `Estimasi PPh setor masa ini ${formatRupiah(taxSummary.estimatedTaxPayable)} sebelum tanggal 15.`}
                </p>
              </div>

              {eveningBrief.todayStaffPulse ? (
                <div className="pt-3 border-t border-stone-200 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-stone-900 inline-flex items-center gap-1.5">
                      <UserCheck className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
                      <span>
                        Pegawai Hari Ini: {eveningBrief.todayStaffPulse.presentCount}/
                        {eveningBrief.todayStaffPulse.activeStaffCount} Hadir
                      </span>
                    </p>
                    <p className="text-[11px] text-stone-500 mt-0.5">
                      {eveningBrief.todayStaffPulse.notCheckedInCount > 0
                        ? `${eveningBrief.todayStaffPulse.notCheckedInCount} belum absen`
                        : 'Semua pegawai aktif sudah absen'}
                      {eveningBrief.todayStaffPulse.approvedOvertimeMinutes > 0
                        ? ` · Lembur ${(eveningBrief.todayStaffPulse.approvedOvertimeMinutes / 60).toFixed(1)} jam`
                        : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('/hr/attendance')}
                    className="text-xs font-semibold text-emerald-700 hover:underline whitespace-nowrap shrink-0"
                  >
                    Absensi →
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => navigate('/tax')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800 hover:underline w-fit pt-1"
                >
                  <span>Buka Rekap Pajak &amp; Coretax</span>
                  <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                </button>
              )}
            </div>
          </section>

          {/* Radar Arus Kas, Piutang, Hutang Tempo & Perbandingan Multi-Cabang (Khusus Pemilik) */}
          {session.role !== 'STAFF' && (
            <OwnerCashflowRadarCard
              workspace={activeWorkspace}
              currentCashAndBank={report.tier3.endingCashBalance}
              onNavigate={(path) => navigate(path)}
            />
          )}

          {/* Target Omzet Harian & Bulanan + Stok Kedaluwarsa/Margin + Pantauan Kebocoran Kasir */}
          <OwnerControlPanel
            tenant={activeWorkspace.tenant}
            orders={filteredOrders}
            products={activeWorkspace.products}
            salesReturns={activeWorkspace.salesReturns}
            cashierShifts={activeWorkspace.cashierShifts}
            auditLogs={activeWorkspace.auditLogs}
            onSaveRevenueTargets={(targets) =>
              updateTenantProfile({
                settings: {
                  dailyRevenueTarget: targets.dailyRevenueTarget,
                  monthlyRevenueTarget: targets.monthlyRevenueTarget,
                },
              })
            }
            onNavigate={(path) => navigate(path)}
          />

          {/* 0-Token Catatan Cepat Pemilik (Ringkas, Adaptif per Jenis UMKM) */}
          <section
            data-testid="owner-quick-insights"
            aria-label="Catatan Cepat Pemilik"
            className="bg-stone-50 border border-stone-200 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-stone-700">
              {activeWorkspace.tenant.vertical !== 'KOST_KONTRAKAN' &&
                activeWorkspace.tenant.vertical !== 'PETERNAKAN_PERTANIAN' &&
                activeWorkspace.tenant.vertical !== 'FREELANCE' &&
                activeWorkspace.tenant.vertical !== 'RENTAL_KENDARAAN' &&
                activeWorkspace.tenant.vertical !== 'HOMESTAY_VILLA' &&
                activeWorkspace.tenant.vertical !== 'SEWA_GARASI' &&
                activeWorkspace.tenant.vertical !== 'BIMBEL_KURSUS_GYM' && (
                  <span className="inline-flex items-center gap-1.5">
                    {lowStockCount > 0 ? (
                      <>
                        <Package className="w-3.5 h-3.5 text-amber-600 shrink-0" strokeWidth={1.75} />
                        <span>
                          <strong className="text-stone-900">{lowStockCount} barang</strong> stoknya
                          mulai menipis dan siap dibelanjakan.
                        </span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" strokeWidth={1.75} />
                        <span>Semua stok barang saat ini masih aman.</span>
                      </>
                    )}
                  </span>
                )}

              {kostSummary && (
                <span className="inline-flex items-center gap-1.5">
                  <BedDouble className="w-3.5 h-3.5 text-emerald-700 shrink-0" strokeWidth={1.75} />
                  <span>
                    {kostSummary.unpaid > 0
                      ? `Ada ${kostSummary.unpaid} tagihan sewa kamar yang belum dibayar.`
                      : 'Semua tagihan sewa kamar bulan ini sudah lunas.'}
                  </span>
                </span>
              )}

              {agroSummary && (
                <span className="inline-flex items-center gap-1.5">
                  <Sprout className="w-3.5 h-3.5 text-emerald-700 shrink-0" strokeWidth={1.75} />
                  <span>
                    Ada {agroSummary.activeCount} siklus berjalan. Catat pakan atau pupuk setiap
                    kali keluar agar modal panen akurat.
                  </span>
                </span>
              )}

              {activeWorkspace.tenant.vertical === 'FREELANCE' && (
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" strokeWidth={1.75} />
                  <span>
                    Catat setiap pembayaran klien agar potongan pajak dan laporan penghasilan rapi.
                  </span>
                </span>
              )}
              {dueReminders.map((rem) => (
                <button
                  key={rem.id}
                  type="button"
                  onClick={() => navigate(rem.route)}
                  className="inline-flex items-center gap-1.5 text-left text-amber-800 hover:text-amber-950 font-medium"
                >
                  <Bell className="w-3.5 h-3.5 text-amber-600 shrink-0" strokeWidth={1.75} />
                  <span>{rem.title}</span>
                  <span className="underline">{rem.ctaLabel}</span>
                </button>
              ))}
            </div>

            {canSimulatePricing &&
              activeWorkspace.tenant.vertical !== 'KOST_KONTRAKAN' && (
                <button
                  type="button"
                  data-testid="dashboard-pricing-sim-link"
                  onClick={() => navigate('/catalog/products')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-white hover:bg-emerald-50 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Calculator className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Simulasi Harga Jual</span>
                </button>
              )}
          </section>

          {/* Ringkasan Produk Terlaris, Paling Untung & Stok Mengendap (0-Token, Adaptif Produk/F&B/Salon) */}
          {productPerf &&
            (productPerf.topSelling.length > 0 ||
              productPerf.topProfitable.length > 0 ||
              productPerf.slowMoving.length > 0) && (
              <section
                data-testid="product-performance-widget"
                aria-label="Produk Terlaris, Paling Untung & Stok Mengendap"
                className="bg-white border border-stone-200 rounded-xl grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-stone-200"
              >
                <div className="p-5 space-y-2.5">
                  <div className="flex items-center gap-1.5">
                    <TrendingUp className="w-4 h-4 text-emerald-700" strokeWidth={1.75} />
                    <h3 className="text-xs font-semibold text-stone-900">Paling Laris Terjual</h3>
                  </div>
                  {productPerf.topSelling.length === 0 ? (
                    <p className="text-xs text-stone-500">Belum ada penjualan tercatat.</p>
                  ) : (
                    <ul className="space-y-1.5 text-xs">
                      {productPerf.topSelling.map((item) => (
                        <li key={item.productId} className="flex items-center justify-between gap-2">
                          <span className="text-stone-700 truncate">{item.name}</span>
                          <span className="font-mono font-semibold tabular-nums text-stone-900 shrink-0">
                            {Number(item.qtySold)} {item.unit}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="p-5 space-y-2.5">
                  <div className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700" strokeWidth={1.75} />
                    <h3 className="text-xs font-semibold text-stone-900">Penyumbang Untung Terbesar</h3>
                  </div>
                  {productPerf.topProfitable.length === 0 ? (
                    <p className="text-xs text-stone-500">Belum ada margin penjualan tercatat.</p>
                  ) : (
                    <ul className="space-y-1.5 text-xs">
                      {productPerf.topProfitable.map((item) => (
                        <li key={item.productId} className="flex items-center justify-between gap-2">
                          <span className="text-stone-700 truncate">{item.name}</span>
                          <span className="font-mono font-semibold tabular-nums text-emerald-700 shrink-0">
                            +{formatRupiah(item.grossProfit)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="p-5 space-y-2.5">
                  <div className="flex items-center gap-1.5">
                    <Package className="w-4 h-4 text-amber-600" strokeWidth={1.75} />
                    <h3 className="text-xs font-semibold text-stone-900">Stok Mengendap (Belum Laku)</h3>
                  </div>
                  {productPerf.slowMoving.length === 0 ? (
                    <p className="text-xs text-stone-500">
                      Bagus, semua barang yang ada stoknya bergerak terjual.
                    </p>
                  ) : (
                    <ul className="space-y-1.5 text-xs">
                      {productPerf.slowMoving.slice(0, 3).map((item) => (
                        <li key={item.productId} className="flex items-center justify-between gap-2">
                          <span className="text-stone-700 truncate">{item.name}</span>
                          <span className="font-mono tabular-nums text-amber-700 shrink-0">
                            {Number(item.stockQty)} {item.unit}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </section>
            )}

          {/* Analitik Penjualan, Jam Ramai, Channel Online & Prediksi Habis Stok (A4 + A6) */}
          <SalesIntelligencePanel
            orders={filteredOrders}
            products={activeWorkspace.products}
            categories={activeWorkspace.categories}
            onOpenMarketplaceModal={() => setMarketplaceModalOpen(true)}
            onNavigate={(path) => navigate(path)}
          />

          {/* Daily Revenue Trend Chart + Print Report Button */}
          <D3RevenueTrendChart
            orders={filteredOrders}
            tenantName={activeWorkspace.tenant.name}
            onPrintReport={handlePrintManagementReport}
            onSharePdfWa={() => void handleShareManagementReportWa()}
          />
        </div>

        {/* Tax Compliance Progress + Quick Operational Actions */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border border-stone-200 rounded-xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-stone-900">
                  Status Pajak Usaha · {taxSummary.regimeTitle}
                </h2>
                <p className="text-xs text-stone-500 mt-0.5">{taxSummary.regulationRef}</p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/tax')}
                className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1 whitespace-nowrap"
              >
                <span>Detail Pajak</span>
                <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
              </button>
            </div>

            {activeWorkspace.tenant.taxEntity === 'WP_OP' &&
              activeWorkspace.tenant.vertical !== 'FREELANCE' && (
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-stone-600">
                      Total Omzet Tahun Ini dibanding Batas Bebas Pajak Rp500 Juta
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-stone-900">
                      {formatRupiah(taxSummary.cumulativeYtdTurnover)} / Rp500.000.000
                    </span>
                  </div>
                  <div className="w-full h-2.5 bg-stone-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        taxSummary.exemptProgressPct >= 95 ? 'bg-amber-500' : 'bg-emerald-600'
                      }`}
                      style={{ width: `${Math.min(100, taxSummary.exemptProgressPct)}%` }}
                    />
                  </div>
                  <p className="text-xs text-stone-500">
                    Sisa batas omzet bebas pajak: {formatRupiah(taxSummary.exemptRemainingRp500M)} (
                    {taxSummary.exemptProgressPct}% terpakai)
                  </p>
                </div>
              )}

            <ul className="space-y-1.5 pt-1 text-xs text-stone-600">
              {taxSummary.complianceNotes.map((note) => (
                <li key={note} className="leading-relaxed">
                  · {note}
                </li>
              ))}
            </ul>
          </div>

          <div className="lg:col-span-5 bg-white border border-stone-200 rounded-xl p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-stone-900">Tugas Harian Lainnya</h2>
              <p className="text-xs text-stone-500 mt-0.5">
                Pintasan cepat di luar 3 menu utama di atas
              </p>
            </div>
            <div className="grid grid-cols-1 gap-2.5">
              {firstTable && (
                <button
                  type="button"
                  onClick={() =>
                    navigate(`/order/${activeWorkspace.tenant.slug}/${firstTable.qrToken}`)
                  }
                  className="flex items-center justify-between p-3 rounded-lg border border-stone-200 hover:bg-stone-50 transition-colors text-left"
                >
                  <div className="flex items-center gap-3">
                    <QrCode className="w-4 h-4 text-emerald-700" strokeWidth={1.75} />
                    <div>
                      <p className="text-sm font-medium text-stone-900">
                        Coba Pesan dari Meja (Meja {firstTable.tableNumber})
                      </p>
                      <p className="text-xs text-stone-500">
                        Pelanggan pesan lewat QR meja dan bayar langsung
                      </p>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-stone-400" strokeWidth={1.75} />
                </button>
              )}

              {(activeWorkspace.tenant.vertical === 'RESTORAN' ||
                activeWorkspace.tenant.vertical === 'KEDAI_MAKAN') && (
                <button
                  type="button"
                  onClick={() => navigate('/kitchen')}
                  className="flex items-center justify-between p-3 rounded-lg border border-stone-200 hover:bg-stone-50 transition-colors text-left"
                >
                  <div className="flex items-center gap-3">
                    <ChefHat className="w-4 h-4 text-amber-600" strokeWidth={1.75} />
                    <div>
                      <p className="text-sm font-medium text-stone-900">
                        Layar Dapur ({activeKitchenOrders.length} pesanan aktif)
                      </p>
                      <p className="text-xs text-stone-500">Pantau antrean masak per meja</p>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-stone-400" strokeWidth={1.75} />
                </button>
              )}

              <button
                type="button"
                data-testid="dashboard-quick-expenses"
                onClick={() => navigate('/expenses')}
                className="flex items-center justify-between p-3 rounded-lg border border-stone-200 hover:bg-stone-50 transition-colors text-left"
              >
                <div className="flex items-center gap-3">
                  <Receipt className="w-4 h-4 text-emerald-700" strokeWidth={1.75} />
                  <div>
                    <p className="text-sm font-medium text-stone-900">Biaya Operasional</p>
                    <p className="text-xs text-stone-500">
                      Catat listrik, air, Wi-Fi, gaji pegawai &amp; pengeluaran rutin
                    </p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-stone-400" strokeWidth={1.75} />
              </button>

              <button
                type="button"
                data-testid="dashboard-quick-transactions"
                onClick={() => navigate('/transactions')}
                className="flex items-center justify-between p-3 rounded-lg border border-stone-200 hover:bg-stone-50 transition-colors text-left"
              >
                <div className="flex items-center gap-3">
                  <History className="w-4 h-4 text-stone-700" strokeWidth={1.75} />
                  <div>
                    <p className="text-sm font-medium text-stone-900">Riwayat Transaksi &amp; Nota</p>
                    <p className="text-xs text-stone-500">
                      Cek nota lama, cetak ulang struk, atau bagikan bukti PDF ke WA
                    </p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-stone-400" strokeWidth={1.75} />
              </button>

              <button
                type="button"
                data-testid="dashboard-quick-tax"
                onClick={() => navigate('/tax')}
                className="flex items-center justify-between p-3 rounded-lg border border-stone-200 hover:bg-stone-50 transition-colors text-left"
              >
                <div className="flex items-center gap-3">
                  <Calculator className="w-4 h-4 text-stone-700" strokeWidth={1.75} />
                  <div>
                    <p className="text-sm font-medium text-stone-900">Rekap Pajak PPh Final 0,5%</p>
                    <p className="text-xs text-stone-500">
                      Pantau batas omzet bebas pajak Rp500 juta &amp; estimasi setor DJP
                    </p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-stone-400" strokeWidth={1.75} />
              </button>
            </div>
          </div>
        </section>

        {/* Proactive Low-Stock Monitoring & Quick Restock Widget (only for stock-bearing verticals) */}
        {![
          'KOST_KONTRAKAN',
          'RENTAL_KENDARAAN',
          'HOMESTAY_VILLA',
          'SEWA_GARASI',
          'FREELANCE',
          'BIMBEL_KURSUS_GYM',
        ].includes(activeWorkspace.tenant.vertical) && <LowStockAlertWidget />}

        {/* Zero-AI-Token Shopping Note (BASIC) or PO Generator (PRO) across all stock-bearing retail & F&B verticals */}
        {[
          'WARUNG_SEMBAKO',
          'TOKO_RETAIL',
          'TOKO_BUAH_SAYUR',
          'TOKO_FROZEN_FOOD',
          'TOKO_DUPA_SEMBAHYANG',
          'TOKO_BANGUNAN',
          'TOKO_FASHION',
          'KEDAI_MAKAN',
          'RESTORAN',
          'BAKERY_CATERING',
          'PET_SHOP',
        ].includes(activeWorkspace.tenant.vertical) && <StockForecastingPanel compact />}

        {/* Recent Orders Table */}
        <section className="bg-white border border-stone-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-stone-200 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-stone-900">
                {activeWorkspace.tenant.vertical === 'KOST_KONTRAKAN'
                  ? 'Riwayat Pembayaran Terbaru'
                  : 'Transaksi Terbaru'}
              </h2>
              <p className="text-xs text-stone-500">
                {activeWorkspace.tenant.vertical === 'KOST_KONTRAKAN'
                  ? 'Setiap pembayaran sewa yang lunas otomatis tercatat di laporan keuangan usaha'
                  : 'Setiap transaksi lunas otomatis masuk ke laporan keuangan'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/transactions')}
              className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1 whitespace-nowrap"
            >
              <span>Riwayat Lengkap</span>
              <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>
          </div>

          {activeWorkspace.orders.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <p className="text-sm text-stone-600">
                {activeWorkspace.tenant.vertical === 'KOST_KONTRAKAN'
                  ? 'Belum ada nota transaksi tambahan tercatat pada periode ini. Pembayaran kamar dikelola di menu Kamar & Tagihan Kost.'
                  : 'Belum ada transaksi tercatat pada periode ini.'}
              </p>
              <button
                type="button"
                onClick={() =>
                  navigate(
                    activeWorkspace.tenant.vertical === 'KOST_KONTRAKAN'
                      ? '/kost'
                      : activeWorkspace.tenant.vertical === 'PETERNAKAN_PERTANIAN'
                      ? '/agro'
                      : !activeVerticalMeta.supportsPos
                      ? '/operations'
                      : '/pos'
                  )
                }
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
              >
                {activeWorkspace.tenant.vertical === 'KOST_KONTRAKAN'
                  ? 'Buka Kamar & Tagihan Kost'
                  : activeWorkspace.tenant.vertical === 'PETERNAKAN_PERTANIAN'
                  ? 'Buka Siklus Ternak & Panen'
                  : !activeVerticalMeta.supportsPos
                  ? `Buka ${activeVerticalMeta.dedicatedMenuLabel || 'Operasional Usaha'}`
                  : 'Catat Transaksi Pertama'}
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-stone-200 bg-stone-50 text-xs font-medium text-stone-500">
                    <th className="py-3 px-6">No. Nota</th>
                    <th className="py-3 px-4">Pelanggan</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Total</th>
                    <th className="py-3 px-4 text-right">Modal Barang</th>
                    <th className="py-3 px-6 text-right">Struk</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 text-sm">
                  {activeWorkspace.orders.slice(0, 8).map((order) => (
                    <tr key={order.id} className="hover:bg-stone-50/80 transition-colors">
                      <td className="py-3 px-6 font-mono text-xs text-stone-900 whitespace-nowrap">
                        {order.orderNumber}
                      </td>
                      <td className="py-3 px-4">
                        <p className="text-sm font-medium text-stone-900">{order.customerName}</p>
                        <p className="text-xs text-stone-500">
                          {order.orderSource === 'QR_SELF_ORDER'
                            ? `Pesan QR · Meja ${order.tableNumber || '-'}`
                            : order.orderSource === 'FREELANCE_INVOICE'
                            ? 'Tagihan Jasa'
                            : 'Kasir'}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        <span
                          className={
                            order.paymentStatus === 'PAID'
                              ? 'text-emerald-700 font-medium'
                              : 'text-amber-700 font-medium'
                          }
                        >
                          {order.paymentStatus === 'PAID' ? 'Lunas' : 'Menunggu Bayar'}
                        </span>
                        <span className="text-stone-400 mx-1.5">·</span>
                        <span className="text-stone-600">{order.kitchenStatus}</span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-medium tabular-nums text-stone-900 whitespace-nowrap">
                        {formatRupiah(order.grandTotal)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-stone-500 whitespace-nowrap">
                        {formatRupiah(order.totalCogs)}
                      </td>
                      <td className="py-3 px-6 text-right">
                        {hasThermalReceipt ? (
                          <button
                            type="button"
                            onClick={() => setReceiptOrder(order)}
                            aria-label={`Lihat Struk ${order.orderNumber}`}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-stone-700 border border-stone-200 hover:bg-stone-100 rounded-md transition-colors whitespace-nowrap"
                          >
                            <Printer className="w-3.5 h-3.5" strokeWidth={1.75} />
                            <span>Struk</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => navigate('/transactions')}
                            className="text-xs font-medium text-emerald-700 hover:underline whitespace-nowrap"
                          >
                            Detail
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {receiptOrder && (
        <ThermalReceiptModal
          order={receiptOrder}
          tenant={activeWorkspace.tenant}
          onClose={() => setReceiptOrder(null)}
          onPrinted={() => markReceiptPrinted(activeWorkspace.tenant.id, receiptOrder.id)}
        />
      )}

      <DailyClosingModal
        open={closingModalOpen}
        onClose={() => setClosingModalOpen(false)}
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
          setPdfDownloadNotice(
            `Order ${salesChannel} (${created.orderNumber}) tercatat. Stok terpotong & jurnal pembukuan masuk otomatis.`
          );
          window.setTimeout(() => setPdfDownloadNotice(null), 5000);
        }}
      />

      <OwnerWaReminderModal
        open={waReminderModalOpen}
        onClose={() => setWaReminderModalOpen(false)}
        contextLabel="ringkasan usaha & transaksi"
        onSaved={(num) => {
          setPdfDownloadNotice(
            `Nomor WhatsApp Pemilik (${num}) tersimpan. Tombol kirim WhatsApp kini aktif.`
          );
          window.setTimeout(() => setPdfDownloadNotice(null), 5000);
        }}
      />
    </AppShell>
  );
}
