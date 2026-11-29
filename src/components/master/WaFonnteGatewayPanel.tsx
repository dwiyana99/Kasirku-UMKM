/**
 * Master Admin Panel — WhatsApp Fonnte Gateway & Tenant Shared Relay Policy
 * Allows Master Admin to:
 * 1. Store/rotate a global Master Fonnte Device Token (AES-256-GCM encrypted server-side, never returned in plaintext)
 * 2. Enable/disable Tenant Shared Relay ("Numpang WA Fonnte Master") for tenants with ADDON_WA_FONNTE
 * 3. Configure per-tenant daily relay quota and sender attribution footer
 * 4. Inspect today's relay volume per tenant
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  MessageCircle,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { MasterFonnteGatewayPublicConfig } from '../../types/domain';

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

  const headers = useMemo(
    () => ({
      'Content-Type': 'application/json',
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    }),
    [authToken]
  );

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
  }, [loadConfig]);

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
        throw new Error(data.error || 'Gagal menghapus token vault Master.');
      }
      setConfig(data.config);
      setFeedback({
        type: 'success',
        text: 'Token Fonnte di brankas server dihapus. Sistem memakai ENV FONNTE_TOKEN jika tersedia.',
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
              ? `Terpasang (${config.masterTokenSource === 'VAULT' ? 'Brankas Server' : 'ENV Server'})`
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
            Batas kuota: {config.dailyQuotaPerTenant} pesan / usaha / hari
          </p>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-5">
          <p className="text-xs font-medium text-stone-500">Total Relay Terkirim Hari Ini</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-stone-900 mt-1">
            {config.totalRelayedToday ?? 0}
          </p>
          <p className="text-xs text-stone-500 mt-1">
            Dari {usageEntries.length} usaha aktif memakai relay Master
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
                Tenant yang berlangganan Add-On WA Fonnte (Rp66.000/bulan) dapat memilih untuk
                menumpang nomor WA Fonnte Master Anda atau memakai akun Fonnte langganan sendiri.
                Token disimpan terenkripsi AES-256-GCM di sisi server dan tidak pernah dikirim ke browser.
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
              Jika aktif, tenant dengan Add-On WA Fonnte dapat langsung mengirim struk dan tagihan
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
              Mencegah satu tenant menghabiskan kuota atau memicu batas rate WhatsApp Master.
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
                <span>Hapus Token Brankas</span>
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
            Menyimpan di sini akan mengenkripsi token dengan AES-256-GCM di server.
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

      {/* Today's Tenant Relay Usage */}
      <section className="bg-white border border-stone-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-stone-200 flex items-center justify-between">
          <h3 className="text-sm font-bold text-stone-900">
            Pemakaian Numpang WA Fonnte Master Hari Ini
          </h3>
          <span className="text-xs font-mono tabular-nums text-stone-500">
            {usageEntries.length} tenant
          </span>
        </div>
        {usageEntries.length === 0 ? (
          <div className="p-6 text-center text-xs text-stone-500">
            Belum ada pesan relay yang dikirim oleh tenant hari ini.
          </div>
        ) : (
          <div className="divide-y divide-stone-100">
            {usageEntries.map(([tId, count]) => (
              <div
                key={tId}
                className="px-5 py-3 flex items-center justify-between gap-4 text-xs"
              >
                <span className="font-mono text-stone-800">{tId}</span>
                <span className="font-mono font-semibold tabular-nums text-emerald-700">
                  {count} / {config.dailyQuotaPerTenant} pesan
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
