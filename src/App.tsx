import React, { Suspense, lazy, useEffect, useLayoutEffect, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { Loader2, ShieldAlert } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { IdleTimeoutGuard } from './components/IdleTimeoutGuard';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PostLoginAppHandoffModal } from './components/auth/PostLoginAppHandoffModal';
import { SessionRevokedGuard } from './components/auth/SessionRevokedGuard';
import { AppProvider, getAuthenticatedHomeRoute, useApp } from './context/AppContext';
import { SystemFeedbackProvider } from './context/SystemFeedbackContext';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { AppShell } from './components/AppShell';
import { MobileSplashScreen } from './components/mobile/MobileSplashScreen';
import {
  isAndroidAppMode,
  shouldShowMobileSplash,
} from './lib/platform/app-experience';

// Route-level code splitting for faster initial page load without changing any workflow
const DashboardPage = lazy(() => import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const PosPage = lazy(() => import('./pages/PosPage').then((m) => ({ default: m.PosPage })));
const KitchenPage = lazy(() => import('./pages/KitchenPage').then((m) => ({ default: m.KitchenPage })));
const QrOrderPage = lazy(() => import('./pages/QrOrderPage').then((m) => ({ default: m.QrOrderPage })));
const AccountingPage = lazy(() => import('./pages/AccountingPage').then((m) => ({ default: m.AccountingPage })));
const TaxPage = lazy(() => import('./pages/TaxPage').then((m) => ({ default: m.TaxPage })));
const TaxCompliancePage = lazy(() => import('./pages/TaxCompliancePage').then((m) => ({ default: m.TaxCompliancePage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const MasterConsolePage = lazy(() => import('./pages/MasterConsolePage').then((m) => ({ default: m.MasterConsolePage })));
const OnboardingPage = lazy(() => import('./pages/OnboardingPage').then((m) => ({ default: m.OnboardingPage })));
const CatalogInventoryPage = lazy(() => import('./pages/CatalogInventoryPage').then((m) => ({ default: m.CatalogInventoryPage })));
const RestockMonitorPage = lazy(() => import('./pages/RestockMonitorPage').then((m) => ({ default: m.RestockMonitorPage })));
const SalesReturnPage = lazy(() => import('./pages/SalesReturnPage').then((m) => ({ default: m.SalesReturnPage })));
const DigitalContractsPage = lazy(() => import('./pages/DigitalContractsPage').then((m) => ({ default: m.DigitalContractsPage })));
const TablesQrPage = lazy(() => import('./pages/TablesQrPage').then((m) => ({ default: m.TablesQrPage })));
const ExpensesPage = lazy(() => import('./pages/ExpensesPage').then((m) => ({ default: m.ExpensesPage })));
const StaffManagementPage = lazy(() => import('./pages/StaffManagementPage').then((m) => ({ default: m.StaffManagementPage })));
const StaffAttendancePage = lazy(() => import('./pages/StaffAttendancePage').then((m) => ({ default: m.StaffAttendancePage })));
const StaffPayrollPage = lazy(() => import('./pages/StaffPayrollPage').then((m) => ({ default: m.StaffPayrollPage })));
const KostManagementPage = lazy(() => import('./pages/KostManagementPage').then((m) => ({ default: m.KostManagementPage })));
const AgroManagementPage = lazy(() => import('./pages/AgroManagementPage').then((m) => ({ default: m.AgroManagementPage })));
const MultiBranchInventoryPage = lazy(() => import('./pages/MultiBranchInventoryPage').then((m) => ({ default: m.MultiBranchInventoryPage })));
const StockOpnamePage = lazy(() => import('./pages/StockOpnamePage').then((m) => ({ default: m.StockOpnamePage })));
const ReportsHubPage = lazy(() => import('./pages/ReportsHubPage').then((m) => ({ default: m.ReportsHubPage })));
const PromoCrmPage = lazy(() => import('./pages/PromoCrmPage').then((m) => ({ default: m.PromoCrmPage })));
const SubscriptionPlansPage = lazy(() => import('./pages/SubscriptionPlansPage').then((m) => ({ default: m.SubscriptionPlansPage })));
const LifetimeMaintenancePage = lazy(() => import('./pages/LifetimeMaintenancePage').then((m) => ({ default: m.LifetimeMaintenancePage })));
const DemoHubPage = lazy(() => import('./pages/DemoHubPage').then((m) => ({ default: m.DemoHubPage })));
const CustomerDisplayPage = lazy(() => import('./pages/CustomerDisplayPage').then((m) => ({ default: m.CustomerDisplayPage })));
const PaymentSettingsPage = lazy(() => import('./pages/PaymentSettingsPage').then((m) => ({ default: m.PaymentSettingsPage })));
const TransactionHistoryPage = lazy(() => import('./pages/TransactionHistoryPage').then((m) => ({ default: m.TransactionHistoryPage })));
const ActivityLogPage = lazy(() => import('./pages/ActivityLogPage').then((m) => ({ default: m.ActivityLogPage })));
const NotificationsPage = lazy(() => import('./pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage })));
const VerticalOperationsPage = lazy(() => import('./pages/VerticalOperationsPage').then((m) => ({ default: m.VerticalOperationsPage })));
const PublicTenantLandingPage = lazy(() => import('./pages/PublicTenantLandingPage').then((m) => ({ default: m.PublicTenantLandingPage })));
const PublicDirectoryPage = lazy(() => import('./pages/PublicDirectoryPage').then((m) => ({ default: m.PublicDirectoryPage })));
const PublicDocumentViewerPage = lazy(() => import('./pages/PublicDocumentViewerPage').then((m) => ({ default: m.PublicDocumentViewerPage })));
const TenantLandingEditorPage = lazy(() => import('./pages/TenantLandingEditorPage').then((m) => ({ default: m.TenantLandingEditorPage })));
const LegalDocumentPage = lazy(() => import('./pages/LegalDocumentPage').then((m) => ({ default: m.LegalDocumentPage })));
const MobileAppLoginScreen = lazy(() =>
  import('./components/mobile/MobileAppLoginScreen').then((m) => ({
    default: m.MobileAppLoginScreen,
  })),
);
const MobileDemoFlowScreen = lazy(() =>
  import('./components/mobile/MobileDemoFlowScreen').then((m) => ({
    default: m.MobileDemoFlowScreen,
  })),
);

function RouteLoadingFallback() {
  return (
    <div className="min-h-screen bg-[#FAFAF9] flex items-center justify-center p-6">
      <div className="flex items-center gap-2.5 rounded-xl border border-stone-200 bg-white px-4 py-3 text-xs font-semibold text-stone-700">
        <Loader2 className="h-4 w-4 animate-spin text-emerald-600" strokeWidth={1.75} />
        <span>Memuat halaman...</span>
      </div>
    </div>
  );
}

function MagicDemoAccessView({ magicToken }: { magicToken: string }) {
  const { enterMagicDemo, navigate } = useApp();
  const [status, setStatus] = useState<'loading' | 'error'>('loading');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let active = true;
    enterMagicDemo(magicToken).then((res) => {
      if (!active) return;
      if (!res.ok) {
        setStatus('error');
        setErrorMsg(res.error || 'Tautan demo tidak valid atau sudah kedaluwarsa.');
      }
    });
    return () => {
      active = false;
    };
  }, [magicToken, enterMagicDemo]);

  return (
    <div className="min-h-screen bg-[#FAFAF9] flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-white border border-stone-200 rounded-2xl p-8 text-center space-y-4">
        {status === 'loading' ? (
          <>
            <Loader2 className="w-8 h-8 text-emerald-600 animate-spin mx-auto" />
            <h1 className="text-lg font-bold text-stone-900">Membuka Workspace Demo Khusus...</h1>
            <p className="text-xs text-stone-500">
              Memverifikasi tautan demo terisolasi dan menyiapkan data usaha Anda.
            </p>
          </>
        ) : (
          <>
            <ShieldAlert className="w-8 h-8 text-rose-600 mx-auto" />
            <h1 className="text-lg font-bold text-stone-900">Tautan Demo Tidak Dapat Dibuka</h1>
            <p className="text-xs text-stone-600">{errorMsg}</p>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
            >
              Kembali ke Beranda
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function AppHandoffReceiverView() {
  const { completeServerAuthPayload, navigate } = useApp();
  const [status, setStatus] = useState<'loading' | 'error'>('loading');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let active = true;
    const params =
      typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
    const token = (params.get('token') || '').trim();
    if (!token) {
      setStatus('error');
      setErrorMsg('Kode serah-terima sesi tidak ditemukan. Silakan masuk melalui halaman Login.');
      return;
    }

    fetch('/api/auth/handoff/exchange', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token,
        deviceLabel: typeof navigator !== 'undefined' ? navigator.userAgent : 'Aplikasi',
      }),
    })
      .then(async (res) => {
        const data = await res.json();
        if (!active) return;
        if (!res.ok || (!data?.authenticated && !data?.ok)) {
          setStatus('error');
          setErrorMsg(
            data?.error || 'Sesi tidak dapat dipindahkan atau tautan sudah kedaluwarsa. Silakan login kembali.',
          );
          return;
        }
        const applied = completeServerAuthPayload(data, { suppressAppHandoffPrompt: true });
        if (!applied.ok) {
          setStatus('error');
          setErrorMsg(applied.error || 'Gagal mengunci akun pada aplikasi ini.');
          return;
        }
        const target = applied.defaultRoute || '/dashboard';
        if (typeof window !== 'undefined') {
          window.history.replaceState({}, '', target);
        }
        navigate(target);
      })
      .catch(() => {
        if (!active) return;
        setStatus('error');
        setErrorMsg('Gagal menghubungi server untuk memindahkan sesi login Anda.');
      });

    return () => {
      active = false;
    };
  }, [completeServerAuthPayload, navigate]);

  return (
    <div
      data-testid="app-handoff-receiver"
      className="min-h-screen bg-[#FAFAF9] flex items-center justify-center p-6"
    >
      <div className="max-w-md w-full bg-white border border-stone-200 rounded-2xl p-8 text-center space-y-4">
        {status === 'loading' ? (
          <>
            <Loader2 className="w-8 h-8 text-emerald-600 animate-spin mx-auto" />
            <h1 className="text-lg font-bold text-stone-900">Mengunci Akun Anda di Aplikasi...</h1>
            <p className="text-xs text-stone-500">
              Memindahkan sesi login dari browser web secara aman tanpa perlu login ulang.
            </p>
          </>
        ) : (
          <>
            <ShieldAlert className="w-8 h-8 text-rose-600 mx-auto" />
            <h1 className="text-lg font-bold text-stone-900">Pemindahan Sesi Gagal</h1>
            <p className="text-xs text-stone-600 leading-relaxed">{errorMsg}</p>
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
            >
              Ke Halaman Login
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function AuthenticatedLoginRedirect({ targetRoute }: { targetRoute: string }) {
  const { navigate } = useApp();

  useLayoutEffect(() => {
    if (typeof window !== 'undefined' && window.location.pathname !== targetRoute) {
      window.history.replaceState({}, '', targetRoute);
    }
    navigate(targetRoute);
  }, [navigate, targetRoute]);

  return null;
}

function AppRouter() {
  const { route, session } = useApp();
  const isAndroidMode = isAndroidAppMode();
  const [customHostSlug, setCustomHostSlug] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const host = window.location.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.endsWith('.run.app') ||
      host.endsWith('.vercel.app') ||
      host.endsWith('.ai.studio') ||
      host.endsWith('.googleusercontent.com')
    ) {
      return;
    }
    let active = true;
    fetch('/api/public/resolve-host')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { matched?: boolean; slug?: string | null } | null) => {
        if (active && data?.matched && data.slug) {
          setCustomHostSlug(data.slug);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Mode 1: Real-time Customer Facing Display: /customer-display/:branchId
  const customerDisplayMatch = route.match(/^\/customer-display\/([^/]+)\/?$/);
  if (customerDisplayMatch) {
    return <CustomerDisplayPage branchId={decodeURIComponent(customerDisplayMatch[1])} />;
  }

  // Mode 2: Customer QR Table Order Status Callback
  const qrStatusFullMatch = route.match(/^\/order\/([^/]+)\/([^/]+)\/status\/([^/]+)\/?$/);
  if (qrStatusFullMatch) {
    return (
      <QrOrderPage
        tenantSlug={decodeURIComponent(qrStatusFullMatch[1])}
        qrToken={decodeURIComponent(qrStatusFullMatch[2])}
        initialStatusOrderId={decodeURIComponent(qrStatusFullMatch[3])}
      />
    );
  }
  const qrStatusShortMatch = route.match(/^\/order\/([^/]+)\/status\/([^/]+)\/?$/);
  if (qrStatusShortMatch) {
    return (
      <QrOrderPage
        tenantSlug={decodeURIComponent(qrStatusShortMatch[1])}
        qrToken={decodeURIComponent(qrStatusShortMatch[1])}
        initialStatusOrderId={decodeURIComponent(qrStatusShortMatch[2])}
      />
    );
  }

  // Dynamic Customer QR Table Self-Order Route: /order/:tenantSlug/:qrToken
  const qrMatch = route.match(/^\/order\/([^/]+)\/([^/]+)\/?$/);
  if (qrMatch) {
    return (
      <QrOrderPage
        tenantSlug={decodeURIComponent(qrMatch[1])}
        qrToken={decodeURIComponent(qrMatch[2])}
      />
    );
  }

  // Dynamic Public UMKM Landing Page Route: /toko/:slug (Subpath now, subdomain-ready)
  const tokoMatch = route.match(/^\/toko\/([^/]+)\/?$/);
  if (tokoMatch) {
    return <PublicTenantLandingPage slug={decodeURIComponent(tokoMatch[1])} />;
  }

  // Dynamic Public Read-Only Document Portal for Zero-API WhatsApp Links: /dokumen/:token
  const publicDocMatch = route.match(/^\/dokumen\/([^/]+)\/?$/);
  if (publicDocMatch) {
    return <PublicDocumentViewerPage token={decodeURIComponent(publicDocMatch[1])} />;
  }

  // Dynamic Magic Demo Access Route: /demo-access/:token
  const demoAccessMatch = route.match(/^\/demo-access\/([^/]+)\/?$/);
  if (demoAccessMatch) {
    return <MagicDemoAccessView magicToken={decodeURIComponent(demoAccessMatch[1])} />;
  }

  // Separated specialized UMKM sub-routes (/kost/:section, /agro/:section, /operations/:section)
  const kostSectionMatch = route.match(/^\/kost(?:\/([^/]+))?\/?$/);
  if (kostSectionMatch) {
    const sec = (kostSectionMatch[1] || 'rooms') as 'rooms' | 'tenants' | 'billing' | 'reminders';
    return <KostManagementPage section={sec} />;
  }

  const agroSectionMatch = route.match(/^\/agro(?:\/([^/]+))?\/?$/);
  if (agroSectionMatch) {
    const sec = (agroSectionMatch[1] || 'batches') as 'batches' | 'usage' | 'harvest';
    return <AgroManagementPage section={sec} />;
  }

  const opsSectionMatch = route.match(/^\/operations(?:\/([^/]+))?\/?$/);
  if (opsSectionMatch) {
    const sec = opsSectionMatch[1] || undefined;
    return (
      <AppShell
        title="Operasional Usaha"
        subtitle="Kelola menu harian secara terpisah dan rapi sesuai fungsi"
      >
        <VerticalOperationsPage section={sec} />
      </AppShell>
    );
  }

  switch (route) {
    case '/':
      if (customHostSlug) {
        return <PublicTenantLandingPage slug={customHostSlug} />;
      }
      if (isAndroidMode) {
        if (session.role !== 'GUEST') {
          return <AuthenticatedLoginRedirect targetRoute={getAuthenticatedHomeRoute(session)} />;
        }
        return <MobileAppLoginScreen initialMode="LOGIN" />;
      }
      return <LandingPage />;
    case '/jelajah':
    case '/direktori':
      return <PublicDirectoryPage />;
    case '/syarat-ketentuan':
    case '/terms':
      return <LegalDocumentPage mode="TERMS" />;
    case '/kebijakan-privasi':
    case '/privacy':
      return <LegalDocumentPage mode="PRIVACY" />;
    case '/demo':
      return isAndroidMode ? <MobileDemoFlowScreen /> : <DemoHubPage />;
    case '/app-handoff':
      return <AppHandoffReceiverView />;
    case '/login':
    case '/master/login':
      if (session.role !== 'GUEST') {
        return <AuthenticatedLoginRedirect targetRoute={getAuthenticatedHomeRoute(session)} />;
      }
      return isAndroidMode ? (
        <MobileAppLoginScreen initialMode="LOGIN" />
      ) : (
        <LoginPage initialMode="LOGIN" />
      );
    case '/register':
      if (session.role !== 'GUEST') {
        return <AuthenticatedLoginRedirect targetRoute={getAuthenticatedHomeRoute(session)} />;
      }
      return isAndroidMode ? (
        <MobileAppLoginScreen initialMode="REGISTER" />
      ) : (
        <LoginPage initialMode="REGISTER" />
      );
    case '/master':
    case '/master-admin':
      return <MasterConsolePage />;
    case '/onboarding':
      return <OnboardingPage />;
    case '/dashboard':
      return <DashboardPage />;
    case '/notifications':
      return <NotificationsPage />;
    case '/pos':
      return <PosPage />;
    case '/transactions':
      return <TransactionHistoryPage />;
    case '/returns':
      return <SalesReturnPage />;
    case '/contracts':
      return <DigitalContractsPage />;
    case '/catalog':
    case '/catalog/products':
      return <CatalogInventoryPage activeSection="PRODUCTS" />;
    case '/catalog/taxonomy':
      return <CatalogInventoryPage activeSection="CATEGORIES" />;
    case '/catalog/raw-materials':
      return <CatalogInventoryPage activeSection="STOCK_RAW" />;
    case '/catalog/recipes':
      return <CatalogInventoryPage activeSection="BOM_RECIPES" />;
    case '/inventory/restock-monitor':
      return <RestockMonitorPage />;
    case '/purchasing/restock':
      return <CatalogInventoryPage activeSection="RESTOCK_FAST" />;
    case '/tables':
      return <TablesQrPage />;
    case '/kitchen':
      return <KitchenPage />;
    case '/kost':
      return <KostManagementPage />;
    case '/agro':
      return <AgroManagementPage />;
    case '/operations':
      return (
        <AppShell
          title="Operasional Usaha"
          subtitle="Kelola antrean, kontrak, jadwal booking, produksi & kirim WhatsApp langsung"
        >
          <VerticalOperationsPage />
        </AppShell>
      );
    case '/branches':
    case '/branches/matrix':
      return <MultiBranchInventoryPage activeSection="MATRIX" />;
    case '/branches/transfers':
      return <MultiBranchInventoryPage activeSection="TRANSFERS" />;
    case '/purchasing':
    case '/procurement':
    case '/purchasing/po':
      return <MultiBranchInventoryPage activeSection="PURCHASING" />;
    case '/opname':
      return <MultiBranchInventoryPage activeSection="OPNAME" />;
    case '/stock-opname':
      return <StockOpnamePage />;
    case '/reports':
    case '/reports/sales':
      return <ReportsHubPage section="SALES" />;
    case '/reports/stock-summary':
      return <ReportsHubPage section="STOCK_SUMMARY" />;
    case '/reports/stock-movement':
      return <ReportsHubPage section="STOCK_MOVEMENT" />;
    case '/reports/fmi-smi-dmi':
      return <ReportsHubPage section="FMI_SMI_DMI" />;
    case '/reports/stock-opname':
      return <ReportsHubPage section="STOCK_OPNAME" />;
    case '/reports/finance':
      return <ReportsHubPage section="FINANCE" />;
    case '/reports/pnl':
      return (
        <AccountingPage
          initialTab="REPORTS"
          initialTier="TIER_2"
          headerTitle="Laporan Laba Rugi"
          headerSubtitle="Rincian pendapatan, HPP, biaya operasional, dan laba bersih usaha sesuai standar SAK EMKM."
        />
      );
    case '/reports/cashflow':
      return (
        <AccountingPage
          initialTab="REPORTS"
          initialTier="TIER_3"
          headerTitle="Laporan Arus Kas & Rasio"
          headerSubtitle="Pantau kas masuk, kas keluar operasional, investasi, serta rasio kesehatan keuangan usaha."
        />
      );
    case '/reports/balance-sheet':
      return (
        <AccountingPage
          initialTab="REPORTS"
          initialTier="TIER_2"
          headerTitle="Laporan Neraca Keuangan"
          headerSubtitle="Posisi aset, kewajiban, dan modal usaha yang seimbang otomatis dari jurnal pembukuan."
        />
      );
    case '/reports/journal':
      return (
        <AccountingPage
          initialTab="JOURNALS"
          headerTitle="Buku Besar & Jurnal Umum"
          headerSubtitle="Audit seluruh catatan debit-kredit otomatis dari transaksi, pembelian, dan biaya operasional."
        />
      );
    case '/promo-crm':
      return <PromoCrmPage initialTab="PROMOS" />;
    case '/crm':
      return <PromoCrmPage initialTab="CRM" />;
    case '/expenses':
      return <ExpensesPage />;
    case '/accounting':
      return <AccountingPage />;
    case '/kepatuhan-pajak':
    case '/tax/compliance':
      return <TaxCompliancePage />;
    case '/tax':
      return <TaxPage />;
    case '/billing':
    case '/subscription':
    case '/settings/billing':
    case '/settings/plans':
      return <SubscriptionPlansPage />;
    case '/lifetime-maintenance':
      return <LifetimeMaintenancePage />;
    case '/staff':
      return <StaffManagementPage />;
    case '/hr/attendance':
      return <StaffAttendancePage />;
    case '/hr/payroll':
      return <StaffPayrollPage />;
    case '/activity-log':
      return <ActivityLogPage />;
    case '/settings/landing-page':
      return <TenantLandingEditorPage />;
    case '/settings/payments':
      return (
        <AppShell
          title="Pembayaran & QRIS Dinamis"
          subtitle="Terima QRIS Dinamis cepat dengan validasi otomatis DOKU, Layar Pelanggan, dan pencairan dana H+1 ke rekening usaha"
        >
          <PaymentSettingsPage />
        </AppShell>
      );
    case '/settings':
    case '/settings/custom-fields':
      return <SettingsPage />;
    default:
      if (isAndroidMode) {
        if (session.role !== 'GUEST') {
          return <AuthenticatedLoginRedirect targetRoute={getAuthenticatedHomeRoute(session)} />;
        }
        return <MobileAppLoginScreen initialMode="LOGIN" />;
      }
      return <LandingPage />;
  }
}

export default function App() {
  const [showSplash, setShowSplash] = useState<boolean>(() => shouldShowMobileSplash());

  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <SystemFeedbackProvider>
          <AppProvider>
            {showSplash && <MobileSplashScreen onComplete={() => setShowSplash(false)} />}
            <Suspense fallback={<RouteLoadingFallback />}>
              <AppRouter />
            </Suspense>
            <IdleTimeoutGuard />
            <SessionRevokedGuard />
            <PostLoginAppHandoffModal />
            <OfflineIndicator />
          </AppProvider>
        </SystemFeedbackProvider>
      </MotionConfig>
    </ErrorBoundary>
  );
}
