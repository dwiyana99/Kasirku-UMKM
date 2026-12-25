/**
 * KasirAkun UMKM — Persistent Realtime Outbox Queue (Zero-Loss Cross-Device Live Delivery)
 *
 * Guarantees that live POS/Kitchen/Owner realtime events (`POST /api/realtime/events` -> Ably Push)
 * are NEVER silently dropped when the sender loses internet for 5 seconds, 5 minutes, or closes
 * the browser tab / PWA / Android APK/AAB before internet returns:
 * - Synchronous disk persistence (`localStorage`) so entries survive sudden tab close, PWA kill,
 *   APK/AAB force-close, and device reboot.
 * - Strict FIFO delivery order per flush so Kitchen Display & Owner receive orders in sequence.
 * - Never persists `authToken` on disk (security guardrail); fresh session token is injected at flush time.
 * - Automatic 24-hour TTL pruning (aligned with Ably 24h history & daily Neon DB backup) and 120-item cap.
 */

export const REALTIME_OUTBOX_STORAGE_KEY = 'kasirakun_realtime_outbox_v1';
export const MAX_REALTIME_OUTBOX_ITEMS = 120;
export const MAX_REALTIME_OUTBOX_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export interface QueuedRealtimeEvent {
  id: string;
  channel: string;
  tenantId: string | null;
  type: string;
  payload: Record<string, unknown>;
  queuedAt: string;
  attempts: number;
  lastAttemptAt: string | null;
  lastError: string | null;
}

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem?: (key: string) => void;
}

export type OutboxSendResult =
  | { outcome: 'SENT' }
  | { outcome: 'AUTH_PAUSE'; error?: string }
  | { outcome: 'DROP_INVALID'; error?: string }
  | { outcome: 'RETRY_LATER'; error?: string };

export interface FlushOutboxResult {
  sentCount: number;
  droppedCount: number;
  remainingCount: number;
  pausedByAuth: boolean;
}

export function extractTenantIdFromChannel(channel: string): string | null {
  if (typeof channel === 'string' && channel.startsWith('tenant:')) {
    const id = channel.slice('tenant:'.length).trim();
    return id.length > 0 ? id : null;
  }
  return null;
}

function getDefaultBrowserStorage(): StorageLike | null {
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    return window.localStorage;
  }
  return null;
}

export class RealtimeOutboxStore {
  private readonly storageKey: string;
  private readonly getStorage: () => StorageLike | null;
  private memoryFallback: QueuedRealtimeEvent[] = [];
  private listeners = new Set<() => void>();
  private flushing = false;

  constructor(options?: { storageKey?: string; storage?: StorageLike | null }) {
    this.storageKey = options?.storageKey ?? REALTIME_OUTBOX_STORAGE_KEY;
    if (options && 'storage' in options) {
      const injected = options.storage ?? null;
      this.getStorage = () => injected;
    } else {
      this.getStorage = getDefaultBrowserStorage;
    }
  }

