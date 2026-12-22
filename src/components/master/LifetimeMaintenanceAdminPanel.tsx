import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Crown,
  Database,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  Wrench,
} from 'lucide-react';
import { formatRupiah } from '../../lib/pos/checkout-service';
import { FieldCharCounter } from '../ui/FormFieldMeta';
import {
  LIFETIME_MAINTENANCE_PLANS,
  type LifetimeCustomMenuField,
  type LifetimeCustomMenuItem,
  type LifetimeCustomRequest,
  type LifetimeMaintenanceSubscription,
  type MaintenancePlanCode,
} from '../../lib/saas/lifetime-maintenance';

interface LifetimeAccountRow {
  customerId: string;
  fullName: string;
  email: string;
  phone: string;
  tenantId: string;
  tenantName: string;
  vertical: string;
  subscriptionPlan: string;
  status: string;
  maintenance: LifetimeMaintenanceSubscription | null;
  maintenanceEval: {
    isActive: boolean;
    isPending: boolean;
    isExpired: boolean;
    daysRemaining: number;
    label: string;
  };
  customMenus: LifetimeCustomMenuItem[];
  customRequests: LifetimeCustomRequest[];
}

interface EligibleAccountRow {
  customerId: string;
  fullName: string;
  email: string;
  tenantName: string;
  billingCycle: string;
  subscriptionPlan: string;
  status: string;
}

interface OverviewResponse {
  ok: boolean;
  lifetimeAccounts: LifetimeAccountRow[];
  eligibleAccounts: EligibleAccountRow[];
  allRequests: LifetimeCustomRequest[];
}

interface Props {
  authToken?: string;
  onAccountsMutated?: () => Promise<void> | void;
}

