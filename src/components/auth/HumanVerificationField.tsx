import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, ShieldCheck, CheckCircle2, AlertCircle } from 'lucide-react';

export interface HumanVerificationPayload {
  mode: 'code' | 'turnstile';
  captchaChallengeToken?: string;
  captchaAnswer?: string;
  turnstileToken?: string;
}

export interface NextCaptchaChallenge {
  challengeToken: string;
  svgDataUrl: string;
  expiresAt: string;
}

interface HumanVerificationFieldProps {
  refreshSignal: number;
  externalChallenge?: NextCaptchaChallenge | null;
  onChange: (payload: HumanVerificationPayload) => void;
  disabled?: boolean;
}

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          theme?: 'light' | 'dark' | 'auto';
          language?: string;
          callback?: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: () => void;
        }
      ) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId?: string) => void;
    };
  }
}

const TURNSTILE_SCRIPT_ID = 'cf-turnstile-api-script';

function loadTurnstileScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.turnstile) return Promise.resolve(true);

  return new Promise((resolve) => {
    const existing = document.getElementById(TURNSTILE_SCRIPT_ID) as HTMLScriptElement | null;
    if (existing) {
      const checkTimer = window.setInterval(() => {
        if (window.turnstile) {
          window.clearInterval(checkTimer);
          resolve(true);
        }
      }, 150);
      window.setTimeout(() => {
        window.clearInterval(checkTimer);
        resolve(Boolean(window.turnstile));
      }, 6000);
      return;
    }

    const script = document.createElement('script');
    script.id = TURNSTILE_SCRIPT_ID;
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve(Boolean(window.turnstile));
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
}

export function HumanVerificationField({
  refreshSignal,
  externalChallenge,
  onChange,
  disabled = false,
}: HumanVerificationFieldProps) {
  const [mode, setMode] = useState<'code' | 'turnstile'>('code');
  const [siteKey, setSiteKey] = useState<string | null>(null);
  const [forceCodeFallback, setForceCodeFallback] = useState(false);

  const [challengeToken, setChallengeToken] = useState('');
  const [svgDataUrl, setSvgDataUrl] = useState('');
  const [answer, setAnswer] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const turnstileContainerRef = useRef<HTMLDivElement | null>(null);
  const turnstileWidgetIdRef = useRef<string | null>(null);
  const forceCodeFallbackRef = useRef(false);
  forceCodeFallbackRef.current = forceCodeFallback;

  const effectiveMode: 'code' | 'turnstile' =
    mode === 'turnstile' && siteKey && !forceCodeFallback ? 'turnstile' : 'code';

  const emitChange = useCallback(
    (next: {
      effMode: 'code' | 'turnstile';
      token: string;
      ans: string;
      cfToken: string;
    }) => {
      if (next.effMode === 'turnstile') {
        onChange({
          mode: 'turnstile',
          turnstileToken: next.cfToken || undefined,
        });
      } else {
        onChange({
          mode: 'code',
          captchaChallengeToken: next.token || undefined,
          captchaAnswer: next.ans,
        });
      }
    },
    [onChange]
  );

  const fetchChallenge = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    setAnswer('');
    setTurnstileToken('');

    let lastErr: unknown = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const res = await fetch(`/api/auth/captcha?_t=${Date.now()}`, {
          cache: 'no-store',
          headers: { Accept: 'application/json' },
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = (await res.json()) as {
          mode?: 'code' | 'turnstile';
          siteKey?: string | null;
          challengeToken?: string;
          svgDataUrl?: string;
        };
        if (!data || typeof data !== 'object' || (!data.svgDataUrl && !data.siteKey)) {
          throw new Error('Respons CAPTCHA tidak lengkap.');
        }

        const nextMode: 'code' | 'turnstile' =
          data.mode === 'turnstile' && data.siteKey ? 'turnstile' : 'code';
        setMode(nextMode);
        setSiteKey(data.siteKey ?? null);
        setChallengeToken(data.challengeToken ?? '');
        setSvgDataUrl(data.svgDataUrl ?? '');

        const effMode: 'code' | 'turnstile' =
          nextMode === 'turnstile' && data.siteKey && !forceCodeFallbackRef.current
            ? 'turnstile'
            : 'code';
        emitChange({
          effMode,
          token: data.challengeToken ?? '',
          ans: '',
          cfToken: '',
        });
        setLoading(false);
        return;
      } catch (err) {
        lastErr = err;
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 450 * (attempt + 1)));
        }
      }
    }

    if (lastErr) {
      setLoadError('Kode verifikasi gagal dimuat dari server. Klik "Ganti kode" untuk memuat ulang.');
    }
    setLoading(false);
  }, [emitChange]);

  useEffect(() => {
    void fetchChallenge();
  }, [fetchChallenge, refreshSignal]);

  // Apply fresh challenge returned directly from a failed login/verify API response
  useEffect(() => {
    if (!externalChallenge) return;
    setChallengeToken(externalChallenge.challengeToken);
    setSvgDataUrl(externalChallenge.svgDataUrl);
    setAnswer('');
    setTurnstileToken('');
    if (turnstileWidgetIdRef.current && window.turnstile) {
      try {
        window.turnstile.reset(turnstileWidgetIdRef.current);
      } catch {
        // ignore widget reset error
      }
    }
    emitChange({
      effMode: effectiveMode,
      token: externalChallenge.challengeToken,
      ans: '',
      cfToken: '',
    });
  }, [externalChallenge, effectiveMode, emitChange]);

  // Mount Cloudflare Turnstile widget when active
  useEffect(() => {
    if (effectiveMode !== 'turnstile' || !siteKey) return;
    let cancelled = false;

    void (async () => {
      const loaded = await loadTurnstileScript();
      if (cancelled) return;
      if (!loaded || !window.turnstile || !turnstileContainerRef.current) {
        setForceCodeFallback(true);
        return;
      }

      if (turnstileWidgetIdRef.current) {
        try {
          window.turnstile.remove(turnstileWidgetIdRef.current);
        } catch {
          // ignore
        }
        turnstileWidgetIdRef.current = null;
      }

      try {
        turnstileWidgetIdRef.current = window.turnstile.render(turnstileContainerRef.current, {
          sitekey: siteKey,
          theme: 'light',
          language: 'id',
          callback: (cfToken: string) => {
            setTurnstileToken(cfToken);
            emitChange({
              effMode: 'turnstile',
              token: challengeToken,
              ans: answer,
              cfToken,
            });
          },
          'expired-callback': () => {
            setTurnstileToken('');
            emitChange({
              effMode: 'turnstile',
              token: challengeToken,
              ans: answer,
              cfToken: '',
            });
          },
          'error-callback': () => {
            setForceCodeFallback(true);
          },
        });
      } catch {
        setForceCodeFallback(true);
      }
    })();

    return () => {
      cancelled = true;
      if (turnstileWidgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(turnstileWidgetIdRef.current);
        } catch {
          // ignore
        }
        turnstileWidgetIdRef.current = null;
      }
    };
  }, [effectiveMode, siteKey, challengeToken, answer, emitChange]);

  const handleAnswerChange = (val: string) => {
    const clean = val.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    setAnswer(clean);
    emitChange({
      effMode: 'code',
      token: challengeToken,
      ans: clean,
      cfToken: '',
    });
  };

  return (
    <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor="login-captcha-input"
          className="text-xs font-medium text-stone-700 flex items-center gap-1.5"
        >
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
          <span>
            {effectiveMode === 'turnstile'
              ? 'Verifikasi Cloudflare Turnstile'
              : 'Kode Verifikasi Keamanan'}
          </span>
        </label>
        {effectiveMode === 'turnstile' ? (
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              setForceCodeFallback(true);
              emitChange({
                effMode: 'code',
                token: challengeToken,
                ans: answer,
                cfToken: '',
              });
            }}
            className="text-[11px] font-medium text-stone-500 hover:text-stone-800"
          >
            Pakai kode acak
          </button>
        ) : (
          <button
            type="button"
            data-testid="captcha-refresh-btn"
            disabled={disabled || loading}
            onClick={() => void fetchChallenge()}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 hover:text-emerald-800 disabled:opacity-50"
            title="Muat kode baru"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
            <span>Ganti kode</span>
          </button>
        )}
      </div>

      {effectiveMode === 'turnstile' ? (
        <div className="space-y-1.5">
          <div ref={turnstileContainerRef} className="min-h-[65px] flex items-center" />
          {turnstileToken && (
            <p className="text-[11px] text-emerald-700 flex items-center gap-1 font-medium">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Terverifikasi oleh Cloudflare Turnstile
            </p>
          )}
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <div className="shrink-0 flex items-center justify-center rounded-lg border border-stone-200 bg-white overflow-hidden h-[46px] w-full sm:w-[144px]">
            {loading && !svgDataUrl ? (
              <span className="text-[11px] text-stone-400 px-3">Memuat kode...</span>
            ) : svgDataUrl ? (
              <img
                src={svgDataUrl}
                data-testid="captcha-image"
                alt="Kode verifikasi keamanan"
                onError={() => {
                  setSvgDataUrl('');
                  setLoadError('Gambar kode verifikasi gagal dirender. Klik "Ganti kode".');
                }}
                className="h-[42px] w-[140px] object-contain select-none pointer-events-none"
                draggable={false}
              />
            ) : (
              <span className="text-[11px] text-rose-600 px-2 flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5" />
                Gagal muat
              </span>
            )}
          </div>
          <input
            id="login-captcha-input"
            data-testid="captcha-input"
            type="text"
            inputMode="text"
            autoComplete="off"
            spellCheck={false}
            disabled={disabled}
            value={answer}
            onChange={(e) => handleAnswerChange(e.target.value)}
            placeholder="Ketik 5 karakter"
            aria-label="Masukkan kode verifikasi keamanan"
            className="min-w-0 w-full flex-1 px-3 py-2.5 text-sm font-mono uppercase tracking-[0.16em] bg-white border border-stone-200 rounded-lg text-stone-900 placeholder:font-sans placeholder:normal-case placeholder:tracking-normal placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
          />
        </div>
      )}

      {loadError && (
        <p className="text-[11px] text-rose-600 flex items-center gap-1">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{loadError}</span>
        </p>
      )}
    </div>
  );
}
