import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Database,
  ExternalLink,
  Laptop,
  Layers,
  Radio,
  RefreshCw,
  Save,
  ShieldCheck,
  Smartphone,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import { resolveMobileRealtimeUrl } from '../../lib/platform/mobile-fetch-bridge';

interface AblyStatsData {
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

interface ActiveDeviceRow {
  deviceId: string;
  deviceLabel: string;
  userName: string;
  role: string;
  page: string;
  syncMode: string;
  lastSeenAt: string;
  ablyAttached: boolean;
}

interface ActiveTenantPresenceRow {
  tenantId: string;
  tenantName: string;
  activeDeviceCount: number;
  ablyEnabled: boolean;
  reason:
    | 'MULTI_DEVICE_ACTIVE'
    | 'SINGLE_DEVICE_LOCAL_ONLY'
    | 'ALWAYS_ON_POLICY'
    | 'ABLY_NOT_CONFIGURED';
  devices: ActiveDeviceRow[];
}

interface MonitorResponse {
  ok: boolean;
  ably: AblyStatsData;
  presence: {
    totalOnlineDevices: number;
    totalActiveTenants: number;
    ablyActiveTenantsCount: number;
    ablyActiveDevicesCount: number;
    soloSavedTenantsCount: number;
    soloSavedDevicesCount: number;
    policy: {
      autoActivateOnMultiDevice: boolean;
      minDevicesToActivate: number;
      deviceTtlSeconds: number;
      updatedAt: string;
    };
    tenants: ActiveTenantPresenceRow[];
  };
  checkedAt: string;
}

type UpstashBucketId =
  | 'PUBLIC_BOOKINGS'
  | 'SCHEDULE_LOCKS'
  | 'LIVE_STOCK'
  | 'WA_DOCUMENTS'
  | 'REALTIME_CATCHUP';

interface UpstashBucketSummary {
  id: UpstashBucketId;
  label: string;
  keyPrefix: string;
  retentionLabel: string;
  purpose: string;
  keyCount: number;
}

interface UpstashEntryPreview {
  keyPreview: string;
  bucket: UpstashBucketId;
  tenantOrRef: string;
  summary: string;
  ttlSeconds: number | null;
  ttlHuman: string;
}

interface UpstashMonitorSnapshot {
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

interface RealtimeAblyMonitorPanelProps {
  authToken: string;
  onOpenEnvSecrets?: () => void;
}

function formatNumber(n: number): string {
  return new Intl.NumberFormat('id-ID').format(Math.max(0, Math.round(n)));
}

function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000));
  if (diffSec < 10) return 'Baru saja';
  if (diffSec < 60) return `${diffSec} dtk lalu`;
  const mins = Math.floor(diffSec / 60);
  return `${mins} mnt lalu`;
}

