/**
 * Pure Visibility of System Status Engine (Jakob Nielsen Response Thresholds + Anti-Double-Submit Guard)
 * Applies uniformly across all 25 UMKM modules and the Master Admin Console.
 */

export type NielsenLatencyTier = 'INSTANT' | 'BRIEF' | 'EXTENDED' | 'LONG_WAIT';

export interface LatencyGuidance {
  tier: NielsenLatencyTier;
  elapsedMs: number;
  elapsedSeconds: number;
  showSpinner: boolean;
  showProgressHint: boolean;
  showLongWaitWarning: boolean;
  statusMessage: string;
}

export type StageState = 'pending' | 'active' | 'done' | 'error';

export interface ProcessStage {
  id: string;
  label: string;
  detail?: string;
  state: StageState;
}

export interface ProofLineItem {
  label: string;
  value: string;
  mono?: boolean;
  highlight?: 'emerald' | 'rose' | 'amber' | 'default';
}

export interface ActionProofPayload {
  id: string;
  title: string;
  subtitle?: string;
  referenceCode: string;
  timestampIso: string;
  statusLabel: string;
  amountLabel?: string;
  amountValue?: string;
  stages?: ProcessStage[];
  details: ProofLineItem[];
  shareText?: string;
  whatsappPhone?: string;
  primaryActionLabel?: string;
  onPrimaryAction?: () => void;
}

/**
 * Classifies elapsed operation latency strictly according to Jakob Nielsen's
 * 3 perceptual response-time limits:
 *  - <= 100ms (0.1s): Feels instantaneous (tactile state change + immediate lock)
 *  - <= 1000ms (1.0s): User's flow of thought stays uninterrupted (compact inline spinner)
 *  - <= 10000ms (10s): Limit for keeping user's attention (visible staged progress)
 *  - > 10000ms (>10s): Mandatory explicit progress & anti-duplication reassurance
 */
export function classifyResponseLatency(
  elapsedMs: number,
  activeLabel = 'Memproses permintaan...'
): LatencyGuidance {
  const safeMs = Math.max(0, Math.floor(elapsedMs));
  const elapsedSeconds = Math.floor(safeMs / 1000);

  if (safeMs <= 100) {
    return {
      tier: 'INSTANT',
      elapsedMs: safeMs,
      elapsedSeconds,
      showSpinner: true,
      showProgressHint: false,
      showLongWaitWarning: false,
      statusMessage: activeLabel,
    };
  }

  if (safeMs <= 1000) {
    return {
      tier: 'BRIEF',
      elapsedMs: safeMs,
      elapsedSeconds,
      showSpinner: true,
      showProgressHint: false,
      showLongWaitWarning: false,
      statusMessage: activeLabel,
    };
  }

  if (safeMs <= 10000) {
    return {
      tier: 'EXTENDED',
      elapsedMs: safeMs,
      elapsedSeconds,
      showSpinner: true,
      showProgressHint: true,
      showLongWaitWarning: false,
      statusMessage: `${activeLabel} (${elapsedSeconds} dtk)`,
    };
  }

  return {
    tier: 'LONG_WAIT',
    elapsedMs: safeMs,
    elapsedSeconds,
    showSpinner: true,
    showProgressHint: true,
    showLongWaitWarning: true,
    statusMessage: `Masih memproses (${elapsedSeconds} dtk). Mohon tunggu dan jangan tutup halaman agar tidak terjadi transaksi ganda.`,
  };
}

/**
 * Advances a multi-stage progress tracker (e.g., Diproses -> Disimpan -> Diterima)
 * deterministically without mutating the input array.
 */
export function setActiveProcessStage(
  stages: ProcessStage[],
  activeStageId: string,
  errorStageId?: string
): ProcessStage[] {
  const activeIdx = stages.findIndex((s) => s.id === activeStageId);
  return stages.map((stage, idx) => {
    if (errorStageId && stage.id === errorStageId) {
      return { ...stage, state: 'error' };
    }
    if (activeIdx === -1) {
      return { ...stage, state: 'done' };
    }
    if (idx < activeIdx) {
      return { ...stage, state: 'done' };
    }
    if (idx === activeIdx) {
      return { ...stage, state: 'active' };
    }
    return { ...stage, state: 'pending' };
  });
}

export function markAllStagesDone(stages: ProcessStage[]): ProcessStage[] {
  return stages.map((s) => ({ ...s, state: 'done' }));
}

/**
 * Anti-double-submit idempotency guard with configurable cooldown.
 * Prevents duplicate POS checkouts, duplicate expense posts, and duplicate admin mutations
 * when users rapidly double-tap a button on mobile touchscreens.
 */
export class ActionDoubleTapGuard {
  private readonly locks = new Map<string, { inFlight: boolean; cooldownUntilMs: number }>();

  acquire(key: string, nowMs = Date.now()): boolean {
    const existing = this.locks.get(key);
    if (existing) {
      if (existing.inFlight) return false;
      if (nowMs < existing.cooldownUntilMs) return false;
    }
    this.locks.set(key, { inFlight: true, cooldownUntilMs: 0 });
    return true;
  }

  release(key: string, cooldownMs = 650, nowMs = Date.now()): void {
    this.locks.set(key, {
      inFlight: false,
      cooldownUntilMs: cooldownMs > 0 ? nowMs + cooldownMs : 0,
    });
  }

  isLocked(key: string, nowMs = Date.now()): boolean {
    const existing = this.locks.get(key);
    if (!existing) return false;
    return existing.inFlight || nowMs < existing.cooldownUntilMs;
  }

  clear(key?: string): void {
    if (key) {
      this.locks.delete(key);
    } else {
      this.locks.clear();
    }
  }
}

/**
 * Formats a complete, human-readable Indonesian proof/receipt text
 * suitable for 1-click Copy or WhatsApp sharing.
 */
export function buildShareableProofText(proof: ActionProofPayload, businessName?: string): string {
  if (proof.shareText && proof.shareText.trim().length > 0) {
    return proof.shareText.trim();
  }
  const formattedTime = formatIndonesianTimestamp(proof.timestampIso);
  const lines: string[] = [];
  if (businessName && businessName.trim()) {
    lines.push(`*${businessName.trim()}*`);
  }
  lines.push(`*${proof.title}*`);
  lines.push(`No. Referensi: ${proof.referenceCode}`);
  lines.push(`Status: ${proof.statusLabel}`);
  lines.push(`Waktu: ${formattedTime}`);
  if (proof.amountValue) {
    lines.push(`${proof.amountLabel || 'Nominal'}: *${proof.amountValue}*`);
  }
  if (proof.details.length > 0) {
    lines.push('---');
    for (const item of proof.details) {
      lines.push(`${item.label}: ${item.value}`);
    }
  }
  return lines.join('\n');
}

export function buildWhatsappProofUrl(text: string, rawPhone?: string): string {
  const encoded = encodeURIComponent(text);
  const digits = (rawPhone || '').replace(/\D/g, '');
  if (!digits) {
    return `https://wa.me/?text=${encoded}`;
  }
  const normalized = digits.startsWith('0')
    ? `62${digits.slice(1)}`
    : digits.startsWith('62')
      ? digits
      : `62${digits}`;
  return `https://wa.me/${normalized}?text=${encoded}`;
}

export function formatIndonesianTimestamp(isoString: string): string {
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) {
    return isoString;
  }
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(parsed);
  } catch {
    return parsed.toISOString();
  }
}
