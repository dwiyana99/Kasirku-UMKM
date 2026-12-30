import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  LayoutDashboard,
  ShoppingBag,
  ChefHat,
  BookOpen,
  FileCheck2,
  SlidersHorizontal,
  QrCode,
  LogOut,
  X,
  ChevronDown,
  ShieldCheck,
  Package,
  Receipt,
  Lock,
  Moon,
  RefreshCw,
  Sun,
  UserCog,
  Users,
  BedDouble,
  Sprout,
  Truck,
  CreditCard,
  Wallet,
  History,
  Activity,
  Bell,
  ClipboardList,
  RotateCcw,
  FileSignature,
  Globe,
  Menu,
  Tag,
  Wrench,
  UserCheck,
  Banknote,
  BarChart3,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AccountModal } from './AccountModal';
import { QuickPinLockOverlay } from './auth/QuickPinLockOverlay';
import { Navbar } from './Navbar';
import { PasskeySetupPromptBanner } from './PasskeySetupPromptBanner';
import { PWAInstallButton } from './PWAInstallButton';
import { DemoTrialBanner, TrialExpiredPaywall } from './mobile/DemoTrialBanner';
import { ViewportPortal } from './ui/ModalShell';
import { SharedTabIndicator } from './ui/MotionPrimitives';
import {
  MOTION_DURATION,
  MOTION_EASE_EXIT,
  MOTION_EASE_OUT,
  MOTION_SPRING,
  resolveMotionVariant,
} from '../lib/ui/motion-system';
import { usePullToRefresh } from '../lib/ui/usePullToRefresh';
import { triggerHaptic } from '../lib/platform/haptics';
import { isNativeCapacitorPlatform } from '../lib/platform/mobile-fetch-bridge';
import { detectNativeBiometricStatus } from '../lib/platform/native-biometric';
import {
  evaluateDemoTrialStatus,
  isAndroidAppMode,
  isRouteAllowedWhenTrialExpired,
} from '../lib/platform/app-experience';
import { getVerticalCapabilities } from '../lib/catalog/recipe-bom-utils';
import { evaluateStockAlerts } from '../lib/inventory/stock-monitoring';
import { computeDueReminders } from '../lib/analytics/owner-insights-engine';
import {
  buildSidebarNavGroups,
  type SidebarIconKey,
} from '../lib/navigation/sidebar-config';
import {
  buildMobileBottomNavItems,
  type QuickActionIconKey,
} from '../lib/navigation/quick-actions';
import {
  canAccessRouteWithStaffPermissions,
  getDefaultHomeRouteForSession,
} from '../lib/rbac/staff-rbac';
import { isCashierKioskFocusSession } from '../lib/messaging/whatsapp-policy';
import { VERTICAL_LABELS_MAP } from '../lib/verticals/vertical-registry';
import { normalizeSubscriptionPlanCode } from '../lib/saas/hybrid-pricing';
import type { SubscriptionPlanCode } from '../types/domain';

const VERTICAL_LABELS = VERTICAL_LABELS_MAP;

const SIDEBAR_ICON_MAP: Record<
  SidebarIconKey,
  React.ComponentType<{ className?: string; strokeWidth?: number }>
> = {
  dashboard: LayoutDashboard,
  bell: Bell,
  pos: ShoppingBag,
  history: History,
  users: Users,
  kost: BedDouble,
  agro: Sprout,
  operations: ClipboardList,
  qr: QrCode,
  kitchen: ChefHat,
  catalog: Package,
  warehouse: Truck,
  expenses: Receipt,
  accounting: BookOpen,
  tax: FileCheck2,
  payment: Wallet,
  billing: CreditCard,
  staff: Users,
  activity: Activity,
  settings: SlidersHorizontal,
  master: ShieldCheck,
  returns: RotateCcw,
  contracts: FileSignature,
  globe: Globe,
  wrench: Wrench,
  tag: Tag,
  attendance: UserCheck,
  payroll: Banknote,
  reports: BarChart3,
};

const MOBILE_BOTTOM_ICON_MAP: Record<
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

