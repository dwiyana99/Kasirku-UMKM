/**
 * Post-Login App Handoff Modal
 *
 * Shown ONLY after a user logs in on a regular Web Browser (never inside installed PWA or Android APK).
 * Lets the user choose:
 *   1. Stay in Web Browser ("Tetap di Browser Web")
 *   2. Switch to installed Android APK (Priority 1) or Installed PWA (Priority 2) — carrying a
 *      secure 1-time session handoff token that locks the exact logged-in account with ZERO re-login.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Globe,
  Loader2,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ModalShell } from '../ui/ModalShell';
import { isInstalledPwaMode } from '../../lib/platform/app-experience';
import { isNativeCapacitorPlatform } from '../../lib/platform/mobile-fetch-bridge';
import { usePWAInstall } from '../../hooks/usePWAInstall';

export const APP_HANDOFF_PROMPT_SESSION_KEY = 'ka_show_app_handoff_prompt';
const ALWAYS_STAY_WEB_STORAGE_KEY = 'ka_prefer_stay_web_v1';

export function PostLoginAppHandoffModal() {
  const { session, route } = useApp();
  const { isInstallable, install } = usePWAInstall();

  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [rememberStayWeb, setRememberStayWeb] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const isAndroidBrowser = useMemo(() => {
    if (typeof navigator === 'undefined') return false;
    return /Android/i.test(navigator.userAgent || '');
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (session.role === 'GUEST' || !session.token) {
      setOpen(false);
      return;
    }
    // Never show when already running inside APK or standalone PWA or on handoff/login route
    if (isNativeCapacitorPlatform() || isInstalledPwaMode()) return;
    if (route.startsWith('/app-handoff') || route === '/login' || route === '/register') return;

    try {
      if (window.localStorage.getItem(ALWAYS_STAY_WEB_STORAGE_KEY) === '1') {
        window.sessionStorage.removeItem(APP_HANDOFF_PROMPT_SESSION_KEY);
        return;
      }
      if (window.sessionStorage.getItem(APP_HANDOFF_PROMPT_SESSION_KEY) === '1') {
        window.sessionStorage.removeItem(APP_HANDOFF_PROMPT_SESSION_KEY);
        setErrorMsg(null);
        setStatusMsg(null);
        setOpen(true);
      }
    } catch {
      // ignore storage errors
    }
  }, [session.role, session.token, route]);

  if (!open || session.role === 'GUEST') return null;

  const handleStayWeb = () => {
    try {
      if (rememberStayWeb) {
        window.localStorage.setItem(ALWAYS_STAY_WEB_STORAGE_KEY, '1');
      }
    } catch {
      // ignore
    }
    setOpen(false);
  };

  const handleMoveToApp = async (preference: 'APK_FIRST' | 'PWA') => {
    if (!session.token) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);

    try {
      const res = await fetch('/api/auth/handoff/create', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.token}`,
        },
        body: JSON.stringify({ targetPreference: preference }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        links?: {
          androidIntentUrl: string;
          apkCustomSchemeUrl: string;
          pwaUrl: string;
        };
      };
      if (!res.ok || !data.ok || !data.links) {
        setErrorMsg(data.error || 'Gagal menyiapkan perpindahan sesi ke aplikasi.');
        return;
      }

      if (preference === 'APK_FIRST' && isAndroidBrowser) {
        setStatusMsg(
          'Mengarahkan ke Aplikasi Android (APK) dengan akun terkunci otomatis. Jika APK belum terpasang, otomatis dialihkan ke PWA...',
        );
        // Priority 1: Android Intent targeting package=id.kasirakun.umkm with S.browser_fallback_url -> PWA handoff URL
        window.location.href = data.links.androidIntentUrl;
        return;
      }

      // Desktop / iOS / Direct PWA option
      if (isInstallable) {
        const installed = await install();
        if (installed) {
          setStatusMsg('Aplikasi PWA berhasil dipasang. Membuka sesi akun Anda...');
        }
      } else {
        setStatusMsg('Membuka aplikasi dengan akun Anda yang sudah masuk tanpa login ulang...');
      }

      window.location.assign(data.links.pwaUrl);
    } catch {
      setErrorMsg('Koneksi terputus saat menyiapkan perpindahan aplikasi.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell
      open={open}
      onClose={handleStayWeb}
      headerId="post-login-handoff-title"
      title="Masuk Berhasil — Pilih Tempat Membuka Aplikasi"
      subtitle={`Akun ${session.email} sudah aktif dan otomatis terkunci tanpa perlu login ulang.`}
      testId="post-login-handoff-modal"
      maxWidthClass="max-w-lg"
    >
      <div className="p-5 sm:p-6 space-y-4">
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 flex items-start gap-2.5 text-xs text-emerald-950">
          <ShieldCheck className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" strokeWidth={1.75} />
          <div className="space-y-0.5">
            <p className="font-semibold">Akun Terkunci Otomatis Saat Pindah</p>
            <p className="text-emerald-900/80 leading-relaxed">
              Jika Anda pindah ke {isAndroidBrowser ? 'APK Android atau PWA' : 'Aplikasi PWA'},
              sistem membawa sesi login Anda secara aman selama 5 menit sehingga tidak perlu mengetik ulang sandi.
            </p>
          </div>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
          >
            {errorMsg}
          </div>
        )}

        {statusMsg && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-2.5">
          <button
            type="button"
            disabled={busy}
            data-testid="handoff-open-app-btn"
            onClick={() => void handleMoveToApp(isAndroidBrowser ? 'APK_FIRST' : 'PWA')}
            className="w-full flex items-center justify-between gap-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-3 text-left transition-colors disabled:opacity-60"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-9 w-9 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Smartphone className="h-4 w-4" strokeWidth={1.75} />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold">
                  {isAndroidBrowser
                    ? 'Pindah ke Aplikasi (Utamakan APK, lalu PWA)'
                    : 'Buka di Aplikasi PWA'}
                </p>
                <p className="text-[11px] text-emerald-50/90">
                  {isAndroidBrowser
                    ? 'Otomatis membuka APK Android bila terpasang, atau lanjut ke PWA tanpa login ulang.'
                    : 'Langsung masuk ke aplikasi terpasang dengan akun yang sedang aktif.'}
                </p>
              </div>
            </div>
            <ExternalLink className="h-4 w-4 shrink-0 text-emerald-100" />
          </button>

          <button
            type="button"
            disabled={busy}
            data-testid="handoff-stay-web-btn"
            onClick={handleStayWeb}
            className="w-full flex items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-stone-800 px-4 py-3 text-left transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-9 w-9 rounded-lg bg-stone-100 flex items-center justify-center shrink-0 text-stone-600">
                <Globe className="h-4 w-4" strokeWidth={1.75} />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-stone-900">Tetap di Browser Web</p>
                <p className="text-[11px] text-stone-500">
                  Lanjutkan bekerja di halaman browser ini saja.
                </p>
              </div>
            </div>
          </button>
        </div>

        <label className="flex items-center gap-2 text-xs text-stone-600 pt-1 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={rememberStayWeb}
            onChange={(e) => setRememberStayWeb(e.target.checked)}
            className="rounded border-stone-300 text-emerald-600 focus:ring-emerald-600"
          />
          <span>Ingat pilihan tetap di browser web untuk perangkat ini</span>
        </label>
      </div>
    </ModalShell>
  );
}
