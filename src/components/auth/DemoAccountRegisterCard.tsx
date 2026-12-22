import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  AtSign,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  LogIn,
  Mail,
  Phone,
  ShoppingBag,
  User,
  UserPlus,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  authClient,
  fetchAuthConfigStatus,
  type AuthConfigStatusResponse,
} from '../../lib/auth-client';
import {
  buildNativeGoogleStartUrl,
  closeNativeExternalBrowser,
  extractOAuthHandoffFromDeepLink,
  getConfiguredMobileApiBaseUrl,
  isNativeCapacitorPlatform,
  openNativeExternalUrl,
  subscribeNativeOAuthReturn,
} from '../../lib/platform/mobile-fetch-bridge';
import { buildUpgradeFromTrialUrl } from '../../lib/platform/app-experience';
import type { AvailabilityEvaluation } from '../../lib/auth/demo-trial-service';

export interface RegisteredDemoTrialInfo {
  id: string;
  fullName: string;
  username?: string;
  email: string;
  phone: string;
  demoExpiresAt: string;
  durationDays: number;
  trialAuthToken: string;
  demoAuthMethod?: 'PASSWORD' | 'GOOGLE';
  demoStyle?: 'PRESET_DATA' | 'CUSTOM_BLANK';
  resumed?: boolean;
}

interface DemoAccountRegisterCardProps {
  source: 'web' | 'mobile_apk';
  durationDays?: number;
  formId?: string;
  hideSubmitButton?: boolean;
  onRegistered: (info: RegisteredDemoTrialInfo) => void;
  onMasterBypass?: () => void;
  onSubmittingChange?: (loading: boolean) => void;
}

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

