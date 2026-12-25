import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Database,
  ExternalLink,
  KeyRound,
  Loader2,
  Radio,
  RefreshCw,
  Server,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type {
  EnvKeyState,
  EnvServiceCheckGroup,
  EnvVerificationReport,
} from '../../lib/security/env-verification';

interface BrowserSseProbeResult {
  status: 'IDLE' | 'TESTING' | 'CONNECTED' | 'FAILED';
  ablyEnabled: boolean | null;
  upstashEnabled: boolean | null;
  latencyMs: number | null;
  message: string;
  checkedAt: string | null;
}

interface EnvStatusCheckerPanelProps {
  authToken?: string;
  onOpenEnvSecrets?: () => void;
}

function getGroupBadgeClasses(status: EnvServiceCheckGroup['status']): string {
  switch (status) {
    case 'READY':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'PARTIAL':
      return 'bg-amber-50 text-amber-900 border-amber-200';
    case 'MISSING':
      return 'bg-rose-50 text-rose-800 border-rose-200';
    default:
      return 'bg-stone-100 text-stone-600 border-stone-200';
  }
}

function getKeyStateMeta(state: EnvKeyState): {
  label: string;
  badgeClass: string;
  dotClass: string;
} {
  if (state === 'ACTIVE') {
    return {
      label: 'Aktif',
      badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      dotClass: 'bg-emerald-600',
    };
  }
  if (state === 'PLACEHOLDER') {
    return {
      label: 'Perlu Diperbaiki',
      badgeClass: 'bg-amber-50 text-amber-900 border-amber-200',
      dotClass: 'bg-amber-500',
    };
  }
  return {
    label: 'Belum Diisi',
    badgeClass: 'bg-stone-100 text-stone-500 border-stone-200',
    dotClass: 'bg-stone-300',
  };
}

