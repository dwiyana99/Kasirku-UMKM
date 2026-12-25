/**
 * KasirAkun UMKM — Ably Push Realtime Engine, Scoped JWT Auth & 2-Device Activation Gate
 *
 * Replaces polling-heavy Upstash Redis with Ably Free Push (6,000,000 messages/month,
 * 200 concurrent connections) with zero external npm dependencies:
 * - Signs short-lived, read-only HS256 Ably JWTs locally on the server (`ABLY_API_KEY` never
 *   leaves `process.env`).
 * - Publishes live workspace deltas via Ably REST (`https://rest.ably.io/channels/.../messages`).
 * - Tracks online devices per tenantId and activates Ably ONLY when a tenant has >= N online
 *   devices (default N = 2), so solo 1-device UMKM stay 100% local + daily backup (0 Ably
 *   connections, 0 Ably messages).
 * - Fetches real-time monthly message & connection quota usage from Ably `/stats` REST API for
 *   the Master Admin monitoring dashboard.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const ABLY_FREE_MONTHLY_MESSAGE_LIMIT = 6_000_000;
export const ABLY_FREE_CONCURRENT_CONNECTION_LIMIT = 200;
export const ABLY_CHANNEL_PREFIX = 'kasirakun';
const ABLY_REST_BASE = 'https://rest.ably.io';
const ABLY_SSE_BASE = 'https://main.realtime.ably.net/sse';

export interface ParsedAblyKey {
  raw: string;
  keyName: string;
  appId: string;
  keyId: string;
  keySecret: string;
  maskedKey: string;
}

export interface RealtimeActivationPolicy {
  autoActivateOnMultiDevice: boolean;
  minDevicesToActivate: number;
  deviceTtlSeconds: number;
  updatedAt: string;
}

export interface DevicePresenceRecord {
  deviceId: string;
  tenantId: string;
  tenantName: string;
  deviceLabel: string;
  userName: string;
  role: string;
  page: string;
  syncMode: string;
  lastSeenMs: number;
  connectedAtMs: number;
  ablyAttached: boolean;
}

export type AblyActivationReason =
  | 'MULTI_DEVICE_ACTIVE'
  | 'SINGLE_DEVICE_LOCAL_ONLY'
  | 'ALWAYS_ON_POLICY'
  | 'ABLY_NOT_CONFIGURED';

export interface TenantAblyActivationResult {
  tenantId: string;
  activeDeviceCount: number;
  ablyConfigured: boolean;
  ablyEnabledForTenant: boolean;
  minDevicesToActivate: number;
  autoActivateOnMultiDevice: boolean;
  reason: AblyActivationReason;
  devices: Array<{
    deviceId: string;
    deviceLabel: string;
    userName: string;
    role: string;
    page: string;
    lastSeenAt: string;
    ablyAttached: boolean;
  }>;
}

export interface AblyQuotaStatsSnapshot {
  configured: boolean;
  status: 'CONNECTED' | 'NOT_CONFIGURED' | 'AUTH_ERROR' | 'UNREACHABLE';
  maskedKey: string | null;
  appId: string | null;
  latencyMs: number | null;
  monthlyMessagesUsed: number;
  monthlyMessagesLimit: number;
  monthlyMessagesRemaining: number;
  monthlyUsagePercent: number;
  peakConnectionsMonth: number;
  activeConnectionsRecent: number;
  connectionsLimit: number;
  serverPublishedToday: number;
  serverPublishedTotal: number;
  checkedAt: string;
  source: 'ably_stats_api' | 'local_counter' | 'unconfigured';
  ablyErrorCode?: number | null;
  warningMessage?: string;
  errorMessage?: string;
}

export const DEFAULT_REALTIME_ACTIVATION_POLICY: RealtimeActivationPolicy = {
  autoActivateOnMultiDevice: true,
  minDevicesToActivate: 2,
  deviceTtlSeconds: 95,
  updatedAt: new Date(0).toISOString(),
};

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

export function parseAblyApiKey(rawKey?: string | null): ParsedAblyKey | null {
  let cleaned = String(rawKey || '').trim();
  if (!cleaned) return null;
  // Strip accidental `ABLY_API_KEY=` prefix or surrounding quotes pasted into Vercel/Vault
  cleaned = cleaned.replace(/^ABLY_API_KEY\s*=\s*/i, '').trim();
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'")) ||
    (cleaned.startsWith('`') && cleaned.endsWith('`'))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  // Remove accidental line breaks or spaces inside copied API keys
  cleaned = cleaned.replace(/[\r\n\t\s]+/g, '');
  if (!cleaned) return null;

  const colonIdx = cleaned.indexOf(':');
  if (colonIdx <= 0 || colonIdx === cleaned.length - 1) return null;

  const keyName = cleaned.slice(0, colonIdx).trim();
  const keySecret = cleaned.slice(colonIdx + 1).trim();
  const dotIdx = keyName.indexOf('.');
  if (dotIdx <= 0 || dotIdx === keyName.length - 1 || keySecret.length < 8) {
    return null;
  }

  const appId = keyName.slice(0, dotIdx);
  const keyId = keyName.slice(dotIdx + 1);
  if (!/^[a-zA-Z0-9_-]+$/.test(appId) || !/^[a-zA-Z0-9_-]+$/.test(keyId)) {
    return null;
  }
  if (/["'`]/.test(keySecret)) {
    return null;
  }

  const normalizedRaw = `${keyName}:${keySecret}`;
  return {
    raw: normalizedRaw,
    keyName,
    appId,
    keyId,
    keySecret,
    maskedKey: `${keyName}:${'•'.repeat(6)}${keySecret.slice(-4)}`,
  };
}

