import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Check, Loader2, AlertCircle } from 'lucide-react';
import { classifyResponseLatency, type ProcessStage } from '../../lib/ui/system-status';
import {
  MOTION_DURATION,
  MOTION_EASE_EXIT,
  MOTION_EASE_OUT,
  MOTION_SPRING,
} from '../../lib/ui/motion-system';

export interface ActionButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  loading?: boolean;
  /** Optional transient success state for seamless button morph: idle -> loading -> success */
  success?: boolean;
  loadingText?: string;
  successText?: string;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  icon?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Tactile, double-tap-safe morphing action button adhering to Jakob Nielsen's
 * 0.1s / 1s / 10s Visibility of System Status thresholds across all 25 UMKM pages
 * and Master Admin. Morphs cleanly across idle -> loading -> success states.
 */
export function ActionButton({
  loading = false,
  success = false,
  loadingText = 'Memproses...',
  successText = 'Berhasil',
  variant = 'primary',
  size = 'md',
  icon,
  disabled,
  className = '',
  children,
  ...rest
}: ActionButtonProps) {
  const [elapsedMs, setElapsedMs] = useState(0);
  const prefersReduced = useReducedMotion() ?? false;

  useEffect(() => {
    if (!loading) {
      setElapsedMs(0);
      return;
    }
    const started = Date.now();
    const timer = window.setInterval(() => {
      setElapsedMs(Date.now() - started);
    }, 300);
    return () => window.clearInterval(timer);
  }, [loading]);

  const guidance = loading ? classifyResponseLatency(elapsedMs, loadingText) : null;
  const morphState: 'idle' | 'loading' | 'success' = loading
    ? 'loading'
    : success
      ? 'success'
      : 'idle';

  const variantClasses: Record<NonNullable<ActionButtonProps['variant']>, string> = {
    primary:
      'bg-emerald-600 hover:bg-emerald-700 text-white border border-transparent disabled:bg-stone-200 dark:disabled:bg-stone-800 disabled:text-stone-400 dark:disabled:text-stone-500',
    secondary:
      'bg-white dark:bg-[#1C1917] hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-800 dark:text-stone-100 border border-stone-200 dark:border-stone-700 disabled:opacity-50',
    danger:
      'bg-rose-600 hover:bg-rose-700 text-white border border-transparent disabled:opacity-50',
    ghost:
      'bg-transparent hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-200 border border-transparent disabled:opacity-50',
  };

  const sizeClasses: Record<NonNullable<ActionButtonProps['size']>, string> = {
    sm: 'min-h-[38px] px-3 py-1.5 text-xs',
    md: 'min-h-[44px] px-4 py-2.5 text-xs sm:text-sm',
    lg: 'min-h-[48px] px-5 py-3 text-sm',
  };

  const successOverride =
    morphState === 'success'
      ? 'bg-emerald-700 dark:bg-emerald-600 text-white border-transparent'
      : variantClasses[variant];

  return (
    <button
      type="button"
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      data-morph-state={morphState}
      className={`ka-press relative overflow-hidden inline-flex items-center justify-center gap-2 font-semibold rounded-lg transition-colors duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-1 disabled:cursor-not-allowed ${successOverride} ${sizeClasses[size]} ${className}`}
      {...rest}
    >
      <AnimatePresence mode="wait" initial={false}>
        {morphState === 'loading' ? (
          <motion.span
            key="morph-loading"
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
            animate={prefersReduced ? { opacity: 1 } : { opacity: 1, y: 0 }}
            exit={
              prefersReduced
                ? { opacity: 0 }
                : {
                    opacity: 0,
                    y: -6,
                    transition: { duration: MOTION_DURATION.fastExit, ease: MOTION_EASE_EXIT },
                  }
            }
            transition={{
              duration: prefersReduced ? MOTION_DURATION.reducedFade : MOTION_DURATION.micro,
              ease: MOTION_EASE_OUT,
            }}
            className="inline-flex items-center justify-center gap-2 min-w-0"
          >
            <Loader2 className="w-4 h-4 animate-spin shrink-0" strokeWidth={1.75} />
            <span className="truncate font-mono tabular-nums">
              {guidance?.showLongWaitWarning
                ? `Masih memproses (${guidance.elapsedSeconds} dtk)...`
                : guidance?.showProgressHint
                  ? `${loadingText} (${guidance.elapsedSeconds} dtk)`
                  : loadingText}
            </span>
          </motion.span>
        ) : morphState === 'success' ? (
          <motion.span
            key="morph-success"
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.9, y: 4 }}
            animate={prefersReduced ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
            exit={
              prefersReduced
                ? { opacity: 0 }
                : {
                    opacity: 0,
                    y: -4,
                    transition: { duration: MOTION_DURATION.fastExit, ease: MOTION_EASE_EXIT },
                  }
            }
            transition={
              prefersReduced ? { duration: MOTION_DURATION.reducedFade } : MOTION_SPRING.toggle
            }
            className="inline-flex items-center justify-center gap-1.5"
          >
            <Check className="w-4 h-4 shrink-0" strokeWidth={2.25} />
            <span>{successText}</span>
          </motion.span>
        ) : (
          <motion.span
            key="morph-idle"
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 4 }}
            animate={prefersReduced ? { opacity: 1 } : { opacity: 1, y: 0 }}
            exit={
              prefersReduced
                ? { opacity: 0 }
                : {
                    opacity: 0,
                    y: -4,
                    transition: { duration: MOTION_DURATION.fastExit, ease: MOTION_EASE_EXIT },
                  }
            }
            transition={{
              duration: prefersReduced ? MOTION_DURATION.reducedFade : MOTION_DURATION.micro,
              ease: MOTION_EASE_OUT,
            }}
            className="inline-flex items-center justify-center gap-2 min-w-0"
          >
            {icon}
            <span className="truncate">{children}</span>
          </motion.span>
        )}
      </AnimatePresence>
    </button>
  );
}

