/**
 * Pure domain rules for Rental, Kost, Homestay, Court Booking, Garage & Course billing.
 *
 * Enforces user requirements:
 * 1. Deposit is strictly OPTIONAL (blank/empty defaults to 0, never forced).
 * 2. Late fee (denda keterlambatan) is strictly OPTIONAL at manager discretion even when overdue.
 * 3. Early payment (e.g. due Feb 1, paid Jan 30) and overdue payment (e.g. due Feb 1, paid Feb 2)
 *    use the SAME unified "Catat Bayar / Buat Tagihan" form, differing ONLY in button color & label.
 */

export type PaymentTimingState = 'OVERDUE' | 'DUE_TODAY' | 'DUE_SOON' | 'EARLY_NORMAL';

export interface PaymentTimingMeta {
  state: PaymentTimingState;
  /** Positive if overdue (days past due), negative if paid early (days before due), 0 on due date. */
  daysDelta: number;
  overdueDays: number;
  earlyDays: number;
  buttonLabel: string;
  badgeLabel: string;
  buttonClass: string;
  badgeClass: string;
  helperNotice: string;
}

function parseIsoDay(isoDate: string): number {
  const normalized = String(isoDate || '').slice(0, 10);
  const [y, m, d] = normalized.split('-').map((part) => Number(part));
  if (!y || !m || !d) return Number.NaN;
  return Date.UTC(y, m - 1, d);
}

/**
 * Classify invoice / rental payment timing against a reference date (defaults to today).
 * Used to style the unified "Catat Bayar" button & status badge consistently across all rental verticals.
 */
export function classifyPaymentTiming(
  dueDateIso: string,
  referenceDateIso?: string
): PaymentTimingMeta {
  const todayStr = (referenceDateIso || new Date().toISOString()).slice(0, 10);
  const dueMs = parseIsoDay(dueDateIso);
  const refMs = parseIsoDay(todayStr);

  if (Number.isNaN(dueMs) || Number.isNaN(refMs)) {
    return {
      state: 'EARLY_NORMAL',
      daysDelta: 0,
      overdueDays: 0,
      earlyDays: 0,
      buttonLabel: 'Catat Bayar',
      badgeLabel: 'Menunggu Bayar',
      buttonClass: 'bg-emerald-600 text-white hover:bg-emerald-700',
      badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      helperNotice: 'Pembayaran sesuai jadwal.',
    };
  }

  const daysDelta = Math.round((refMs - dueMs) / (24 * 60 * 60 * 1000));

  if (daysDelta > 0) {
    return {
      state: 'OVERDUE',
      daysDelta,
      overdueDays: daysDelta,
      earlyDays: 0,
      buttonLabel: `Catat Bayar · Telat ${daysDelta} hr`,
      badgeLabel: `Telat ${daysDelta} hari`,
      buttonClass: 'bg-rose-600 text-white hover:bg-rose-700',
      badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
      helperNotice: `Lewat jatuh tempo ${daysDelta} hari. Anda bebas memilih apakah ingin menambahkan denda atau tidak.`,
    };
  }

  if (daysDelta === 0) {
    return {
      state: 'DUE_TODAY',
      daysDelta: 0,
      overdueDays: 0,
      earlyDays: 0,
      buttonLabel: 'Catat Bayar · Jatuh Tempo',
      badgeLabel: 'Jatuh Tempo Hari Ini',
      buttonClass: 'bg-amber-600 text-white hover:bg-amber-700',
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
      helperNotice: 'Jatuh tempo hari ini. Tidak ada denda keterlambatan.',
    };
  }

  const earlyDays = Math.abs(daysDelta);
  if (earlyDays <= 3) {
    return {
      state: 'DUE_SOON',
      daysDelta,
      overdueDays: 0,
      earlyDays,
      buttonLabel: `Catat Bayar · H-${earlyDays}`,
      badgeLabel: `Jatuh tempo ${earlyDays} hari lagi`,
      buttonClass: 'bg-amber-500 text-white hover:bg-amber-600',
      badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
      helperNotice: `Dibayar ${earlyDays} hari sebelum jatuh tempo (lebih awal).`,
    };
  }

  return {
    state: 'EARLY_NORMAL',
    daysDelta,
    overdueDays: 0,
    earlyDays,
    buttonLabel: 'Catat Bayar · Lebih Awal',
    badgeLabel: `${earlyDays} hari sebelum tempo`,
    buttonClass: 'bg-emerald-600 text-white hover:bg-emerald-700',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    helperNotice: `Dibayar ${earlyDays} hari lebih awal dari jadwal jatuh tempo.`,
  };
}

/**
 * Deposit is ALWAYS optional. Blank/empty/negative input normalizes cleanly to 0.
 */
export function normalizeOptionalDeposit(raw: string | number | null | undefined): number {
  if (raw === null || raw === undefined) return 0;
  const cleaned = String(raw).replace(/[^\d.-]/g, '').trim();
  if (!cleaned) return 0;
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed) || parsed <= 0) return 0;
  return Math.round(parsed);
}

/**
 * Late fee is ALWAYS optional at manager's choice.
 * Returns 0 whenever `applyLateFee` is false or amount is invalid.
 */
export function computeOptionalLateFee(params: {
  applyLateFee: boolean;
  overdueDays: number;
  feePerDay?: number;
  manualOverrideFee?: number | null;
}): number {
  if (!params.applyLateFee) return 0;
  if (params.manualOverrideFee !== undefined && params.manualOverrideFee !== null) {
    const manual = Number(params.manualOverrideFee);
    return Number.isFinite(manual) && manual > 0 ? Math.round(manual) : 0;
  }
  const days = Math.max(0, Math.floor(params.overdueDays || 0));
  const rate = Math.max(0, Number(params.feePerDay || 0));
  return Math.round(days * rate);
}
