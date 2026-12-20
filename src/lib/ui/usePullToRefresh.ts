import { useCallback, useEffect, useRef, useState } from 'react';
import { triggerHaptic } from '../platform/haptics.ts';

interface UsePullToRefreshOptions {
  onRefresh: () => Promise<void> | void;
  enabled?: boolean;
  thresholdPx?: number;
}

/**
 * Lightweight mobile pull-to-refresh gesture for Web/PWA & Android APK.
 * Triggers only when scrolled to the very top of the page (scrollY <= 2).
 */
export function usePullToRefresh({
  onRefresh,
  enabled = true,
  thresholdPx = 68,
}: UsePullToRefreshOptions) {
  const [pullDistance, setPullDistance] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const startYRef = useRef<number | null>(null);
  const pullingRef = useRef(false);
  const refreshingRef = useRef(false);
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;

  const runRefresh = useCallback(async () => {
    if (refreshingRef.current) return;
    refreshingRef.current = true;
    setRefreshing(true);
    triggerHaptic('light');
    try {
      await onRefreshRef.current();
    } finally {
      refreshingRef.current = false;
      setRefreshing(false);
      setPullDistance(0);
    }
  }, []);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;

    const onTouchStart = (e: TouchEvent) => {
      if (refreshingRef.current || e.touches.length !== 1) return;
      if (window.scrollY > 2) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('[role="dialog"], input, textarea, select')) return;
      startYRef.current = e.touches[0].clientY;
      pullingRef.current = true;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!pullingRef.current || startYRef.current === null || refreshingRef.current) return;
      if (window.scrollY > 2) {
        pullingRef.current = false;
        setPullDistance(0);
        return;
      }
      const delta = e.touches[0].clientY - startYRef.current;
      if (delta <= 0) {
        setPullDistance(0);
        return;
      }
      const damped = Math.min(thresholdPx + 24, Math.round(delta * 0.45));
      setPullDistance(damped);
    };

    const onTouchEnd = () => {
      if (!pullingRef.current) return;
      pullingRef.current = false;
      startYRef.current = null;
      setPullDistance((current) => {
        if (current >= thresholdPx) {
          void runRefresh();
          return thresholdPx * 0.65;
        }
        return 0;
      });
    };

    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchEnd, { passive: true });
    return () => {
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [enabled, thresholdPx, runRefresh]);

  return {
    pullDistance,
    refreshing,
    isReadyToTrigger: pullDistance >= thresholdPx,
  };
}
