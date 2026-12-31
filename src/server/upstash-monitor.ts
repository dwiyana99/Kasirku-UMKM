/**
 * Master Admin Upstash Redis Live Monitor & Inspector (0 Neon PostgreSQL Wakeups)
 *
 * Lets Master Admin inspect what data currently lives inside Upstash Redis (or local fallback
 * when Upstash is not configured in dev), categorized into KasirAkun's 5 Option-2 buckets:
 * 1. `ka:pubbookings:*`  — Storefront Bookings & Orders (60d TTL, max 300/tenant)
 * 2. `ka:slotlock:*`     — Atomic Schedule Slot Locks (60d TTL, SET NX anti-race)
 * 3. `ka:stock:*`        — Atomic Live Storefront Stock Counters (60d TTL, DECRBY -> Out of Stock)
 * 4. `ka:pubdoc:*`       — Shareable WhatsApp Receipt/Report Links (30d TTL, /dokumen/:token)
 * 5. `ka:rt:*`           — Daily Realtime Catch-Up Buffer (26h TTL, multi-device fallback)
 *
 * Security:
 * - Strictly invoked behind MASTER_ADMIN role check.
 * - Never exposes UPSTASH_REDIS_REST_TOKEN, raw customer phone numbers, or sensitive secrets.
 * - Uses bounded SCAN (max 4 pages / 400 keys) + short 4s timeouts.
 */

import { getLocalAtomicStoreSnapshot } from './atomic-storefront-locks.ts';
import { getLocalPublicDocsSummary } from './public-doc-store.ts';

export type UpstashBucketId =
  | 'PUBLIC_BOOKINGS'
  | 'SCHEDULE_LOCKS'
  | 'LIVE_STOCK'
  | 'WA_DOCUMENTS'
  | 'REALTIME_CATCHUP';

export interface UpstashBucketSummary {
  id: UpstashBucketId;
  label: string;
  keyPrefix: string;
  retentionLabel: string;
  purpose: string;
  keyCount: number;
}

export interface UpstashEntryPreview {
  keyPreview: string;
  bucket: UpstashBucketId;
  tenantOrRef: string;
  summary: string;
  ttlSeconds: number | null;
  ttlHuman: string;
}

export interface UpstashMonitorSnapshot {
  configured: boolean;
  status: 'CONNECTED' | 'NOT_CONFIGURED' | 'ERROR';
  mode: 'upstash_redis' | 'local_fallback';
  hostLabel: string | null;
  latencyMs: number | null;
  totalDbKeys: number;
  scannedKeysCount: number;
  scanTruncated: boolean;
  buckets: UpstashBucketSummary[];
  entries: UpstashEntryPreview[];
  checkedAt: string;
  errorMessage?: string;
}

interface UpstashCfg {
  url: string;
  token: string;
}

type FetchLike = typeof fetch;

const BUCKET_META: Record<
  UpstashBucketId,
  Omit<UpstashBucketSummary, 'id' | 'keyCount'>
> = {
  PUBLIC_BOOKINGS: {
    label: 'Booking & Pesanan Landing Page',
    keyPrefix: 'ka:pubbookings:',
    retentionLabel: '60 hari · maks. 300/UMKM',
    purpose: 'Menampung jadwal booking, pesanan kue custom & inquiry kost sebelum/sesudah backup ke Neon.',
  },
  SCHEDULE_LOCKS: {
    label: 'Kunci Slot Jadwal Anti-Rebutan',
    keyPrefix: 'ka:slotlock:',
    retentionLabel: '60 hari (SET NX atomik)',
    purpose: 'Mengunci tiap jam lapangan/unit secara atomik agar 2 pembeli di milidetik sama tidak bentrok.',
  },
  LIVE_STOCK: {
    label: 'Stok Live Barang Toko Online',
    keyPrefix: 'ka:stock:',
    retentionLabel: '60 hari (DECRBY atomik)',
    purpose: 'Menghitung sisa stok barang secara atomik; otomatis berubah jadi Stok Habis saat menyentuh 0.',
  },
  WA_DOCUMENTS: {
    label: 'Tautan Nota & Dokumen WA',
    keyPrefix: 'ka:pubdoc:',
    retentionLabel: '30 hari (/dokumen/:token)',
    purpose: 'Menyimpan rincian nota belanja, PO, kasbon & laporan PDF/Excel yang dibagikan ke WhatsApp.',
  },
  REALTIME_CATCHUP: {
    label: 'Antrean Catch-Up Realtime Harian',
    keyPrefix: 'kasirakun:*',
    retentionLabel: '26 jam (fallback lintas perangkat)',
    purpose: 'Cadangan antrean sinkronisasi transaksi harian saat Ably tidak terkonfigurasi.',
  },
};

