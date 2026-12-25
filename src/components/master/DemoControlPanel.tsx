import React, { useCallback, useEffect, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  MessageCircle,
  Play,
  Plus,
  RefreshCw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { normalizeSubscriptionPlanCode } from '../../lib/saas/hybrid-pricing';
import { ACTIVE_VERTICAL_DEFINITIONS } from '../../lib/verticals/vertical-registry';
import type {
  BusinessVertical,
  DemoAppointmentRequest,
  SubscriptionPlanCode,
} from '../../types/domain';

const VERTICAL_LIST: Array<{ id: BusinessVertical; label: string; demoName: string }> =
  ACTIVE_VERTICAL_DEFINITIONS.map((v) => ({
    id: v.id,
    label: v.shortLabel,
    demoName: `${v.demoBusinessName} (${v.recommendedPlan})`,
  }));

interface RegisteredDemoAccountRow {
  id: string;
  fullName: string;
  username?: string;
  email: string;
  phone: string;
  status: string;
  demoAuthMethod?: 'PASSWORD' | 'GOOGLE';
  demoStyle?: 'PRESET_DATA' | 'CUSTOM_BLANK';
  demoVertical?: BusinessVertical;
  demoExpiresAt?: string;
  businessName: string;
  isExpired: boolean;
}

export function DemoControlPanel() {
  const {
    session,
    navigate,
    systemDemoConfig,
    demoRequests,
    updateDemoConfig,
    approveDemoRequest,
    rejectDemoRequest,
    enterInstantDemo,
    impersonateDemoAccount,
  } = useApp();

  const [demoMode, setDemoMode] = useState<'PUBLIC_INSTANT' | 'APPOINTMENT_APPROVAL'>(
    systemDemoConfig.globalDemoMode ?? systemDemoConfig.demoMode ?? 'PUBLIC_INSTANT'
  );
  const [requireRegistration, setRequireRegistration] = useState<boolean>(
    Boolean(systemDemoConfig.requireRegistrationForDemo)
  );
  const [defaultDurationDays, setDefaultDurationDays] = useState(
    String(systemDemoConfig.defaultDemoDurationDays ?? systemDemoConfig.defaultDurationDays ?? 7)
  );
  const [allowedPlan, setAllowedPlan] = useState<SubscriptionPlanCode>(
    normalizeSubscriptionPlanCode(systemDemoConfig.customEnabledPlan ?? systemDemoConfig.allowedDemoPlan ?? 'PRO')
  );
  const [visibility, setVisibility] = useState<Record<BusinessVertical, boolean>>(
    systemDemoConfig.demoVisibility
  );
  const [saving, setSaving] = useState(false);
  const [busyRequestId, setBusyRequestId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Master Admin Direct Demo Launcher state
  const [quickVertical, setQuickVertical] = useState<BusinessVertical>('WARUNG_SEMBAKO');
  const [quickPlan, setQuickPlan] = useState<SubscriptionPlanCode>('PRO');
  const [quickLaunching, setQuickLaunching] = useState(false);

  // Registered 7-Day Demo User Accounts state
  const [demoAccounts, setDemoAccounts] = useState<RegisteredDemoAccountRow[]>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(false);
  const [busyAccountId, setBusyAccountId] = useState<string | null>(null);

  const loadDemoAccounts = useCallback(async () => {
    if (!session.token) return;
    setLoadingAccounts(true);
    try {
      const res = await fetch('/api/master/demo-accounts', {
        credentials: 'include',
        headers: { Authorization: `Bearer ${session.token}` },
      });
      if (!res.ok) return;
      const data = (await res.json()) as { accounts?: RegisteredDemoAccountRow[] };
      if (Array.isArray(data.accounts)) {
        setDemoAccounts(data.accounts);
      }
    } catch {
      // ignore transient error
    } finally {
      setLoadingAccounts(false);
    }
  }, [session.token]);

  useEffect(() => {
    void loadDemoAccounts();
  }, [loadDemoAccounts]);

  useEffect(() => {
    setDemoMode(systemDemoConfig.globalDemoMode ?? systemDemoConfig.demoMode ?? 'PUBLIC_INSTANT');
    setRequireRegistration(Boolean(systemDemoConfig.requireRegistrationForDemo));
    setDefaultDurationDays(
      String(systemDemoConfig.defaultDemoDurationDays ?? systemDemoConfig.defaultDurationDays ?? 7)
    );
    setAllowedPlan(
      normalizeSubscriptionPlanCode(systemDemoConfig.customEnabledPlan ?? systemDemoConfig.allowedDemoPlan ?? 'PRO')
    );
    setVisibility(systemDemoConfig.demoVisibility);
  }, [systemDemoConfig]);

  const handleQuickLaunchMasterDemo = async () => {
    setQuickLaunching(true);
    setFeedback(null);
    const res = await enterInstantDemo(quickVertical, {
      selectedPlan: quickPlan,
      demoStyle: 'PRESET_DATA',
      source: 'web',
    });
    setQuickLaunching(false);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'Gagal membuka demo langsung.' });
    }
  };

  const handleExtendDemoAccount = async (acc: RegisteredDemoAccountRow) => {
    if (!session.token) return;
    setBusyAccountId(acc.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/master/demo-accounts/${encodeURIComponent(acc.id)}/extend`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.token}`,
        },
        body: JSON.stringify({ days: 7 }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setFeedback({ type: 'error', text: data.error || 'Gagal memperpanjang masa trial.' });
      } else {
        setFeedback({
          type: 'success',
          text: `Masa trial akun ${acc.fullName} (@${acc.username || acc.email}) diperpanjang +7 hari.`,
        });
        await loadDemoAccounts();
      }
    } catch {
      setFeedback({ type: 'error', text: 'Gagal terhubung ke server.' });
    } finally {
      setBusyAccountId(null);
    }
  };

  const handleImpersonateDemo = async (acc: RegisteredDemoAccountRow) => {
    setBusyAccountId(acc.id);
    setFeedback(null);
    const res = await impersonateDemoAccount(acc.id);
    setBusyAccountId(null);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'Gagal membuka akun demo ini.' });
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    const days = Math.max(1, Math.min(30, Number(defaultDurationDays || 7)));
    const visibleVerticals = (Object.keys(visibility) as BusinessVertical[]).filter(
      (k) => visibility[k] !== false
    );
    const res = await updateDemoConfig({
      globalDemoMode: demoMode,
      demoMode,
      requireRegistrationForDemo: requireRegistration,
      defaultDemoDurationDays: days,
      defaultDurationDays: days,
      customEnabledPlan: allowedPlan,
      allowedDemoPlan: allowedPlan,
      customEnabledAddOns: ['ADDON_EXTRA_BRANCH', 'ADDON_RESTO_QR_KDS'],
      demoVisibility: visibility,
      visibleDemoVerticals: visibleVerticals,
    });
    setSaving(false);
    if (res.ok) {
      setFeedback({
        type: 'success',
        text: `Pengaturan Halaman Demo disimpan (${
          demoMode === 'PUBLIC_INSTANT'
            ? requireRegistration
              ? `Wajib Daftar Akun Demo Terlebih Dahulu (${days} hari)`
              : `Mode Demo Instan Publik aktif di /demo`
            : 'Mode Appointment / Jadwal Demo aktif di /demo'
        }).`,
      });
    } else {
      setFeedback({ type: 'error', text: res.error || 'Gagal menyimpan pengaturan demo.' });
    }
  };

  const handleApprove = async (req: DemoAppointmentRequest) => {
    setBusyRequestId(req.id);
    setFeedback(null);
    const res = await approveDemoRequest(req.id, {
      durationDays: Math.max(1, Number(defaultDurationDays || 7)),
      allowedPlan,
    });
    setBusyRequestId(null);
    if (res.ok && res.request) {
      setFeedback({
        type: 'success',
        text: `Permintaan ${req.businessName} disetujui. Workspace demo & Magic Link siap dikirim ke WhatsApp.`,
      });
      void loadDemoAccounts();
    } else {
      setFeedback({ type: 'error', text: res.error || 'Gagal menyetujui permintaan demo.' });
    }
  };

  const handleReject = async (req: DemoAppointmentRequest) => {
    setBusyRequestId(req.id);
    const res = await rejectDemoRequest(req.id);
    setBusyRequestId(null);
    if (res.ok) {
      setFeedback({ type: 'success', text: `Permintaan demo ${req.businessName} ditolak.` });
    } else {
      setFeedback({ type: 'error', text: res.error || 'Gagal menolak permintaan demo.' });
    }
  };

  const buildMagicLink = (token: string) => {
    if (typeof window === 'undefined') return `/demo-access/${token}`;
    return `${window.location.origin}/demo-access/${token}`;
  };

  const buildApprovalWhatsAppUrl = (req: DemoAppointmentRequest) => {
    const digits = (req.whatsappNumber ?? req.phoneWa ?? '').replace(/\D/g, '');
    const waPhone = digits.startsWith('0') ? `62${digits.slice(1)}` : digits;
    const link = req.magicAccessToken ? buildMagicLink(req.magicAccessToken) : '';
    const text = [
      `Halo Kak *${req.fullName}*,`,
      `Permintaan Demo KasirAkun UMKM untuk *${req.businessName}* telah kami setujui.`,
      ``,
      `Klik tautan akses demo khusus (terisolasi & siap dicoba):`,
      link,
      ``,
      `Berlaku hingga: ${req.demoExpiresAt ? req.demoExpiresAt.slice(0, 10) : '-'}`,
      `Jika ingin dibantu sesi demo live, silakan balas pesan ini. Terima kasih.`,
    ].join('\n');
    return `https://wa.me/${waPhone}?text=${encodeURIComponent(text)}`;
  };

  const handleCopyMagicLink = (req: DemoAppointmentRequest) => {
    if (!req.magicAccessToken) return;
    navigator.clipboard?.writeText(buildMagicLink(req.magicAccessToken)).catch(() => {});
    setCopiedId(req.id);
    window.setTimeout(() => setCopiedId(null), 2000);
  };

  const calcRemainingDays = (expiresAt?: string): number | null => {
    if (!expiresAt) return null;
    const diff = Date.parse(expiresAt) - Date.now();
    if (Number.isNaN(diff)) return null;
    return Math.max(0, Math.ceil(diff / (24 * 60 * 60 * 1000)));
  };

  return (
    <div data-testid="master-demo-control-panel" className="space-y-6">
      {feedback && (
        <div
          className={`p-4 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span className="flex items-center gap-2 font-medium">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            ) : (
              <ShieldAlert className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            )}
            {feedback.text}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="font-semibold underline"
          >
            Tutup
          </button>
        </div>
      )}

      {/* 1. Master Admin Direct Creator Demo Access (Zero Registration Bypass) */}
      <section
        data-testid="master-direct-demo-launcher"
        className="bg-white border border-emerald-200 rounded-2xl p-6 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-[#059669] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" strokeWidth={1.75} />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#1C1917]">
                Akses Cepat Pembuat Aplikasi (Masuk Demo Tanpa Daftar)
              </h2>
              <p className="text-xs text-[#57534E] mt-0.5">
                Anda login sebagai Master Admin ({session.username ? `@${session.username}` : session.email}).
                Buka langsung semua {VERTICAL_LIST.length} vertikal demo atau kunjungi halaman /demo dengan bypass otomatis.
              </p>
            </div>
          </div>
          <button
            type="button"
            data-testid="master-open-demo-hub-bypass-btn"
            onClick={() => navigate('/demo')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#1C1917] bg-[#FAFAF9] hover:bg-stone-100 border border-[#E7E5E4] rounded-lg whitespace-nowrap"
          >
            <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Buka Halaman /demo (Bypass Master)</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end pt-1">
          <div className="sm:col-span-5">
            <label className="block text-xs font-semibold text-[#1C1917] mb-1">
              Pilih Vertikal UMKM ({VERTICAL_LIST.length} Pilihan)
            </label>
            <select
              data-testid="master-quick-demo-vertical"
              value={quickVertical}
              onChange={(e) => setQuickVertical(e.target.value as BusinessVertical)}
              className="w-full h-10 px-3 text-xs border border-[#E7E5E4] rounded-lg bg-white text-[#1C1917]"
            >
              {VERTICAL_LIST.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label} - {v.demoName}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-3">
            <label className="block text-xs font-semibold text-[#1C1917] mb-1">
              Simulasi Paket
            </label>
            <select
              data-testid="master-quick-demo-plan"
              value={quickPlan}
              onChange={(e) => setQuickPlan(e.target.value as SubscriptionPlanCode)}
              className="w-full h-10 px-3 text-xs border border-[#E7E5E4] rounded-lg bg-white text-[#1C1917]"
            >
              <option value="BASIC">Paket Basic (Rp49rb/bln)</option>
              <option value="PRO">Paket Pro (Rp99rb/bln)</option>
            </select>
          </div>
          <div className="sm:col-span-4">
            <button
              type="button"
              disabled={quickLaunching}
              data-testid="master-quick-launch-demo-btn"
              onClick={() => void handleQuickLaunchMasterDemo()}
              className="w-full h-10 px-4 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] disabled:opacity-50 rounded-lg inline-flex items-center justify-center gap-2"
            >
              {quickLaunching ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Membuka Preview...</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Buka Preview Demo Langsung</span>
                </>
              )}
            </button>
          </div>
        </div>
      </section>

      {/* 2. Registered 7-Day Demo User Accounts Table */}
      <section
        data-testid="master-registered-demo-accounts"
        className="bg-white border border-[#E7E5E4] rounded-2xl overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-[#E7E5E4] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#059669]" strokeWidth={1.75} />
            <div>
              <h2 className="text-sm font-bold text-[#1C1917]">
                Daftar Akun Demo Trial 7 Hari Terdaftar ({demoAccounts.length})
              </h2>
              <p className="text-xs text-[#57534E]">
                Akun yang mendaftar lewat Google atau Username di /demo tersimpan di database dan dapat login kembali hingga masa trial habis.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={loadingAccounts}
            onClick={() => void loadDemoAccounts()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#1C1917] bg-[#FAFAF9] hover:bg-stone-100 border border-[#E7E5E4] rounded-lg"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingAccounts ? 'animate-spin' : ''}`} strokeWidth={1.75} />
            <span>Muat Ulang</span>
          </button>
        </div>

        {loadingAccounts && demoAccounts.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#57534E]">
            Memuat daftar akun demo terdaftar...
          </div>
        ) : demoAccounts.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#57534E]">
            Belum ada pengguna yang mendaftar akun demo 7 hari.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#FAFAF9] border-b border-[#E7E5E4] text-[11px] font-semibold text-[#57534E]">
                  <th className="px-5 py-3">Pengguna &amp; Username</th>
                  <th className="px-4 py-3">Metode</th>
                  <th className="px-4 py-3">Usaha &amp; Tipe</th>
                  <th className="px-4 py-3">Masa Trial</th>
                  <th className="px-5 py-3 text-right">Aksi Master</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7E5E4]">
                {demoAccounts.map((acc) => {
                  const daysLeft = calcRemainingDays(acc.demoExpiresAt);
                  const isBusy = busyAccountId === acc.id;
                  return (
                    <tr key={acc.id} className="hover:bg-stone-50/70">
                      <td className="px-5 py-3">
                        <p className="font-semibold text-[#1C1917]">{acc.fullName}</p>
                        <p className="text-[11px] text-[#57534E]">
                          {acc.username ? (
                            <span className="font-mono text-[#1C1917]">@{acc.username}</span>
                          ) : null}
                          {acc.username ? ' · ' : ''}
                          {acc.email}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-semibold text-[#1C1917]">
                          {acc.demoAuthMethod === 'GOOGLE' ? 'Google' : 'Username'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#1C1917]">{acc.businessName}</p>
                        <p className="text-[11px] text-[#57534E]">
                          {acc.demoStyle === 'CUSTOM_BLANK' ? 'Usaha Sendiri (0 Dummy)' : 'Demo Siap Pakai'}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        {acc.isExpired ? (
                          <span className="font-semibold text-rose-700">Masa Trial Habis</span>
                        ) : (
                          <span className="font-semibold text-[#059669]">
                            Aktif{daysLeft !== null ? ` · Sisa ${daysLeft} hari` : ''}
                          </span>
                        )}
                        {acc.demoExpiresAt && (
                          <p className="text-[10px] font-mono tabular-nums text-[#57534E]">
                            s.d. {acc.demoExpiresAt.slice(0, 10)}
                          </p>
                        )}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex items-center gap-2 justify-end">
                          <button
                            type="button"
                            disabled={isBusy}
                            data-testid={`extend-demo-btn-${acc.id}`}
                            onClick={() => void handleExtendDemoAccount(acc)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#1C1917] bg-[#FAFAF9] hover:bg-stone-100 border border-[#E7E5E4] disabled:opacity-50 rounded-lg whitespace-nowrap"
                          >
                            <Plus className="w-3 h-3" strokeWidth={2} />
                            <span>7 Hari</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            data-testid={`impersonate-demo-btn-${acc.id}`}
                            onClick={() => void handleImpersonateDemo(acc)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] disabled:opacity-50 rounded-lg whitespace-nowrap"
                          >
                            <Play className="w-3 h-3" strokeWidth={1.75} />
                            <span>Masuk</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 3. Global Demo Config Form */}
      <form
        onSubmit={(e) => void handleSaveConfig(e)}
        className="bg-white border border-[#E7E5E4] rounded-2xl p-6 space-y-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E7E5E4] pb-4">
          <div>
            <h2 className="text-base font-bold text-[#1C1917]">
              Kontrol Halaman Demo (/demo) &amp; Kebijakan Uji Coba
            </h2>
            <p className="text-xs text-[#57534E] mt-0.5">
              Atur kebijakan pendaftaran demo, durasi trial 7 hari, dan visibilitas 25 jenis usaha di halaman /demo.
            </p>
          </div>
          <button
            type="submit"
            disabled={saving}
            data-testid="save-demo-config-btn"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] disabled:opacity-50 rounded-lg whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>{saving ? 'Menyimpan...' : 'Simpan Pengaturan Demo'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-4">
            <div>
              <p className="text-xs font-semibold text-[#1C1917] mb-2">Mode Akses Demo Publik</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  data-testid="demo-mode-btn-PUBLIC_INSTANT"
                  onClick={() => setDemoMode('PUBLIC_INSTANT')}
                  className={`p-3.5 rounded-xl border text-left transition-colors ${
                    demoMode === 'PUBLIC_INSTANT'
                      ? 'bg-emerald-50 border-[#059669] text-emerald-950'
                      : 'bg-white border-[#E7E5E4] text-[#1C1917] hover:bg-stone-50'
                  }`}
                >
                  <p className="text-xs font-bold">PUBLIC_INSTANT (Aktif di /demo)</p>
                  <p className="text-[11px] text-[#57534E] mt-1">
                    Pengunjung mendaftar lalu memilih demo siap pakai atau buat usaha sendiri.
                  </p>
                </button>
                <button
                  type="button"
                  data-testid="demo-mode-btn-APPOINTMENT_APPROVAL"
                  onClick={() => setDemoMode('APPOINTMENT_APPROVAL')}
                  className={`p-3.5 rounded-xl border text-left transition-colors ${
                    demoMode === 'APPOINTMENT_APPROVAL'
                      ? 'bg-emerald-50 border-[#059669] text-emerald-950'
                      : 'bg-white border-[#E7E5E4] text-[#1C1917] hover:bg-stone-50'
                  }`}
                >
                  <p className="text-xs font-bold">APPOINTMENT_APPROVAL</p>
                  <p className="text-[11px] text-[#57534E] mt-1">
                    Halaman /demo menampilkan Form Jadwal Demo; akses Magic Link dibuat setelah ACC Master Admin.
                  </p>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#1C1917] mb-1">
                  Durasi Trial Default (Hari)
                </label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={defaultDurationDays}
                  onChange={(e) => setDefaultDurationDays(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#E7E5E4] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1C1917] mb-1">
                  Paket Default Akun Demo
                </label>
                <select
                  value={allowedPlan}
                  onChange={(e) => setAllowedPlan(e.target.value as SubscriptionPlanCode)}
                  className="w-full px-3 py-2 text-sm border border-[#E7E5E4] rounded-lg bg-white"
                >
                  <option value="BASIC">Paket Basic (Rp49rb/bln · 2 Pegawai termasuk Pemilik)</option>
                  <option value="PRO">Paket Pro (Rp99rb/bln · Pergudangan, Opname, Pajak &amp; Pembukuan Pro)</option>
                </select>
              </div>
            </div>

            <div className="space-y-3 pt-1">
              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[#E7E5E4] bg-[#FAFAF9] cursor-pointer">
                <input
                  type="checkbox"
                  data-testid="toggle-require-demo-registration"
                  checked={requireRegistration}
                  onChange={(e) => setRequireRegistration(e.target.checked)}
                  className="mt-0.5 rounded border-stone-300 text-[#059669]"
                />
                <div className="text-xs">
                  <p className="font-semibold text-[#1C1917]">
                    Wajib Daftar Akun Demo Terlebih Dahulu (Trial {defaultDurationDays || 7} Hari)
                  </p>
                  <p className="text-[11px] text-[#57534E] mt-0.5">
                    Pengunjung di <code>/demo</code> wajib mendaftar via Google atau Username &amp; Kata Sandi terlebih dahulu (Master Admin selalu bypass langsung).
                  </p>
                </div>
              </label>
            </div>
          </div>

          <div className="space-y-2.5">
            <p className="text-xs font-semibold text-[#1C1917]">
              Visibilitas {VERTICAL_LIST.length} Akun Demo UMKM (di Halaman /demo)
            </p>
            <div className="divide-y divide-[#E7E5E4] border border-[#E7E5E4] rounded-xl px-4 max-h-80 overflow-y-auto">
              {VERTICAL_LIST.map((v) => (
                <label
                  key={v.id}
                  className="py-2.5 flex items-center justify-between gap-3 cursor-pointer text-xs"
                >
                  <div>
                    <p className="font-semibold text-[#1C1917]">{v.label}</p>
                    <p className="text-[11px] text-[#57534E]">{v.demoName}</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(visibility[v.id])}
                    onChange={(e) =>
                      setVisibility((prev) => ({ ...prev, [v.id]: e.target.checked }))
                    }
                    className="rounded border-stone-300 text-[#059669]"
                  />
                </label>
              ))}
            </div>
          </div>
        </div>
      </form>

      {/* 4. Incoming Demo Appointment Requests */}
      <section className="bg-white border border-[#E7E5E4] rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E7E5E4] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CalendarClock className="w-4 h-4 text-[#059669]" strokeWidth={1.75} />
            <div>
              <h2 className="text-sm font-bold text-[#1C1917]">
                Permintaan Jadwal Demo (Appointment Approval · {demoRequests.length})
              </h2>
              <p className="text-xs text-[#57534E]">
                Klik ACC untuk otomatis membuat workspace demo terisolasi beserta Magic Link &amp; pesan WhatsApp.
              </p>
            </div>
          </div>
        </div>

        {demoRequests.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#57534E]">
            Belum ada permintaan jadwal demo masuk.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table data-testid="demo-appointments-table" className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#FAFAF9] border-b border-[#E7E5E4] text-[11px] font-semibold text-[#57534E]">
                  <th className="px-5 py-3">Pemohon &amp; Usaha</th>
                  <th className="px-4 py-3">Kategori &amp; Cabang</th>
                  <th className="px-4 py-3">WhatsApp &amp; Jadwal</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Aksi Master</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7E5E4]">
                {demoRequests.map((req) => (
                  <tr key={req.id} className="hover:bg-stone-50/70">
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-[#1C1917]">{req.fullName}</p>
                      <p className="text-[11px] text-[#57534E]">
                        {req.businessName} · {req.email}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="font-medium text-[#1C1917]">{req.vertical.replace(/_/g, ' ')}</p>
                      <p className="text-[11px] text-[#57534E]">{req.branchCount} cabang</p>
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="font-mono text-[#1C1917]">{req.whatsappNumber}</p>
                      <p className="text-[11px] text-[#57534E]">{req.preferredSchedule}</p>
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`font-semibold ${
                          req.status === 'APPROVED'
                            ? 'text-[#059669]'
                            : req.status === 'REJECTED'
                            ? 'text-rose-700'
                            : 'text-amber-700'
                        }`}
                      >
                        {req.status}
                      </span>
                      {req.demoExpiresAt && (
                        <p className="text-[10px] font-mono tabular-nums text-[#57534E]">
                          Exp: {req.demoExpiresAt.slice(0, 10)}
                        </p>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {req.status === 'PENDING' ? (
                        <div className="inline-flex items-center gap-2 justify-end">
                          <button
                            type="button"
                            disabled={busyRequestId === req.id}
                            data-testid={`approve-demo-btn-${req.id}`}
                            onClick={() => void handleApprove(req)}
                            className="px-3 py-1.5 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] disabled:opacity-50 rounded-lg whitespace-nowrap"
                          >
                            ACC &amp; Buat Akun Demo Real
                          </button>
                          <button
                            type="button"
                            disabled={busyRequestId === req.id}
                            onClick={() => void handleReject(req)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg"
                          >
                            <XCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                            <span>Tolak</span>
                          </button>
                        </div>
                      ) : req.status === 'APPROVED' && req.magicAccessToken ? (
                        <div className="inline-flex items-center gap-2 justify-end">
                          <button
                            type="button"
                            onClick={() => handleCopyMagicLink(req)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#1C1917] bg-stone-100 hover:bg-stone-200 rounded-lg whitespace-nowrap"
                          >
                            <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
                            <span>{copiedId === req.id ? 'Disalin!' : 'Salin Link'}</span>
                          </button>
                          <a
                            href={buildApprovalWhatsAppUrl(req)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg whitespace-nowrap"
                          >
                            <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                            <span>Kirim via WA</span>
                          </a>
                        </div>
                      ) : (
                        <span className="text-stone-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
