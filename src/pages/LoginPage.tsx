import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Fingerprint,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  QrCode,
  RefreshCw,
  ShoppingBag,
  Smartphone,
  Store,
  User,
} from 'lucide-react';
import { AUTH_SYNC_CHANNEL_NAME, useApp } from '../context/AppContext';
import {
  authClient,
  fetchAuthConfigStatus,
  type AuthConfigStatusResponse,
} from '../lib/auth-client';
import {
  detectPasskeyCapability,
  type PasskeyCapability,
} from '../lib/auth/passkey-client';
import {
  HumanVerificationField,
  type HumanVerificationPayload,
  type NextCaptchaChallenge,
} from '../components/auth/HumanVerificationField';
import {
  buildNativeGoogleStartUrl,
  closeNativeExternalBrowser,
  extractOAuthHandoffFromDeepLink,
  getConfiguredMobileApiBaseUrl,
  isNativeCapacitorPlatform,
  openNativeExternalUrl,
  subscribeNativeOAuthReturn,
} from '../lib/platform/mobile-fetch-bridge';
import {
  detectNativeBiometricStatus,
  type NativeBiometricStatus,
} from '../lib/platform/native-biometric';
import { buildUpgradeFromTrialUrl } from '../lib/platform/app-experience';

interface LoginPageProps {
  /** Retained as optional prop for route backwards compatibility; login is now unified across all roles */
  initialTab?: 'CUSTOMER' | 'MASTER';
  initialMode?: 'LOGIN' | 'REGISTER';
}

type RecoveryView = 'NONE' | 'FORGOT_PASSWORD' | 'FIND_ACCOUNT';

function GoogleLogoIcon() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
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