export function classifyUpstashKey(key: string): UpstashBucketId | null {
  if (key.startsWith('ka:pubbookings:')) return 'PUBLIC_BOOKINGS';
  if (key.startsWith('ka:slotlock:')) return 'SCHEDULE_LOCKS';
  if (key.startsWith('ka:stock:')) return 'LIVE_STOCK';
  if (key.startsWith('ka:pubdoc:')) return 'WA_DOCUMENTS';
  if (key.startsWith('ka:rt:') || key.startsWith('kasirakun:')) return 'REALTIME_CATCHUP';
  return null;
}

export function formatUpstashTtlHuman(ttlSeconds: number | null): string {
  if (ttlSeconds === null || !Number.isFinite(ttlSeconds)) return '-';
  if (ttlSeconds < 0) return 'Permanen';
  if (ttlSeconds < 60) return `${Math.max(1, Math.floor(ttlSeconds))} dtk`;
  if (ttlSeconds < 3600) return `${Math.floor(ttlSeconds / 60)} mnt`;
  if (ttlSeconds < 86400) {
    const h = Math.floor(ttlSeconds / 3600);
    const m = Math.floor((ttlSeconds % 3600) / 60);
    return m > 0 ? `${h} jam ${m} mnt` : `${h} jam`;
  }
  const d = Math.floor(ttlSeconds / 86400);
  const h = Math.floor((ttlSeconds % 86400) / 3600);
  return h > 0 ? `${d} hari ${h} jam` : `${d} hari`;
}

function maskKeyForDisplay(key: string, bucket: UpstashBucketId): string {
  if (bucket === 'WA_DOCUMENTS') {
    const token = key.slice('ka:pubdoc:'.length);
    return `ka:pubdoc:${token.slice(0, 8)}...`;
  }
  return key.length > 72 ? `${key.slice(0, 69)}...` : key;
}

