import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Database,
  Layers,
  Loader2,
  Lock,
  MessageCircle,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wrench,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { useApp } from '../context/AppContext';
import { formatRupiah } from '../lib/pos/checkout-service';
import { FieldCharCounter } from '../components/ui/FormFieldMeta';
import {
  LIFETIME_MAINTENANCE_BENEFITS,
  LIFETIME_MAINTENANCE_PLANS,
  type LifetimeCustomMenuItem,
  type LifetimeCustomRequest,
  type LifetimeMaintenanceSubscription,
  type MaintenancePlanCode,
} from '../lib/saas/lifetime-maintenance';

interface MaintenanceOverviewPayload {
  ok: boolean;
  customerId: string;
  tenantId: string;
  isLifetime: boolean;
  subscription: LifetimeMaintenanceSubscription | null;
  statusEval: {
    isActive: boolean;
    isPending: boolean;
    isExpired: boolean;
    daysRemaining: number;
    label: string;
  };
  customMenus: LifetimeCustomMenuItem[];
  customRequests: LifetimeCustomRequest[];
}

const REQUEST_STATUS_META: Record<
  LifetimeCustomRequest['status'],
  { label: string; className: string }
> = {
  SUBMITTED: {
    label: 'Menunggu Tinjauan',
    className: 'bg-stone-100 text-stone-700 border-stone-200',
  },
  IN_REVIEW: {
    label: 'Sedang Ditinjau',
    className: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  IN_PROGRESS: {
    label: 'Sedang Dikerjakan',
    className: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  ACTIVATED: {
    label: 'Sudah Diaktifkan',
    className: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  DECLINED: {
    label: 'Belum Dapat Diproses',
    className: 'bg-rose-50 text-rose-800 border-rose-200',
  },
};

export function LifetimeMaintenancePage() {
  const { activeCustomer, activeWorkspace, session, navigate, systemDemoConfig } = useApp();

  const isLifetimeLocal =
    activeCustomer?.billingCycle === 'LIFETIME' ||
    activeWorkspace.tenant.billingCycle === 'LIFETIME' ||
    session.role === 'MASTER_ADMIN';

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [data, setData] = useState<MaintenanceOverviewPayload | null>(null);

  // Package selection state
  const [selectedPlan, setSelectedPlan] = useState<MaintenancePlanCode>('SEMIANNUAL');
  const [orderNote, setOrderNote] = useState('');
  const [ordering, setOrdering] = useState(false);
  const [orderFeedback, setOrderFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Custom menu request state
  const [reqTitle, setReqTitle] = useState('');
  const [reqDescription, setReqDescription] = useState('');
  const [reqUrgency, setReqUrgency] = useState<'NORMAL' | 'PRIORITAS'>('NORMAL');
  const [reqSubmitting, setReqSubmitting] = useState(false);
  const [reqFeedback, setReqFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Active bespoke custom menu entry state
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);
  const [menuDraftValues, setMenuDraftValues] = useState<Record<string, string | boolean>>({});
  const [savingRecord, setSavingRecord] = useState(false);
  const [recordFeedback, setRecordFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const authHeaders = useCallback((): HeadersInit => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (session.token) {
      headers.Authorization = `Bearer ${session.token}`;
    }
    return headers;
  }, [session.token]);

  const fetchMaintenanceData = useCallback(async () => {
    if (!session.token) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const qs =
        session.role === 'MASTER_ADMIN' && activeCustomer?.id
          ? `?customerId=${encodeURIComponent(activeCustomer.id)}`
          : '';
      const res = await fetch(`/api/lifetime/maintenance${qs}`, {
        headers: authHeaders(),
      });
      const json = await res.json();
      if (!res.ok) {
        setLoadError(json.error || 'Gagal memuat data layanan maintenance.');
        setData(null);
      } else {
        setData(json as MaintenanceOverviewPayload);
        if (json.subscription?.planCode) {
          setSelectedPlan(json.subscription.planCode);
        }
        if (Array.isArray(json.customMenus) && json.customMenus.length > 0) {
          setActiveMenuId((prev) =>
            prev && json.customMenus.some((m: LifetimeCustomMenuItem) => m.id === prev)
              ? prev
              : json.customMenus[0].id,
          );
        }
      }
    } catch {
      setLoadError('Tidak dapat terhubung ke server. Periksa koneksi internet Anda.');
    } finally {
      setLoading(false);
    }
  }, [activeCustomer?.id, authHeaders, session.role, session.token]);

  useEffect(() => {
    if (isLifetimeLocal) {
      void fetchMaintenanceData();
    } else {
      setLoading(false);
    }
  }, [fetchMaintenanceData, isLifetimeLocal]);

  const handleOrderMaintenance = async (e: React.FormEvent) => {
    e.preventDefault();
    setOrdering(true);
    setOrderFeedback(null);
    try {
      const res = await fetch('/api/lifetime/maintenance/order', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          planCode: selectedPlan,
          note: orderNote.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setOrderFeedback({
          type: 'error',
          text: json.error || 'Pengajuan paket maintenance gagal dikirim.',
        });
      } else {
        setOrderFeedback({
          type: 'success',
          text: json.message || 'Pengajuan paket maintenance berhasil dikirim.',
        });
        setOrderNote('');
        await fetchMaintenanceData();
      }
    } catch {
      setOrderFeedback({
        type: 'error',
        text: 'Gagal mengirim pengajuan ke server. Silakan coba lagi.',
      });
    } finally {
      setOrdering(false);
    }
  };

  const handleSubmitCustomRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setReqFeedback(null);
    if (reqTitle.trim().length < 4) {
      setReqFeedback({ type: 'error', text: 'Judul permintaan minimal 4 karakter.' });
      return;
    }
    if (reqDescription.trim().length < 10) {
      setReqFeedback({
        type: 'error',
        text: 'Jelaskan kebutuhan menu kustom minimal 10 karakter agar tim mudah memahami.',
      });
      return;
    }

    setReqSubmitting(true);
    try {
      const res = await fetch('/api/lifetime/custom-requests', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          title: reqTitle.trim(),
          description: reqDescription.trim(),
          urgency: reqUrgency,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setReqFeedback({
          type: 'error',
          text: json.error || 'Permintaan menu kustom gagal dikirim.',
        });
      } else {
        setReqFeedback({
          type: 'success',
          text: json.message || 'Permintaan menu kustom berhasil dikirim.',
        });
        setReqTitle('');
        setReqDescription('');
        setReqUrgency('NORMAL');
        await fetchMaintenanceData();
      }
    } catch {
      setReqFeedback({
        type: 'error',
        text: 'Gagal menghubungi server saat mengirim permintaan.',
      });
    } finally {
      setReqSubmitting(false);
    }
  };

  const activeCustomMenu =
    data?.customMenus.find((m) => m.id === activeMenuId) ?? data?.customMenus[0] ?? null;

  const handleSaveCustomRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCustomMenu) return;
    setSavingRecord(true);
    setRecordFeedback(null);
    try {
      const res = await fetch(
        `/api/lifetime/custom-menus/${encodeURIComponent(activeCustomMenu.id)}/records`,
        {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify({ values: menuDraftValues }),
        },
      );
      const json = await res.json();
      if (!res.ok) {
        setRecordFeedback({
          type: 'error',
          text: json.error || 'Gagal menyimpan catatan pada menu kustom.',
        });
      } else {
        setRecordFeedback({
          type: 'success',
          text: `Data baru berhasil disimpan ke "${activeCustomMenu.title}".`,
        });
        setMenuDraftValues({});
        await fetchMaintenanceData();
      }
    } catch {
      setRecordFeedback({
        type: 'error',
        text: 'Gagal terhubung ke server saat menyimpan data.',
      });
    } finally {
      setSavingRecord(false);
    }
  };

  const handleDeleteCustomRecord = async (menuId: string, recordId: string) => {
    setRecordFeedback(null);
    try {
      const res = await fetch(
        `/api/lifetime/custom-menus/${encodeURIComponent(menuId)}/records/${encodeURIComponent(recordId)}`,
        {
          method: 'DELETE',
          headers: authHeaders(),
        },
      );
      if (res.ok) {
        await fetchMaintenanceData();
      }
    } catch {
      // ignore transient error
    }
  };

  const adminWaDigits = (systemDemoConfig.adminWhatsapp || '').replace(/\D/g, '');
  const normalizedAdminWa = adminWaDigits.startsWith('0')
    ? `62${adminWaDigits.slice(1)}`
    : adminWaDigits;
  const selectedPlanObj =
    LIFETIME_MAINTENANCE_PLANS.find((p) => p.code === selectedPlan) ??
    LIFETIME_MAINTENANCE_PLANS[1];
  const waConfirmHref = normalizedAdminWa
    ? `https://wa.me/${normalizedAdminWa}?text=${encodeURIComponent(
        `Halo Admin KasirAkun, saya pemilik akun Lifetime "${activeWorkspace.tenant.name}" (${session.email}). Saya ingin mengaktifkan ${selectedPlanObj.name} (${formatRupiah(selectedPlanObj.price)}). Mohon informasi pembayarannya.`,
      )}`
    : null;

  if (!isLifetimeLocal) {
    return (
      <AppShell
        title="Layanan Maintenance"
        subtitle="Menu khusus untuk pemilik akun dengan status lisensi Lifetime"
      >
        <div
          data-testid="lifetime-maintenance-locked"
          className="max-w-lg mx-auto my-10 bg-white border border-stone-200 rounded-2xl p-8 text-center space-y-4"
        >
          <div className="w-12 h-12 mx-auto rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center">
            <Lock className="w-6 h-6" strokeWidth={1.75} />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg font-bold text-stone-900">
              Menu Khusus Pemilik Akun Lifetime
            </h2>
            <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
              Status Lifetime hanya diaktifkan secara langsung melalui Master Admin. Setelah status
              Lifetime aktif, halaman ini terbuka untuk memilih paket maintenance dan mengakses menu
              kustom khusus usaha Anda.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => navigate('/billing')}
              className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
            >
              Lihat Paket Berlangganan
            </button>
            <button
              type="button"
              onClick={() => navigate('/dashboard')}
              className="px-4 py-2 text-xs font-semibold text-stone-700 bg-stone-100 hover:bg-stone-200 rounded-lg"
            >
              Kembali ke Ringkasan
            </button>
          </div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell
      title="Layanan Maintenance & Menu Kustom"
      subtitle="Fasilitas pendampingan, backup bulanan, dan menu khusus untuk pemilik akun Lifetime"
    >
      <div data-testid="lifetime-maintenance-page" className="space-y-6">
        {loading ? (
          <div className="bg-white border border-stone-200 rounded-2xl p-10 flex items-center justify-center gap-2.5 text-sm text-stone-600">
            <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
            <span>Memuat data layanan maintenance Anda...</span>
          </div>
        ) : loadError ? (
          <div
            role="alert"
            className="bg-rose-50 border border-rose-200 rounded-2xl p-5 flex items-start gap-3 text-xs text-rose-800"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
            <div className="space-y-2">
              <p className="font-semibold">{loadError}</p>
              <button
                type="button"
                onClick={() => void fetchMaintenanceData()}
                className="px-3 py-1.5 rounded-lg bg-white border border-rose-200 font-semibold text-rose-800 hover:bg-rose-100"
              >
                Coba Muat Ulang
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Top Status Strip */}
            <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-white border border-stone-200 rounded-2xl p-5 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-stone-500">Status Lisensi Akun</span>
                  <ShieldCheck className="w-4 h-4 text-emerald-600" strokeWidth={1.75} />
                </div>
                <p className="text-lg font-bold text-stone-900">Lifetime Aktif</p>
                <p className="text-xs text-stone-500">
                  Diberikan khusus oleh Master Admin untuk {activeWorkspace.tenant.name}
                </p>
              </div>

              <div className="bg-white border border-stone-200 rounded-2xl p-5 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-stone-500">Status Maintenance</span>
                  <Wrench className="w-4 h-4 text-emerald-600" strokeWidth={1.75} />
                </div>
                <p
                  data-testid="maintenance-status-label"
                  className={`text-lg font-bold ${
                    data?.statusEval.isActive
                      ? 'text-emerald-700'
                      : data?.statusEval.isPending
                      ? 'text-amber-700'
                      : 'text-stone-900'
                  }`}
                >
                  {data?.statusEval.label || 'Belum Aktif'}
                </p>
                <p className="text-xs text-stone-500 font-mono tabular-nums">
                  {data?.subscription?.expiresAt
                    ? `Berlaku s.d. ${data.subscription.expiresAt.slice(0, 10)} (${data.statusEval.daysRemaining} hari)`
                    : 'Pilih salah satu paket maintenance di bawah'}
                </p>
              </div>

              <div className="bg-white border border-stone-200 rounded-2xl p-5 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-stone-500">
                    Backup Bulanan &amp; Menu Kustom
                  </span>
                  <Database className="w-4 h-4 text-emerald-600" strokeWidth={1.75} />
                </div>
                <p className="text-lg font-bold text-stone-900 font-mono tabular-nums">
                  {data?.customMenus.length ?? 0} Menu Kustom Aktif
                </p>
                <p className="text-xs text-stone-500">
                  {data?.subscription?.lastBackupCompletedAt
                    ? `Backup terakhir: ${data.subscription.lastBackupCompletedAt.slice(0, 10)}`
                    : 'Jadwal backup bulanan aktif setelah paket maintenance berjalan'}
                </p>
              </div>
            </section>

            {/* 1. Paket Maintenance Choices (20rb / 100rb / 175rb) */}
            <section className="bg-white border border-stone-200 rounded-2xl p-5 sm:p-6 space-y-5">
              <div className="space-y-1">
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                  Khusus Pemilik Akun Lifetime
                </p>
                <h2 className="text-lg font-bold text-stone-900">
                  Pilih Paket Layanan Maintenance
                </h2>
                <p className="text-xs text-stone-600">
                  Jaga kelancaran usaha Anda dengan pendampingan langsung, backup bulanan rutin,
                  serta pembuatan menu kustom khusus akun Anda.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {LIFETIME_MAINTENANCE_PLANS.map((plan) => {
                  const isSelected = selectedPlan === plan.code;
                  return (
                    <button
                      key={plan.code}
                      type="button"
                      data-testid={`maintenance-plan-${plan.code}`}
                      onClick={() => {
                        setSelectedPlan(plan.code);
                        setOrderFeedback(null);
                      }}
                      className={`text-left rounded-2xl border p-5 transition-all flex flex-col justify-between gap-4 ${
                        isSelected
                          ? 'border-emerald-600 bg-emerald-50/50 ring-1 ring-emerald-600'
                          : 'border-stone-200 bg-white hover:border-stone-300'
                      }`}
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-stone-900">{plan.name}</span>
                          {plan.badge && (
                            <span className="px-2 py-0.5 text-[10px] font-semibold rounded-md bg-emerald-100 text-emerald-800 border border-emerald-200">
                              {plan.badge}
                            </span>
                          )}
                        </div>
                        <div className="flex items-baseline gap-1">
                          <span className="text-2xl font-bold font-mono tabular-nums text-stone-900">
                            {formatRupiah(plan.price)}
                          </span>
                          <span className="text-xs text-stone-500">/{plan.periodLabel}</span>
                        </div>
                        <p className="text-xs text-stone-600 leading-relaxed">{plan.description}</p>
                        {plan.savingsNote && (
                          <p className="text-[11px] font-semibold text-emerald-700">
                            {plan.savingsNote}
                          </p>
                        )}
                      </div>

                      <div className="pt-3 border-t border-stone-200/70 flex items-center justify-between text-xs font-semibold">
                        <span className={isSelected ? 'text-emerald-700' : 'text-stone-500'}>
                          {isSelected ? 'Paket Dipilih' : 'Pilih Paket Ini'}
                        </span>
                        {isSelected && <Check className="w-4 h-4 text-emerald-700" />}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Scope / Benefits */}
              <div className="rounded-xl bg-stone-50 border border-stone-200 p-4 sm:p-5 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-stone-700">
                  Yang Tercakup dalam Layanan Maintenance
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {LIFETIME_MAINTENANCE_BENEFITS.map((b) => (
                    <div
                      key={b.id}
                      className="bg-white border border-stone-200 rounded-xl p-3.5 space-y-1"
                    >
                      <p className="text-xs font-bold text-stone-900 flex items-start gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                        <span>{b.title}</span>
                      </p>
                      <p className="text-[11px] text-stone-600 leading-relaxed pl-5">
                        {b.description}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Order Confirmation Form */}
              <form onSubmit={(e) => void handleOrderMaintenance(e)} className="space-y-3">
                {orderFeedback && (
                  <div
                    role="alert"
                    data-testid="maintenance-order-feedback"
                    className={`p-3.5 rounded-xl border text-xs flex items-start gap-2 ${
                      orderFeedback.type === 'success'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : 'bg-rose-50 border-rose-200 text-rose-800'
                    }`}
                  >
                    {orderFeedback.type === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                    )}
                    <span>{orderFeedback.text}</span>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="maintenance-order-note"
                    className="block text-xs font-semibold text-stone-700 mb-1"
                  >
                    Catatan Tambahan untuk Admin (Opsional)
                  </label>
                  <input
                    id="maintenance-order-note"
                    type="text"
                    maxLength={240}
                    value={orderNote}
                    onChange={(e) => setOrderNote(e.target.value)}
                    placeholder="Contoh: Mohon jadwalkan backup setiap tanggal 1, atau ada permintaan konsultasi awal."
                    className="w-full px-3.5 py-2.5 text-xs bg-white border border-stone-200 rounded-xl focus:outline-none focus:border-emerald-600"
                  />
                  <FieldCharCounter value={orderNote} max={240} />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <p className="text-xs text-stone-600">
                    Pilihan aktif:{' '}
                    <strong className="text-stone-900">{selectedPlanObj.name}</strong> (
                    <span className="font-mono font-bold text-emerald-700">
                      {formatRupiah(selectedPlanObj.price)}
                    </span>
                    )
                  </p>
                  <div className="flex flex-wrap items-center gap-2.5">
                    {waConfirmHref && (
                      <a
                        href={waConfirmHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-xl"
                      >
                        <MessageCircle className="w-4 h-4" />
                        <span>Konfirmasi via WhatsApp</span>
                      </a>
                    )}
                    <button
                      type="submit"
                      data-testid="maintenance-order-submit-btn"
                      disabled={ordering}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-xl transition-colors"
                    >
                      {ordering ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Mengirim Pengajuan...</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Ajukan Aktivasi / Perpanjangan</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </form>
            </section>

            {/* 2. Per-Account Unique Custom Menus */}
            <section
              data-testid="lifetime-custom-menus-section"
              className="bg-white border border-stone-200 rounded-2xl p-5 sm:p-6 space-y-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-emerald-600" />
                    <h2 className="text-base font-bold text-stone-900">
                      Menu Kustom Unik Akun Anda
                    </h2>
                  </div>
                  <p className="text-xs text-stone-600">
                    Menu khusus yang dibuat dan diperbarui oleh Master Admin sesuai permintaan Anda.
                    Hanya muncul dan tersimpan di akun usaha Anda sendiri.
                  </p>
                </div>
              </div>

              {!data || data.customMenus.length === 0 ? (
                <div className="rounded-xl border border-dashed border-stone-300 bg-stone-50/70 p-6 text-center space-y-1.5">
                  <Layers className="w-6 h-6 text-stone-400 mx-auto" />
                  <p className="text-xs font-semibold text-stone-700">
                    Belum ada menu kustom khusus pada akun ini
                  </p>
                  <p className="text-xs text-stone-500 max-w-md mx-auto">
                    Gunakan formulir permintaan di bawah untuk mengajukan menu atau catatan khusus
                    yang dibutuhkan operasional usaha Anda.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Menu selector tabs if > 0 */}
                  <div className="flex flex-wrap gap-2">
                    {data.customMenus.map((menu) => {
                      const active = activeCustomMenu?.id === menu.id;
                      return (
                        <button
                          key={menu.id}
                          type="button"
                          data-testid={`custom-menu-tab-${menu.id}`}
                          onClick={() => {
                            setActiveMenuId(menu.id);
                            setMenuDraftValues({});
                            setRecordFeedback(null);
                          }}
                          className={`px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                            active
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                          }`}
                        >
                          {menu.title}{' '}
                          <span className="opacity-75 font-mono text-[10px]">
                            ({menu.versionTag})
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {activeCustomMenu && (
                    <div
                      data-testid="active-custom-menu-panel"
                      className="rounded-xl border border-stone-200 bg-stone-50/50 p-4 sm:p-5 space-y-5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-stone-200 pb-3">
                        <div>
                          <h3 className="text-sm font-bold text-stone-900">
                            {activeCustomMenu.title}
                          </h3>
                          <p className="text-xs text-stone-600 mt-0.5">
                            {activeCustomMenu.description}
                          </p>
                        </div>
                        <span className="text-[11px] font-mono px-2.5 py-1 rounded-md bg-white border border-stone-200 text-stone-600">
                          {activeCustomMenu.category} · {activeCustomMenu.versionTag}
                        </span>
                      </div>

                      {recordFeedback && (
                        <div
                          role="alert"
                          data-testid="custom-menu-record-feedback"
                          className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                            recordFeedback.type === 'success'
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                              : 'bg-rose-50 border-rose-200 text-rose-800'
                          }`}
                        >
                          {recordFeedback.type === 'success' ? (
                            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                          ) : (
                            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                          )}
                          <span>{recordFeedback.text}</span>
                        </div>
                      )}

                      {/* Dynamic Form */}
                      <form onSubmit={(e) => void handleSaveCustomRecord(e)} className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {activeCustomMenu.fields.map((field) => {
                            const val = menuDraftValues[field.key];
                            if (field.type === 'CHECKBOX') {
                              return (
                                <label
                                  key={field.key}
                                  className="flex items-center gap-2.5 p-3 rounded-xl bg-white border border-stone-200 cursor-pointer text-xs font-medium text-stone-800"
                                >
                                  <input
                                    type="checkbox"
                                    checked={Boolean(val)}
                                    onChange={(e) =>
                                      setMenuDraftValues((prev) => ({
                                        ...prev,
                                        [field.key]: e.target.checked,
                                      }))
                                    }
                                    className="rounded border-stone-300 text-emerald-600"
                                  />
                                  <span>
                                    {field.label}
                                    {field.required ? ' *' : ''}
                                  </span>
                                </label>
                              );
                            }
                            if (field.type === 'SELECT') {
                              return (
                                <div key={field.key}>
                                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                                    {field.label}
                                    {field.required ? ' *' : ''}
                                  </label>
                                  <select
                                    required={field.required}
                                    value={typeof val === 'string' ? val : ''}
                                    onChange={(e) =>
                                      setMenuDraftValues((prev) => ({
                                        ...prev,
                                        [field.key]: e.target.value,
                                      }))
                                    }
                                    className="w-full px-3 py-2 text-xs bg-white border border-stone-200 rounded-xl"
                                  >
                                    <option value="">-- Pilih {field.label} --</option>
                                    {(field.options ?? []).map((opt) => (
                                      <option key={opt} value={opt}>
                                        {opt}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              );
                            }
                            return (
                              <div key={field.key}>
                                <label className="block text-xs font-semibold text-stone-700 mb-1">
                                  {field.label}
                                  {field.required ? ' *' : ''}
                                </label>
                                <input
                                  type={
                                    field.type === 'NUMBER'
                                      ? 'number'
                                      : field.type === 'DATE'
                                      ? 'date'
                                      : 'text'
                                  }
                                  required={field.required}
                                  data-testid={`custom-field-${field.key}`}
                                  value={typeof val === 'string' ? val : ''}
                                  onChange={(e) =>
                                    setMenuDraftValues((prev) => ({
                                      ...prev,
                                      [field.key]: e.target.value,
                                    }))
                                  }
                                  placeholder={field.placeholder || `Masukkan ${field.label}`}
                                  className="w-full px-3 py-2 text-xs bg-white border border-stone-200 rounded-xl focus:outline-none focus:border-emerald-600"
                                />
                              </div>
                            );
                          })}
                        </div>
                        <div className="flex justify-end">
                          <button
                            type="submit"
                            data-testid="custom-menu-save-record-btn"
                            disabled={savingRecord}
                            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-xl"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>{savingRecord ? 'Menyimpan...' : 'Simpan Data'}</span>
                          </button>
                        </div>
                      </form>

                      {/* Saved Records Table */}
                      <div className="space-y-2 pt-2 border-t border-stone-200">
                        <p className="text-xs font-bold text-stone-700">
                          Data Tersimpan ({activeCustomMenu.records.length})
                        </p>
                        {activeCustomMenu.records.length === 0 ? (
                          <p className="text-xs text-stone-500">
                            Belum ada data dicatat pada menu ini.
                          </p>
                        ) : (
                          <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
                            <table className="w-full text-left border-collapse text-xs">
                              <thead>
                                <tr className="bg-stone-50 border-b border-stone-200 text-stone-600">
                                  {activeCustomMenu.fields.map((f) => (
                                    <th key={f.key} className="px-3 py-2 font-semibold">
                                      {f.label}
                                    </th>
                                  ))}
                                  <th className="px-3 py-2 font-semibold">Waktu</th>
                                  <th className="px-3 py-2 font-semibold text-right">Aksi</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-stone-100">
                                {activeCustomMenu.records.map((rec) => (
                                  <tr key={rec.id}>
                                    {activeCustomMenu.fields.map((f) => {
                                      const cellVal = rec.values[f.key];
                                      return (
                                        <td key={f.key} className="px-3 py-2 text-stone-800">
                                          {typeof cellVal === 'boolean'
                                            ? cellVal
                                              ? 'Ya'
                                              : 'Tidak'
                                            : String(cellVal ?? '-')}
                                        </td>
                                      );
                                    })}
                                    <td className="px-3 py-2 font-mono text-[11px] text-stone-500 whitespace-nowrap">
                                      {rec.createdAt.slice(0, 16).replace('T', ' ')}
                                    </td>
                                    <td className="px-3 py-2 text-right">
                                      <button
                                        type="button"
                                        aria-label="Hapus catatan"
                                        onClick={() =>
                                          void handleDeleteCustomRecord(activeCustomMenu.id, rec.id)
                                        }
                                        className="p-1 text-rose-600 hover:bg-rose-50 rounded"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* 3. Custom Menu Request Form & History */}
            <section className="bg-white border border-stone-200 rounded-2xl p-5 sm:p-6 space-y-5">
              <div className="space-y-1">
                <h2 className="text-base font-bold text-stone-900">
                  Ajukan Permintaan Menu / Pembaruan Kustom
                </h2>
                <p className="text-xs text-stone-600">
                  Punya kebutuhan pencatatan atau alur khusus untuk usaha Anda? Kirimkan detailnya di
                  sini agar tim kami tinjau dan aktifkan khusus untuk akun Anda sesuai kapasitas
                  sistem.
                </p>
              </div>

              {reqFeedback && (
                <div
                  role="alert"
                  data-testid="custom-request-feedback"
                  className={`p-3.5 rounded-xl border text-xs flex items-start gap-2 ${
                    reqFeedback.type === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-rose-50 border-rose-200 text-rose-800'
                  }`}
                >
                  {reqFeedback.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  )}
                  <span>{reqFeedback.text}</span>
                </div>
              )}

              <form onSubmit={(e) => void handleSubmitCustomRequest(e)} className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="lifetime-req-title"
                      className="block text-xs font-semibold text-stone-700 mb-1"
                    >
                      Nama Menu / Fitur yang Diminta *
                    </label>
                    <input
                      id="lifetime-req-title"
                      data-testid="lifetime-req-title"
                      type="text"
                      required
                      minLength={4}
                      maxLength={80}
                      value={reqTitle}
                      onChange={(e) => setReqTitle(e.target.value)}
                      placeholder="Contoh: Catatan Titip Jual Konsinyasi / Jadwal Servis Rutin"
                      className="w-full px-3.5 py-2.5 text-xs bg-white border border-stone-200 rounded-xl focus:outline-none focus:border-emerald-600"
                    />
                    <FieldCharCounter value={reqTitle} min={4} max={80} />
                  </div>
                  <div>
                    <label
                      htmlFor="lifetime-req-urgency"
                      className="block text-xs font-semibold text-stone-700 mb-1"
                    >
                      Prioritas
                    </label>
                    <select
                      id="lifetime-req-urgency"
                      value={reqUrgency}
                      onChange={(e) => setReqUrgency(e.target.value as 'NORMAL' | 'PRIORITAS')}
                      className="w-full px-3.5 py-2.5 text-xs bg-white border border-stone-200 rounded-xl"
                    >
                      <option value="NORMAL">Normal</option>
                      <option value="PRIORITAS">Prioritas</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="lifetime-req-desc"
                    className="block text-xs font-semibold text-stone-700 mb-1"
                  >
                    Penjelasan Kebutuhan &amp; Kolom yang Diinginkan *
                  </label>
                  <textarea
                    id="lifetime-req-desc"
                    data-testid="lifetime-req-desc"
                    required
                    rows={3}
                    minLength={10}
                    maxLength={600}
                    value={reqDescription}
                    onChange={(e) => setReqDescription(e.target.value)}
                    placeholder="Jelaskan alur kerja yang diinginkan beserta kolom isian apa saja yang perlu muncul di menu tersebut..."
                    className="w-full px-3.5 py-2.5 text-xs bg-white border border-stone-200 rounded-xl focus:outline-none focus:border-emerald-600"
                  />
                  <FieldCharCounter value={reqDescription} min={10} max={600} />
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    data-testid="lifetime-req-submit-btn"
                    disabled={reqSubmitting}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-xl"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{reqSubmitting ? 'Mengirim...' : 'Kirim Permintaan Menu Kustom'}</span>
                  </button>
                </div>
              </form>

              {data && data.customRequests.length > 0 && (
                <div className="pt-4 border-t border-stone-200 space-y-2.5">
                  <p className="text-xs font-bold text-stone-700">
                    Riwayat Permintaan Anda ({data.customRequests.length})
                  </p>
                  <div className="space-y-2.5">
                    {data.customRequests.map((item) => {
                      const st = REQUEST_STATUS_META[item.status] ?? REQUEST_STATUS_META.SUBMITTED;
                      return (
                        <div
                          key={item.id}
                          className="p-4 rounded-xl border border-stone-200 bg-stone-50/50 space-y-1.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs font-bold text-stone-900">{item.title}</p>
                            <div className="flex items-center gap-2">
                              <span
                                className={`px-2 py-0.5 text-[11px] font-semibold rounded-md border ${st.className}`}
                              >
                                {st.label}
                              </span>
                              <span className="text-[11px] font-mono text-stone-500 flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                {item.createdAt.slice(0, 10)}
                              </span>
                            </div>
                          </div>
                          <p className="text-xs text-stone-600 leading-relaxed">
                            {item.description}
                          </p>
                          {item.adminResponse && (
                            <div className="mt-2 p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-950">
                              <span className="font-semibold">Balasan Admin: </span>
                              {item.adminResponse}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}
