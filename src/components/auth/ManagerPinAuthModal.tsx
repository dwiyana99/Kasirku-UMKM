import React, { useEffect, useState } from 'react';
import { Delete, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import { triggerHaptic } from '../../lib/platform/haptics';
import {
  createInitialPinLockoutState,
  getPinLockoutRemainingSeconds,
  isValidManagerPin,
  MANAGER_PIN_MAX_ATTEMPTS,
  MANAGER_PIN_MAX_LENGTH,
  MANAGER_PIN_MIN_LENGTH,
  recordFailedPinAttempt,
  resetPinLockoutState,
  verifyManagerPin,
  type PinLockoutState,
} from '../../lib/security/manager-pin-guard';
import { ViewportPortal } from '../ui/ModalShell';

interface ManagerPinAuthModalProps {
  open: boolean;
  tenantId: string;
  pinHash: string | null | undefined;
  actionTitle: string;
  actionDescription?: string;
  onAuthorized: () => void;
  onCancel: () => void;
}

const KEYPAD_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
];

/**
 * Reusable Owner / Manager PIN authorization modal for sensitive cashier actions
 * (manual ad-hoc discount, sales return / refund, void).
 * Includes 5-attempt / 60-second brute-force lockout protection.
 */
export const ManagerPinAuthModal: React.FC<ManagerPinAuthModalProps> = ({
  open,
  tenantId,
  pinHash,
  actionTitle,
  actionDescription,
  onAuthorized,
  onCancel,
}) => {
  const [digits, setDigits] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [lockout, setLockout] = useState<PinLockoutState>(() => createInitialPinLockoutState());
  const [nowMs, setNowMs] = useState(() => Date.now());

  const lockoutSeconds = getPinLockoutRemainingSeconds(lockout, nowMs);
  const isLockedOut = lockoutSeconds > 0;

  useEffect(() => {
    if (!open) return;
    setDigits('');
    setError(null);
    setNowMs(Date.now());
  }, [open]);

  useEffect(() => {
    if (!open || !isLockedOut) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [open, isLockedOut]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
        return;
      }
      if (isLockedOut) return;
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        handleDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        handleSubmit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!open) return null;

  const handleDigit = (d: string) => {
    if (isLockedOut) return;
    setError(null);
    triggerHaptic('light');
    setDigits((prev) => {
      if (prev.length >= MANAGER_PIN_MAX_LENGTH) return prev;
      return prev + d;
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
    if (getPinLockoutRemainingSeconds(lockout, currentNow) > 0) {
      triggerHaptic('error');
      return;
    }

    if (!isValidManagerPin(digits)) {
      triggerHaptic('warning');
      setError(`Masukkan ${MANAGER_PIN_MIN_LENGTH}-${MANAGER_PIN_MAX_LENGTH} digit angka PIN Pemilik.`);
      return;
    }

    if (verifyManagerPin(digits, pinHash, tenantId)) {
      triggerHaptic('success');
      setLockout(resetPinLockoutState());
      setDigits('');
      setError(null);
      onAuthorized();
      return;
    }

    const nextLockout = recordFailedPinAttempt(lockout, currentNow);
    setLockout(nextLockout);
    setDigits('');
    triggerHaptic('error');

    const remainingSecs = getPinLockoutRemainingSeconds(nextLockout, currentNow);
    if (remainingSecs > 0) {
      setError(`Terlalu banyak percobaan salah. Tunggu ${remainingSecs} detik.`);
    } else {
      const triesLeft = Math.max(0, MANAGER_PIN_MAX_ATTEMPTS - nextLockout.failedAttempts);
      setError(`PIN Pemilik salah. Sisa ${triesLeft} percobaan sebelum jeda 60 detik.`);
    }
  };

  return (
    <ViewportPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={actionTitle}
        data-testid="manager-pin-modal"
        className="fixed inset-0 z-[130] bg-stone-950/75 backdrop-blur-xs flex items-center justify-center p-4"
        onClick={onCancel}
      >
        <div
          className="w-full max-w-xs rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141312] text-stone-900 dark:text-stone-100 p-5 shadow-xl space-y-4"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" strokeWidth={1.75} />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-stone-900 dark:text-stone-50 leading-snug">
                  {actionTitle}
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 leading-relaxed">
                  {actionDescription || 'Masukkan PIN Pemilik / Manajer untuk melanjutkan.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onCancel}
              aria-label="Tutup"
              className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800"
            >
              <X className="w-4 h-4" strokeWidth={1.75} />
            </button>
          </div>

          {/* PIN Dots */}
          <div className="flex items-center justify-center gap-3 py-1" aria-live="polite">
            {Array.from({ length: MANAGER_PIN_MAX_LENGTH }).map((_, i) => {
              const filled = i < digits.length;
              const isMinSlot = i < MANAGER_PIN_MIN_LENGTH;
              return (
                <span
                  key={i}
                  className={`h-3.5 w-3.5 rounded-full transition-transform ${
                    filled
                      ? 'bg-emerald-600 dark:bg-emerald-500 scale-110'
                      : isMinSlot
                      ? 'bg-stone-200 dark:bg-stone-700 border border-stone-300 dark:border-stone-600'
                      : 'bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700'
                  }`}
                />
              );
            })}
          </div>

          {isLockedOut ? (
            <div
              role="alert"
              data-testid="manager-pin-lockout"
              className="flex items-center gap-2 px-3 py-2 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-medium text-rose-700 dark:text-rose-300"
            >
              <ShieldAlert className="w-4 h-4 shrink-0" strokeWidth={1.75} />
              <span className="tabular-nums">
                Terlalu banyak salah PIN. Coba lagi dalam {lockoutSeconds} detik.
              </span>
            </div>
          ) : error ? (
            <p
              role="alert"
              data-testid="manager-pin-error"
              className="text-center text-xs font-medium text-rose-600 dark:text-rose-400"
            >
              {error}
            </p>
          ) : null}

          {/* Numeric Keypad */}
          <div className="grid grid-cols-3 gap-2">
            {KEYPAD_ROWS.flat().map((num) => (
              <button
                key={num}
                type="button"
                disabled={isLockedOut}
                data-testid={`manager-pin-key-${num}`}
                onClick={() => handleDigit(num)}
                className="h-12 rounded-lg bg-stone-50 dark:bg-stone-900 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-40 border border-stone-200 dark:border-stone-800 text-base font-mono font-bold tabular-nums text-stone-900 dark:text-stone-100 transition-colors"
              >
                {num}
              </button>
            ))}

            <button
              type="button"
              disabled={isLockedOut}
              onClick={() => {
                setDigits('');
                setError(null);
              }}
              className="h-12 rounded-lg bg-stone-50 dark:bg-stone-900 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-40 border border-stone-200 dark:border-stone-800 text-xs font-semibold text-stone-500 dark:text-stone-400 transition-colors"
            >
              Hapus
            </button>

            <button
              type="button"
              disabled={isLockedOut}
              data-testid="manager-pin-key-0"
              onClick={() => handleDigit('0')}
              className="h-12 rounded-lg bg-stone-50 dark:bg-stone-900 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-40 border border-stone-200 dark:border-stone-800 text-base font-mono font-bold tabular-nums text-stone-900 dark:text-stone-100 transition-colors"
            >
              0
            </button>

            <button
              type="button"
              disabled={isLockedOut}
              onClick={handleBackspace}
              aria-label="Hapus digit"
              className="h-12 rounded-lg bg-stone-50 dark:bg-stone-900 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-40 border border-stone-200 dark:border-stone-800 text-stone-600 dark:text-stone-300 flex items-center justify-center transition-colors"
            >
              <Delete className="w-5 h-5" strokeWidth={1.75} />
            </button>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={onCancel}
              className="flex-1 h-11 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-semibold text-stone-700 dark:text-stone-200 transition-colors"
            >
              Batal
            </button>
            <button
              type="button"
              data-testid="manager-pin-submit-btn"
              disabled={isLockedOut || digits.length < MANAGER_PIN_MIN_LENGTH}
              onClick={handleSubmit}
              className="flex-1 h-11 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-stone-200 dark:disabled:bg-stone-800 disabled:text-stone-400 dark:disabled:text-stone-500 text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <ShieldCheck className="w-4 h-4" strokeWidth={1.75} />
              <span>Setujui</span>
            </button>
          </div>
        </div>
      </div>
    </ViewportPortal>
  );
};
