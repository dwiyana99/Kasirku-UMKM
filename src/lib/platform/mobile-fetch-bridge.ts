/**
 * Android / Capacitor Mobile API Bridge
 *
 * Di build web biasa (Vercel / browser), `VITE_API_BASE_URL` kosong sehingga semua
 * panggilan `/api/...` tetap menuju origin yang sama.
 * Di build Android Play Store (Capacitor), bundle UI berjalan lokal dari `dist/`
 * (`https://localhost`) dan panggilan `/api/...` otomatis diarahkan ke URL server
 * backend (mis. `https://kasirakun.vercel.app`).
 */

export function normalizeMobileApiBaseUrl(rawBaseUrl?: string | null): string {
  const trimmed = (rawBaseUrl ?? '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return '';
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export function resolveMobileApiUrl(inputUrl: string, rawBaseUrl?: string | null): string {
  const baseUrl = normalizeMobileApiBaseUrl(rawBaseUrl);
  if (!baseUrl) return inputUrl;
  if (inputUrl === '/api' || inputUrl.startsWith('/api/')) {
    return `${baseUrl}${inputUrl}`;
  }
  return inputUrl;
}

export function getConfiguredMobileApiBaseUrl(rawBaseUrl?: string | null): string {
  return normalizeMobileApiBaseUrl(
    rawBaseUrl ??
      (typeof import.meta !== 'undefined' && import.meta.env
        ? (import.meta.env.VITE_API_BASE_URL as string | undefined)
        : undefined),
  );
}

export function resolveMobileRealtimeUrl(pathAndQuery: string, rawBaseUrl?: string | null): string {
  const configured = getConfiguredMobileApiBaseUrl(rawBaseUrl);
  return resolveMobileApiUrl(pathAndQuery, configured);
}

const BRIDGE_FLAG = '__kasirakunMobileFetchBridgeInstalled';

export function installMobileApiFetchBridge(rawBaseUrl?: string | null): boolean {
  if (typeof window === 'undefined' || typeof window.fetch !== 'function') {
    return false;
  }

  const configuredBase = getConfiguredMobileApiBaseUrl(rawBaseUrl);

  if (!configuredBase) {
    return false;
  }

  const globalObj = window as unknown as Record<string, unknown>;
  if (globalObj[BRIDGE_FLAG]) {
    return true;
  }

  const originalFetch = window.fetch.bind(window);

  window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    if (typeof input === 'string') {
      const resolved = resolveMobileApiUrl(input, configuredBase);
      if (resolved !== input) {
        return originalFetch(resolved, {
          ...init,
          credentials: init?.credentials ?? 'include',
        });
      }
      return originalFetch(input, init);
    }

    if (input instanceof URL) {
      const href = input.toString();
      if (href.startsWith(window.location.origin + '/api/')) {
        const path = href.slice(window.location.origin.length);
        const resolved = resolveMobileApiUrl(path, configuredBase);
        return originalFetch(resolved, {
          ...init,
          credentials: init?.credentials ?? 'include',
        });
      }
      return originalFetch(input, init);
    }

    if (typeof Request !== 'undefined' && input instanceof Request) {
      const reqUrl = input.url;
      if (reqUrl.startsWith(window.location.origin + '/api/')) {
        const path = reqUrl.slice(window.location.origin.length);
        const resolved = resolveMobileApiUrl(path, configuredBase);
        const cloned = new Request(resolved, input);
        return originalFetch(cloned, {
          ...init,
          credentials: init?.credentials ?? 'include',
        });
      }
      return originalFetch(input, init);
    }

    return originalFetch(input, init);
  };

  globalObj[BRIDGE_FLAG] = true;
  return true;
}

export const NATIVE_OAUTH_SCHEME = 'id.kasirakun.umkm';
export const NATIVE_OAUTH_HOST = 'oauth-callback';

interface CapacitorPluginHandle {
  remove?: () => Promise<void> | void;
}

interface CapacitorLike {
  isNativePlatform?: () => boolean;
  Plugins?: {
    App?: {
      addListener?: (
        eventName: 'appUrlOpen',
        listenerFunc: (event: { url?: string }) => void,
      ) => Promise<CapacitorPluginHandle> | CapacitorPluginHandle;
      getLaunchUrl?: () => Promise<{ url?: string } | undefined>;
    };
    Browser?: {
      open?: (options: { url: string; presentationStyle?: 'fullscreen' | 'popover' }) => Promise<void>;
      close?: () => Promise<void>;
      addListener?: (
        eventName: 'browserFinished',
        listenerFunc: () => void,
      ) => Promise<CapacitorPluginHandle> | CapacitorPluginHandle;
    };
  };
}

function getCapacitorGlobal(): CapacitorLike | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as unknown as { Capacitor?: CapacitorLike }).Capacitor;
  return cap && typeof cap === 'object' ? cap : null;
}