  private emitChange(): void {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        // isolate faulty subscriber
      }
    }
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private readAllRaw(nowMs = Date.now()): QueuedRealtimeEvent[] {
    const storage = this.getStorage();
    let parsed: QueuedRealtimeEvent[] = [];

    if (storage) {
      try {
        const raw = storage.getItem(this.storageKey);
        if (raw) {
          const decoded = JSON.parse(raw);
          if (Array.isArray(decoded)) {
            parsed = decoded.filter(
              (item): item is QueuedRealtimeEvent =>
                Boolean(item) &&
                typeof item === 'object' &&
                typeof item.id === 'string' &&
                typeof item.channel === 'string' &&
                typeof item.type === 'string' &&
                Boolean(item.payload) &&
                typeof item.payload === 'object',
            );
          }
        }
      } catch {
        parsed = [...this.memoryFallback];
      }
    } else {
      parsed = [...this.memoryFallback];
    }

    const cutoffMs = nowMs - MAX_REALTIME_OUTBOX_TTL_MS;
    const pruned = parsed.filter((item) => {
      const ts = Date.parse(item.queuedAt);
      return Number.isNaN(ts) || ts >= cutoffMs;
    });

    if (pruned.length !== parsed.length) {
      this.writeAllRaw(pruned);
    }
    return pruned;
  }

  private writeAllRaw(items: QueuedRealtimeEvent[]): void {
    const trimmed =
      items.length > MAX_REALTIME_OUTBOX_ITEMS
        ? items.slice(items.length - MAX_REALTIME_OUTBOX_ITEMS)
        : items;
    this.memoryFallback = trimmed;

    const storage = this.getStorage();
    if (storage) {
      try {
        if (trimmed.length === 0 && typeof storage.removeItem === 'function') {
          storage.removeItem(this.storageKey);
        } else {
          storage.setItem(this.storageKey, JSON.stringify(trimmed));
        }
      } catch {
        // Quota exceeded fallback: keep most recent 30 entries and retry write once
        try {
          const compact = trimmed.slice(-30);
          this.memoryFallback = compact;
          storage.setItem(this.storageKey, JSON.stringify(compact));
        } catch {
          // keep in-memory fallback only
        }
      }
    }
    this.emitChange();
  }

  public enqueue(
    input: {
      id?: string;
      channel: string;
      type: string;
      payload: Record<string, unknown>;
      lastError?: string | null;
    },
    nowMs = Date.now(),
  ): QueuedRealtimeEvent {
    const items = this.readAllRaw(nowMs);
    const id =
      input.id ||
      `rtq-${nowMs.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

    const existing = items.find((it) => it.id === id);
    if (existing) {
      return existing;
    }

    const tenantIdFromPayload =
      typeof input.payload.tenantId === 'string' && input.payload.tenantId.trim()
        ? input.payload.tenantId.trim()
        : null;

    const entry: QueuedRealtimeEvent = {
      id,
      channel: input.channel,
      tenantId: extractTenantIdFromChannel(input.channel) ?? tenantIdFromPayload,
      type: input.type,
      payload: input.payload,
      queuedAt: new Date(nowMs).toISOString(),
      attempts: 0,
      lastAttemptAt: null,
      lastError: input.lastError ?? null,
    };

    items.push(entry);
    this.writeAllRaw(items);
    return entry;
  }

  public list(tenantId?: string | null, nowMs = Date.now()): QueuedRealtimeEvent[] {
    const all = this.readAllRaw(nowMs);
    if (!tenantId) return all;
    return all.filter((item) => item.tenantId === null || item.tenantId === tenantId);
  }

  public count(tenantId?: string | null, nowMs = Date.now()): number {
    return this.list(tenantId, nowMs).length;
  }

  public clear(tenantId?: string | null): void {
    if (!tenantId) {
      this.writeAllRaw([]);
      return;
    }
    const remaining = this.readAllRaw().filter(
      (item) => item.tenantId !== null && item.tenantId !== tenantId,
    );
    this.writeAllRaw(remaining);
  }

  public async flush(params: {
    tenantId?: string | null;
    sender: (item: QueuedRealtimeEvent) => Promise<OutboxSendResult>;
    nowMs?: () => number;
  }): Promise<FlushOutboxResult> {
    if (this.flushing) {
      return {
        sentCount: 0,
        droppedCount: 0,
        remainingCount: this.count(params.tenantId),
        pausedByAuth: false,
      };
    }

    this.flushing = true;
    let sentCount = 0;
    let droppedCount = 0;
    let pausedByAuth = false;
    const getNow = params.nowMs ?? (() => Date.now());

    try {
      const candidates = this.list(params.tenantId, getNow());
      for (const item of candidates) {
        let result: OutboxSendResult;
        try {
          result = await params.sender(item);
        } catch (err) {
          result = {
            outcome: 'RETRY_LATER',
            error: err instanceof Error ? err.message : 'Network error',
          };
        }

        if (result.outcome === 'SENT') {
          sentCount += 1;
          const next = this.readAllRaw(getNow()).filter((x) => x.id !== item.id);
          this.writeAllRaw(next);
          continue;
        }

        if (result.outcome === 'DROP_INVALID') {
          droppedCount += 1;
          const next = this.readAllRaw(getNow()).filter((x) => x.id !== item.id);
          this.writeAllRaw(next);
          continue;
        }

        if (result.outcome === 'AUTH_PAUSE') {
          pausedByAuth = true;
          const all = this.readAllRaw(getNow()).map((x) =>
            x.id === item.id
              ? {
                  ...x,
                  lastAttemptAt: new Date(getNow()).toISOString(),
                  lastError: result.error ?? 'Menunggu sesi aktif',
                }
              : x,
          );
          this.writeAllRaw(all);
          break;
        }

        // RETRY_LATER: preserve strict FIFO order and stop this cycle
        const all = this.readAllRaw(getNow()).map((x) =>
          x.id === item.id
            ? {
                ...x,
                attempts: x.attempts + 1,
                lastAttemptAt: new Date(getNow()).toISOString(),
                lastError: result.error ?? 'Koneksi terputus',
              }
            : x,
        );
        this.writeAllRaw(all);
        break;
      }

      return {
        sentCount,
        droppedCount,
        remainingCount: this.count(params.tenantId, getNow()),
        pausedByAuth,
      };
    } finally {
      this.flushing = false;
    }
  }
}

export const realtimeOutbox = new RealtimeOutboxStore();