export function getAblyConfig(
  env: Record<string, string | undefined> = process.env,
): ParsedAblyKey | null {
  return parseAblyApiKey(env.ABLY_API_KEY);
}

export function isAblyRealtimeConfigured(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return Boolean(getAblyConfig(env));
}

export function toAblyChannelName(internalChannel: string): string {
  const safe = internalChannel.replace(/[^a-zA-Z0-9:_-]/g, '_');
  return `${ABLY_CHANNEL_PREFIX}:${safe}`;
}

export function createAblyScopedJwt(params: {
  apiKey: ParsedAblyKey;
  channels: string[];
  clientId: string;
  ttlSeconds?: number;
  nowSec?: number;
}): { token: string; expiresAt: string; ttlSeconds: number } {
  const ttlSeconds = Math.max(60, Math.min(3600, params.ttlSeconds ?? 3000));
  const iat = params.nowSec ?? Math.floor(Date.now() / 1000);
  const exp = iat + ttlSeconds;

  const capabilityMap: Record<string, string[]> = {};
  for (const ch of params.channels) {
    if (ch && !ch.startsWith('[') && !ch.startsWith(':')) {
      // Strictly read-only subscribe capability on the client; all publishes go through authenticated server routes.
      capabilityMap[ch] = ['subscribe'];
    }
  }

  const header = {
    typ: 'JWT',
    alg: 'HS256',
    kid: params.apiKey.keyName,
  };
  const normalizedClientId = params.clientId.trim().replace(/^\*$/, '') || 'kasirakun-device';
  const payload = {
    iat,
    exp,
    'x-ably-capability': JSON.stringify(capabilityMap),
    'x-ably-clientId': normalizedClientId.slice(0, 120),
  };

  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const sig = crypto
    .createHmac('sha256', params.apiKey.keySecret)
    .update(signingInput)
    .digest();
  const encodedSig = base64UrlEncode(sig);

  return {
    token: `${signingInput}.${encodedSig}`,
    expiresAt: new Date(exp * 1000).toISOString(),
    ttlSeconds,
  };
}

export function buildAblySseUrl(params: {
  channels: string[];
  jwtToken: string;
  rewind?: number;
}): string {
  const qs = new URLSearchParams({
    v: '1.2',
    channels: params.channels.join(','),
    accessToken: params.jwtToken,
  });
  if (typeof params.rewind === 'number' && params.rewind > 0) {
    qs.set('rewind', String(Math.min(50, Math.floor(params.rewind))));
  }
  return `${ABLY_SSE_BASE}?${qs.toString()}`;
}

// Local publish counters (also useful when Ably stats API is delayed by ~1 minute)
let serverPublishedTotal = 0;
let serverPublishedToday = 0;
let serverPublishedDayKey = new Date().toISOString().slice(0, 10);

function bumpLocalPublishCounter(): void {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== serverPublishedDayKey) {
    serverPublishedDayKey = today;
    serverPublishedToday = 0;
  }
  serverPublishedTotal += 1;
  serverPublishedToday += 1;
}

export function getLocalAblyPublishCounts(): { today: number; total: number } {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== serverPublishedDayKey) {
    serverPublishedDayKey = today;
    serverPublishedToday = 0;
  }
  return { today: serverPublishedToday, total: serverPublishedTotal };
}