export function AppShell({
  title,
  subtitle,
  primaryAction,
  focusMode = false,
  children,
}: {
  title: string;
  subtitle?: string;
  primaryAction?: React.ReactNode;
  focusMode?: boolean;
  children: React.ReactNode;
}) {
  const {
    route,
    navigate,
    visibleWorkspaces,
    activeWorkspace,
    activeCustomer,
    switchTenant,
    session,
    logoutSession,
    hasAddOn,
    switchHybridPlan,
    updateTenantUiPreferences,
    loginWithNativeBiometric,
  } = useApp();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [openDropdowns, setOpenDropdowns] = useState<Record<string, boolean>>(() => {
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        const raw = window.sessionStorage.getItem('ka_sidebar_open_dropdowns');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') return parsed as Record<string, boolean>;
        }
      }
    } catch {
      // ignore storage errors
    }
    return {};
  });

  const desktopNavRef = useRef<HTMLElement | null>(null);
  const mobileNavRef = useRef<HTMLElement | null>(null);

  const persistSidebarScroll = useCallback((kind: 'desktop' | 'mobile', scrollTop: number) => {
    const safeTop = Math.max(0, Math.round(scrollTop));
    if (typeof window === 'undefined') return;
    (window as unknown as Record<string, number>)[`__kaSidebarScroll_${kind}`] = safeTop;
    try {
      window.sessionStorage.setItem(`ka_sidebar_scroll_${kind}`, String(safeTop));
    } catch {
      // ignore
    }
  }, []);

  const readSavedSidebarScroll = useCallback((kind: 'desktop' | 'mobile'): number => {
    if (typeof window === 'undefined') return 0;
    const mem = (window as unknown as Record<string, number>)[`__kaSidebarScroll_${kind}`];
    if (typeof mem === 'number' && Number.isFinite(mem) && mem >= 0) return mem;
    try {
      const raw = window.sessionStorage.getItem(`ka_sidebar_scroll_${kind}`);
      const parsed = raw ? Number(raw) : 0;
      return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
    } catch {
      return 0;
    }
  }, []);

  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        window.sessionStorage.setItem('ka_sidebar_open_dropdowns', JSON.stringify(openDropdowns));
      }
    } catch {
      // ignore
    }
  }, [openDropdowns]);

  // Restore desktop sidebar scroll position immediately on route mount so clicking bottom menus never jumps to top
  useLayoutEffect(() => {
    const el = desktopNavRef.current;
    if (!el) return;
    const saved = readSavedSidebarScroll('desktop');
    if (saved > 0) {
      el.scrollTop = saved;
    }
  }, [route, readSavedSidebarScroll]);

  // Restore mobile sidebar drawer scroll position when reopened (Web, PWA, APK)
  useLayoutEffect(() => {
    if (!mobileMenuOpen) return;
    const saved = readSavedSidebarScroll('mobile');
    if (saved <= 0) return;
    const apply = () => {
      if (mobileNavRef.current) {
        mobileNavRef.current.scrollTop = saved;
      }
    };
    apply();
    const raf = window.requestAnimationFrame(apply);
    return () => window.cancelAnimationFrame(raf);
  }, [mobileMenuOpen, readSavedSidebarScroll]);
  const [quickPinModalMode, setQuickPinModalMode] = useState<'LOCKED' | 'SETUP' | null>(null);
  const [nativeBioEnrolled, setNativeBioEnrolled] = useState(false);
  const prefersReduced = useReducedMotion() ?? false;
  const drawerVariant = resolveMotionVariant('drawerLeft', prefersReduced);

  const tenantDefaultDark = Boolean(activeWorkspace.tenant.settings?.nightModeDefault);
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const saved = window.localStorage.getItem('ka_theme_mode');
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
    return tenantDefaultDark;
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const saved = window.localStorage.getItem('ka_theme_mode');
    if (!saved) {
      setIsDarkMode(tenantDefaultDark);
    }
  }, [tenantDefaultDark]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.classList.toggle('dark', isDarkMode);
  }, [isDarkMode]);

  const handleToggleDarkMode = useCallback(() => {
    triggerHaptic('light');
    setIsDarkMode((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('ka_theme_mode', next ? 'dark' : 'light');
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const quickPinHash = useMemo(() => {
    if (activeWorkspace.tenant.settings?.quickLockPinHash) {
      return activeWorkspace.tenant.settings.quickLockPinHash;
    }
    if (typeof window !== 'undefined') {
      try {
        return window.localStorage.getItem(`ka_quick_pin_${activeWorkspace.tenant.id}`);
      } catch {
        return null;
      }
    }
    return null;
  }, [activeWorkspace.tenant.id, activeWorkspace.tenant.settings?.quickLockPinHash]);

  useEffect(() => {
    if (!isNativeCapacitorPlatform()) return;
    void detectNativeBiometricStatus().then((st) => setNativeBioEnrolled(st.supported && st.enrolled));
  }, []);

  const handleRequestQuickLock = useCallback(() => {
    triggerHaptic('medium');
    setQuickPinModalMode(quickPinHash ? 'LOCKED' : 'SETUP');
  }, [quickPinHash]);

  const handlePullRefresh = useCallback(async () => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('kasirakun-pull-refresh'));
    }
    await new Promise((r) => window.setTimeout(r, 320));
  }, []);

  const { pullDistance, refreshing: isPullRefreshing } = usePullToRefresh({
    onRefresh: handlePullRefresh,
    enabled: session.role !== 'GUEST' && quickPinModalMode === null,
  });

  const vertical = activeWorkspace.tenant.vertical;
  const verticalCaps = useMemo(() => getVerticalCapabilities(vertical), [vertical]);
  const isMaster = session.role === 'MASTER_ADMIN';
  const isDemoWorkspace = activeWorkspace.tenant.accountScope === 'DEMO';
  const isSimulationWorkspace = activeWorkspace.tenant.accountScope === 'SIMULATION';
  const isAndroidMode = isAndroidAppMode();
  const currentPlan: SubscriptionPlanCode = normalizeSubscriptionPlanCode(
    activeWorkspace.tenant.subscriptionPlan
  );
  const demoTrialStatus = useMemo(
    () =>
      isDemoWorkspace && !isMaster
        ? evaluateDemoTrialStatus(activeCustomer?.demoExpiresAt)
        : evaluateDemoTrialStatus(null),
    [activeCustomer?.demoExpiresAt, isDemoWorkspace, isMaster],
  );
  const isTrialBlockedHere =
    isDemoWorkspace &&
    !isMaster &&
    demoTrialStatus.isExpired &&
    !isRouteAllowedWhenTrialExpired(route);

  const notifBadgeCount = useMemo(() => {
    const stockCount = evaluateStockAlerts(activeWorkspace.products).counts.total;
    const dueCount = computeDueReminders(activeWorkspace).length;
    return stockCount + dueCount;
  }, [activeWorkspace]);

  const activeBillingCycle =
    activeCustomer?.billingCycle ?? activeWorkspace.tenant.billingCycle;

  const staffCount = (activeWorkspace.staffAccounts ?? []).length;
  const branchCount = Math.max(1, (activeWorkspace.branches ?? []).length);

  // Clean, vertical-adaptive & plan-aware sidebar navigation built via pure helper
  const navGroups = useMemo(
    () =>
      buildSidebarNavGroups({
        vertical,
        plan: currentPlan,
        billingCycle: activeBillingCycle,
        hasAddOn,
        session,
        notifBadgeCount,
        staffCount,
        branchCount,
      }),
    [vertical, currentPlan, activeBillingCycle, hasAddOn, session, notifBadgeCount, staffCount, branchCount]
  );

  const mobileBottomItems = useMemo(
    () =>
      buildMobileBottomNavItems({
        vertical,
        plan: currentPlan,
        hasAddOn,
        session,
      }),
    [vertical, currentPlan, hasAddOn, session]
  );

  const mobileBottomColsClass =
    mobileBottomItems.length + 1 === 2
      ? 'grid-cols-2'
      : mobileBottomItems.length + 1 === 3
        ? 'grid-cols-3'
        : mobileBottomItems.length + 1 === 4
          ? 'grid-cols-4'
          : 'grid-cols-5';

  // Strict Auth Guard: Guests cannot enter any workspace without signing in or picking demo
  if (session.role === 'GUEST') {
    return (
      <div
        data-testid="auth-required-gate"
        className="min-h-screen bg-[#FAFAF9] text-stone-900 flex items-center justify-center p-6"
      >
        <div className="max-w-md w-full bg-white border border-stone-200 rounded-xl p-8 text-center space-y-5">
          <div className="w-12 h-12 mx-auto rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700">
            <Lock className="w-6 h-6" strokeWidth={1.75} />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold text-stone-900">
              Silakan Login untuk Membuka Workspace
            </h1>
            <p className="text-sm text-stone-500 leading-relaxed">
              Demi privasi dan isolasi data setiap usaha, akses workspace UMKM maupun akun demo
              hanya tersedia setelah Anda masuk ke akun Anda.
            </p>
          </div>
          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors"
            >
              Masuk Akun Terdaftar &amp; Pelanggan
            </button>
            <button
              type="button"
              onClick={() => navigate('/demo')}
              className="w-full py-2.5 px-4 text-sm font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors"
            >
              Coba Demo Gratis (25 Bidang UMKM)
            </button>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="w-full py-2 px-4 text-xs font-medium text-stone-500 hover:text-stone-900 transition-colors"
            >
              Kembali ke Beranda
            </button>
          </div>
        </div>
      </div>
    );
  }

  const canSwitchMultipleTenants = visibleWorkspaces.length > 1;
  const firstTable =
    verticalCaps.supportsQrTablesAndKitchen &&
    hasAddOn('ADDON_RESTO_QR_KDS') &&
    canAccessRouteWithStaffPermissions('/tables', session)
      ? activeWorkspace.tables[0]
      : null;
  const routeAllowedForStaff = canAccessRouteWithStaffPermissions(route, session);
  const isKioskFocus = isCashierKioskFocusSession(session, route);
  const hideDesktopSidebar = isKioskFocus || focusMode;

  const handleLogout = () => {
    void logoutSession('/login');
  };

  const isSubRouteActive = (subPath: string): boolean => {
    if (route === subPath) return true;
    if (subPath === '/catalog/products' && route === '/catalog') return true;
    if (subPath === '/kost/rooms' && route === '/kost') return true;
    if (subPath === '/agro/batches' && route === '/agro') return true;
    if (route === '/operations' && subPath.startsWith('/operations/')) {
      const opsGroup = navGroups
        .flatMap((g) => g.items)
        .find((i) => i.path === 'dd-operations');
      if (opsGroup?.children?.[0]?.path === subPath) return true;
    }
    if (subPath === '/purchasing/po' && (route === '/purchasing' || route === '/procurement')) {
      return true;
    }
    if (subPath === '/branches/matrix' && route === '/branches') return true;
    return false;
  };

  const renderSidebarNav = (kind: 'desktop' | 'mobile', onSelect?: () => void) => (
    <nav
      ref={kind === 'desktop' ? desktopNavRef : mobileNavRef}
      data-testid={kind === 'desktop' ? 'desktop-sidebar-nav' : 'mobile-sidebar-nav'}
      onScroll={(e) => persistSidebarScroll(kind, e.currentTarget.scrollTop)}
      className="flex-1 px-3 py-4 space-y-4 overflow-y-auto"
      aria-label="Navigasi Workspace"
    >
      {navGroups.map((group) => (
        <div key={group.id} data-testid={`sidebar-group-${group.id}`} className="space-y-0.5">
          <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-stone-400">
            {group.title}
          </p>
          {group.items.map((item) => {
            const Icon = SIDEBAR_ICON_MAP[item.iconKey];

            if (item.children && item.children.length > 0) {
              const hasActiveChild = item.children.some((c) => isSubRouteActive(c.path));
              const isExpanded = openDropdowns[item.path] ?? hasActiveChild;

              return (
                <div key={item.path} className="space-y-0.5">
                  <button
                    type="button"
                    data-testid={`sidebar-dropdown-${item.path}`}
                    aria-expanded={isExpanded}
                    onClick={() =>
                      setOpenDropdowns((prev) => ({
                        ...prev,
                        [item.path]: !isExpanded,
                      }))
                    }
                    className={`ka-press w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap ${
                      hasActiveChild
                        ? 'text-emerald-900 dark:text-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/60 font-semibold'
                        : 'text-stone-700 dark:text-stone-200 hover:bg-stone-100/80 dark:hover:bg-stone-800 hover:text-stone-950 dark:hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          hasActiveChild ? 'text-emerald-700 dark:text-emerald-400' : 'text-stone-400 dark:text-stone-400'
                        }`}
                        strokeWidth={1.75}
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 text-stone-400 shrink-0 transition-transform duration-200 ease-out ${
                        isExpanded ? 'rotate-180' : ''
                      }`}
                      strokeWidth={1.75}
                    />
                  </button>

                  {isExpanded && (
                    <div className="ka-accordion-enter ml-4 pl-3 border-l border-stone-200 dark:border-stone-700 space-y-0.5 py-0.5">
                      {item.children.map((sub) => {
                        const subActive = isSubRouteActive(sub.path);
                        return (
                          <button
                            key={sub.path}
                            type="button"
                            data-testid={`sidebar-sub-${sub.path.replace(/\//g, '-').slice(1)}`}
                            onClick={() => {
                              const currentNav =
                                kind === 'desktop' ? desktopNavRef.current : mobileNavRef.current;
                              if (currentNav) {
                                persistSidebarScroll(kind, currentNav.scrollTop);
                              }
                              navigate(sub.path);
                              onSelect?.();
                            }}
                            className={`ka-press w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                              subActive
                                ? 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-900 dark:text-emerald-300 font-semibold'
                                : 'text-stone-600 dark:text-stone-300 hover:bg-stone-100/80 dark:hover:bg-stone-800 hover:text-stone-950 dark:hover:text-white'
                            }`}
                          >
                            <span className="truncate">{sub.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            }

            const active =
              route === item.path ||
              (item.path === '/master-admin' && route === '/master');
            return (
              <button
                key={item.path}
                type="button"
                data-testid={`sidebar-item-${item.path.replace(/\//g, '-').slice(1)}`}
                onClick={() => {
                  const currentNav =
                    kind === 'desktop' ? desktopNavRef.current : mobileNavRef.current;
                  if (currentNav) {
                    persistSidebarScroll(kind, currentNav.scrollTop);
                  }
                  navigate(item.path);
                  onSelect?.();
                }}
                className={`ka-press relative w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'text-emerald-900 dark:text-emerald-300 font-semibold'
                    : 'text-stone-700 dark:text-stone-200 hover:bg-stone-100/80 dark:hover:bg-stone-800 hover:text-stone-950 dark:hover:text-white'
                }`}
              >
                {active && (
                  <SharedTabIndicator
                    layoutId={onSelect ? 'app-mobile-sidebar-active' : 'app-desktop-sidebar-active'}
                    className="absolute inset-0 rounded-lg bg-emerald-50 dark:bg-emerald-950/70 border border-emerald-200/70 dark:border-emerald-900/60"
                  />
                )}
                <span className="relative z-10 flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      active ? 'text-emerald-700 dark:text-emerald-400' : 'text-stone-400 dark:text-stone-400'
                    }`}
                    strokeWidth={1.75}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                  <span
                    data-testid="sidebar-notif-badge"
                    className="relative z-10 inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 text-[11px] font-mono font-bold tabular-nums rounded-md bg-rose-50 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 shrink-0"
                  >
                    {item.badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      ))}

      {firstTable && (
        <div className="pt-3 border-t border-stone-200 dark:border-stone-800 space-y-0.5">
          <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-stone-400">
            Simulasi Pelanggan
          </p>
          <button
            type="button"
            onClick={() => {
              navigate(`/order/${activeWorkspace.tenant.slug}/${firstTable.qrToken}`);
              onSelect?.();
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-100/80 dark:hover:bg-stone-800 hover:text-stone-950 dark:hover:text-white transition-colors whitespace-nowrap"
          >
            <QrCode className="w-4 h-4 text-stone-400 shrink-0" strokeWidth={1.75} />
            <span className="truncate">Menu QR Meja {firstTable.tableNumber}</span>
          </button>
        </div>
      )}
    </nav>
  );

  return (
    <div className="min-h-screen bg-[#FAFAF9] dark:bg-[#141312] text-stone-900 dark:text-stone-100 flex overflow-x-hidden">
      {/* Desktop Sidebar (Hidden in Cashier Kiosk Focus Mode or Fullscreen POS so cashier gets full POS screen) */}
      {!hideDesktopSidebar && (
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white dark:bg-[#1C1917] border-r border-stone-200 dark:border-stone-800 z-30">
        <div className="h-16 px-6 flex items-center justify-between border-b border-stone-200 dark:border-stone-800">
          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            className="text-lg font-bold tracking-tight text-stone-900 dark:text-stone-100 hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors whitespace-nowrap"
          >
            KasirAkun
          </button>
          {isSimulationWorkspace && (
            <span className="px-2 py-0.5 text-[10px] font-semibold rounded-md bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
              Simulasi
            </span>
          )}
        </div>

        {/* Isolated Active Tenant Card */}
        <div className="p-4 border-b border-stone-100 dark:border-stone-800 relative">
          <p className="text-xs text-stone-500 dark:text-stone-400 mb-1.5">
            {isMaster ? 'Usaha Sedang Diperiksa' : 'Usaha Aktif Anda'}
          </p>
          {canSwitchMultipleTenants ? (
            <>
              <button
                type="button"
                onClick={() => setSwitcherOpen((o) => !o)}
                aria-expanded={switcherOpen}
                aria-label="Ganti Usaha UMKM"
                className="ka-press w-full flex items-center justify-between gap-2 px-3 py-2.5 bg-stone-50 dark:bg-stone-800 hover:bg-stone-100 dark:hover:bg-stone-700 border border-stone-200 dark:border-stone-700 rounded-lg text-left"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                    {activeWorkspace.tenant.name}
                  </p>
                  <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
                    {VERTICAL_LABELS[activeWorkspace.tenant.vertical]} · {currentPlan}
                  </p>
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-stone-400 shrink-0 transition-transform duration-200 ease-out ${
                    switcherOpen ? 'rotate-180' : ''
                  }`}
                  strokeWidth={1.75}
                />
              </button>

              {switcherOpen && (
                <div
                  role="menu"
                  className="ka-menu-origin-t absolute left-4 right-4 top-[88px] bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-xl shadow-lg py-1.5 z-50 max-h-72 overflow-y-auto"
                >
                  {visibleWorkspaces.map((ws, idx) => {
                    const isSelected = ws.tenant.id === activeWorkspace.tenant.id;
                    return (
                      <button
                        key={ws.tenant.id}
                        type="button"
                        role="menuitem"
                        style={{ '--stagger': idx } as React.CSSProperties}
                        onClick={() => {
                          switchTenant(ws.tenant.id);
                          setSwitcherOpen(false);
                        }}
                        className={`ka-stagger ka-press w-full px-3 py-2 text-left flex items-start justify-between gap-2 ${
                          isSelected
                            ? 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-900 dark:text-emerald-300'
                            : 'hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-200'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate">{ws.tenant.name}</p>
                          <p className="text-xs text-stone-500 dark:text-stone-400">
                            {VERTICAL_LABELS[ws.tenant.vertical]} · {ws.tenant.taxEntity}
                          </p>
                        </div>
                        {isSelected && (
                          <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5">
                            Aktif
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <div className="px-3 py-2.5 bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg">
              <p className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                {activeWorkspace.tenant.name}
              </p>
              <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
                {VERTICAL_LABELS[activeWorkspace.tenant.vertical]} · Paket {currentPlan}
              </p>
            </div>
          )}
        </div>

        {/* Vertical-Adaptive Navigation */}
        {renderSidebarNav('desktop')}

        {/* Account Management & Logout Footer */}
        <div className="p-4 border-t border-stone-200 dark:border-stone-800 space-y-2">
          <PWAInstallButton compact />

          <button
            type="button"
            onClick={() => setAccountModalOpen(true)}
            className="ka-press w-full flex items-center gap-2.5 bg-stone-50 dark:bg-stone-800 hover:bg-stone-100 dark:hover:bg-stone-700 border border-stone-200 dark:border-stone-700 rounded-lg px-3 py-2 text-left"
          >
            <UserCog className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" strokeWidth={1.75} />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate">{session.fullName}</p>
              <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate">Kelola Akun · {session.email}</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => void handleLogout()}
            className="ka-press w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:hover:bg-rose-950 border border-rose-200 dark:border-rose-800 rounded-lg whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Keluar</span>
          </button>
        </div>
      </aside>
      )}

      {/* Main Content Area */}
      <div className={`flex-1 ${hideDesktopSidebar ? '' : 'lg:pl-64'} flex flex-col min-w-0`}>
        {/* Cashier Kiosk Focus Top Bar (Compact distraction-free header for cashier-only staff on /pos) */}
        {isKioskFocus && (
          <div
            data-testid="cashier-kiosk-header"
            className="bg-white dark:bg-[#1C1917] border-b border-stone-200 dark:border-stone-800 px-4 sm:px-6 h-14 flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-8 h-8 rounded-lg bg-emerald-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                KA
              </span>
              <div className="min-w-0">
                <p className="text-sm font-bold text-stone-900 dark:text-stone-100 truncate">
                  {activeWorkspace.tenant.name}
                </p>
                <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                  Kasir · {session.fullName}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {primaryAction}
              <button
                type="button"
                onClick={handleToggleDarkMode}
                aria-label={isDarkMode ? 'Mode Terang' : 'Mode Malam'}
                className="p-2 text-stone-700 dark:text-stone-200 bg-stone-50 dark:bg-stone-800 hover:bg-stone-100 dark:hover:bg-stone-700 border border-stone-200 dark:border-stone-700 rounded-lg"
              >
                {isDarkMode ? <Sun className="w-3.5 h-3.5 text-amber-400" strokeWidth={1.75} /> : <Moon className="w-3.5 h-3.5" strokeWidth={1.75} />}
              </button>
              <button
                type="button"
                onClick={handleRequestQuickLock}
                aria-label="Kunci Layar PIN"
                className="p-2 text-stone-700 dark:text-stone-200 bg-stone-50 dark:bg-stone-800 hover:bg-stone-100 dark:hover:bg-stone-700 border border-stone-200 dark:border-stone-700 rounded-lg"
              >
                <Lock className="w-3.5 h-3.5" strokeWidth={1.75} />
              </button>
              <button
                type="button"
                onClick={() => navigate('/transactions')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-stone-700 dark:text-stone-200 bg-stone-50 dark:bg-stone-800 hover:bg-stone-100 dark:hover:bg-stone-700 border border-stone-200 dark:border-stone-700 rounded-lg whitespace-nowrap"
              >
                <History className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span className="hidden sm:inline">Riwayat</span>
              </button>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-stone-700 dark:text-stone-200 bg-white dark:bg-stone-800 hover:bg-stone-100 dark:hover:bg-stone-700 border border-stone-200 dark:border-stone-700 rounded-lg whitespace-nowrap"
              >
                <Menu className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span className="hidden sm:inline">Menu</span>
              </button>
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span className="hidden sm:inline">Keluar</span>
              </button>
            </div>
          </div>
        )}
        {/* Simulation Account Banner */}
        {isSimulationWorkspace && (
          <div
            data-testid="simulation-mode-banner"
            className="bg-amber-950 text-amber-50 px-4 sm:px-6 lg:px-8 py-1.5 flex items-center justify-between gap-2 text-xs"
          >
            <span className="font-semibold text-amber-300 truncate">
              Akun Simulasi · Paket {currentPlan}
            </span>
            <span className="text-[11px] text-amber-200 shrink-0">
              Data latihan terisolasi
            </span>
          </div>
        )}

        {/* Demo Mode Top Simulator Banner */}
        {isDemoWorkspace && (
          <div
            data-testid="demo-mode-plan-banner"
            className="bg-emerald-950 text-white px-4 sm:px-6 lg:px-8 py-1.5 flex items-center justify-between gap-2 text-xs"
          >
            <span className="font-semibold text-emerald-300 whitespace-nowrap">
              Mode Demo
            </span>

            {/* Mobile compact selector */}
            <div className="flex md:hidden items-center gap-1.5 shrink-0">
              <select
                aria-label="Pilih Simulasi Paket"
                data-testid="demo-sim-plan-select-mobile"
                value={currentPlan}
                onChange={(e) => switchHybridPlan(e.target.value as SubscriptionPlanCode, [])}
                className="px-2 py-1 rounded-md text-[11px] font-semibold bg-emerald-900 text-white border border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-400"
              >
                <option value="BASIC">BASIC (49rb)</option>
                <option value="PRO">PRO (99rb)</option>
              </select>
              <button
                type="button"
                data-testid="demo-banner-subscribe-btn-mobile"
                onClick={() => {
                  const params = new URLSearchParams({
                    mode: 'real',
                    from: 'demo',
                    plan: currentPlan,
                    vertical: activeWorkspace.tenant.vertical,
                  });
                  const extras = (activeWorkspace.tenant.activeAddOns ?? []).filter(Boolean);
                  if (extras.length > 0) params.set('addons', extras.join(','));
                  navigate(`/onboarding?${params.toString()}`);
                }}
                className="ka-press px-2.5 py-1 rounded-md text-[11px] font-bold bg-amber-400 hover:bg-amber-300 text-stone-950 whitespace-nowrap"
              >
                Langganan
              </button>
            </div>

            {/* Desktop / Tablet quick switch pills (Basic & Pro only) */}
            <div className="hidden md:flex flex-wrap items-center gap-1.5">
              {(['BASIC', 'PRO'] as SubscriptionPlanCode[]).map((planCode) => {
                const isSelected = currentPlan === planCode;
                const priceShort = planCode === 'BASIC' ? '49rb' : '99rb';
                return (
                  <button
                    key={planCode}
                    type="button"
                    data-testid={`demo-sim-plan-${planCode}`}
                    onClick={() => switchHybridPlan(planCode, [])}
                    className={`ka-press px-2.5 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap ${
                      isSelected
                        ? 'bg-emerald-500 text-stone-950'
                        : 'bg-white/10 text-stone-200 hover:bg-white/20'
                    }`}
                  >
                    {planCode} ({priceShort})
                  </button>
                );
              })}
              <button
                type="button"
                data-testid="demo-banner-subscribe-btn"
                onClick={() => {
                  const params = new URLSearchParams({
                    mode: 'real',
                    from: 'demo',
                    plan: currentPlan,
                    vertical: activeWorkspace.tenant.vertical,
                  });
                  const extras = (activeWorkspace.tenant.activeAddOns ?? []).filter(Boolean);
                  if (extras.length > 0) params.set('addons', extras.join(','));
                  navigate(`/onboarding?${params.toString()}`);
                }}
                className="ml-1 px-3 py-1 rounded-md text-[11px] font-bold bg-amber-400 hover:bg-amber-300 text-stone-950 transition-colors whitespace-nowrap"
              >
                Berlangganan Akun Asli →
              </button>
            </div>
          </div>
        )}

        {/* Unified Dashboard Navbar (Replaced by compact Kiosk Bar when cashier is in Focus Mode) */}
        {!isKioskFocus && (
          <Navbar
            title={title}
            subtitle={subtitle}
            primaryAction={primaryAction}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
            onOpenAccountModal={() => setAccountModalOpen(true)}
            onLogout={handleLogout}
            isDarkMode={isDarkMode}
            onToggleDarkMode={handleToggleDarkMode}
            onRequestQuickLock={handleRequestQuickLock}
            hasQuickPin={Boolean(quickPinHash)}
          />
        )}

        {/* Pull-to-refresh subtle mobile indicator */}
        {(pullDistance > 16 || isPullRefreshing) && (
          <div
            aria-live="polite"
            className="lg:hidden flex items-center justify-center gap-2 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-400"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isPullRefreshing ? 'animate-spin' : ''}`}
              strokeWidth={2}
            />
            <span>{isPullRefreshing ? 'Memuat ulang...' : 'Lepas untuk memuat ulang'}</span>
          </div>
        )}

        <main
          className={`flex-1 p-4 sm:p-6 lg:p-8 pb-[calc(5.75rem+env(safe-area-inset-bottom))] lg:pb-8 w-full mx-auto ${
            hideDesktopSidebar ? 'max-w-[1440px]' : 'max-w-[1320px]'
          }`}
        >
          {!hideDesktopSidebar && !isTrialBlockedHere && route !== '/pos' && route !== '/kitchen' && (
            <PasskeySetupPromptBanner />
          )}
          {isDemoWorkspace && !isMaster && route !== '/pos' && demoTrialStatus.hasExpiry && !demoTrialStatus.isExpired && (
            <DemoTrialBanner
              evaluation={demoTrialStatus}
              vertical={vertical}
              plan={currentPlan}
              addOns={activeWorkspace.tenant.activeAddOns}
              waTier={activeWorkspace.tenant.settings?.waFonnteQuotaTier}
              onUpgrade={(url) => navigate(url)}
            />
          )}
          {isTrialBlockedHere ? (
            <TrialExpiredPaywall
              evaluation={demoTrialStatus}
              businessName={activeWorkspace.tenant.name}
              vertical={vertical}
              plan={currentPlan}
              addOns={activeWorkspace.tenant.activeAddOns}
              waTier={activeWorkspace.tenant.settings?.waFonnteQuotaTier}
              onBuyPlan={(url) => navigate(url)}
              onLogout={handleLogout}
            />
          ) : routeAllowedForStaff ? (
            <div key={`${activeWorkspace.tenant.id}:${route}`} className="ka-route-enter">
              {children}
            </div>
          ) : (
            <div
              data-testid="staff-permission-denied"
              className="max-w-lg mx-auto my-12 bg-white border border-stone-200 rounded-xl p-8 text-center space-y-4"
            >
              <div className="w-12 h-12 mx-auto rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700">
                <Lock className="w-6 h-6" strokeWidth={1.75} />
              </div>
              <div className="space-y-1">
                <h2 className="text-lg font-bold text-stone-900">
                  Akses Menu Dibatasi untuk Akun Pegawai
                </h2>
                <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                  Akun Anda ({session.staffRoleTitle || 'Pegawai'}) belum diberikan wewenang untuk
                  membuka halaman ini. Hubungi Pemilik Usaha jika memerlukan akses tambahan.
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate(getDefaultHomeRouteForSession(session))}
                className="inline-flex items-center justify-center px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
              >
                Kembali ke Menu Utama Saya
              </button>
            </div>
          )}
        </main>
      </div>

      {/* Consistent Mobile Bottom Thumb-Zone Bar (1-Tap Primary Actions within Natural Thumb Reach) */}
      <nav
        data-testid="mobile-bottom-nav"
        aria-label="Navigasi Utama Mobile"
        className={`lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-stone-200 dark:border-stone-800 bg-white/95 dark:bg-[#1C1917]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)] h-[calc(4rem+env(safe-area-inset-bottom))] grid ${mobileBottomColsClass}`}
      >
        {mobileBottomItems.map((item) => {
          const Icon = MOBILE_BOTTOM_ICON_MAP[item.iconKey];
          const isActive =
            route === item.path ||
            (item.path === '/catalog/products' && route.startsWith('/catalog')) ||
            (item.path === '/accounting' && route.startsWith('/accounting'));
          return (
            <button
              key={item.id}
              type="button"
              data-testid={`mobile-nav-${item.id}`}
              onClick={() => {
                triggerHaptic('light');
                navigate(item.path);
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`ka-press relative min-h-[48px] flex flex-col items-center justify-center gap-1 px-1 text-[11px] leading-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-600 ${
                isActive
                  ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                  : 'text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 font-medium'
              }`}
            >
              {isActive && (
                <SharedTabIndicator
                  layoutId="app-mobile-nav-indicator"
                  className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 rounded-b-full bg-emerald-600 dark:bg-emerald-400"
                />
              )}
              <Icon
                className={`w-5 h-5 shrink-0 ${
                  isActive
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-stone-400 dark:text-stone-500'
                }`}
                strokeWidth={isActive ? 2.1 : 1.75}
              />
              <span className="truncate max-w-full tracking-[-0.01em]">{item.shortLabel}</span>
            </button>
          );
        })}
        <button
          type="button"
          data-testid="mobile-nav-menu"
          onClick={() => {
            triggerHaptic('light');
            setMobileMenuOpen(true);
          }}
          className="ka-press min-h-[48px] flex flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium leading-tight text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-600"
        >
          <Menu className="w-5 h-5 text-stone-400 dark:text-stone-500 shrink-0" strokeWidth={1.75} />
          <span className="truncate tracking-[-0.01em]">Menu</span>
        </button>
      </nav>

      {/* Mobile Drawer (Spring slide + swipe-left-to-dismiss + faster exit) */}
      <ViewportPortal>
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div
              key="app-mobile-drawer-overlay"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{
                duration: prefersReduced ? MOTION_DURATION.reducedFade : MOTION_DURATION.micro,
                ease: MOTION_EASE_OUT,
              }}
              className={`fixed inset-0 z-[80] flex ${isKioskFocus ? '' : 'lg:hidden'}`}
            >
              <div
                className="fixed inset-0 bg-stone-900/45 backdrop-blur-[1px]"
                onClick={() => setMobileMenuOpen(false)}
              />
              <motion.div
                data-testid="mobile-sidebar-drawer"
                initial={drawerVariant.initial}
                animate={drawerVariant.animate}
                exit={{
                  ...drawerVariant.exit,
                  transition: {
                    duration: prefersReduced ? MOTION_DURATION.reducedFade : MOTION_DURATION.exit,
                    ease: MOTION_EASE_EXIT,
                  },
                }}
                transition={
                  prefersReduced
                    ? { duration: MOTION_DURATION.reducedFade, ease: MOTION_EASE_OUT }
                    : MOTION_SPRING.sheet
                }
                drag={!prefersReduced ? 'x' : false}
                dragConstraints={{ left: -280, right: 0 }}
                dragElastic={{ left: 0.25, right: 0.04 }}
                onDragEnd={(_e, info) => {
                  if (info.offset.x < -75 || info.velocity.x < -450) {
                    setMobileMenuOpen(false);
                  }
                }}
                className="relative w-72 max-w-[85vw] bg-white dark:bg-[#1C1917] text-stone-900 dark:text-stone-100 h-full flex flex-col shadow-xl border-r border-stone-200 dark:border-stone-800"
              >
                <div className="h-14 px-5 flex items-center justify-between border-b border-stone-200 dark:border-stone-800 shrink-0">
                  <span className="text-base font-bold tracking-[-0.02em] text-stone-900 dark:text-stone-100">KasirAkun</span>
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    aria-label="Tutup Menu"
                    className="ka-press min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
                  >
                    <X className="w-5 h-5" strokeWidth={1.75} />
                  </button>
                </div>
                {/* Active Business Info / Switcher inside Mobile Left Sidebar */}
                <div className="px-4 py-3 border-b border-stone-100 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/60 shrink-0">
                  <p className="text-[11px] text-stone-500 dark:text-stone-400 mb-1">
                    {isMaster ? 'Usaha Sedang Diperiksa' : 'Usaha Aktif Anda'}
                  </p>
                  {canSwitchMultipleTenants ? (
                    <select
                      aria-label="Ganti Usaha UMKM"
                      value={activeWorkspace.tenant.id}
                      onChange={(e) => {
                        switchTenant(e.target.value);
                        setMobileMenuOpen(false);
                      }}
                      className="w-full min-h-[44px] px-2.5 py-2 text-xs font-semibold text-stone-900 dark:text-stone-100 bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:border-emerald-600"
                    >
                      {visibleWorkspaces.map((ws) => (
                        <option key={ws.tenant.id} value={ws.tenant.id}>
                          {ws.tenant.name} ({VERTICAL_LABELS[ws.tenant.vertical]})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div>
                      <p className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate">
                        {activeWorkspace.tenant.name}
                      </p>
                      <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                        {VERTICAL_LABELS[activeWorkspace.tenant.vertical]} · Paket {currentPlan}
                      </p>
                    </div>
                  )}
                </div>
                {renderSidebarNav('mobile', () => setMobileMenuOpen(false))}
                <div className="p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] border-t border-stone-200 dark:border-stone-800 space-y-2 shrink-0">
                  <PWAInstallButton compact variant="secondary" />
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setAccountModalOpen(true);
                    }}
                    className="ka-press w-full min-h-[44px] flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-medium text-stone-700 dark:text-stone-200 bg-stone-50 dark:bg-stone-800 hover:bg-stone-100 dark:hover:bg-stone-700 border border-stone-200 dark:border-stone-700 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
                  >
                    <UserCog className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span className="truncate">Kelola Akun ({session.fullName})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      void handleLogout();
                    }}
                    className="ka-press w-full min-h-[44px] flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:hover:bg-rose-950 border border-rose-200 dark:border-rose-800 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600"
                  >
                    <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>Keluar</span>
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </ViewportPortal>

      {/* Account Management & Logout Modal */}
      <AccountModal open={accountModalOpen} onClose={() => setAccountModalOpen(false)} />

      {/* Quick 4-6 Digit PIN & Biometric Cashier Lock Overlay */}
      <QuickPinLockOverlay
        open={quickPinModalMode !== null}
        mode={quickPinModalMode ?? 'LOCKED'}
        tenantId={activeWorkspace.tenant.id}
        tenantName={activeWorkspace.tenant.name}
        userName={session.fullName || session.email}
        pinHash={quickPinHash}
        canUseNativeBiometric={nativeBioEnrolled}
        onUnlock={() => setQuickPinModalMode(null)}
        onSavePin={(newHash) => {
          try {
            window.localStorage.setItem(`ka_quick_pin_${activeWorkspace.tenant.id}`, newHash);
          } catch {
            // ignore
          }
          updateTenantUiPreferences({ quickLockPinHash: newHash });
          setQuickPinModalMode('LOCKED');
        }}
        onCloseSetup={() => setQuickPinModalMode(null)}
        onLogout={() => {
          setQuickPinModalMode(null);
          void handleLogout();
        }}
        onBiometricUnlock={async () => {
          const res = await loginWithNativeBiometric();
          return res.ok;
        }}
      />
    </div>
  );
}
