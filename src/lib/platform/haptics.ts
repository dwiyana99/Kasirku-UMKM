/**
 * KasirAkun UMKM — Tactile Haptic Feedback Bridge (Capacitor Android + Mobile Web fallback)
 * Provides crisp physical feedback for barcode scan success, cart tap, and checkout completion.
 * Fails silently on desktop browsers or devices without vibration support.
 */

export type HapticKind = 'light' | 'medium' | 'success' | 'warning' | 'error';

interface CapacitorHapticsPlugin {
  impact?: (options: { style: 'LIGHT' | 'MEDIUM' | 'HEAVY' }) => Promise<void>;
  notification?: (options: { type: 'SUCCESS' | 'WARNING' | 'ERROR' }) => Promise<void>;
}

function getCapacitorHaptics(): CapacitorHapticsPlugin | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    Capacitor?: {
      Plugins?: {
        Haptics?: CapacitorHapticsPlugin;
      };
    };
  };
  return win.Capacitor?.Plugins?.Haptics ?? null;
}

const VIBRATE_PATTERN: Record<HapticKind, number | number[]> = {
  light: 12,
  medium: 24,
  success: [18, 45, 28],
  warning: [30, 50, 30],
  error: [45, 45, 45],
};

export function triggerHaptic(kind: HapticKind = 'light'): void {
  if (typeof window === 'undefined') return;
  try {
    if (
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    const plugin = getCapacitorHaptics();
    if (plugin) {
      if ((kind === 'light' || kind === 'medium') && typeof plugin.impact === 'function') {
        void plugin.impact({ style: kind === 'light' ? 'LIGHT' : 'MEDIUM' }).catch(() => {});
        return;
      }
      if (typeof plugin.notification === 'function') {
        const type =
          kind === 'success' ? 'SUCCESS' : kind === 'warning' ? 'WARNING' : 'ERROR';
        void plugin.notification({ type }).catch(() => {});
        return;
      }
    }

    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(VIBRATE_PATTERN[kind]);
    }
  } catch {
    // Ignore hardware/browser permission errors
  }
}