export async function publishAblyRestMessage(params: {
  internalChannel: string;
  eventName: string;
  payload: Record<string, unknown>;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: boolean; status?: number; error?: string }> {
  const cfg = getAblyConfig(params.env);
  const doFetch = params.fetchImpl ?? fetch;
  if (!cfg || typeof doFetch !== 'function') {
    return { ok: false, error: 'ABLY_NOT_CONFIGURED' };
  }
  const ablyChannel = toAblyChannelName(params.internalChannel);
  const authHeader = `Basic ${Buffer.from(cfg.raw).toString('base64')}`;

  try {
    // Ably MAU-priced accounts require `clientType=server` on Basic Auth server REST calls
    // (fixes Ably error 40169 and excludes server calls from MAU billing counts).
    const res = await doFetch(
      `${ABLY_REST_BASE}/channels/${encodeURIComponent(ablyChannel)}/messages?clientType=server`,
      {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/json',
          'X-Ably-Version': '1.2',
        },
        body: JSON.stringify({
          name: params.eventName,
          data: JSON.stringify(params.payload),
        }),
      },
    );
    if (res.ok) {
      bumpLocalPublishCounter();
      return { ok: true, status: res.status };
    }
    return { ok: false, status: res.status, error: `HTTP ${res.status}` };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}

export async function fetchAblyChannelHistory<T = Record<string, unknown>>(params: {
  internalChannel: string;
  limit?: number;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}): Promise<T[]> {
  const cfg = getAblyConfig(params.env);
  const doFetch = params.fetchImpl ?? fetch;
  if (!cfg || typeof doFetch !== 'function') return [];
  const ablyChannel = toAblyChannelName(params.internalChannel);
  const authHeader = `Basic ${Buffer.from(cfg.raw).toString('base64')}`;
  const limit = Math.max(1, Math.min(100, params.limit ?? 100));

  try {
    const res = await doFetch(
      `${ABLY_REST_BASE}/channels/${encodeURIComponent(ablyChannel)}/messages?limit=${limit}&direction=forwards&clientType=server`,
      {
        method: 'GET',
        headers: {
          Authorization: authHeader,
          Accept: 'application/json',
          'X-Ably-Version': '1.2',
        },
      },
    );
    if (!res.ok) return [];
    const rows = (await res.json()) as Array<{ data?: unknown }>;
    if (!Array.isArray(rows)) return [];
    const parsed: T[] = [];
    for (const row of rows) {
      if (typeof row?.data === 'string') {
        try {
          parsed.push(JSON.parse(row.data) as T);
        } catch {
          // skip malformed
        }
      } else if (row?.data && typeof row.data === 'object') {
        parsed.push(row.data as T);
      }
    }
    return parsed;
  } catch {
    return [];
  }
}

export function parseAblyStatsPayload(params: {
  monthlyRows: unknown;
  minuteRows: unknown;
}): {
  monthlyMessagesUsed: number;
  peakConnectionsMonth: number;
  activeConnectionsRecent: number;
} {
  const readNum = (obj: unknown, pathKeys: string[]): number => {
    let cur: unknown = obj;
    for (const key of pathKeys) {
      if (!cur || typeof cur !== 'object') return 0;
      cur = (cur as Record<string, unknown>)[key];
    }
    return typeof cur === 'number' && Number.isFinite(cur) ? cur : 0;
  };

  const monthEntry = Array.isArray(params.monthlyRows) ? params.monthlyRows[0] : null;
  const minuteEntry = Array.isArray(params.minuteRows) ? params.minuteRows[0] : null;

  // Ably REST /stats JSON format:
  // { entries: { "messages.all.all.count": ... } } OR nested { all: { messages: { count }, connections: { all: { peak } } } }
  const monthlyMessagesUsed =
    readNum(monthEntry, ['all', 'messages', 'count']) ||
    readNum(monthEntry, ['all', 'all', 'count']) ||
    readNum(monthEntry, ['entries', 'messages.all.all.count']) ||
    readNum(monthEntry, ['inbound', 'all', 'all', 'count']) +
      readNum(monthEntry, ['outbound', 'all', 'all', 'count']);

  const peakConnectionsMonth =
    readNum(monthEntry, ['connections', 'all', 'peak']) ||
    readNum(monthEntry, ['entries', 'connections.all.peak']);

  const activeConnectionsRecent =
    readNum(minuteEntry, ['connections', 'all', 'peak']) ||
    readNum(minuteEntry, ['connections', 'all', 'mean']) ||
    readNum(minuteEntry, ['entries', 'connections.all.peak']);

  return {
    monthlyMessagesUsed: Math.max(0, Math.round(monthlyMessagesUsed)),
    peakConnectionsMonth: Math.max(0, Math.round(peakConnectionsMonth)),
    activeConnectionsRecent: Math.max(0, Math.round(activeConnectionsRecent)),
  };
}

let cachedStatsSnapshot: { expiresAtMs: number; data: AblyQuotaStatsSnapshot } | null = null;

export function resetAblyStatsCache(): void {
  cachedStatsSnapshot = null;
}

async function readAblyErrorDetail(res: Response): Promise<{ code: number | null; message: string | null }> {
  try {
    const body = (await res.json()) as {
      error?: { code?: number; statusCode?: number; message?: string };
      message?: string;
    };
    const code = typeof body?.error?.code === 'number' ? body.error.code : null;
    const message =
      typeof body?.error?.message === 'string'
        ? body.error.message
        : typeof body?.message === 'string'
          ? body.message
          : null;
    return { code, message };
  } catch {
    return { code: null, message: null };
  }
}

export async function fetchAblyLiveStats(params?: {
  forceRefresh?: boolean;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}): Promise<AblyQuotaStatsSnapshot> {
  const cfg = getAblyConfig(params?.env);
  const localCounts = getLocalAblyPublishCounts();
  const checkedAt = new Date().toISOString();
  const doFetch = params?.fetchImpl ?? fetch;

  if (!cfg) {
    const hasRawKey = Boolean((params?.env ?? process.env).ABLY_API_KEY?.trim());
    return {
      configured: false,
      status: hasRawKey ? 'AUTH_ERROR' : 'NOT_CONFIGURED',
      maskedKey: null,
      appId: null,
      latencyMs: null,
      monthlyMessagesUsed: localCounts.total,
      monthlyMessagesLimit: ABLY_FREE_MONTHLY_MESSAGE_LIMIT,
      monthlyMessagesRemaining: Math.max(0, ABLY_FREE_MONTHLY_MESSAGE_LIMIT - localCounts.total),
      monthlyUsagePercent: Number(
        Math.min(100, (localCounts.total / ABLY_FREE_MONTHLY_MESSAGE_LIMIT) * 100).toFixed(2),
      ),
      peakConnectionsMonth: 0,
      activeConnectionsRecent: 0,
      connectionsLimit: ABLY_FREE_CONCURRENT_CONNECTION_LIMIT,
      serverPublishedToday: localCounts.today,
      serverPublishedTotal: localCounts.total,
      checkedAt,
      source: 'unconfigured',
      errorMessage: hasRawKey
        ? 'Format ABLY_API_KEY tidak valid. Harus berupa appId.keyId:secret (salin dari tab API Keys di aplikasi Ably Anda, bukan Control API Token).'
        : 'ABLY_API_KEY belum dipasang di Environment Variables.',
    };
  }

  const nowMs = Date.now();
  if (!params?.forceRefresh && cachedStatsSnapshot && cachedStatsSnapshot.expiresAtMs > nowMs) {
    return {
      ...cachedStatsSnapshot.data,
      serverPublishedToday: localCounts.today,
      serverPublishedTotal: localCounts.total,
    };
  }

  const authHeader = `Basic ${Buffer.from(cfg.raw).toString('base64')}`;
  const reqHeaders = {
    Authorization: authHeader,
    Accept: 'application/json',
    'X-Ably-Version': '1.2',
  };
  const startMs = Date.now();
  try {
    const [monthRes, minRes] = await Promise.all([
      doFetch(`${ABLY_REST_BASE}/stats?unit=month&limit=1&clientType=server`, { headers: reqHeaders }),
      doFetch(`${ABLY_REST_BASE}/stats?unit=minute&limit=1&clientType=server`, { headers: reqHeaders }),
    ]);
    const latencyMs = Math.max(1, Date.now() - startMs);

    // HTTP 403 on /stats (e.g. Ably error 40160) means authentication SUCCEEDED,
    // but this API key is restricted (doesn't have app-wide `stats` capability).
    if (monthRes.status === 403) {
      const detail = await readAblyErrorDetail(monthRes);
      const probeRes = await doFetch(
        `${ABLY_REST_BASE}/channels/${encodeURIComponent(toAblyChannelName('display:health-check'))}/messages?limit=1&clientType=server`,
        { headers: reqHeaders },
      ).catch(() => null);

      // If even a channel call returns 401, the key itself is genuinely unauthorized
      if (probeRes && probeRes.status === 401) {
        const probeDetail = await readAblyErrorDetail(probeRes);
        return {
          configured: true,
          status: 'AUTH_ERROR',
          maskedKey: cfg.maskedKey,
          appId: cfg.appId,
          latencyMs,
          monthlyMessagesUsed: localCounts.total,
          monthlyMessagesLimit: ABLY_FREE_MONTHLY_MESSAGE_LIMIT,
          monthlyMessagesRemaining: Math.max(0, ABLY_FREE_MONTHLY_MESSAGE_LIMIT - localCounts.total),
          monthlyUsagePercent: Number(
            Math.min(100, (localCounts.total / ABLY_FREE_MONTHLY_MESSAGE_LIMIT) * 100).toFixed(2),
          ),
          peakConnectionsMonth: 0,
          activeConnectionsRecent: 0,
          connectionsLimit: ABLY_FREE_CONCURRENT_CONNECTION_LIMIT,
          serverPublishedToday: localCounts.today,
          serverPublishedTotal: localCounts.total,
          checkedAt,
          source: 'local_counter',
          ablyErrorCode: probeDetail.code,
          errorMessage: `API Key Ably (${cfg.maskedKey}) ditolak oleh Ably (HTTP 401${probeDetail.code ? ` · kode ${probeDetail.code}` : ''}). Pastikan menyalin Root API Key lengkap (appId.keyId:secret) yang masih aktif dari Ably Dashboard -> App -> API Keys lalu klik Redeploy di Vercel.`,
        };
      }

      const snapshot: AblyQuotaStatsSnapshot = {
        configured: true,
        status: 'CONNECTED',
        maskedKey: cfg.maskedKey,
        appId: cfg.appId,
        latencyMs,
        monthlyMessagesUsed: localCounts.total,
        monthlyMessagesLimit: ABLY_FREE_MONTHLY_MESSAGE_LIMIT,
        monthlyMessagesRemaining: Math.max(0, ABLY_FREE_MONTHLY_MESSAGE_LIMIT - localCounts.total),
        monthlyUsagePercent: Number(
          Math.min(100, (localCounts.total / ABLY_FREE_MONTHLY_MESSAGE_LIMIT) * 100).toFixed(2),
        ),
        peakConnectionsMonth: 0,
        activeConnectionsRecent: 0,
        connectionsLimit: ABLY_FREE_CONCURRENT_CONNECTION_LIMIT,
        serverPublishedToday: localCounts.today,
        serverPublishedTotal: localCounts.total,
        checkedAt,
        source: 'local_counter',
        ablyErrorCode: detail.code,
        warningMessage: `Koneksi Ably AKTIF, tetapi API Key ini belum memiliki izin "stats" cakupan "*" (HTTP 403${detail.code ? ` · kode ${detail.code}` : ''}). Realtime tetap jalan normal; untuk membaca sisa kuota bulanan langsung dari Ably, centang izin "Stats" (atau pakai Root API Key) di Ably Dashboard -> API Keys.`,
      };
      cachedStatsSnapshot = { expiresAtMs: nowMs + 25_000, data: snapshot };
      return snapshot;
    }

    if (monthRes.status === 401) {
      const detail = await readAblyErrorDetail(monthRes);
      const codeInfo = detail.code ? ` · kode ${detail.code}` : '';
      const rawHint =
        detail.code === 40169
          ? 'Akun Ably memakai skema MAU pricing yang mewajibkan parameter clientType=server pada request server.'
          : detail.code === 40101 || detail.code === 40104
            ? 'API Key tidak ditemukan atau sudah dicabut (revoked) di Ably.'
            : detail.code === 40100
              ? 'Secret pada API Key salah atau terpotong saat disalin.'
              : detail.message || 'Kredensial API Key tidak dikenali oleh Ably.';
      return {
        configured: true,
        status: 'AUTH_ERROR',
        maskedKey: cfg.maskedKey,
        appId: cfg.appId,
        latencyMs,
        monthlyMessagesUsed: localCounts.total,
        monthlyMessagesLimit: ABLY_FREE_MONTHLY_MESSAGE_LIMIT,
        monthlyMessagesRemaining: Math.max(0, ABLY_FREE_MONTHLY_MESSAGE_LIMIT - localCounts.total),
        monthlyUsagePercent: Number(
          Math.min(100, (localCounts.total / ABLY_FREE_MONTHLY_MESSAGE_LIMIT) * 100).toFixed(2),
        ),
        peakConnectionsMonth: 0,
        activeConnectionsRecent: 0,
        connectionsLimit: ABLY_FREE_CONCURRENT_CONNECTION_LIMIT,
        serverPublishedToday: localCounts.today,
        serverPublishedTotal: localCounts.total,
        checkedAt,
        source: 'local_counter',
        ablyErrorCode: detail.code,
        errorMessage: `API Key Ably (${cfg.maskedKey}) ditolak (HTTP 401${codeInfo}): ${rawHint} Pastikan menyalin "Root" API Key dari Ably Dashboard -> pilih App -> tab API Keys (format appId.keyId:secret, bukan Control API Token), simpan di Vercel Environment Variables, lalu Redeploy.`,
      };
    }

    if (!monthRes.ok) {
      const detail = await readAblyErrorDetail(monthRes);
      return {
        configured: true,
        status: 'UNREACHABLE',
        maskedKey: cfg.maskedKey,
        appId: cfg.appId,
        latencyMs,
        monthlyMessagesUsed: localCounts.total,
        monthlyMessagesLimit: ABLY_FREE_MONTHLY_MESSAGE_LIMIT,
        monthlyMessagesRemaining: Math.max(0, ABLY_FREE_MONTHLY_MESSAGE_LIMIT - localCounts.total),
        monthlyUsagePercent: Number(
          Math.min(100, (localCounts.total / ABLY_FREE_MONTHLY_MESSAGE_LIMIT) * 100).toFixed(2),
        ),
        peakConnectionsMonth: 0,
        activeConnectionsRecent: 0,
        connectionsLimit: ABLY_FREE_CONCURRENT_CONNECTION_LIMIT,
        serverPublishedToday: localCounts.today,
        serverPublishedTotal: localCounts.total,
        checkedAt,
        source: 'local_counter',
        ablyErrorCode: detail.code,
        errorMessage: `Ably /stats merespons HTTP ${monthRes.status}${detail.message ? `: ${detail.message}` : '.'}`,
      };
    }

    const monthlyRows = await monthRes.json().catch(() => []);
    const minuteRows = minRes.ok ? await minRes.json().catch(() => []) : [];
    const parsed = parseAblyStatsPayload({ monthlyRows, minuteRows });
    const used = Math.max(parsed.monthlyMessagesUsed, localCounts.total);
    const remaining = Math.max(0, ABLY_FREE_MONTHLY_MESSAGE_LIMIT - used);
    const pct = Number(Math.min(100, (used / ABLY_FREE_MONTHLY_MESSAGE_LIMIT) * 100).toFixed(2));

    const snapshot: AblyQuotaStatsSnapshot = {
      configured: true,
      status: 'CONNECTED',
      maskedKey: cfg.maskedKey,
      appId: cfg.appId,
      latencyMs,
      monthlyMessagesUsed: used,
      monthlyMessagesLimit: ABLY_FREE_MONTHLY_MESSAGE_LIMIT,
      monthlyMessagesRemaining: remaining,
      monthlyUsagePercent: pct,
      peakConnectionsMonth: parsed.peakConnectionsMonth,
      activeConnectionsRecent: parsed.activeConnectionsRecent,
      connectionsLimit: ABLY_FREE_CONCURRENT_CONNECTION_LIMIT,
      serverPublishedToday: localCounts.today,
      serverPublishedTotal: localCounts.total,
      checkedAt,
      source: 'ably_stats_api',
    };
    cachedStatsSnapshot = { expiresAtMs: nowMs + 25_000, data: snapshot };
    return snapshot;
  } catch (err) {
    return {
      configured: true,
      status: 'UNREACHABLE',
      maskedKey: cfg.maskedKey,
      appId: cfg.appId,
      latencyMs: Math.max(1, Date.now() - startMs),
      monthlyMessagesUsed: localCounts.total,
      monthlyMessagesLimit: ABLY_FREE_MONTHLY_MESSAGE_LIMIT,
      monthlyMessagesRemaining: Math.max(0, ABLY_FREE_MONTHLY_MESSAGE_LIMIT - localCounts.total),
      monthlyUsagePercent: Number(
        Math.min(100, (localCounts.total / ABLY_FREE_MONTHLY_MESSAGE_LIMIT) * 100).toFixed(2),
      ),
      peakConnectionsMonth: 0,
      activeConnectionsRecent: 0,
      connectionsLimit: ABLY_FREE_CONCURRENT_CONNECTION_LIMIT,
      serverPublishedToday: localCounts.today,
      serverPublishedTotal: localCounts.total,
      checkedAt,
      source: 'local_counter',
      errorMessage: err instanceof Error ? err.message : 'Gagal menghubungi rest.ably.io',
    };
  }
}

/**
 * Pure, testable multi-device presence registry with smart 2-device Ably activation gate.
 */
export class TenantPresenceRegistry {
  private readonly tenants = new Map<string, Map<string, DevicePresenceRecord>>();
  private policy: RealtimeActivationPolicy;

  constructor(initialPolicy?: Partial<RealtimeActivationPolicy>) {
    this.policy = {
      ...DEFAULT_REALTIME_ACTIVATION_POLICY,
      ...initialPolicy,
      minDevicesToActivate: Math.max(
        1,
        Math.min(10, Math.floor(initialPolicy?.minDevicesToActivate ?? 2)),
      ),
      deviceTtlSeconds: Math.max(
        30,
        Math.min(300, Math.floor(initialPolicy?.deviceTtlSeconds ?? 95)),
      ),
    };
  }

  public getPolicy(): RealtimeActivationPolicy {
    return { ...this.policy };
  }

  public updatePolicy(patch: Partial<RealtimeActivationPolicy>): RealtimeActivationPolicy {
    this.policy = {
      autoActivateOnMultiDevice:
        typeof patch.autoActivateOnMultiDevice === 'boolean'
          ? patch.autoActivateOnMultiDevice
          : this.policy.autoActivateOnMultiDevice,
      minDevicesToActivate:
        typeof patch.minDevicesToActivate === 'number' && Number.isFinite(patch.minDevicesToActivate)
          ? Math.max(1, Math.min(10, Math.floor(patch.minDevicesToActivate)))
          : this.policy.minDevicesToActivate,
      deviceTtlSeconds:
        typeof patch.deviceTtlSeconds === 'number' && Number.isFinite(patch.deviceTtlSeconds)
          ? Math.max(30, Math.min(300, Math.floor(patch.deviceTtlSeconds)))
          : this.policy.deviceTtlSeconds,
      updatedAt: new Date().toISOString(),
    };
    return this.getPolicy();
  }

  public pruneExpired(nowMs = Date.now()): void {
    const ttlMs = this.policy.deviceTtlSeconds * 1000;
    for (const [tenantId, devices] of this.tenants.entries()) {
      for (const [deviceId, rec] of devices.entries()) {
        if (nowMs - rec.lastSeenMs > ttlMs) {
          devices.delete(deviceId);
        }
      }
      if (devices.size === 0) {
        this.tenants.delete(tenantId);
      }
    }
  }

  public heartbeat(
    input: {
      tenantId: string;
      tenantName?: string;
      deviceId: string;
      deviceLabel?: string;
      userName?: string;
      role?: string;
      page?: string;
      syncMode?: string;
      ablyAttached?: boolean;
    },
    nowMs = Date.now(),
  ): void {
    this.pruneExpired(nowMs);
    let devices = this.tenants.get(input.tenantId);
    if (!devices) {
      devices = new Map<string, DevicePresenceRecord>();
      this.tenants.set(input.tenantId, devices);
    }
    const existing = devices.get(input.deviceId);
    devices.set(input.deviceId, {
      deviceId: input.deviceId,
      tenantId: input.tenantId,
      tenantName: (input.tenantName || existing?.tenantName || input.tenantId).slice(0, 80),
      deviceLabel: (input.deviceLabel || existing?.deviceLabel || 'Perangkat').slice(0, 60),
      userName: (input.userName || existing?.userName || 'Pengguna').slice(0, 60),
      role: (input.role || existing?.role || 'STAFF').slice(0, 32),
      page: (input.page || existing?.page || '/dashboard').slice(0, 60),
      syncMode: (input.syncMode || existing?.syncMode || 'DAILY_SCHEDULED').slice(0, 32),
      lastSeenMs: nowMs,
      connectedAtMs: existing?.connectedAtMs ?? nowMs,
      ablyAttached:
        typeof input.ablyAttached === 'boolean'
          ? input.ablyAttached
          : existing?.ablyAttached ?? false,
    });
  }

  public leave(tenantId: string, deviceId: string, nowMs = Date.now()): void {
    const devices = this.tenants.get(tenantId);
    if (devices) {
      devices.delete(deviceId);
      if (devices.size === 0) {
        this.tenants.delete(tenantId);
      }
    }
    this.pruneExpired(nowMs);
  }

  public evaluateTenantActivation(
    tenantId: string,
    ablyConfigured: boolean,
    nowMs = Date.now(),
  ): TenantAblyActivationResult {
    this.pruneExpired(nowMs);
    const devicesMap = this.tenants.get(tenantId);
    const deviceList = devicesMap ? Array.from(devicesMap.values()) : [];
    const activeDeviceCount = deviceList.length;
    const minReq = this.policy.minDevicesToActivate;

    let ablyEnabledForTenant = false;
    let reason: AblyActivationReason = 'ABLY_NOT_CONFIGURED';

    if (!ablyConfigured) {
      ablyEnabledForTenant = false;
      reason = 'ABLY_NOT_CONFIGURED';
    } else if (!this.policy.autoActivateOnMultiDevice) {
      ablyEnabledForTenant = activeDeviceCount >= 1;
      reason = 'ALWAYS_ON_POLICY';
    } else if (activeDeviceCount >= minReq) {
      ablyEnabledForTenant = true;
      reason = 'MULTI_DEVICE_ACTIVE';
    } else {
      ablyEnabledForTenant = false;
      reason = 'SINGLE_DEVICE_LOCAL_ONLY';
    }

    return {
      tenantId,
      activeDeviceCount,
      ablyConfigured,
      ablyEnabledForTenant,
      minDevicesToActivate: minReq,
      autoActivateOnMultiDevice: this.policy.autoActivateOnMultiDevice,
      reason,
      devices: deviceList
        .sort((a, b) => b.lastSeenMs - a.lastSeenMs)
        .map((d) => ({
          deviceId: d.deviceId,
          deviceLabel: d.deviceLabel,
          userName: d.userName,
          role: d.role,
          page: d.page,
          lastSeenAt: new Date(d.lastSeenMs).toISOString(),
          ablyAttached: ablyEnabledForTenant && d.ablyAttached,
        })),
    };
  }

  public getGlobalMonitorSnapshot(ablyConfigured: boolean, nowMs = Date.now()) {
    this.pruneExpired(nowMs);
    const tenants: Array<{
      tenantId: string;
      tenantName: string;
      activeDeviceCount: number;
      ablyEnabled: boolean;
      reason: AblyActivationReason;
      devices: Array<{
        deviceId: string;
        deviceLabel: string;
        userName: string;
        role: string;
        page: string;
        syncMode: string;
        lastSeenAt: string;
        ablyAttached: boolean;
      }>;
    }> = [];

    let totalOnlineDevices = 0;
    let ablyActiveTenantsCount = 0;
    let ablyActiveDevicesCount = 0;
    let soloSavedTenantsCount = 0;
    let soloSavedDevicesCount = 0;

    for (const [tenantId, devMap] of this.tenants.entries()) {
      const evalRes = this.evaluateTenantActivation(tenantId, ablyConfigured, nowMs);
      const rawDevices = Array.from(devMap.values()).sort((a, b) => b.lastSeenMs - a.lastSeenMs);
      const tenantName = rawDevices[0]?.tenantName || tenantId;
      totalOnlineDevices += evalRes.activeDeviceCount;

      if (evalRes.ablyEnabledForTenant) {
        ablyActiveTenantsCount += 1;
        ablyActiveDevicesCount += evalRes.activeDeviceCount;
      } else if (evalRes.reason === 'SINGLE_DEVICE_LOCAL_ONLY') {
        soloSavedTenantsCount += 1;
        soloSavedDevicesCount += evalRes.activeDeviceCount;
      }

      tenants.push({
        tenantId,
        tenantName,
        activeDeviceCount: evalRes.activeDeviceCount,
        ablyEnabled: evalRes.ablyEnabledForTenant,
        reason: evalRes.reason,
        devices: rawDevices.map((d) => ({
          deviceId: d.deviceId,
          deviceLabel: d.deviceLabel,
          userName: d.userName,
          role: d.role,
          page: d.page,
          syncMode: d.syncMode,
          lastSeenAt: new Date(d.lastSeenMs).toISOString(),
          ablyAttached: evalRes.ablyEnabledForTenant && d.ablyAttached,
        })),
      });
    }

    tenants.sort((a, b) => b.activeDeviceCount - a.activeDeviceCount);

    return {
      totalOnlineDevices,
      totalActiveTenants: tenants.length,
      ablyActiveTenantsCount,
      ablyActiveDevicesCount,
      soloSavedTenantsCount,
      soloSavedDevicesCount,
      policy: this.getPolicy(),
      tenants,
    };
  }
}

const POLICY_FILE_PATH = path.resolve(process.cwd(), 'data', 'realtime-ably-policy.json');

function loadPersistedPolicy(): Partial<RealtimeActivationPolicy> | undefined {
  try {
    if (fs.existsSync(POLICY_FILE_PATH)) {
      const raw = JSON.parse(fs.readFileSync(POLICY_FILE_PATH, 'utf8')) as Partial<RealtimeActivationPolicy>;
      return raw;
    }
  } catch {
    // ignore read-only FS (e.g., Vercel)
  }
  return undefined;
}

export function persistRealtimePolicyBestEffort(policy: RealtimeActivationPolicy): void {
  try {
    const dir = path.dirname(POLICY_FILE_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(POLICY_FILE_PATH, JSON.stringify(policy, null, 2), 'utf8');
  } catch {
    // ignore on read-only serverless environments
  }
}

export const globalTenantPresence = new TenantPresenceRegistry(loadPersistedPolicy());