/**
 * Clean editorial multi-stage progress indicator (e.g., Diproses -> Disimpan -> Diterima)
 * with spring-animated step badges and crisp hairline borders.
 */
export function StatusStepper({
  stages,
  testId = 'status-stepper',
  className = '',
}: {
  stages: ProcessStage[];
  testId?: string;
  className?: string;
}) {
  const prefersReduced = useReducedMotion() ?? false;
  if (!stages.length) return null;

  return (
    <motion.ol
      layout={!prefersReduced}
      initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
      animate={prefersReduced ? { opacity: 1 } : { opacity: 1, y: 0 }}
      exit={
        prefersReduced
          ? { opacity: 0 }
          : {
              opacity: 0,
              y: -4,
              transition: { duration: MOTION_DURATION.fastExit, ease: MOTION_EASE_EXIT },
            }
      }
      transition={{ duration: MOTION_DURATION.enter, ease: MOTION_EASE_OUT }}
      data-testid={testId}
      aria-label="Tahapan proses sistem"
      className={`flex flex-wrap items-center gap-x-2 gap-y-2 px-3.5 py-2.5 rounded-xl bg-stone-50 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 ${className}`}
    >
      {stages.map((stage, idx) => {
        const isDone = stage.state === 'done';
        const isActive = stage.state === 'active';
        const isError = stage.state === 'error';

        return (
          <React.Fragment key={stage.id}>
            <li className="inline-flex items-center gap-1.5 text-xs">
              <motion.span
                layout={!prefersReduced}
                transition={
                  prefersReduced
                    ? { duration: MOTION_DURATION.reducedFade }
                    : MOTION_SPRING.toggle
                }
                className={`w-5 h-5 rounded-full inline-flex items-center justify-center text-[10px] font-mono font-bold tabular-nums shrink-0 transition-colors duration-200 ${
                  isDone
                    ? 'bg-emerald-600 text-white'
                    : isActive
                      ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 border border-emerald-400 dark:border-emerald-700'
                      : isError
                        ? 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-700'
                        : 'bg-stone-200/80 dark:bg-stone-800 text-stone-500 dark:text-stone-400'
                }`}
              >
                {isDone ? (
                  <Check className="w-3 h-3" strokeWidth={2.25} />
                ) : isActive ? (
                  <Loader2 className="w-3 h-3 animate-spin" strokeWidth={2} />
                ) : isError ? (
                  <AlertCircle className="w-3 h-3" strokeWidth={2} />
                ) : (
                  idx + 1
                )}
              </motion.span>
              <span
                className={`transition-colors duration-150 ${
                  isDone
                    ? 'font-medium text-emerald-800 dark:text-emerald-300'
                    : isActive
                      ? 'font-semibold text-stone-900 dark:text-stone-50'
                      : isError
                        ? 'font-semibold text-rose-700 dark:text-rose-400'
                        : 'text-stone-400 dark:text-stone-500'
                }`}
              >
                {stage.label}
              </span>
            </li>
            {idx < stages.length - 1 && (
              <span
                aria-hidden="true"
                className={`text-xs transition-colors duration-150 ${
                  isDone ? 'text-emerald-500' : 'text-stone-300 dark:text-stone-700'
                }`}
              >
                →
              </span>
            )}
          </React.Fragment>
        );
      })}
    </motion.ol>
  );
}
