/**
 * KasirAkun UMKM — Strong Password Policy (Pure, Shared Frontend + Backend)
 *
 * Enforces consistent password strength on account creation and password resets:
 * - Minimum 8 characters (max 128)
 * - At least 1 uppercase letter (A-Z)
 * - At least 1 lowercase letter (a-z)
 * - At least 1 number (0-9)
 * - At least 1 special character / symbol (non-alphanumeric, non-whitespace)
 */

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

export interface PasswordRuleResult {
  key: 'minLength' | 'hasUppercase' | 'hasLowercase' | 'hasNumber' | 'hasSpecialChar';
  label: string;
  passed: boolean;
}

export interface PasswordStrengthEvaluation {
  minLength: boolean;
  hasUppercase: boolean;
  hasLowercase: boolean;
  hasNumber: boolean;
  hasSpecialChar: boolean;
  passedCount: number;
  totalRules: number;
  isValid: boolean;
  rules: PasswordRuleResult[];
}

export function evaluatePasswordStrength(rawPassword: string): PasswordStrengthEvaluation {
  const value = typeof rawPassword === 'string' ? rawPassword : '';
  const minLength = value.length >= PASSWORD_MIN_LENGTH && value.length <= PASSWORD_MAX_LENGTH;
  const hasUppercase = /[A-Z]/.test(value);
  const hasLowercase = /[a-z]/.test(value);
  const hasNumber = /[0-9]/.test(value);
  const hasSpecialChar = /[^A-Za-z0-9\s]/.test(value);

  const rules: PasswordRuleResult[] = [
    { key: 'minLength', label: 'Minimal 8 karakter', passed: minLength },
    { key: 'hasUppercase', label: 'Minimal 1 huruf besar (A-Z)', passed: hasUppercase },
    { key: 'hasLowercase', label: 'Minimal 1 huruf kecil (a-z)', passed: hasLowercase },
    { key: 'hasNumber', label: 'Minimal 1 angka (0-9)', passed: hasNumber },
    { key: 'hasSpecialChar', label: 'Minimal 1 simbol (!@#$%&*)', passed: hasSpecialChar },
  ];

  const passedCount = rules.filter((r) => r.passed).length;
  return {
    minLength,
    hasUppercase,
    hasLowercase,
    hasNumber,
    hasSpecialChar,
    passedCount,
    totalRules: rules.length,
    isValid: passedCount === rules.length,
    rules,
  };
}

export function validateStrongPassword(rawPassword: string): {
  valid: boolean;
  error: string | null;
  evaluation: PasswordStrengthEvaluation;
} {
  const evaluation = evaluatePasswordStrength(rawPassword);
  if (evaluation.isValid) {
    return { valid: true, error: null, evaluation };
  }

  const missing: string[] = [];
  if (!evaluation.minLength) missing.push('minimal 8 karakter');
  if (!evaluation.hasUppercase) missing.push('1 huruf besar');
  if (!evaluation.hasLowercase) missing.push('1 huruf kecil');
  if (!evaluation.hasNumber) missing.push('1 angka');
  if (!evaluation.hasSpecialChar) missing.push('1 karakter spesial/simbol');

  return {
    valid: false,
    error: `Kata sandi wajib memuat ${missing.join(', ')}.`,
    evaluation,
  };
}

export function validatePasswordConfirmation(
  password: string,
  confirmPassword: string,
): { matched: boolean; error: string | null } {
  if (!confirmPassword) {
    return { matched: false, error: 'Ulangi kata sandi pada kolom konfirmasi.' };
  }
  if (password !== confirmPassword) {
    return { matched: false, error: 'Konfirmasi kata sandi tidak sama dengan kata sandi utama.' };
  }
  return { matched: true, error: null };
}

export const STRONG_PASSWORD_HINT =
  'Minimal 8 karakter, mengandung huruf besar, huruf kecil, angka, dan minimal 1 simbol (contoh: Usaha2026!).';
