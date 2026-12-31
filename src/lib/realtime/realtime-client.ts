/**
 * KasirAkun UMKM — Client Zero-DB Real-Time Sync Helper (Ably Push SSE + Fallback Server SSE + BroadcastChannel + Presence Gate)
 *
 * Syncs Customer Display, Kitchen Display (KDS), QR Self-Order, and Owner/Multi-Cashier live reports
 * in real-time over the internet WITHOUT querying Neon PostgreSQL.
 * - When `ABLY_API_KEY` is configured on server and the tenant has >= N active devices (default 2),
 *   connects directly to Ably's native SSE Push stream (`https://main.realtime.ably.net/sse`)
 *   using a short-lived read-only HS256 JWT issued by `/api/realtime/presence`.
 * - When only 1 device is active for the tenant (`pausedForSingleDevice = true`), Ably sleeps
 *   (0 Ably connections, 0 Ably messages) while local same-device `BroadcastChannel` remains instant.
 * - Works across Web, PWA, Android APK, and Google Play Store AAB via `resolveMobileRealtimeUrl`.
 */

import { resolveMobileRealtimeUrl } from '../platform/mobile-fetch-bridge.ts';
import type { SseConnectionState } from './live-delta-engine.ts';
import {
  extractTenantIdFromChannel,
  realtimeOutbox,
  type FlushOutboxResult,
  type OutboxSendResult,
} from './realtime-outbox.ts';

export interface ClientRealtimeEvent<T = Record<string, unknown>> {
  id: string;
  seq?: number;
  channel: string;
  type: string;
  payload: T;
  emittedAt?: string;
}

export interface PresenceHeartbeatResponse {
  ok: boolean;
  tenantId: string;
  activeDeviceCount: number;
  ablyConfigured: boolean;
  ablyEnabledForTenant: boolean;
  minDevicesToActivate: number;
  autoActivateOnMultiDevice: boolean;
  reason:
    | 'MULTI_DEVICE_ACTIVE'
    | 'SINGLE_DEVICE_LOCAL_ONLY'
    | 'ALWAYS_ON_POLICY'
    | 'ABLY_NOT_CONFIGURED';
  ablyChannel?: string;
  ablySseUrl?: string | null;
  ablyTokenExpiresAt?: string | null;
}

const KNOWN_SSE_EVENT_TYPES = [
  'CUSTOMER_DISPLAY_UPDATE',
  'KITCHEN_TICKET_UPDATE',
  'ORDER_PAYMENT_UPDATE',
  'STOREFRONT_BOOKING_UPDATE',
  'STOREFRONT_STOCK_UPDATE',
  'WORKSPACE_LIVE_DELTA',
  'WORKSPACE_SIGNAL',
] as const;

function unwrapAblySseEnvelope<T>(rawJson: string): ClientRealtimeEvent<T> | null {
  try {
    const outer = JSON.parse(rawJson) as {
      id?: string;
      name?: string;
      data?: unknown;
      channel?: string;
      type?: string;
      payload?: T;
      emittedAt?: string;
    };
    // Case 1: Ably SSE envelope `{ id, name, data: "<serialized RealtimeBusEvent>" }`
    if (typeof outer?.data === 'string') {
      const inner = JSON.parse(outer.data) as ClientRealtimeEvent<T>;
      if (inner && inner.type) {
        return {
          ...inner,
          id: inner.id || outer.id || `ably-${Date.now()}`,
        };
      }
    }
    if (outer?.data && typeof outer.data === 'object') {
      const inner = outer.data as Partial<ClientRealtimeEvent<T>>;
      if (inner.type) {
        return {
          id: inner.id || outer.id || `ably-${Date.now()}`,
          seq: inner.seq,
          channel: inner.channel || outer.channel || '',
          type: inner.type,
          payload: (inner.payload ?? {}) as T,
          emittedAt: inner.emittedAt,
        };
      }
    }
    // Case 2: Direct KasirAkun SSE event JSON
    if (outer && outer.type) {
      return outer as ClientRealtimeEvent<T>;
    }
  } catch {
    // ignore malformed SSE chunk
  }
  return null;
}

