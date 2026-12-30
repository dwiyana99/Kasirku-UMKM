import React, { useMemo } from 'react';
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  type PanInfo,
} from 'motion/react';
import {
  MOTION_DURATION,
  MOTION_EASE_EXIT,
  MOTION_EASE_OUT,
  MOTION_SPRING,
  computeStaggerDelaySec,
  formatIndonesianNumberCompact,
  resolveMotionVariant,
  tokenizeRollingDisplay,
} from '../../lib/ui/motion-system';

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

/**
 * Rolling Number Reel — digits smoothly roll vertically into new values instead of snapping.
 * Automatically preserves `tabular-nums`, Indonesian currency formatting, and degrades to a
 * calm opacity crossfade when `prefers-reduced-motion: reduce` is enabled.
 */
export function RollingNumber({
  value,
  prefix = '',
  suffix = '',
  formatted,
  className = '',
  testId,
}: {
  value?: number;
  prefix?: string;
  suffix?: string;
  /** Optional pre-formatted display string (e.g. "Rp49.000" or "Rp1.250.000") */
  formatted?: string;
  className?: string;
  testId?: string;
}) {
  const prefersReduced = useReducedMotion() ?? false;
  const display = useMemo(() => {
    if (typeof formatted === 'string') return formatted;
    return formatIndonesianNumberCompact(value ?? 0, prefix, suffix);
  }, [formatted, value, prefix, suffix]);

  const tokens = useMemo(() => tokenizeRollingDisplay(display), [display]);

  if (prefersReduced) {
    return (
      <motion.span
        key={display}
        data-testid={testId}
        initial={{ opacity: 0.45 }}
        animate={{ opacity: 1 }}
        transition={{ duration: MOTION_DURATION.reducedFade, ease: MOTION_EASE_OUT }}
        className={`inline-flex items-baseline font-mono tabular-nums ${className}`}
      >
        {display}
      </motion.span>
    );
  }

  return (
    <span
      data-testid={testId}
      aria-label={display}
      className={`inline-flex items-baseline font-mono tabular-nums ${className}`}
    >
      <span className="sr-only">{display}</span>
      <span aria-hidden="true" className="inline-flex items-baseline">
        {tokens.map((token) => {
          if (token.kind === 'static') {
            return (
              <span key={token.key} className="inline-block">
                {token.char}
              </span>
            );
          }

          const digit = token.digitValue ?? 0;
          return (
            <span
              key={token.key}
              className="relative inline-flex flex-col h-[1.15em] leading-[1.15em] overflow-hidden align-baseline"
              style={{ width: '0.62em' }}
            >
              <motion.span
                initial={false}
                animate={{ y: `${-digit * 10}%` }}
                transition={MOTION_SPRING.digit}
                className="flex flex-col will-change-transform"
              >
                {DIGITS.map((d) => (
                  <span
                    key={d}
                    className="h-[1.15em] leading-[1.15em] flex items-center justify-center"
                  >
                    {d}
                  </span>
                ))}
              </motion.span>
            </span>
          );
        })}
      </span>
    </span>
  );
}

/**
 * Convenience wrapper for Rupiah currency values with automatic vertical digit rolling.
 */
export function RollingCurrency({
  amount,
  className = '',
  testId,
}: {
  amount: number | string;
  className?: string;
  testId?: string;
}) {
  const numeric = typeof amount === 'number' ? amount : Number(String(amount).replace(/[^\d.-]/g, '')) || 0;
  return <RollingNumber value={numeric} prefix="Rp" className={className} testId={testId} />;
}

/**
 * Tactile spring-physics toggle switch (replaces rigid CSS checkbox jumps).
 */
