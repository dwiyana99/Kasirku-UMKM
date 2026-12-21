/**
 * Shared Form Validation UX Primitives:
 * 1. FieldCharCounter: Shows live character count, remaining quota, and min/max hints.
 * 2. ModalErrorBanner: Accessible inline alert rendered INSIDE modals so users never miss errors.
 * 3. reportClientErrorLog: Fire-and-forget logger sending UI/API failures to the 7-day System Activity Log.
 */

import React from 'react';
import { AlertCircle, X } from 'lucide-react';

export interface FieldCharCounterProps {
  value: string;
  max: number;
  min?: number;
  optional?: boolean;
  hint?: string;
}

export const FieldCharCounter: React.FC<FieldCharCounterProps> = ({
  value,
  max,
  min = 0,
  optional = false,
  hint,
}) => {
  const len = value.length;
  const remaining = Math.max(0, max - len);
  const tooShort = !optional && min > 0 && len > 0 && len < min;
  const optionalTooShort = optional && min > 0 && len > 0 && len < min;
  const overLimit = len > max;
  const nearLimit = !overLimit && remaining <= Math.max(4, Math.floor(max * 0.12));

  const toneClass =
    overLimit || tooShort || optionalTooShort
      ? 'text-rose-600 font-semibold'
      : nearLimit
        ? 'text-amber-700 font-medium'
        : 'text-slate-500';

  const boundsText =
    min > 0
      ? optional
        ? `Opsional · jika diisi min ${min}, maks ${max} huruf`
        : `Min ${min}, maks ${max} huruf`
      : optional
        ? `Opsional · maks ${max} huruf`
        : `Maks ${max} huruf`;

  return (
    <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] leading-snug">
      <span className={tooShort || optionalTooShort ? 'text-rose-600 font-medium' : 'text-slate-500'}>
        {tooShort || optionalTooShort
          ? `Minimal ${min} karakter (kurang ${min - len} lagi)`
          : hint || boundsText}
      </span>
      <span className={`tabular-nums whitespace-nowrap ${toneClass}`}>
        {len}/{max} · Sisa {remaining}
      </span>
    </div>
  );
};

export interface ModalErrorBannerProps {
  message?: string | null;
  onDismiss?: () => void;
  className?: string;
}

export const ModalErrorBanner: React.FC<ModalErrorBannerProps> = ({
  message,
  onDismiss,
  className = '',
}) => {
  if (!message) return null;
  return (
    <div
      role="alert"
      aria-live="assertive"
      className={`flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 shadow-xs ${className}`}
    >
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
      <div className="flex-1 leading-relaxed font-medium">{message}</div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Tutup pesan kesalahan"
          className="rounded-md p-0.5 text-rose-500 hover:bg-rose-100 hover:text-rose-800"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
};

/**
 * Reports client-side errors / key actions to the centralized 7-day System Activity Log.
 * Never throws or blocks user interaction.
 */
export function reportClientActivityLog(params: {
  token?: string | null;
  category: 'USER_ACTION' | 'TRANSACTION' | 'DATA_CHANGE' | 'APP_ERROR' | 'MASTER_ACTION';
  action: string;
  status: 'SUCCESS' | 'WARNING' | 'FAILED' | 'ERROR';
  summary: string;
  metadata?: Record<string, unknown>;
}): void {
  const token = params.token || (typeof window !== 'undefined' ? window.localStorage.getItem('kasirakun_auth_token') : null);
  if (!token) return;
  void fetch('/api/activity-logs/client-event', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      category: params.category,
      action: params.action,
      status: params.status,
      summary: params.summary,
      metadata: params.metadata || {},
    }),
  }).catch(() => {});
}