export function LifetimeMaintenanceAdminPanel({ authToken, onAccountsMutated }: Props) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [overview, setOverview] = useState<OverviewResponse | null>(null);

  // Grant Lifetime form
  const [grantCustomerId, setGrantCustomerId] = useState('');
  const [grantNote, setGrantNote] = useState('');
  const [granting, setGranting] = useState(false);

  // Active selected Lifetime customer for maintenance & custom menu management
  const [selectedLifetimeId, setSelectedLifetimeId] = useState<string | null>(null);
  const [maintPlan, setMaintPlan] = useState<MaintenancePlanCode>('SEMIANNUAL');
  const [markBackupDone, setMarkBackupDone] = useState(true);
  const [activatingMaint, setActivatingMaint] = useState(false);

  // Custom Menu Creator for selected Lifetime account
  const [menuTitle, setMenuTitle] = useState('');
  const [menuDesc, setMenuDesc] = useState('');
  const [menuCategory, setMenuCategory] = useState<'OPERASIONAL' | 'LAPORAN' | 'KATALOG' | 'LAINNYA'>('OPERASIONAL');
  const [menuVersion, setMenuVersion] = useState('v1.0');
  const [menuFields, setMenuFields] = useState<LifetimeCustomMenuField[]>([
    { key: 'nama_item', label: 'Nama / Keterangan', type: 'TEXT', required: true, placeholder: 'Masukkan keterangan' },
    { key: 'nilai', label: 'Jumlah / Nominal', type: 'NUMBER', required: false, placeholder: '0' },
  ]);
  const [creatingMenu, setCreatingMenu] = useState(false);

  // Request replies
  const [replyDrafts, setReplyDrafts] = useState<
    Record<string, { status: LifetimeCustomRequest['status']; response: string }>
  >({});
  const [savingReplyId, setSavingReplyId] = useState<string | null>(null);

  const authHeaders = useCallback((): HeadersInit => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) h.Authorization = `Bearer ${authToken}`;
    return h;
  }, [authToken]);

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/master/lifetime/overview', { headers: authHeaders() });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Gagal memuat data Lifetime & Maintenance.');
        return;
      }
      const typed = json as OverviewResponse;
      setOverview(typed);
      if (typed.lifetimeAccounts.length > 0) {
        setSelectedLifetimeId((prev) =>
          prev && typed.lifetimeAccounts.some((a) => a.customerId === prev)
            ? prev
            : typed.lifetimeAccounts[0].customerId,
        );
      } else {
        setSelectedLifetimeId(null);
      }
      if (typed.eligibleAccounts.length > 0) {
        setGrantCustomerId((prev) =>
          prev && typed.eligibleAccounts.some((a) => a.customerId === prev)
            ? prev
            : typed.eligibleAccounts[0].customerId,
        );
      } else {
        setGrantCustomerId('');
      }
    } catch {
      setError('Gagal menghubungi server untuk memuat data Lifetime.');
    } finally {
      setLoading(false);
    }
  }, [authHeaders]);

  useEffect(() => {
    void fetchOverview();
  }, [fetchOverview]);

  const handleGrantLifetime = async (customerId: string, enableLifetime: boolean) => {
    if (!customerId) return;
    setGranting(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/master/lifetime/${encodeURIComponent(customerId)}/grant`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          enableLifetime,
          adminNote: grantNote.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setNotice({ type: 'error', text: json.error || 'Gagal memperbarui status Lifetime.' });
      } else {
        setNotice({ type: 'success', text: json.message || 'Status Lifetime berhasil diperbarui.' });
        setGrantNote('');
        if (enableLifetime) {
          setSelectedLifetimeId(customerId);
        }
        await fetchOverview();
        await onAccountsMutated?.();
      }
    } catch {
      setNotice({ type: 'error', text: 'Koneksi ke server terganggu saat mengubah status Lifetime.' });
    } finally {
      setGranting(false);
    }
  };

  const selectedAccount =
    overview?.lifetimeAccounts.find((a) => a.customerId === selectedLifetimeId) ?? null;

  const handleActivateMaintenance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAccount) return;
    setActivatingMaint(true);
    setNotice(null);
    try {
      const res = await fetch(
        `/api/master/lifetime/${encodeURIComponent(selectedAccount.customerId)}/maintenance`,
        {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify({
            planCode: maintPlan,
            markBackupDone,
          }),
        },
      );
      const json = await res.json();
      if (!res.ok) {
        setNotice({ type: 'error', text: json.error || 'Gagal mengaktifkan paket maintenance.' });
      } else {
        setNotice({ type: 'success', text: json.message || 'Paket maintenance berhasil diaktifkan.' });
        await fetchOverview();
      }
    } catch {
      setNotice({ type: 'error', text: 'Gagal menghubungi server saat menyimpan maintenance.' });
    } finally {
      setActivatingMaint(false);
    }
  };

  const handleAddFieldRow = () => {
    if (menuFields.length >= 10) return;
    setMenuFields((prev) => [
      ...prev,
      {
        key: `kolom_${prev.length + 1}`,
        label: `Kolom ${prev.length + 1}`,
        type: 'TEXT',
        required: false,
        placeholder: '',
      },
    ]);
  };

  const handleCreateCustomMenu = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAccount) return;
    setNotice(null);
    if (menuTitle.trim().length < 3) {
      setNotice({ type: 'error', text: 'Nama menu kustom minimal 3 karakter.' });
      return;
    }
    if (menuDesc.trim().length < 5) {
      setNotice({ type: 'error', text: 'Deskripsi menu minimal 5 karakter.' });
      return;
    }

    setCreatingMenu(true);
    try {
      const sanitizedFields = menuFields.map((f, idx) => ({
        ...f,
        key:
          f.key
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9_]+/g, '_')
            .replace(/^_+|_+$/g, '') || `field_${idx + 1}`,
        label: f.label.trim() || `Kolom ${idx + 1}`,
      }));

      const res = await fetch(
        `/api/master/lifetime/${encodeURIComponent(selectedAccount.customerId)}/custom-menus`,
        {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify({
            title: menuTitle.trim(),
            description: menuDesc.trim(),
            category: menuCategory,
            versionTag: menuVersion.trim() || 'v1.0',
            enabled: true,
            fields: sanitizedFields,
          }),
        },
      );
      const json = await res.json();
      if (!res.ok) {
        setNotice({ type: 'error', text: json.error || 'Gagal membuat menu kustom unik.' });
      } else {
        setNotice({
          type: 'success',
          text: json.message || 'Menu kustom unik berhasil ditambahkan ke akun tersebut.',
        });
        setMenuTitle('');
        setMenuDesc('');
        setMenuVersion('v1.0');
        await fetchOverview();
      }
    } catch {
      setNotice({ type: 'error', text: 'Gagal menghubungi server saat menyimpan menu kustom.' });
    } finally {
      setCreatingMenu(false);
    }
  };

  const handleToggleCustomMenu = async (customerId: string, menu: LifetimeCustomMenuItem) => {
    try {
      const res = await fetch(
        `/api/master/lifetime/${encodeURIComponent(customerId)}/custom-menus/${encodeURIComponent(menu.id)}`,
        {
          method: 'PATCH',
          headers: authHeaders(),
          body: JSON.stringify({ enabled: !menu.enabled }),
        },
      );
      if (res.ok) {
        await fetchOverview();
      }
    } catch {
      // ignore
    }
  };

  const handleDeleteCustomMenu = async (customerId: string, menuId: string) => {
    try {
      const res = await fetch(
        `/api/master/lifetime/${encodeURIComponent(customerId)}/custom-menus/${encodeURIComponent(menuId)}`,
        {
          method: 'DELETE',
          headers: authHeaders(),
        },
      );
      if (res.ok) {
        setNotice({ type: 'success', text: 'Menu kustom berhasil dihapus dari akun tersebut.' });
        await fetchOverview();
      }
    } catch {
      // ignore
    }
  };

  const handleRespondRequest = async (reqItem: LifetimeCustomRequest) => {
    const draft = replyDrafts[reqItem.id] ?? {
      status: reqItem.status,
      response: reqItem.adminResponse || '',
    };
    setSavingReplyId(reqItem.id);
    setNotice(null);
    try {
      const res = await fetch(
        `/api/master/lifetime/custom-requests/${encodeURIComponent(reqItem.id)}`,
        {
          method: 'PATCH',
          headers: authHeaders(),
          body: JSON.stringify({
            status: draft.status,
            adminResponse: draft.response,
          }),
        },
      );
      if (res.ok) {
        setNotice({ type: 'success', text: `Status permintaan "${reqItem.title}" diperbarui.` });
        await fetchOverview();
      }
    } finally {
      setSavingReplyId(null);
    }
  };

  if (loading) {
    return (
      <div className="bg-white border border-stone-200 rounded-2xl p-10 flex items-center justify-center gap-2 text-xs text-stone-600">
        <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
        <span>Memuat daftar akun Lifetime &amp; layanan maintenance...</span>
      </div>
    );
  }

  return (
    <div data-testid="master-lifetime-panel" className="space-y-6">
      {error && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center justify-between gap-3"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {error}
          </span>
          <button
            type="button"
            onClick={() => void fetchOverview()}
            className="px-3 py-1 rounded-lg bg-white border border-rose-200 font-semibold"
          >
            Muat Ulang
          </button>
        </div>
      )}

      {notice && (
        <div
          role="status"
          data-testid="master-lifetime-notice"
          className={`p-4 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span className="flex items-center gap-2 font-medium">
            {notice.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
            )}
            {notice.text}
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="font-semibold underline shrink-0"
          >
            Tutup
          </button>
        </div>
      )}

      {/* 1. Grant Exclusive Lifetime Status (Master Admin Only) */}
      <section className="bg-white border border-stone-200 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Crown className="w-4 h-4 text-emerald-700" />
              <h2 className="text-sm font-bold text-stone-900">
                1. Aktifkan Status Lifetime (Khusus Pembelian Langsung via Master Admin)
              </h2>
            </div>
            <p className="text-xs text-stone-600">
              Pilihan paket Lifetime telah dihapus dari halaman publik. Hanya Master Admin yang
              dapat memberikan status Lifetime kepada user tertentu; menu{' '}
              <strong>Layanan Maintenance</strong> otomatis muncul di akun user tersebut.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void fetchOverview()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-stone-700 bg-stone-50 hover:bg-stone-100 border border-stone-200 rounded-lg"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Segarkan</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-5">
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              Pilih Pelanggan Akun Asli
            </label>
            <select
              data-testid="master-grant-lifetime-select"
              value={grantCustomerId}
              onChange={(e) => setGrantCustomerId(e.target.value)}
              className="w-full px-3 py-2.5 text-xs bg-white border border-stone-200 rounded-xl"
            >
              {!overview || overview.eligibleAccounts.length === 0 ? (
                <option value="">Semua akun pelanggan aktif sudah berstatus Lifetime</option>
              ) : (
                overview.eligibleAccounts.map((acc) => (
                  <option key={acc.customerId} value={acc.customerId}>
                    {acc.fullName} — {acc.tenantName} ({acc.email}) · {acc.billingCycle}
                  </option>
                ))
              )}
            </select>
          </div>
          <div className="md:col-span-4">
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              Catatan Kesepakatan (Opsional)
            </label>
            <input
              type="text"
              maxLength={240}
              value={grantNote}
              onChange={(e) => setGrantNote(e.target.value)}
              placeholder="Contoh: Pembelian langsung via transfer BCA"
              className="w-full px-3 py-2.5 text-xs bg-white border border-stone-200 rounded-xl"
            />
          </div>
          <div className="md:col-span-3">
            <button
              type="button"
              data-testid="master-grant-lifetime-btn"
              disabled={!grantCustomerId || granting}
              onClick={() => void handleGrantLifetime(grantCustomerId, true)}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-xl"
            >
              <Crown className="w-3.5 h-3.5" />
              <span>{granting ? 'Memproses...' : 'Aktifkan Lifetime'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* 2. Active Lifetime Accounts + Maintenance & Per-Account Unique Custom Menus */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: List of Lifetime Accounts */}
        <section className="xl:col-span-4 bg-white border border-stone-200 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-stone-500">
              Akun Lifetime Aktif ({overview?.lifetimeAccounts.length ?? 0})
            </h3>
          </div>

          {!overview || overview.lifetimeAccounts.length === 0 ? (
            <div className="p-6 rounded-xl border border-dashed border-stone-300 bg-stone-50 text-center text-xs text-stone-500">
              Belum ada akun pelanggan yang disetel menjadi Lifetime. Pilih akun di atas untuk
              mengaktifkan.
            </div>
          ) : (
            <div className="space-y-2">
              {overview.lifetimeAccounts.map((acc) => {
                const selected = acc.customerId === selectedLifetimeId;
                return (
                  <button
                    key={acc.customerId}
                    type="button"
                    data-testid={`master-lifetime-account-${acc.customerId}`}
                    onClick={() => setSelectedLifetimeId(acc.customerId)}
                    className={`w-full text-left p-3.5 rounded-xl border transition-colors space-y-1.5 ${
                      selected
                        ? 'bg-emerald-50/60 border-emerald-600 ring-1 ring-emerald-600/20'
                        : 'bg-white border-stone-200 hover:bg-stone-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-stone-900 truncate">{acc.tenantName}</p>
                      <span
                        className={`px-2 py-0.5 text-[10px] font-semibold rounded border shrink-0 ${
                          acc.maintenanceEval.isActive
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : acc.maintenanceEval.isPending
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-stone-100 text-stone-600 border-stone-200'
                        }`}
                      >
                        {acc.maintenanceEval.label}
                      </span>
                    </div>
                    <p className="text-[11px] text-stone-600 truncate">
                      {acc.fullName} · {acc.email}
                    </p>
                    <p className="text-[11px] font-mono text-stone-500">
                      {acc.customMenus.length} menu kustom · {acc.customRequests.length} permintaan
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Right: Manage Selected Lifetime Account */}
        <section className="xl:col-span-8 space-y-5">
          {!selectedAccount ? (
            <div className="bg-white border border-stone-200 rounded-2xl p-8 text-center text-xs text-stone-500">
              Pilih salah satu akun Lifetime di samping untuk mengelola paket Maintenance (20rb /
              100rb / 175rb) dan menu kustom unik akun tersebut.
            </div>
          ) : (
            <>
              {/* Maintenance Activation Card */}
              <div className="bg-white border border-stone-200 rounded-2xl p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-200 pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-stone-900 flex items-center gap-2">
                      <Wrench className="w-4 h-4 text-emerald-700" />
                      <span>Paket Maintenance · {selectedAccount.tenantName}</span>
                    </h3>
                    <p className="text-xs text-stone-500 mt-0.5">
                      Pemilik: {selectedAccount.fullName} ({selectedAccount.email})
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleGrantLifetime(selectedAccount.customerId, false)}
                    className="px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg"
                  >
                    Cabut Status Lifetime
                  </button>
                </div>

                {selectedAccount.maintenance?.pendingPlanCode && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950">
                    <strong>Pengajuan User Menunggu Konfirmasi:</strong> Paket{' '}
                    <span className="font-mono font-bold">
                      {selectedAccount.maintenance.pendingPlanCode}
                    </span>
                    {selectedAccount.maintenance.pendingNote
                      ? ` — "${selectedAccount.maintenance.pendingNote}"`
                      : ''}
                  </div>
                )}

                <form onSubmit={(e) => void handleActivateMaintenance(e)} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {LIFETIME_MAINTENANCE_PLANS.map((plan) => {
                      const active = maintPlan === plan.code;
                      return (
                        <button
                          key={plan.code}
                          type="button"
                          data-testid={`master-maint-plan-${plan.code}`}
                          onClick={() => setMaintPlan(plan.code)}
                          className={`text-left p-3.5 rounded-xl border transition-colors ${
                            active
                              ? 'bg-emerald-50 border-emerald-600 ring-1 ring-emerald-600'
                              : 'bg-white border-stone-200 hover:border-stone-300'
                          }`}
                        >
                          <p className="text-xs font-bold text-stone-900">{plan.name}</p>
                          <p className="font-mono text-sm font-bold text-emerald-700 mt-1 tabular-nums">
                            {formatRupiah(plan.price)}
                            <span className="font-sans text-[11px] font-normal text-stone-500">
                              /{plan.periodLabel}
                            </span>
                          </p>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label className="inline-flex items-center gap-2 text-xs text-stone-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={markBackupDone}
                        onChange={(e) => setMarkBackupDone(e.target.checked)}
                        className="rounded border-stone-300 text-emerald-600"
                      />
                      <Database className="w-3.5 h-3.5 text-emerald-700" />
                      <span>Catat backup bulanan selesai hari ini</span>
                    </label>
                    <button
                      type="submit"
                      data-testid="master-activate-maintenance-btn"
                      disabled={activatingMaint}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-xl"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>
                        {activatingMaint ? 'Mengaktifkan...' : 'Aktifkan / Perpanjang Maintenance'}
                      </span>
                    </button>
                  </div>
                </form>
              </div>

              {/* Per-Account Unique Custom Menu Builder */}
              <div className="bg-white border border-stone-200 rounded-2xl p-5 sm:p-6 space-y-5">
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-stone-900 flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-emerald-700" />
                    <span>Menu Kustom Unik Khusus Akun {selectedAccount.tenantName}</span>
                  </h3>
                  <p className="text-xs text-stone-600">
                    Menu yang dibuat di sini <strong>hanya muncul pada akun Lifetime ini</strong>{' '}
                    (terisolasi per akun) dan langsung bisa digunakan untuk pencatatan harian.
                  </p>
                </div>

                {/* Existing Custom Menus for this Account */}
                {selectedAccount.customMenus.length > 0 && (
                  <div className="space-y-2">
                    {selectedAccount.customMenus.map((m) => (
                      <div
                        key={m.id}
                        className="p-3.5 rounded-xl border border-stone-200 bg-stone-50/70 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-stone-900">
                            {m.title}{' '}
                            <span className="font-mono text-[10px] text-stone-500">
                              ({m.versionTag} · {m.fields.length} kolom · {m.records.length} data)
                            </span>
                          </p>
                          <p className="text-[11px] text-stone-600">{m.description}</p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleToggleCustomMenu(selectedAccount.customerId, m)}
                            className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg border ${
                              m.enabled
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : 'bg-stone-100 text-stone-600 border-stone-200'
                            }`}
                          >
                            {m.enabled ? 'Aktif' : 'Nonaktif'}
                          </button>
                          <button
                            type="button"
                            aria-label="Hapus menu kustom"
                            onClick={() =>
                              void handleDeleteCustomMenu(selectedAccount.customerId, m.id)
                            }
                            className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Create New Unique Custom Menu Form */}
                <form
                  onSubmit={(e) => void handleCreateCustomMenu(e)}
                  className="rounded-xl border border-stone-200 bg-stone-50/50 p-4 space-y-3.5"
                >
                  <p className="text-xs font-bold text-stone-800 flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Tambah Menu Kustom Baru untuk Akun Ini</span>
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                        Nama Menu Kustom *
                      </label>
                      <input
                        type="text"
                        required
                        minLength={3}
                        maxLength={60}
                        data-testid="master-custom-menu-title"
                        value={menuTitle}
                        onChange={(e) => setMenuTitle(e.target.value)}
                        placeholder="Contoh: Buku Titip Jual Konsinyasi"
                        className="w-full px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg"
                      />
                      <FieldCharCounter value={menuTitle} min={3} max={60} />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                        Kategori
                      </label>
                      <select
                        value={menuCategory}
                        onChange={(e) =>
                          setMenuCategory(
                            e.target.value as 'OPERASIONAL' | 'LAPORAN' | 'KATALOG' | 'LAINNYA',
                          )
                        }
                        className="w-full px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg"
                      >
                        <option value="OPERASIONAL">Operasional</option>
                        <option value="LAPORAN">Laporan</option>
                        <option value="KATALOG">Katalog</option>
                        <option value="LAINNYA">Lainnya</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                        Versi Update
                      </label>
                      <input
                        type="text"
                        maxLength={24}
                        value={menuVersion}
                        onChange={(e) => setMenuVersion(e.target.value)}
                        placeholder="v1.0"
                        className="w-full px-3 py-2 text-xs font-mono bg-white border border-stone-200 rounded-lg"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                      Fungsi / Penjelasan Singkat Menu *
                    </label>
                    <input
                      type="text"
                      required
                      minLength={5}
                      maxLength={260}
                      data-testid="master-custom-menu-desc"
                      value={menuDesc}
                      onChange={(e) => setMenuDesc(e.target.value)}
                      placeholder="Contoh: Mencatat barang titipan supplier beserta pembagian hasil penjualan."
                      className="w-full px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg"
                    />
                    <FieldCharCounter value={menuDesc} min={5} max={260} />
                  </div>

                  {/* Dynamic Fields List */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-stone-700">
                        Kolom Isian Menu ({menuFields.length}/10)
                      </span>
                      <button
                        type="button"
                        onClick={handleAddFieldRow}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Tambah Kolom</span>
                      </button>
                    </div>

                    <div className="space-y-2">
                      {menuFields.map((field, idx) => (
                        <div
                          key={idx}
                          className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-white border border-stone-200 rounded-lg p-2"
                        >
                          <input
                            type="text"
                            value={field.label}
                            onChange={(e) =>
                              setMenuFields((prev) =>
                                prev.map((item, i) =>
                                  i === idx
                                    ? {
                                        ...item,
                                        label: e.target.value,
                                        key:
                                          e.target.value
                                            .toLowerCase()
                                            .replace(/[^a-z0-9]+/g, '_')
                                            .replace(/^_+|_+$/g, '') || `kolom_${i + 1}`,
                                      }
                                    : item,
                                ),
                              )
                            }
                            placeholder="Label Kolom"
                            className="sm:col-span-5 px-2.5 py-1.5 text-xs border border-stone-200 rounded"
                          />
                          <select
                            value={field.type}
                            onChange={(e) =>
                              setMenuFields((prev) =>
                                prev.map((item, i) =>
                                  i === idx
                                    ? { ...item, type: e.target.value as LifetimeCustomMenuField['type'] }
                                    : item,
                                ),
                              )
                            }
                            className="sm:col-span-3 px-2 py-1.5 text-xs border border-stone-200 rounded bg-white"
                          >
                            <option value="TEXT">Teks</option>
                            <option value="NUMBER">Angka</option>
                            <option value="DATE">Tanggal</option>
                            <option value="CHECKBOX">Centang</option>
                          </select>
                          <label className="sm:col-span-3 inline-flex items-center gap-1.5 text-[11px] text-stone-700 px-1">
                            <input
                              type="checkbox"
                              checked={field.required}
                              onChange={(e) =>
                                setMenuFields((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, required: e.target.checked } : item,
                                  ),
                                )
                              }
                            />
                            <span>Wajib isi</span>
                          </label>
                          <div className="sm:col-span-1 text-right">
                            {menuFields.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setMenuFields((prev) => prev.filter((_, i) => i !== idx))
                                }
                                className="p-1 text-rose-600 hover:bg-rose-50 rounded"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="flex justify-end pt-1">
                    <button
                      type="submit"
                      data-testid="master-create-custom-menu-btn"
                      disabled={creatingMenu}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-stone-900 hover:bg-stone-800 disabled:opacity-50 rounded-xl"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{creatingMenu ? 'Menyimpan...' : 'Aktifkan Menu Kustom Ini'}</span>
                    </button>
                  </div>
                </form>
              </div>
            </>
          )}
        </section>
      </div>

      {/* 3. Incoming Custom Menu Requests from All Lifetime Accounts */}
      <section className="bg-white border border-stone-200 rounded-2xl p-5 sm:p-6 space-y-4">
        <h3 className="text-sm font-bold text-stone-900">
          Antrean Permintaan Menu Kustom dari User Lifetime ({overview?.allRequests.length ?? 0})
        </h3>
        {!overview || overview.allRequests.length === 0 ? (
          <p className="text-xs text-stone-500">
            Belum ada permintaan menu kustom masuk dari pengguna Lifetime.
          </p>
        ) : (
          <div className="space-y-3">
            {overview.allRequests.map((reqItem) => {
              const draft = replyDrafts[reqItem.id] ?? {
                status: reqItem.status,
                response: reqItem.adminResponse || '',
              };
              return (
                <div
                  key={reqItem.id}
                  className="p-4 rounded-xl border border-stone-200 bg-stone-50/60 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-stone-900">{reqItem.title}</p>
                      <p className="text-[11px] text-stone-500">
                        {reqItem.tenantName} ({reqItem.ownerEmail}) · {reqItem.urgency} ·{' '}
                        {reqItem.createdAt.slice(0, 10)}
                      </p>
                    </div>
                    <select
                      value={draft.status}
                      onChange={(e) =>
                        setReplyDrafts((prev) => ({
                          ...prev,
                          [reqItem.id]: {
                            ...draft,
                            status: e.target.value as LifetimeCustomRequest['status'],
                          },
                        }))
                      }
                      className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-stone-200 rounded-lg"
                    >
                      <option value="SUBMITTED">Menunggu Tinjauan</option>
                      <option value="IN_REVIEW">Sedang Ditinjau</option>
                      <option value="IN_PROGRESS">Sedang Dikerjakan</option>
                      <option value="ACTIVATED">Sudah Diaktifkan</option>
                      <option value="DECLINED">Belum Dapat Diproses</option>
                    </select>
                  </div>

                  <p className="text-xs text-stone-700 leading-relaxed">{reqItem.description}</p>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      maxLength={400}
                      value={draft.response}
                      onChange={(e) =>
                        setReplyDrafts((prev) => ({
                          ...prev,
                          [reqItem.id]: { ...draft, response: e.target.value },
                        }))
                      }
                      placeholder="Tulis balasan / jadwal pengerjaan untuk user..."
                      className="flex-1 px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg"
                    />
                    <button
                      type="button"
                      disabled={savingReplyId === reqItem.id}
                      onClick={() => void handleRespondRequest(reqItem)}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-lg shrink-0"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{savingReplyId === reqItem.id ? 'Menyimpan...' : 'Simpan Balasan'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
