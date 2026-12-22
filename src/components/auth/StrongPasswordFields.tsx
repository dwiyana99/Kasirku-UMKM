import React, { useMemo, useState } from 'react';
import { Check, Circle, Eye, EyeOff, KeyRound, Lock, ShieldCheck, AlertCircle } from 'lucide-react';
import { evaluatePasswordStrength } from '../../lib/auth/password-policy';

export interface StrongPasswordFieldsProps {
  idPrefix: string;
  password: string;
  onPasswordChange: (value: string) => void;
  passwordLabel?: string;
  passwordPlaceholder?: string;
  passwordRequired?: boolean;
  /** Alias for passwordRequired */
  required?: boolean;
  /** Disable both inputs and toggles during submission */
  disabled?: boolean;
  passwordAutoComplete?: string;
  passwordTestId?: string;
  /** Render a second confirm/repeat password field with its own eye toggle and live match feedback */
  showConfirm?: boolean;
  confirmPassword?: string;
  onConfirmPasswordChange?: (value: string) => void;
  confirmLabel?: string;
  confirmPlaceholder?: string;
  confirmRequired?: boolean;
  confirmTestId?: string;
  /** Show the 5-rule live checklist (default true; hides automatically when optional & empty) */
  showRules?: boolean;
  /** When true (e.g. optional password reset), checklist stays hidden until user starts typing */
  optionalWhenEmpty?: boolean;
  /** Optional helper caption beneath password field */
  helperText?: string;
  /** Compact spacing for dense modals */
  compact?: boolean;
  /** Visual icon on the left of inputs */
  iconStyle?: 'lock' | 'key';
  /** Place password and confirm password side-by-side on sm+ screens */
  sideBySide?: boolean;
}

