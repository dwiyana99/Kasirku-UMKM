import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Fingerprint,
  KeyRound,
  Loader2,
  LogOut,
  QrCode,
  RefreshCw,
  Smartphone,
  Store,
  Trash2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { FEATURE_MODULES } from '../data/seedData';
import {
  DEFAULT_MASTER_IDLE_TIMEOUT_MINUTES,
  DEFAULT_USER_IDLE_TIMEOUT_MINUTES,
  formatIdleTimeoutLabel,
  IDLE_TIMEOUT_PRESETS,
  normalizeIdleTimeoutMinutes,
} from '../lib/auth/session-timeout';
import { isNativeCapacitorPlatform } from '../lib/platform/mobile-fetch-bridge';
import {
  clearNativeBiometricUnlock,
  detectNativeBiometricStatus,
  enableNativeBiometricUnlock,
  type NativeBiometricStatus,
} from '../lib/platform/native-biometric';
import {
  detectPasskeyCapability,
  fetchMyPasskeys,
  registerCurrentDevicePasskey,
  revokeMyPasskey,
  type PasskeyCapability,
} from '../lib/auth/passkey-client';
import type { PublicPasskeySummary } from '../lib/auth/passkey-service';
import { STAFF_PERMISSIONS_META } from '../lib/rbac/staff-rbac';
import { ModalShell } from './ui/ModalShell';
import { FieldCharCounter } from './ui/FormFieldMeta';

const PRESET_MINUTES_SET = new Set(IDLE_TIMEOUT_PRESETS.map((p) => p.minutes));