export async function sendRealtimePresenceHeartbeat(params: {
  tenantId: string;
  tenantName?: string;
  deviceId: string;
  deviceLabel?: string;
  page?: string;
  syncMode?: string;
  ablyAttached?: boolean;
  action?: 'heartbeat' | 'leave';
  authToken?: string | null;
}): Promise<PresenceHeartbeatResponse | null> {
  if (
    !params.tenantId ||
    !params.deviceId ||
    !params.authToken ||
    typeof fetch !== 'function' ||
    (typeof navigator !== 'undefined' && navigator.onLine === false)
  ) {
    return null;
  }

  try {
    const url = resolveMobileRealtimeUrl('/api/realtime/presence');
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.authToken}`,
      },
      credentials: 'include',
      keepalive: params.action === 'leave',
      body: JSON.stringify({
        tenantId: params.tenantId,
        tenantName: params.tenantName,
        deviceId: params.deviceId,
        deviceLabel: params.deviceLabel,
        page: params.page,
        syncMode: params.syncMode,
        ablyAttached: params.ablyAttached,
        action: params.action ?? 'heartbeat',
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as PresenceHeartbeatResponse;
    return data?.ok ? data : null;
  } catch {
    return null;
  }
}

export interface PublicAblyTokenResponse {
  ok: boolean;
  ablyEnabled: boolean;
  channel: string;
  ablyChannel?: string;
  ablySseUrl: string | null;
  expiresAt?: string | null;
  ttlSeconds?: number;
}

export async function fetchPublicAblySseUrl(channel: string): Promise<PublicAblyTokenResponse | null> {
  if (
    !channel ||
    (!channel.startsWith('display:') && !channel.startsWith('order:')) ||
    typeof fetch !== 'function' ||
    (typeof navigator !== 'undefined' && navigator.onLine === false)
  ) {
    return null;
  }

  try {
    const url = resolveMobileRealtimeUrl(
      `/api/realtime/public-token?channel=${encodeURIComponent(channel)}`,
    );
    const res = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as PublicAblyTokenResponse;
    return data?.ok ? data : null;
  } catch {
    return null;
  }
}

export function subscribeRealtimeChannel<T = Record<string, unknown>>(params: {
  channel: string;
  authToken?: string | null;
  /** When provided, connects directly to Ably's native SSE push endpoint using the scoped HS256 JWT. */
  ablySseUrl?: string | null;
  /** Automatically request a read-only public Ably token for display: and order: channels (default true). */
  autoResolvePublicAbly?: boolean;
  /** When true (solo 1-device mode with Ably auto-sleep), skips opening external SSE to save quota. */
  pausedForSingleDevice?: boolean;
  onEvent: (event: ClientRealtimeEvent<T>) => void;
  onConnectionChange?: (
    status: SseConnectionState,
    meta?: { ablyEnabled?: boolean; upstashEnabled?: boolean; connectedAt?: string },
  ) => void;
}): () => void {
  if (typeof window === 'undefined' || !params.channel) {
    return () => {};
  }

  let closed = false;
  const seenIds = new Set<string>();
  const dispatch = (evt: ClientRealtimeEvent<T>) => {
    if (closed || !evt || !evt.type) return;
    if (evt.id) {
      if (seenIds.has(evt.id)) return;
      seenIds.add(evt.id);
      if (seenIds.size > 300) {
        const oldest = seenIds.values().next().value;
        if (oldest !== undefined) seenIds.delete(oldest);
      }
    }
    params.onEvent(evt);
  };

  // 1. Same-device multi-tab instant broadcast (always active, works even 100% offline or solo)
  let bc: BroadcastChannel | null = null;
  if (typeof BroadcastChannel === 'function') {
    try {
      bc = new BroadcastChannel(`kasirakun-rt-${params.channel}`);
      bc.onmessage = (msg: MessageEvent) => {
        if (msg.data && typeof msg.data === 'object') {
          dispatch(msg.data as ClientRealtimeEvent<T>);
        }
      };
    } catch {
      bc = null;
    }
  }

  // If smart 2-device gate says only 1 device is active, keep Ably/SSE asleep (0 connections used).
  if (params.pausedForSingleDevice) {
    params.onConnectionChange?.('DISCONNECTED', { ablyEnabled: Boolean(params.ablySseUrl) });
    return () => {
      closed = true;
      if (bc) {
        bc.close();
        bc = null;
      }
    };
  }

  // 2. Cross-device Push SSE stream (Ably Direct Push when `ablySseUrl` is set or resolved for public display:/order:, else fallback Server SSE)
  const isPublicAblyChannel =
    !params.ablySseUrl &&
    params.autoResolvePublicAbly !== false &&
    (params.channel.startsWith('display:') || params.channel.startsWith('order:'));

  let activeAblySseUrl: string | null = params.ablySseUrl ?? null;
  let es: EventSource | null = null;
  let retryTimer: number | null = null;
  let publicTokenRefreshTimer: number | null = null;

  const schedulePublicTokenRefresh = (ttlSeconds?: number) => {
    if (!isPublicAblyChannel || closed) return;
    if (publicTokenRefreshTimer !== null) {
      window.clearTimeout(publicTokenRefreshTimer);
      publicTokenRefreshTimer = null;
    }
    const refreshDelayMs = Math.max(120_000, Math.min(1_020_000, ((ttlSeconds ?? 1200) - 180) * 1000));
    publicTokenRefreshTimer = window.setTimeout(() => {
      publicTokenRefreshTimer = null;
      if (closed) return;
      void fetchPublicAblySseUrl(params.channel).then((tok) => {
        if (closed) return;
        if (tok?.ablyEnabled && tok.ablySseUrl) {
          activeAblySseUrl = tok.ablySseUrl;
          if (es) {
            es.close();
            es = null;
          }
          connectSse();
          schedulePublicTokenRefresh(tok.ttlSeconds);
        }
      });
    }, refreshDelayMs);
  };

  const connectSse = () => {
    if (closed) return;
    if (typeof EventSource !== 'function') {
      params.onConnectionChange?.('DISCONNECTED');
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      params.onConnectionChange?.('DISCONNECTED');
      return;
    }

    const useAblyDirect = Boolean(activeAblySseUrl);
    params.onConnectionChange?.('CONNECTING', { ablyEnabled: useAblyDirect });

    const url = useAblyDirect
      ? (activeAblySseUrl as string)
      : (() => {
          const queryParts = [`channel=${encodeURIComponent(params.channel)}`];
          if (params.authToken && params.channel.startsWith('tenant:')) {
            queryParts.push(`token=${encodeURIComponent(params.authToken)}`);
          }
          return resolveMobileRealtimeUrl(`/api/realtime/events?${queryParts.join('&')}`);
        })();

    try {
      es = new EventSource(url);
      if (useAblyDirect) {
        es.addEventListener('open', () => {
          params.onConnectionChange?.('CONNECTED', {
            ablyEnabled: true,
            connectedAt: new Date().toISOString(),
          });
        });
        es.onopen = () => {
          params.onConnectionChange?.('CONNECTED', {
            ablyEnabled: true,
            connectedAt: new Date().toISOString(),
          });
        };
        es.addEventListener('message', (raw) => {
          const unwrapped = unwrapAblySseEnvelope<T>((raw as MessageEvent).data);
          if (unwrapped) dispatch(unwrapped);
        });
        es.onmessage = (raw) => {
          const unwrapped = unwrapAblySseEnvelope<T>(raw.data);
          if (unwrapped) dispatch(unwrapped);
        };
      } else {
        es.addEventListener('connected', (raw) => {
          try {
            const info = JSON.parse((raw as MessageEvent).data) as {
              ablyEnabled?: boolean;
              upstashEnabled?: boolean;
              connectedAt?: string;
            };
            params.onConnectionChange?.('CONNECTED', {
              ablyEnabled: Boolean(info.ablyEnabled),
              upstashEnabled: Boolean(info.upstashEnabled),
              connectedAt: info.connectedAt,
            });
          } catch {
            params.onConnectionChange?.('CONNECTED');
          }
        });
        es.onopen = () => {
          params.onConnectionChange?.('CONNECTED');
        };
        for (const evtName of KNOWN_SSE_EVENT_TYPES) {
          es.addEventListener(evtName, (raw) => {
            try {
              const parsed = JSON.parse((raw as MessageEvent).data) as ClientRealtimeEvent<T>;
              dispatch(parsed);
            } catch {
              // ignore malformed event
            }
          });
        }
        es.onmessage = (raw) => {
          try {
            const parsed = JSON.parse(raw.data) as ClientRealtimeEvent<T>;
            dispatch(parsed);
          } catch {
            // ignore non-JSON keepalive
          }
        };
      }

      es.onerror = () => {
        if (closed) return;
        const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
        params.onConnectionChange?.(isOffline ? 'DISCONNECTED' : 'CONNECTING', {
          ablyEnabled: useAblyDirect,
        });
        if (es && es.readyState === EventSource.CLOSED && !closed) {
          es.close();
          es = null;
          if (!isOffline && retryTimer === null) {
            retryTimer = window.setTimeout(() => {
              retryTimer = null;
              if (isPublicAblyChannel) {
                void fetchPublicAblySseUrl(params.channel).then((tok) => {
                  if (closed) return;
                  activeAblySseUrl = tok?.ablyEnabled && tok.ablySseUrl ? tok.ablySseUrl : null;
                  connectSse();
                  if (tok?.ablyEnabled && tok.ablySseUrl) {
                    schedulePublicTokenRefresh(tok.ttlSeconds);
                  }
                });
              } else {
                connectSse();
              }
            }, 3500);
          }
        }
      };
    } catch {
      params.onConnectionChange?.('DISCONNECTED');
    }
  };

  if (isPublicAblyChannel) {
    void fetchPublicAblySseUrl(params.channel).then((tok) => {
      if (closed) return;
      if (tok?.ablyEnabled && tok.ablySseUrl) {
        activeAblySseUrl = tok.ablySseUrl;
        schedulePublicTokenRefresh(tok.ttlSeconds);
      }
      connectSse();
    });
  } else {
    connectSse();
  }

  const handleOnline = () => {
    if (!closed && (!es || es.readyState === EventSource.CLOSED)) {
      if (es) {
        es.close();
        es = null;
      }
      connectSse();
    }
  };
  const handleOffline = () => {
    if (closed) return;
    params.onConnectionChange?.('DISCONNECTED');
  };
  const handleVisibilityChange = () => {
    if (closed || typeof document === 'undefined' || document.visibilityState !== 'visible') return;
    if (!es || es.readyState === EventSource.CLOSED) {
      if (es) {
        es.close();
        es = null;
      }
      connectSse();
    }
  };
  if (typeof window.addEventListener === 'function') {
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
  }
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', handleVisibilityChange);
  }

  // Native Android APK/AAB resume listener (Capacitor App plugin)
  let capAppListenerRemove: (() => void) | null = null;
  try {
    const cap = (
      window as unknown as {
        Capacitor?: {
          Plugins?: {
            App?: {
              addListener?: (
                eventName: 'appStateChange',
                cb: (state: { isActive?: boolean }) => void,
              ) => Promise<{ remove?: () => void }> | { remove?: () => void };
            };
          };
        };
      }
    ).Capacitor;
    const addListener = cap?.Plugins?.App?.addListener;
    if (typeof addListener === 'function') {
      const maybePromise = addListener('appStateChange', (state) => {
        if (!closed && state?.isActive) {
          if (!es || es.readyState === EventSource.CLOSED) {
            if (es) {
              es.close();
              es = null;
            }
            connectSse();
          }
        }
      });
      Promise.resolve(maybePromise)
        .then((handle) => {
          if (closed) {
            handle?.remove?.();
          } else if (handle && typeof handle.remove === 'function') {
            capAppListenerRemove = () => handle.remove?.();
          }
        })
        .catch(() => {});
    }
  } catch {
    // ignore outside Capacitor native shell
  }

  return () => {
    closed = true;
    params.onConnectionChange?.('DISCONNECTED');
    if (typeof window.removeEventListener === 'function') {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    }
    if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    }
    if (capAppListenerRemove) {
      capAppListenerRemove();
      capAppListenerRemove = null;
    }
    if (retryTimer !== null) {
      window.clearTimeout(retryTimer);
      retryTimer = null;
    }
    if (publicTokenRefreshTimer !== null) {
      window.clearTimeout(publicTokenRefreshTimer);
      publicTokenRefreshTimer = null;
    }
    if (es) {
      es.close();
      es = null;
    }
    if (bc) {
      bc.close();
      bc = null;
    }
  };
}

export async function fetchDailyRealtimeCatchup<T = Record<string, unknown>>(params: {
  tenantId: string;
  authToken?: string | null;
  sinceSeq?: number;
}): Promise<{
  ok: boolean;
  events: ClientRealtimeEvent<T>[];
  latestSeq: number;
  ablyEnabled: boolean;
  upstashEnabled: boolean;
}> {
  if (
    !params.tenantId ||
    !params.authToken ||
    typeof fetch !== 'function' ||
    (typeof navigator !== 'undefined' && navigator.onLine === false)
  ) {
    return {
      ok: false,
      events: [],
      latestSeq: params.sinceSeq ?? 0,
      ablyEnabled: false,
      upstashEnabled: false,
    };
  }

  try {
    const q = new URLSearchParams({
      tenantId: params.tenantId,
      sinceSeq: String(Math.max(0, params.sinceSeq ?? 0)),
    });
    const url = resolveMobileRealtimeUrl(`/api/realtime/daily-catchup?${q.toString()}`);
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${params.authToken}`,
      },
      credentials: 'include',
    });
    if (!res.ok) {
      return {
        ok: false,
        events: [],
        latestSeq: params.sinceSeq ?? 0,
        ablyEnabled: false,
        upstashEnabled: false,
      };
    }
    const data = (await res.json()) as {
      ok?: boolean;
      events?: ClientRealtimeEvent<T>[];
      latestSeq?: number;
      ablyEnabled?: boolean;
      upstashEnabled?: boolean;
    };
    return {
      ok: Boolean(data.ok),
      events: Array.isArray(data.events) ? data.events : [],
      latestSeq: typeof data.latestSeq === 'number' ? data.latestSeq : params.sinceSeq ?? 0,
      ablyEnabled: Boolean(data.ablyEnabled),
      upstashEnabled: Boolean(data.upstashEnabled),
    };
  } catch {
    return {
      ok: false,
      events: [],
      latestSeq: params.sinceSeq ?? 0,
      ablyEnabled: false,
      upstashEnabled: false,
    };
  }
}