/**
 * Detects whether the app is currently running inside the native Capacitor Android/iOS shell
 * rather than a regular desktop/mobile browser or Vercel web app.
 */
export function isNativeCapacitorPlatform(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = getCapacitorGlobal();
  if (typeof cap?.isNativePlatform === 'function') {
    try {
      if (cap.isNativePlatform()) return true;
    } catch {
      // fall through to origin heuristic
    }
  }
  const proto = window.location.protocol;
  if (proto === 'capacitor:' || proto === 'ionic:') {
    return true;
  }
  if (
    proto === 'https:' &&
    window.location.hostname === 'localhost' &&
    Boolean(getConfiguredMobileApiBaseUrl())
  ) {
    return true;
  }
  return false;
}

export function buildNativeOAuthCallbackUrl(rawBaseUrl?: string | null): string {
  const baseUrl = getConfiguredMobileApiBaseUrl(rawBaseUrl);
  if (!baseUrl) return '';
  return `${baseUrl}/api/auth/oauth-popup-done?native=1`;
}

export function buildNativeGoogleStartUrl(rawBaseUrl?: string | null): string {
  const baseUrl = getConfiguredMobileApiBaseUrl(rawBaseUrl);
  if (!baseUrl) return '';
  return `${baseUrl}/api/auth/native-google-start`;
}

export function extractOAuthHandoffFromDeepLink(rawUrl: string): {
  matched: boolean;
  handoffCode?: string;
  error?: string;
} {
  if (!rawUrl || typeof rawUrl !== 'string') return { matched: false };
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== `${NATIVE_OAUTH_SCHEME}:`) {
      return { matched: false };
    }
    const host = (parsed.hostname || parsed.host || parsed.pathname.replace(/^\/+/, '')).toLowerCase();
    if (host !== NATIVE_OAUTH_HOST) {
      return { matched: false };
    }
    const handoffCode = parsed.searchParams.get('handoffCode')?.trim() || undefined;
    const error = parsed.searchParams.get('error')?.trim() || undefined;
    return {
      matched: true,
      ...(handoffCode ? { handoffCode } : {}),
      ...(error ? { error } : {}),
    };
  } catch {
    return { matched: false };
  }
}

export async function openNativeExternalUrl(
  url: string,
): Promise<'browser_plugin' | 'window_open' | 'failed'> {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return 'failed';
    }
  } catch {
    return 'failed';
  }

  const cap = getCapacitorGlobal();
  const browserOpen = cap?.Plugins?.Browser?.open;
  if (typeof browserOpen === 'function') {
    try {
      await browserOpen({ url, presentationStyle: 'popover' });
      return 'browser_plugin';
    } catch {
      // fall through to window.open
    }
  }

  if (typeof window !== 'undefined' && typeof window.open === 'function') {
    try {
      const win = window.open(url, '_system');
      if (win !== null) return 'window_open';
      const blank = window.open(url, '_blank', 'noopener,noreferrer');
      if (blank !== null) return 'window_open';
    } catch {
      // fall through
    }
  }

  return 'failed';
}

export async function closeNativeExternalBrowser(): Promise<void> {
  const cap = getCapacitorGlobal();
  const browserClose = cap?.Plugins?.Browser?.close;
  if (typeof browserClose === 'function') {
    try {
      await browserClose();
    } catch {
      // Non-fatal if browser tab was already closed by the user
    }
  }
}

export async function subscribeNativeOAuthReturn(callbacks: {
  onUrl: (url: string) => void;
  onBrowserFinished: () => void;
}): Promise<() => void> {
  const cap = getCapacitorGlobal();
  const handles: CapacitorPluginHandle[] = [];

  const appPlugin = cap?.Plugins?.App;
  if (typeof appPlugin?.addListener === 'function') {
    try {
      const handle = await appPlugin.addListener('appUrlOpen', (ev) => {
        if (ev?.url) callbacks.onUrl(ev.url);
      });
      if (handle) handles.push(handle);
    } catch {
      // ignore if App plugin unavailable
    }
  }

  if (typeof appPlugin?.getLaunchUrl === 'function') {
    try {
      const launch = await appPlugin.getLaunchUrl();
      if (launch?.url) callbacks.onUrl(launch.url);
    } catch {
      // ignore
    }
  }

  const browserPlugin = cap?.Plugins?.Browser;
  if (typeof browserPlugin?.addListener === 'function') {
    try {
      const handle = await browserPlugin.addListener('browserFinished', () => {
        callbacks.onBrowserFinished();
      });
      if (handle) handles.push(handle);
    } catch {
      // ignore if Browser plugin unavailable
    }
  }

  return () => {
    for (const h of handles) {
      try {
        void h.remove?.();
      } catch {
        // ignore cleanup errors
      }
    }
  };
}

