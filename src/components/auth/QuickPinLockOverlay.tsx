import React, { useEffect, useState } from 'react';
import {
  Delete,
  Fingerprint,
  KeyRound,
  Lock,
  LogOut,
  ShieldCheck,
  X,
} from 'lucide-react';
import { triggerHaptic } from '../../lib/platform/haptics';
import {
  hashQuickPin,
  isValidQuickPin,
  QUICK_PIN_MAX_LENGTH,
  QUICK_PIN_MIN_LENGTH,
  verifyQuickPin,
} from '../../lib/pos/quick-pin';
import {
  createInitialPinLockoutState,
  getPinLockoutRemainingSeconds,
  MANAGER_PIN_MAX_ATTEMPTS,
  recordFailedPinAttempt,
  resetPinLockoutState,
  type PinLockoutState,
} from '../../lib/security/manager-pin-guard';
import { ViewportPortal } from '../ui/ModalShell';

interface QuickPinLockOverlayProps {
  open: boolean;
  mode: 'LOCKED' | 'SETUP';
  tenantId: string;
  tenantName: string;
  userName: string;
  pinHash: string | null | undefined;
  canUseNativeBiometric?: boolean;
  onUnlock: () => void;
  onSavePin: (newHash: string) => void;
  onCloseSetup?: () => void;
  onLogout: () => void;
  onBiometricUnlock?: () => Promise<boolean>;
}

const KEYPAD_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
];

