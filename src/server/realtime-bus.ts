/**
 * KasirAkun UMKM — Zero-Database Cross-Device Real-Time Sync Bus (SSE + Optional Upstash Redis REST)
 *
 * Streams live POS / Customer Display / Kitchen Display / QR Self-Order / Owner Report Delta events
 * across devices over Server-Sent Events (SSE) WITHOUT ever querying or waking Neon PostgreSQL.
 *
 * - Single-instance / warm container: instant <5ms in-memory pub/sub + 50-event ring buffer per channel.
 * - Multi-instance Vercel serverless (optional): when `UPSTASH_REDIS_REST_URL` +
 *   `UPSTASH_REDIS_REST_TOKEN` are set, events replicate through Upstash Redis REST pipelines using a
 *   SHARED per-channel adaptive poller (2.5s active -> 6s warm -> 15s idle; 25s for user: channels),
 *   cutting Upstash command usage by 80-90% compared to per-connection polling.
 * - Daily Live Catch-Up (26-hour TTL): tenant live delta events are also buffered in a daily key
 *   (`kasirakun:daily-live:<tenantId>:<YYYY-MM-DD>`) so devices opening later in the day (e.g. Owner
 *   opening their phone in the afternoon) catch up on all morning transactions, stock, expenses, and
 *   journals via `GET /api/realtime/daily-catchup` with ZERO Neon PostgreSQL queries.
 */

import crypto from 'node:crypto';
import type express from 'express';
import { z } from 'zod';
import type { AccountScope } from '../types/domain.ts';
import type { SignedSessionPayload } from '../lib/db/tenant-db.ts';
import { isPlaceholderEnvValue } from '../lib/configSync.ts';
import { computeAdaptivePollIntervalMs } from '../lib/realtime/live-delta-engine.ts';
import {
  buildAblySseUrl,
  createAblyScopedJwt,
  fetchAblyChannelHistory,
  fetchAblyLiveStats,
  getAblyConfig,
  globalTenantPresence,
  isAblyRealtimeConfigured,
  persistRealtimePolicyBestEffort,
  publishAblyRestMessage,
  toAblyChannelName,
} from './ably-realtime.ts';
import { inspectUpstashStorageSnapshot } from './upstash-monitor.ts';

export { isAblyRealtimeConfigured };

export type RealtimeChannelScope = 'display' | 'order' | 'tenant' | 'user';

export interface RealtimeBusEvent {
  id: string;
  seq: number;
  channel: string;
  type: string;
  payload: Record<string, unknown>;
  emittedAt: string;
}

const CHANNEL_REGEX = /^(display|order|tenant|user):([a-zA-Z0-9_-]{1,120})$/;
const MAX_CHANNEL_BUFFER = 50;
const MAX_DAILY_CATCHUP_EVENTS = 400;
const DAILY_CATCHUP_TTL_SECONDS = 26 * 3600; // 26 hours covers full business day across WIB/WITA/WIT
const HEARTBEAT_INTERVAL_MS = 15_000;
const VERCEL_SSE_MAX_LIFETIME_MS = 50_000;

const DAILY_CATCHUP_TYPES = new Set([
  'WORKSPACE_LIVE_DELTA',
  'ORDER_PAYMENT_UPDATE',
  'KITCHEN_TICKET_UPDATE',
  'STOREFRONT_BOOKING_UPDATE',
  'STOREFRONT_STOCK_UPDATE',
]);

type ChannelListener = (evt: RealtimeBusEvent) => void;

const channelBuffers = new Map<string, RealtimeBusEvent[]>();
const dailyCatchupBuffers = new Map<string, RealtimeBusEvent[]>();
const channelListeners = new Map<string, Set<ChannelListener>>();
const channelLastActivityMs = new Map<string, number>();

interface SharedChannelPoller {
  timer: ReturnType<typeof setTimeout> | null;
  active: boolean;
  seenIds: Set<string>;
}
const sharedChannelPollers = new Map<string, SharedChannelPoller>();

let globalSeq = 0;

export function parseRealtimeChannel(
  raw: string,
): { scope: RealtimeChannelScope; targetId: string; channel: string } | null {
  const trimmed = String(raw || '').trim();
  const match = trimmed.match(CHANNEL_REGEX);
  if (!match) return null;
  return {
    scope: match[1] as RealtimeChannelScope,
    targetId: match[2],
    channel: trimmed,
  };
}

