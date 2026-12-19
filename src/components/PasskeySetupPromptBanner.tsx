import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Fingerprint,
  Loader2,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  detectPasskeyCapability,
  fetchMyPasskeys,
  registerCurrentDevicePasskey,
} from '../lib/auth/passkey-client';
import { isNativeCapacitorPlatform } from '../lib/platform/mobile-fetch-bridge';
import {
  detectNativeBiometricStatus,
  enableNativeBiometricUnlock,
} from '../lib/platform/native-biometric';

function getDismissStorageKey(email: string, role: string): string {
  return `kasirakun_passkey_prompt_dismissed_v1:${role}:${email.toLowerCase()}`;
}

export function PasskeySetupPromptBanner() {
  const { session } = useApp();
  const [visible, setVisible] = useState(false);
  const [registering, setRegistering] = useState(false);
  const [activatedLabel, setActivatedLabel] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let cancelled = false;
    setVisible(false);
    setActivatedLabel('');
    setErrorMsg('');

    if (
      session.role === 'GUEST' ||
      session.accountScope === 'DEMO' ||
      !session.token ||
      !session.email
    ) {
      return;
    }

    const storageKey = getDismissStorageKey(session.email, session.role);
    try {
      if (window.sessionStorage.getItem(storageKey) === '1') {
        return;
      }
    } catch {
      // ignore storage errors
    }

    const evaluatePrompt = async () => {
      if (isNativeCapacitorPlatform()) {
        const status = await detectNativeBiometricStatus();
        if (cancelled || !status.supported || status.enrolled) {
          return;
        }
        setVisible(true);
        return;
      }

      const cap = await detectPasskeyCapability();
      if (cancelled || !cap.supported || cap.isCrossOriginIframe) {
        return;
      }

      const res = await fetchMyPasskeys(session.token!);
      if (cancelled || !res.ok) {
        return;
      }
      if (!res.allowPasskeyLogin) {
        return;
      }
      if (res.passkeys.length === 0) {
        setVisible(true);
      }
    };

    void evaluatePrompt();

    return () => {
      cancelled = true;
    };
  }, [session.accountScope, session.email, session.role, session.token]);

  if (!visible) return null;

  const handleDismiss = () => {
    try {
      window.sessionStorage.setItem(
        getDismissStorageKey(session.email, session.role),
        '1',
      );
    } catch {
      // ignore storage errors
    }
    setVisible(false);
  };

  const handleActivateNow = async () => {
    if (!session.token || session.role === 'GUEST') return;
    setRegistering(true);
    setErrorMsg('');
    try {
      if (isNativeCapacitorPlatform()) {
        const nativeRes = await enableNativeBiometricUnlock({
          token: session.token,
          email: session.email,
          fullName: session.fullName || session.email,
          role: session.role,
          deviceLabel: 'HP Android Ini',
        });
        if (!nativeRes.ok) {
          setErrorMsg(nativeRes.error || 'Gagal mengaktifkan sidik jari di HP ini.');
          return;
        }
        setActivatedLabel(nativeRes.meta?.deviceLabel || 'HP Android Ini');
      } else {
        const res = await registerCurrentDevicePasskey(session.token);
        if (!res.ok) {
          setErrorMsg(res.error || 'Gagal mendaftarkan Passkey pada perangkat ini.');
          return;
        }
        setActivatedLabel(res.passkey?.deviceLabel || 'Perangkat Ini');
      }
      try {
        window.sessionStorage.setItem(
          getDismissStorageKey(session.email, session.role),
          '1',
        );
      } catch {
        // ignore storage errors
      }
    } finally {
      setRegistering(false);
    }
  };

  if (activatedLabel) {
    return (
      <div
        role="status"
        data-testid="passkey-setup-banner-success"
        className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 flex items-center justify-between gap-3 text-xs text-emerald-950"
      >
        <div className="flex items-start gap-2.5 min-w-0">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" strokeWidth={1.75} />
          <div className="min-w-0">
            <p className="font-semibold text-emerald-950">
              Login Sidik Jari / Passkey aktif untuk {session.email}
            </p>
            <p className="text-[11px] text-emerald-800 mt-0.5">
              Perangkat &quot;{activatedLabel}&quot; tersimpan permanen dengan kunci publik unik
              per akun sehingga aman dipakai bergantian di HP/tablet yang sama.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setVisible(false)}
          aria-label="Tutup pemberitahuan Passkey"
          className="p-1.5 text-emerald-800 hover:bg-emerald-100 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 shrink-0"
        >
          <X className="w-4 h-4" strokeWidth={1.75} />
        </button>
      </div>
    );
  }

  return (
    <section
      aria-label="Aktivasi Login Sidik Jari atau Passkey"
      data-testid="passkey-setup-prompt-banner"
      className="mb-4 rounded-xl border border-stone-200 bg-white px-4 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3"
    >
      <div className="flex items-start gap-3 min-w-0">
        <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0 mt-0.5">
          <Fingerprint className="w-5 h-5" strokeWidth={1.75} />
        </div>
        <div className="min-w-0 space-y-0.5">
          <p className="text-xs sm:text-sm font-semibold text-stone-900">
            Aktifkan Login 1 Ketukan dengan Sidik Jari / Face ID?
          </p>
          <p className="text-[11px] sm:text-xs text-stone-600 leading-relaxed max-w-[65ch]">
            Anda sudah masuk sebagai <span className="font-mono text-stone-800">{session.email}</span>.
            Daftarkan Passkey perangkat ini agar login berikutnya lebih cepat tanpa ketik sandi.
            Setiap akun mendapat ID kunci kriptografi terpisah sehingga tidak bentrok dengan kasir atau pengguna lain di perangkat yang sama.
          </p>
          {errorMsg && (
            <p
              role="alert"
              data-testid="passkey-setup-banner-error"
              className="pt-1 text-[11px] font-medium text-rose-700 flex items-center gap-1.5"
            >
              <AlertCircle className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              <span>{errorMsg}</span>
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0 pl-12 md:pl-0">
        <button
          type="button"
          data-testid="passkey-setup-activate-btn"
          disabled={registering}
          onClick={() => void handleActivateNow()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 whitespace-nowrap"
        >
          {registering ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.75} />
          ) : (
            <ShieldCheck className="w-3.5 h-3.5" strokeWidth={1.75} />
          )}
          <span>{registering ? 'Memindai Biometrik...' : 'Aktifkan Sidik Jari'}</span>
        </button>
        <button
          type="button"
          data-testid="passkey-setup-dismiss-btn"
          onClick={handleDismiss}
          className="px-3 py-2 text-xs font-medium text-stone-600 hover:text-stone-900 hover:bg-stone-100 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 whitespace-nowrap"
        >
          Nanti Saja
        </button>
      </div>
    </section>
  );
}