export function getPendingRealtimeOutboxCount(tenantId?: string | null): number {
  return realtimeOutbox.count(tenantId);
}

export function subscribeRealtimeOutbox(listener: () => void): () => void {
  return realtimeOutbox.subscribe(listener);
}

async function postRealtimeEventOverHttp(params: {
  channel: string;
  type: string;
  payload: Record<string, unknown>;
  authToken: string;
}): Promise<OutboxSendResult> {
  if (typeof fetch !== 'function' || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return { outcome: 'RETRY_LATER', error: 'Perangkat sedang offline' };
  }

  try {
    const url = resolveMobileRealtimeUrl('/api/realtime/events');
    const serializedBody = JSON.stringify({
      channel: params.channel,
      type: params.type,
      payload: params.payload,
    });
    // `keepalive: true` lets the browser finish delivering small payloads even if the tab closes mid-request
    const canKeepalive = serializedBody.length <= 58_000;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.authToken}`,
      },
      credentials: 'include',
      keepalive: canKeepalive,
      body: serializedBody,
    });

    if (res.ok) {
      return { outcome: 'SENT' };
    }
    if (res.status === 401 || res.status === 403) {
      return { outcome: 'AUTH_PAUSE', error: `Sesi perlu diperbarui (HTTP ${res.status})` };
    }
    if (res.status === 400 || res.status === 422) {
      return { outcome: 'DROP_INVALID', error: `Payload ditolak (HTTP ${res.status})` };
    }
    return { outcome: 'RETRY_LATER', error: `Server sementara sibuk (HTTP ${res.status})` };
  } catch (err) {
    return {
      outcome: 'RETRY_LATER',
      error: err instanceof Error ? err.message : 'Koneksi terputus saat mengirim',
    };
  }
}

export async function flushRealtimeOutbox(params: {
  authToken?: string | null;
  tenantId?: string | null;
}): Promise<FlushOutboxResult> {
  const token = params.authToken?.trim() || '';
  if (!token || typeof fetch !== 'function' || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return {
      sentCount: 0,
      droppedCount: 0,
      remainingCount: realtimeOutbox.count(params.tenantId),
      pausedByAuth: false,
    };
  }

  return realtimeOutbox.flush({
    tenantId: params.tenantId,
    sender: (item) =>
      postRealtimeEventOverHttp({
        channel: item.channel,
        type: item.type,
        payload: item.payload,
        authToken: token,
      }),
  });
}

export async function publishRealtimeClientEvent(params: {
  channel: string;
  type: string;
  payload: Record<string, unknown>;
  authToken?: string | null;
  skipRemotePublish?: boolean;
}): Promise<boolean> {
  const localEvent: ClientRealtimeEvent = {
    id: `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    channel: params.channel,
    type: params.type,
    payload: params.payload,
    emittedAt: new Date().toISOString(),
  };

  if (typeof BroadcastChannel === 'function') {
    try {
      const bc = new BroadcastChannel(`kasirakun-rt-${params.channel}`);
      bc.postMessage(localEvent);
      bc.close();
    } catch {
      // ignore
    }
  }

  if (params.skipRemotePublish) {
    return false;
  }

  const tenantId =
    extractTenantIdFromChannel(params.channel) ??
    (typeof params.payload.tenantId === 'string' ? params.payload.tenantId : null);
  const token = params.authToken?.trim() || '';
  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

  // If offline, missing token, or earlier queued items exist (preserve strict FIFO order), persist immediately
  if (isOffline || !token || typeof fetch !== 'function' || realtimeOutbox.count(tenantId) > 0) {
    realtimeOutbox.enqueue({
      id: localEvent.id,
      channel: params.channel,
      type: params.type,
      payload: params.payload,
      lastError: isOffline ? 'Perangkat sedang offline' : null,
    });
    if (!isOffline && token) {
      void flushRealtimeOutbox({ authToken: token, tenantId });
    }
    return false;
  }

  const sendRes = await postRealtimeEventOverHttp({
    channel: params.channel,
    type: params.type,
    payload: params.payload,
    authToken: token,
  });

  if (sendRes.outcome === 'SENT') {
    return true;
  }

  if (sendRes.outcome === 'RETRY_LATER' || sendRes.outcome === 'AUTH_PAUSE') {
    realtimeOutbox.enqueue({
      id: localEvent.id,
      channel: params.channel,
      type: params.type,
      payload: params.payload,
      lastError: sendRes.error ?? 'Koneksi terputus',
    });
  }
  return false;
}