export function DemoAccountRegisterCard({
  source,
  durationDays = 7,
  formId = 'demo-register-form',
  hideSubmitButton = false,
  onRegistered,
  onMasterBypass,
  onSubmittingChange,
}: DemoAccountRegisterCardProps) {
  const { navigate, registerDemoTrialUser, registerDemoTrialGoogle } = useApp();

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [authConfig, setAuthConfig] = useState<AuthConfigStatusResponse>({
    googleAuthConfigured: false,
    betterAuthSecretConfigured: false,
    databaseConfigured: false,
    betterAuthReady: false,
  });

  const [checkingAvail, setCheckingAvail] = useState(false);
  const [availability, setAvailability] = useState<AvailabilityEvaluation | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [trialExpired, setTrialExpired] = useState(false);
  const [suggestLogin, setSuggestLogin] = useState(false);

  const handledNativeHandoffsRef = useRef<Set<string>>(new Set());
  const nativeCancelTimerRef = useRef<number | null>(null);

  useEffect(() => {
    onSubmittingChange?.(submitting || googleLoading);
  }, [submitting, googleLoading, onSubmittingChange]);

  useEffect(() => {
    let active = true;
    void fetchAuthConfigStatus().then((cfg) => {
      if (active) setAuthConfig(cfg);
    });
    return () => {
      active = false;
    };
  }, []);

  const completeGoogleDemoRegistration = useCallback(
    async (handoffCode?: string) => {
      setGoogleLoading(true);
      setError(null);
      setTrialExpired(false);
      setSuggestLogin(false);
      const res = await registerDemoTrialGoogle({ handoffCode, source });
      setGoogleLoading(false);

      if (!res.ok) {
        setError(res.error || 'Gagal mendaftar demo dengan Google.');
        if (res.trialExpired) {
          setTrialExpired(true);
        } else if (res.code === 'REAL_EXISTS' || res.code === 'ACCOUNT_EXISTS_REAL') {
          setSuggestLogin(true);
        }
        return;
      }

      if (res.masterBypass) {
        onMasterBypass?.();
        return;
      }

      if (res.registrant && res.trialAuthToken) {
        onRegistered({
          id: res.registrant.id,
          fullName: res.registrant.fullName,
          username: res.registrant.username,
          email: res.registrant.email,
          phone: res.registrant.phone,
          demoExpiresAt: res.registrant.demoExpiresAt,
          durationDays: res.registrant.durationDays,
          trialAuthToken: res.trialAuthToken,
          demoAuthMethod: res.registrant.demoAuthMethod ?? 'GOOGLE',
          demoStyle: res.registrant.demoStyle,
          resumed: res.resumed,
        });
      }
    },
    [onMasterBypass, onRegistered, registerDemoTrialGoogle, source]
  );

  // Auto-finish Google Demo registration when redirected back to /demo?google_demo=1
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('google_demo') !== '1') return;
    params.delete('google_demo');
    const qs = params.toString();
    window.history.replaceState({}, '', qs ? `/demo?${qs}` : '/demo');
    void completeGoogleDemoRegistration();
  }, [completeGoogleDemoRegistration]);

  // Listen for iframe Google OAuth popup postMessage
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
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
        setGoogleLoading(false);
        setError(payload.error);
        return;
      }
      if (payload.handoffCode) {
        void completeGoogleDemoRegistration(payload.handoffCode);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [completeGoogleDemoRegistration]);

  // Listen for Android APK Chrome Custom Tab deep-link return
  useEffect(() => {
    if (!isNativeCapacitorPlatform()) return;
    let active = true;
    let cleanup: (() => void) | null = null;

    void subscribeNativeOAuthReturn({
      onUrl: (rawUrl) => {
        if (!active) return;
        const parsed = extractOAuthHandoffFromDeepLink(rawUrl);
        if (!parsed.matched) return;
        if (nativeCancelTimerRef.current !== null) {
          window.clearTimeout(nativeCancelTimerRef.current);
          nativeCancelTimerRef.current = null;
        }
        void closeNativeExternalBrowser();
        if (parsed.error) {
          setGoogleLoading(false);
          setError(parsed.error);
          return;
        }
        if (!parsed.handoffCode || handledNativeHandoffsRef.current.has(parsed.handoffCode)) {
          return;
        }
        handledNativeHandoffsRef.current.add(parsed.handoffCode);
        void completeGoogleDemoRegistration(parsed.handoffCode);
      },
      onBrowserFinished: () => {
        if (nativeCancelTimerRef.current !== null) {
          window.clearTimeout(nativeCancelTimerRef.current);
        }
        nativeCancelTimerRef.current = window.setTimeout(() => {
          nativeCancelTimerRef.current = null;
          if (active) setGoogleLoading(false);
        }, 450);
      },
    }).then((unsub) => {
      if (active) cleanup = unsub;
      else unsub();
    });

    return () => {
      active = false;
      if (nativeCancelTimerRef.current !== null) {
        window.clearTimeout(nativeCancelTimerRef.current);
      }
      cleanup?.();
    };
  }, [completeGoogleDemoRegistration]);

  // Live debounced availability check for username & email
  useEffect(() => {
    const cleanUser = username.trim();
    const cleanEmail = email.trim();
    if (!cleanUser && !cleanEmail) {
      setAvailability(null);
      setCheckingAvail(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setCheckingAvail(true);
      try {
        const res = await fetch('/api/auth/check-availability', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            username: cleanUser || undefined,
            email: cleanEmail || undefined,
          }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as AvailabilityEvaluation;
        setAvailability(data);
      } catch {
        // ignore abort or transient network error
      } finally {
        setCheckingAvail(false);
      }
    }, 380);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [username, email]);

  const handleGoogleDemoStart = async () => {
    setError(null);
    setTrialExpired(false);
    setSuggestLogin(false);

    const isNativeApp = isNativeCapacitorPlatform();
    const configuredMobileBase = getConfiguredMobileApiBaseUrl();
    if (isNativeApp && !configuredMobileBase) {
      setError('Alamat server belum terpasang di build APK. Gunakan pendaftaran username & kata sandi.');
      return;
    }

    if (!authConfig.googleAuthConfigured || !authConfig.betterAuthReady) {
      setError(
        'Login Google belum dikonfigurasi di server ini. Silakan daftar menggunakan username, email, dan kata sandi di bawah.'
      );
      return;
    }

    setGoogleLoading(true);
    try {
      if (isNativeApp) {
        const startUrl = buildNativeGoogleStartUrl(configuredMobileBase);
        if (!startUrl) {
          setGoogleLoading(false);
          setError('Alamat login Google native tidak valid.');
          return;
        }
        const openResult = await openNativeExternalUrl(startUrl);
        if (openResult === 'failed') {
          setGoogleLoading(false);
          setError('Tidak dapat membuka Chrome untuk login Google.');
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
        : `${window.location.origin}/demo?google_demo=1`;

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

      if (res.error) {
        setGoogleLoading(false);
        setError(res.error.message || 'Gagal memulai pendaftaran Google.');
        return;
      }

      if (!authUrl) {
        setGoogleLoading(false);
        setError('Tautan otorisasi Google tidak tersedia.');
        return;
      }

      if (inIframe) {
        const popup = window.open(
          authUrl,
          'kasirakun_google_demo_oauth',
          'width=520,height=660,menubar=no,toolbar=no,status=no'
        );
        if (!popup) {
          setGoogleLoading(false);
          setError('Popup diblokir browser. Izinkan popup atau daftar pakai username & kata sandi.');
          return;
        }
        const pollTimer = window.setInterval(() => {
          if (popup.closed) {
            window.clearInterval(pollTimer);
            setGoogleLoading(false);
          }
        }, 700);
        return;
      }

      window.location.assign(authUrl);
    } catch {
      setGoogleLoading(false);
      setError('Gagal menghubungi layanan Google.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setTrialExpired(false);
    setSuggestLogin(false);

    if (fullName.trim().length < 2) {
      setError('Nama lengkap minimal 2 karakter.');
      return;
    }
    if (username.trim().length < 3) {
      setError('Username minimal 3 karakter (huruf kecil, angka, titik, atau garis bawah).');
      return;
    }
    if (availability?.usernameStatus === 'TAKEN' || availability?.usernameStatus === 'INVALID') {
      setError(availability.usernameMessage || 'Username tidak tersedia.');
      if (availability.usernameStatus === 'TAKEN') setSuggestLogin(true);
      return;
    }
    if (!email.trim().includes('@')) {
      setError('Masukkan alamat email yang valid.');
      return;
    }
    if (availability?.emailStatus === 'DEMO_EXPIRED') {
      setTrialExpired(true);
      setError(availability.emailMessage || 'Masa uji coba 7 hari untuk email ini sudah habis.');
      return;
    }
    if (
      availability?.emailStatus === 'MASTER_EXISTS' ||
      availability?.emailStatus === 'REAL_EXISTS' ||
      availability?.emailStatus === 'DEMO_ACTIVE'
    ) {
      setSuggestLogin(true);
      setError(availability.emailMessage || 'Email sudah terdaftar. Silakan masuk di halaman Login.');
      return;
    }
    const cleanPhoneDigits = whatsapp.replace(/\D/g, '');
    if (cleanPhoneDigits.length < 10 || cleanPhoneDigits.length > 15) {
      setError('Masukkan nomor WhatsApp aktif yang valid (10–15 digit angka).');
      return;
    }
    if (password.length < 6) {
      setError('Kata sandi minimal 6 karakter.');
      return;
    }

    setSubmitting(true);
    const res = await registerDemoTrialUser({
      fullName: fullName.trim(),
      username: username.trim().toLowerCase(),
      email: email.trim().toLowerCase(),
      whatsappNumber: whatsapp.trim(),
      password: password.trim(),
      source,
    });
    setSubmitting(false);

    if (!res.ok || !res.registrant || !res.trialAuthToken) {
      setError(res.error || 'Gagal mendaftarkan akun demo.');
      if (res.trialExpired || res.code === 'DEMO_PHONE_EXPIRED') {
        setTrialExpired(true);
      } else if (
        res.code === 'REAL_EXISTS' ||
        res.code === 'MASTER_EXISTS' ||
        res.code === 'DEMO_ACTIVE' ||
        res.code === 'DEMO_PHONE_EXISTS' ||
        res.code === 'ACCOUNT_EXISTS_REAL' ||
        res.code === 'ACCOUNT_EXISTS_MASTER' ||
        res.code === 'ACCOUNT_EXISTS_DEMO'
      ) {
        setSuggestLogin(true);
      }
      return;
    }

    onRegistered({
      id: res.registrant.id,
      fullName: res.registrant.fullName,
      username: res.registrant.username,
      email: res.registrant.email,
      phone: res.registrant.phone,
      demoExpiresAt: res.registrant.demoExpiresAt,
      durationDays: res.registrant.durationDays,
      trialAuthToken: res.trialAuthToken,
      demoAuthMethod: res.registrant.demoAuthMethod ?? 'PASSWORD',
      demoStyle: res.registrant.demoStyle,
      resumed: res.resumed,
    });
  };

  const usernameTakenOrInvalid =
    availability?.usernameStatus === 'TAKEN' || availability?.usernameStatus === 'INVALID';
  const emailBlocked =
    availability?.emailStatus === 'DEMO_EXPIRED' ||
    availability?.emailStatus === 'DEMO_ACTIVE' ||
    availability?.emailStatus === 'REAL_EXISTS' ||
    availability?.emailStatus === 'MASTER_EXISTS' ||
    availability?.emailStatus === 'INVALID';

  const isCompact = source === 'mobile_apk';

  return (
    <div
      data-testid="demo-account-register-card"
      className={`rounded-2xl border border-[#E7E5E4] bg-white ${
        isCompact ? 'p-5 space-y-4' : 'p-6 sm:p-8 space-y-5'
      }`}
    >
      {!isCompact && (
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-[#059669]">
            <UserPlus className="h-5 w-5" strokeWidth={1.75} />
          </div>
          <div>
            <h2 className="text-lg font-bold tracking-[-0.02em] text-[#1C1917]">
              Daftar Akun Uji Coba ({durationDays} Hari Gratis)
            </h2>
            <p className="mt-0.5 text-xs leading-relaxed text-[#57534E]">
              Akun tersimpan aman agar Anda bisa masuk lagi kapan saja dengan Google atau username.
              Setelah daftar, pilih contoh usaha siap pakai atau isi data usaha Anda sendiri.
            </p>
          </div>
        </div>
      )}

      {/* Google One-Tap / OAuth Demo Registration */}
      <div className="space-y-2">
        <button
          type="button"
          data-testid="demo-reg-google-btn"
          disabled={googleLoading || submitting}
          onClick={() => void handleGoogleDemoStart()}
          className="flex h-11 w-full items-center justify-center gap-2.5 rounded-xl border border-[#E7E5E4] bg-white px-4 text-sm font-semibold text-[#1C1917] transition-colors hover:bg-stone-50 disabled:opacity-60"
        >
          {googleLoading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin text-[#059669]" />
              <span>Menghubungkan ke Google...</span>
            </>
          ) : (
            <>
              <GoogleLogoIcon />
              <span>Daftar &amp; Coba Demo dengan Google</span>
            </>
          )}
        </button>
      </div>

      <div className="relative flex items-center py-0.5">
        <div className="flex-1 border-t border-[#E7E5E4]" />
        <span className="px-3 text-[11px] font-medium text-[#57534E]">
          atau buat username &amp; kata sandi
        </span>
        <div className="flex-1 border-t border-[#E7E5E4]" />
      </div>

      {/* Main Error / Expired / Existing Account Alert */}
      {error && (
        <div
          role="alert"
          data-testid="demo-reg-error-banner"
          className="space-y-3 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" strokeWidth={1.75} />
            <span className="leading-relaxed">{error}</span>
          </div>

          {trialExpired && (
            <button
              type="button"
              data-testid="demo-reg-expired-buy-btn"
              onClick={() => navigate(buildUpgradeFromTrialUrl({ reason: 'expired' }))}
              className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#059669] px-4 text-xs font-semibold text-white hover:bg-[#047857]"
            >
              <ShoppingBag className="h-4 w-4" strokeWidth={1.75} />
              <span>Pilih &amp; Beli Paket Langganan</span>
            </button>
          )}

          {suggestLogin && !trialExpired && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                data-testid="demo-reg-goto-login-btn"
                onClick={() => navigate('/login')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C1917] px-3 py-1.5 text-xs font-semibold text-white hover:bg-stone-800"
              >
                <LogIn className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Masuk di Halaman Login</span>
              </button>
              <button
                type="button"
                data-testid="demo-reg-goto-forgot-btn"
                onClick={() => navigate('/login?forgot=1')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#1C1917] hover:bg-stone-50"
              >
                <KeyRound className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Lupa Kata Sandi?</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Standard Registration Form */}
      <form id={formId} onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
        <div className={isCompact ? 'space-y-3.5' : 'grid grid-cols-1 sm:grid-cols-2 gap-3.5'}>
          <div>
            <label
              htmlFor={`${formId}-fullname`}
              className="mb-1 block text-xs font-semibold text-[#1C1917]"
            >
              Nama Lengkap *
            </label>
            <div className="relative">
              <User
                className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400"
                strokeWidth={1.75}
              />
              <input
                id={`${formId}-fullname`}
                type="text"
                required
                data-testid={source === 'mobile_apk' ? 'mobile-demo-reg-name' : 'demo-reg-name'}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Budi Santoso"
                className="h-11 w-full rounded-xl border border-[#E7E5E4] bg-white pl-9 pr-3 text-sm text-[#1C1917] focus:border-[#059669] focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor={`${formId}-username`}
              className="mb-1 flex items-center justify-between text-xs font-semibold text-[#1C1917]"
            >
              <span>Username Login *</span>
              {checkingAvail && username.trim().length > 0 && (
                <span className="text-[11px] font-normal text-[#57534E]">Mengecek...</span>
              )}
            </label>
            <div className="relative">
              <AtSign
                className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400"
                strokeWidth={1.75}
              />
              <input
                id={`${formId}-username`}
                type="text"
                required
                autoCapitalize="none"
                autoCorrect="off"
                data-testid={
                  source === 'mobile_apk' ? 'mobile-demo-reg-username' : 'demo-reg-username'
                }
                value={username}
                onChange={(e) => setUsername(e.target.value.replace(/\s+/g, ''))}
                placeholder="budi.warung"
                className={`h-11 w-full rounded-xl border bg-white pl-9 pr-3 font-mono text-sm text-[#1C1917] focus:outline-none focus:ring-2 ${
                  usernameTakenOrInvalid
                    ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20'
                    : availability?.usernameStatus === 'AVAILABLE'
                      ? 'border-[#059669] focus:border-[#059669] focus:ring-emerald-600/20'
                      : 'border-[#E7E5E4] focus:border-[#059669] focus:ring-emerald-600/20'
                }`}
              />
            </div>
            {availability?.usernameStatus === 'AVAILABLE' && (
              <p
                data-testid="demo-reg-username-available"
                className="mt-1 flex items-center gap-1 text-[11px] font-medium text-[#059669]"
              >
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                <span>{availability.usernameMessage || 'Username tersedia.'}</span>
              </p>
            )}
            {usernameTakenOrInvalid && (
              <div
                data-testid="demo-reg-username-taken"
                className="mt-1 space-y-1 text-[11px] text-rose-700"
              >
                <p className="flex items-start gap-1 font-medium">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                  <span>{availability?.usernameMessage}</span>
                </p>
                {availability?.usernameStatus === 'TAKEN' && (
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => navigate('/login')}
                      className="font-semibold text-[#1C1917] underline"
                    >
                      Masuk di Login
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('/login?forgot=1')}
                      className="font-semibold text-[#059669] underline"
                    >
                      Lupa Kata Sandi?
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        <div className={isCompact ? 'space-y-3.5' : 'grid grid-cols-1 sm:grid-cols-2 gap-3.5'}>
          <div>
            <label
              htmlFor={`${formId}-email`}
              className="mb-1 block text-xs font-semibold text-[#1C1917]"
            >
              Email Aktif *
            </label>
            <div className="relative">
              <Mail
                className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400"
                strokeWidth={1.75}
              />
              <input
                id={`${formId}-email`}
                type="email"
                required
                data-testid={source === 'mobile_apk' ? 'mobile-demo-reg-email' : 'demo-reg-email'}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="budi@usaha.id"
                className={`h-11 w-full rounded-xl border bg-white pl-9 pr-3 text-sm text-[#1C1917] focus:outline-none focus:ring-2 ${
                  emailBlocked
                    ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20'
                    : availability?.emailStatus === 'AVAILABLE'
                      ? 'border-[#059669] focus:border-[#059669] focus:ring-emerald-600/20'
                      : 'border-[#E7E5E4] focus:border-[#059669] focus:ring-emerald-600/20'
                }`}
              />
            </div>
            {availability?.emailStatus === 'AVAILABLE' && (
              <p
                data-testid="demo-reg-email-available"
                className="mt-1 flex items-center gap-1 text-[11px] font-medium text-[#059669]"
              >
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                <span>{availability.emailMessage || 'Email siap didaftarkan.'}</span>
              </p>
            )}
            {emailBlocked && (
              <div
                data-testid="demo-reg-email-blocked"
                className="mt-1 space-y-1.5 text-[11px] text-rose-700"
              >
                <p className="flex items-start gap-1 font-medium">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                  <span>{availability?.emailMessage}</span>
                </p>
                {availability?.emailStatus === 'DEMO_EXPIRED' ? (
                  <button
                    type="button"
                    onClick={() => navigate(buildUpgradeFromTrialUrl({ reason: 'expired' }))}
                    className="font-semibold text-[#059669] underline"
                  >
                    Beli Paket Langganan →
                  </button>
                ) : availability?.suggestLogin ? (
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => navigate('/login')}
                      className="font-semibold text-[#1C1917] underline"
                    >
                      Masuk di Login
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('/login?forgot=1')}
                      className="font-semibold text-[#059669] underline"
                    >
                      Lupa Kata Sandi?
                    </button>
                  </div>
                ) : null}
              </div>
            )}
          </div>

          <div>
            <label
              htmlFor={`${formId}-wa`}
              className="mb-1 block text-xs font-semibold text-[#1C1917]"
            >
              No. WhatsApp *
            </label>
            <div className="relative">
              <Phone
                className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400"
                strokeWidth={1.75}
              />
              <input
                id={`${formId}-wa`}
                type="tel"
                required
                data-testid={source === 'mobile_apk' ? 'mobile-demo-reg-wa' : 'demo-reg-wa'}
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                placeholder="081234567890"
                className="h-11 w-full rounded-xl border border-[#E7E5E4] bg-white pl-9 pr-3 font-mono text-sm text-[#1C1917] focus:border-[#059669] focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>
          </div>
        </div>

        <div>
          <label
            htmlFor={`${formId}-password`}
            className="mb-1 block text-xs font-semibold text-[#1C1917]"
          >
            Kata Sandi Akun Demo *
          </label>
          <div className="relative">
            <Lock
              className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400"
              strokeWidth={1.75}
            />
            <input
              id={`${formId}-password`}
              type={showPassword ? 'text' : 'password'}
              required
              minLength={6}
              data-testid={
                source === 'mobile_apk' ? 'mobile-demo-reg-password' : 'demo-reg-password'
              }
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimal 6 karakter"
              className="h-11 w-full rounded-xl border border-[#E7E5E4] bg-white pl-9 pr-10 text-sm text-[#1C1917] focus:border-[#059669] focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
            <button
              type="button"
              aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
              onClick={() => setShowPassword((prev) => !prev)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-stone-400 hover:text-stone-700"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" strokeWidth={1.75} />
              ) : (
                <Eye className="h-4 w-4" strokeWidth={1.75} />
              )}
            </button>
          </div>
        </div>

        {!hideSubmitButton && (
          <button
            type="submit"
            disabled={submitting || googleLoading || usernameTakenOrInvalid || emailBlocked}
            data-testid="demo-reg-submit-btn"
            className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#059669] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#047857] disabled:opacity-50"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Mendaftarkan Akun Demo...</span>
              </>
            ) : (
              <>
                <span>Lanjut Pilih Jenis Demo ({durationDays} Hari)</span>
                <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
              </>
            )}
          </button>
        )}
      </form>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E7E5E4] pt-3 text-xs text-[#57534E]">
        <span>
          Sudah punya akun?{' '}
          <button
            type="button"
            onClick={() => navigate('/login')}
            className="font-semibold text-[#1C1917] hover:text-[#059669]"
          >
            Masuk di sini
          </button>
        </span>
        <button
          type="button"
          onClick={() => navigate('/login?forgot=1')}
          className="font-semibold text-[#059669] hover:text-[#047857]"
        >
          Lupa Kata Sandi?
        </button>
      </div>
    </div>
  );
}
