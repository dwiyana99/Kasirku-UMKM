/**
 * Tenant WhatsApp Channel Selector (Settings -> Pembayaran & WhatsApp)
 * Lets each UMKM choose cleanly between:
 * 1. WA_ME_DIRECT (Gratis di semua paket, membuka WhatsApp pemilik langsung)
 * 2. FONNTE_MASTER (Numpang WA Fonnte Master Admin — wajib Add-On WA Fonnte Rp66.000/bln)
 * 3. FONNTE_OWN (WA Fonnte Langganan Sendiri — wajib Add-On WA Fonnte + token pribadi terenkripsi di server)
 */

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Lock,
  MessageCircle,
  Save,
  Server,
  Smartphone,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type {
  TenantFonntePublicConfig,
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

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const handleSaveChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (selectedMode !== 'WA_ME_DIRECT' && !hasFonnteAddOn) {
      setErrorMsg(
        'Untuk memakai WA Fonnte Master maupun WA Fonnte sendiri, aktifkan Add-On WA Fonnte (Rp66.000/bulan) terlebih dahulu.'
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
        onNotice('Token WA Fonnte pribadi berhasil dihapus dari brankas server.');
      }
    } finally {
      setSaving(false);
    }
  };

  const masterRelayAllowed = serverConfig?.masterRelayAllowed ?? true;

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
          {hasFonnteAddOn ? 'Add-On WA Fonnte Aktif' : 'Add-On WA Fonnte: Rp66.000/bln'}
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
                Add-On WA Fonnte (Rp66.000/bln) diperlukan untuk kirim otomatis
              </p>
              <p className="text-amber-900/90 mt-0.5">
                Baik opsi <strong>Numpang WA Fonnte Master</strong> maupun{' '}
                <strong>WA Fonnte Langganan Sendiri</strong> memerlukan Add-On WA Fonnte. Tanpa
                Add-On, Anda tetap bebas memakai <strong>wa.me</strong> gratis.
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
                  onNotice('Simulasi Add-On WA Fonnte (+Rp66rb/bln) diaktifkan pada workspace demo.');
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
                  ? 'Wajib Add-On WA Fonnte'
                  : !masterRelayAllowed
                  ? 'Dinonaktifkan oleh Master Admin'
                  : `Aktif · Kuota ${serverConfig?.masterUsedToday ?? 0}/${serverConfig?.masterDailyQuota ?? 100} hari ini`}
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
                Fonnte langganan pribadi (tanpa kuota relay Master).
              </p>
            </div>
            <p className={hasFonnteAddOn ? 'text-[11px] font-semibold text-emerald-700' : 'text-[11px] font-semibold text-amber-700'}>
              {!hasFonnteAddOn
                ? 'Wajib Add-On WA Fonnte'
                : serverConfig?.hasOwnToken
                ? `Token tersimpan (${serverConfig.ownMaskedToken})`
                : 'Wajib isi Token Fonnte pribadi'}
            </p>
          </label>
        </div>

        {/* Own Fonnte Token Input (only when FONNTE_OWN is selected & Add-On is active) */}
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
              Token Anda dienkripsi AES-256-GCM di sisi server dan tidak pernah diekspos ke browser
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
    </section>
  );
};
