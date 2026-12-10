/**
 * Master Admin Panel — WhatsApp Fonnte Gateway, Tenant Monthly Quotas & Web Logs
 * Allows Master Admin to:
 * 1. Store/rotate global Master Fonnte Device Token (encrypted server-side)
 * 2. Enable/disable Tenant Shared Relay & configure sender footer
 * 3. Review & approve/reject tenant quota increase requests and set custom monthly limits
 * 4. Inspect & download global Web WA Fonnte message logs (.log / .json)
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  KeyRound,
  MessageCircle,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import type {
  MasterFonnteGatewayPublicConfig,
  WaFonnteMessageLogEntry,
} from '../../types/domain';

interface WaFonnteGatewayPanelProps {
  authToken?: string;
}

export const WaFonnteGatewayPanel: React.FC<WaFonnteGatewayPanelProps> = ({ authToken }) => {
  const [config, setConfig] = useState<MasterFonnteGatewayPublicConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [allowRelay, setAllowRelay] = useState(true);
  const [dailyQuota, setDailyQuota] = useState('100');
  const [senderFooter, setSenderFooter] = useState('via KasirAkun UMKM');
  const [newToken, setNewToken] = useState('');

  // Custom monthly quota override per tenant
  const [overrideTenantId, setOverrideTenantId] = useState('');
  const [overrideLimit, setOverrideLimit] = useState('5000');
  const [quotaBusyId, setQuotaBusyId] = useState<string | null>(null);

  // Global web message logs
  const [webLogs, setWebLogs] = useState<WaFonnteMessageLogEntry[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [downloadingFormat, setDownloadingFormat] = useState<'log' | 'json' | null>(null);

  const headers = useMemo(
    () => ({
      'Content-Type': 'application/json',
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    }),
    [authToken]
  );

  const loadGlobalLogs = useCallback(async () => {
    if (!authToken) return;
    setLogsLoading(true);
    try {
      const res = await fetch('/api/whatsapp/fonnte/logs', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        logs?: WaFonnteMessageLogEntry[];
      };
      if (res.ok && Array.isArray(data.logs)) {
        setWebLogs(data.logs);
      }
    } catch {
      // Ignore transient log read errors
    } finally {
      setLogsLoading(false);
    }
  }, [authToken]);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/master/fonnte-config', { headers });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        config?: MasterFonnteGatewayPublicConfig;
        error?: string;
      };
      if (!res.ok || !data.config) {
        throw new Error(data.error || 'Gagal memuat konfigurasi WA Fonnte Master.');
      }
      setConfig(data.config);
      setAllowRelay(data.config.allowTenantMasterRelay);
      setDailyQuota(String(data.config.dailyQuotaPerTenant));
      setSenderFooter(data.config.masterSenderFooter || 'via KasirAkun UMKM');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat konfigurasi WA Fonnte Master.');
    } finally {
      setLoading(false);
    }
  }, [headers]);

  useEffect(() => {
    void loadConfig();
    void loadGlobalLogs();
  }, [loadConfig, loadGlobalLogs]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    const parsedQuota = Math.max(5, Math.min(5000, Number.parseInt(dailyQuota, 10) || 100));
    try {
      const res = await fetch('/api/master/fonnte-config', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          allowTenantMasterRelay: allowRelay,
          dailyQuotaPerTenant: parsedQuota,
          masterSenderFooter: senderFooter.trim() || 'via KasirAkun UMKM',
          ...(newToken.trim() ? { newMasterToken: newToken.trim() } : {}),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        config?: MasterFonnteGatewayPublicConfig;
        error?: string;
      };
      if (!res.ok || !data.config) {
        throw new Error(data.error || 'Gagal menyimpan pengaturan WA Fonnte Master.');
      }
      setConfig(data.config);
      setNewToken('');
      setFeedback({
        type: 'success',
        text: 'Pengaturan WA Fonnte Master & kebijakan numpang tenant berhasil disimpan.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleClearVaultToken = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/master/fonnte-config', {
        method: 'POST',
        headers,
        body: JSON.stringify({ clearMasterToken: true }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        config?: MasterFonnteGatewayPublicConfig;
        error?: string;
      };
      if (!res.ok || !data.config) {
        throw new Error(data.error || 'Gagal menghapus token server Master.');
      }
      setConfig(data.config);
      setFeedback({
        type: 'success',
        text: 'Token Fonnte di server dihapus. Sistem memakai ENV FONNTE_TOKEN jika tersedia.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menghapus token.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleQuotaAction = async (params: {
    tenantId: string;
    monthlyLimit: number;
    requestId?: string;
    action: 'APPROVE' | 'REJECT' | 'SET_LIMIT';
    adminNote?: string;
  }) => {
    setQuotaBusyId(params.requestId ?? params.tenantId);
    setFeedback(null);
    try {
      const res = await fetch('/api/master/fonnte-quota', {
        method: 'PATCH',
        headers,
        body: JSON.stringify(params),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        config?: MasterFonnteGatewayPublicConfig;
        error?: string;
      };
      if (!res.ok || !data.config) {
        throw new Error(data.error || 'Gagal memperbarui kuota bulanan usaha.');
      }
      setConfig(data.config);
      setFeedback({
        type: 'success',
        text:
          params.action === 'REJECT'
            ? `Permintaan tambah limit usaha ${params.tenantId} ditolak.`
            : `Kuota WA Fonnte usaha ${params.tenantId} diperbarui ke ${params.monthlyLimit.toLocaleString('id-ID')} pesan/bulan.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal memperbarui kuota.',
      });
    } finally {
      setQuotaBusyId(null);
    }
  };

  const handleSetManualLimit = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = overrideTenantId.trim();
    const parsedLimit = Number.parseInt(overrideLimit, 10);
    if (!target || !Number.isFinite(parsedLimit) || parsedLimit < 100) {
      setFeedback({
        type: 'error',
        text: 'Isi ID Tenant dan jumlah kuota bulanan minimal 100 pesan.',
      });
      return;
    }
    await handleQuotaAction({
      tenantId: target,
      monthlyLimit: parsedLimit,
      action: 'SET_LIMIT',
    });
    setOverrideTenantId('');
  };

  const handleDownloadGlobalLog = async (format: 'log' | 'json') => {
    if (!authToken) return;
    setDownloadingFormat(format);
    try {
      const res = await fetch(`/api/whatsapp/fonnte/logs/download?format=${format}`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) {
        setFeedback({ type: 'error', text: 'Gagal mengunduh file log WA Fonnte.' });
        return;
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `wa-fonnte-web-all.${format}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch {
      setFeedback({ type: 'error', text: 'Koneksi gagal saat mengunduh log WA Fonnte.' });
    } finally {
      setDownloadingFormat(null);
    }
  };

  if (loading) {
    return (
      <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-4 animate-pulse">
        <div className="h-5 w-64 bg-stone-200 rounded" />
        <div className="h-24 w-full bg-stone-100 rounded-lg" />
        <div className="h-24 w-full bg-stone-100 rounded-lg" />
      </div>
    );
  }

  if (error || !config) {
    return (
      <div className="bg-white border border-rose-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" strokeWidth={1.75} />
          <div>
            <p className="text-sm font-bold text-stone-900">Gagal Memuat Konfigurasi WA Fonnte</p>
            <p className="text-xs text-stone-600 mt-0.5">{error}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadConfig()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-stone-800 bg-stone-100 hover:bg-stone-200 rounded-lg"
        >
          <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
          <span>Muat Ulang</span>
        </button>
      </div>
    );
  }

  const usageEntries = Object.entries(config.todayUsageByTenant ?? {});
  const monthlyUsageEntries = Object.entries(config.monthlyUsageByTenant ?? {});
  const quotaRequests = config.quotaRequests ?? [];

  return (
    <div data-testid="master-fonnte-gateway-panel" className="space-y-6">
      {feedback && (
        <div
          role="status"
          data-testid="master-fonnte-feedback"
          className={`rounded-xl border px-4 py-3 text-xs font-medium flex items-center gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" strokeWidth={1.75} />
          ) : (
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" strokeWidth={1.75} />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-stone-200 rounded-xl p-5">
          <p className="text-xs font-medium text-stone-500">Status Token Fonnte Master</p>
          <p
            data-testid="master-fonnte-token-status"
            className={`text-base font-bold mt-1 ${
              config.masterTokenConfigured ? 'text-emerald-700' : 'text-amber-700'
            }`}
          >
            {config.masterTokenConfigured
              ? `Terpasang (${config.masterTokenSource === 'VAULT' ? 'Server Terenkripsi' : 'ENV Server'})`
              : 'Belum Diisi (Mode Sandbox)'}
          </p>
          <p className="text-xs font-mono text-stone-500 mt-1">
            {config.masterMaskedToken ? `Token: ${config.masterMaskedToken}` : 'Isi token di bawah untuk kirim live'}
          </p>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-5">
          <p className="text-xs font-medium text-stone-500">Status Numpang Tenant (Shared Relay)</p>
          <p
            data-testid="master-fonnte-relay-status"
            className={`text-base font-bold mt-1 ${
              config.allowTenantMasterRelay ? 'text-emerald-700' : 'text-stone-700'
            }`}
          >
            {config.allowTenantMasterRelay ? 'Diizinkan untuk Add-On WA' : 'Dinonaktifkan'}
          </p>
          <p className="text-xs text-stone-500 mt-1 font-mono tabular-nums">
            Batas harian relay: {config.dailyQuotaPerTenant} pesan/hari · Permintaan baru:{' '}
            {config.pendingQuotaRequestsCount ?? 0}
          </p>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-5">
          <p className="text-xs font-medium text-stone-500">Total Relay Terkirim Hari Ini</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-stone-900 mt-1">
            {config.totalRelayedToday ?? 0}
          </p>
          <p className="text-xs text-stone-500 mt-1">
            Dari {usageEntries.length} usaha memakai relay · {monthlyUsageEntries.length} usaha aktif bulan ini
          </p>
        </div>
      </div>

      {/* Main Configuration Form */}
      <form
        onSubmit={(e) => void handleSave(e)}
        className="bg-white border border-stone-200 rounded-xl p-6 space-y-6"
      >
        <div className="flex items-start justify-between gap-4 border-b border-stone-200 pb-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0">
              <MessageCircle className="w-5 h-5" strokeWidth={1.75} />
            </div>
            <div>
              <h2 className="text-base font-bold text-stone-900">
                Pengaturan WA Fonnte Master &amp; Izin Numpang User
              </h2>
              <p className="text-xs text-stone-600 mt-0.5 max-w-[65ch] leading-relaxed">
                Usaha yang berlangganan Add-On WA Otomatis (Rp35.000/bln untuk 1.000 pesan atau Rp70.000/bln untuk 10.000 pesan) dapat menumpang perangkat WA Fonnte Master atau memakai token Fonnte sendiri.
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg shrink-0">
            <ShieldCheck className="w-3.5 h-3.5" strokeWidth={1.75} />
            Server-Only Vault
          </span>
        </div>

        {/* Toggle Allow Tenant Shared Relay */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl border border-stone-200 bg-stone-50/70">
          <div className="space-y-0.5">
            <p className="text-sm font-semibold text-stone-900">
              Izinkan User Numpang WA Fonnte Master Admin
            </p>
            <p className="text-xs text-stone-600 max-w-[60ch]">
              Jika aktif, usaha dengan Add-On WA Otomatis dapat langsung mengirim struk dan tagihan
              lewat perangkat WA Fonnte Master tanpa perlu daftar Fonnte sendiri.
            </p>
          </div>
          <label className="inline-flex items-center gap-2.5 cursor-pointer shrink-0">
            <input
              type="checkbox"
              data-testid="master-allow-relay-checkbox"
              checked={allowRelay}
              onChange={(e) => setAllowRelay(e.target.checked)}
              className="w-4 h-4 rounded border-stone-300 text-emerald-600 focus:ring-emerald-600"
            />
            <span className="text-xs font-semibold text-stone-800">
              {allowRelay ? 'Diizinkan (Aktif)' : 'Nonaktif'}
            </span>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label
              htmlFor="master-fonnte-quota"
              className="block text-xs font-semibold text-stone-700 mb-1.5"
            >
              Kuota Relay Harian per Usaha (Pesan / Hari)
            </label>
            <input
              id="master-fonnte-quota"
              data-testid="master-fonnte-quota-input"
              type="number"
              min={5}
              max={5000}
              value={dailyQuota}
              onChange={(e) => setDailyQuota(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums text-stone-900 bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
            />
            <p className="text-[11px] text-stone-500 mt-1">
              Mencegah satu usaha menghabiskan kuota atau memicu batas rate WhatsApp Master.
            </p>
          </div>

          <div>
            <label
              htmlFor="master-fonnte-footer"
              className="block text-xs font-semibold text-stone-700 mb-1.5"
            >
              Label Atribusi Pengirim (Footer Relay)
            </label>
            <input
              id="master-fonnte-footer"
              data-testid="master-fonnte-footer-input"
              type="text"
              maxLength={80}
              value={senderFooter}
              onChange={(e) => setSenderFooter(e.target.value)}
              placeholder="via KasirAkun UMKM"
              className="w-full px-3 py-2 text-sm text-stone-900 bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
            />
            <p className="text-[11px] text-stone-500 mt-1">
              Otomatis ditambahkan di bawah pesan relay agar pembeli tahu nama toko pengirimnya.
            </p>
          </div>
        </div>

        {/* Master Fonnte Device Token */}
        <div className="space-y-2 pt-2 border-t border-stone-200">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="master-fonnte-token"
              className="text-xs font-semibold text-stone-700 inline-flex items-center gap-1.5"
            >
              <KeyRound className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
              <span>Token Perangkat WA Fonnte Master (md.fonnte.com)</span>
            </label>
            {config.masterTokenSource === 'VAULT' && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleClearVaultToken()}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 hover:text-rose-800"
              >
                <Trash2 className="w-3 h-3" strokeWidth={1.75} />
                <span>Hapus Token Tersimpan</span>
              </button>
            )}
          </div>
          <input
            id="master-fonnte-token"
            data-testid="master-fonnte-token-input"
            type="password"
            autoComplete="off"
            value={newToken}
            onChange={(e) => setNewToken(e.target.value)}
            placeholder={
              config.masterMaskedToken
                ? `Tersimpan: ${config.masterMaskedToken} (kosongkan jika tidak mengganti)`
                : 'Tempel Device Token Fonnte Master di sini...'
            }
            className="w-full px-3 py-2 text-sm font-mono text-stone-900 bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
          />
          <p className="text-[11px] text-stone-500">
            Token ini dapat juga diisi melalui variabel environment <span className="font-mono">FONNTE_TOKEN</span>.
          </p>
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="submit"
            disabled={saving}
            data-testid="master-fonnte-save-btn"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-lg transition-colors"
          >
            <Save className="w-4 h-4" strokeWidth={1.75} />
            <span>{saving ? 'Menyimpan...' : 'Simpan Konfigurasi WA Master'}</span>
          </button>
        </div>
      </form>

      {/* Tenant Monthly Quota Requests & Custom Override */}
      <section
        data-testid="master-fonnte-quota-requests"
        className="bg-white border border-stone-200 rounded-xl p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-3">
          <div>
            <h3 className="text-sm font-bold text-stone-900">
              Permintaan Tambah Limit &amp; Kuota Bulanan Usaha
            </h3>
            <p className="text-xs text-stone-500">
              Setujui permintaan tambah limit dari pengguna atau atur limit bulanan khusus untuk usaha tertentu.
            </p>
          </div>
          <span className="text-xs font-mono font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg">
            {config.pendingQuotaRequestsCount ?? 0} menunggu
          </span>
        </div>

        {quotaRequests.length === 0 ? (
          <p className="text-xs text-stone-500">
            Belum ada permintaan penambahan limit pesan dari pengguna.
          </p>
        ) : (
          <div className="divide-y divide-stone-100 border border-stone-200 rounded-xl overflow-hidden">
            {quotaRequests.map((reqItem) => {
              const isBusy = quotaBusyId === reqItem.id;
              return (
                <div
                  key={reqItem.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white text-xs"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-stone-900">{reqItem.tenantName}</span>
                      <span className="font-mono text-[11px] text-stone-500">{reqItem.tenantId}</span>
                      <span
                        className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${
                          reqItem.status === 'PENDING'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : reqItem.status === 'APPROVED'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-rose-50 text-rose-800 border-rose-200'
                        }`}
                      >
                        {reqItem.status}
                      </span>
                    </div>
                    <p className="text-stone-700 font-mono tabular-nums">
                      Limit saat ini: {reqItem.currentLimit.toLocaleString('id-ID')} → Minta:{' '}
                      <strong>{reqItem.requestedLimit.toLocaleString('id-ID')} pesan/bulan</strong>
                    </p>
                    <p className="text-stone-600">Alasan: {reqItem.reason}</p>
                  </div>

                  {reqItem.status === 'PENDING' && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        data-testid={`approve-quota-${reqItem.id}`}
                        onClick={() =>
                          void handleQuotaAction({
                            tenantId: reqItem.tenantId,
                            monthlyLimit: reqItem.requestedLimit,
                            requestId: reqItem.id,
                            action: 'APPROVE',
                          })
                        }
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Setujui</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void handleQuotaAction({
                            tenantId: reqItem.tenantId,
                            monthlyLimit: reqItem.currentLimit,
                            requestId: reqItem.id,
                            action: 'REJECT',
                          })
                        }
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg disabled:opacity-50"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Tolak</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Manual Per-Tenant Limit Override */}
        <form
          onSubmit={(e) => void handleSetManualLimit(e)}
          className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end pt-2 border-t border-stone-200"
        >
          <div className="sm:col-span-5">
            <label htmlFor="override-tenant-id" className="block text-[11px] font-semibold text-stone-700 mb-1">
              ID Usaha (Tenant ID)
            </label>
            <input
              id="override-tenant-id"
              data-testid="master-override-tenant-input"
              type="text"
              value={overrideTenantId}
              onChange={(e) => setOverrideTenantId(e.target.value)}
              placeholder="Contoh: tenant-warung-01"
              className="w-full px-3 py-2 text-xs font-mono bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>
          <div className="sm:col-span-4">
            <label htmlFor="override-monthly-limit" className="block text-[11px] font-semibold text-stone-700 mb-1">
              Limit Pesan Bulanan Baru
            </label>
            <input
              id="override-monthly-limit"
              data-testid="master-override-limit-input"
              type="number"
              min={100}
              max={500000}
              value={overrideLimit}
              onChange={(e) => setOverrideLimit(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>
          <div className="sm:col-span-3">
            <button
              type="submit"
              disabled={quotaBusyId !== null}
              data-testid="master-override-limit-btn"
              className="w-full py-2 px-3 text-xs font-semibold text-white bg-stone-900 hover:bg-stone-800 rounded-lg disabled:opacity-50"
            >
              Terapkan Limit
            </button>
          </div>
        </form>
      </section>

      {/* Today's & Monthly Tenant Usage */}
      <section className="bg-white border border-stone-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-stone-200 flex items-center justify-between">
          <h3 className="text-sm font-bold text-stone-900">
            Pemakaian Numpang WA Fonnte Master Hari Ini &amp; Bulan Ini
          </h3>
          <span className="text-xs font-mono tabular-nums text-stone-500">
            {monthlyUsageEntries.length} usaha aktif bulan ini
          </span>
        </div>
        {usageEntries.length === 0 && monthlyUsageEntries.length === 0 ? (
          <div className="p-6 text-center text-xs text-stone-500">
            Belum ada pesan yang dikirim melalui WA Fonnte Gateway.
          </div>
        ) : (
          <div className="divide-y divide-stone-100">
            {Array.from(new Set([...usageEntries.map(([id]) => id), ...monthlyUsageEntries.map(([id]) => id)])).map(
              (tId) => {
                const todayCnt = config.todayUsageByTenant?.[tId] ?? 0;
                const monthCnt = config.monthlyUsageByTenant?.[tId] ?? 0;
                const monthCap = config.tenantMonthlyQuotas?.[tId]?.monthlyLimit ?? 1000;
                return (
                  <div
                    key={tId}
                    className="px-5 py-3 flex flex-wrap items-center justify-between gap-4 text-xs"
                  >
                    <span className="font-mono text-stone-800">{tId}</span>
                    <span className="font-mono font-semibold tabular-nums text-emerald-700">
                      Hari ini: {todayCnt}/{config.dailyQuotaPerTenant} · Bulan ini: {monthCnt}/
                      {monthCap.toLocaleString('id-ID')} pesan
                    </span>
                  </div>
                );
              }
            )}
          </div>
        )}
      </section>

      {/* Global Web Message Logs & File Download */}
      <section
        data-testid="master-fonnte-web-logs"
        className="bg-white border border-stone-200 rounded-xl overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-stone-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-emerald-700" strokeWidth={1.75} />
            <div>
              <h3 className="text-sm font-bold text-stone-900">
                File Log Pesan Web WA Fonnte (Semua Usaha)
              </h3>
              <p className="text-[11px] text-stone-500">
                Tersimpan permanen di server untuk audit pengiriman dan kuota pesan web.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadGlobalLogs()}
              disabled={logsLoading}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-stone-700 bg-stone-100 hover:bg-stone-200 rounded-lg"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${logsLoading ? 'animate-spin' : ''}`} />
              <span>Segarkan</span>
            </button>
            <button
              type="button"
              data-testid="master-download-wa-log-btn"
              disabled={downloadingFormat !== null}
              onClick={() => void handleDownloadGlobalLog('log')}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Unduh .log</span>
            </button>
            <button
              type="button"
              data-testid="master-download-wa-json-btn"
              disabled={downloadingFormat !== null}
              onClick={() => void handleDownloadGlobalLog('json')}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-stone-700 bg-white hover:bg-stone-50 border border-stone-300 rounded-lg"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Unduh .json</span>
            </button>
          </div>
        </div>
        {webLogs.length === 0 ? (
          <div className="p-6 text-center text-xs text-stone-500">
            Belum ada catatan pengiriman pesan web WA Fonnte.
          </div>
        ) : (
          <div className="max-h-72 overflow-y-auto divide-y divide-stone-100">
            {webLogs.slice(0, 40).map((entry) => (
              <div key={entry.id} className="px-5 py-3 text-xs space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-stone-900">{entry.tenantName}</span>
                    <span className="font-mono text-stone-500">→ {entry.targetPhone}</span>
                    <span className="px-2 py-0.5 rounded bg-stone-100 text-[10px] font-semibold text-stone-700">
                      {entry.dispatchMode}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-stone-500 tabular-nums">
                    {entry.monthlyUsedAfter}/{entry.monthlyLimitSnapshot} ·{' '}
                    {new Date(entry.createdAt).toLocaleString('id-ID')}
                  </span>
                </div>
                <p className="text-[11px] text-stone-600 line-clamp-1">{entry.detail}</p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