export function SpringSwitch({
  checked,
  onChange,
  label,
  disabled = false,
  testId,
  className = '',
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: string;
  disabled?: boolean;
  testId?: string;
  className?: string;
}) {
  const prefersReduced = useReducedMotion() ?? false;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      data-testid={testId}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-1 disabled:opacity-50 ${
        checked
          ? 'bg-emerald-600 dark:bg-emerald-500'
          : 'bg-stone-300 dark:bg-stone-700'
      } ${className}`}
    >
      <motion.span
        layout
        transition={
          prefersReduced
            ? { duration: MOTION_DURATION.reducedFade }
            : MOTION_SPRING.toggle
        }
        className={`block h-5 w-5 rounded-full bg-white shadow-sm ${
          checked ? 'ml-auto' : 'mr-auto'
        }`}
      />
    </button>
  );
}

/**
 * Shared-element spring highlight for segmented controls, nav items, and bottom tabs.
 */
export function SharedTabIndicator({
  layoutId,
  className = 'absolute inset-0 rounded-lg bg-white dark:bg-stone-800 shadow-xs border border-stone-200/80 dark:border-stone-700',
}: {
  layoutId: string;
  className?: string;
}) {
  const prefersReduced = useReducedMotion() ?? false;
  return (
    <motion.span
      layoutId={prefersReduced ? undefined : layoutId}
      transition={
        prefersReduced
          ? { duration: MOTION_DURATION.reducedFade, ease: MOTION_EASE_OUT }
          : MOTION_SPRING.toggle
      }
      aria-hidden="true"
      className={className}
    />
  );
}

/**
 * Staggered + layout-animated list item (35ms stagger, smooth layout shift, fast exit).
 */
export function StaggerItem({
  index,
  children,
  className = '',
  layout = true,
  layoutId,
  testId,
}: {
  index: number;
  children: React.ReactNode;
  className?: string;
  layout?: boolean | 'position';
  layoutId?: string;
  testId?: string;
}) {
  const prefersReduced = useReducedMotion() ?? false;
  const variants = resolveMotionVariant('listItem', prefersReduced);
  const delay = prefersReduced ? 0 : computeStaggerDelaySec(index);

  return (
    <motion.div
      layout={prefersReduced ? false : layout}
      layoutId={prefersReduced ? undefined : layoutId}
      data-testid={testId}
      initial={variants.initial}
      animate={variants.animate}
      exit={{
        ...variants.exit,
        transition: {
          duration: prefersReduced ? MOTION_DURATION.reducedFade : MOTION_DURATION.fastExit,
          ease: MOTION_EASE_EXIT,
        },
      }}
      transition={{
        duration: prefersReduced ? MOTION_DURATION.reducedFade : MOTION_DURATION.enter,
        delay,
        ease: MOTION_EASE_OUT,
        layout: MOTION_SPRING.layout,
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * Draggable physics spring bottom sheet (on mobile) / crisp modal (on desktop),
 * with faster exit animation than enter and reduced-motion fade fallback.
 */
export function SpringSheetOverlay({
  open,
  onClose,
  dismissOnBackdrop = true,
  allowSwipeDown = true,
  layoutId,
  testId,
  ariaLabelledBy,
  maxWidthClass = 'sm:max-w-md',
  children,
}: {
  open: boolean;
  onClose: () => void;
  dismissOnBackdrop?: boolean;
  allowSwipeDown?: boolean;
  layoutId?: string;
  testId?: string;
  ariaLabelledBy?: string;
  maxWidthClass?: string;
  children: React.ReactNode;
}) {
  const prefersReduced = useReducedMotion() ?? false;
  const sheetVariant = resolveMotionVariant('sheet', prefersReduced);

  const handleDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.y > 90 || info.velocity.y > 500) {
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="spring-sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby={ariaLabelledBy}
          data-testid={testId}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{
            duration: prefersReduced ? MOTION_DURATION.reducedFade : MOTION_DURATION.micro,
            ease: MOTION_EASE_OUT,
          }}
          className="fixed inset-0 z-[92] bg-stone-950/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4 overscroll-contain"
          onClick={(e) => {
            if (dismissOnBackdrop && e.target === e.currentTarget) {
              onClose();
            }
          }}
        >
          <motion.div
            layoutId={prefersReduced ? undefined : layoutId}
            initial={sheetVariant.initial}
            animate={sheetVariant.animate}
            exit={{
              ...sheetVariant.exit,
              transition: {
                duration: prefersReduced ? MOTION_DURATION.reducedFade : MOTION_DURATION.exit,
                ease: MOTION_EASE_EXIT,
              },
            }}
            transition={
              prefersReduced
                ? { duration: MOTION_DURATION.reducedFade, ease: MOTION_EASE_OUT }
                : MOTION_SPRING.sheet
            }
            drag={allowSwipeDown && !prefersReduced ? 'y' : false}
            dragConstraints={{ top: 0, bottom: 260 }}
            dragElastic={{ top: 0.04, bottom: 0.35 }}
            onDragEnd={handleDragEnd}
            className={`w-full ${maxWidthClass} bg-white dark:bg-[#1C1917] border-t sm:border border-stone-200 dark:border-stone-800 rounded-t-2xl sm:rounded-xl shadow-2xl overflow-hidden max-h-[90dvh] flex flex-col`}
          >
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