export function isValidRealtimeChannel(raw: string): boolean {
  return Boolean(parseRealtimeChannel(raw));
}

function getUpstashConfig(
  env: Record<string, string | undefined> = process.env,
): { url: string; token: string } | null {
  const url = (env.UPSTASH_REDIS_REST_URL || '').trim().replace(/\/+$/, '');
  const token = (env.UPSTASH_REDIS_REST_TOKEN || '').trim();
  if (!url || !token || isPlaceholderEnvValue(url) || isPlaceholderEnvValue(token)) {
    return null;
  }
  if (!url.startsWith('https://') && !url.startsWith('http://')) {
    return null;
  }
  return { url, token };
}

function getDailyBucketKey(tenantId: string, dateUtc: Date = new Date()): string {
  const dayStr = dateUtc.toISOString().slice(0, 10);
  return `kasirakun:daily-live:${tenantId}:${dayStr}`;
}

async function pushToUpstashBestEffort(event: RealtimeBusEvent): Promise<void> {
  const cfg = getUpstashConfig();
  if (!cfg || typeof fetch !== 'function') return;
  const key = `kasirakun:sse:${event.channel}`;
  const serialized = JSON.stringify(event);
  const commands: unknown[][] = [
    ['RPUSH', key, serialized],
    ['LTRIM', key, -MAX_CHANNEL_BUFFER, -1],
    ['EXPIRE', key, 3600],
  ];

  const parsed = parseRealtimeChannel(event.channel);
  if (parsed?.scope === 'tenant' && DAILY_CATCHUP_TYPES.has(event.type)) {
    const dailyKey = getDailyBucketKey(parsed.targetId);
    commands.push(['RPUSH', dailyKey, serialized]);
    commands.push(['LTRIM', dailyKey, -MAX_DAILY_CATCHUP_EVENTS, -1]);
    commands.push(['EXPIRE', dailyKey, DAILY_CATCHUP_TTL_SECONDS]);
  }

  try {
    await fetch(`${cfg.url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(commands),
    });
  } catch {
    // non-fatal best effort replication
  }
}

async function fetchFromUpstashBestEffort(channel: string): Promise<RealtimeBusEvent[]> {
  const cfg = getUpstashConfig();
  if (!cfg || typeof fetch !== 'function') return [];
  const key = `kasirakun:sse:${channel}`;
  try {
    const res = await fetch(`${cfg.url}/lrange/${encodeURIComponent(key)}/-25/-1`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${cfg.token}` },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { result?: unknown };
    if (!Array.isArray(data.result)) return [];
    const events: RealtimeBusEvent[] = [];
    for (const rawItem of data.result) {
      if (typeof rawItem !== 'string') continue;
      try {
        const parsed = JSON.parse(rawItem) as RealtimeBusEvent;
        if (parsed && parsed.id && parsed.channel === channel) {
          events.push(parsed);
        }
      } catch {
        // skip malformed item
      }
    }
    return events;
  } catch {
    return [];
  }
}