export function AccountModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const {
    session,
    activeCustomer,
    updateOwnAccountProfile,
    updateOwnIdleTimeout,
    logoutSession,
    navigate,
  } = useApp();

  const [fullName, setFullName] = useState(session.fullName || '');
  const [phone, setPhone] = useState(activeCustomer?.phone || session.phone || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [timeoutPreset, setTimeoutPreset] = useState<string>('0');
  const [customTimeoutMinutes, setCustomTimeoutMinutes] = useState<string>('45');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  // WebAuthn / Passkey device management state
  const [passkeyCap, setPasskeyCap] = useState<PasskeyCapability>({
    supported: true,
    platformAuthenticator: true,
    isCrossOriginIframe: false,
  });
  const [passkeys, setPasskeys] = useState<PublicPasskeySummary[]>([]);
  const [allowPasskeyLogin, setAllowPasskeyLogin] = useState(true);
  const [passkeyStorageMode, setPasskeyStorageMode] = useState<'POSTGRES_SYNCED' | 'LOCAL_ONLY'>('LOCAL_ONLY');
  const [passkeyLoading, setPasskeyLoading] = useState(false);
  const [passkeyRegistering, setPasskeyRegistering] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [passkeyLabel, setPasskeyLabel] = useState('');
  const [passkeyError, setPasskeyError] = useState('');
  const [passkeyFeedback, setPasskeyFeedback] = useState('');
  const isNativeApp = isNativeCapacitorPlatform();
  const [nativeBioStatus, setNativeBioStatus] = useState<NativeBiometricStatus>({
    supported: false,
    enrolled: false,
    meta: null,
  });
  const [qrApproveCode, setQrApproveCode] = useState('');
  const [qrApproveBusy, setQrApproveBusy] = useState(false);
  const [qrApproveNotice, setQrApproveNotice] = useState<string | null>(null);
  const [qrApproveError, setQrApproveError] = useState<string | null>(null);

  const isMaster = session.role === 'MASTER_ADMIN';
  const isStaff = session.role === 'STAFF';

  const currentEffectiveTimeout = normalizeIdleTimeoutMinutes(
    isMaster
      ? session.idleTimeoutMinutes
      : isStaff
      ? session.idleTimeoutMinutes
      : activeCustomer?.idleTimeoutMinutes ?? session.idleTimeoutMinutes,
    isMaster ? DEFAULT_MASTER_IDLE_TIMEOUT_MINUTES : DEFAULT_USER_IDLE_TIMEOUT_MINUTES,
  );

  const loadPasskeys = useCallback(async () => {
    if (!session.token) return;
    setPasskeyLoading(true);
    setPasskeyError('');
    try {
      const res = await fetchMyPasskeys(session.token);
      if (!res.ok) {
        setPasskeyError(res.error || 'Gagal memuat daftar Passkey perangkat.');
      } else {
        setPasskeys(res.passkeys);
        setAllowPasskeyLogin(res.allowPasskeyLogin);
        setPasskeyStorageMode(res.storageMode);
      }
    } finally {
      setPasskeyLoading(false);
    }
  }, [session.token]);

  useEffect(() => {
    if (open) {
      setFullName(session.fullName || '');
      setPhone(activeCustomer?.phone || session.phone || '');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setFeedback('');
      setError('');
      setPasskeyError('');
      setPasskeyFeedback('');
      setPasskeyLabel('');
      if (PRESET_MINUTES_SET.has(currentEffectiveTimeout)) {
        setTimeoutPreset(String(currentEffectiveTimeout));
        setCustomTimeoutMinutes(String(currentEffectiveTimeout || 45));
      } else {
        setTimeoutPreset('CUSTOM');
        setCustomTimeoutMinutes(String(currentEffectiveTimeout));
      }
      if (isNativeApp) {
        void detectNativeBiometricStatus().then(setNativeBioStatus);
      } else {
        void detectPasskeyCapability().then(setPasskeyCap);
        void loadPasskeys();
      }
    }
  }, [open, session.fullName, session.phone, activeCustomer?.phone, currentEffectiveTimeout, isNativeApp, loadPasskeys]);

  const handleRegisterPasskey = async () => {
    if (!session.token || session.role === 'GUEST') {
      setPasskeyError('Sesi login tidak ditemukan. Silakan masuk ulang.');
      return;
    }
    setPasskeyError('');
    setPasskeyFeedback('');
    setPasskeyRegistering(true);
    try {
      if (isNativeApp) {
        if (session.accountScope === 'DEMO') {
          setPasskeyError('Sidik jari perangkat tidak disimpan untuk akun demo.');
          return;
        }
        const nativeRes = await enableNativeBiometricUnlock({
          token: session.token,
          email: session.email,
          fullName: session.fullName || session.email,
          role: session.role,
          deviceLabel: passkeyLabel.trim() || 'HP Android Ini',
        });
        if (!nativeRes.ok || !nativeRes.meta) {
          setPasskeyError(nativeRes.error || 'Gagal mengaktifkan sidik jari di HP ini.');
          return;
        }
        setNativeBioStatus({ supported: true, enrolled: true, meta: nativeRes.meta });
        setPasskeyLabel('');
        setPasskeyFeedback(
          `Sidik jari "${nativeRes.meta.deviceLabel}" aktif untuk ${nativeRes.meta.email}. Saat membuka aplikasi nanti Anda cukup tempelkan sidik jari.`,
        );
        return;
      }

      const res = await registerCurrentDevicePasskey(session.token, passkeyLabel);
      if (!res.ok) {
        setPasskeyError(res.error || 'Gagal mendaftarkan Sidik Jari / Passkey.');
        return;
      }
      if (res.passkeys) {
        setPasskeys(res.passkeys);
      }
      setPasskeyLabel('');
      setPasskeyFeedback(
        `Passkey "${res.passkey?.deviceLabel || 'Perangkat Ini'}" aktif. Mulai login berikutnya Anda cukup pakai sidik jari atau kunci layar perangkat ini.`,
      );
    } finally {
      setPasskeyRegistering(false);
    }
  };

  const handleRevokePasskey = async (credentialId: string) => {
    if (isNativeApp) {
      setPasskeyError('');
      setPasskeyFeedback('');
      setRevokingId(credentialId);
      try {
        await clearNativeBiometricUnlock();
        setNativeBioStatus((prev) => ({ ...prev, enrolled: false, meta: null }));
        setPasskeyFeedback('Sidik jari pada HP Android ini telah dihapus.');
      } finally {
        setRevokingId(null);
      }
      return;
    }

    if (!session.token) return;
    setPasskeyError('');
    setPasskeyFeedback('');
    setRevokingId(credentialId);
    try {
      const res = await revokeMyPasskey(session.token, credentialId);
      if (!res.ok) {
        setPasskeyError(res.error || 'Gagal mencabut Passkey.');
        return;
      }
      if (res.passkeys) {
        setPasskeys(res.passkeys);
      }
      setPasskeyFeedback('Passkey berhasil dicabut dari akun Anda.');
    } finally {
      setRevokingId(null);
    }
  };

  const handleApproveQrDevice = async () => {
    const clean = qrApproveCode.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    if (clean.length !== 6) {
      setQrApproveError('Masukkan 6 karakter kode perangkat yang tampil di layar login.');
      return;
    }
    setQrApproveBusy(true);
    setQrApproveError(null);
    setQrApproveNotice(null);
    try {
      const res = await fetch('/api/auth/qr-login/approve', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(session.token ? { Authorization: `Bearer ${session.token}` } : {}),
        },
        body: JSON.stringify({ pairCode: clean }),
      });
      const data = (await res.json()) as { ok?: boolean; message?: string; error?: string };
      if (!res.ok || !data.ok) {
        setQrApproveError(data.error || 'Kode perangkat tidak cocok atau kedaluwarsa.');
      } else {
        setQrApproveCode('');
        setQrApproveNotice(data.message || 'Perangkat baru berhasil disetujui.');
      }
    } catch {
      setQrApproveError('Gagal menghubungi server untuk menyetujui perangkat.');
    } finally {
      setQrApproveBusy(false);
    }
  };

  const formatShortDate = (iso: string | null) => {
    if (!iso) return 'Belum pernah dipakai';
    try {
      return new Intl.DateTimeFormat('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };

  if (session.role === 'GUEST') return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback('');
    setError('');

    if (!fullName.trim()) {
      setError('Nama lengkap wajib diisi.');
      return;
    }

    if (newPassword.trim() && newPassword.trim() !== confirmPassword.trim()) {
      setError('Konfirmasi kata sandi baru tidak cocok.');
      return;
    }

    const desiredMinutes =
      timeoutPreset === 'CUSTOM'
        ? Number(customTimeoutMinutes)
        : Number(timeoutPreset);
    if (
      timeoutPreset === 'CUSTOM' &&
      (!Number.isFinite(desiredMinutes) || desiredMinutes < 5 || desiredMinutes > 1440)
    ) {
      setError('Durasi auto-logout kustom harus antara 5 hingga 1440 menit.');
      return;
    }

    setSaving(true);
    try {
      const res = updateOwnAccountProfile({
        fullName: fullName.trim(),
        phone: phone.trim(),
        currentPassword: currentPassword || undefined,
        newPassword: newPassword.trim() || undefined,
      });

      if (!res.ok) {
        setError(res.error || 'Gagal memperbarui akun.');
        return;
      }

      if (!isStaff) {
        const timeoutRes = await updateOwnIdleTimeout(
          timeoutPreset === 'CUSTOM' ? Math.round(desiredMinutes) : Number(timeoutPreset),
        );
        if (!timeoutRes.ok) {
          setError(timeoutRes.error || 'Profil tersimpan, tetapi gagal memperbarui waktu sesi.');
          return;
        }
      }

      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setFeedback('Profil akun & pengaturan batas waktu sesi berhasil disimpan.');
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = () => {
    onClose();
    void logoutSession('/login');
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      headerId="account-modal-title"
      title={
        isMaster
          ? 'Kelola Akun Master Admin'
          : isStaff
          ? `Akun Pegawai — ${session.staffRoleTitle || 'Staf'}`
          : 'Kelola Akun Pemilik UMKM'
      }
      subtitle={session.email}
      testId="account-modal"
      maxWidthClass="max-w-lg"
      footer={
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() => void handleLogout()}
            data-testid="account-modal-logout-btn"
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition-colors"
          >
            <LogOut className="w-4 h-4" strokeWidth={1.75} />
            <span>Keluar</span>
          </button>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-stone-600 hover:text-stone-900"
            >
              Tutup
            </button>
            {!isStaff && (
              <button
                type="submit"
                form="account-modal-form"
                disabled={saving}
                data-testid="account-modal-save-btn"
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors disabled:opacity-60"
              >
                {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
              </button>
            )}
          </div>
        </div>
      }
    >
      <form id="account-modal-form" onSubmit={(e) => void handleSave(e)} className="p-6 space-y-5">
        {feedback && (
          <div
            role="status"
            data-testid="account-modal-feedback"
            className="flex items-center gap-2 px-3.5 py-2.5 text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" strokeWidth={1.75} />
            <span>{feedback}</span>
          </div>
        )}
        {error && (
          <div
            role="alert"
            className="px-3.5 py-2.5 text-xs font-medium text-rose-800 bg-rose-50 border border-rose-200 rounded-lg"
          >
            {error}
          </div>
        )}

        {/* Account Summary Strip */}
        <div className="bg-stone-50 border border-stone-200 rounded-xl p-4 space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-stone-500">Peran Akses</span>
            <span className="font-semibold text-stone-900">
              {isMaster
                ? 'Master Pemilik Aplikasi'
                : isStaff
                ? `Pegawai (${session.staffRoleTitle || 'Staf Operasional'})`
                : session.accountScope === 'SIMULATION'
                ? 'Pemilik Usaha (Mode Simulasi)'
                : 'Pemilik Usaha UMKM'}
            </span>
          </div>
          {isStaff && session.staffPermissions && (
            <div className="flex items-start justify-between gap-2 pt-1 border-t border-stone-200">
              <span className="text-stone-500 shrink-0">Wewenang Fitur</span>
              <span className="text-right text-emerald-800 font-medium">
                {session.staffPermissions
                  .map((p) => STAFF_PERMISSIONS_META.find((m) => m.code === p)?.label ?? p)
                  .join(', ')}
              </span>
            </div>
          )}
          {!isStaff && activeCustomer && (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="text-stone-500">Status Langganan</span>
                <span className="font-semibold text-emerald-700">
                  {activeCustomer.status} ·{' '}
                  {activeCustomer.billingCycle === 'ANNUAL' ? 'Tahunan' : 'Bulanan'}
                </span>
              </div>
              <div className="flex items-start justify-between gap-2 pt-1 border-t border-stone-200">
                <span className="text-stone-500 shrink-0">Modul Aktif</span>
                <span className="text-right text-stone-700">
                  {activeCustomer.activeModules
                    .map((code) => FEATURE_MODULES.find((m) => m.code === code)?.name ?? code)
                    .join(', ')}
                </span>
              </div>
            </>
          )}
        </div>

        {/* Idle Session Auto-Logout Policy */}
        <div className="rounded-xl border border-stone-200 bg-white p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-stone-800 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
              <span>Batas Waktu Sesi (Auto-Logout Tidak Aktif)</span>
            </p>
            <span className="font-mono text-[11px] font-semibold tabular-nums text-stone-700">
              {formatIdleTimeoutLabel(currentEffectiveTimeout)}
            </span>
          </div>

          {isStaff ? (
            <p className="text-[11px] text-stone-500 leading-relaxed">
              Pengaturan keluar otomatis akun pegawai diatur oleh Pemilik Usaha di menu Pegawai &amp;
              Hak Akses atau oleh Master Admin.
            </p>
          ) : (
            <>
              <p className="text-[11px] text-stone-500 leading-relaxed">
                {isMaster
                  ? 'Bawaan Master Admin adalah 30 menit. Anda dapat mengubah durasi atau menonaktifkannya.'
                  : 'Bawaan akun UMKM adalah nonaktif agar kasir tidak terganggu. Aktifkan durasi keluar otomatis jika diinginkan.'}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <select
                  aria-label="Pilih durasi auto-logout"
                  data-testid="account-idle-timeout-select"
                  value={timeoutPreset}
                  onChange={(e) => setTimeoutPreset(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600"
                >
                  {IDLE_TIMEOUT_PRESETS.map((preset) => (
                    <option key={preset.minutes} value={String(preset.minutes)}>
                      {preset.label}
                    </option>
                  ))}
                  <option value="CUSTOM">Atur Kustom (Menit)...</option>
                </select>
                {timeoutPreset === 'CUSTOM' && (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={5}
                      max={1440}
                      data-testid="account-idle-timeout-custom"
                      value={customTimeoutMinutes}
                      onChange={(e) => setCustomTimeoutMinutes(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600"
                    />
                    <span className="text-xs text-stone-500 shrink-0">menit</span>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Biometric / Passkey Login Management (Available for ALL roles: Owner, Staff, Master Admin) */}
        <div
          data-testid="account-passkey-section"
          className="rounded-xl border border-stone-200 bg-white p-4 space-y-3"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-stone-900 flex items-center gap-1.5">
                <Fingerprint className="w-4 h-4 text-emerald-700 shrink-0" strokeWidth={1.75} />
                <span>Login Sidik Jari / Passkey</span>
              </p>
              <p className="mt-0.5 text-[11px] text-stone-500 leading-relaxed">
                Masuk 1 ketukan pakai sidik jari, Face ID, atau PIN perangkat. Unik per akun, aman dipakai bergantian di HP/tablet yang sama.
                {passkeyStorageMode === 'POSTGRES_SYNCED'
                  ? ' Tersinkron permanen di database.'
                  : ''}
              </p>
            </div>
            <span className="font-mono text-[11px] font-semibold tabular-nums text-stone-700 shrink-0">
              {isNativeApp
                ? nativeBioStatus.enrolled
                  ? '1 perangkat'
                  : '0 perangkat'
                : `${passkeys.length} perangkat`}
            </span>
          </div>

          {!allowPasskeyLogin && (
            <div
              role="alert"
              data-testid="account-passkey-disabled-notice"
              className="flex items-start gap-2 px-3 py-2 text-[11px] font-medium text-amber-900 bg-amber-50 border border-amber-200 rounded-lg"
            >
              <AlertCircle className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" strokeWidth={1.75} />
              <span>
                Login Sidik Jari / Passkey sedang dinonaktifkan oleh Master Admin untuk akun ini.
              </span>
            </div>
          )}

          {passkeyFeedback && (
            <div
              role="status"
              data-testid="account-passkey-feedback"
              className="flex items-start gap-2 px-3 py-2 text-[11px] font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" strokeWidth={1.75} />
              <span>{passkeyFeedback}</span>
            </div>
          )}

          {passkeyError && (
            <div
              role="alert"
              data-testid="account-passkey-error"
              className="flex items-start justify-between gap-2 px-3 py-2 text-[11px] font-medium text-rose-800 bg-rose-50 border border-rose-200 rounded-lg"
            >
              <div className="flex items-start gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" strokeWidth={1.75} />
                <span>{passkeyError}</span>
              </div>
              <button
                type="button"
                onClick={() => void loadPasskeys()}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-900 underline underline-offset-2 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 rounded"
              >
                <RefreshCw className="w-3 h-3" strokeWidth={1.75} />
                <span>Coba Lagi</span>
              </button>
            </div>
          )}

          {/* Loading Skeleton */}
          {isNativeApp ? (
            nativeBioStatus.enrolled && nativeBioStatus.meta ? (
              <div className="divide-y divide-stone-200 rounded-lg border border-stone-200 bg-stone-50/50">
                <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                  <div className="min-w-0 flex items-start gap-2.5">
                    <Smartphone className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" strokeWidth={1.75} />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-stone-900 truncate">
                        {nativeBioStatus.meta.deviceLabel}
                      </p>
                      <p className="text-[11px] text-stone-600 truncate">
                        {nativeBioStatus.meta.email}
                      </p>
                      <p className="text-[11px] text-stone-500 tabular-nums">
                        Diaktifkan: {formatShortDate(nativeBioStatus.meta.enabledAt)}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={revokingId === 'native-biometric'}
                    onClick={() => void handleRevokePasskey('native-biometric')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 bg-white hover:bg-rose-50 border border-stone-200 hover:border-rose-200 rounded-lg transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 shrink-0"
                  >
                    {revokingId === 'native-biometric' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.75} />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                    )}
                    <span>Hapus</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-stone-300 bg-stone-50 px-3.5 py-3 text-[11px] text-stone-600 leading-relaxed">
                Sidik jari belum aktif di HP Android ini untuk akun <span className="font-mono text-stone-800">{session.email}</span>. Aktifkan agar saat membuka ulang aplikasi cukup sentuh sensor sidik jari (sesi disimpan terenkripsi di Android Keystore).
              </div>
            )
          ) : passkeyLoading ? (
            <div className="space-y-2 py-1" aria-label="Memuat daftar Passkey">
              <div className="h-11 w-full rounded-lg bg-stone-100 animate-pulse" />
              <div className="h-11 w-full rounded-lg bg-stone-100 animate-pulse" />
            </div>
          ) : passkeys.length === 0 ? (
            /* Empty State */
            <div
              data-testid="account-passkey-empty"
              className="rounded-lg border border-dashed border-stone-300 bg-stone-50 px-3.5 py-3 text-[11px] text-stone-600 leading-relaxed"
            >
              Belum ada perangkat Passkey terdaftar untuk akun <span className="font-mono text-stone-800">{session.email}</span>. Daftarkan perangkat ini agar login berikutnya cukup sentuh sidik jari.
            </div>
          ) : (
            /* Success List */
            <div
              data-testid="account-passkey-list"
              className="divide-y divide-stone-200 rounded-lg border border-stone-200 bg-stone-50/50"
            >
              {passkeys.map((pk) => (
                <div
                  key={pk.credentialId}
                  data-testid="account-passkey-item"
                  className="flex items-center justify-between gap-3 px-3 py-2.5"
                >
                  <div className="min-w-0 flex items-start gap-2.5">
                    <Smartphone className="w-4 h-4 text-stone-500 shrink-0 mt-0.5" strokeWidth={1.75} />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-stone-900 truncate">
                        {pk.deviceLabel}
                      </p>
                      <p className="text-[11px] text-stone-500 tabular-nums">
                        Didaftarkan: {formatShortDate(pk.createdAt)}
                      </p>
                      <p className="text-[11px] text-stone-500 tabular-nums">
                        Terakhir dipakai: {formatShortDate(pk.lastUsedAt)}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={revokingId === pk.credentialId}
                    data-testid="account-revoke-passkey-btn"
                    onClick={() => void handleRevokePasskey(pk.credentialId)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 bg-white hover:bg-rose-50 border border-stone-200 hover:border-rose-200 rounded-lg transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 shrink-0"
                  >
                    {revokingId === pk.credentialId ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.75} />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                    )}
                    <span>Hapus</span>
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Register New Passkey / Native Biometric Action */}
          <div className="pt-1 flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              data-testid="account-passkey-label-input"
              value={passkeyLabel}
              onChange={(e) => setPasskeyLabel(e.target.value)}
              maxLength={80}
              placeholder="Label perangkat (mis. HP Kasir)"
              className="flex-1 px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg text-stone-900 placeholder:text-stone-400 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
            />
            <button
              type="button"
              data-testid="account-register-passkey-btn"
              disabled={
                passkeyRegistering ||
                (isNativeApp
                  ? !nativeBioStatus.supported || session.accountScope === 'DEMO'
                  : !passkeyCap.supported || !allowPasskeyLogin)
              }
              onClick={() => void handleRegisterPasskey()}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 shrink-0"
            >
              {passkeyRegistering ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.75} />
              ) : (
                <Fingerprint className="w-3.5 h-3.5" strokeWidth={1.75} />
              )}
              <span>
                {passkeyRegistering
                  ? 'Memindai...'
                  : isNativeApp && nativeBioStatus.enrolled
                  ? 'Perbarui Sidik Jari'
                  : 'Daftarkan Sidik Jari'}
              </span>
            </button>
          </div>
          {isNativeApp
            ? !nativeBioStatus.supported && nativeBioStatus.reason && (
                <p className="text-[11px] text-stone-500">{nativeBioStatus.reason}</p>
              )
            : !passkeyCap.supported && passkeyCap.reason && (
                <p className="text-[11px] text-stone-500">{passkeyCap.reason}</p>
              )}
        </div>

        {/* Cross-Device QR Login Approval */}
        {!isStaff && (
          <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-4 space-y-2.5">
            <div className="flex items-center gap-2">
              <QrCode className="w-4 h-4 text-emerald-700 shrink-0" strokeWidth={1.75} />
              <div>
                <p className="text-xs font-semibold text-stone-900">
                  Setujui Login Perangkat Lain (Kode QR)
                </p>
                <p className="text-[11px] text-stone-500">
                  Izinkan tablet kasir atau komputer lain masuk ke akun Anda tanpa mengetik sandi.
                </p>
              </div>
            </div>
            {qrApproveError && (
              <p className="text-[11px] font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                {qrApproveError}
              </p>
            )}
            {qrApproveNotice && (
              <p className="text-[11px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                {qrApproveNotice}
              </p>
            )}
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                maxLength={6}
                value={qrApproveCode}
                onChange={(e) => {
                  setQrApproveCode(e.target.value.toUpperCase().slice(0, 6));
                  if (qrApproveError) setQrApproveError(null);
                }}
                placeholder="Kode 6 karakter (mis. K7M9P2)"
                className="flex-1 px-3 py-2 text-xs font-mono tracking-widest uppercase bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600"
              />
              <button
                type="button"
                disabled={qrApproveBusy || qrApproveCode.trim().length !== 6}
                onClick={() => void handleApproveQrDevice()}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-stone-900 hover:bg-stone-800 rounded-lg disabled:opacity-50 shrink-0"
              >
                {qrApproveBusy ? 'Menyetujui...' : 'Setujui Perangkat'}
              </button>
            </div>
          </div>
        )}

        {!isStaff && (
          <div className="space-y-3">
            <div>
              <label htmlFor="acc-fullname" className="block text-xs font-medium text-stone-700 mb-1">
                Nama Lengkap
              </label>
              <input
                id="acc-fullname"
                type="text"
                required
                maxLength={120}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600"
              />
              <FieldCharCounter value={fullName} min={2} max={120} />
            </div>

            <div>
              <label htmlFor="acc-phone" className="block text-xs font-medium text-stone-700 mb-1">
                Nomor WhatsApp / Telepon
              </label>
              <input
                id="acc-phone"
                type="tel"
                maxLength={30}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0812-xxxx-xxxx"
                className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600"
              />
              <FieldCharCounter value={phone} max={30} optional />
            </div>
          </div>
        )}

        {!isMaster && !isStaff && (
          <div className="pt-4 border-t border-stone-100 space-y-3">
            <p className="text-xs font-semibold text-stone-700 flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-stone-500" strokeWidth={1.75} />
              <span>Ubah Kata Sandi (Opsional)</span>
            </p>
            <div>
              <label htmlFor="acc-cur-pw" className="block text-xs text-stone-600 mb-1">
                Kata Sandi Saat Ini
              </label>
              <input
                id="acc-cur-pw"
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Kosongkan jika tidak ingin mengubah sandi"
                className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="acc-new-pw" className="block text-xs text-stone-600 mb-1">
                  Kata Sandi Baru
                </label>
                <input
                  id="acc-new-pw"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="acc-confirm-pw" className="block text-xs text-stone-600 mb-1">
                  Konfirmasi Sandi Baru
                </label>
                <input
                  id="acc-confirm-pw"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Ulangi sandi baru"
                  className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg"
                />
              </div>
            </div>
          </div>
        )}

        {!isMaster && !isStaff && (
          <div className="pt-1">
            <button
              type="button"
              onClick={() => {
                onClose();
                navigate('/settings/custom-fields');
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-stone-700 bg-stone-50 hover:bg-stone-100 border border-stone-200 rounded-lg transition-colors"
            >
              <Store className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Buka Pengaturan Profil Usaha &amp; Struk</span>
            </button>
          </div>
        )}
      </form>
    </ModalShell>
  );
}
