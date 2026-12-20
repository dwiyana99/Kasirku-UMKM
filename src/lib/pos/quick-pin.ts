/**
 * KasirAkun UMKM — Pure 4-6 Digit Cashier Quick-Unlock PIN Utility
 * Allows cashiers to lock/unlock the terminal in <2 seconds during shift handoffs
 * without re-entering email, password, or CAPTCHA.
 */

export const QUICK_PIN_MIN_LENGTH = 4;
export const QUICK_PIN_MAX_LENGTH = 6;

export function normalizeQuickPin(raw: string): string {
  return String(raw || '')
    .replace(/\D+/g, '')
    .slice(0, QUICK_PIN_MAX_LENGTH);
}

export function isValidQuickPin(raw: string): boolean {
  const digits = normalizeQuickPin(raw);
  return (
    digits.length >= QUICK_PIN_MIN_LENGTH &&
    digits.length <= QUICK_PIN_MAX_LENGTH &&
    digits === raw.trim()
  );
}

/**
 * Deterministic salted double-FNV1a hash (works identically in Browser, Android WebView & Node tests).
 * Not intended to replace server bcrypt passwords — strictly for local quick shift-screen lock.
 */
export function hashQuickPin(pin: string, tenantId: string): string {
  const cleanPin = normalizeQuickPin(pin);
  if (cleanPin.length < QUICK_PIN_MIN_LENGTH) {
    throw new Error('PIN minimal 4 digit angka.');
  }
  const input = `ka-pin-v1:${tenantId || 'global'}:${cleanPin}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let round = 0; round < 4; round += 1) {
    const salted = `${round}:${input}:${h1 >>> 0}`;
    for (let i = 0; i < salted.length; i += 1) {
      const ch = salted.charCodeAt(i);
      h1 ^= ch;
      h1 = Math.imul(h1, 0x01000193);
      h2 ^= (ch + round * 31) & 0xff;
      h2 = Math.imul(h2, 0x85ebca6b);
    }
  }
  const hex1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const hex2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `pinv1_${hex1}${hex2}`;
}

export function verifyQuickPin(
  candidatePin: string,
  expectedHash: string | null | undefined,
  tenantId: string
): boolean {
  if (!expectedHash) return false;
  const clean = normalizeQuickPin(candidatePin);
  if (clean.length < QUICK_PIN_MIN_LENGTH) return false;
  try {
    const actual = hashQuickPin(clean, tenantId);
    if (actual.length !== expectedHash.length) return false;
    let diff = 0;
    for (let i = 0; i < actual.length; i += 1) {
      diff |= actual.charCodeAt(i) ^ expectedHash.charCodeAt(i);
    }
    return diff === 0;
  } catch {
    return false;
  }
}
