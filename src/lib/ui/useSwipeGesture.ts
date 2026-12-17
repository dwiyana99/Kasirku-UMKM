import { useRef, useState } from 'react';
import type React from 'react';

export interface UseSwipeGestureOptions {
  currentIndex: number;
  itemCount: number;
  onStep: (direction: -1 | 1) => void;
  /**
   * When true, skips starting a drag if the pointer started on an interactive
   * control (`button, a, input, select, textarea`). Set to `false` for sliders
   * whose cards themselves are `<button>` tiles (call `shouldSuppressClick` in card `onClick`).
   */
  ignoreInteractiveElements?: boolean;
}

export function useSwipeGesture({
  currentIndex,
  itemCount,
  onStep,
  ignoreInteractiveElements = false,
}: UseSwipeGestureOptions) {
  const stateRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startX: number;
    startY: number;
    startTime: number;
    lockedAxis: 'x' | 'y' | null;
    lastDx: number;
  }>({
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    startTime: 0,
    lockedAxis: null,
    lastDx: 0,
  });

  const suppressNextClickRef = useRef(false);
  const lastWheelStepRef = useRef(0);
  const [dragOffsetPx, setDragOffsetPx] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const resetGesture = () => {
    stateRef.current.active = false;
    stateRef.current.pointerId = null;
    stateRef.current.lockedAxis = null;
    stateRef.current.lastDx = 0;
    setIsDragging(false);
    setDragOffsetPx(0);
  };

  const commitRelease = () => {
    if (!stateRef.current.active) return;
    const dx = stateRef.current.lastDx;
    const lockedAxis = stateRef.current.lockedAxis;
    const elapsed = Math.max(1, Date.now() - stateRef.current.startTime);
    const velocity = Math.abs(dx) / elapsed;
    const shouldAdvance =
      lockedAxis === 'x' && (Math.abs(dx) >= 40 || (Math.abs(dx) >= 18 && velocity >= 0.24));

    if (lockedAxis === 'x' && Math.abs(dx) >= 10) {
      suppressNextClickRef.current = true;
      window.setTimeout(() => {
        suppressNextClickRef.current = false;
      }, 120);
    }

    resetGesture();

    if (shouldAdvance && itemCount > 1) {
      if (dx < 0 && currentIndex < itemCount - 1) {
        onStep(1);
      } else if (dx > 0 && currentIndex > 0) {
        onStep(-1);
      }
    }
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('input, select, textarea, a')) return;
    if (ignoreInteractiveElements && target?.closest('button')) return;

    suppressNextClickRef.current = false;
    stateRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startTime: Date.now(),
      lockedAxis: null,
      lastDx: 0,
    };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = stateRef.current;
    if (!st.active || (st.pointerId !== null && st.pointerId !== e.pointerId)) return;

    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;

    if (!st.lockedAxis) {
      if (Math.abs(dx) < 7 && Math.abs(dy) < 7) return;
      st.lockedAxis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
      if (st.lockedAxis === 'y') {
        resetGesture();
        return;
      }
      setIsDragging(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore unsupported capture
      }
    }

    if (st.lockedAxis === 'x') {
      const atStartEdge = currentIndex === 0 && dx > 0;
      const atEndEdge = currentIndex === itemCount - 1 && dx < 0;
      const dampened = atStartEdge || atEndEdge ? dx * 0.28 : dx;
      st.lastDx = dx;
      setDragOffsetPx(dampened);
    }
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stateRef.current.pointerId === e.pointerId) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
    commitRelease();
  };

  const onPointerCancel = () => {
    resetGesture();
  };

  const onWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (itemCount <= 1) return;
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) || Math.abs(e.deltaX) < 24) return;
    const now = Date.now();
    if (now - lastWheelStepRef.current < 360) return;

    if (e.deltaX > 0 && currentIndex < itemCount - 1) {
      lastWheelStepRef.current = now;
      onStep(1);
    } else if (e.deltaX < 0 && currentIndex > 0) {
      lastWheelStepRef.current = now;
      onStep(-1);
    }
  };

  const shouldSuppressClick = () => suppressNextClickRef.current;

  return {
    dragOffsetPx,
    isDragging,
    shouldSuppressClick,
    bind: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
      onWheel,
    },
  };
}