export function StrongPasswordFields({
  idPrefix,
  password,
  onPasswordChange,
  passwordLabel = 'Kata Sandi',
  passwordPlaceholder = 'Contoh: Usaha2026!',
  passwordRequired,
  required,
  disabled = false,
  passwordAutoComplete = 'new-password',
  passwordTestId,
  showConfirm = true,
  confirmPassword = '',
  onConfirmPasswordChange,
  confirmLabel = 'Ulangi Kata Sandi',
  confirmPlaceholder = 'Ketik ulang kata sandi untuk mencocokkan',
  confirmRequired,
  confirmTestId,
  showRules = true,
  optionalWhenEmpty = false,
  helperText,
  compact = false,
  iconStyle = 'lock',
  sideBySide = false,
}: StrongPasswordFieldsProps) {
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const effectivePasswordRequired =
    passwordRequired !== undefined
      ? passwordRequired
      : required !== undefined
      ? required
      : !optionalWhenEmpty;

  const evaluation = useMemo(() => evaluatePasswordStrength(password), [password]);
  const hasPasswordInput = password.length > 0;
  const hasConfirmInput = confirmPassword.length > 0;
  const passwordsMatch = hasPasswordInput && hasConfirmInput && password === confirmPassword;
  const passwordsMismatch = hasConfirmInput && password !== confirmPassword;

  const shouldRenderChecklist = showRules && (!optionalWhenEmpty || hasPasswordInput);
  const effectiveConfirmRequired =
    confirmRequired !== undefined
      ? confirmRequired
      : optionalWhenEmpty
      ? hasPasswordInput
      : effectivePasswordRequired;

  const cleanPasswordLabel = passwordLabel.replace(/\s*\*+$/, '');
  const cleanConfirmLabel = confirmLabel.replace(/\s*\*+$/, '');

  const LeftIcon = iconStyle === 'key' ? KeyRound : Lock;

  const inputPadY = compact ? 'py-2 text-xs' : 'py-2.5 text-sm';

  return (
    <div className={compact ? 'space-y-2.5' : 'space-y-3'}>
      <div className={sideBySide && showConfirm ? 'grid grid-cols-1 sm:grid-cols-2 gap-3' : 'space-y-3'}>
        {/* Primary Password Field */}
        <div>
          <label
            htmlFor={`${idPrefix}-password`}
            className="block text-xs font-semibold text-stone-700 mb-1"
          >
            {cleanPasswordLabel}
            {effectivePasswordRequired && <span className="text-rose-600 ml-0.5">*</span>}
          </label>
          <div className="relative">
            <LeftIcon
              className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              strokeWidth={1.75}
            />
            <input
              id={`${idPrefix}-password`}
              data-testid={passwordTestId || `${idPrefix}-password-input`}
              type={showPassword ? 'text' : 'password'}
              required={effectivePasswordRequired}
              disabled={disabled}
              autoComplete={passwordAutoComplete}
              value={password}
              onChange={(e) => onPasswordChange(e.target.value)}
              placeholder={passwordPlaceholder}
              className={`w-full pl-9 pr-10 ${inputPadY} font-mono bg-white border border-stone-300 rounded-lg text-stone-900 placeholder:font-sans placeholder:text-stone-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/20 focus:border-emerald-600 disabled:bg-stone-100 disabled:text-stone-500`}
            />
            <button
              type="button"
              disabled={disabled}
              data-testid={`${idPrefix}-toggle-password`}
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
              title={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-stone-400 hover:text-stone-700 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 disabled:opacity-50"
            >
              {showPassword ? (
                <EyeOff className="w-4 h-4" strokeWidth={1.75} />
              ) : (
                <Eye className="w-4 h-4" strokeWidth={1.75} />
              )}
            </button>
          </div>
        </div>

        {/* Confirm / Repeat Password Field */}
        {showConfirm && onConfirmPasswordChange && (
          <div>
            <label
              htmlFor={`${idPrefix}-confirm-password`}
              className="block text-xs font-semibold text-stone-700 mb-1"
            >
              {cleanConfirmLabel}
              {effectiveConfirmRequired && <span className="text-rose-600 ml-0.5">*</span>}
            </label>
            <div className="relative">
              <ShieldCheck
                className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none ${
                  passwordsMatch
                    ? 'text-emerald-600'
                    : passwordsMismatch
                    ? 'text-rose-500'
                    : 'text-stone-400'
                }`}
                strokeWidth={1.75}
              />
              <input
                id={`${idPrefix}-confirm-password`}
                data-testid={confirmTestId || `${idPrefix}-confirm-password-input`}
                type={showConfirmPassword ? 'text' : 'password'}
                required={effectiveConfirmRequired}
                disabled={disabled}
                autoComplete={passwordAutoComplete}
                value={confirmPassword}
                onChange={(e) => onConfirmPasswordChange(e.target.value)}
                placeholder={confirmPlaceholder}
                className={`w-full pl-9 pr-10 ${inputPadY} font-mono bg-white border rounded-lg text-stone-900 placeholder:font-sans placeholder:text-stone-400 focus:outline-none focus-visible:ring-2 disabled:bg-stone-100 disabled:text-stone-500 ${
                  passwordsMismatch
                    ? 'border-rose-300 focus:border-rose-500 focus-visible:ring-rose-500/20'
                    : passwordsMatch
                    ? 'border-emerald-400 focus:border-emerald-600 focus-visible:ring-emerald-600/20'
                    : 'border-stone-300 focus:border-emerald-600 focus-visible:ring-emerald-600/20'
                }`}
              />
              <button
                type="button"
                disabled={disabled}
                data-testid={`${idPrefix}-toggle-confirm-password`}
                onClick={() => setShowConfirmPassword((prev) => !prev)}
                aria-label={
                  showConfirmPassword
                    ? 'Sembunyikan konfirmasi kata sandi'
                    : 'Tampilkan konfirmasi kata sandi'
                }
                title={
                  showConfirmPassword
                    ? 'Sembunyikan konfirmasi kata sandi'
                    : 'Lihat konfirmasi kata sandi untuk membandingkan'
                }
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-stone-400 hover:text-stone-700 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
              >
                {showConfirmPassword ? (
                  <EyeOff className="w-4 h-4" strokeWidth={1.75} />
                ) : (
                  <Eye className="w-4 h-4" strokeWidth={1.75} />
                )}
              </button>
            </div>
            {passwordsMatch && (
              <p
                data-testid={`${idPrefix}-match-status`}
                className="mt-1 flex items-center gap-1 text-[11px] font-medium text-emerald-700"
              >
                <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                <span>Kata sandi cocok.</span>
              </p>
            )}
            {passwordsMismatch && (
              <p
                data-testid={`${idPrefix}-match-status`}
                className="mt-1 flex items-center gap-1 text-[11px] font-medium text-rose-600"
              >
                <AlertCircle className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                <span>Kata sandi belum sama. Klik ikon mata untuk membandingkan.</span>
              </p>
            )}
          </div>
        )}
      </div>
      {helperText && (
        <p className="text-[11px] text-stone-500 leading-relaxed">{helperText}</p>
      )}

      {/* Live Strong Password Checklist */}
      {shouldRenderChecklist && (
        <div
          data-testid={`${idPrefix}-rules-checklist`}
          className="p-2.5 rounded-lg bg-stone-50 border border-stone-200 space-y-1.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-stone-700">
              Syarat Keamanan Kata Sandi
            </span>
            <span
              className={`font-mono text-[11px] font-semibold tabular-nums ${
                evaluation.isValid
                  ? 'text-emerald-700'
                  : hasPasswordInput
                  ? 'text-amber-700'
                  : 'text-stone-500'
              }`}
            >
              {evaluation.passedCount}/{evaluation.totalRules} terpenuhi
            </span>
          </div>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1">
            {evaluation.rules.map((rule) => (
              <li
                key={rule.key}
                className={`flex items-center gap-1.5 text-[11px] leading-snug ${
                  rule.passed
                    ? 'text-emerald-700 font-medium'
                    : hasPasswordInput
                    ? 'text-stone-600'
                    : 'text-stone-500'
                }`}
              >
                {rule.passed ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" strokeWidth={2.25} />
                ) : (
                  <Circle className="w-3 h-3 text-stone-300 shrink-0" strokeWidth={2} />
                )}
                <span>{rule.label}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
