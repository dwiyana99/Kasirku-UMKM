import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Clock,
  Eye,
  EyeOff,
  Fingerprint,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Play,
  ShoppingBag,
  Store,
  User,
} from 'lucide-react';
import { AUTH_SYNC_CHANNEL_NAME, useApp } from '../../context/AppContext';
import {
  authClient,
  fetchAuthConfigStatus,
  type AuthConfigStatusResponse,
} from '../../lib/auth-client';
import {
  HumanVerificationField,
  type HumanVerificationPayload,
  type NextCaptchaChallenge,
} from '../auth/HumanVerificationField';
import {
  buildNativeGoogleStartUrl,
  closeNativeExternalBrowser,
  extractOAuthHandoffFromDeepLink,
  getConfiguredMobileApiBaseUrl,
  isNativeCapacitorPlatform,
  openNativeExternalUrl,
  subscribeNativeOAuthReturn,
} from '../../lib/platform/mobile-fetch-bridge';
import {
  detectNativeBiometricStatus,
  type NativeBiometricStatus,
} from '../../lib/platform/native-biometric';
import { buildUpgradeFromTrialUrl } from '../../lib/platform/app-experience';

interface MobileAppLoginScreenProps {
  initialMode?: 'LOGIN' | 'REGISTER';
}

type RecoveryView = 'NONE' | 'FORGOT_PASSWORD' | 'FIND_ACCOUNT';

function GoogleLogoIcon() {
  return (
    <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.9l-3.87-3c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.29v3.1A12 12 0 0 0 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.29 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.29a12 12 0 0 0 0 10.8l4-3.1z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.6l4 3.1C6.23 6.86 8.88 4.75 12 4.75z"
      />
    </svg>
  );
}

/**
 * Play Store-style Login / Register screen rendered exclusively inside Android
 * APK & AAB builds (and `?platform=android` preview). Keeps the web landing
 * and web login completely separate.
 */