function extractHostLabel(url: string): string | null {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

function summarizeUpstashValue(
  key: string,
  bucket: UpstashBucketId,
  rawVal: unknown,
): { tenantOrRef: string; summary: string } {
  const parts = key.split(':');
  if (bucket === 'PUBLIC_BOOKINGS') {
    const tenantId = parts.slice(2).join(':') || '-';
    if (typeof rawVal === 'string') {
      try {
        const arr = JSON.parse(rawVal);
        if (Array.isArray(arr)) {
          const activeCount = arr.filter(
            (b) => b && typeof b === 'object' && (b as { status?: string }).status !== 'CANCELLED',
          ).length;
          return {
            tenantOrRef: tenantId,
            summary: `${arr.length} riwayat booking (${activeCount} aktif)`,
          };
        }
      } catch {
        // ignore parse error
      }
    }
    return { tenantOrRef: tenantId, summary: 'Daftar booking landing page tersimpan' };
  }

  if (bucket === 'SCHEDULE_LOCKS') {
    // ka:slotlock:<tenantId>:<resourceId>:<date>:<slot...>
    const tenantId = parts[2] || '-';
    const resourceId = parts[3] || '-';
    const dateStr = parts[4] || '-';
    const slotStr = parts.slice(5).join(':') || 'FULL_DAY';
    return {
      tenantOrRef: `${tenantId} · ${resourceId}`,
      summary: `Slot terkunci (${dateStr} · ${slotStr})`,
    };
  }

  if (bucket === 'LIVE_STOCK') {
    // ka:stock:<tenantId>:<productId>
    const tenantId = parts[2] || '-';
    const prodId = parts.slice(3).join(':') || '-';
    const num = Number(rawVal);
    const qtyLabel = Number.isFinite(num)
      ? num <= 0
        ? 'Sisa 0 (Stok Habis / Out of Stock)'
        : `Sisa ${Math.floor(num)} unit`
      : 'Counter stok aktif';
    return {
      tenantOrRef: `${tenantId} · ${prodId}`,
      summary: qtyLabel,
    };
  }

  if (bucket === 'WA_DOCUMENTS') {
    const tokenShort = (parts.slice(2).join(':') || '').slice(0, 8) + '...';
    if (typeof rawVal === 'string') {
      try {
        const parsed = JSON.parse(rawVal) as {
          documentNumber?: string;
          tenantName?: string;
          docType?: string;
        };
        if (parsed && typeof parsed === 'object') {
          return {
            tenantOrRef: parsed.tenantName || tokenShort,
            summary: `${parsed.docType || 'DOKUMEN'} · ${parsed.documentNumber || tokenShort}`,
          };
        }
      } catch {
        // ignore parse error
      }
    }
    return { tenantOrRef: tokenShort, summary: 'Dokumen tautan WhatsApp aktif' };
  }

  // REALTIME_CATCHUP
  const channelRef = parts.slice(2).join(':') || '-';
  return {
    tenantOrRef: channelRef,
    summary: 'Antrean delta realtime harian',
  };
}

function getUpstashMonitorConfig(
  env: Record<string, string | undefined> = process.env,
): UpstashCfg | null {
  const url = (env.UPSTASH_REDIS_REST_URL || '').trim().replace(/\/+$/, '');
  const token = (env.UPSTASH_REDIS_REST_TOKEN || '').trim();
  if (!url || !token || !url.startsWith('https://')) return null;
  return { url, token };
}

async function runPipeline(
  cfg: UpstashCfg,
  commands: Array<Array<string | number>>,
  fetchImpl: FetchLike = fetch,
): Promise<Array<{ result?: unknown; error?: string }> | null> {
  const res = await fetchImpl(`${cfg.url}/pipeline`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(commands),
    signal: AbortSignal.timeout(4500),
  });
  if (!res.ok) return null;
  const json = (await res.json().catch(() => null)) as
    | Array<{ result?: unknown; error?: string }>
    | null;
  return Array.isArray(json) ? json : null;
}

function buildBucketsArray(counts: Record<UpstashBucketId, number>): UpstashBucketSummary[] {
  const order: UpstashBucketId[] = [
    'PUBLIC_BOOKINGS',
    'SCHEDULE_LOCKS',
    'LIVE_STOCK',
    'WA_DOCUMENTS',
    'REALTIME_CATCHUP',
  ];
  return order.map((id) => ({
    id,
    ...BUCKET_META[id],
    keyCount: counts[id] ?? 0,
  }));
}

