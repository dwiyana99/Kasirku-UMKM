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