export function MobileAppLoginScreen({ initialMode = 'LOGIN' }: MobileAppLoginScreenProps) {
  const {
    loginAsCustomer,
    loginWithNativeBiometric,
    hydrateFromBetterAuthSession,
    betterAuthError,
    navigate,
  } = useApp();

  const [mode, setMode] = useState<'LOGIN' | 'REGISTER'>(initialMode);
  const [recoveryView, setRecoveryView] = useState<RecoveryView>('NONE');

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [humanPayload, setHumanPayload] = useState<HumanVerificationPayload>({ mode: 'code' });
  const [captchaRefreshSignal, setCaptchaRefreshSignal] = useState(0);
  const [externalChallenge, setExternalChallenge] = useState<NextCaptchaChallenge | null>(null);

  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');

  const [recIdentifier, setRecIdentifier] = useState('');
  const [recStep, setRecStep] = useState<'REQUEST' | 'VERIFY'>('REQUEST');
  const [recCode, setRecCode] = useState('');
  const [recNewPassword, setRecNewPassword] = useState('');
  const [recConfirmPassword, setRecConfirmPassword] = useState('');
  const [recMaskedTarget, setRecMaskedTarget] = useState('');
  const [recDevCode, setRecDevCode] = useState<string | null>(null);
  const [recMessage, setRecMessage] = useState<string | null>(null);
  const [recFoundAccounts, setRecFoundAccounts] = useState<
    Array<{
      roleLabel: string;
      maskedEmail: string;
      maskedUsername: string | null;
      fullName: string;
    }>
  >([]);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [trialExpiredInfo, setTrialExpiredInfo] = useState<{ expiresAt?: string } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [isBioLoading, setIsBioLoading] = useState(false);

  const isNativeApp = isNativeCapacitorPlatform();
  const [nativeBioStatus, setNativeBioStatus] = useState<NativeBiometricStatus>({
    supported: false,
    enrolled: false,
    meta: null,
  });
  const [authConfig, setAuthConfig] = useState<AuthConfigStatusResponse>({
    googleAuthConfigured: false,
    betterAuthSecretConfigured: false,
    databaseConfigured: false,
    betterAuthReady: false,
  });

  useEffect(() => {
    setMode(initialMode);
    setError(null);
    setTrialExpiredInfo(null);
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('forgot') === '1') {
        setRecoveryView('FORGOT_PASSWORD');
        setRecStep('REQUEST');
      } else {
        setRecoveryView('NONE');
      }
      if (params.get('reason') === 'idle_timeout') {
        setNotice('Sesi berakhir otomatis karena tidak ada aktivitas. Silakan masuk kembali.');
      } else if (params.get('oauth_error') === '1') {
        setError('Login Google dibatalkan atau gagal. Silakan coba lagi.');
      }
    }
  }, [initialMode]);

  useEffect(() => {
    let active = true;
    void fetchAuthConfigStatus().then((cfg) => {
      if (active) setAuthConfig(cfg);
    });
    if (isNativeApp) {
      void detectNativeBiometricStatus().then((status) => {
        if (active) setNativeBioStatus(status);
      });
    }
    return () => {
      active = false;
    };
  }, [isNativeApp]);

  useEffect(() => {
    if (betterAuthError) setError(betterAuthError);
  }, [betterAuthError]);

  const handledNativeHandoffsRef = useRef<Set<string>>(new Set());
  const nativeBrowserCancelTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isNativeCapacitorPlatform()) return;
    let active = true;
    let cleanup: (() => void) | null = null;

    const handleDeepLinkUrl = async (rawUrl: string) => {
      if (!active) return;
      const parsed = extractOAuthHandoffFromDeepLink(rawUrl);
      if (!parsed.matched) return;

      if (nativeBrowserCancelTimerRef.current !== null) {
        window.clearTimeout(nativeBrowserCancelTimerRef.current);
        nativeBrowserCancelTimerRef.current = null;
      }

      await closeNativeExternalBrowser();

      if (parsed.error) {
        setIsGoogleLoading(false);
        setError(parsed.error);
        return;
      }
      if (!parsed.handoffCode) {
        setIsGoogleLoading(false);
        setError('Kode verifikasi Google tidak ditemukan. Silakan coba lagi.');
        return;
      }
      if (handledNativeHandoffsRef.current.has(parsed.handoffCode)) return;
      handledNativeHandoffsRef.current.add(parsed.handoffCode);

      setIsGoogleLoading(true);
      const res = await hydrateFromBetterAuthSession(parsed.handoffCode);
      if (!active) return;
      setIsGoogleLoading(false);
      if (!res.ok) {
        setError(res.error || 'Gagal memuat sesi Google di aplikasi Android.');
        if (res.trialExpired) {
          setTrialExpiredInfo({ expiresAt: res.expiresAt });
        }
        return;
      }
      if (res.needsOnboarding) {
        navigate('/onboarding?mode=real&source=oauth', { replace: true });
      } else if (res.defaultRoute) {
        navigate(res.defaultRoute, { replace: true });
      }
    };

    void subscribeNativeOAuthReturn({
      onUrl: (url) => {
        void handleDeepLinkUrl(url);
      },
      onBrowserFinished: () => {
        if (nativeBrowserCancelTimerRef.current !== null) {
          window.clearTimeout(nativeBrowserCancelTimerRef.current);
        }
        nativeBrowserCancelTimerRef.current = window.setTimeout(() => {
          nativeBrowserCancelTimerRef.current = null;
          if (active) setIsGoogleLoading(false);
        }, 450);
      },
    }).then((unsub) => {
      if (active) cleanup = unsub;
      else unsub();
    });

    return () => {
      active = false;
      if (nativeBrowserCancelTimerRef.current !== null) {
        window.clearTimeout(nativeBrowserCancelTimerRef.current);
      }
      cleanup?.();
    };
  }, [hydrateFromBetterAuthSession, navigate]);

  // Listen for auth broadcast cleanup across tabs in preview mode
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel(AUTH_SYNC_CHANNEL_NAME);
    } catch {
      channel = null;
    }
    return () => channel?.close();
  }, []);

  const handleHumanChange = useCallback((next: HumanVerificationPayload) => {
    setHumanPayload(next);
  }, []);

  const launchGoogleOAuth = async () => {
    setError(null);
    setTrialExpiredInfo(null);
    const configuredMobileBase = getConfiguredMobileApiBaseUrl();

    if (isNativeApp && !configuredMobileBase) {
      setError(
        'Alamat server backend belum terpasang pada build APK ini. Bangun ulang APK dengan mengisi URL Server Vercel.',
      );
      return;
    }

    if (!authConfig.googleAuthConfigured || !authConfig.betterAuthReady) {
      setError(
        'Login Google belum siap atau koneksi server belum aktif. Anda tetap bisa masuk dengan Username/Password atau coba Demo 7 Hari.',
      );
      return;
    }

    setIsGoogleLoading(true);
    try {
      if (isNativeApp) {
        const startUrl = buildNativeGoogleStartUrl(configuredMobileBase);
        if (!startUrl) {
          setIsGoogleLoading(false);
          setError('Alamat login Google tidak valid.');
          return;
        }
        const openResult = await openNativeExternalUrl(startUrl);
        if (openResult === 'failed') {
          setIsGoogleLoading(false);
          setError('Browser sistem tidak ditemukan. Pastikan Google Chrome tersedia di perangkat.');
        }
        return;
      }

      const callbackURL = `${window.location.origin}/login?oauth_callback=1`;
      const callSocialOnce = () =>
        authClient.signIn.social({
          provider: 'google',
          callbackURL,
          newUserCallbackURL: callbackURL,
          disableRedirect: true,
        });
      let res = await callSocialOnce();
      let authUrl = (res.data as { url?: string } | null)?.url;
      const errStatus = (res.error as { status?: number } | null)?.status;
      if ((res.error || !authUrl) && (!errStatus || errStatus >= 500)) {
        await new Promise<void>((resolve) => window.setTimeout(resolve, 700));
        res = await callSocialOnce();
        authUrl = (res.data as { url?: string } | null)?.url;
      }
      if (res.error || !authUrl) {
        setIsGoogleLoading(false);
        setError(res.error?.message || 'Gagal memulai login Google.');
        return;
      }
      window.location.assign(authUrl);
    } catch {
      setIsGoogleLoading(false);
      setError('Gagal menghubungi layanan login Google. Periksa koneksi internet Anda.');
    }
  };

  const handleFingerprintLogin = async () => {
    setError(null);
    setTrialExpiredInfo(null);
    if (!isNativeApp) {
      setError(
        'Login sidik jari perangkat aktif pada APK/AAB Android. Masuk dengan Username/Password lalu aktifkan di menu Akun.',
      );
      return;
    }
    if (!nativeBioStatus.supported) {
      setError(
        nativeBioStatus.reason || 'Sensor sidik jari belum aktif di pengaturan perangkat Android ini.',
      );
      return;
    }
    if (!nativeBioStatus.enrolled) {
      setError(
        'Sidik jari belum diaktifkan. Masuk sekali pakai Username/Password atau Google, lalu aktifkan Sidik Jari di menu Akun.',
      );
      return;
    }
    setIsBioLoading(true);
    try {
      const res = await loginWithNativeBiometric();
      if (!res.ok) {
        setError(res.error || 'Verifikasi sidik jari gagal.');
        void detectNativeBiometricStatus().then(setNativeBioStatus);
      }
    } finally {
      setIsBioLoading(false);
    }
  };

  const handleManualLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setTrialExpiredInfo(null);
    const idTrim = identifier.trim();
    if (!idTrim || !password) {
      setError('Masukkan username atau email beserta kata sandi.');
      return;
    }
    if (humanPayload.mode === 'turnstile') {
      if (!humanPayload.turnstileToken) {
        setError('Selesaikan verifikasi keamanan terlebih dahulu.');
        return;
      }
    } else if (!humanPayload.captchaAnswer?.trim()) {
      setError('Masukkan kode keamanan terlebih dahulu.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await loginAsCustomer(idTrim, password, {
        captchaChallengeToken: humanPayload.captchaChallengeToken,
        captchaAnswer: humanPayload.captchaAnswer,
        turnstileToken: humanPayload.turnstileToken,
      });
      if (!res.ok) {
        setError(res.error || 'Username/email atau kata sandi tidak sesuai.');
        if (res.trialExpired) {
          setTrialExpiredInfo({ expiresAt: res.expiresAt });
        }
        if (res.nextChallenge) {
          setExternalChallenge(res.nextChallenge);
        } else {
          setCaptchaRefreshSignal((n) => n + 1);
        }
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!regName.trim() || !regEmail.trim() || !regPassword) {
      setError('Lengkapi nama lengkap, email, dan kata sandi.');
      return;
    }
    if (regPassword.length < 8) {
      setError('Kata sandi minimal 8 karakter.');
      return;
    }
    if (regPassword !== regConfirmPassword) {
      setError('Konfirmasi kata sandi tidak sama.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (humanPayload.mode === 'turnstile' && !humanPayload.turnstileToken) {
        setError('Selesaikan verifikasi keamanan terlebih dahulu.');
        return;
      }
      if (humanPayload.mode !== 'turnstile' && !humanPayload.captchaAnswer?.trim()) {
        setError('Masukkan kode keamanan terlebih dahulu.');
        return;
      }
      const captchaRes = await fetch('/api/auth/captcha/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          captchaChallengeToken: humanPayload.captchaChallengeToken,
          captchaAnswer: humanPayload.captchaAnswer,
          turnstileToken: humanPayload.turnstileToken,
        }),
      });
      const captchaData = (await captchaRes.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        nextChallenge?: NextCaptchaChallenge;
      };
      if (!captchaRes.ok || !captchaData.ok) {
        setError(captchaData.error || 'Kode keamanan tidak valid.');
        if (captchaData.nextChallenge) setExternalChallenge(captchaData.nextChallenge);
        else setCaptchaRefreshSignal((n) => n + 1);
        return;
      }

      if (authConfig.betterAuthReady) {
        const signUpRes = await authClient.signUp.email({
          email: regEmail.trim().toLowerCase(),
          password: regPassword,
          name: regName.trim(),
        });
        if (signUpRes.error) {
          setError(
            signUpRes.error.message || 'Pendaftaran gagal. Pastikan email belum terdaftar.',
          );
          setCaptchaRefreshSignal((n) => n + 1);
          return;
        }
        await hydrateFromBetterAuthSession();
      }
      navigate('/onboarding?mode=real');
    } catch {
      setError('Gagal membuat akun baru. Coba lagi dalam beberapa saat.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleForgotPasswordRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setRecMessage(null);
    if (!recIdentifier.trim()) {
      setError('Masukkan email atau username akun Anda.');
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: recIdentifier.trim() }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        maskedEmail?: string;
        previewCode?: string;
        devCode?: string;
        message?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setError(data.error || 'Gagal mengirim kode pemulihan.');
        return;
      }
      setRecMaskedTarget(data.maskedEmail || recIdentifier.trim());
      setRecDevCode(data.previewCode ?? data.devCode ?? null);
      setRecMessage(data.message || 'Kode pemulihan 6 digit telah dikirim.');
      setRecStep('VERIFY');
    } catch {
      setError('Gagal menghubungi server.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetPasswordConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!recCode.trim() || recNewPassword.length < 6) {
      setError('Masukkan kode 6 digit dan kata sandi baru minimal 6 karakter.');
      return;
    }
    if (recNewPassword !== recConfirmPassword) {
      setError('Konfirmasi kata sandi baru tidak cocok.');
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/auth/reset-password-confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: recIdentifier.trim(),
          code: recCode.trim(),
          newPassword: recNewPassword,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; message?: string; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error || 'Kode pemulihan salah atau kedaluwarsa.');
        return;
      }
      setRecoveryView('NONE');
      setRecStep('REQUEST');
      setRecCode('');
      setRecNewPassword('');
      setRecConfirmPassword('');
      setRecDevCode(null);
      setNotice(data.message || 'Kata sandi diperbarui. Silakan masuk.');
      setCaptchaRefreshSignal((n) => n + 1);
    } catch {
      setError('Gagal memperbarui kata sandi.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleFindAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setRecFoundAccounts([]);
    if (!recIdentifier.trim()) {
      setError('Masukkan nomor WhatsApp terdaftar.');
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/auth/recover-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: recIdentifier.trim(), businessName: '' }),
      });
      const data = (await res.json()) as { matches?: typeof recFoundAccounts; error?: string };
      if (!res.ok) {
        setError(data.error || 'Pencarian akun gagal.');
        return;
      }
      setRecFoundAccounts(data.matches ?? []);
      if (!data.matches?.length) {
        setError('Tidak ditemukan akun dengan nomor tersebut.');
      }
    } catch {
      setError('Gagal mencari akun.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const busy = isSubmitting || isGoogleLoading || isBioLoading;

  return (
    <div
      data-testid="mobile-app-login-screen"
      className="min-h-screen bg-[#FAFAF9] text-[#1C1917] flex flex-col pb-[env(safe-area-inset-bottom)]"
    >
      {/* Clean Play Store-style emerald header block */}
      <header className="bg-[#059669] px-5 pt-[max(1.1rem,env(safe-area-inset-top))] pb-9 text-white rounded-b-[26px]">
        <div className="mx-auto flex w-full max-w-md items-center justify-between gap-3">
          {recoveryView !== 'NONE' ? (
            <button
              type="button"
              onClick={() => {
                setRecoveryView('NONE');
                setError(null);
              }}
              aria-label="Kembali ke halaman masuk"
              className="ka-press flex h-11 w-11 items-center justify-center rounded-xl bg-white/15 text-white hover:bg-white/25"
            >
              <ArrowLeft className="h-5 w-5" strokeWidth={1.75} />
            </button>
          ) : (
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/25">
              <Store className="h-5 w-5 text-white" strokeWidth={1.75} />
            </div>
          )}
          <span className="text-xs font-medium text-emerald-50/90">Aplikasi KasirAkun</span>
        </div>

        <div className="mx-auto mt-3 w-full max-w-md space-y-0.5">
          <h1 className="text-xl font-bold tracking-[-0.03em] leading-[1.15] text-white">
            {recoveryView === 'FORGOT_PASSWORD'
              ? 'Atur Ulang Sandi'
              : recoveryView === 'FIND_ACCOUNT'
                ? 'Cari Akun Anda'
                : mode === 'REGISTER'
                  ? 'Buat Akun Usaha'
                  : 'Selamat Datang'}
          </h1>
          <p className="text-xs text-emerald-50/90">
            {recoveryView === 'FORGOT_PASSWORD'
              ? 'Masukkan akun terdaftar untuk kode 6 digit.'
              : recoveryView === 'FIND_ACCOUNT'
                ? 'Cek akun via nomor WhatsApp.'
                : mode === 'REGISTER'
                  ? 'Daftar akun usaha baru.'
                  : 'Masuk ke akun usaha Anda.'}
          </p>
        </div>
      </header>

      {/* Main Play Store-style elevated sheet */}
      <main className="mx-auto w-full max-w-md flex-1 px-4 pb-5 -mt-6">
        <div className="rounded-2xl border border-[#E7E5E4] bg-white p-4 space-y-3">
          {recoveryView === 'NONE' && (
            <div
              role="tablist"
              aria-label="Pilih mode akun"
              className="grid grid-cols-2 gap-1 rounded-xl bg-stone-100 p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'LOGIN'}
                data-testid="mobile-tab-login"
                onClick={() => {
                  setMode('LOGIN');
                  setError(null);
                  setTrialExpiredInfo(null);
                }}
                className={`ka-press h-11 rounded-lg text-sm font-semibold transition-colors ${
                  mode === 'LOGIN' ? 'bg-white text-[#1C1917] shadow-xs' : 'text-[#57534E]'
                }`}
              >
                Masuk
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'REGISTER'}
                data-testid="mobile-tab-register"
                onClick={() => {
                  setMode('REGISTER');
                  setError(null);
                  setTrialExpiredInfo(null);
                }}
                className={`ka-press h-11 rounded-lg text-sm font-semibold transition-colors ${
                  mode === 'REGISTER' ? 'bg-white text-[#1C1917] shadow-xs' : 'text-[#57534E]'
                }`}
              >
                Daftar Baru
              </button>
            </div>
          )}

          {notice && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-900">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" strokeWidth={1.75} />
              <span>{notice}</span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="space-y-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs text-rose-800"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" strokeWidth={1.75} />
                <span>{error}</span>
              </div>
              {trialExpiredInfo && (
                <button
                  type="button"
                  data-testid="mobile-login-expired-buy-btn"
                  onClick={() => navigate(buildUpgradeFromTrialUrl({ reason: 'expired' }))}
                  className="ka-press flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#059669] px-3 text-xs font-semibold text-white hover:bg-[#047857]"
                >
                  <ShoppingBag className="h-4 w-4" strokeWidth={1.75} />
                  <span>Pilih &amp; Beli Paket Langganan</span>
                </button>
              )}
            </div>
          )}

          {/* RECOVERY: FORGOT PASSWORD */}
          {recoveryView === 'FORGOT_PASSWORD' && (
            <div className="space-y-4">
              {recStep === 'REQUEST' ? (
                <form onSubmit={handleForgotPasswordRequest} className="space-y-3.5">
                  <div>
                    <label
                      htmlFor="m-rec-id"
                      className="mb-1.5 block text-xs font-semibold text-[#1C1917]"
                    >
                      Username atau Email
                    </label>
                    <div className="relative">
                      <Mail
                        className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400"
                        strokeWidth={1.75}
                      />
                      <input
                        id="m-rec-id"
                        type="text"
                        value={recIdentifier}
                        onChange={(e) => setRecIdentifier(e.target.value)}
                        placeholder="contoh: budi@usaha.id"
                        className="h-12 w-full rounded-xl border border-[#E7E5E4] bg-white pl-10 pr-3.5 text-sm focus:border-[#059669] focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                        required
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="ka-press flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#059669] text-sm font-semibold text-white hover:bg-[#047857] disabled:opacity-60"
                  >
                    {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                    <span>Kirim Kode Pemulihan</span>
                  </button>
                </form>
              ) : (
                <form onSubmit={handleResetPasswordConfirm} className="space-y-3.5">
                  {recMessage && (
                    <div className="space-y-1 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                      <p className="font-medium">{recMessage}</p>
                      {recMaskedTarget && <p>Akun: {recMaskedTarget}</p>}
                      {recDevCode && (
                        <p className="font-mono font-semibold">Kode: {recDevCode}</p>
                      )}
                    </div>
                  )}
                  <input
                    type="text"
                    value={recCode}
                    onChange={(e) => setRecCode(e.target.value)}
                    placeholder="Kode 6 digit"
                    className="h-12 w-full rounded-xl border border-[#E7E5E4] px-3.5 text-sm font-mono tracking-widest focus:border-[#059669] focus:outline-none"
                    required
                  />
                  <input
                    type="password"
                    value={recNewPassword}
                    onChange={(e) => setRecNewPassword(e.target.value)}
                    placeholder="Kata sandi baru (min. 6 karakter)"
                    className="h-12 w-full rounded-xl border border-[#E7E5E4] px-3.5 text-sm focus:border-[#059669] focus:outline-none"
                    required
                  />
                  <input
                    type="password"
                    value={recConfirmPassword}
                    onChange={(e) => setRecConfirmPassword(e.target.value)}
                    placeholder="Ulangi kata sandi baru"
                    className="h-12 w-full rounded-xl border border-[#E7E5E4] px-3.5 text-sm focus:border-[#059669] focus:outline-none"
                    required
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="ka-press flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#059669] text-sm font-semibold text-white hover:bg-[#047857] disabled:opacity-60"
                  >
                    {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                    <span>Simpan Kata Sandi</span>
                  </button>
                </form>
              )}

              <div className="flex items-center justify-between pt-2 border-t border-stone-100 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setRecoveryView('NONE');
                    setRecStep('REQUEST');
                    setError(null);
                  }}
                  className="py-2 font-medium text-[#57534E]"
                >
                  Kembali Masuk
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRecoveryView('FIND_ACCOUNT');
                    setError(null);
                  }}
                  className="py-2 font-semibold text-[#059669]"
                >
                  Lupa username?
                </button>
              </div>
            </div>
          )}

          {/* RECOVERY: FIND ACCOUNT */}
          {recoveryView === 'FIND_ACCOUNT' && (
            <div className="space-y-3.5">
              <form onSubmit={handleFindAccount} className="space-y-3">
                <input
                  type="tel"
                  value={recIdentifier}
                  onChange={(e) => setRecIdentifier(e.target.value)}
                  placeholder="Nomor WhatsApp (cth: 081234567890)"
                  className="h-12 w-full rounded-xl border border-[#E7E5E4] px-3.5 text-sm font-mono focus:border-[#059669] focus:outline-none"
                  required
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="ka-press flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#059669] text-sm font-semibold text-white hover:bg-[#047857] disabled:opacity-60"
                >
                  {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>Cari Akun</span>
                </button>
              </form>
              {recFoundAccounts.map((acc, i) => (
                <div
                  key={`${acc.maskedEmail}-${i}`}
                  className="rounded-xl border border-[#E7E5E4] bg-stone-50 p-3 text-xs space-y-0.5"
                >
                  <p className="font-semibold text-[#1C1917]">
                    {acc.fullName} · {acc.roleLabel}
                  </p>
                  <p className="text-[#57534E]">Email: {acc.maskedEmail}</p>
                  {acc.maskedUsername && (
                    <p className="text-[#57534E]">Username: @{acc.maskedUsername}</p>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* LOGIN FORM */}
          {recoveryView === 'NONE' && mode === 'LOGIN' && (
            <div className="space-y-3">
              <form onSubmit={handleManualLogin} className="space-y-2.5">
                <div>
                  <label
                    htmlFor="mobile-login-id"
                    className="mb-1 block text-xs font-semibold text-[#1C1917]"
                  >
                    Username atau Email
                  </label>
                  <div className="relative">
                    <User
                      className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400"
                      strokeWidth={1.75}
                    />
                    <input
                      id="mobile-login-id"
                      type="text"
                      autoComplete="username"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="username atau email@usaha.id"
                      className="h-11 w-full rounded-xl border border-[#E7E5E4] bg-white pl-10 pr-3.5 text-sm text-[#1C1917] placeholder:text-stone-400 focus:border-[#059669] focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                      disabled={busy}
                      required
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label
                      htmlFor="mobile-login-pw"
                      className="text-xs font-semibold text-[#1C1917]"
                    >
                      Kata Sandi
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setRecoveryView('FORGOT_PASSWORD');
                        setRecStep('REQUEST');
                        setRecIdentifier(identifier);
                        setError(null);
                      }}
                      className="py-0.5 text-xs font-semibold text-[#059669]"
                    >
                      Lupa sandi?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock
                      className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400"
                      strokeWidth={1.75}
                    />
                    <input
                      id="mobile-login-pw"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Masukkan kata sandi"
                      className="h-11 w-full rounded-xl border border-[#E7E5E4] bg-white pl-10 pr-12 text-sm text-[#1C1917] placeholder:text-stone-400 focus:border-[#059669] focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                      disabled={busy}
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                      className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" strokeWidth={1.75} />
                      ) : (
                        <Eye className="h-4 w-4" strokeWidth={1.75} />
                      )}
                    </button>
                  </div>
                </div>

                <HumanVerificationField
                  refreshSignal={captchaRefreshSignal}
                  externalChallenge={externalChallenge}
                  onChange={handleHumanChange}
                  disabled={busy}
                />

                <button
                  type="submit"
                  disabled={busy}
                  data-testid="mobile-login-submit-btn"
                  className="ka-press flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#059669] px-4 text-sm font-semibold text-white hover:bg-[#047857] disabled:opacity-60"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Memeriksa akun...</span>
                    </>
                  ) : (
                    <>
                      <span>Masuk</span>
                      <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
                    </>
                  )}
                </button>
              </form>

              <div className="relative flex items-center">
                <div className="flex-grow border-t border-[#E7E5E4]" />
                <span className="mx-3 shrink-0 text-[11px] text-[#57534E]">atau masuk cepat</span>
                <div className="flex-grow border-t border-[#E7E5E4]" />
              </div>

              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void launchGoogleOAuth()}
                  className="ka-press flex h-11 w-full items-center justify-center gap-2.5 rounded-xl border border-[#E7E5E4] bg-white px-4 text-sm font-semibold text-[#1C1917] hover:bg-stone-50 disabled:opacity-60"
                >
                  {isGoogleLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin text-[#57534E]" />
                  ) : (
                    <GoogleLogoIcon />
                  )}
                  <span>Lanjutkan dengan Google</span>
                </button>

                {isNativeApp && (
                  <button
                    type="button"
                    disabled={busy || !nativeBioStatus.supported}
                    onClick={() => void handleFingerprintLogin()}
                    className="ka-press flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#E7E5E4] bg-white px-4 text-sm font-semibold text-[#1C1917] hover:bg-stone-50 disabled:opacity-50"
                  >
                    {isBioLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin text-[#059669]" />
                    ) : (
                      <Fingerprint className="h-4 w-4 text-[#059669]" strokeWidth={1.75} />
                    )}
                    <span className="truncate">
                      {nativeBioStatus.enrolled && nativeBioStatus.meta
                        ? `Sidik Jari (${nativeBioStatus.meta.email})`
                        : 'Masuk dengan Sidik Jari'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* REGISTER REAL ACCOUNT FORM */}
          {recoveryView === 'NONE' && mode === 'REGISTER' && (
            <div className="space-y-4">
              <form onSubmit={handleRegisterSubmit} className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#1C1917]">
                    Nama Lengkap
                  </label>
                  <div className="relative">
                    <User
                      className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400"
                      strokeWidth={1.75}
                    />
                    <input
                      type="text"
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      placeholder="Nama pemilik usaha"
                      className="h-12 w-full rounded-xl border border-[#E7E5E4] pl-10 pr-3.5 text-sm focus:border-[#059669] focus:outline-none"
                      disabled={busy}
                      required
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#1C1917]">Email</label>
                  <div className="relative">
                    <Mail
                      className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400"
                      strokeWidth={1.75}
                    />
                    <input
                      type="email"
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="nama@gmail.com"
                      className="h-12 w-full rounded-xl border border-[#E7E5E4] pl-10 pr-3.5 text-sm focus:border-[#059669] focus:outline-none"
                      disabled={busy}
                      required
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#1C1917]">
                    Kata Sandi
                  </label>
                  <div className="relative">
                    <KeyRound
                      className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400"
                      strokeWidth={1.75}
                    />
                    <input
                      type="password"
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      placeholder="Minimal 8 karakter"
                      className="h-12 w-full rounded-xl border border-[#E7E5E4] pl-10 pr-3.5 text-sm focus:border-[#059669] focus:outline-none"
                      disabled={busy}
                      required
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#1C1917]">
                    Ulangi Kata Sandi
                  </label>
                  <input
                    type="password"
                    value={regConfirmPassword}
                    onChange={(e) => setRegConfirmPassword(e.target.value)}
                    placeholder="Ketik ulang kata sandi"
                    className="h-12 w-full rounded-xl border border-[#E7E5E4] px-3.5 text-sm focus:border-[#059669] focus:outline-none"
                    disabled={busy}
                    required
                  />
                </div>

                <HumanVerificationField
                  refreshSignal={captchaRefreshSignal}
                  externalChallenge={externalChallenge}
                  onChange={handleHumanChange}
                  disabled={busy}
                />

                <button
                  type="submit"
                  disabled={busy}
                  className="ka-press flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#059669] text-sm font-semibold text-white hover:bg-[#047857] disabled:opacity-60"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Menyiapkan akun...</span>
                    </>
                  ) : (
                    <span>Daftar &amp; Atur Usaha</span>
                  )}
                </button>
              </form>

              <button
                type="button"
                disabled={busy}
                onClick={() => void launchGoogleOAuth()}
                className="ka-press flex h-12 w-full items-center justify-center gap-2.5 rounded-xl border border-[#E7E5E4] bg-white px-4 text-sm font-semibold text-[#1C1917] hover:bg-stone-50"
              >
                <GoogleLogoIcon />
                <span>Daftar dengan Google</span>
              </button>
            </div>
          )}
        </div>

        {/* Dedicated Play Store-style 7-Day Demo CTA Card */}
        {recoveryView === 'NONE' && (
          <button
            type="button"
            data-testid="mobile-goto-demo-trial-btn"
            onClick={() => navigate('/demo')}
            className="ka-press mt-3 flex w-full items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-left hover:bg-emerald-100/70"
          >
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#059669] text-white">
                <Play className="h-5 w-5" strokeWidth={1.75} />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-emerald-950">Coba Akun Demo Gratis 7 Hari</p>
                <p className="text-xs text-emerald-800">
                  Buat akun singkat, lalu pilih jenis usaha &amp; paket
                </p>
              </div>
            </div>
            <ArrowRight className="h-5 w-5 shrink-0 text-[#059669]" strokeWidth={1.75} />
          </button>
        )}
      </main>
    </div>
  );
}
