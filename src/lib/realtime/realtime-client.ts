/**
 * KasirAkun UMKM — Client Zero-DB Real-Time Sync Helper (SSE EventSource + BroadcastChannel)
 *
 * Syncs Customer Display, Kitchen Display (KDS), QR Self-Order, and multi-cashier tabs
 * in real-time over the internet via Server-Sent Events WITHOUT querying Neon PostgreSQL.
 */

import { resolveMobileRealtimeUrl } from '../platform/mobile-fetch-bridge.ts';

export interface ClientRealtimeEvent<T = Record<string, unknown>> {
  id: string;
  seq?: number;
  channel: string;
  type: string;
  payload: T;
  emittedAt?: string;
}

const KNOWN_SSE_EVENT_TYPES = [
  'CUSTOMER_DISPLAY_UPDATE',
  'KITCHEN_TICKET_UPDATE',
  'ORDER_PAYMENT_UPDATE',
  'WORKSPACE_SIGNAL',
] as const;

export function subscribeRealtimeChannel<T = Record<string, unknown>>(params: {
  channel: string;
  authToken?: string | null;
  onEvent: (event: ClientRealtimeEvent<T>) => void;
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
      if (seenIds.size > 200) {
        const oldest = seenIds.values().next().value;
        if (oldest !== undefined) seenIds.delete(oldest);
      }
    }
    params.onEvent(evt);
  };

  // 1. Same-device multi-tab instant broadcast (works even 100% offline)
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

  // 2. Cross-device SSE stream over internet (zero Neon DB queries)
  let es: EventSource | null = null;
  let retryTimer: number | null = null;

  const connectSse = () => {
    if (closed) return;
    if (typeof EventSource !== 'function') return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

    const queryParts = [`channel=${encodeURIComponent(params.channel)}`];
    if (params.authToken && params.channel.startsWith('tenant:')) {
      queryParts.push(`token=${encodeURIComponent(params.authToken)}`);
    }
    const url = resolveMobileRealtimeUrl(`/api/realtime/events?${queryParts.join('&')}`);

    try {
      es = new EventSource(url);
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
      es.onerror = () => {
        // Browser EventSource handles automatic reconnect using `retry: 2000`.
        // Only recreate explicitly if browser closed it permanently.
        if (es && es.readyState === EventSource.CLOSED && !closed) {
          es.close();
          es = null;
          if (retryTimer === null) {
            retryTimer = window.setTimeout(() => {
              retryTimer = null;
              connectSse();
            }, 3500);
          }
        }
      };
    } catch {
      // ignore unsupported/blocked EventSource
    }
  };

  connectSse();

  const handleOnline = () => {
    if (!es && !closed) {
      connectSse();
    }
  };
  if (typeof window.addEventListener === 'function') {
    window.addEventListener('online', handleOnline);
  }

  return () => {
    closed = true;
    if (typeof window.removeEventListener === 'function') {
      window.removeEventListener('online', handleOnline);
    }
    if (retryTimer !== null) {
      window.clearTimeout(retryTimer);
      retryTimer = null;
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

export async function publishRealtimeClientEvent(params: {
  channel: string;
  type: string;
  payload: Record<string, unknown>;
  authToken?: string | null;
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

  if (
    !params.authToken ||
    typeof fetch !== 'function' ||
    (typeof navigator !== 'undefined' && navigator.onLine === false)
  ) {
    return false;
  }

  try {
    const res = await fetch('/api/realtime/events', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.authToken}`,
      },
      body: JSON.stringify({
        channel: params.channel,
        type: params.type,
        payload: params.payload,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
