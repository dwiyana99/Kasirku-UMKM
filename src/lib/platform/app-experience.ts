/**
 * Pure helpers separating the native Android APK/AAB experience from the web site,
 * plus 7-day demo trial status evaluation.
 *
 * Preview support: appending `?platform=android` stores a tab-local flag in
 * sessionStorage so the exact APK/AAB UX can be inspected without affecting
 * regular web visitors. `?platform=web` clears the preview flag.
 */

import { isNativeCapacitorPlatform } from './mobile-fetch-bridge.ts';

export const MOBILE_TRIAL_DURATION_DAYS = 7;
const PLATFORM_PREVIEW_STORAGE_KEY = 'kasirakun_preview_platform';
const SPLASH_SHOWN_SESSION_KEY = 'kasirakun_mobile_splash_shown_v1';

export type TrialUrgency = 'ok' | 'ending_soon' | 'expired';

export interface DemoTrialEvaluation {
  hasExpiry: boolean;
  isExpired: boolean;
  daysLeft: number;
  hoursLeft: number;
  urgency: TrialUrgency;
  expiresAtIso: string | null;
  expiresAtLabel: string | null;
  shortLabel: string;
}

const ROUTES_ALLOWED_WHEN_TRIAL_EXPIRED = new Set<string>([
  '/onboarding',
  '/billing',
  '/subscription',
  '/settings/billing',
  '/settings/plans',
  '/login',
  '/register',
  '/syarat-ketentuan',
  '/terms',
  '/kebijakan-privasi',
  '/privacy',
]);

export interface StandalonePwaEnvironment {
  matchMedia?: (query: string) => { matches: boolean };
  navigator?: { standalone?: boolean };
  documentReferrer?: string;
}

/**
 * Pure detector for an installed PWA launched from the user's home screen,
 * app drawer, or desktop dock (Chrome/Edge/Android WebAPK, iOS Safari
 * Add-to-Home-Screen, or Trusted Web Activity).
 * Returns false for regular browser tabs.
 */
export function detectStandalonePwaMode(env?: StandalonePwaEnvironment): boolean {
  const target: StandalonePwaEnvironment | null =
    env ??
    (typeof window !== 'undefined'
      ? {
          matchMedia:
            typeof window.matchMedia === 'function'
              ? (q: string) => window.matchMedia(q)
              : undefined,
          navigator: window.navigator as { standalone?: boolean },
          documentReferrer: typeof document !== 'undefined' ? document.referrer : '',
        }
      : null);

  if (!target) return false;

  try {
    if (typeof target.matchMedia === 'function') {
      if (
        target.matchMedia('(display-mode: standalone)').matches ||
        target.matchMedia('(display-mode: fullscreen)').matches ||
        target.matchMedia('(display-mode: minimal-ui)').matches
      ) {
        return true;
      }
    }
    if (target.navigator?.standalone === true) {
      return true;
    }
    if (
      typeof target.documentReferrer === 'string' &&
      target.documentReferrer.startsWith('android-app://')
    ) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export function isInstalledPwaMode(): boolean {
  return detectStandalonePwaMode();
}

export function syncPlatformPreviewFromUrl(): 'android' | 'pwa' | 'web' | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const param = params.get('platform')?.trim().toLowerCase();
    if (param === 'android' || param === 'apk') {
      window.sessionStorage.setItem(PLATFORM_PREVIEW_STORAGE_KEY, 'android');
      return 'android';
    }
    if (param === 'pwa') {
      window.sessionStorage.setItem(PLATFORM_PREVIEW_STORAGE_KEY, 'pwa');
      return 'pwa';
    }
    if (param === 'web') {
      window.sessionStorage.removeItem(PLATFORM_PREVIEW_STORAGE_KEY);
      window.sessionStorage.removeItem(SPLASH_SHOWN_SESSION_KEY);
      return 'web';
    }
    const stored = window.sessionStorage.getItem(PLATFORM_PREVIEW_STORAGE_KEY);
    if (stored === 'android' || stored === 'pwa') {
      return stored;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Returns true when running inside an installed app experience:
 * - Native Android APK / AAB (Capacitor),
 * - Installed PWA launched in standalone mode, or
 * - Explicit preview via `?platform=android` / `?platform=apk` / `?platform=pwa`.
 * Regular browser tabs return false and see the standard Web Landing Page.
 */
export function isAndroidAppMode(): boolean {
  if (isNativeCapacitorPlatform()) return true;
  if (typeof window === 'undefined') return false;
  const preview = syncPlatformPreviewFromUrl();
  if (preview === 'web') return false;
  if (preview === 'android' || preview === 'pwa') return true;
  return isInstalledPwaMode();
}

export const isInstalledAppMode = isAndroidAppMode;

export function getAppExperienceLabel(): string {
  if (isNativeCapacitorPlatform()) return 'Versi Aplikasi Android';
  const preview = syncPlatformPreviewFromUrl();
  if (preview === 'android') return 'Versi Aplikasi Android';
  return 'Versi Aplikasi';
}

export function shouldShowMobileSplash(): boolean {
  if (!isAndroidAppMode()) return false;
  if (typeof window === 'undefined') return false;
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1' || params.get('skip_splash') === '1') {
      return false;
    }
    return window.sessionStorage.getItem(SPLASH_SHOWN_SESSION_KEY) !== '1';
  } catch {
    return false;
  }
}

export function markMobileSplashShown(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(SPLASH_SHOWN_SESSION_KEY, '1');
  } catch {
    // ignore storage errors
  }
}

