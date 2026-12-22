/**
 * KasirAkun UMKM — Zero-Database Cross-Device Real-Time Sync Bus (SSE + Optional Upstash Redis REST)
 *
 * Streams live POS / Customer Display / Kitchen Display / QR Self-Order events across devices
 * over Server-Sent Events (SSE) WITHOUT ever querying or waking Neon PostgreSQL.
 *
 * - Single-instance / warm container: instant <5ms in-memory pub/sub + 50-event ring buffer per channel.
 * - Multi-instance Vercel serverless (optional): when `UPSTASH_REDIS_REST_URL` +
 *   `UPSTASH_REDIS_REST_TOKEN` are set, events also replicate through Upstash Redis REST pipelines.
 */

import crypto from 'node:crypto';
import type express from 'express';
import { z } from 'zod';
import type { AccountScope } from '../types/domain.ts';
import type { SignedSessionPayload } from '../lib/db/tenant-db.ts';
import { isPlaceholderEnvValue } from '../lib/configSync.ts';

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
const HEARTBEAT_INTERVAL_MS = 15_000;
const VERCEL_SSE_MAX_LIFETIME_MS = 50_000;
const UPSTASH_POLL_INTERVAL_MS = 1_800;

type ChannelListener = (evt: RealtimeBusEvent) => void;

const channelBuffers = new Map<string, RealtimeBusEvent[]>();
const channelListeners = new Map<string, Set<ChannelListener>>();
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

async function pushToUpstashBestEffort(event: RealtimeBusEvent): Promise<void> {
  const cfg = getUpstashConfig();
  if (!cfg || typeof fetch !== 'function') return;
  const key = `kasirakun:sse:${event.channel}`;
  try {
    await fetch(`${cfg.url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify([
        ['RPUSH', key, JSON.stringify(event)],
        ['LTRIM', key, -MAX_CHANNEL_BUFFER, -1],
        ['EXPIRE', key, 3600],
      ]),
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

export function publishRealtimeEvent(
  channel: string,
  type: string,
  payload: Record<string, unknown>,
): RealtimeBusEvent | null {
  if (!isValidRealtimeChannel(channel)) return null;
  globalSeq += 1;
  const event: RealtimeBusEvent = {
    id: `rt-${Date.now().toString(36)}-${globalSeq}-${crypto.randomBytes(3).toString('hex')}`,
    seq: Date.now() * 1000 + (globalSeq % 1000),
    channel,
    type,
    payload,
    emittedAt: new Date().toISOString(),
  };

  const buf = channelBuffers.get(channel) ?? [];
  buf.push(event);
  if (buf.length > MAX_CHANNEL_BUFFER) {
    buf.splice(0, buf.length - MAX_CHANNEL_BUFFER);
  }
  channelBuffers.set(channel, buf);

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

  void pushToUpstashBestEffort(event);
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
  return () => {
    const cur = channelListeners.get(channel);
    if (!cur) return;
    cur.delete(listener);
    if (cur.size === 0) {
      channelListeners.delete(channel);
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

    let upstashPollTimer: ReturnType<typeof setInterval> | null = null;
    if (getUpstashConfig()) {
      upstashPollTimer = setInterval(() => {
        if (closed || res.writableEnded) return;
        for (const ch of channels) {
          void fetchFromUpstashBestEffort(ch).then((events) => {
            for (const evt of events) {
              if (!lastEventIdHeader || evt.id !== lastEventIdHeader) {
                sendEvent(evt);
              }
            }
          });
        }
      }, UPSTASH_POLL_INTERVAL_MS);
    }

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
      if (upstashPollTimer) clearInterval(upstashPollTimer);
      if (maxLifetimeTimer) clearTimeout(maxLifetimeTimer);
      for (const unsub of unsubs) {
        unsub();
      }
    };

    req.on('close', cleanup);
    req.on('aborted', cleanup);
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
}