export const QuickPinLockOverlay: React.FC<QuickPinLockOverlayProps> = ({
  open,
  mode,
  tenantId,
  tenantName,
  userName,
  pinHash,
  canUseNativeBiometric = false,
  onUnlock,
  onSavePin,
  onCloseSetup,
  onLogout,
  onBiometricUnlock,
}) => {
  const [digits, setDigits] = useState('');
  const [setupStep, setSetupStep] = useState<'ENTER' | 'CONFIRM'>('ENTER');
  const [firstPin, setFirstPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [bioBusy, setBioBusy] = useState(false);
  const [lockout, setLockout] = useState<PinLockoutState>(() => createInitialPinLockoutState());
  const [nowMs, setNowMs] = useState(() => Date.now());

  const lockoutSeconds = mode === 'LOCKED' ? getPinLockoutRemainingSeconds(lockout, nowMs) : 0;
  const isLockedOut = lockoutSeconds > 0;

  useEffect(() => {
    if (!open) return;
    setDigits('');
    setSetupStep('ENTER');
    setFirstPin('');
    setError(null);
    setNowMs(Date.now());
  }, [open, mode]);

  useEffect(() => {
    if (!open || !isLockedOut) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [open, isLockedOut]);

  // Keyboard support on desktop/tablet
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (isLockedOut) return;
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        handleDigitPress(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        handleSubmit();
      } else if (e.key === 'Escape' && mode === 'SETUP') {
        onCloseSetup?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!open) return null;

  const handleDigitPress = (d: string) => {
    if (isLockedOut) return;
    setError(null);
    triggerHaptic('light');
    setDigits((prev) => {
      if (prev.length >= QUICK_PIN_MAX_LENGTH) return prev;
      const next = prev + d;
      if (mode === 'LOCKED' && next.length >= QUICK_PIN_MIN_LENGTH && pinHash) {
        if (verifyQuickPin(next, pinHash, tenantId)) {
          triggerHaptic('success');
          setLockout(resetPinLockoutState());
          window.setTimeout(() => onUnlock(), 60);
        }
      }
      return next;
    });
  };

  const handleBackspace = () => {
    if (isLockedOut) return;
    setError(null);
    triggerHaptic('light');
    setDigits((prev) => prev.slice(0, -1));
  };

  const handleSubmit = () => {
    const currentNow = Date.now();
    setNowMs(currentNow);
    if (mode === 'LOCKED' && getPinLockoutRemainingSeconds(lockout, currentNow) > 0) {
      triggerHaptic('error');
      return;
    }

    if (!isValidQuickPin(digits)) {
      triggerHaptic('warning');
      setError(`Masukkan ${QUICK_PIN_MIN_LENGTH}-${QUICK_PIN_MAX_LENGTH} digit angka.`);
      return;
    }

    if (mode === 'LOCKED') {
      if (verifyQuickPin(digits, pinHash, tenantId)) {
        triggerHaptic('success');
        setLockout(resetPinLockoutState());
        onUnlock();
      } else {
        const nextLock = recordFailedPinAttempt(lockout, currentNow);
        setLockout(nextLock);
        triggerHaptic('error');
        const remSecs = getPinLockoutRemainingSeconds(nextLock, currentNow);
        if (remSecs > 0) {
          setError(`Terlalu banyak salah PIN. Tunggu ${remSecs} detik.`);
        } else {
          const left = Math.max(0, MANAGER_PIN_MAX_ATTEMPTS - nextLock.failedAttempts);
          setError(`PIN salah. Sisa ${left} percobaan sebelum jeda 60 detik.`);
        }
        setDigits('');
      }
      return;
    }

    if (setupStep === 'ENTER') {
      setFirstPin(digits);
      setDigits('');
      setSetupStep('CONFIRM');
      setError(null);
      return;
    }

    if (digits !== firstPin) {
      triggerHaptic('error');
      setError('Konfirmasi PIN tidak sama. Ulangi lagi.');
      setDigits('');
      setFirstPin('');
      setSetupStep('ENTER');
      return;
    }

    const hashed = hashQuickPin(digits, tenantId);
    triggerHaptic('success');
    onSavePin(hashed);
  };

  const handleBiometric = async () => {
    if (!onBiometricUnlock || bioBusy) return;
    setBioBusy(true);
    setError(null);
    try {
      const ok = await onBiometricUnlock();
      if (ok) {
        triggerHaptic('success');
        onUnlock();
      } else {
        triggerHaptic('warning');
        setError('Verifikasi biometrik dibatalkan.');
      }
    } finally {
      setBioBusy(false);
    }
  };

  const title =
    mode === 'LOCKED'
      ? 'Layar Kasir Terkunci'
      : setupStep === 'ENTER'
      ? 'Buat PIN Cepat (4-6 Digit)'
      : 'Ulangi PIN Baru';

  const subtitle =
    mode === 'LOCKED'
      ? `${tenantName} · ${userName}`
      : setupStep === 'ENTER'
      ? 'Buka kunci layar kasir tanpa login ulang.'
      : 'Masukkan ulang PIN untuk konfirmasi.';

  return (
    <ViewportPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-testid="quick-pin-overlay"
        className="fixed inset-0 z-[120] bg-[#1C1917]/95 backdrop-blur-sm flex items-center justify-center p-4"
      >
        <div className="w-full max-w-xs rounded-2xl border border-stone-800 bg-[#141312] text-stone-100 p-5 shadow-2xl space-y-5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-emerald-600/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shrink-0">
                {mode === 'LOCKED' ? (
                  <Lock className="w-5 h-5" strokeWidth={1.75} />
                ) : (
                  <KeyRound className="w-5 h-5" strokeWidth={1.75} />
                )}
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-white truncate">{title}</h2>
                <p className="text-[11px] text-stone-400 truncate">{subtitle}</p>
              </div>
            </div>
            {mode === 'SETUP' && onCloseSetup && (
              <button
                type="button"
                onClick={onCloseSetup}
                aria-label="Tutup"
                className="p-1.5 rounded-lg text-stone-400 hover:text-white hover:bg-stone-800"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            )}
          </div>

          {/* PIN Dots */}
          <div className="flex items-center justify-center gap-3 py-1" aria-live="polite">
            {Array.from({ length: QUICK_PIN_MAX_LENGTH }).map((_, i) => {
              const filled = i < digits.length;
              const isRequiredSlot = i < QUICK_PIN_MIN_LENGTH;
              return (
                <span
                  key={i}
                  className={`h-3.5 w-3.5 rounded-full transition-transform ${
                    filled
                      ? 'bg-emerald-500 scale-110'
                      : isRequiredSlot
                      ? 'bg-stone-700 border border-stone-600'
                      : 'bg-stone-800 border border-stone-700/70'
                  }`}
                />
              );
            })}
          </div>

          {isLockedOut ? (
            <p
              role="alert"
              data-testid="quick-pin-lockout"
              className="text-center text-xs font-medium text-rose-400 tabular-nums"
            >
              Terlalu banyak salah PIN. Coba lagi dalam {lockoutSeconds} detik.
            </p>
          ) : error ? (
            <p
              role="alert"
              data-testid="quick-pin-error"
              className="text-center text-xs font-medium text-rose-400"
            >
              {error}
            </p>
          ) : null}

          {/* Numeric Keypad (48px+ tactile touch buttons) */}
          <div className="grid grid-cols-3 gap-2.5">
            {KEYPAD_ROWS.flat().map((num) => (
              <button
                key={num}
                type="button"
                data-testid={`quick-pin-key-${num}`}
                onClick={() => handleDigitPress(num)}
                className="ka-press h-13 rounded-xl bg-stone-900 hover:bg-stone-800 active:bg-stone-700 border border-stone-800 text-lg font-mono font-bold tabular-nums text-white"
              >
                {num}
              </button>
            ))}

            {mode === 'LOCKED' && canUseNativeBiometric && onBiometricUnlock ? (
              <button
                type="button"
                disabled={bioBusy}
                onClick={() => void handleBiometric()}
                aria-label="Buka dengan Sidik Jari"
                className="ka-press h-13 rounded-xl bg-emerald-950/70 hover:bg-emerald-900/70 border border-emerald-800/70 text-emerald-400 flex items-center justify-center"
              >
                <Fingerprint className="w-5 h-5" strokeWidth={1.75} />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setDigits('');
                  setError(null);
                }}
                className="ka-press h-13 rounded-xl bg-stone-900/60 hover:bg-stone-800 border border-stone-800 text-xs font-semibold text-stone-400"
              >
                Hapus
              </button>
            )}

            <button
              type="button"
              data-testid="quick-pin-key-0"
              onClick={() => handleDigitPress('0')}
              className="ka-press h-13 rounded-xl bg-stone-900 hover:bg-stone-800 active:bg-stone-700 border border-stone-800 text-lg font-mono font-bold tabular-nums text-white"
            >
              0
            </button>

            <button
              type="button"
              onClick={handleBackspace}
              aria-label="Hapus digit"
              className="ka-press h-13 rounded-xl bg-stone-900/60 hover:bg-stone-800 border border-stone-800 text-stone-300 flex items-center justify-center"
            >
              <Delete className="w-5 h-5" strokeWidth={1.75} />
            </button>
          </div>

          <button
            type="button"
            data-testid="quick-pin-submit-btn"
            disabled={isLockedOut || digits.length < QUICK_PIN_MIN_LENGTH}
            onClick={handleSubmit}
            className="ka-press w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-stone-800 disabled:text-stone-500 text-sm font-semibold text-white inline-flex items-center justify-center gap-2 transition-colors"
          >
            <ShieldCheck className="w-4 h-4" strokeWidth={1.75} />
            <span>
              {mode === 'LOCKED'
                ? 'Buka Layar'
                : setupStep === 'ENTER'
                ? 'Lanjut Konfirmasi'
                : 'Simpan PIN & Kunci'}
            </span>
          </button>

          {mode === 'LOCKED' && (
            <button
              type="button"
              onClick={onLogout}
              className="w-full py-1.5 text-xs font-medium text-stone-400 hover:text-rose-400 inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Ganti Akun / Keluar</span>
            </button>
          )}
        </div>
      </div>
    </ViewportPortal>
  );
};