export function formatTrialExpiryDateIndo(isoString: string): string {
  const ms = Date.parse(isoString);
  if (!Number.isFinite(ms)) return isoString;
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(new Date(ms));
  } catch {
    return isoString.slice(0, 10);
  }
}

export function evaluateDemoTrialStatus(
  demoExpiresAt?: string | null,
  nowMs: number = Date.now(),
): DemoTrialEvaluation {
  if (!demoExpiresAt || typeof demoExpiresAt !== 'string') {
    return {
      hasExpiry: false,
      isExpired: false,
      daysLeft: 0,
      hoursLeft: 0,
      urgency: 'ok',
      expiresAtIso: null,
      expiresAtLabel: null,
      shortLabel: 'Akun Demo',
    };
  }

  const expiryMs = Date.parse(demoExpiresAt);
  if (!Number.isFinite(expiryMs)) {
    return {
      hasExpiry: false,
      isExpired: false,
      daysLeft: 0,
      hoursLeft: 0,
      urgency: 'ok',
      expiresAtIso: null,
      expiresAtLabel: null,
      shortLabel: 'Akun Demo',
    };
  }

  const remainingMs = expiryMs - nowMs;
  const expiresAtLabel = formatTrialExpiryDateIndo(demoExpiresAt);

  if (remainingMs <= 0) {
    return {
      hasExpiry: true,
      isExpired: true,
      daysLeft: 0,
      hoursLeft: 0,
      urgency: 'expired',
      expiresAtIso: demoExpiresAt,
      expiresAtLabel,
      shortLabel: 'Masa percobaan habis',
    };
  }

  const hourMs = 60 * 60 * 1000;
  const dayMs = 24 * hourMs;
  const hoursLeft = Math.max(1, Math.ceil(remainingMs / hourMs));
  const daysLeft = Math.max(1, Math.ceil(remainingMs / dayMs));
  const urgency: TrialUrgency = daysLeft <= 2 ? 'ending_soon' : 'ok';

  const shortLabel =
    remainingMs < dayMs
      ? `Sisa ${hoursLeft} jam uji coba`
      : `Sisa ${daysLeft} hari uji coba`;

  return {
    hasExpiry: true,
    isExpired: false,
    daysLeft,
    hoursLeft,
    urgency,
    expiresAtIso: demoExpiresAt,
    expiresAtLabel,
    shortLabel,
  };
}

export function isRouteAllowedWhenTrialExpired(rawRoute: string): boolean {
  const path = (rawRoute || '/').split('?')[0].replace(/\/+$/, '') || '/';
  return ROUTES_ALLOWED_WHEN_TRIAL_EXPIRED.has(path);
}

export function buildUpgradeFromTrialUrl(params?: {
  vertical?: string;
  plan?: string;
  addOns?: string[];
  waTier?: string;
  reason?: 'expired' | 'upgrade';
}): string {
  const qs = new URLSearchParams({
    mode: 'real',
    from: params?.reason === 'expired' ? 'demo_expired' : 'demo',
  });
  if (params?.vertical) qs.set('vertical', params.vertical);
  if (params?.plan) qs.set('plan', params.plan);
  if (params?.addOns && params.addOns.length > 0) {
    qs.set('addons', params.addOns.join(','));
  }
  if (params?.waTier && params?.addOns?.includes('ADDON_WA_FONNTE')) {
    qs.set('waTier', params.waTier);
  }
  return `/onboarding?${qs.toString()}`;
}
