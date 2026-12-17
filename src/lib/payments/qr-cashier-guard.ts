/**
 * KasirAkun UMKM — QR Self-Order Cash-at-Cashier WhatsApp Security Guard (Pure, Unit-Testable)
 *
 * Ensures customers choosing "Bayar Tunai di Kasir" from a table QR code provide a valid
 * Indonesian WhatsApp number (`08...` / `628...`) as an anti-spam / identity safeguard before
 * transmitting the order live to the cashier tablet and kitchen display.
 */

export type QrCheckoutPaymentChoice = 'QRIS' | 'CASH_AT_CASHIER';

export type WaValidationResult =
  | {
      ok: true;
      normalized: string; // e.g. 6281234567890
      display: string; // e.g. 0812-3456-7890
      masked: string; // e.g. 0812••••7890
    }
  | {
      ok: false;
      error: string;
    };

export function normalizeIndonesianWhatsApp(raw: string): WaValidationResult {
  const cleaned = String(raw || '').replace(/[^\d+]/g, '');
  if (!cleaned) {
    return {
      ok: false,
      error: 'Nomor WhatsApp wajib diisi sebagai pengaman saat memilih Bayar Tunai di Kasir.',
    };
  }

  let digits = cleaned.startsWith('+') ? cleaned.slice(1) : cleaned;
  if (digits.startsWith('0')) {
    digits = `62${digits.slice(1)}`;
  }

  if (!digits.startsWith('628')) {
    return {
      ok: false,
      error: 'Gunakan nomor WhatsApp Indonesia aktif yang diawali 08... atau 628...',
    };
  }

  if (digits.length < 11 || digits.length > 15) {
    return {
      ok: false,
      error: 'Panjang nomor WhatsApp harus 10–14 digit angka (contoh: 081234567890).',
    };
  }

  const localFormat = `0${digits.slice(2)}`;
  const masked =
    localFormat.length >= 8
      ? `${localFormat.slice(0, 4)}••••${localFormat.slice(-4)}`
      : localFormat;

  return {
    ok: true,
    normalized: digits,
    display: localFormat,
    masked,
  };
}
