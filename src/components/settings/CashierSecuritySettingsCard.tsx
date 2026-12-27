import React, { useState } from 'react';
import { CheckCircle2, KeyRound, Lock, ShieldCheck, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  hashManagerPin,
  isValidManagerPin,
  MANAGER_PIN_MAX_LENGTH,
  MANAGER_PIN_MIN_LENGTH,
} from '../../lib/security/manager-pin-guard';

interface CashierSecuritySettingsCardProps {
  onSaved?: (msg: string) => void;
}

/**
 * Owner Security Panel:
 * - Set / update / remove 4-6 digit Owner/Manager Authorization PIN
 * - Toggle protection for sensitive cashier actions (manual cashier discount & sales return/refund)
 */
export function CashierSecuritySettingsCard({ onSaved }: CashierSecuritySettingsCardProps) {
  const { activeWorkspace, session, updateTenantUiPreferences, recordSecurityAuditLog } = useApp();
  const tenant = activeWorkspace.tenant;
  const hasManagerPin = Boolean(tenant.settings?.ownerAuthorizationPinHash);
  const requirePin = Boolean(tenant.settings?.requireManagerPinForSensitiveActions);

  const [pinInput, setPinInput] = useState('');
  const [confirmPinInput, setConfirmPinInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Only Owner / Master Admin can manage the Owner Authorization PIN
  if (session.role === 'STAFF') {
    return null;
  }

  const handleSavePin = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusMsg(null);

    const cleanPin = pinInput.trim();
    const cleanConfirm = confirmPinInput.trim();

    if (!isValidManagerPin(cleanPin)) {
      setError(`PIN harus terdiri dari ${MANAGER_PIN_MIN_LENGTH}-${MANAGER_PIN_MAX_LENGTH} digit angka.`);
      return;
    }
    if (cleanPin !== cleanConfirm) {
      setError('Konfirmasi PIN tidak cocok. Silakan ketik ulang.');
      return;
    }

    const hashed = hashManagerPin(cleanPin, tenant.id);
    updateTenantUiPreferences({
      ownerAuthorizationPinHash: hashed,
      requireManagerPinForSensitiveActions: true,
    });
    recordSecurityAuditLog(
      'SETTINGS_UPDATE',
      hasManagerPin
        ? 'Pemilik memperbarui PIN Otorisasi Manajer (4-6 digit).'
        : 'Pemilik mengaktifkan PIN Otorisasi Manajer untuk diskon manual & retur/refund.'
    );
    setPinInput('');
    setConfirmPinInput('');
    const msg = 'PIN Otorisasi Pemilik disimpan & proteksi aksi sensitif kasir aktif.';
    setStatusMsg(msg);
    onSaved?.(msg);
  };

  const handleToggleProtection = () => {
    setError(null);
    setStatusMsg(null);
    if (!hasManagerPin && !requirePin) {
      setError('Buat PIN Otorisasi Pemilik terlebih dahulu di bawah sebelum mengaktifkan proteksi.');
      return;
    }
    const next = !requirePin;
    updateTenantUiPreferences({ requireManagerPinForSensitiveActions: next });
    recordSecurityAuditLog(
      'SETTINGS_UPDATE',
      next
        ? 'Proteksi PIN Otorisasi diaktifkan untuk diskon manual kasir & retur/refund.'
        : 'Proteksi PIN Otorisasi untuk aksi sensitif kasir dinonaktifkan.'
    );
    const msg = next
      ? 'Proteksi PIN Pemilik untuk diskon manual & retur aktif.'
      : 'Proteksi PIN Pemilik dinonaktifkan.';
    setStatusMsg(msg);
    onSaved?.(msg);
  };

  const handleClearPin = () => {
    setError(null);
    updateTenantUiPreferences({
      ownerAuthorizationPinHash: null,
      requireManagerPinForSensitiveActions: false,
    });
    recordSecurityAuditLog('SETTINGS_UPDATE', 'Pemilik menghapus PIN Otorisasi Manajer.');
    const msg = 'PIN Otorisasi Pemilik dihapus.';
    setStatusMsg(msg);
    onSaved?.(msg);
  };

  return (
    <section
      data-testid="settings-manager-pin-card"
      className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-xl p-6 space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" strokeWidth={1.75} />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-bold text-stone-900 dark:text-stone-50">
              Keamanan Kasir &amp; PIN Otorisasi Pemilik
            </h2>
            <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed max-w-[65ch]">
              Cegah potongan harga sepihak, pembatalan nota, atau perubahan harga tanpa izin. Saat
              aktif, kasir harus meminta PIN Pemilik sebelum memberi <strong>Diskon Langsung</strong>,{' '}
              <strong>Retur / Refund</strong>, <strong>Void / Batalkan Nota</strong>, atau{' '}
              <strong>Ubah Harga Jual</strong>.
            </p>
          </div>
        </div>
        <span
          data-testid="settings-manager-pin-status"
          className={`text-xs font-semibold whitespace-nowrap ${
            hasManagerPin && requirePin
              ? 'text-emerald-700 dark:text-emerald-400'
              : 'text-stone-500 dark:text-stone-400'
          }`}
        >
          {hasManagerPin && requirePin
            ? 'Proteksi Aktif'
            : hasManagerPin
            ? 'PIN Tersimpan (Nonaktif)'
            : 'Belum Diatur'}
        </span>
      </div>

      {/* Toggle row */}
      <div className="space-y-2.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-lg bg-stone-50 dark:bg-stone-900/70 border border-stone-200 dark:border-stone-800">
          <div className="space-y-0.5">
            <p className="text-xs font-semibold text-stone-900 dark:text-stone-100">
              Wajib PIN Pemilik untuk Diskon, Retur, Void Nota &amp; Ubah Harga Jual
            </p>
            <p className="text-[11px] text-stone-500 dark:text-stone-400">
              Setiap persetujuan PIN otomatis tercatat di Log Aktivitas Staf. Salah 5x otomatis jeda 60 detik.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={requirePin}
            data-testid="settings-require-manager-pin-toggle"
            onClick={handleToggleProtection}
            className="inline-flex items-center gap-2 min-h-[40px] px-3 py-2 text-xs font-semibold rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#141312] text-stone-800 dark:text-stone-100 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors shrink-0 self-start sm:self-auto"
          >
            <span
              aria-hidden="true"
              className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors ${
                requirePin ? 'bg-emerald-600' : 'bg-stone-300 dark:bg-stone-700'
              }`}
            >
              <span
                className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${
                  requirePin ? 'translate-x-3.5' : 'translate-x-0.5'
                }`}
              />
            </span>
            <span>{requirePin ? 'Aktif' : 'Nonaktif'}</span>
          </button>
        </div>

        {/* Optional Owner-Login Bypass Toggle */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-lg bg-white dark:bg-[#141312] border border-stone-200 dark:border-stone-800">
          <div className="space-y-0.5">
            <p className="text-xs font-semibold text-stone-900 dark:text-stone-100">
              Lewati PIN otomatis bila login memakai akun Pemilik
            </p>
            <p className="text-[11px] text-stone-500 dark:text-stone-400">
              Aktifkan bila akun Pemilik hanya dipakai di HP pribadi Anda (akun Pegawai tetap wajib PIN). Matikan bila tablet kasir toko dipakai bersama dalam login akun Pemilik.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(tenant.settings?.bypassManagerPinForOwnerLogin)}
            data-testid="settings-bypass-owner-pin-toggle"
            onClick={() => {
              const next = !tenant.settings?.bypassManagerPinForOwnerLogin;
              updateTenantUiPreferences({ bypassManagerPinForOwnerLogin: next });
              recordSecurityAuditLog(
                'SETTINGS_UPDATE',
                next
                  ? 'Pemilik mengaktifkan opsi lewati PIN otomatis untuk login akun Pemilik (Pegawai tetap wajib PIN).'
                  : 'Pemilik menonaktifkan opsi lewati PIN sehingga semua akun di perangkat kasir wajib memasukkan PIN.'
              );
              const msg = next
                ? 'Login akun Pemilik kini otomatis melewati permintaan PIN (akun Pegawai tetap wajib PIN).'
                : 'Semua akun termasuk login Pemilik kini wajib memasukkan PIN saat aksi sensitif.';
              setStatusMsg(msg);
              onSaved?.(msg);
            }}
            className="inline-flex items-center gap-2 min-h-[40px] px-3 py-2 text-xs font-semibold rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-stone-800 dark:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors shrink-0 self-start sm:self-auto"
          >
            <span
              aria-hidden="true"
              className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors ${
                tenant.settings?.bypassManagerPinForOwnerLogin
                  ? 'bg-emerald-600'
                  : 'bg-stone-300 dark:bg-stone-700'
              }`}
            >
              <span
                className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${
                  tenant.settings?.bypassManagerPinForOwnerLogin
                    ? 'translate-x-3.5'
                    : 'translate-x-0.5'
                }`}
              />
            </span>
            <span>{tenant.settings?.bypassManagerPinForOwnerLogin ? 'Lewati' : 'Tetap Wajib'}</span>
          </button>
        </div>
      </div>

      {/* Set / Update PIN form */}
      <form onSubmit={handleSavePin} className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-xl">
          <div>
            <label
              htmlFor="manager-pin-new"
              className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1"
            >
              {hasManagerPin ? 'Ubah PIN Pemilik (4-6 digit)' : 'Buat PIN Pemilik (4-6 digit)'}
            </label>
            <input
              id="manager-pin-new"
              data-testid="settings-manager-pin-input"
              type="password"
              inputMode="numeric"
              maxLength={MANAGER_PIN_MAX_LENGTH}
              value={pinInput}
              onChange={(e) => {
                setPinInput(e.target.value.replace(/\D/g, ''));
                if (error) setError(null);
              }}
              placeholder="Contoh: 2580"
              className="w-full min-h-[42px] px-3 py-2 text-sm font-mono tracking-widest bg-white dark:bg-[#141312] text-stone-900 dark:text-stone-100 border border-stone-300 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
            />
          </div>

          <div>
            <label
              htmlFor="manager-pin-confirm"
              className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1"
            >
              Ulangi PIN Pemilik
            </label>
            <input
              id="manager-pin-confirm"
              data-testid="settings-manager-pin-confirm"
              type="password"
              inputMode="numeric"
              maxLength={MANAGER_PIN_MAX_LENGTH}
              value={confirmPinInput}
              onChange={(e) => {
                setConfirmPinInput(e.target.value.replace(/\D/g, ''));
                if (error) setError(null);
              }}
              placeholder="Ketik ulang PIN"
              className="w-full min-h-[42px] px-3 py-2 text-sm font-mono tracking-widest bg-white dark:bg-[#141312] text-stone-900 dark:text-stone-100 border border-stone-300 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
            />
          </div>
        </div>

        {error && (
          <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
            {error}
          </p>
        )}

        {statusMsg && (
          <p
            role="status"
            data-testid="settings-manager-pin-notice"
            className="text-xs font-medium text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5"
          >
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
            <span>{statusMsg}</span>
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="submit"
            data-testid="settings-manager-pin-save-btn"
            className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors"
          >
            <KeyRound className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>{hasManagerPin ? 'Perbarui PIN Pemilik' : 'Simpan & Aktifkan PIN'}</span>
          </button>

          {hasManagerPin && (
            <button
              type="button"
              data-testid="settings-manager-pin-clear-btn"
              onClick={handleClearPin}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-950/70 border border-rose-200 dark:border-rose-800 rounded-lg transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Hapus PIN</span>
            </button>
          )}
        </div>
      </form>

      <div className="flex items-start gap-2 text-[11px] text-stone-500 dark:text-stone-400 pt-2 border-t border-stone-100 dark:border-stone-800">
        <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-stone-400" strokeWidth={1.75} />
        <span>
          Privasi staf aktif otomatis: akun Staf Kasir tidak dapat melihat estimasi Laba Kotor / margin modal usaha pada layar Tutup Kasir.
        </span>
      </div>
    </section>
  );
}
