/**
 * KasirAkun Human-Crafted Motion System
 *
 * Calibrated physical choreography (zero generic AI bounce, zero sluggish transitions):
 * - Enter: ease-out [0.22, 1, 0.36, 1], 180-240ms
 * - Exit:  strictly faster than enter (110-150ms, ease-in-out / ease-out)
 * - Spring: critically damped tactile physics for toggles, drag, bottom sheets & shared tabs
 * - Stagger: 30-50ms per item (default 35ms), capped so long lists stay instant
 * - Reduced motion: replaces large spatial motion with calm opacity fade
 */

export const MOTION_EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];
export const MOTION_EASE_EXIT: [number, number, number, number] = [0.4, 0, 1, 1];

export const MOTION_DURATION = {
  /** Micro feedback (hover/tap/badge): 150ms */
  micro: 0.15,
  /** Standard UI enter (modals, cards, popovers, drawers): 210ms (within 150-250ms) */
  enter: 0.21,
  /** Sheet / route settle: 240ms (within 150-250ms) */
  sheetEnter: 0.24,
  /** Exit is ALWAYS faster than enter (~60% of enter): 130ms */
  exit: 0.13,
  /** Fast toast/item exit: 115ms */
  fastExit: 0.115,
  /** Reduced-motion crossfade duration: 120ms */
  reducedFade: 0.12,
} as const;

export const MOTION_SPRING = {
  /** Crisp switch thumb & segmented tab indicator (tactile, zero cartoon wobble) */
  toggle: { type: 'spring' as const, stiffness: 520, damping: 34, mass: 0.7 },
  /** Shared-element card / active nav expansion */
  shared: { type: 'spring' as const, stiffness: 420, damping: 34, mass: 0.8 },
  /** Draggable bottom sheet / mobile drawer settle */
  sheet: { type: 'spring' as const, stiffness: 380, damping: 34, mass: 0.85 },
  /** Dynamic list layout repositioning (items glide instead of teleporting) */
  layout: { type: 'spring' as const, stiffness: 440, damping: 36, mass: 0.75 },
  /** Rolling number vertical reel */
  digit: { type: 'spring' as const, stiffness: 360, damping: 32, mass: 0.75 },
} as const;

export const STAGGER_STEP_SEC = 0.038; // 38ms (inside 30-50ms sweet spot)
export const STAGGER_MAX_DELAY_SEC = 0.24; // Cap so 20+ item lists never feel sluggish

export function computeStaggerDelaySec(index: number, stepSec = STAGGER_STEP_SEC): number {
  const safeIdx = Math.max(0, Math.floor(index));
  const clampedStep = Math.min(0.05, Math.max(0.03, stepSec));
  return Math.min(STAGGER_MAX_DELAY_SEC, Number((safeIdx * clampedStep).toFixed(4)));
}

export interface AsymmetricTransitionSpec {
  enterDurationSec: number;
  exitDurationSec: number;
  enterEase: [number, number, number, number];
  exitEase: [number, number, number, number];
}

export function getAsymmetricTransition(reducedMotion: boolean): AsymmetricTransitionSpec {
  if (reducedMotion) {
    return {
      enterDurationSec: MOTION_DURATION.reducedFade,
      exitDurationSec: MOTION_DURATION.reducedFade * 0.8,
      enterEase: MOTION_EASE_OUT,
      exitEase: MOTION_EASE_OUT,
    };
  }
  return {
    enterDurationSec: MOTION_DURATION.enter,
    exitDurationSec: MOTION_DURATION.exit,
    enterEase: MOTION_EASE_OUT,
    exitEase: MOTION_EASE_EXIT,
  };
}

export interface MotionVariantPair {
  initial: Record<string, number>;
  animate: Record<string, number>;
  exit: Record<string, number>;
}

/**
 * Resolves large-displacement surface motion vs reduced-motion pure opacity fade.
 * When `reducedMotion` is true, spatial translate/scale is stripped to fade-only.
 */
export function resolveMotionVariant(
  kind: 'modal' | 'sheet' | 'drawerLeft' | 'toast' | 'route' | 'listItem',
  reducedMotion: boolean
): MotionVariantPair {
  if (reducedMotion) {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1 },
      exit: { opacity: 0 },
    };
  }

  switch (kind) {
    case 'modal':
      return {
        initial: { opacity: 0, y: 10, scale: 0.975 },
        animate: { opacity: 1, y: 0, scale: 1 },
        exit: { opacity: 0, y: 6, scale: 0.985 },
      };
    case 'sheet':
      return {
        initial: { opacity: 0, y: 40 },
        animate: { opacity: 1, y: 0 },
        exit: { opacity: 0, y: 36 },
      };
    case 'drawerLeft':
      return {
        initial: { opacity: 0.4, x: -280 },
        animate: { opacity: 1, x: 0 },
        exit: { opacity: 0, x: -280 },
      };
    case 'toast':
      return {
        initial: { opacity: 0, y: 14, scale: 0.96 },
        animate: { opacity: 1, y: 0, scale: 1 },
        exit: { opacity: 0, y: 8, scale: 0.96 },
      };
    case 'route':
      return {
        initial: { opacity: 0, y: 6 },
        animate: { opacity: 1, y: 0 },
        exit: { opacity: 0, y: -4 },
      };
    case 'listItem':
    default:
      return {
        initial: { opacity: 0, y: 8 },
        animate: { opacity: 1, y: 0 },
        exit: { opacity: 0, y: -4, scale: 0.98 },
      };
  }
}

export interface RollingDisplayToken {
  key: string;
  kind: 'digit' | 'static';
  char: string;
  digitValue?: number;
}

/**
 * Splits a formatted string (e.g., "Rp1.250.000", "42", "-Rp50.000") into stable
 * right-aligned digit slots so thousands/hundreds/tens/ones roll cleanly without
 * shifting keys when the magnitude changes.
 */
export function tokenizeRollingDisplay(formatted: string): RollingDisplayToken[] {
  const chars = Array.from(formatted);
  const total = chars.length;
  return chars.map((char, idx) => {
    const posFromRight = total - 1 - idx;
    if (char >= '0' && char <= '9') {
      return {
        key: `d-${posFromRight}`,
        kind: 'digit',
        char,
        digitValue: Number(char),
      };
    }
    return {
      key: `s-${posFromRight}-${char}`,
      kind: 'static',
      char,
    };
  });
}

export function formatIndonesianNumberCompact(value: number, prefix = '', suffix = ''): string {
  const safe = Number.isFinite(value) ? value : 0;
  const negative = safe < 0;
  const absRounded = Math.round(Math.abs(safe));
  const formatted = absRounded.toLocaleString('id-ID');
  return `${negative ? '-' : ''}${prefix}${formatted}${suffix}`;
}
