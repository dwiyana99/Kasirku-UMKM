/**
 * Tenant WhatsApp Channel Selector (Settings -> Pembayaran & WhatsApp)
 * Lets each UMKM choose cleanly between:
 * 1. WA_ME_DIRECT (Gratis di semua paket, membuka WhatsApp pemilik langsung)
 * 2. FONNTE_MASTER (Numpang WA Fonnte Master Admin — Add-On WA Otomatis mulai Rp35.000/bln)
 * 3. FONNTE_OWN (WA Fonnte Langganan Sendiri — Add-On WA Otomatis + token pribadi terenkripsi di server)
 * Also monitors monthly Fonnte quota (1.000 / 10.000 pesan), quota increase requests, and web message logs.
 */

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  Gauge,
  KeyRound,
  Lock,
  MessageCircle,
  RefreshCw,
  Save,
  Send,
  Server,
  Smartphone,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type {
  TenantFonntePublicConfig,
  WaFonnteMessageLogEntry,
  WhatsappChannelPreference,
} from '../../types/domain';

interface TenantWaChannelPanelProps {
  onNotice: (message: string) => void;
}

export const TenantWaChannelPanel: React.FC<TenantWaChannelPanelProps> = ({ onNotice }) => {
  const {
    activeWorkspace,
    session,
    hasAddOn,
    activateAddOn,
    updateTenantRegionalAndWa,
    navigate,
  } = useApp();

  const tenantId = activeWorkspace.tenant.id;
  const isDemo = activeWorkspace.tenant.accountScope === 'DEMO';
  const hasFonnteAddOn = hasAddOn('ADDON_WA_FONNTE') || session.role === 'MASTER_ADMIN';

  const [serverConfig, setServerConfig] = useState<TenantFonntePublicConfig | null>(null);
  const [selectedMode, setSelectedMode] = useState<WhatsappChannelPreference>(
    activeWorkspace.tenant.settings?.whatsappChannelMode ??
      (hasFonnteAddOn ? 'FONNTE_MASTER' : 'WA_ME_DIRECT')
  );
  const [ownTokenInput, setOwnTokenInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Quota increase request state
  const [requestFormOpen, setRequestFormOpen] = useState(false);
  const [requestedLimitInput, setRequestedLimitInput] = useState('5000');
  const [requestReasonInput, setRequestReasonInput] = useState('');
  const [requestSubmitting, setRequestSubmitting] = useState(false);
  const [requestSuccessMsg, setRequestSuccessMsg] = useState<string | null>(null);

  // Web message logs state
  const [webLogs, setWebLogs] = useState<WaFonnteMessageLogEntry[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [downloadingFormat, setDownloadingFormat] = useState<'log' | 'json' | null>(null);

  const loadConfig = useCallback(async () => {
    if (!session.token) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/tenant/fonnte-config?tenantId=${encodeURIComponent(tenantId)}`,
        {
          headers: { Authorization: `Bearer ${session.token}` },
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        config?: TenantFonntePublicConfig;
      };
      if (res.ok && data.config) {
        setServerConfig(data.config);
        setSelectedMode(
          activeWorkspace.tenant.settings?.whatsappChannelMode ?? data.config.channelMode
        );
      }
    } catch {
      // Offline fallback: retain local preference seamlessly
    } finally {
      setLoading(false);
    }
  }, [activeWorkspace.tenant.settings?.whatsappChannelMode, session.token, tenantId]);

  const loadLogs = useCallback(async () => {
    if (!session.token || !hasFonnteAddOn) return;
    setLogsLoading(true);
    try {
      const res = await fetch(
        `/api/whatsapp/fonnte/logs?tenantId=${encodeURIComponent(tenantId)}`,
        { headers: { Authorization: `Bearer ${session.token}` } }
      );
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
  }, [hasFonnteAddOn, session.token, tenantId]);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  useEffect(() => {
    if (hasFonnteAddOn) {
      void loadLogs();
    }
  }, [hasFonnteAddOn, loadLogs]);

  const handleSaveChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (selectedMode !== 'WA_ME_DIRECT' && !hasFonnteAddOn) {
      setErrorMsg(
        'Untuk memakai WA Fonnte Master maupun WA Fonnte sendiri, aktifkan Add-On WA Otomatis (Rp35.000/bln 1.000 pesan atau Rp70.000/bln 10.000 pesan) terlebih dahulu.'
      );
      return;
    }

    if (
      selectedMode === 'FONNTE_MASTER' &&
      serverConfig &&
      !serverConfig.masterRelayAllowed &&
      session.role !== 'MASTER_ADMIN'
    ) {
      setErrorMsg(
        'Master Admin sedang menonaktifkan fitur numpang WA Fonnte Master. Gunakan WA Fonnte sendiri atau wa.me.'
      );
      return;
    }

    setSaving(true);
    try {
      if (session.token) {
        const res = await fetch('/api/tenant/fonnte-config', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.token}`,
          },
          body: JSON.stringify({
            tenantId,
            channelMode: selectedMode,
            ...(selectedMode === 'FONNTE_OWN' && ownTokenInput.trim()
              ? { newOwnToken: ownTokenInput.trim() }
              : {}),
            demoAddOnActivated: isDemo && hasFonnteAddOn,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          config?: TenantFonntePublicConfig;
          error?: string;
        };
        if (!res.ok || !data.ok) {
          setErrorMsg(data.error || 'Gagal menyimpan pengaturan saluran WhatsApp.');
          setSaving(false);
          return;
        }
        if (data.config) {
          setServerConfig(data.config);
        }
      }

      updateTenantRegionalAndWa({ whatsappChannelMode: selectedMode });
      setOwnTokenInput('');
      const modeName =
        selectedMode === 'WA_ME_DIRECT'
          ? 'WhatsApp Langsung (wa.me · Gratis)'
          : selectedMode === 'FONNTE_MASTER'
          ? 'Numpang WA Fonnte Master Admin'
          : 'WA Fonnte Langganan Sendiri';
      onNotice(`Saluran pengiriman WhatsApp disimpan ke mode: ${modeName}.`);
    } catch {
      setErrorMsg('Gagal terhubung ke server. Periksa jaringan lalu coba simpan lagi.');
    } finally {
      setSaving(false);
    }
  };

  const handleClearOwnToken = async () => {
    if (!session.token) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/tenant/fonnte-config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.token}`,
        },
        body: JSON.stringify({
          tenantId,
          channelMode: selectedMode,
          clearOwnToken: true,
          demoAddOnActivated: isDemo && hasFonnteAddOn,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        config?: TenantFonntePublicConfig;
      };
      if (res.ok && data.config) {
        setServerConfig(data.config);
        onNotice('Token WA Fonnte pribadi berhasil dihapus dari server.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleRequestExtraQuota = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session.token) return;
    const parsedLimit = Number.parseInt(requestedLimitInput, 10);
    if (!Number.isFinite(parsedLimit) || parsedLimit < 1500) {
      setErrorMsg('Masukkan jumlah limit yang diinginkan minimal 1.500 pesan/bulan.');
      return;
    }
    if (requestReasonInput.trim().length < 5) {
      setErrorMsg('Tuliskan alasan singkat kebutuhan penambahan limit pesan (min. 5 karakter).');
      return;
    }
    setErrorMsg(null);
    setRequestSuccessMsg(null);
    setRequestSubmitting(true);
    try {
      const res = await fetch('/api/whatsapp/fonnte/request-quota', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.token}`,
        },
        body: JSON.stringify({
          tenantId,
          requestedLimit: parsedLimit,
          reason: requestReasonInput.trim(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'Gagal mengirim pengajuan tambah limit ke Master Admin.');
        return;
      }
      setRequestFormOpen(false);
      setRequestReasonInput('');
      setRequestSuccessMsg(
        `Pengajuan tambah limit ke ${parsedLimit.toLocaleString('id-ID')} pesan/bulan berhasil dikirim ke Master Admin.`
      );
      await loadConfig();
    } catch {
      setErrorMsg('Tidak dapat terhubung ke server saat mengajukan tambah limit.');
    } finally {
      setRequestSubmitting(false);
    }
  };

  const handleDownloadLogFile = async (format: 'log' | 'json') => {
    if (!session.token) return;
    setDownloadingFormat(format);
    try {
      const res = await fetch(
        `/api/whatsapp/fonnte/logs/download?tenantId=${encodeURIComponent(tenantId)}&format=${format}`,
        { headers: { Authorization: `Bearer ${session.token}` } }
      );
      if (!res.ok) {
        setErrorMsg('Gagal mengunduh file log pesan WhatsApp.');
        return;
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `wa-fonnte-web-${tenantId}.${format}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch {
      setErrorMsg('Koneksi gagal saat mengunduh log pesan WhatsApp.');
    } finally {
      setDownloadingFormat(null);
    }
  };

  const masterRelayAllowed = serverConfig?.masterRelayAllowed ?? true;
  const monthlyUsed = serverConfig?.monthlyUsed ?? 0;
  const monthlyQuota =
    serverConfig?.monthlyQuota ??
    activeWorkspace.tenant.settings?.waFonnteMonthlyLimit ??
    (activeWorkspace.tenant.settings?.waFonnteQuotaTier === '10000' ? 10000 : 1000);
  const usagePct = monthlyQuota > 0 ? Math.min(100, Math.round((monthlyUsed / monthlyQuota) * 100)) : 0;
  const isLowQuota = Boolean(serverConfig?.lowQuotaWarning || (usagePct >= 80 && monthlyUsed < monthlyQuota));
  const isExhaustedQuota = Boolean(serverConfig?.quotaExhausted || (hasFonnteAddOn && monthlyUsed >= monthlyQuota));

  return (
    <section
      data-testid="wa-channel-selector"
      className="bg-white border border-stone-200 rounded-xl p-6 space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-base font-bold text-stone-900">
            Pilihan Saluran Kirim Rincian Transaksi WhatsApp
          </h2>
          <p className="text-xs text-stone-600 max-w-[65ch] leading-relaxed">
            Pilih cara mengirim struk &amp; rincian pesanan ke pelanggan: gratis lewat{' '}
            <span className="font-mono text-stone-800">wa.me</span>, numpang WA Fonnte Master
            Admin, atau memakai akun WA Fonnte langganan Anda sendiri.
          </p>
        </div>
        <span
          data-testid="wa-addon-status-label"
          className={`text-xs font-semibold whitespace-nowrap ${
            hasFonnteAddOn ? 'text-emerald-700' : 'text-stone-500'
          }`}
        >
          {hasFonnteAddOn
            ? `Add-On WA Aktif · ${monthlyQuota.toLocaleString('id-ID')} pesan/bln`
            : 'Add-On WA Otomatis: Rp35rb (1.000) / Rp70rb (10.000 pesan)'}
        </span>
      </div>

      {!hasFonnteAddOn && (
        <div
          data-testid="wa-channel-addon-upsell"
          className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" strokeWidth={1.75} />
            <div className="text-xs text-amber-950 leading-relaxed">
              <p className="font-semibold">
                Add-On WA Otomatis Fonnte mulai Rp35.000/bln (1.000 pesan) atau Rp70.000/bln (10.000 pesan)
              </p>
              <p className="text-amber-900/90 mt-0.5">
                Baik opsi <strong>Numpang WA Fonnte Master</strong> maupun{' '}
                <strong>WA Fonnte Langganan Sendiri</strong> memerlukan Add-On WA Otomatis. Jika butuh kuota lebih besar,
                Anda dapat mengajukan tambah limit ke Master Admin. Tanpa Add-On, Anda tetap bebas memakai{' '}
                <strong>wa.me</strong> gratis.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {isDemo && (
              <button
                type="button"
                data-testid="settings-demo-activate-fonnte-btn"
                onClick={() => {
                  activateAddOn('ADDON_WA_FONNTE');
                  onNotice(
                    'Simulasi Add-On WA Otomatis Fonnte (Rp35rb/bln · 1.000 pesan) diaktifkan pada usaha demo.'
                  );
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Coba Aktifkan (Demo)</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate('/billing')}
              className="px-3 py-2 text-xs font-semibold text-stone-800 bg-white hover:bg-stone-100 border border-stone-300 rounded-lg transition-colors whitespace-nowrap"
            >
              Tambah Add-On
            </button>
          </div>
        </div>
      )}

      {/* Monthly Fonnte Quota Monitoring Card & Request Form */}
      {hasFonnteAddOn && (
        <div
          data-testid="wa-monthly-quota-monitor"
          className={`rounded-xl border p-4 space-y-3 ${
            isExhaustedQuota
              ? 'border-rose-300 bg-rose-50/70'
              : isLowQuota
              ? 'border-amber-300 bg-amber-50/70'
              : 'border-stone-200 bg-stone-50/70'
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Gauge
                className={`w-4 h-4 shrink-0 mt-0.5 ${
                  isExhaustedQuota
                    ? 'text-rose-700'
                    : isLowQuota
                    ? 'text-amber-700'
                    : 'text-emerald-700'
                }`}
                strokeWidth={1.75}
              />
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-xs font-bold text-stone-900">
                    Pemakaian Kuota WA Fonnte Bulan Ini
                  </p>
                  <span className="text-[11px] font-semibold text-stone-600">
                    ({serverConfig?.quotaTier === '10000'
                      ? 'Paket 10.000 pesan · Rp70rb/bln'
                      : serverConfig?.quotaTier === 'CUSTOM'
                      ? 'Limit Kustom Master Admin'
                      : 'Paket 1.000 pesan · Rp35rb/bln'})
                  </span>
                </div>
                <p className="text-xs font-mono tabular-nums text-stone-700">
                  Terpakai{' '}
                  <strong>
                    {monthlyUsed.toLocaleString('id-ID')} / {monthlyQuota.toLocaleString('id-ID')}
                  </strong>{' '}
                  pesan ({usagePct}%)
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {serverConfig?.pendingQuotaRequest ? (
                <span
                  data-testid="wa-quota-pending-badge"
                  className="text-[11px] font-semibold px-2.5 py-1.5 rounded-lg bg-amber-100 text-amber-900 border border-amber-200"
                >
                  Menunggu Master Admin: minta{' '}
                  {serverConfig.pendingQuotaRequest.requestedLimit.toLocaleString('id-ID')} pesan
                </span>
              ) : (
                <button
                  type="button"
                  data-testid="wa-request-extra-quota-btn"
                  onClick={() => setRequestFormOpen((prev) => !prev)}
                  className="px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-white hover:bg-emerald-50 border border-emerald-300 rounded-lg transition-colors whitespace-nowrap"
                >
                  {requestFormOpen ? 'Tutup Form' : 'Ajukan Tambah Limit Pesan'}
                </button>
              )}
            </div>
          </div>

          <div className="w-full h-2 rounded-full bg-stone-200 overflow-hidden">
            <div
              className={`h-full transition-all ${
                isExhaustedQuota
                  ? 'bg-rose-600'
                  : isLowQuota
                  ? 'bg-amber-500'
                  : 'bg-emerald-600'
              }`}
              style={{ width: `${usagePct}%` }}
            />
          </div>

          {(isLowQuota || isExhaustedQuota) && (
            <p
              data-testid="wa-quota-warning-text"
              className={`text-xs font-medium ${
                isExhaustedQuota ? 'text-rose-800' : 'text-amber-900'
              }`}
            >
              {isExhaustedQuota
                ? 'Kuota pesan bulan ini sudah habis. Ajukan tambah limit ke Master Admin atau tingkatkan ke paket 10.000 pesan/bulan (Rp70rb) di menu Paket & Add-On.'
                : 'Pemakaian kuota sudah mencapai 80% ke atas. Segera ajukan tambah limit atau siapkan upgrade ke 10.000 pesan/bulan agar pengiriman nota tidak terhenti.'}
            </p>
          )}

          {requestSuccessMsg && (
            <div
              role="status"
              data-testid="wa-quota-request-success"
              className="flex items-center gap-2 text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" strokeWidth={1.75} />
              <span>{requestSuccessMsg}</span>
            </div>
          )}

          {requestFormOpen && (
            <form
              onSubmit={(e) => void handleRequestExtraQuota(e)}
              data-testid="wa-quota-request-form"
              className="pt-2 border-t border-stone-200 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
            >
              <div className="sm:col-span-4">
                <label
                  htmlFor="wa-requested-limit"
                  className="block text-[11px] font-semibold text-stone-700 mb-1"
                >
                  Target Limit Pesan / Bulan
                </label>
                <input
                  id="wa-requested-limit"
                  data-testid="wa-requested-limit-input"
                  type="number"
                  min={1500}
                  max={500000}
                  step={500}
                  required
                  value={requestedLimitInput}
                  onChange={(e) => setRequestedLimitInput(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <div className="sm:col-span-6">
                <label
                  htmlFor="wa-request-reason"
                  className="block text-[11px] font-semibold text-stone-700 mb-1"
                >
                  Alasan Kebutuhan Tambah Kuota
                </label>
                <input
                  id="wa-request-reason"
                  data-testid="wa-request-reason-input"
                  type="text"
                  required
                  value={requestReasonInput}
                  onChange={(e) => setRequestReasonInput(e.target.value)}
                  placeholder="Contoh: Promo akhir pekan atau transaksi cabang meningkat"
                  className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={requestSubmitting}
                  data-testid="wa-submit-quota-request-btn"
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-lg transition-colors"
                >
                  <Send className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>{requestSubmitting ? 'Mengirim...' : 'Kirim'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2 p-3 text-xs text-rose-900 bg-rose-50 border border-rose-200 rounded-lg"
        >
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" strokeWidth={1.75} />
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={(e) => void handleSaveChannel(e)} className="space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          {/* Option 1: Free wa.me */}
          <label
            data-testid="wa-option-wame"
            className={`relative flex flex-col justify-between gap-3 p-4 rounded-xl border cursor-pointer transition-colors ${
              selectedMode === 'WA_ME_DIRECT'
                ? 'border-emerald-600 bg-emerald-50/40'
                : 'border-stone-200 bg-white hover:bg-stone-50'
            }`}
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-sm font-bold text-stone-900">
                  <Smartphone className="w-4 h-4 text-emerald-700" strokeWidth={1.75} />
                  <span>WhatsApp Langsung (wa.me)</span>
                </span>
                <input
                  type="radio"
                  name="wa-channel-mode"
                  value="WA_ME_DIRECT"
                  checked={selectedMode === 'WA_ME_DIRECT'}
                  onChange={() => setSelectedMode('WA_ME_DIRECT')}
                  className="text-emerald-600 focus:ring-emerald-600"
                />
              </div>
              <p className="text-xs text-stone-600 leading-relaxed">
                Membuka aplikasi WhatsApp / WA Web milik Anda dengan teks nota siap kirim. Tidak
                memerlukan token maupun biaya bulanan.
              </p>
            </div>
            <p className="text-[11px] font-semibold text-emerald-700">Gratis di semua paket</p>
          </label>

          {/* Option 2: Numpang WA Fonnte Master Admin */}
          <label
            data-testid="wa-option-fonnte-master"
            className={`relative flex flex-col justify-between gap-3 p-4 rounded-xl border transition-colors ${
              !hasFonnteAddOn || !masterRelayAllowed
                ? 'border-stone-200 bg-stone-50/70 opacity-80 cursor-not-allowed'
                : selectedMode === 'FONNTE_MASTER'
                ? 'border-emerald-600 bg-emerald-50/40 cursor-pointer'
                : 'border-stone-200 bg-white hover:bg-stone-50 cursor-pointer'
            }`}
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-sm font-bold text-stone-900">
                  <Server className="w-4 h-4 text-emerald-700" strokeWidth={1.75} />
                  <span>Numpang WA Fonnte Master</span>
                </span>
                <input
                  type="radio"
                  name="wa-channel-mode"
                  value="FONNTE_MASTER"
                  disabled={!hasFonnteAddOn || !masterRelayAllowed}
                  checked={selectedMode === 'FONNTE_MASTER'}
                  onChange={() => setSelectedMode('FONNTE_MASTER')}
                  className="text-emerald-600 focus:ring-emerald-600 disabled:opacity-40"
                />
              </div>
              <p className="text-xs text-stone-600 leading-relaxed">
                Praktis tanpa daftar Fonnte sendiri. Rincian transaksi dikirim otomatis dari server
                memakai perangkat WA Fonnte Master Admin dengan label nama usaha Anda.
              </p>
            </div>
            <div className="text-[11px] font-medium text-stone-600 space-y-0.5">
              <p className={hasFonnteAddOn ? 'text-emerald-700 font-semibold' : 'text-amber-700 font-semibold'}>
                {!hasFonnteAddOn
                  ? 'Wajib Add-On WA Otomatis'
                  : !masterRelayAllowed
                  ? 'Dinonaktifkan oleh Master Admin'
                  : `Aktif · Hari ini ${serverConfig?.masterUsedToday ?? 0}/${serverConfig?.masterDailyQuota ?? 100} · Bulanan ${monthlyUsed}/${monthlyQuota}`}
              </p>
            </div>
          </label>

          {/* Option 3: WA Fonnte Langganan Sendiri */}
          <label
            data-testid="wa-option-fonnte-own"
            className={`relative flex flex-col justify-between gap-3 p-4 rounded-xl border transition-colors ${
              !hasFonnteAddOn
                ? 'border-stone-200 bg-stone-50/70 opacity-80 cursor-not-allowed'
                : selectedMode === 'FONNTE_OWN'
                ? 'border-emerald-600 bg-emerald-50/40 cursor-pointer'
                : 'border-stone-200 bg-white hover:bg-stone-50 cursor-pointer'
            }`}
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-sm font-bold text-stone-900">
                  <MessageCircle className="w-4 h-4 text-emerald-700" strokeWidth={1.75} />
                  <span>WA Fonnte Sendiri</span>
                </span>
                <input
                  type="radio"
                  name="wa-channel-mode"
                  value="FONNTE_OWN"
                  disabled={!hasFonnteAddOn}
                  checked={selectedMode === 'FONNTE_OWN'}
                  onChange={() => setSelectedMode('FONNTE_OWN')}
                  className="text-emerald-600 focus:ring-emerald-600 disabled:opacity-40"
                />
              </div>
              <p className="text-xs text-stone-600 leading-relaxed">
                Kirim otomatis langsung dari nomor WhatsApp toko Anda sendiri memakai token device
                Fonnte langganan pribadi.
              </p>
            </div>
            <p className={hasFonnteAddOn ? 'text-[11px] font-semibold text-emerald-700' : 'text-[11px] font-semibold text-amber-700'}>
              {!hasFonnteAddOn
                ? 'Wajib Add-On WA Otomatis'
                : serverConfig?.hasOwnToken
                ? `Token tersimpan (${serverConfig.ownMaskedToken})`
                : 'Wajib isi Token Fonnte pribadi'}
            </p>
          </label>
        </div>

        {/* Own Fonnte Token Input */}
        {selectedMode === 'FONNTE_OWN' && hasFonnteAddOn && (
          <div
            data-testid="wa-own-token-panel"
            className="rounded-xl border border-stone-200 bg-stone-50 p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="tenant-own-fonnte-token"
                className="text-xs font-semibold text-stone-800 inline-flex items-center gap-1.5"
              >
                <KeyRound className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
                <span>Token Device Fonnte Pribadi (dari md.fonnte.com)</span>
              </label>
              {serverConfig?.hasOwnToken && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleClearOwnToken()}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 hover:text-rose-800"
                >
                  <Trash2 className="w-3 h-3" strokeWidth={1.75} />
                  <span>Hapus Token</span>
                </button>
              )}
            </div>
            <input
              id="tenant-own-fonnte-token"
              data-testid="tenant-own-fonnte-token-input"
              type="password"
              autoComplete="off"
              value={ownTokenInput}
              onChange={(e) => setOwnTokenInput(e.target.value)}
              placeholder={
                serverConfig?.ownMaskedToken
                  ? `Tersimpan aman di server: ${serverConfig.ownMaskedToken} (kosongkan jika tidak diganti)`
                  : 'Tempel Device Token akun Fonnte Anda...'
              }
              className="w-full px-3 py-2 text-sm font-mono text-stone-900 bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
            />
            <p className="text-[11px] text-stone-500">
              Token Anda disimpan terenkripsi aman di server dan tidak pernah ditampilkan ke browser
              maupun usaha lain.
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="text-xs text-stone-500 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" strokeWidth={1.75} />
            <span>
              {loading
                ? 'Memeriksa status gateway...'
                : `Mode aktif: ${
                    selectedMode === 'WA_ME_DIRECT'
                      ? 'WhatsApp Langsung (wa.me)'
                      : selectedMode === 'FONNTE_MASTER'
                      ? 'Numpang WA Fonnte Master Admin'
                      : 'WA Fonnte Langganan Sendiri'
                  }`}
            </span>
          </div>
          <button
            type="submit"
            disabled={saving}
            data-testid="wa-channel-save-btn"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-lg transition-colors"
          >
            <Save className="w-4 h-4" strokeWidth={1.75} />
            <span>{saving ? 'Menyimpan...' : 'Simpan Pilihan Saluran WA'}</span>
          </button>
        </div>
      </form>

      {/* Persistent Web Message Log Viewer & Download */}
      {hasFonnteAddOn && (
        <div
          data-testid="wa-web-logs-panel"
          className="pt-4 border-t border-stone-200 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-emerald-700" strokeWidth={1.75} />
              <div>
                <h3 className="text-xs font-bold text-stone-900">
                  Log Pengiriman Pesan Web WA Fonnte ({webLogs.length} catatan terbaru)
                </h3>
                <p className="text-[11px] text-stone-500">
                  Setiap nota dan pesan yang dikirim lewat web tercatat otomatis beserta status kuota.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void loadLogs()}
                disabled={logsLoading}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-stone-700 bg-stone-100 hover:bg-stone-200 rounded-lg"
              >
                <RefreshCw className={`w-3 h-3 ${logsLoading ? 'animate-spin' : ''}`} />
                <span>Segarkan</span>
              </button>
              <button
                type="button"
                data-testid="wa-download-log-btn"
                disabled={downloadingFormat !== null}
                onClick={() => void handleDownloadLogFile('log')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg"
              >
                <Download className="w-3 h-3" strokeWidth={1.75} />
                <span>{downloadingFormat === 'log' ? 'Mengunduh...' : 'Unduh Log (.log)'}</span>
              </button>
              <button
                type="button"
                data-testid="wa-download-json-btn"
                disabled={downloadingFormat !== null}
                onClick={() => void handleDownloadLogFile('json')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-stone-700 bg-white hover:bg-stone-50 border border-stone-300 rounded-lg"
              >
                <Download className="w-3 h-3" strokeWidth={1.75} />
                <span>{downloadingFormat === 'json' ? 'Mengunduh...' : 'Unduh JSON'}</span>
              </button>
            </div>
          </div>

          {webLogs.length === 0 ? (
            <div className="rounded-lg border border-stone-200 bg-stone-50/70 px-4 py-5 text-center text-xs text-stone-500">
              Belum ada pesan WhatsApp web yang terkirim pada usaha ini.
            </div>
          ) : (
            <div className="max-h-64 overflow-y-auto rounded-lg border border-stone-200 divide-y divide-stone-100">
              {webLogs.slice(0, 25).map((entry) => {
                const statusBadge =
                  entry.dispatchMode === 'LIVE_FONNTE'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : entry.dispatchMode === 'SANDBOX_SIMULATED'
                    ? 'bg-sky-50 text-sky-800 border-sky-200'
                    : 'bg-rose-50 text-rose-800 border-rose-200';
                return (
                  <div key={entry.id} className="px-3.5 py-2.5 text-xs space-y-1 bg-white">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${statusBadge}`}>
                          {entry.dispatchMode}
                        </span>
                        <span className="font-mono font-semibold text-stone-800">
                          {entry.targetPhone}
                        </span>
                        {entry.documentRef && (
                          <span className="font-mono text-[11px] text-stone-500">
                            · {entry.documentRef}
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-[11px] text-stone-500 tabular-nums">
                        Kuota {entry.monthlyUsedAfter}/{entry.monthlyLimitSnapshot} ·{' '}
                        {new Date(entry.createdAt).toLocaleString('id-ID')}
                      </span>
                    </div>
                    <p className="text-[11px] text-stone-600 line-clamp-1">{entry.messagePreview}</p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
};