export function EnvStatusCheckerPanel({
  authToken,
  onOpenEnvSecrets,
}: EnvStatusCheckerPanelProps) {
  const [report, setReport] = useState<EnvVerificationReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [checkingWithDb, setCheckingWithDb] = useState(false);
  const [error, setError] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [sseProbe, setSseProbe] = useState<BrowserSseProbeResult>({
    status: 'IDLE',
    ablyEnabled: null,
    upstashEnabled: null,
    latencyMs: null,
    message: 'Menunggu uji koneksi langsung jalur Realtime...',
    checkedAt: null,
  });

  const runBrowserSseProbe = useCallback(() => {
    if (typeof window === 'undefined' || typeof EventSource === 'undefined') {
      setSseProbe({
        status: 'FAILED',
        ablyEnabled: null,
        upstashEnabled: null,
        latencyMs: null,
        message: 'Browser ini tidak mendukung EventSource (SSE).',
        checkedAt: new Date().toISOString(),
      });
      return;
    }

    setSseProbe({
      status: 'TESTING',
      ablyEnabled: null,
      upstashEnabled: null,
      latencyMs: null,
      message: 'Menguji koneksi langsung ke jalur Realtime (/api/realtime/events)...',
      checkedAt: null,
    });

    const startedAt = Date.now();
    const es = new EventSource('/api/realtime/events?channel=display:env-check-ping');
    let settled = false;

    const timeoutId = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      es.close();
      setSseProbe({
        status: 'FAILED',
        ablyEnabled: null,
        upstashEnabled: null,
        latencyMs: Date.now() - startedAt,
        message: 'Waktu habis saat menunggu respon SSE (5 detik). Periksa jaringan atau deployment Vercel.',
        checkedAt: new Date().toISOString(),
      });
    }, 5000);

    es.addEventListener('connected', (event: MessageEvent) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      const latencyMs = Date.now() - startedAt;
      let ablyEnabled = false;
      let upstashEnabled = false;
      try {
        const parsed = JSON.parse(String(event.data || '{}')) as {
          ablyEnabled?: boolean;
          upstashEnabled?: boolean;
        };
        ablyEnabled = Boolean(parsed.ablyEnabled);
        upstashEnabled = Boolean(parsed.upstashEnabled);
      } catch {
        ablyEnabled = false;
        upstashEnabled = false;
      }
      es.close();
      setSseProbe({
        status: 'CONNECTED',
        ablyEnabled,
        upstashEnabled,
        latencyMs,
        message: ablyEnabled
          ? `Jalur Realtime tersambung (${latencyMs} ms) dengan Ably Free Push AKTIF (0 query Neon DB, gate otomatis ≥2 perangkat).`
          : upstashEnabled
            ? `Jalur SSE tersambung (${latencyMs} ms) dengan cadangan Upstash Redis AKTIF (0 query Neon DB).`
            : `Jalur SSE tersambung (${latencyMs} ms) dalam mode memori server langsung (ABLY_API_KEY belum terbaca di server ini).`,
        checkedAt: new Date().toISOString(),
      });
    });

    es.onerror = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      es.close();
      setSseProbe({
        status: 'FAILED',
        ablyEnabled: null,
        upstashEnabled: null,
        latencyMs: Date.now() - startedAt,
        message: 'Gagal menyambung ke jalur Realtime (/api/realtime/events). Cek log server Vercel Anda.',
        checkedAt: new Date().toISOString(),
      });
    };
  }, []);

  const runVerification = useCallback(
    async (includeDbPing = false) => {
      if (includeDbPing) {
        setCheckingWithDb(true);
      } else {
        setLoading(true);
      }
      setError('');
      try {
        const res = await fetch('/api/master/env-secrets/verify-live', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          },
          body: JSON.stringify({ includeDbPing }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Gagal mengecek status variabel environment.');
        }
        setReport(data.report as EnvVerificationReport);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal mengecek status environment.');
      } finally {
        setLoading(false);
        setCheckingWithDb(false);
      }
    },
    [authToken],
  );

  useEffect(() => {
    void runVerification(false);
    runBrowserSseProbe();
  }, [runVerification, runBrowserSseProbe]);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedId(id);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === id ? null : prev));
    }, 2000);
  };

  const sseGroup = report?.groups.find((g) => g.id === 'SSE_UPSTASH');
  const sseLiveOk = Boolean(
    sseProbe.status === 'CONNECTED' &&
      (sseProbe.ablyEnabled || sseProbe.upstashEnabled) &&
      sseGroup?.liveTest?.ok,
  );

  return (
    <div data-testid="env-status-checker-panel" className="space-y-6">
      {/* Top Hero & Action Bar */}
      <section className="bg-white border border-stone-200 rounded-xl overflow-hidden">
        <div className="p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-stone-200">
          <div className="space-y-1 max-w-[68ch]">
            <div className="flex items-center gap-2 text-emerald-700 text-xs font-semibold">
              <Radio className="w-4 h-4" strokeWidth={1.75} />
              <span>Cek Status Variabel Vercel &amp; Koneksi Real-Time Ably</span>
            </div>
            <h2 className="text-base sm:text-lg font-bold text-stone-900 tracking-[-0.02em]">
              Pastikan Semua Pengaturan Server &amp; Ably Push Sudah Aktif Setelah Deploy
            </h2>
            <p className="text-xs text-stone-600 leading-relaxed">
              Pengecekan standar langsung menguji pembacaan variabel server dan koneksi Ably Free Push{' '}
              <strong>tanpa membangunkan database Neon</strong>. Gunakan tombol ping database hanya jika ingin
              mengetes sambungan SQL Neon secara langsung.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="btn-env-check-fast"
              disabled={loading || checkingWithDb}
              onClick={() => {
                void runVerification(false);
                runBrowserSseProbe();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors disabled:opacity-60"
            >
              {loading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.75} />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
              )}
              <span>Cek Cepat (Tanpa Bangunkan DB)</span>
            </button>

            <button
              type="button"
              data-testid="btn-env-check-with-db"
              disabled={loading || checkingWithDb}
              onClick={() => {
                void runVerification(true);
                runBrowserSseProbe();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-stone-800 bg-white hover:bg-stone-50 border border-stone-200 rounded-lg transition-colors disabled:opacity-60"
            >
              {checkingWithDb ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.75} />
              ) : (
                <Database className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
              )}
              <span>Cek Lengkap (+ Ping Neon DB)</span>
            </button>

            {onOpenEnvSecrets && (
              <button
                type="button"
                onClick={onOpenEnvSecrets}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-stone-700 bg-stone-100 hover:bg-stone-200 rounded-lg transition-colors"
              >
                <KeyRound className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Edit API Keys</span>
              </button>
            )}
          </div>
        </div>

        {/* 4 Clean Summary KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-stone-200 bg-stone-50/50">
          <div className="p-4 space-y-1">
            <p className="text-[11px] font-medium text-stone-500 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-stone-500" strokeWidth={1.75} />
              <span>Variabel Aktif di Server</span>
            </p>
            <p className="text-xl font-bold font-mono tabular-nums text-stone-900">
              {report ? report.summary.activeKeys : '—'}
              <span className="text-xs font-normal text-stone-400">
                {' '}
                / {report ? report.summary.totalKeys : 22}
              </span>
            </p>
            <p className="text-[11px] text-stone-500">
              Wajib terisi:{' '}
              <strong className="font-mono tabular-nums text-stone-800">
                {report ? `${report.summary.requiredActive}/${report.summary.requiredTotal}` : '—'}
              </strong>
            </p>
          </div>

          <div className="p-4 space-y-1">
            <p className="text-[11px] font-medium text-stone-500 flex items-center gap-1.5">
              <Radio className="w-3.5 h-3.5 text-stone-500" strokeWidth={1.75} />
              <span>Ably Push &amp; SSE (0-Query Neon)</span>
            </p>
            <p
              data-testid="env-check-sse-status"
              className={`text-sm font-bold ${
                sseLiveOk
                  ? 'text-emerald-700'
                  : sseProbe.status === 'CONNECTED'
                    ? 'text-amber-700'
                    : 'text-rose-700'
              }`}
            >
              {sseLiveOk
                ? sseProbe.ablyEnabled
                  ? 'Aktif Penuh (Ably Push)'
                  : 'Aktif (Cadangan Upstash)'
                : sseProbe.status === 'CONNECTED'
                  ? 'SSE Server · Ably Belum Diisi'
                  : sseProbe.status === 'TESTING'
                    ? 'Sedang Menguji...'
                    : 'Perlu Dicek'}
            </p>
            <p className="text-[11px] font-mono tabular-nums text-stone-500">
              {sseProbe.latencyMs !== null ? `Sambung Live: ${sseProbe.latencyMs} ms` : 'Menguji jalur live...'}
            </p>
          </div>

          <div className="p-4 space-y-1">
            <p className="text-[11px] font-medium text-stone-500 flex items-center gap-1.5">
              <Server className="w-3.5 h-3.5 text-stone-500" strokeWidth={1.75} />
              <span>Lingkungan &amp; Domain</span>
            </p>
            <p className="text-sm font-bold text-stone-900">
              {report ? report.runtimeLabel : 'Memeriksa...'}
            </p>
            <p className="text-[11px] font-mono text-stone-500 truncate">
              {report ? report.host : '—'}
            </p>
          </div>

          <div className="p-4 space-y-1">
            <p className="text-[11px] font-medium text-stone-500 flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-stone-500" strokeWidth={1.75} />
              <span>Status Database Neon</span>
            </p>
            <p className="text-sm font-bold text-stone-900">
              {report?.neonDbWokenDuringCheck ? 'Baru Saja Diuji (Ping SQL)' : 'Tetap Tidur (Hemat Kuota)'}
            </p>
            <p className="text-[11px] text-stone-500">
              {report?.checkedAt
                ? `Dicek pukul ${new Date(report.checkedAt).toLocaleTimeString('id-ID')}`
                : 'Belum dicek'}
            </p>
          </div>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 px-4 py-3 text-xs font-medium text-rose-900 bg-rose-50 border border-rose-200 rounded-xl"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void runVerification(false)}
            className="underline font-semibold shrink-0"
          >
            Coba Lagi
          </button>
        </div>
      )}

      {/* Live Browser SSE Stream Verification Card */}
      <section className="bg-white border border-stone-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          {sseProbe.status === 'CONNECTED' && sseProbe.upstashEnabled ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" strokeWidth={1.75} />
          ) : sseProbe.status === 'CONNECTED' ? (
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" strokeWidth={1.75} />
          ) : sseProbe.status === 'FAILED' ? (
            <XCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" strokeWidth={1.75} />
          ) : (
            <Loader2 className="w-5 h-5 text-emerald-600 animate-spin shrink-0 mt-0.5" strokeWidth={1.75} />
          )}
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-stone-900">
              Hasil Uji Langsung Jalur SSE dari Browser Anda
            </h3>
            <p className="text-xs text-stone-600 leading-relaxed">{sseProbe.message}</p>
            {report?.quickUrls.sseStreamTest && (
              <p className="text-[11px] font-mono text-stone-500 break-all">
                Jalur uji: {report.quickUrls.sseStreamTest}
              </p>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={runBrowserSseProbe}
          disabled={sseProbe.status === 'TESTING'}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-stone-800 bg-stone-50 hover:bg-stone-100 border border-stone-200 rounded-lg transition-colors shrink-0 disabled:opacity-60"
        >
          <Radio className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
          <span>Tes Ulang Jalur SSE</span>
        </button>
      </section>

      {/* 7 Grouped Service Verification Cards */}
      {loading && !report ? (
        <div className="bg-white border border-stone-200 rounded-xl p-8 flex items-center justify-center gap-2 text-xs text-stone-500">
          <Loader2 className="w-4 h-4 animate-spin text-emerald-700" strokeWidth={1.75} />
          <span>Memeriksa status seluruh variabel environment di server...</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          {(report?.groups ?? []).map((group) => (
            <section
              key={group.id}
              data-testid={`env-group-${group.id.toLowerCase()}`}
              className="bg-white border border-stone-200 rounded-xl overflow-hidden flex flex-col"
            >
              <div className="px-5 py-4 border-b border-stone-200 flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-stone-900">{group.title}</h3>
                  <p className="text-xs text-stone-500 leading-relaxed">{group.description}</p>
                </div>
                <span
                  className={`shrink-0 text-[11px] font-semibold px-2.5 py-1 rounded-lg border ${getGroupBadgeClasses(
                    group.status,
                  )}`}
                >
                  {group.statusLabel} ({group.readyCount}/{group.totalCount})
                </span>
              </div>

              {group.liveTest && (
                <div
                  className={`px-5 py-3 border-b border-stone-200 text-xs flex items-start gap-2 ${
                    group.liveTest.ok
                      ? 'bg-emerald-50/70 text-emerald-950'
                      : group.liveTest.tested
                        ? 'bg-rose-50/70 text-rose-950'
                        : 'bg-stone-50 text-stone-700'
                  }`}
                >
                  {group.liveTest.ok ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" strokeWidth={1.75} />
                  ) : group.liveTest.tested ? (
                    <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" strokeWidth={1.75} />
                  ) : (
                    <Activity className="w-4 h-4 text-stone-500 shrink-0 mt-0.5" strokeWidth={1.75} />
                  )}
                  <span className="leading-relaxed">{group.liveTest.summary}</span>
                </div>
              )}

              <div className="divide-y divide-stone-100 flex-1">
                {group.keys.map((item) => {
                  const meta = getKeyStateMeta(item.state);
                  return (
                    <div
                      key={item.key}
                      className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${meta.dotClass}`} />
                          <code className="font-mono font-bold text-stone-900 text-[11px]">
                            {item.key}
                          </code>
                          {item.required && (
                            <span className="text-[10px] font-semibold text-stone-500">· Wajib</span>
                          )}
                        </div>
                        <p className="text-[11px] text-stone-500 pl-4">{item.label}</p>
                        {item.state !== 'ACTIVE' && (
                          <p className="text-[11px] text-amber-800 pl-4">{item.note}</p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 pl-4 sm:pl-0 shrink-0">
                        <span className="font-mono text-[11px] text-stone-500 max-w-[160px] truncate">
                          {item.maskedPreview}
                        </span>
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="px-5 py-3 bg-stone-50/70 border-t border-stone-200 text-[11px] text-stone-600 leading-relaxed">
                <strong className="text-stone-800">Panduan:</strong> {group.actionHint}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* 3-Step Self-Check Guide */}
      <section className="bg-white border border-stone-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-stone-200">
          <h3 className="text-sm font-bold text-stone-900">
            Cara Pengecekan Mandiri Setelah Mengisi Environment Variables di Vercel
          </h3>
          <p className="text-xs text-stone-500 mt-0.5">
            Ikuti 3 langkah praktis berikut setiap kali menambah atau mengubah variabel di dashboard Vercel.
          </p>
        </div>

        <div className="p-5 grid grid-cols-1 lg:grid-cols-3 gap-5 text-xs">
          <div className="space-y-2 border border-stone-200 rounded-xl p-4 bg-stone-50/50">
            <p className="font-mono text-[11px] font-bold text-emerald-700">LANGKAH 1 · WAJIB REDEPLOY</p>
            <h4 className="font-bold text-stone-900">Simpan di Vercel lalu Klik Redeploy</h4>
            <p className="text-stone-600 leading-relaxed">
              Variabel baru di Vercel (<strong>Settings → Environment Variables</strong>) baru dibaca server
              setelah Anda menekan <strong>Deployments → Redeploy</strong> pada rilis terbaru. Setelah selesai,
              buka kembali menu ini lalu klik <strong>Cek Cepat</strong>.
            </p>
          </div>

          <div className="space-y-2.5 border border-stone-200 rounded-xl p-4 bg-stone-50/50">
            <p className="font-mono text-[11px] font-bold text-emerald-700">LANGKAH 2 · BUKA LINK UJI LANGSUNG</p>
            <h4 className="font-bold text-stone-900">Verifikasi Cepat via Browser</h4>
            <p className="text-stone-600 leading-relaxed">
              Buka link uji SSE di bawah dan pastikan tertulis{' '}
              <code className="font-mono bg-white border border-stone-200 px-1 py-0.5 rounded">
                &quot;upstashEnabled&quot;:true
              </code>
              . Untuk cek domain &amp; Google OAuth, buka link Diagnostik Auth.
            </p>
            {report && (
              <div className="space-y-2 pt-1">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleCopy('sseUrl', report.quickUrls.sseStreamTest)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-white hover:bg-stone-100 text-stone-800 border border-stone-200 rounded-lg"
                  >
                    {copiedId === 'sseUrl' ? (
                      <Check className="w-3 h-3 text-emerald-700" strokeWidth={1.75} />
                    ) : (
                      <ClipboardCopy className="w-3 h-3" strokeWidth={1.75} />
                    )}
                    <span>{copiedId === 'sseUrl' ? 'Tersalin' : 'Salin Link SSE'}</span>
                  </button>
                  <a
                    href={report.quickUrls.sseStreamTest}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg"
                  >
                    <span>Buka Uji SSE</span>
                    <ExternalLink className="w-3 h-3" strokeWidth={1.75} />
                  </a>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleCopy('diagUrl', report.quickUrls.authDiagnostics)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-white hover:bg-stone-100 text-stone-800 border border-stone-200 rounded-lg"
                  >
                    {copiedId === 'diagUrl' ? (
                      <Check className="w-3 h-3 text-emerald-700" strokeWidth={1.75} />
                    ) : (
                      <ClipboardCopy className="w-3 h-3" strokeWidth={1.75} />
                    )}
                    <span>{copiedId === 'diagUrl' ? 'Tersalin' : 'Salin Link Auth'}</span>
                  </button>
                  <a
                    href={report.quickUrls.authDiagnostics}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-stone-900 hover:bg-stone-800 text-white rounded-lg"
                  >
                    <span>Buka Diagnostik Auth</span>
                    <ExternalLink className="w-3 h-3" strokeWidth={1.75} />
                  </a>
                </div>
              </div>
            )}
          </div>

          <div className="space-y-2 border border-stone-200 rounded-xl p-4 bg-stone-50/50">
            <p className="font-mono text-[11px] font-bold text-emerald-700">LANGKAH 3 · TES NYATA 2 PERANGKAT</p>
            <h4 className="font-bold text-stone-900">Buktikan Real-Time &amp; Hemat Neon</h4>
            <p className="text-stone-600 leading-relaxed">
              Buka <strong>Kasir</strong> di HP/laptop A dan <strong>Layar Pelanggan / Dapur</strong> di perangkat B,
              lalu tambahkan 1 item. Layar B akan langsung berubah dalam 1–2 detik. Cek <strong>Upstash Console</strong>{' '}
              (muncul perintah <code className="font-mono">RPUSH/LRANGE</code>), sementara compute di{' '}
              <strong>Neon Console</strong> tetap bisa tidur (<em>Idle/Suspended</em>).
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
