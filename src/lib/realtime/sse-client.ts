/**
 * KasirAkun UMKM — Client SSE (Server-Sent Events) Helper
 *
 * Works seamlessly across Web Browser, installed PWA, and Capacitor Android APK
 * by resolving `/api/...` URLs through `resolveMobileApiUrl` (`VITE_API_BASE_URL`).
 */

import { resolveMobileApiUrl } from '../platform/mobile-fetch-bridge.ts';

export function resolveRealtimeSseUrl(path: string): string {
  const rawBase =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env.VITE_API_BASE_URL as string | undefined)
      : undefined;
  return resolveMobileApiUrl(path, rawBase);
}

export function createRealtimeEventSource(path: string): EventSource | null {
  if (typeof window === 'undefined' || typeof window.EventSource === 'undefined') {
    return null;
  }
  const url = resolveRealtimeSseUrl(path);
  try {
    return new window.EventSource(url, { withCredentials: true });
  } catch {
    return new window.EventSource(url);
  }
}

export function safeParseSseJson<T>(event: MessageEvent): T | null {
  try {
    if (!event.data || typeof event.data !== 'string') return null;
    return JSON.parse(event.data) as T;
  } catch {
    return null;
  }
}