export function LoginPage({ initialMode = 'LOGIN' }: LoginPageProps) {
  const {
    loginAsCustomer,
    loginWithPasskey,
    loginWithNativeBiometric,
    completeServerAuthPayload,
    hydrateFromBetterAuthSession,
    betterAuthError,
    navigate,
  } = useApp();

  const [mode, setMode] = useState<'LOGIN' | 'REGISTER'>(initialMode);
  const [loginMethod, setLoginMethod] = useState<'PASSWORD' | 'OTP' | 'QR'>('PASSWORD');
  const [recoveryView, setRecoveryView] = useState<RecoveryView>('NONE');

  // 1-Time OTP Login state (scoped strictly to 1 registered user — zero collision)
  const [otpIdentifier, setOtpIdentifier] = useState('');
  const [otpEmail, setOtpEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpPreviewCode, setOtpPreviewCode] = useState<string | null>(null);
  const [otpStep, setOtpStep] = useState<'REQUEST' | 'VERIFY'>('REQUEST');

  // Cross-Device QR Login Pairing state (approved from user's already signed-in device)
  const [qrChallengeId, setQrChallengeId] = useState<string | null>(null);
  const [qrPairCode, setQrPairCode] = useState<string | null>(null);
  const [qrRemainingSec, setQrRemainingSec] = useState<number>(0);
  const [qrLoading, setQrLoading] = useState(false);

  // Unified credentials state (works for Master Admin, Owner, and Staff automatically)
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Human verification state (Random-code CAPTCHA or Cloudflare Turnstile)
  const [humanPayload, setHumanPayload] = useState<HumanVerificationPayload>({ mode: 'code' });
  const [captchaRefreshSignal, setCaptchaRefreshSignal] = useState(0);
  const [externalChallenge, setExternalChallenge] = useState<NextCaptchaChallenge | null>(null);

  // Registration state
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');

  // Recovery state (Forgot Password / Find Account)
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
      allowGoogleLogin: boolean;
      allowPasswordLogin: boolean;
    }>
  >([]);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [trialExpiredInfo, setTrialExpiredInfo] = useState<{ expiresAt?: string } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [isPasskeyLoading, setIsPasskeyLoading] = useState(false);
  const [passkeyCap, setPasskeyCap] = useState<PasskeyCapability>({
    supported: true,
    platformAuthenticator: true,
    isCrossOriginIframe: false,
  });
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
  const [otherTabMasterSession, setOtherTabMasterSession] = useState<{
    email: string;
    fullName?: string;
  } | null>(null);

  const [isOAuthCallbackPending, setIsOAuthCallbackPending] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('oauth_callback') === '1';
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
      if (params.get('oauth_callback') === '1') {
        setIsOAuthCallbackPending(true);
      } else {
        setIsOAuthCallbackPending(false);
      }
      if (params.get('reason') === 'idle_timeout') {
        setNotice('Sesi Anda berakhir otomatis karena tidak ada aktivitas. Silakan masuk kembali.');
      } else if (params.get('oauth_error') === '1') {
        setError('Login dengan Google dibatalkan atau gagal. Silakan coba masuk kembali.');
        setNotice(null);
      } else {
        setNotice(null);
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
    } else {
      void detectPasskeyCapability().then((cap) => {
        if (active) setPasskeyCap(cap);
      });
    }

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel(AUTH_SYNC_CHANNEL_NAME);
        channel.onmessage = (ev: MessageEvent) => {
          if (!active) return;
          const msg = ev.data as { type?: string; email?: string; fullName?: string } | null;
          if (!msg?.type) return;
          if (msg.type === 'ACTIVE_MASTER_SESSION' && msg.email) {
            setOtherTabMasterSession({ email: msg.email, fullName: msg.fullName });
          } else if (msg.type === 'LOGOUT') {
            setOtherTabMasterSession(null);
          }
        };
        channel.postMessage({ type: 'PING_ACTIVE_SESSION' });
      } catch {
        channel = null;
      }
    }

    return () => {
      active = false;
      channel?.close();
    };
  }, []);

  useEffect(() => {
    if (betterAuthError) {
      setIsOAuthCallbackPending(false);
      setError(betterAuthError);
    }
  }, [betterAuthError]);

  // Listen for Google OAuth popup completion postMessage (iframe-safe)
  useEffect(() => {
    const onMessage = async (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const payload = event.data as
        | { type?: string; handoffCode?: string; error?: string }
        | null;
      if (
        !payload ||
        (payload.type !== 'KASIRAKUN_OAUTH_SUCCESS' && payload.type !== 'KASIRAKUN_OAUTH_COMPLETE')
      ) {
        return;
      }
      if (payload.error) {
        setIsGoogleLoading(false);
        setError(payload.error);
        return;
      }
      if (!payload.handoffCode) {
        setIsGoogleLoading(false);
        setError('Kode verifikasi Google tidak ditemukan. Silakan coba lagi.');
        return;
      }
      const res = await hydrateFromBetterAuthSession(payload.handoffCode);
      setIsGoogleLoading(false);
      if (!res.ok) {
        setError(res.error || 'Gagal memuat sesi Google.');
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
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [hydrateFromBetterAuthSession, navigate]);

  const handledNativeHandoffsRef = useRef<Set<string>>(new Set());
  const nativeBrowserCancelTimerRef = useRef<number | null>(null);

  // Listen for native Android APK deep-link return (`id.kasirakun.umkm://oauth-callback?handoffCode=...`)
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
        setError('Kode verifikasi Google tidak ditemukan saat kembali ke aplikasi. Silakan coba lagi.');
        return;
      }
      if (handledNativeHandoffsRef.current.has(parsed.handoffCode)) {
        return;
      }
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
        // Delay slightly so a deep-link handoff arriving immediately on close can win
        nativeBrowserCancelTimerRef.current = window.setTimeout(() => {
          nativeBrowserCancelTimerRef.current = null;
          if (active) setIsGoogleLoading(false);
        }, 450);
      },
    }).then((unsub) => {
      if (active) {
        cleanup = unsub;
      } else {
        unsub();
      }
    });

    return () => {
      active = false;
      if (nativeBrowserCancelTimerRef.current !== null) {
        window.clearTimeout(nativeBrowserCancelTimerRef.current);
        nativeBrowserCancelTimerRef.current = null;
      }
      cleanup?.();
    };
  }, [hydrateFromBetterAuthSession, navigate]);

  const handleHumanChange = useCallback((next: HumanVerificationPayload) => {
    setHumanPayload(next);
  }, []);

  const verifyHumanBeforeQuickAuth = async (): Promise<boolean> => {
    if (humanPayload.mode === 'turnstile') {
      if (!humanPayload.turnstileToken) {
        setError('Selesaikan verifikasi Cloudflare Turnstile terlebih dahulu.');
        return false;
      }
    } else if (!humanPayload.captchaAnswer?.trim()) {
      setError('Masukkan kode verifikasi keamanan terlebih dahulu sebelum melanjutkan.');
      return false;
    }

    try {
      const res = await fetch('/api/auth/captcha/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          captchaChallengeToken: humanPayload.captchaChallengeToken,
          captchaAnswer: humanPayload.captchaAnswer,
          turnstileToken: humanPayload.turnstileToken,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        nextChallenge?: NextCaptchaChallenge;
      };
      if (!res.ok || !data.ok) {
        setError(data.error || 'Kode verifikasi keamanan tidak valid.');
        if (data.nextChallenge) {
          setExternalChallenge(data.nextChallenge);
        } else {
          setCaptchaRefreshSignal((n) => n + 1);
        }
        return false;
      }
      return true;
    } catch {
      setError('Gagal memverifikasi keamanan dengan server.');
      return false;
    }
  };

  /**
   * Unified Google OAuth launcher.
   * Better Auth + /api/auth/better-auth/exchange automatically detects whether the signed-in
   * Google email belongs to Master Admin, Pemilik UMKM, Pegawai, or a brand-new user.
   */
  const launchGoogleOAuth = async () => {
    setError(null);
    const isNativeApp = isNativeCapacitorPlatform();
    const configuredMobileBase = getConfiguredMobileApiBaseUrl();

    if (isNativeApp && !configuredMobileBase) {
      setError(
        'Alamat server backend belum terpasang pada build APK ini. Bangun ulang APK dengan mengisi URL Server Vercel.'
      );
      return;
    }

    if (!authConfig.googleAuthConfigured || !authConfig.betterAuthReady) {
      setError(
        isNativeApp
          ? 'Login Google belum siap atau server belum terjangkau. Pastikan koneksi internet aktif dan GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / DATABASE_URL sudah terpasang di Vercel.'
          : 'Login Google belum aktif di server ini. Lengkapi GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, dan DATABASE_URL Neon, atau masuk dengan username/email & kata sandi.'
      );
      return;
    }

    setIsGoogleLoading(true);

    const requestSocialUrlWithTimeout = async (callbackURL: string) => {
      const attemptOnce = async () => {
        const timeoutMs = 25_000;
        let timerId: number | null = null;
        try {
          return await Promise.race([
            authClient.signIn.social({
              provider: 'google',
              callbackURL,
              newUserCallbackURL: callbackURL,
              disableRedirect: true,
            }),
            new Promise<never>((_, reject) => {
              timerId = window.setTimeout(() => {
                reject(new Error('OAUTH_TIMEOUT'));
              }, timeoutMs);
            }),
          ]);
        } finally {
          if (timerId !== null) window.clearTimeout(timerId);
        }
      };

      try {
        const first = await attemptOnce();
        const authUrl = (first.data as { url?: string } | null)?.url;
        if (!first.error && authUrl) {
          return first;
        }
        const status = (first.error as { status?: number } | null)?.status;
        if (status && status >= 400 && status < 500) {
          return first;
        }
        // Neon cold-start / transient server wakeup: wait briefly and retry once automatically
        await new Promise<void>((resolve) => window.setTimeout(resolve, 700));
        return await attemptOnce();
      } catch (err) {
        if (err instanceof Error && err.message === 'OAUTH_TIMEOUT') {
          throw err;
        }
        await new Promise<void>((resolve) => window.setTimeout(resolve, 700));
        return await attemptOnce();
      }
    };

    const isSafeHttpUrl = (candidate: string): boolean => {
      try {
        const parsed = new URL(candidate);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:';
      } catch {
        return false;
      }
    };

    try {
      // 1. Native Android APK (Capacitor): open /api/auth/native-google-start directly in Chrome Custom Tab
      // so the Better Auth state cookie and Google callback share Chrome's cookie jar (zero state mismatch
      // and avoids Google's embedded WebView disallowed_useragent block).
      if (isNativeApp) {
        const startUrl = buildNativeGoogleStartUrl(configuredMobileBase);
        if (!startUrl || !isSafeHttpUrl(startUrl)) {
          setIsGoogleLoading(false);
          setError('Alamat login Google native tidak valid. Periksa konfigurasi URL Server Vercel.');
          return;
        }
        const openResult = await openNativeExternalUrl(startUrl);
        if (openResult === 'failed') {
          setIsGoogleLoading(false);
          setError('Tidak dapat membuka browser sistem untuk login Google. Pastikan Chrome tersedia di perangkat ini.');
        }
        return;
      }

      let inIframe = false;
      try {
        inIframe = window.self !== window.top;
      } catch {
        inIframe = true;
      }

      const callbackURL = inIframe
        ? `${window.location.origin}/api/auth/oauth-popup-done`
        : `${window.location.origin}/login?oauth_callback=1`;

      // 2. Sandboxed iframe preview: open popup + receive postMessage handoffCode
      if (inIframe) {
        const res = await requestSocialUrlWithTimeout(callbackURL);
        if (res.error) {
          setIsGoogleLoading(false);
          setError(res.error.message || 'Gagal memulai login Google.');
          setCaptchaRefreshSignal((n) => n + 1);
          return;
        }
        const authUrl = (res.data as { url?: string } | null)?.url;
        if (!authUrl || !isSafeHttpUrl(authUrl)) {
          setIsGoogleLoading(false);
          setError('URL otorisasi Google tidak tersedia dari server.');
          setCaptchaRefreshSignal((n) => n + 1);
          return;
        }
        const popup = window.open(
          authUrl,
          'kasirakun_google_oauth',
          'width=520,height=660,menubar=no,toolbar=no,status=no'
        );
        if (!popup) {
          setIsGoogleLoading(false);
          setError('Jendela popup diblokir browser. Izinkan popup untuk melanjutkan login Google.');
          return;
        }
        const pollTimer = window.setInterval(() => {
          if (popup.closed) {
            window.clearInterval(pollTimer);
            setIsGoogleLoading(false);
          }
        }, 700);
        return;
      }

      // 3. Regular web browser / PWA: fetch auth URL and redirect explicitly (never leave button stuck loading)
      const res = await requestSocialUrlWithTimeout(callbackURL);
      if (res.error) {
        setIsGoogleLoading(false);
        setError(res.error.message || 'Gagal memulai login Google.');
        setCaptchaRefreshSignal((n) => n + 1);
        return;
      }
      const authUrl = (res.data as { url?: string } | null)?.url;
      if (!authUrl || !isSafeHttpUrl(authUrl)) {
        setIsGoogleLoading(false);
        setError('URL otorisasi Google tidak tersedia dari server.');
        setCaptchaRefreshSignal((n) => n + 1);
        return;
      }
      window.location.assign(authUrl);
    } catch (err) {
      setIsGoogleLoading(false);
      const isTimeout = err instanceof Error && err.message === 'OAUTH_TIMEOUT';
      setError(
        isTimeout
          ? 'Permintaan login Google terlalu lama. Periksa koneksi internet Anda lalu coba lagi.'
          : 'Gagal menghubungi layanan autentikasi Google.'
      );
      setCaptchaRefreshSignal((n) => n + 1);
    }
  };

  const handlePasskeyLogin = async () => {
    setError(null);
    if (isNativeApp) {
      if (!nativeBioStatus.supported) {
        setError(
          nativeBioStatus.reason || 'Sensor sidik jari belum tersedia atau belum aktif di HP Android ini.'
        );
        return;
      }
      if (!nativeBioStatus.enrolled) {
        setError(
          'Sidik jari belum diaktifkan di HP ini. Masuk dulu pakai Username/Password atau Google, lalu aktifkan Sidik Jari di menu Akun.'
        );
        return;
      }
      setIsPasskeyLoading(true);
      try {
        const res = await loginWithNativeBiometric();
        if (!res.ok) {
          setError(res.error || 'Verifikasi sidik jari gagal.');
          // Re-read status in case expired/revoked token cleared local enrollment
          void detectNativeBiometricStatus().then(setNativeBioStatus);
          return;
        }
      } finally {
        setIsPasskeyLoading(false);
      }
      return;
    }

    if (!passkeyCap.supported) {
      setError(passkeyCap.reason || 'Browser ini belum mendukung Passkey / sidik jari.');
      return;
    }

    setIsPasskeyLoading(true);
    try {
      // Omit targetTab so Passkey automatically matches Master Admin, Owner, or Staff credentials
      const res = await loginWithPasskey({
        identifier: identifier.trim() || undefined,
      });
      if (!res.ok) {
        setError(res.error || 'Verifikasi Passkey gagal.');
        return;
      }
      // Navigation is already triggered atomically inside loginWithPasskey
    } finally {
      setIsPasskeyLoading(false);
    }
  };

  const handleManualLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const idTrim = identifier.trim();
    if (!idTrim || !password) {
      setError('Masukkan username atau email beserta kata sandi.');
      return;
    }

    if (humanPayload.mode === 'turnstile') {
      if (!humanPayload.turnstileToken) {
        setError('Selesaikan verifikasi Cloudflare Turnstile terlebih dahulu.');
        return;
      }
    } else if (!humanPayload.captchaAnswer?.trim()) {
      setError('Masukkan kode verifikasi keamanan terlebih dahulu.');
      return;
    }

    setIsSubmitting(true);
    setTrialExpiredInfo(null);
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
        return;
      }
      // Navigation is already triggered atomically inside loginAsCustomer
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
      const humanOk = await verifyHumanBeforeQuickAuth();
      if (!humanOk) {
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
            signUpRes.error.message ||
              'Pendaftaran akun gagal. Pastikan email belum pernah terdaftar.'
          );
          setCaptchaRefreshSignal((n) => n + 1);
          return;
        }
        await hydrateFromBetterAuthSession();
      }
      navigate('/onboarding?mode=real');
    } catch {
      setError('Gagal membuat akun baru. Silakan coba kembali.');
      setCaptchaRefreshSignal((n) => n + 1);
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
      setRecMessage(data.message || 'Kode pemulihan 6 digit telah dibuat.');
      setRecStep('VERIFY');
    } catch {
      setError('Gagal menghubungi server pemulihan sandi.');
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
        setError(data.error || 'Kode verifikasi salah atau kedaluwarsa.');
        return;
      }
      setRecoveryView('NONE');
      setRecStep('REQUEST');
      setRecCode('');
      setRecNewPassword('');
      setRecConfirmPassword('');
      setRecDevCode(null);
      setNotice(data.message || 'Kata sandi berhasil diperbarui. Silakan masuk.');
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
      setError('Masukkan nomor HP / WhatsApp terdaftar Anda.');
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/auth/recover-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: recIdentifier.trim(),
          businessName: '',
        }),
      });
      const data = (await res.json()) as {
        matches?: typeof recFoundAccounts;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || 'Pencarian akun gagal.');
        return;
      }
      setRecFoundAccounts(data.matches ?? []);
      if (!data.matches || data.matches.length === 0) {
        setError('Tidak ditemukan akun yang cocok dengan nomor tersebut.');
      }
    } catch {
      setError('Gagal mencari akun di server.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOtpRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!otpIdentifier.trim()) {
      setError('Masukkan email atau username akun terdaftar terlebih dahulu.');
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/auth/otp/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: otpIdentifier.trim(), channel: 'WHATSAPP' }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        email?: string;
        previewCode?: string;
        message?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setError(data.error || 'Gagal membuat kode masuk 1x pakai.');
        return;
      }
      setOtpEmail(data.email || otpIdentifier.trim());
      setOtpPreviewCode(data.previewCode ?? null);
      setOtpStep('VERIFY');
      setNotice(data.message || 'Kode 6 angka telah dibuat.');
    } catch {
      setError('Koneksi ke server terputus. Coba lagi beberapa saat.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOtpVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanCode = otpCode.replace(/\D/g, '');
    if (cleanCode.length !== 6) {
      setError('Masukkan tepat 6 angka kode masuk.');
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/auth/otp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: otpEmail, code: cleanCode }),
      });
      const data = (await res.json()) as Record<string, unknown> & { error?: string };
      if (!res.ok) {
        setError(data.error || 'Kode masuk tidak cocok atau sudah kedaluwarsa.');
        return;
      }
      const applied = completeServerAuthPayload(
        data as Parameters<typeof completeServerAuthPayload>[0]
      );
      if (!applied.ok) {
        setError(applied.error || 'Gagal memuat sesi akun.');
      }
    } catch {
      setError('Koneksi ke server terputus saat verifikasi kode.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const startQrPairingChallenge = useCallback(async () => {
    setQrLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/qr-login/init', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deviceLabel:
            typeof navigator !== 'undefined' && /Android|iPhone|iPad/i.test(navigator.userAgent)
              ? 'HP / Tablet Kasir'
              : 'Komputer / Browser Kasir',
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        challengeId?: string;
        pairCode?: string;
        expiresInSeconds?: number;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.challengeId || !data.pairCode) {
        setError(data.error || 'Gagal membuat kode perangkat QR.');
        return;
      }
      setQrChallengeId(data.challengeId);
      setQrPairCode(data.pairCode);
      setQrRemainingSec(data.expiresInSeconds || 180);
    } catch {
      setError('Tidak dapat terhubung ke server untuk membuat kode perangkat.');
    } finally {
      setQrLoading(false);
    }
  }, []);

  useEffect(() => {
    if (loginMethod !== 'QR' || mode !== 'LOGIN' || recoveryView !== 'NONE') return;
    if (!qrChallengeId) {
      void startQrPairingChallenge();
      return;
    }
    const poll = window.setInterval(async () => {
      try {
        const res = await fetch(`/api/auth/qr-login/status/${encodeURIComponent(qrChallengeId)}`);
        const data = (await res.json()) as Record<string, unknown> & {
          status?: string;
          remainingSeconds?: number;
        };
        if (data.status === 'APPROVED') {
          window.clearInterval(poll);
          completeServerAuthPayload(
            data as Parameters<typeof completeServerAuthPayload>[0]
          );
        } else if (data.status === 'EXPIRED') {
          window.clearInterval(poll);
          setQrChallengeId(null);
          setQrPairCode(null);
          setQrRemainingSec(0);
        } else if (typeof data.remainingSeconds === 'number') {
          setQrRemainingSec(data.remainingSeconds);
        }
      } catch {
        // Retry on next tick
      }
    }, 2500);
    return () => window.clearInterval(poll);
  }, [loginMethod, mode, recoveryView, qrChallengeId, startQrPairingChallenge, completeServerAuthPayload]);

  const busy = isSubmitting || isGoogleLoading || isPasskeyLoading;

  return (
    <div className="min-h-screen bg-[#FAFAF9] text-stone-900 flex flex-col">
      {/* Minimal top bar */}
      <header className="w-full max-w-5xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="inline-flex items-center gap-2 text-sm font-semibold text-stone-800 hover:text-emerald-700 transition-colors"
        >
          <span className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center">
            <Store className="w-4 h-4" />
          </span>
          <span>KasirAkun</span>
        </button>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 hover:text-stone-900 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Beranda</span>
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-6 sm:py-10">
        {isOAuthCallbackPending ? (
          <div className="w-full max-w-[430px] bg-white border border-stone-200 rounded-2xl shadow-sm p-8 text-center space-y-3">
            <Loader2 className="w-7 h-7 text-emerald-600 animate-spin mx-auto" />
            <h1 className="text-base font-bold text-stone-900">
              Menyelesaikan Masuk dengan Google...
            </h1>
            <p className="text-xs text-stone-500 leading-relaxed">
              Memverifikasi akun dan hak akses Anda agar langsung diarahkan ke menu utama.
            </p>
          </div>
        ) : otherTabMasterSession ? (
          <div className="w-full max-w-[430px] bg-white border border-stone-200 rounded-2xl shadow-sm p-6 sm:p-7 space-y-4">
            <div className="space-y-1.5">
              <h1 className="text-lg font-bold tracking-tight text-stone-900">
                Sesi Aktif Terdeteksi di Tab Lain
              </h1>
              <p className="text-xs text-stone-600 leading-relaxed">
                Akun <strong>{otherTabMasterSession.email}</strong> saat ini masih login di tab lain
                browser ini. Keluar (logout) dari sesi tersebut terlebih dahulu sebelum masuk ke akun
                lain.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  try {
                    if (typeof BroadcastChannel !== 'undefined') {
                      const ch = new BroadcastChannel(AUTH_SYNC_CHANNEL_NAME);
                      ch.postMessage({ type: 'REQUEST_MASTER_LOGOUT' });
                      ch.close();
                    }
                  } catch {
                    // ignore
                  }
                  setOtherTabMasterSession(null);
                  setNotice('Sesi aktif di tab lain telah dikeluarkan. Silakan masuk kembali.');
                }}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-xl transition-colors"
              >
                Keluar dari Sesi Aktif di Tab Lain
              </button>
              <button
                type="button"
                onClick={() => navigate('/')}
                className="w-full py-2.5 px-4 text-xs font-semibold text-stone-700 bg-stone-100 hover:bg-stone-200 rounded-xl transition-colors"
              >
                Kembali ke Beranda
              </button>
            </div>
          </div>
        ) : (
        <div className="w-full max-w-[430px] bg-white border border-stone-200 rounded-2xl shadow-sm p-6 sm:p-7 space-y-5">
          {/* Header */}
          <div className="space-y-1">
            <h1 className="text-xl font-bold tracking-tight text-stone-900">
              {recoveryView === 'FORGOT_PASSWORD'
                ? 'Atur Ulang Kata Sandi'
                : recoveryView === 'FIND_ACCOUNT'
                ? 'Cari Akun Terdaftar'
                : mode === 'REGISTER'
                ? 'Buat Akun Usaha'
                : 'Masuk ke KasirAkun'}
            </h1>
            <p className="text-xs text-stone-500 leading-relaxed">
              {recoveryView === 'FORGOT_PASSWORD'
                ? 'Masukkan username atau email akun Anda untuk menerima kode pemulihan.'
                : recoveryView === 'FIND_ACCOUNT'
                ? 'Masukkan nomor WhatsApp/HP terdaftar untuk mengecek username atau email akun Anda.'
                : mode === 'REGISTER'
                ? 'Mulai kelola kasir POS, stok, pembukuan, dan pajak dalam satu akun.'
                : 'Masuk dengan username, Google, atau Passkey. Hak akses otomatis mengikuti peran akun Anda.'}
            </p>
          </div>

          {/* Alerts */}
          {notice && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 flex items-start gap-2">
              <Clock className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              <span>{notice}</span>
            </div>
          )}
          {error && (
            <div
              data-testid="login-error-banner"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs text-rose-700 space-y-2.5"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                <span className="leading-relaxed">{error}</span>
              </div>
              {trialExpiredInfo && (
                <button
                  type="button"
                  data-testid="login-trial-expired-buy-btn"
                  onClick={() => navigate(buildUpgradeFromTrialUrl({ reason: 'expired' }))}
                  className="w-full py-2.5 px-3.5 rounded-lg bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  <ShoppingBag className="w-4 h-4" strokeWidth={1.75} />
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
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      Username atau Email
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={recIdentifier}
                        onChange={(e) => setRecIdentifier(e.target.value)}
                        placeholder="contoh: budi atau budi@usaha.id"
                        className="w-full pl-9 pr-3 py-2.5 text-sm bg-white border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                        required
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
                  >
                    {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>Kirim Kode Pemulihan</span>
                  </button>
                </form>
              ) : (
                <form onSubmit={handleResetPasswordConfirm} className="space-y-3.5">
                  {recMessage && (
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 space-y-1">
                      <p className="font-medium">{recMessage}</p>
                      {recMaskedTarget && (
                        <p className="text-emerald-700">Akun tujuan: {recMaskedTarget}</p>
                      )}
                      {recDevCode && (
                        <p className="font-mono text-emerald-900">
                          Kode pemulihan: <span className="font-bold">{recDevCode}</span>
                        </p>
                      )}
                    </div>
                  )}
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      Kode 6 Digit
                    </label>
                    <input
                      type="text"
                      value={recCode}
                      onChange={(e) => setRecCode(e.target.value)}
                      placeholder="123456"
                      className="w-full px-3 py-2.5 text-sm font-mono tracking-widest border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      Kata Sandi Baru
                    </label>
                    <input
                      type="password"
                      value={recNewPassword}
                      onChange={(e) => setRecNewPassword(e.target.value)}
                      placeholder="Minimal 6 karakter"
                      className="w-full px-3 py-2.5 text-sm border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      Ulangi Kata Sandi Baru
                    </label>
                    <input
                      type="password"
                      value={recConfirmPassword}
                      onChange={(e) => setRecConfirmPassword(e.target.value)}
                      placeholder="Ketik ulang kata sandi baru"
                      className="w-full px-3 py-2.5 text-sm border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                      required
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
                  >
                    {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>Simpan Kata Sandi Baru</span>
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
                  className="font-medium text-stone-600 hover:text-stone-900"
                >
                  Kembali ke halaman masuk
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRecoveryView('FIND_ACCOUNT');
                    setError(null);
                  }}
                  className="font-medium text-emerald-700 hover:text-emerald-800"
                >
                  Lupa username/email?
                </button>
              </div>
            </div>
          )}

          {/* RECOVERY: FIND ACCOUNT */}
          {recoveryView === 'FIND_ACCOUNT' && (
            <div className="space-y-4">
              <form onSubmit={handleFindAccount} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Nomor HP / WhatsApp Terdaftar
                  </label>
                  <input
                    type="text"
                    value={recIdentifier}
                    onChange={(e) => setRecIdentifier(e.target.value)}
                    placeholder="Contoh: 081234567890"
                    className="w-full px-3 py-2.5 text-sm border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                    required
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
                >
                  {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Cari Akun</span>
                </button>
              </form>

              {recFoundAccounts.length > 0 && (
                <div className="space-y-2">
                  {recFoundAccounts.map((acc, idx) => (
                    <div
                      key={`${acc.maskedEmail}-${idx}`}
                      className="rounded-lg border border-stone-200 bg-stone-50 p-3 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-stone-900">{acc.fullName}</span>
                        <span className="text-[11px] text-emerald-700 font-medium">
                          {acc.roleLabel}
                        </span>
                      </div>
                      <p className="text-stone-600">Email: {acc.maskedEmail}</p>
                      {acc.maskedUsername && (
                        <p className="text-stone-600">Username: @{acc.maskedUsername}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setRecoveryView('NONE');
                  setError(null);
                  setRecFoundAccounts([]);
                }}
                className="text-xs font-medium text-stone-600 hover:text-stone-900"
              >
                Kembali ke halaman masuk
              </button>
            </div>
          )}

          {/* MAIN UNIFIED LOGIN FORM */}
          {recoveryView === 'NONE' && mode === 'LOGIN' && (
            <div className="space-y-4">
              {/* Non-Colliding Login Method Switcher */}
              <div
                role="tablist"
                aria-label="Pilih cara masuk"
                className="grid grid-cols-3 gap-1 rounded-xl bg-stone-100 p-1 text-[11px] font-semibold"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={loginMethod === 'PASSWORD'}
                  data-testid="login-method-password"
                  onClick={() => {
                    setLoginMethod('PASSWORD');
                    setError(null);
                  }}
                  className={`rounded-lg py-1.5 px-2 transition-colors ${
                    loginMethod === 'PASSWORD'
                      ? 'bg-white text-stone-900 shadow-xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  Email &amp; Sandi
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={loginMethod === 'OTP'}
                  data-testid="login-method-otp"
                  onClick={() => {
                    setLoginMethod('OTP');
                    setError(null);
                  }}
                  className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 px-2 transition-colors ${
                    loginMethod === 'OTP'
                      ? 'bg-white text-emerald-800 shadow-xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  <Smartphone className="h-3 w-3 shrink-0" />
                  <span>Kode 1x Pakai</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={loginMethod === 'QR'}
                  data-testid="login-method-qr"
                  onClick={() => {
                    setLoginMethod('QR');
                    setError(null);
                  }}
                  className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 px-2 transition-colors ${
                    loginMethod === 'QR'
                      ? 'bg-white text-emerald-800 shadow-xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  <QrCode className="h-3 w-3 shrink-0" />
                  <span>QR Perangkat</span>
                </button>
              </div>

              {loginMethod === 'OTP' && (
                <div className="space-y-3.5 rounded-xl border border-stone-200 bg-stone-50/70 p-4">
                  <p className="text-xs text-stone-600 leading-relaxed">
                    Masuk tanpa mengingat kata sandi. Kode 6 angka dikirim khusus untuk akun Anda
                    sehingga tidak pernah tertukar dengan pengguna lain.
                  </p>
                  {otpStep === 'REQUEST' ? (
                    <form onSubmit={handleOtpRequest} className="space-y-3">
                      <div>
                        <label
                          htmlFor="login-otp-id"
                          className="block text-xs font-medium text-stone-700 mb-1"
                        >
                          Email atau Username Terdaftar
                        </label>
                        <input
                          id="login-otp-id"
                          type="text"
                          required
                          value={otpIdentifier}
                          onChange={(e) => setOtpIdentifier(e.target.value)}
                          placeholder="mis. budi@usaha.id"
                          className="w-full px-3 py-2.5 text-sm bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={busy}
                        data-testid="login-otp-request-btn"
                        className="w-full py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors disabled:opacity-60"
                      >
                        {isSubmitting ? 'Membuat kode...' : 'Kirim Kode Masuk 6 Angka'}
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={handleOtpVerify} className="space-y-3">
                      {otpPreviewCode && (
                        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                          Kode masuk sementara untuk <strong>{otpEmail}</strong>:{' '}
                          <span className="font-mono text-sm font-bold tracking-widest">
                            {otpPreviewCode}
                          </span>
                        </div>
                      )}
                      <div>
                        <label
                          htmlFor="login-otp-code"
                          className="block text-xs font-medium text-stone-700 mb-1"
                        >
                          Masukkan Kode 6 Angka
                        </label>
                        <input
                          id="login-otp-code"
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          required
                          value={otpCode}
                          onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                          placeholder="000000"
                          className="w-full px-3 py-2.5 text-center font-mono text-lg tracking-[0.35em] bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600"
                        />
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setOtpStep('REQUEST');
                            setOtpCode('');
                            setOtpPreviewCode(null);
                          }}
                          className="px-3 py-2.5 text-xs font-semibold text-stone-600 bg-white border border-stone-200 rounded-lg hover:bg-stone-100"
                        >
                          Ganti Akun
                        </button>
                        <button
                          type="submit"
                          disabled={busy}
                          data-testid="login-otp-verify-btn"
                          className="flex-1 py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold disabled:opacity-60"
                        >
                          {isSubmitting ? 'Memeriksa...' : 'Verifikasi & Masuk'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              {loginMethod === 'QR' && (
                <div className="space-y-3 rounded-xl border border-stone-200 bg-stone-50/70 p-4 text-center">
                  <p className="text-xs text-stone-600 leading-relaxed">
                    Cocok untuk membuka kasir di tablet atau komputer baru tanpa mengetik sandi.
                    Buka menu <strong>Akun &rarr; Setujui Perangkat Lain</strong> di HP Anda yang
                    sudah masuk, lalu masukkan kode berikut:
                  </p>
                  {qrLoading ? (
                    <div className="py-6 flex items-center justify-center gap-2 text-xs text-stone-500">
                      <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
                      <span>Menyiapkan kode perangkat...</span>
                    </div>
                  ) : qrPairCode ? (
                    <div className="space-y-2">
                      <div
                        data-testid="login-qr-pair-code"
                        className="mx-auto inline-block rounded-xl border-2 border-emerald-200 bg-white px-6 py-3 font-mono text-2xl font-bold tracking-[0.3em] text-emerald-800"
                      >
                        {qrPairCode}
                      </div>
                      <p className="text-[11px] text-stone-500">
                        Menunggu persetujuan dari perangkat utama · Berlaku {qrRemainingSec} detik
                      </p>
                      <button
                        type="button"
                        onClick={() => void startQrPairingChallenge()}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800"
                      >
                        <RefreshCw className="h-3 w-3" />
                        <span>Buat Kode Baru</span>
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void startQrPairingChallenge()}
                      className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                    >
                      Tampilkan Kode Perangkat
                    </button>
                  )}
                </div>
              )}

              {loginMethod === 'PASSWORD' && (
              <form onSubmit={handleManualLogin} className="space-y-3.5">
                <div>
                  <label
                    htmlFor="login-identifier"
                    className="block text-xs font-medium text-stone-700 mb-1"
                  >
                    Username atau Email
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="login-identifier"
                      type="text"
                      autoComplete="username"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="username atau email@usaha.id"
                      className="w-full pl-9 pr-3 py-2.5 text-sm bg-white border border-stone-200 rounded-lg text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                      disabled={busy}
                      required
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="login-password"
                      className="block text-xs font-medium text-stone-700"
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
                      className="text-[11px] font-medium text-emerald-700 hover:text-emerald-800"
                    >
                      Lupa sandi?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Masukkan kata sandi"
                      className="w-full pl-9 pr-10 py-2.5 text-sm bg-white border border-stone-200 rounded-lg text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                      disabled={busy}
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-stone-400 hover:text-stone-700"
                      aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Human verification (Simple Random-Code CAPTCHA or Cloudflare Turnstile) */}
                <HumanVerificationField
                  refreshSignal={captchaRefreshSignal}
                  externalChallenge={externalChallenge}
                  onChange={handleHumanChange}
                  disabled={busy}
                />

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Memeriksa akun...</span>
                    </>
                  ) : (
                    <>
                      <span>Masuk</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </form>
              )}

              {/* Divider */}
              <div className="relative flex items-center py-0.5">
                <div className="flex-grow border-t border-stone-200" />
                <span className="shrink-0 mx-3 text-[11px] font-medium text-stone-400">
                  atau masuk cepat
                </span>
                <div className="flex-grow border-t border-stone-200" />
              </div>

              {/* Google & Passkey quick actions */}
              <div className="grid grid-cols-1 gap-2.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void launchGoogleOAuth()}
                  className="w-full py-2.5 px-4 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-stone-800 text-sm font-medium transition-colors disabled:opacity-60 flex items-center justify-center gap-2.5"
                >
                  {isGoogleLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin text-stone-500" />
                  ) : (
                    <GoogleLogoIcon />
                  )}
                  <span>Masuk dengan Google</span>
                </button>

                <button
                  type="button"
                  disabled={busy || (isNativeApp ? !nativeBioStatus.supported : !passkeyCap.supported)}
                  onClick={() => void handlePasskeyLogin()}
                  className="w-full py-2.5 px-4 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-stone-800 text-sm font-medium transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                  title={
                    isNativeApp
                      ? nativeBioStatus.supported
                        ? nativeBioStatus.enrolled
                          ? `Masuk dengan sidik jari sebagai ${nativeBioStatus.meta?.email || ''}`
                          : 'Aktifkan sidik jari setelah masuk sekali lewat Username/Password atau Google'
                        : nativeBioStatus.reason
                      : passkeyCap.supported
                      ? 'Masuk menggunakan sidik jari, Face ID, atau Passkey perangkat'
                      : passkeyCap.reason
                  }
                >
                  {isPasskeyLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                  ) : (
                    <Fingerprint className="w-4 h-4 text-emerald-600" />
                  )}
                  <span className="truncate">
                    {isNativeApp
                      ? nativeBioStatus.enrolled && nativeBioStatus.meta
                        ? `Sidik Jari (${nativeBioStatus.meta.email})`
                        : 'Masuk dengan Sidik Jari'
                      : 'Masuk dengan Passkey / Sidik Jari'}
                  </span>
                </button>
              </div>

              {/* Footer links */}
              <div className="pt-3 border-t border-stone-100 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500">
                <button
                  type="button"
                  onClick={() => {
                    setMode('REGISTER');
                    setError(null);
                  }}
                  className="font-semibold text-emerald-700 hover:text-emerald-800"
                >
                  Daftar akun baru
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/demo')}
                  className="font-medium text-stone-600 hover:text-stone-900"
                >
                  Coba Demo
                </button>
              </div>
            </div>
          )}

          {/* REGISTER FORM */}
          {recoveryView === 'NONE' && mode === 'REGISTER' && (
            <div className="space-y-4">
              <form onSubmit={handleRegisterSubmit} className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Nama Lengkap
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      placeholder="Nama pemilik usaha"
                      className="w-full pl-9 pr-3 py-2.5 text-sm border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                      disabled={busy}
                      required
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">Email</label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="nama@gmail.com"
                      className="w-full pl-9 pr-3 py-2.5 text-sm border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                      disabled={busy}
                      required
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      Kata Sandi
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="password"
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        placeholder="Min. 8 karakter"
                        className="w-full pl-9 pr-3 py-2.5 text-sm border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                        disabled={busy}
                        required
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      Konfirmasi Sandi
                    </label>
                    <input
                      type="password"
                      value={regConfirmPassword}
                      onChange={(e) => setRegConfirmPassword(e.target.value)}
                      placeholder="Ulangi sandi"
                      className="w-full px-3 py-2.5 text-sm border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                      disabled={busy}
                      required
                    />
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
                  className="w-full py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Menyiapkan akun...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Lanjut Setup Usaha</span>
                    </>
                  )}
                </button>
              </form>

              <div className="relative flex items-center py-0.5">
                <div className="flex-grow border-t border-stone-200" />
                <span className="shrink-0 mx-3 text-[11px] font-medium text-stone-400">atau</span>
                <div className="flex-grow border-t border-stone-200" />
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={() => void launchGoogleOAuth()}
                className="w-full py-2.5 px-4 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-stone-800 text-sm font-medium transition-colors disabled:opacity-60 flex items-center justify-center gap-2.5"
              >
                {isGoogleLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin text-stone-500" />
                ) : (
                  <GoogleLogoIcon />
                )}
                <span>Daftar dengan Google</span>
              </button>

              <div className="pt-3 border-t border-stone-100 text-center text-xs text-stone-500">
                Sudah punya akun?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('LOGIN');
                    setError(null);
                  }}
                  className="font-semibold text-emerald-700 hover:text-emerald-800"
                >
                  Masuk di sini
                </button>
              </div>
            </div>
          )}
        </div>
        )}
      </main>
    </div>
  );
}