export const RealtimeAblyMonitorPanel: React.FC<RealtimeAblyMonitorPanelProps> = ({
  authToken,
  onOpenEnvSecrets,
}) => {
  const [activeView, setActiveView] = useState<'ABLY' | 'UPSTASH'>('ABLY');
  const [data, setData] = useState<MonitorResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [testing, setTesting] = useState(false);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [showSetupGuide, setShowSetupGuide] = useState(false);

  // Upstash Redis live inspector state
  const [upstashData, setUpstashData] = useState<UpstashMonitorSnapshot | null>(null);
  const [upstashLoading, setUpstashLoading] = useState(false);
  const [upstashError, setUpstashError] = useState<string | null>(null);
  const [upstashBucketFilter, setUpstashBucketFilter] = useState<'ALL' | UpstashBucketId>('ALL');

  const [autoMultiDevice, setAutoMultiDevice] = useState(true);
  const [minDevices, setMinDevices] = useState(2);

  const fetchUpstash = useCallback(async () => {
    if (!authToken) return;
    setUpstashLoading(true);
    setUpstashError(null);
    try {
      const url = resolveMobileRealtimeUrl('/api/master/upstash-monitor');
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${authToken}` },
        credentials: 'include',
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        upstash?: UpstashMonitorSnapshot;
        error?: string;
      };
      if (!res.ok || !json.upstash) {
        throw new Error(json.error || `Gagal memuat monitor Upstash (HTTP ${res.status})`);
      }
      setUpstashData(json.upstash);
    } catch (err) {
      setUpstashError(err instanceof Error ? err.message : 'Gagal membaca isi data Upstash.');
    } finally {
      setUpstashLoading(false);
    }
  }, [authToken]);

  const fetchMonitor = useCallback(
    async (opts?: { force?: boolean; silent?: boolean }) => {
      if (!authToken) {
        setLoading(false);
        return;
      }
      if (!opts?.silent) {
        if (data) setRefreshing(true);
        else setLoading(true);
      }
      setError(null);
      try {
        const url = resolveMobileRealtimeUrl(
          `/api/master/realtime-monitor${opts?.force ? '?refresh=1' : ''}`,
        );
        const res = await fetch(url, {
          headers: { Authorization: `Bearer ${authToken}` },
          credentials: 'include',
        });
        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(errJson.error || `Gagal memuat monitor Ably (HTTP ${res.status})`);
        }
        const json = (await res.json()) as MonitorResponse;
        setData(json);
        setAutoMultiDevice(json.presence.policy.autoActivateOnMultiDevice);
        setMinDevices(json.presence.policy.minDevicesToActivate);
        if (!json.ably.configured && !data) {
          setShowSetupGuide(true);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal memuat status realtime Ably.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [authToken, data],
  );

  useEffect(() => {
    void fetchMonitor();
    void fetchUpstash();
    const timer = window.setInterval(() => {
      void fetchMonitor({ silent: true });
    }, 20_000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authToken]);

  const handleTestAbly = async () => {
    if (!authToken || testing) return;
    setTesting(true);
    setFeedback(null);
    try {
      const url = resolveMobileRealtimeUrl('/api/master/realtime-monitor/test-ably');
      const res = await fetch(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
        credentials: 'include',
      });
      const json = (await res.json()) as { ok?: boolean; ably?: AblyStatsData; error?: string };
      if (!res.ok) {
        throw new Error(json.error || `HTTP ${res.status}`);
      }
      if (json.ably) {
        setData((prev) => (prev ? { ...prev, ably: json.ably! } : prev));
        if (json.ok) {
          setFeedback({
            type: 'success',
            text: `Koneksi Ably terverifikasi (${json.ably.latencyMs ?? '-'} ms). Sisa kuota bulan ini ${formatNumber(json.ably.monthlyMessagesRemaining)} pesan.`,
          });
        } else {
          setFeedback({
            type: 'error',
            text: json.ably.errorMessage || 'Ably belum terhubung. Periksa ABLY_API_KEY di Environment Variables.',
          });
        }
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menguji koneksi Ably.',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken || savingPolicy) return;
    setSavingPolicy(true);
    setFeedback(null);
    try {
      const url = resolveMobileRealtimeUrl('/api/master/realtime-monitor/policy');
      const res = await fetch(url, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        credentials: 'include',
        body: JSON.stringify({
          autoActivateOnMultiDevice: autoMultiDevice,
          minDevicesToActivate: minDevices,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        throw new Error(json.error || `Gagal menyimpan aturan (HTTP ${res.status})`);
      }
      setFeedback({
        type: 'success',
        text: autoMultiDevice
          ? `Aturan disimpan: Ably otomatis aktif hanya jika minimal ${minDevices} perangkat online pada UMKM yang sama.`
          : 'Aturan disimpan: Ably aktif untuk semua UMKM online termasuk mode 1 perangkat.',
      });
      await fetchMonitor({ silent: true });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyimpan aturan aktivasi Ably.',
      });
    } finally {
      setSavingPolicy(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-4 animate-pulse" data-testid="master-ably-monitor-loading">
        <div className="h-24 rounded-xl bg-white border border-[#E7E5E4]" />
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="h-28 rounded-xl bg-white border border-[#E7E5E4]" />
          <div className="h-28 rounded-xl bg-white border border-[#E7E5E4]" />
          <div className="h-28 rounded-xl bg-white border border-[#E7E5E4]" />
          <div className="h-28 rounded-xl bg-white border border-[#E7E5E4]" />
        </div>
        <div className="h-64 rounded-xl bg-white border border-[#E7E5E4]" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div
        data-testid="master-ably-monitor-error"
        className="rounded-xl border border-rose-200 bg-rose-50 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      >
        <div className="flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" strokeWidth={1.75} />
          <div>
            <p className="text-sm font-semibold text-rose-950">Gagal Memuat Monitor Ably</p>
            <p className="text-xs text-rose-800 mt-1">{error}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void fetchMonitor({ force: true })}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
          <span>Coba Lagi</span>
        </button>
      </div>
    );
  }

  const ably = data?.ably;
  const presence = data?.presence;

  const statusMeta =
    ably?.status === 'CONNECTED'
      ? {
          label: 'Ably Terhubung',
          tone: 'bg-blue-50 text-blue-900 border-blue-200',
          dot: 'bg-blue-600',
        }
      : ably?.status === 'AUTH_ERROR' || ably?.status === 'UNREACHABLE'
        ? {
            label: ably.status === 'AUTH_ERROR' ? 'API Key Ditolak' : 'Gagal Terhubung',
            tone: 'bg-rose-50 text-rose-900 border-rose-200',
            dot: 'bg-rose-600',
          }
        : {
            label: 'Belum Dikonfigurasi (Fallback Server Langsung)',
            tone: 'bg-amber-50 text-amber-900 border-amber-200',
            dot: 'bg-amber-500',
          };

  const connUsed = Math.max(
    presence?.ablyActiveDevicesCount ?? 0,
    ably?.activeConnectionsRecent ?? 0,
  );
  const connPct = Math.min(
    100,
    Math.round((connUsed / Math.max(1, ably?.connectionsLimit ?? 200)) * 100),
  );

  const filteredUpstashEntries = (upstashData?.entries ?? []).filter((entry) =>
    upstashBucketFilter === 'ALL' ? true : entry.bucket === upstashBucketFilter,
  );

  const bucketBadgeLabel: Record<UpstashBucketId, string> = {
    PUBLIC_BOOKINGS: 'Booking Landing',
    SCHEDULE_LOCKS: 'Kunci Slot',
    LIVE_STOCK: 'Stok Live',
    WA_DOCUMENTS: 'Nota WA',
    REALTIME_CATCHUP: 'Catch-Up',
  };

  return (
    <div className="space-y-6" data-testid="master-ably-monitor-panel">
      {/* Sub-tab Switcher: Ably Push vs Upstash Redis Live Data */}
      <div className="bg-white border border-[#E7E5E4] rounded-xl p-1.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1">
          <button
            type="button"
            data-testid="master-monitor-tab-ably"
            onClick={() => setActiveView('ABLY')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
              activeView === 'ABLY'
                ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900 border border-transparent'
            }`}
          >
            <Radio className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
            <span>Ably Push &amp; Perangkat Online</span>
          </button>
          <button
            type="button"
            data-testid="master-monitor-tab-upstash"
            onClick={() => {
              setActiveView('UPSTASH');
              if (!upstashData && !upstashLoading) void fetchUpstash();
            }}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
              activeView === 'UPSTASH'
                ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900 border border-transparent'
            }`}
          >
            <Layers className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
            <span>Isi Data Upstash (Booking, Stok &amp; Nota WA)</span>
            {upstashData && (
              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-stone-100 text-stone-700 tabular-nums">
                {upstashData.scannedKeysCount} key
              </span>
            )}
          </button>
        </div>
        <span className="text-[11px] text-[#57534E] px-2 hidden sm:inline">
          0 Query Neon DB · Pemantauan Real-Time Lapisan Opsi 2
        </span>
      </div>

      {activeView === 'UPSTASH' ? (
        <div className="space-y-6" data-testid="master-upstash-monitor-panel">
          {/* Top Upstash Status Bar */}
          <section className="rounded-xl border border-[#E7E5E4] bg-white p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-[#1C1917] tracking-tight">
                  Inspektor Isi Data Upstash Redis (Tanpa Bangunkan Neon DB)
                </h2>
                <span
                  data-testid="master-upstash-status-badge"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border text-xs font-semibold ${
                    upstashData?.status === 'CONNECTED'
                      ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                      : upstashData?.status === 'ERROR'
                        ? 'bg-rose-50 text-rose-900 border-rose-200'
                        : 'bg-amber-50 text-amber-900 border-amber-200'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      upstashData?.status === 'CONNECTED'
                        ? 'bg-emerald-600'
                        : upstashData?.status === 'ERROR'
                          ? 'bg-rose-600'
                          : 'bg-amber-500'
                    }`}
                  />
                  <span>
                    {upstashData?.status === 'CONNECTED'
                      ? `Upstash Terhubung (${upstashData.latencyMs ?? '-'} ms)`
                      : upstashData?.status === 'ERROR'
                        ? 'Koneksi Upstash Bermasalah'
                        : 'Mode Fallback Lokal (Env Upstash Kosong)'}
                  </span>
                </span>
              </div>
              <p className="text-xs text-[#57534E] max-w-[68ch] leading-relaxed">
                Pantau langsung data sementara yang sedang tersimpan di Upstash: riwayat booking landing page (60 hari, maks. 300/UMKM), kunci slot jadwal anti-rebutan (60 hari), counter stok live (60 hari), serta tautan nota &amp; laporan WhatsApp (30 hari).
              </p>
              {upstashData?.hostLabel && (
                <p className="text-[11px] font-mono text-[#57534E]">
                  Host: {upstashData.hostLabel} · Total key database: {formatNumber(upstashData.totalDbKeys)}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void fetchUpstash()}
                disabled={upstashLoading}
                data-testid="master-upstash-refresh-btn"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold disabled:opacity-50 transition-colors"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${upstashLoading ? 'animate-spin' : ''}`}
                  strokeWidth={1.75}
                />
                <span>{upstashLoading ? 'Memindai...' : 'Segarkan Isi Upstash'}</span>
              </button>
              <a
                href="https://console.upstash.com"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E7E5E4] bg-white hover:bg-stone-50 text-[#1C1917] text-xs font-semibold transition-colors"
              >
                <span>Buka Data Browser Upstash</span>
                <ExternalLink className="w-3.5 h-3.5 text-[#57534E]" strokeWidth={1.75} />
              </a>
            </div>
          </section>

          {upstashError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-950 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" strokeWidth={1.75} />
              <span>{upstashError}</span>
            </div>
          )}

          {upstashData?.errorMessage && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-950 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" strokeWidth={1.75} />
              <span>{upstashData.errorMessage}</span>
            </div>
          )}

          {/* 5 Data Buckets Overview Table */}
          <section className="rounded-xl border border-[#E7E5E4] bg-white overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E7E5E4] flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#1C1917]">
                  5 Kategori Data Aktif &amp; Masa Simpan (TTL)
                </h3>
                <p className="text-xs text-[#57534E] mt-0.5">
                  Setiap data otomatis terhapus saat masa simpannya habis sehingga kuota gratis Upstash (256 MB) tidak pernah penuh.
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-[#57534E]">
                {formatNumber(upstashData?.scannedKeysCount ?? 0)} key terdeteksi
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E7E5E4] bg-[#FAFAF9] text-[11px] font-semibold uppercase tracking-wider text-[#57534E]">
                    <th className="py-2.5 px-4">Kategori Data</th>
                    <th className="py-2.5 px-4">Prefix Key</th>
                    <th className="py-2.5 px-4">Masa Simpan (TTL)</th>
                    <th className="py-2.5 px-4 text-right">Key Aktif</th>
                    <th className="py-2.5 px-4">Fungsi di Sistem</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7E5E4]">
                  {upstashLoading && !upstashData ? (
                    <tr>
                      <td colSpan={5} className="py-6 px-4 text-center text-xs text-[#57534E]">
                        Memindai kategori data Upstash...
                      </td>
                    </tr>
                  ) : (upstashData?.buckets ?? []).length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 px-4 text-center text-xs text-[#57534E]">
                        Data kategori belum tersedia. Klik{' '}
                        <button
                          type="button"
                          onClick={() => void fetchUpstash()}
                          className="font-semibold text-emerald-700 underline underline-offset-2"
                        >
                          Segarkan Isi Upstash
                        </button>{' '}
                        untuk memuat ulang.
                      </td>
                    </tr>
                  ) : (
                    (upstashData?.buckets ?? []).map((b) => (
                      <tr key={b.id} className="hover:bg-stone-50/70 align-top">
                        <td className="py-3 px-4 font-semibold text-[#1C1917] whitespace-nowrap">
                          {b.label}
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px] text-emerald-800 whitespace-nowrap">
                          {b.keyPrefix.endsWith('*') ? b.keyPrefix : `${b.keyPrefix}*`}
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px] text-[#1C1917] whitespace-nowrap tabular-nums">
                          {b.retentionLabel}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold tabular-nums text-[#1C1917]">
                          {formatNumber(b.keyCount)}
                        </td>
                        <td className="py-3 px-4 text-[#57534E] leading-relaxed">{b.purpose}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Live Entries Inspector Table */}
          <section
            className="rounded-xl border border-[#E7E5E4] bg-white overflow-hidden"
            data-testid="master-upstash-entries-table"
          >
            <div className="px-5 py-4 border-b border-[#E7E5E4] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#1C1917]">
                  Daftar Data Tersimpan Saat Ini (Pratinjau Aman Tanpa Data Sensitif)
                </h3>
                <p className="text-xs text-[#57534E] mt-0.5">
                  Menampilkan hingga 35 key terbaru beserta sisa waktu kedaluwarsa. Nomor HP pelanggan &amp; token penuh disembunyikan.
                </p>
              </div>
              <div className="flex flex-wrap gap-1">
                {(
                  [
                    ['ALL', 'Semua'],
                    ['PUBLIC_BOOKINGS', 'Booking'],
                    ['SCHEDULE_LOCKS', 'Kunci Slot'],
                    ['LIVE_STOCK', 'Stok Live'],
                    ['WA_DOCUMENTS', 'Nota WA'],
                    ['REALTIME_CATCHUP', 'Catch-Up'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setUpstashBucketFilter(id)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                      upstashBucketFilter === id
                        ? 'bg-emerald-600 text-white'
                        : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {filteredUpstashEntries.length === 0 ? (
              <div className="p-8 text-center space-y-2" data-testid="master-upstash-empty-entries">
                <Database className="w-7 h-7 text-stone-400 mx-auto" strokeWidth={1.75} />
                <p className="text-sm font-semibold text-[#1C1917]">
                  Belum Ada Key Aktif pada Kategori Ini
                </p>
                <p className="text-xs text-[#57534E] max-w-md mx-auto">
                  Begitu ada pelanggan yang booking jadwal di landing page, membeli barang stok terbatas, atau kasir membagikan tautan nota WhatsApp, data langsung muncul di tabel ini.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E7E5E4] bg-[#FAFAF9] text-[11px] font-semibold uppercase tracking-wider text-[#57534E]">
                      <th className="py-2.5 px-4">Kategori</th>
                      <th className="py-2.5 px-4">Tenant / Referensi</th>
                      <th className="py-2.5 px-4">Ringkasan Isi</th>
                      <th className="py-2.5 px-4 text-right">Sisa Masa Simpan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E7E5E4]">
                    {filteredUpstashEntries.map((entry, idx) => (
                      <tr key={`${entry.keyPreview}-${idx}`} className="hover:bg-stone-50/70 align-top">
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="inline-flex items-center px-2 py-0.5 rounded border border-stone-200 bg-stone-50 text-stone-700 font-semibold text-[11px]">
                            {bucketBadgeLabel[entry.bucket]}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-[#1C1917]">{entry.tenantOrRef}</p>
                          <p className="font-mono text-[10px] text-[#57534E] mt-0.5">
                            {entry.keyPreview}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-[#1C1917]">{entry.summary}</td>
                        <td className="py-3 px-4 text-right whitespace-nowrap font-mono text-[11px] text-[#57534E] tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3 text-stone-400" strokeWidth={1.75} />
                            {entry.ttlHuman}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      ) : (
        <>
          {/* Top Status Bar & Actions */}
          <section className="rounded-xl border border-[#E7E5E4] bg-white p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-[#1C1917] tracking-tight">
                  Monitor Konektivitas Ably Free &amp; Perangkat Aktif
                </h2>
            <span
              data-testid="master-ably-status-badge"
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border text-xs font-semibold ${statusMeta.tone}`}
            >
              <span className={`w-2 h-2 rounded-full ${statusMeta.dot}`} />
              <span>{statusMeta.label}</span>
            </span>
          </div>
          <p className="text-xs text-[#57534E] max-w-[65ch] leading-relaxed">
            Pantau kuota gratis Ably (6.000.000 pesan/bulan · 200 koneksi simultan) dan jumlah perangkat online per UMKM. Saat suatu UMKM hanya membuka 1 perangkat, Ably otomatis tidur untuk menghemat kuota.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleTestAbly}
            disabled={testing}
            data-testid="master-ably-test-btn"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
          >
            <Zap className={`w-3.5 h-3.5 ${testing ? 'animate-pulse' : ''}`} strokeWidth={1.75} />
            <span>{testing ? 'Menguji...' : 'Uji Koneksi Ably'}</span>
          </button>
          <button
            type="button"
            onClick={() => void fetchMonitor({ force: true })}
            disabled={refreshing}
            data-testid="master-ably-refresh-btn"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E7E5E4] bg-white hover:bg-stone-50 text-[#1C1917] text-xs font-semibold disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} strokeWidth={1.75} />
            <span>Segarkan</span>
          </button>
          {onOpenEnvSecrets && (
            <button
              type="button"
              onClick={onOpenEnvSecrets}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E7E5E4] bg-[#FAFAF9] hover:bg-stone-100 text-[#57534E] text-xs font-semibold transition-colors"
            >
              <span>Buka Env Secrets</span>
              <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>
          )}
        </div>
      </section>

      {feedback && (
        <div
          data-testid="master-ably-feedback"
          className={`rounded-xl border px-4 py-3 text-xs flex items-start gap-2.5 leading-relaxed ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-rose-50 border-rose-200 text-rose-950'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" strokeWidth={1.75} />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" strokeWidth={1.75} />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {!feedback && ably?.errorMessage && ably.status !== 'CONNECTED' && ably.status !== 'NOT_CONFIGURED' && (
        <div
          data-testid="master-ably-error-banner"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-950 flex items-start gap-2.5 leading-relaxed"
        >
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" strokeWidth={1.75} />
          <span>{ably.errorMessage}</span>
        </div>
      )}

      {ably?.warningMessage && ably.status === 'CONNECTED' && (
        <div
          data-testid="master-ably-warning-banner"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950 flex items-start gap-2.5 leading-relaxed"
        >
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" strokeWidth={1.75} />
          <span>{ably.warningMessage}</span>
        </div>
      )}

      {/* 4 Unified KPI Strip */}
      <section className="rounded-xl border border-[#E7E5E4] bg-white grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-[#E7E5E4]">
        {/* KPI 1: Connectivity */}
        <div className="p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-[#57534E]">
            <span className="font-medium">Konektivitas Ably</span>
            {ably?.status === 'CONNECTED' ? (
              <Wifi className="w-4 h-4 text-blue-600" strokeWidth={1.75} />
            ) : (
              <WifiOff className="w-4 h-4 text-amber-600" strokeWidth={1.75} />
            )}
          </div>
          <p className="text-xl font-bold text-[#1C1917] tracking-tight tabular-nums">
            {ably?.status === 'CONNECTED'
              ? `${ably.latencyMs ?? '-'} ms`
              : ably?.configured
                ? 'Perlu Cek'
                : 'Belum Diatur'}
          </p>
          <p className="text-[11px] text-[#57534E] font-mono truncate">
            {ably?.maskedKey || 'ABLY_API_KEY kosong (fallback lokal)'}
          </p>
        </div>

        {/* KPI 2: Monthly Messages Remaining */}
        <div className="p-5 space-y-2" data-testid="master-ably-quota-messages">
          <div className="flex items-center justify-between text-xs text-[#57534E]">
            <span className="font-medium">Sisa Kuota Pesan / Bulan</span>
            <Radio className="w-4 h-4 text-blue-600" strokeWidth={1.75} />
          </div>
          <p className="text-xl font-bold text-[#1C1917] font-mono tabular-nums tracking-tight">
            {formatNumber(ably?.monthlyMessagesRemaining ?? 6_000_000)}
          </p>
          <div className="space-y-1">
            <div className="h-1.5 w-full rounded-full bg-stone-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-blue-600 transition-all"
                style={{ width: `${Math.max(1, Math.min(100, ably?.monthlyUsagePercent ?? 0))}%` }}
              />
            </div>
            <p className="text-[11px] text-[#57534E] font-mono tabular-nums">
              Terpakai {formatNumber(ably?.monthlyMessagesUsed ?? 0)} / {formatNumber(ably?.monthlyMessagesLimit ?? 6_000_000)} ({ably?.monthlyUsagePercent ?? 0}%)
            </p>
          </div>
        </div>

        {/* KPI 3: Concurrent Connections */}
        <div className="p-5 space-y-2" data-testid="master-ably-quota-connections">
          <div className="flex items-center justify-between text-xs text-[#57534E]">
            <span className="font-medium">Koneksi Ably Simultan</span>
            <ShieldCheck className="w-4 h-4 text-emerald-600" strokeWidth={1.75} />
          </div>
          <p className="text-xl font-bold text-[#1C1917] font-mono tabular-nums tracking-tight">
            {formatNumber(connUsed)}{' '}
            <span className="text-xs font-normal text-[#57534E]">
              / {formatNumber(ably?.connectionsLimit ?? 200)}
            </span>
          </p>
          <div className="space-y-1">
            <div className="h-1.5 w-full rounded-full bg-stone-100 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  connPct >= 80 ? 'bg-amber-500' : 'bg-emerald-600'
                }`}
                style={{ width: `${Math.max(connUsed > 0 ? 4 : 0, connPct)}%` }}
              />
            </div>
            <p className="text-[11px] text-[#57534E] font-mono tabular-nums">
              Puncak bulan ini: {formatNumber(ably?.peakConnectionsMonth ?? 0)} koneksi
            </p>
          </div>
        </div>

        {/* KPI 4: Total Online Devices & Quota Saved */}
        <div className="p-5 space-y-2" data-testid="master-ably-online-devices">
          <div className="flex items-center justify-between text-xs text-[#57534E]">
            <span className="font-medium">Perangkat Online Sekarang</span>
            <Smartphone className="w-4 h-4 text-stone-600" strokeWidth={1.75} />
          </div>
          <p className="text-xl font-bold text-[#1C1917] font-mono tabular-nums tracking-tight">
            {formatNumber(presence?.totalOnlineDevices ?? 0)}{' '}
            <span className="text-xs font-normal text-[#57534E]">
              di {formatNumber(presence?.totalActiveTenants ?? 0)} UMKM
            </span>
          </p>
          <p className="text-[11px] text-blue-800 font-medium tabular-nums">
            Hemat {formatNumber(presence?.soloSavedDevicesCount ?? 0)} slot Ably (mode 1 perangkat)
          </p>
        </div>
      </section>

      {/* Policy Card: Smart 2-Device Auto Activation */}
      <section className="rounded-xl border border-[#E7E5E4] bg-white p-5">
        <form onSubmit={handleSavePolicy} className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[#1C1917]">
                Aturan Penghematan Kuota Ably (Aktivasi Multi-Perangkat)
              </h3>
              <p className="text-xs text-[#57534E] mt-1 max-w-[65ch] leading-relaxed">
                Jika aktif, UMKM yang hanya membuka 1 perangkat tetap memakai penyimpanan lokal dan backup harian tanpa membuka koneksi Ably. Begitu perangkat ke-{minDevices} masuk dengan ID tenant yang sama, Ably langsung aktif otomatis untuk UMKM tersebut.
              </p>
            </div>
            <button
              type="submit"
              disabled={savingPolicy}
              data-testid="master-ably-save-policy-btn"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold disabled:opacity-50 shrink-0 transition-colors"
            >
              <Save className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>{savingPolicy ? 'Menyimpan...' : 'Simpan Aturan'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[#E7E5E4]">
            <label className="flex items-start gap-3 p-3.5 rounded-lg border border-[#E7E5E4] bg-[#FAFAF9] cursor-pointer">
              <input
                type="checkbox"
                checked={autoMultiDevice}
                onChange={(e) => setAutoMultiDevice(e.target.checked)}
                data-testid="master-ably-auto-gate-checkbox"
                className="mt-0.5 h-4 w-4 rounded border-stone-300 text-[#059669] focus:ring-emerald-600"
              />
              <div>
                <p className="text-xs font-semibold text-[#1C1917]">
                  Aktifkan Ably hanya jika ≥ {minDevices} perangkat online per UMKM
                </p>
                <p className="text-[11px] text-[#57534E] mt-0.5 leading-relaxed">
                  Direkomendasikan untuk 50+ UMKM agar batas 200 koneksi simultan Ably Free tidak terbuang oleh toko yang hanya pakai 1 HP/kasir.
                </p>
              </div>
            </label>

            <div className="p-3.5 rounded-lg border border-[#E7E5E4] bg-[#FAFAF9] flex items-center justify-between gap-4">
              <div>
                <label
                  htmlFor="ably-min-devices-select"
                  className="text-xs font-semibold text-[#1C1917] block"
                >
                  Minimal Perangkat Aktif per UMKM
                </label>
                <p className="text-[11px] text-[#57534E] mt-0.5">
                  Standar optimal: 2 perangkat (mis. Kasir + HP Owner atau Kasir + Dapur).
                </p>
              </div>
              <select
                id="ably-min-devices-select"
                value={minDevices}
                disabled={!autoMultiDevice}
                onChange={(e) => setMinDevices(Number(e.target.value))}
                data-testid="master-ably-min-devices-select"
                className="h-9 px-3 rounded-lg border border-[#E7E5E4] bg-white text-xs font-mono font-semibold text-[#1C1917] disabled:opacity-50"
              >
                <option value={2}>2 perangkat</option>
                <option value={3}>3 perangkat</option>
                <option value={4}>4 perangkat</option>
                <option value={5}>5 perangkat</option>
              </select>
            </div>
          </div>
        </form>
      </section>

      {/* Active Devices per Tenant Table */}
      <section className="rounded-xl border border-[#E7E5E4] bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E7E5E4] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#1C1917]">
              Daftar Perangkat Online per UMKM
            </h3>
            <p className="text-xs text-[#57534E] mt-0.5">
              Diperbarui otomatis setiap 20 detik · Perangkat otomatis hilang jika tidak aktif &gt;95 detik.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-[#57534E]">
            {presence?.ablyActiveTenantsCount ?? 0} UMKM Ably Aktif · {presence?.soloSavedTenantsCount ?? 0} UMKM Mode Lokal
          </span>
        </div>

        {!presence || presence.tenants.length === 0 ? (
          <div className="p-8 text-center space-y-2" data-testid="master-ably-empty-devices">
            <Laptop className="w-7 h-7 text-stone-400 mx-auto" strokeWidth={1.75} />
            <p className="text-sm font-semibold text-[#1C1917]">
              Belum Ada Perangkat UMKM yang Online
            </p>
            <p className="text-xs text-[#57534E] max-w-md mx-auto">
              Begitu kasir, dapur, atau HP pemilik usaha membuka dashboard, daftar perangkat beserta status Ably (Aktif vs Tidur) langsung tampil di sini.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E7E5E4] bg-[#FAFAF9] text-[11px] font-semibold uppercase tracking-wider text-[#57534E]">
                  <th className="py-3 px-4">UMKM / Tenant</th>
                  <th className="py-3 px-4">Perangkat Online</th>
                  <th className="py-3 px-4">Status Ably</th>
                  <th className="py-3 px-4">Rincian Perangkat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7E5E4]">
                {presence.tenants.map((t) => (
                  <tr key={t.tenantId} className="hover:bg-stone-50/60 align-top">
                    <td className="py-3.5 px-4">
                      <p className="font-semibold text-[#1C1917]">{t.tenantName}</p>
                      <p className="font-mono text-[11px] text-[#57534E] mt-0.5">{t.tenantId}</p>
                    </td>
                    <td className="py-3.5 px-4 font-mono font-bold tabular-nums text-[#1C1917]">
                      {t.activeDeviceCount} perangkat
                    </td>
                    <td className="py-3.5 px-4">
                      {t.ablyEnabled ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-blue-200 bg-blue-50 text-blue-900 font-semibold text-[11px]">
                          <span className="w-1.5 h-1.5 rounded-full bg-blue-600" />
                          <span>Ably Aktif</span>
                        </span>
                      ) : t.reason === 'SINGLE_DEVICE_LOCAL_ONLY' ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-stone-200 bg-stone-100 text-stone-700 font-semibold text-[11px]">
                          <span>Ably Tidur (1 Perangkat)</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-amber-200 bg-amber-50 text-amber-900 font-semibold text-[11px]">
                          <span>Server Langsung</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="space-y-1.5">
                        {t.devices.map((d) => (
                          <div
                            key={d.deviceId}
                            className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#57534E]"
                          >
                            <span className="font-semibold text-[#1C1917]">{d.deviceLabel}</span>
                            <span className="px-1.5 py-0.5 rounded bg-stone-100 font-mono text-[10px] text-stone-700">
                              {d.role}
                            </span>
                            <span className="font-mono text-[10px] text-stone-500">{d.page}</span>
                            <span className="text-stone-400">·</span>
                            <span className="tabular-nums">{formatRelativeTime(d.lastSeenAt)}</span>
                          </div>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Collapsible Step-by-Step Setup Guide for Ably Free */}
      <section className="rounded-xl border border-[#E7E5E4] bg-white overflow-hidden">
        <button
          type="button"
          onClick={() => setShowSetupGuide((v) => !v)}
          data-testid="master-ably-setup-guide-toggle"
          className="w-full px-5 py-4 flex items-center justify-between text-left hover:bg-stone-50 transition-colors"
        >
          <div>
            <h3 className="text-sm font-bold text-[#1C1917]">
              Panduan Membuat Akun Ably Free &amp; Memasang ABLY_API_KEY (5 Menit)
            </h3>
            <p className="text-xs text-[#57534E] mt-0.5">
              Gratis tanpa kartu kredit: 6.000.000 pesan/bulan dan 200 koneksi simultan.
            </p>
          </div>
          {showSetupGuide ? (
            <ChevronUp className="w-4 h-4 text-[#57534E] shrink-0" strokeWidth={1.75} />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#57534E] shrink-0" strokeWidth={1.75} />
          )}
        </button>

        {showSetupGuide && (
          <div className="px-5 pb-5 pt-2 border-t border-[#E7E5E4] space-y-3 text-xs text-[#57534E] leading-relaxed">
            <ol className="list-decimal pl-5 space-y-2.5 text-[#1C1917]">
              <li>
                <strong>Daftar akun Ably gratis:</strong> Buka{' '}
                <span className="font-mono text-blue-700">https://ably.com/signup</span> dan daftar dengan email atau akun Google/GitHub (pilih paket <strong>Free</strong>).
              </li>
              <li>
                <strong>Buat App baru:</strong> Di Dashboard Ably, klik <strong>Create New App</strong>, beri nama <span className="font-mono">kasirakun-umkm</span>, lalu klik Create.
              </li>
              <li>
                <strong>Salin Root API Key:</strong> Masuk ke tab <strong>API Keys</strong> di dalam App tersebut, klik tombol <strong>Copy</strong> pada kunci <em>Root</em> (formatnya <span className="font-mono">appId.keyId:secretKey</span>). Pastikan izin <em>publish, subscribe, history, stats</em> aktif (default Root key sudah aktif semua).
              </li>
              <li>
                <strong>Aktifkan Persist Messages (Opsional untuk Catch-Up 24 Jam):</strong> Di tab <strong>Settings -&gt; Channel rules</strong>, tambahkan rule untuk namespace <span className="font-mono">kasirakun</span> lalu centang <strong>Persist last message / Persisted history</strong> agar HP yang baru dibuka siang/sore tetap menarik riwayat transaksi hari ini.
              </li>
              <li>
                <strong>Pasang di Vercel &amp; Redeploy:</strong> Buka Vercel Project -&gt; <strong>Settings -&gt; Environment Variables</strong>, tambahkan variabel <span className="font-mono font-semibold">ABLY_API_KEY</span> dengan isi key tadi (centang Production &amp; Preview), lalu klik <strong>Redeploy</strong>. Setelah selesai, klik tombol <strong>Uji Koneksi Ably</strong> di atas.
              </li>
            </ol>
            <p className="text-[11px] text-[#57534E] bg-[#FAFAF9] border border-[#E7E5E4] rounded-lg p-3">
              <strong>Keamanan Terverifikasi:</strong> <span className="font-mono">ABLY_API_KEY</span> hanya disimpan di server dan tidak pernah dikirim ke browser atau APK Android. Setiap perangkat hanya diberi token sementara (berlaku 50 menit) dengan izin baca khusus channel usahanya sendiri.
            </p>
          </div>
        )}
      </section>
        </>
      )}
    </div>
  );
};