export async function inspectUpstashStorageSnapshot(opts?: {
  upstashConfig?: UpstashCfg | null;
  fetchImpl?: FetchLike;
}): Promise<UpstashMonitorSnapshot> {
  const checkedAt = new Date().toISOString();
  const cfg = opts && 'upstashConfig' in opts ? opts.upstashConfig : getUpstashMonitorConfig();
  const fetchImpl = opts?.fetchImpl ?? fetch;

  const counts: Record<UpstashBucketId, number> = {
    PUBLIC_BOOKINGS: 0,
    SCHEDULE_LOCKS: 0,
    LIVE_STOCK: 0,
    WA_DOCUMENTS: 0,
    REALTIME_CATCHUP: 0,
  };

  if (!cfg) {
    // Local fallback inspection (when UPSTASH_REDIS_REST_URL/TOKEN not set in dev)
    const atomic = getLocalAtomicStoreSnapshot();
    const docs = getLocalPublicDocsSummary();
    counts.SCHEDULE_LOCKS = atomic.slotLocks.length;
    counts.LIVE_STOCK = atomic.stockCounters.length;
    counts.WA_DOCUMENTS = docs.length;

    const entries: UpstashEntryPreview[] = [];
    for (const s of atomic.slotLocks.slice(0, 15)) {
      const { tenantOrRef, summary } = summarizeUpstashValue(s.key, 'SCHEDULE_LOCKS', s.holderId);
      entries.push({
        keyPreview: maskKeyForDisplay(s.key, 'SCHEDULE_LOCKS'),
        bucket: 'SCHEDULE_LOCKS',
        tenantOrRef,
        summary,
        ttlSeconds: s.ttlSeconds,
        ttlHuman: formatUpstashTtlHuman(s.ttlSeconds),
      });
    }
    for (const st of atomic.stockCounters.slice(0, 15)) {
      const { tenantOrRef, summary } = summarizeUpstashValue(st.key, 'LIVE_STOCK', st.qty);
      entries.push({
        keyPreview: maskKeyForDisplay(st.key, 'LIVE_STOCK'),
        bucket: 'LIVE_STOCK',
        tenantOrRef,
        summary,
        ttlSeconds: st.ttlSeconds,
        ttlHuman: formatUpstashTtlHuman(st.ttlSeconds),
      });
    }
    for (const d of docs.slice(0, 15)) {
      entries.push({
        keyPreview: `ka:pubdoc:${d.tokenPrefix}`,
        bucket: 'WA_DOCUMENTS',
        tenantOrRef: d.tenantName,
        summary: `${d.docType} · ${d.documentNumber}`,
        ttlSeconds: d.ttlSeconds,
        ttlHuman: formatUpstashTtlHuman(d.ttlSeconds),
      });
    }

    const totalLocal = atomic.slotLocks.length + atomic.stockCounters.length + docs.length;
    return {
      configured: false,
      status: 'NOT_CONFIGURED',
      mode: 'local_fallback',
      hostLabel: null,
      latencyMs: null,
      totalDbKeys: totalLocal,
      scannedKeysCount: totalLocal,
      scanTruncated: false,
      buckets: buildBucketsArray(counts),
      entries,
      checkedAt,
    };
  }

  const startedAt = Date.now();
  try {
    const pingAndSize = await runPipeline(cfg, [['PING'], ['DBSIZE']], fetchImpl);
    const latencyMs = Date.now() - startedAt;
    if (!pingAndSize || pingAndSize[0]?.error) {
      return {
        configured: true,
        status: 'ERROR',
        mode: 'upstash_redis',
        hostLabel: extractHostLabel(cfg.url),
        latencyMs,
        totalDbKeys: 0,
        scannedKeysCount: 0,
        scanTruncated: false,
        buckets: buildBucketsArray(counts),
        entries: [],
        checkedAt,
        errorMessage:
          pingAndSize?.[0]?.error || 'Gagal menghubungi Upstash Redis REST API. Periksa URL & Token.',
      };
    }

    const totalDbKeys = Math.max(0, Number(pingAndSize[1]?.result) || 0);

    // Bounded SCAN over ka* keys (covers ka:* and kasirakun:*, max 4 iterations, capped at 400 keys)
    const foundKeys: string[] = [];
    const seen = new Set<string>();
    let cursor = '0';
    let scanTruncated = false;

    for (let iter = 0; iter < 4; iter++) {
      const scanRes = await runPipeline(
        cfg,
        [['SCAN', cursor, 'MATCH', 'ka*', 'COUNT', 200]],
        fetchImpl,
      );
      const tuple = scanRes?.[0]?.result;
      if (!Array.isArray(tuple) || tuple.length < 2) break;
      cursor = String(tuple[0] ?? '0');
      const batch = Array.isArray(tuple[1]) ? tuple[1] : [];
      for (const rawK of batch) {
        const k = String(rawK);
        if (!seen.has(k)) {
          seen.add(k);
          foundKeys.push(k);
          const bucket = classifyUpstashKey(k);
          if (bucket) counts[bucket] += 1;
        }
      }
      if (cursor === '0' || foundKeys.length >= 400) {
        if (cursor !== '0') scanTruncated = true;
        break;
      }
    }

    // Prioritize top 35 keys across storefront bookings, locks, live stocks, WA docs, then catch-up
    const priorityOrder: UpstashBucketId[] = [
      'PUBLIC_BOOKINGS',
      'LIVE_STOCK',
      'SCHEDULE_LOCKS',
      'WA_DOCUMENTS',
      'REALTIME_CATCHUP',
    ];
    const selectedForPreview: Array<{ key: string; bucket: UpstashBucketId }> = [];
    for (const b of priorityOrder) {
      for (const k of foundKeys) {
        if (selectedForPreview.length >= 35) break;
        if (classifyUpstashKey(k) === b) {
          selectedForPreview.push({ key: k, bucket: b });
        }
      }
    }

    const entries: UpstashEntryPreview[] = [];
    if (selectedForPreview.length > 0) {
      const detailCmds: Array<Array<string | number>> = [];
      for (const item of selectedForPreview) {
        detailCmds.push(['TTL', item.key]);
        if (item.bucket === 'REALTIME_CATCHUP') {
          detailCmds.push(['LLEN', item.key]);
        } else {
          detailCmds.push(['GET', item.key]);
        }
      }
      const detailRes = await runPipeline(cfg, detailCmds, fetchImpl);
      for (let i = 0; i < selectedForPreview.length; i++) {
        const item = selectedForPreview[i];
        const ttlRaw = detailRes?.[i * 2]?.result;
        const valRaw = detailRes?.[i * 2 + 1]?.result;
        const ttlSeconds =
          typeof ttlRaw === 'number' && Number.isFinite(ttlRaw) ? ttlRaw : null;
        const { tenantOrRef, summary } =
          item.bucket === 'REALTIME_CATCHUP'
            ? {
                tenantOrRef: item.key.slice('ka:rt:'.length) || '-',
                summary:
                  typeof valRaw === 'number' && Number.isFinite(valRaw)
                    ? `${valRaw} pesan catch-up harian`
                    : 'Antrean delta realtime harian',
              }
            : summarizeUpstashValue(item.key, item.bucket, valRaw);

        entries.push({
          keyPreview: maskKeyForDisplay(item.key, item.bucket),
          bucket: item.bucket,
          tenantOrRef,
          summary,
          ttlSeconds,
          ttlHuman: formatUpstashTtlHuman(ttlSeconds),
        });
      }
    }

    return {
      configured: true,
      status: 'CONNECTED',
      mode: 'upstash_redis',
      hostLabel: extractHostLabel(cfg.url),
      latencyMs,
      totalDbKeys,
      scannedKeysCount: foundKeys.length,
      scanTruncated,
      buckets: buildBucketsArray(counts),
      entries,
      checkedAt,
    };
  } catch (err) {
    return {
      configured: true,
      status: 'ERROR',
      mode: 'upstash_redis',
      hostLabel: extractHostLabel(cfg.url),
      latencyMs: Date.now() - startedAt,
      totalDbKeys: 0,
      scannedKeysCount: 0,
      scanTruncated: false,
      buckets: buildBucketsArray(counts),
      entries: [],
      checkedAt,
      errorMessage:
        err instanceof Error ? err.message : 'Gagal membaca isi data Upstash Redis.',
    };
  }
}