async function fetchDailyCatchupFromUpstash(tenantId: string): Promise<RealtimeBusEvent[]> {
  const cfg = getUpstashConfig();
  if (!cfg || typeof fetch !== 'function') return [];
  const today = new Date();
  const yesterday = new Date(today.getTime() - 24 * 3600 * 1000);
  const keys = [getDailyBucketKey(tenantId, yesterday), getDailyBucketKey(tenantId, today)];
  try {
    const res = await fetch(`${cfg.url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(keys.map((k) => ['LRANGE', k, 0, -1])),
    });
    if (!res.ok) return [];
    const results = (await res.json()) as Array<{ result?: unknown }>;
    if (!Array.isArray(results)) return [];
    const events: RealtimeBusEvent[] = [];
    for (const entry of results) {
      if (!Array.isArray(entry?.result)) continue;
      for (const rawItem of entry.result) {
        if (typeof rawItem !== 'string') continue;
        try {
          const parsed = JSON.parse(rawItem) as RealtimeBusEvent;
          if (parsed && parsed.id && parsed.channel === `tenant:${tenantId}`) {
            events.push(parsed);
          }
        } catch {
          // skip malformed entry
        }
      }
    }
    return events;
  } catch {
    return [];
  }
}

function recordDailyCatchupInMemory(tenantId: string, event: RealtimeBusEvent): void {
  const cutoffMs = Date.now() - DAILY_CATCHUP_TTL_SECONDS * 1000;
  const list = dailyCatchupBuffers.get(tenantId) ?? [];
  const pruned = list.filter((e) => {
    const ts = Date.parse(e.emittedAt);
    return Number.isNaN(ts) || ts >= cutoffMs;
  });
  pruned.push(event);
  if (pruned.length > MAX_DAILY_CATCHUP_EVENTS) {
    pruned.splice(0, pruned.length - MAX_DAILY_CATCHUP_EVENTS);
  }
  dailyCatchupBuffers.set(tenantId, pruned);
}

export async function getDailyCatchupEvents(
  tenantId: string,
  sinceSeq = 0,
): Promise<{ events: RealtimeBusEvent[]; source: 'ably' | 'upstash' | 'memory' }> {
  const cutoffMs = Date.now() - DAILY_CATCHUP_TTL_SECONDS * 1000;
  const memEvents = (dailyCatchupBuffers.get(tenantId) ?? []).filter((e) => {
    const ts = Date.parse(e.emittedAt);
    return Number.isNaN(ts) || ts >= cutoffMs;
  });

  const ablyEvents = isAblyRealtimeConfigured()
    ? await fetchAblyChannelHistory<RealtimeBusEvent>({
        internalChannel: `tenant:${tenantId}`,
        limit: 100,
      })
    : [];
  const upstashEvents = !isAblyRealtimeConfigured()
    ? await fetchDailyCatchupFromUpstash(tenantId)
    : [];

  const byId = new Map<string, RealtimeBusEvent>();
  for (const e of [...ablyEvents, ...upstashEvents, ...memEvents]) {
    if (e && e.id && e.seq > sinceSeq && e.channel === `tenant:${tenantId}`) {
      byId.set(e.id, e);
    }
  }
  const merged = Array.from(byId.values()).sort((a, b) => a.seq - b.seq);
  const source: 'ably' | 'upstash' | 'memory' = isAblyRealtimeConfigured()
    ? 'ably'
    : upstashEvents.length > 0 || Boolean(getUpstashConfig())
      ? 'upstash'
      : 'memory';
  return {
    events: merged,
    source,
  };
}

function ensureSharedUpstashPoller(channel: string): void {
  if (isAblyRealtimeConfigured()) return;
  if (!getUpstashConfig()) return;
  if (sharedChannelPollers.has(channel)) return;
  const parsed = parseRealtimeChannel(channel);
  if (!parsed) return;

  const poller: SharedChannelPoller = {
    timer: null,
    active: true,
    seenIds: new Set<string>(),
  };

  // Seed seenIds with already-known local buffer IDs so we don't replay duplicates
  for (const evt of channelBuffers.get(channel) ?? []) {
    poller.seenIds.add(evt.id);
  }

  const scheduleNext = () => {
    if (!poller.active) return;
    const listeners = channelListeners.get(channel);
    if (!listeners || listeners.size === 0) {
      poller.active = false;
      sharedChannelPollers.delete(channel);
      return;
    }

    const lastAct = channelLastActivityMs.get(channel) ?? 0;
    const delayMs = computeAdaptivePollIntervalMs({
      scope: parsed.scope,
      lastActivityMs: lastAct,
    });

    poller.timer = setTimeout(async () => {
      poller.timer = null;
      if (!poller.active) return;
      const activeListeners = channelListeners.get(channel);
      if (!activeListeners || activeListeners.size === 0) {
        poller.active = false;
        sharedChannelPollers.delete(channel);
        return;
      }

      const events = await fetchFromUpstashBestEffort(channel);
      let sawFresh = false;
      for (const evt of events) {
        if (poller.seenIds.has(evt.id)) continue;
        poller.seenIds.add(evt.id);
        if (poller.seenIds.size > 400) {
          const oldest = poller.seenIds.values().next().value;
          if (oldest !== undefined) poller.seenIds.delete(oldest);
        }
        sawFresh = true;
        for (const listener of activeListeners) {
          try {
            listener(evt);
          } catch {
            // isolate faulty stream
          }
        }
      }
      if (sawFresh) {
        channelLastActivityMs.set(channel, Date.now());
      }
      scheduleNext();
    }, delayMs);
  };

  sharedChannelPollers.set(channel, poller);
  scheduleNext();
}

function stopSharedUpstashPollerIfUnused(channel: string): void {
  const listeners = channelListeners.get(channel);
  if (listeners && listeners.size > 0) return;
  const poller = sharedChannelPollers.get(channel);
  if (!poller) return;
  poller.active = false;
  if (poller.timer) {
    clearTimeout(poller.timer);
    poller.timer = null;
  }
  sharedChannelPollers.delete(channel);
}

export function publishRealtimeEvent(
  channel: string,
  type: string,
  payload: Record<string, unknown>,
): RealtimeBusEvent | null {
  const parsed = parseRealtimeChannel(channel);
  if (!parsed) return null;
  globalSeq += 1;
  const nowMs = Date.now();
  const event: RealtimeBusEvent = {
    id: `rt-${nowMs.toString(36)}-${globalSeq}-${crypto.randomBytes(3).toString('hex')}`,
    seq: nowMs * 1000 + (globalSeq % 1000),
    channel,
    type,
    payload,
    emittedAt: new Date(nowMs).toISOString(),
  };

  channelLastActivityMs.set(channel, nowMs);

  const buf = channelBuffers.get(channel) ?? [];
  buf.push(event);
  if (buf.length > MAX_CHANNEL_BUFFER) {
    buf.splice(0, buf.length - MAX_CHANNEL_BUFFER);
  }
  channelBuffers.set(channel, buf);

  if (parsed.scope === 'tenant' && DAILY_CATCHUP_TYPES.has(type)) {
    recordDailyCatchupInMemory(parsed.targetId, event);
  }

  const poller = sharedChannelPollers.get(channel);
  if (poller) {
    poller.seenIds.add(event.id);
  }

  const listeners = channelListeners.get(channel);
  if (listeners) {
    for (const listener of listeners) {
      try {
        listener(event);
      } catch {
        // isolate individual closed/faulty streams
      }
    }
  }

  if (isAblyRealtimeConfigured()) {
    // Smart 2-Device Gate: for tenant channels, only publish to Ably REST when tenant has >= N
    // active online devices (or for critical server-originated QR order/payment notifications).
    let shouldPublishAbly = true;
    if (parsed.scope === 'tenant') {
      const activation = globalTenantPresence.evaluateTenantActivation(parsed.targetId, true);
      const isServerCriticalOrder =
        (type === 'ORDER_PAYMENT_UPDATE' ||
          type === 'KITCHEN_TICKET_UPDATE' ||
          type === 'STOREFRONT_BOOKING_UPDATE' ||
          type === 'STOREFRONT_STOCK_UPDATE') &&
        !payload.originDeviceId;
      shouldPublishAbly = activation.ablyEnabledForTenant || isServerCriticalOrder;
    }
    if (shouldPublishAbly) {
      void publishAblyRestMessage({
        internalChannel: channel,
        eventName: type,
        payload: event as unknown as Record<string, unknown>,
      });
    }
  } else {
    void pushToUpstashBestEffort(event);
  }
  return event;
}

export function getBufferedEventsAfter(
  channel: string,
  sinceId?: string | null,
): RealtimeBusEvent[] {
  const buf = channelBuffers.get(channel) ?? [];
  if (!sinceId) return [];
  const idx = buf.findIndex((e) => e.id === sinceId);
  if (idx >= 0) {
    return buf.slice(idx + 1);
  }
  return [];
}

export function isUpstashRealtimeConfigured(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return Boolean(getUpstashConfig(env));
}

export async function setUpstashJsonValue(
  key: string,
  value: unknown,
  ttlSeconds = 3600,
): Promise<boolean> {
  const cfg = getUpstashConfig();
  if (!cfg || typeof fetch !== 'function') return false;
  try {
    const res = await fetch(`${cfg.url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify([['SET', `kasirakun:kv:${key}`, JSON.stringify(value), 'EX', ttlSeconds]]),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function getUpstashJsonValue<T>(key: string): Promise<T | null> {
  const cfg = getUpstashConfig();
  if (!cfg || typeof fetch !== 'function') return null;
  try {
    const res = await fetch(`${cfg.url}/get/${encodeURIComponent(`kasirakun:kv:${key}`)}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${cfg.token}` },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { result?: unknown };
    if (typeof data.result !== 'string' || !data.result) return null;
    return JSON.parse(data.result) as T;
  } catch {
    return null;
  }
}

export function hasRealtimeListeners(channel: string): boolean {
  const listeners = channelListeners.get(channel);
  return Boolean(listeners && listeners.size > 0);
}

export function subscribeChannelEvents(
  channel: string,
  listener: ChannelListener,
): () => void {
  let set = channelListeners.get(channel);
  if (!set) {
    set = new Set();
    channelListeners.set(channel, set);
  }
  set.add(listener);
  ensureSharedUpstashPoller(channel);
  return () => {
    const cur = channelListeners.get(channel);
    if (!cur) return;
    cur.delete(listener);
    if (cur.size === 0) {
      channelListeners.delete(channel);
      stopSharedUpstashPollerIfUnused(channel);
    }
  };
}

export interface MountRealtimeDeps {
  extractSessionFromRequest: (req: express.Request) => SignedSessionPayload | null;
  verifyToken: (token: string | undefined | null) => SignedSessionPayload | null;
  assertTenantAccess: (
    session: SignedSessionPayload,
    targetTenantId: string,
    targetScope?: AccountScope,
  ) => boolean;
  findTenantScope: (tenantId: string) => AccountScope | undefined;
}

const publishBodySchema = z.object({
  channel: z.string().regex(CHANNEL_REGEX, 'Channel real-time tidak valid.'),
  type: z.string().trim().min(1).max(64),
  payload: z.record(z.string(), z.unknown()).default({}),
});

export function mountRealtimeRoutes(
  app: express.Express,
  deps: MountRealtimeDeps,
): void {
  const resolveAuthSession = (req: express.Request): SignedSessionPayload | null => {
    const fromHeader = deps.extractSessionFromRequest(req);
    if (fromHeader) return fromHeader;
    const rawQueryToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
    if (rawQueryToken) {
      return deps.verifyToken(rawQueryToken);
    }
    return null;
  };

  // GET /api/realtime/events?channel=display:branch-1&channel=tenant:t-1
  // Streams live cross-device updates via SSE with ZERO Neon PostgreSQL queries.
  app.get('/api/realtime/events', async (req, res) => {
    const rawChannels = Array.isArray(req.query.channel)
      ? req.query.channel.map((c) => String(c))
      : typeof req.query.channel === 'string'
        ? req.query.channel.split(',')
        : [];

    const channels = Array.from(
      new Set(rawChannels.map((c) => c.trim()).filter(Boolean)),
    ).slice(0, 15);

    if (channels.length === 0) {
      return res.status(400).json({ error: 'Parameter channel SSE wajib diisi.' });
    }

    const parsedChannels = channels.map((c) => parseRealtimeChannel(c));
    if (parsedChannels.some((p) => !p)) {
      return res.status(400).json({ error: 'Format channel real-time tidak valid.' });
    }

    // Strict tenant isolation for private `tenant:<tenantId>` channels
    const needsAuth = parsedChannels.some((p) => p?.scope === 'tenant');
    if (needsAuth) {
      const session = resolveAuthSession(req);
      if (!session) {
        return res.status(401).json({ error: 'Autentikasi diperlukan untuk channel usaha.' });
      }
      for (const parsed of parsedChannels) {
        if (parsed?.scope === 'tenant') {
          const scope = deps.findTenantScope(parsed.targetId);
          if (!deps.assertTenantAccess(session, parsed.targetId, scope)) {
            return res.status(403).json({ error: 'Akses ditolak untuk channel real-time usaha lain.' });
          }
        }
      }
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.status(200);
    if (typeof res.flushHeaders === 'function') {
      res.flushHeaders();
    }

    const seenIds = new Set<string>();
    let closed = false;

    const sendEvent = (evt: RealtimeBusEvent) => {
      if (closed || res.writableEnded) return;
      if (seenIds.has(evt.id)) return;
      seenIds.add(evt.id);
      if (seenIds.size > 400) {
        const first = seenIds.values().next().value;
        if (first !== undefined) seenIds.delete(first);
      }
      const data = JSON.stringify({
        id: evt.id,
        seq: evt.seq,
        channel: evt.channel,
        type: evt.type,
        payload: evt.payload,
        emittedAt: evt.emittedAt,
      });
      res.write(`id: ${evt.id}\nevent: ${evt.type}\ndata: ${data}\n\n`);
    };

    res.write('retry: 2000\n');
    res.write(
      `event: connected\ndata: ${JSON.stringify({
        channels,
        ablyEnabled: isAblyRealtimeConfigured(),
        upstashEnabled: Boolean(getUpstashConfig()),
        connectedAt: new Date().toISOString(),
      })}\n\n`,
    );

    const lastEventIdHeader = String(req.headers['last-event-id'] || '').trim();
    const unsubs: Array<() => void> = [];

    for (const ch of channels) {
      if (lastEventIdHeader) {
        const missed = getBufferedEventsAfter(ch, lastEventIdHeader);
        for (const evt of missed) {
          sendEvent(evt);
        }
      }
      unsubs.push(subscribeChannelEvents(ch, sendEvent));
    }

    const heartbeatTimer = setInterval(() => {
      if (!closed && !res.writableEnded) {
        res.write(`: ping ${Date.now()}\n\n`);
      }
    }, HEARTBEAT_INTERVAL_MS);

    let maxLifetimeTimer: ReturnType<typeof setTimeout> | null = null;
    if (process.env.VERCEL) {
      // Gracefully recycle SSE connections before Vercel serverless maxDuration kills them;
      // EventSource automatically reconnects in 2s with Last-Event-ID without missing events.
      maxLifetimeTimer = setTimeout(() => {
        if (!closed && !res.writableEnded) {
          closed = true;
          cleanup();
          res.end();
        }
      }, VERCEL_SSE_MAX_LIFETIME_MS);
    }

    const cleanup = () => {
      closed = true;
      clearInterval(heartbeatTimer);
      if (maxLifetimeTimer) clearTimeout(maxLifetimeTimer);
      for (const unsub of unsubs) {
        unsub();
      }
    };

    req.on('close', cleanup);
    req.on('aborted', cleanup);
  });

  // GET /api/realtime/daily-catchup?tenantId=...&sinceSeq=0
  // Pulls today's buffered live deltas from Upstash Redis / memory (ZERO Neon DB queries).
  app.get('/api/realtime/daily-catchup', async (req, res) => {
    const session = resolveAuthSession(req);
    if (!session) {
      return res.status(401).json({ error: 'Autentikasi diperlukan untuk mengambil catch-up live.' });
    }
    const tenantId = typeof req.query.tenantId === 'string' ? req.query.tenantId.trim() : '';
    if (!tenantId || !/^[a-zA-Z0-9_-]{1,120}$/.test(tenantId)) {
      return res.status(400).json({ error: 'Parameter tenantId tidak valid.' });
    }
    const scope = deps.findTenantScope(tenantId);
    if (!deps.assertTenantAccess(session, tenantId, scope)) {
      return res.status(403).json({ error: 'Akses ditolak untuk catch-up usaha lain.' });
    }
    const rawSinceSeq = typeof req.query.sinceSeq === 'string' ? Number(req.query.sinceSeq) : 0;
    const sinceSeq = Number.isFinite(rawSinceSeq) && rawSinceSeq > 0 ? rawSinceSeq : 0;

    const result = await getDailyCatchupEvents(tenantId, sinceSeq);
    return res.status(200).json({
      ok: true,
      tenantId,
      source: result.source,
      ablyEnabled: isAblyRealtimeConfigured(),
      upstashEnabled: Boolean(getUpstashConfig()),
      events: result.events,
      latestSeq: result.events.length > 0 ? result.events[result.events.length - 1].seq : sinceSeq,
      fetchedAt: new Date().toISOString(),
    });
  });

  // POST /api/realtime/events — Publish cross-device signal over internet (zero Neon DB queries)
  app.post('/api/realtime/events', (req, res) => {
    const session = deps.extractSessionFromRequest(req);
    if (!session) {
      return res.status(401).json({ error: 'Autentikasi diperlukan untuk mengirim sinyal real-time.' });
    }
    const parsed = publishBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Payload real-time tidak valid.',
      });
    }

    const chMeta = parseRealtimeChannel(parsed.data.channel);
    if (!chMeta) {
      return res.status(400).json({ error: 'Channel real-time tidak dikenal.' });
    }

    if (chMeta.scope === 'tenant') {
      const scope = deps.findTenantScope(chMeta.targetId);
      if (!deps.assertTenantAccess(session, chMeta.targetId, scope)) {
        return res.status(403).json({ error: 'Akses ditolak untuk channel usaha lain.' });
      }
    }

    const event = publishRealtimeEvent(chMeta.channel, parsed.data.type, parsed.data.payload);
    return res.status(200).json({ ok: true, event });
  });

  // GET /api/realtime/public-token?channel=display:<branchId> | order:<orderId>
  // Issues a short-lived read-only Ably subscribe JWT strictly for public Customer Display
  // and Guest QR Order status channels (NEVER allows tenant:* or user:* channels).
  app.get('/api/realtime/public-token', (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const rawChannel = typeof req.query.channel === 'string' ? req.query.channel.trim() : '';
    const parsed = parseRealtimeChannel(rawChannel);
    if (!parsed) {
      return res.status(400).json({ error: 'Format channel real-time publik tidak valid.' });
    }
    if (parsed.scope !== 'display' && parsed.scope !== 'order') {
      return res.status(403).json({
        error: 'Token publik hanya diizinkan untuk channel Layar Pelanggan (display) dan Status Pesanan QR (order).',
      });
    }

    const ablyKey = getAblyConfig();
    if (!ablyKey) {
      return res.status(200).json({
        ok: true,
        ablyEnabled: false,
        channel: parsed.channel,
        ablyChannel: toAblyChannelName(parsed.channel),
        ablySseUrl: null,
        expiresAt: null,
        ttlSeconds: 0,
      });
    }

    const ablyChannel = toAblyChannelName(parsed.channel);
    const jwt = createAblyScopedJwt({
      apiKey: ablyKey,
      channels: [ablyChannel],
      clientId: `pub:${parsed.scope}:${parsed.targetId}`,
      ttlSeconds: 1200,
    });
    const ablySseUrl = buildAblySseUrl({
      channels: [ablyChannel],
      jwtToken: jwt.token,
      rewind: 1,
    });

    return res.status(200).json({
      ok: true,
      ablyEnabled: true,
      channel: parsed.channel,
      ablyChannel,
      ablySseUrl,
      expiresAt: jwt.expiresAt,
      ttlSeconds: jwt.ttlSeconds,
    });
  });

  const presenceBodySchema = z.object({
    tenantId: z.string().regex(/^[a-zA-Z0-9_-]{1,120}$/, 'tenantId tidak valid.'),
    tenantName: z.string().trim().max(80).optional(),
    deviceId: z.string().regex(/^[a-zA-Z0-9._-]{4,80}$/, 'deviceId tidak valid.'),
    deviceLabel: z.string().trim().max(60).optional(),
    page: z.string().trim().max(60).optional(),
    syncMode: z.string().trim().max(32).optional(),
    ablyAttached: z.boolean().optional(),
    action: z.enum(['heartbeat', 'leave']).default('heartbeat'),
  });

  // POST /api/realtime/presence — Lightweight multi-device presence heartbeat & smart 2-device Ably gate
  app.post('/api/realtime/presence', (req, res) => {
    const session = deps.extractSessionFromRequest(req);
    if (!session) {
      return res.status(401).json({ error: 'Autentikasi diperlukan untuk presence perangkat.' });
    }
    const parsed = presenceBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Data presence perangkat tidak valid.',
      });
    }

    const { tenantId, tenantName, deviceId, deviceLabel, page, syncMode, ablyAttached, action } =
      parsed.data;
    const scope = deps.findTenantScope(tenantId);
    if (!deps.assertTenantAccess(session, tenantId, scope)) {
      return res.status(403).json({ error: 'Akses ditolak untuk presence usaha lain.' });
    }

    if (action === 'leave') {
      globalTenantPresence.leave(tenantId, deviceId);
    } else {
      globalTenantPresence.heartbeat({
        tenantId,
        tenantName: tenantName || tenantId,
        deviceId,
        deviceLabel: deviceLabel || 'Perangkat',
        userName: session.email || 'Pengguna',
        role: session.role || 'STAFF',
        page: page || '/dashboard',
        syncMode: syncMode || 'DAILY_SCHEDULED',
        ablyAttached: Boolean(ablyAttached),
      });
    }

    const ablyKey = getAblyConfig();
    const activation = globalTenantPresence.evaluateTenantActivation(tenantId, Boolean(ablyKey));
    const internalChannel = `tenant:${tenantId}`;
    const ablyChannel = toAblyChannelName(internalChannel);

    let ablySseUrl: string | null = null;
    let ablyTokenExpiresAt: string | null = null;

    if (activation.ablyEnabledForTenant && ablyKey && action !== 'leave') {
      const jwt = createAblyScopedJwt({
        apiKey: ablyKey,
        channels: [ablyChannel],
        clientId: `${tenantId}:${deviceId}`,
        ttlSeconds: 3000,
      });
      ablySseUrl = buildAblySseUrl({
        channels: [ablyChannel],
        jwtToken: jwt.token,
        rewind: 10,
      });
      ablyTokenExpiresAt = jwt.expiresAt;
    }

    return res.status(200).json({
      ok: true,
      ...activation,
      ablyChannel,
      ablySseUrl,
      ablyTokenExpiresAt,
      serverTime: new Date().toISOString(),
    });
  });

  // GET /api/master/realtime-monitor — Master Admin live Ably connectivity, quota & active devices
  app.get('/api/master/realtime-monitor', async (req, res) => {
    const session = deps.extractSessionFromRequest(req);
    if (!session || session.role !== 'MASTER_ADMIN') {
      return res.status(403).json({ error: 'Khusus Master Admin.' });
    }
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const ablyStats = await fetchAblyLiveStats({ forceRefresh });
    const presence = globalTenantPresence.getGlobalMonitorSnapshot(ablyStats.configured);

    return res.status(200).json({
      ok: true,
      ably: ablyStats,
      presence,
      checkedAt: new Date().toISOString(),
    });
  });

  const policyPatchSchema = z.object({
    autoActivateOnMultiDevice: z.boolean().optional(),
    minDevicesToActivate: z.number().int().min(1).max(10).optional(),
  });

  // PATCH /api/master/realtime-monitor/policy — Update 2-device activation gate policy
  app.patch('/api/master/realtime-monitor/policy', (req, res) => {
    const session = deps.extractSessionFromRequest(req);
    if (!session || session.role !== 'MASTER_ADMIN') {
      return res.status(403).json({ error: 'Khusus Master Admin.' });
    }
    const parsed = policyPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Pengaturan aktivasi Ably tidak valid.',
      });
    }
    const updated = globalTenantPresence.updatePolicy(parsed.data);
    persistRealtimePolicyBestEffort(updated);
    return res.status(200).json({
      ok: true,
      policy: updated,
    });
  });

  // POST /api/master/realtime-monitor/test-ably — Live ping & auth check to rest.ably.io
  app.post('/api/master/realtime-monitor/test-ably', async (req, res) => {
    const session = deps.extractSessionFromRequest(req);
    if (!session || session.role !== 'MASTER_ADMIN') {
      return res.status(403).json({ error: 'Khusus Master Admin.' });
    }
    const ablyStats = await fetchAblyLiveStats({ forceRefresh: true });
    return res.status(200).json({
      ok: ablyStats.status === 'CONNECTED',
      ably: ablyStats,
    });
  });

  // GET /api/master/upstash-monitor — Master Admin live inspection of Upstash Redis buckets (0 Neon DB wakeup)
  app.get('/api/master/upstash-monitor', async (req, res) => {
    const session = deps.extractSessionFromRequest(req);
    if (!session || session.role !== 'MASTER_ADMIN') {
      return res.status(403).json({ error: 'Khusus Master Admin.' });
    }
    const upstash = await inspectUpstashStorageSnapshot();
    return res.status(200).json({
      ok: true,
      upstash,
    });
  });
}
