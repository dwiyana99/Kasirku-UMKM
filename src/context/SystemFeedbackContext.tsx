import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Info,
  Loader2,
  MessageCircle,
  Printer,
  X,
} from 'lucide-react';
import { triggerHaptic } from '../lib/platform/haptics';
import {
  ActionDoubleTapGuard,
  buildShareableProofText,
  buildWhatsappProofUrl,
  classifyResponseLatency,
  formatIndonesianTimestamp,
  markAllStagesDone,
  setActiveProcessStage,
  type ActionProofPayload,
  type ProcessStage,
} from '../lib/ui/system-status';
import {
  MOTION_DURATION,
  MOTION_EASE_EXIT,
  MOTION_EASE_OUT,
  MOTION_SPRING,
  resolveMotionVariant,
} from '../lib/ui/motion-system';
import { RollingNumber, SpringSheetOverlay } from '../components/ui/MotionPrimitives';

export type ToastVariant = 'success' | 'info' | 'warning' | 'error' | 'loading';

export interface SystemToast {
  id: string;
  variant: ToastVariant;
  title: string;
  detail?: string;
  durationMs?: number;
  proof?: ActionProofPayload;
}

export interface ActiveTaskState {
  id: string;
  label: string;
  startedAtMs: number;
  stages?: ProcessStage[];
}

export interface StartTaskHandle {
  id: string;
  updateLabel: (label: string) => void;
  setStage: (activeStageId: string, errorStageId?: string) => void;
  succeed: (opts: {
    title: string;
    detail?: string;
    proof?: ActionProofPayload;
    openProofModal?: boolean;
  }) => void;
  fail: (title: string, detail?: string) => void;
  dismiss: () => void;
}

interface SystemFeedbackContextValue {
  isBusy: boolean;
  activeTasks: ActiveTaskState[];
  notify: (toast: Omit<SystemToast, 'id'>) => string;
  dismissToast: (id: string) => void;
  startTask: (label: string, stages?: ProcessStage[]) => StartTaskHandle;
  showProof: (proof: ActionProofPayload, businessName?: string) => void;
  closeProof: () => void;
  acquireActionLock: (key: string) => boolean;
  releaseActionLock: (key: string, cooldownMs?: number) => void;
  isActionLocked: (key: string) => boolean;
  runProtectedAction: <T>(
    lockKey: string,
    fn: () => Promise<T> | T,
    options?: {
      cooldownMs?: number;
      busyLabel?: string;
      stages?: ProcessStage[];
    }
  ) => Promise<{ skipped: boolean; result?: T }>;
}

const SystemFeedbackContext = createContext<SystemFeedbackContextValue | null>(null);

const NOOP_HANDLE: StartTaskHandle = {
  id: 'noop',
  updateLabel: () => {},
  setStage: () => {},
  succeed: () => {},
  fail: () => {},
  dismiss: () => {},
};

const FALLBACK_CONTEXT: SystemFeedbackContextValue = {
  isBusy: false,
  activeTasks: [],
  notify: () => 'noop',
  dismissToast: () => {},
  startTask: () => NOOP_HANDLE,
  showProof: () => {},
  closeProof: () => {},
  acquireActionLock: () => true,
  releaseActionLock: () => {},
  isActionLocked: () => false,
  runProtectedAction: async (_key, fn) => ({ skipped: false, result: await fn() }),
};

export function useSystemFeedback(): SystemFeedbackContextValue {
  return useContext(SystemFeedbackContext) ?? FALLBACK_CONTEXT;
}

export function SystemFeedbackProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<SystemToast[]>([]);
  const [activeTasks, setActiveTasks] = useState<ActiveTaskState[]>([]);
  const [nowTickMs, setNowTickMs] = useState<number>(() => Date.now());
  const [proofState, setProofState] = useState<{
    proof: ActionProofPayload;
    businessName?: string;
  } | null>(null);
  const [proofCopied, setProofCopied] = useState(false);
  const prefersReduced = useReducedMotion() ?? false;
  const toastVariant = resolveMotionVariant('toast', prefersReduced);

  const guardRef = useRef<ActionDoubleTapGuard>(new ActionDoubleTapGuard());
  const timersRef = useRef<Map<string, number>>(new Map());

  // Tick elapsed timer smoothly while any task is running (for Nielsen 1s & 10s indicators)
  useEffect(() => {
    if (activeTasks.length === 0) return;
    setNowTickMs(Date.now());
    const id = window.setInterval(() => {
      setNowTickMs(Date.now());
    }, 300);
    return () => window.clearInterval(id);
  }, [activeTasks.length]);

  useEffect(() => {
    return () => {
      timersRef.current.forEach((timerId) => window.clearTimeout(timerId));
      timersRef.current.clear();
    };
  }, []);

  const dismissToast = useCallback((id: string) => {
    const existing = timersRef.current.get(id);
    if (existing) {
      window.clearTimeout(existing);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (toast: Omit<SystemToast, 'id'>): string => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const durationMs =
        toast.durationMs ??
        (toast.variant === 'error' ? 5500 : toast.variant === 'loading' ? 0 : 3800);

      setToasts((prev) => [...prev.slice(-2), { ...toast, id }]);

      if (toast.variant === 'success') {
        triggerHaptic('success');
      } else if (toast.variant === 'error') {
        triggerHaptic('warning');
      }

      if (durationMs > 0) {
        const timerId = window.setTimeout(() => {
          dismissToast(id);
        }, durationMs);
        timersRef.current.set(id, timerId);
      }

      return id;
    },
    [dismissToast]
  );

  const showProof = useCallback((proof: ActionProofPayload, businessName?: string) => {
    setProofCopied(false);
    setProofState({ proof, businessName });
    triggerHaptic('success');
  }, []);

  const closeProof = useCallback(() => {
    setProofState(null);
    setProofCopied(false);
  }, []);

  const startTask = useCallback(
    (label: string, stages?: ProcessStage[]): StartTaskHandle => {
      const id = `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const startedAtMs = Date.now();
      setActiveTasks((prev) => [...prev, { id, label, startedAtMs, stages }]);

      const removeTask = () => {
        setActiveTasks((prev) => prev.filter((t) => t.id !== id));
      };

      return {
        id,
        updateLabel: (nextLabel: string) => {
          setActiveTasks((prev) =>
            prev.map((t) => (t.id === id ? { ...t, label: nextLabel } : t))
          );
        },
        setStage: (activeStageId: string, errorStageId?: string) => {
          setActiveTasks((prev) =>
            prev.map((t) =>
              t.id === id && t.stages
                ? { ...t, stages: setActiveProcessStage(t.stages, activeStageId, errorStageId) }
                : t
            )
          );
        },
        succeed: ({ title, detail, proof, openProofModal }) => {
          removeTask();
          const finalProof = proof
            ? {
                ...proof,
                stages: proof.stages ? markAllStagesDone(proof.stages) : undefined,
              }
            : undefined;
          notify({
            variant: 'success',
            title,
            detail,
            proof: finalProof,
          });
          if (finalProof && openProofModal) {
            showProof(finalProof);
          }
        },
        fail: (title: string, detail?: string) => {
          removeTask();
          notify({
            variant: 'error',
            title,
            detail,
          });
        },
        dismiss: removeTask,
      };
    },
    [notify, showProof]
  );

  const acquireActionLock = useCallback((key: string) => {
    return guardRef.current.acquire(key);
  }, []);

  const releaseActionLock = useCallback((key: string, cooldownMs = 650) => {
    guardRef.current.release(key, cooldownMs);
  }, []);

  const isActionLocked = useCallback((key: string) => {
    return guardRef.current.isLocked(key);
  }, []);

  const runProtectedAction = useCallback(
    async <T,>(
      lockKey: string,
      fn: () => Promise<T> | T,
      options?: {
        cooldownMs?: number;
        busyLabel?: string;
        stages?: ProcessStage[];
      }
    ): Promise<{ skipped: boolean; result?: T }> => {
      if (!guardRef.current.acquire(lockKey)) {
        return { skipped: true };
      }
      const task = options?.busyLabel ? startTask(options.busyLabel, options.stages) : null;
      try {
        const result = await fn();
        task?.dismiss();
        return { skipped: false, result };
      } catch (err) {
        task?.dismiss();
        throw err;
      } finally {
        guardRef.current.release(lockKey, options?.cooldownMs ?? 650);
      }
    },
    [startTask]
  );

  const value = useMemo<SystemFeedbackContextValue>(
    () => ({
      isBusy: activeTasks.length > 0,
      activeTasks,
      notify,
      dismissToast,
      startTask,
      showProof,
      closeProof,
      acquireActionLock,
      releaseActionLock,
      isActionLocked,
      runProtectedAction,
    }),
    [
      activeTasks,
      notify,
      dismissToast,
      startTask,
      showProof,
      closeProof,
      acquireActionLock,
      releaseActionLock,
      isActionLocked,
      runProtectedAction,
    ]
  );

  const primaryTask = activeTasks[activeTasks.length - 1] ?? null;
  const primaryGuidance = primaryTask
    ? classifyResponseLatency(nowTickMs - primaryTask.startedAtMs, primaryTask.label)
    : null;

  const proofShareText = useMemo(() => {
    if (!proofState) return '';
    return buildShareableProofText(proofState.proof, proofState.businessName);
  }, [proofState]);

  const handleCopyProof = async () => {
    if (!proofShareText) return;
    try {
      await navigator.clipboard.writeText(proofShareText);
      setProofCopied(true);
      triggerHaptic('light');
      window.setTimeout(() => setProofCopied(false), 2400);
    } catch {
      notify({
        variant: 'info',
        title: 'Salin manual tersedia',
        detail: 'Perangkat membatasi salin otomatis. Gunakan tombol Bagikan WhatsApp.',
      });
    }
  };

  // Close proof modal on Escape
  useEffect(() => {
    if (!proofState) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeProof();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [proofState, closeProof]);

  return (
    <SystemFeedbackContext.Provider value={value}>
      {/* 1. Instant 0ms Top Hairline Activity Bar (Visible across all 25 UMKM + Master Admin) */}
      {activeTasks.length > 0 && (
        <div
          data-testid="system-top-progress"
          role="progressbar"
          aria-label={primaryTask?.label || 'Memproses'}
          className="fixed top-0 inset-x-0 z-[95] h-[3px] bg-emerald-100 dark:bg-emerald-950 overflow-hidden pointer-events-none"
        >
          <div className="h-full w-2/5 bg-emerald-600 dark:bg-emerald-400 animate-[kaProgressSlide_1.1s_ease-in-out_infinite]" />
        </div>
      )}

      {children}

      {/* 2. Floating Live Progress Banner (Appears when staged progress is active or latency > 1s) */}
      <AnimatePresence>
        {primaryTask &&
          primaryGuidance &&
          (primaryTask.stages?.length || primaryGuidance.showProgressHint) && (
            <motion.div
              key="system-live-progress-banner"
              data-testid="system-live-progress-banner"
              role="status"
              aria-live="polite"
              initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -12, scale: 0.97 }}
              animate={prefersReduced ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
              exit={
                prefersReduced
                  ? { opacity: 0 }
                  : {
                      opacity: 0,
                      y: -8,
                      scale: 0.98,
                      transition: { duration: MOTION_DURATION.fastExit, ease: MOTION_EASE_EXIT },
                    }
              }
              transition={{ duration: MOTION_DURATION.enter, ease: MOTION_EASE_OUT }}
              className="fixed top-3 left-1/2 -translate-x-1/2 z-[88] w-[calc(100%-24px)] max-w-md bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-700 rounded-xl shadow-lg px-4 py-3 space-y-2.5"
            >
              <div className="flex items-center gap-2.5">
                <Loader2
                  className="w-4 h-4 text-emerald-600 dark:text-emerald-400 animate-spin shrink-0"
                  strokeWidth={1.75}
                />
                <p className="text-xs font-semibold text-stone-900 dark:text-stone-100 leading-snug">
                  {primaryGuidance.statusMessage}
                </p>
              </div>
              {primaryTask.stages && primaryTask.stages.length > 0 && (
                <ol className="flex items-center gap-1.5 text-[11px] font-medium">
                  {primaryTask.stages.map((st, idx) => (
                    <React.Fragment key={st.id}>
                      <li
                        className={`inline-flex items-center gap-1 truncate transition-colors duration-150 ${
                          st.state === 'done'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : st.state === 'active'
                              ? 'text-stone-900 dark:text-stone-50 font-semibold'
                              : st.state === 'error'
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-stone-400 dark:text-stone-500'
                        }`}
                      >
                        <span className="font-mono tabular-nums">
                          {st.state === 'done' ? '✓' : `${idx + 1}.`}
                        </span>
                        <span className="truncate">{st.label}</span>
                      </li>
                      {idx < primaryTask.stages!.length - 1 && (
                        <span className="text-stone-300 dark:text-stone-600 shrink-0" aria-hidden="true">
                          →
                        </span>
                      )}
                    </React.Fragment>
                  ))}
                </ol>
              )}
            </motion.div>
          )}
      </AnimatePresence>

      {/* 3. Global Toast Stack (Layout-animated stack with ease-out enter and faster exit) */}
      <div
        data-testid="system-toast-stack"
        role="status"
        aria-live="polite"
        className="fixed bottom-[76px] sm:bottom-5 left-3 right-3 sm:left-auto sm:right-5 z-[85] flex flex-col gap-2 sm:w-full sm:max-w-sm pointer-events-none"
      >
        <AnimatePresence mode="popLayout">
          {toasts.map((toast) => {
            const borderColor =
              toast.variant === 'success'
                ? 'border-emerald-200 dark:border-emerald-800/80'
                : toast.variant === 'error'
                  ? 'border-rose-200 dark:border-rose-800/80'
                  : toast.variant === 'warning'
                    ? 'border-amber-200 dark:border-amber-800/80'
                    : 'border-stone-200 dark:border-stone-700';

            return (
              <motion.div
                key={toast.id}
                layout={!prefersReduced}
                data-testid={`system-toast-${toast.variant}`}
                initial={toastVariant.initial}
                animate={toastVariant.animate}
                exit={{
                  ...toastVariant.exit,
                  transition: {
                    duration: prefersReduced ? MOTION_DURATION.reducedFade : MOTION_DURATION.fastExit,
                    ease: MOTION_EASE_EXIT,
                  },
                }}
                transition={{
                  duration: prefersReduced ? MOTION_DURATION.reducedFade : MOTION_DURATION.enter,
                  ease: MOTION_EASE_OUT,
                  layout: MOTION_SPRING.layout,
                }}
                className={`pointer-events-auto bg-white dark:bg-[#1C1917] border ${borderColor} rounded-xl shadow-lg px-3.5 py-3 flex items-start gap-2.5`}
              >
                <div className="mt-0.5 shrink-0">
                  {toast.variant === 'success' && (
                    <CheckCircle2
                      className="w-4 h-4 text-emerald-600 dark:text-emerald-400"
                      strokeWidth={1.75}
                    />
                  )}
                  {toast.variant === 'error' && (
                    <AlertTriangle
                      className="w-4 h-4 text-rose-600 dark:text-rose-400"
                      strokeWidth={1.75}
                    />
                  )}
                  {toast.variant === 'warning' && (
                    <AlertTriangle
                      className="w-4 h-4 text-amber-600 dark:text-amber-400"
                      strokeWidth={1.75}
                    />
                  )}
                  {toast.variant === 'info' && (
                    <Info
                      className="w-4 h-4 text-stone-600 dark:text-stone-300"
                      strokeWidth={1.75}
                    />
                  )}
                  {toast.variant === 'loading' && (
                    <Loader2
                      className="w-4 h-4 text-emerald-600 dark:text-emerald-400 animate-spin"
                      strokeWidth={1.75}
                    />
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="text-xs font-semibold text-stone-900 dark:text-stone-50 leading-snug">
                    {toast.title}
                  </p>
                  {toast.detail && (
                    <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-relaxed">
                      {toast.detail}
                    </p>
                  )}
                  {toast.proof && (
                    <div className="pt-1.5">
                      <button
                        type="button"
                        data-testid="system-toast-open-proof-btn"
                        onClick={() => {
                          showProof(toast.proof!);
                          dismissToast(toast.id);
                        }}
                        className="ka-press inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                      >
                        <span>Lihat &amp; Bagikan Bukti →</span>
                      </button>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => dismissToast(toast.id)}
                  aria-label="Tutup notifikasi"
                  className="ka-press -mr-1 -mt-1 min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
                >
                  <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      {/* 4. Universal Action Proof / Shareable Receipt Draggable Spring Sheet */}
      <SpringSheetOverlay
        open={Boolean(proofState)}
        onClose={closeProof}
        testId="system-proof-modal"
        ariaLabelledBy="system-proof-modal-title"
        maxWidthClass="sm:max-w-md"
      >
        {proofState && (
          <>
            {/* Mobile Drag Handle */}
            <div className="flex justify-center pt-2.5 pb-1 sm:hidden cursor-grab active:cursor-grabbing">
              <div className="w-10 h-1 rounded-full bg-stone-300 dark:bg-stone-700" />
            </div>

            {/* Header */}
            <div className="px-5 pt-3 sm:pt-5 pb-4 border-b border-stone-100 dark:border-stone-800 flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/70 border border-emerald-200 dark:border-emerald-800/80 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-5 h-5" strokeWidth={1.75} />
                </div>
                <div className="min-w-0">
                  <h2
                    id="system-proof-modal-title"
                    className="text-base font-bold tracking-[-0.015em] text-stone-900 dark:text-stone-50 leading-snug"
                  >
                    {proofState.proof.title}
                  </h2>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                    {proofState.proof.subtitle || proofState.proof.statusLabel}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeProof}
                aria-label="Tutup layar bukti"
                className="ka-press min-h-[40px] min-w-[40px] -mr-1.5 -mt-1 inline-flex items-center justify-center rounded-lg text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800 shrink-0"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            {/* Body */}
            <div className="px-5 py-4 space-y-4 overflow-y-auto">
              {/* Completed Stage Trail (e.g., Diproses -> Dicatat -> Bukti Siap) */}
              {proofState.proof.stages && proofState.proof.stages.length > 0 && (
                <ol
                  data-testid="system-proof-stages"
                  className="flex flex-wrap items-center gap-x-2 gap-y-1.5 px-3 py-2.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/60 text-xs"
                >
                  {proofState.proof.stages.map((stage, idx) => (
                    <React.Fragment key={stage.id}>
                      <li className="inline-flex items-center gap-1 font-medium text-emerald-800 dark:text-emerald-300">
                        <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                        <span>{stage.label}</span>
                      </li>
                      {idx < proofState.proof.stages!.length - 1 && (
                        <span className="text-emerald-400 dark:text-emerald-700" aria-hidden="true">
                          →
                        </span>
                      )}
                    </React.Fragment>
                  ))}
                </ol>
              )}

              {/* Highlight Amount Box with Rolling Number */}
              {proofState.proof.amountValue && (
                <div className="px-4 py-3.5 rounded-xl bg-stone-50 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 flex items-center justify-between gap-3">
                  <span className="text-xs font-medium text-stone-500 dark:text-stone-400">
                    {proofState.proof.amountLabel || 'Total'}
                  </span>
                  <RollingNumber
                    formatted={proofState.proof.amountValue}
                    className="text-xl font-bold tracking-[-0.02em] text-stone-900 dark:text-stone-50"
                  />
                </div>
              )}

              {/* Metadata & Line Details */}
              <dl className="divide-y divide-stone-100 dark:divide-stone-800 text-xs border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden bg-white dark:bg-[#1C1917]">
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-stone-500 dark:text-stone-400">No. Referensi</dt>
                  <dd
                    data-testid="system-proof-ref-code"
                    className="font-mono font-semibold tabular-nums text-stone-900 dark:text-stone-100"
                  >
                    {proofState.proof.referenceCode}
                  </dd>
                </div>
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-stone-500 dark:text-stone-400">Waktu Tercatat</dt>
                  <dd className="font-mono tabular-nums text-stone-700 dark:text-stone-300">
                    {formatIndonesianTimestamp(proofState.proof.timestampIso)}
                  </dd>
                </div>
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-stone-500 dark:text-stone-400">Status Sistem</dt>
                  <dd className="font-semibold text-emerald-700 dark:text-emerald-400">
                    {proofState.proof.statusLabel}
                  </dd>
                </div>
                {proofState.proof.details.map((row, i) => (
                  <div
                    key={`${row.label}-${i}`}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                  >
                    <dt className="text-stone-500 dark:text-stone-400">{row.label}</dt>
                    <dd
                      className={`text-right font-medium ${
                        row.mono ? 'font-mono tabular-nums' : ''
                      } ${
                        row.highlight === 'emerald'
                          ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                          : row.highlight === 'rose'
                            ? 'text-rose-600 dark:text-rose-400 font-semibold'
                            : row.highlight === 'amber'
                              ? 'text-amber-700 dark:text-amber-400 font-semibold'
                              : 'text-stone-900 dark:text-stone-100'
                      }`}
                    >
                      {row.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>

            {/* Action Footer (Mobile Thumb-Zone >= 44px) */}
            <div className="px-5 py-4 bg-stone-50 dark:bg-stone-900/80 border-t border-stone-200 dark:border-stone-800 space-y-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <div className="grid grid-cols-2 gap-2">
                <a
                  href={buildWhatsappProofUrl(proofShareText, proofState.proof.whatsappPhone)}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="system-proof-share-wa-btn"
                  className="ka-press inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                >
                  <MessageCircle className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                  <span>Bagikan WA</span>
                </a>
                <button
                  type="button"
                  onClick={() => void handleCopyProof()}
                  data-testid="system-proof-copy-btn"
                  className={`ka-press relative overflow-hidden inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-semibold rounded-lg border transition-colors duration-150 ${
                    proofCopied
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                      : 'text-stone-800 dark:text-stone-100 bg-white dark:bg-stone-800 hover:bg-stone-100 dark:hover:bg-stone-700 border-stone-200 dark:border-stone-700'
                  }`}
                >
                  <AnimatePresence mode="wait" initial={false}>
                    {proofCopied ? (
                      <motion.span
                        key="copied"
                        initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 5 }}
                        animate={prefersReduced ? { opacity: 1 } : { opacity: 1, y: 0 }}
                        exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -5 }}
                        transition={{ duration: MOTION_DURATION.micro, ease: MOTION_EASE_OUT }}
                        className="inline-flex items-center gap-1.5"
                      >
                        <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" strokeWidth={2.25} />
                        <span>Tersalin</span>
                      </motion.span>
                    ) : (
                      <motion.span
                        key="copy"
                        initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 5 }}
                        animate={prefersReduced ? { opacity: 1 } : { opacity: 1, y: 0 }}
                        exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -5 }}
                        transition={{ duration: MOTION_DURATION.micro, ease: MOTION_EASE_OUT }}
                        className="inline-flex items-center gap-1.5"
                      >
                        <Copy className="w-4 h-4" strokeWidth={1.75} />
                        <span>Salin Bukti</span>
                      </motion.span>
                    )}
                  </AnimatePresence>
                </button>
              </div>
              <div className="flex items-center gap-2">
                {proofState.proof.onPrimaryAction && (
                  <button
                    type="button"
                    data-testid="system-proof-secondary-action-btn"
                    onClick={() => {
                      const action = proofState.proof.onPrimaryAction;
                      closeProof();
                      action?.();
                    }}
                    className="ka-press flex-1 inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-semibold text-stone-800 dark:text-stone-100 bg-white dark:bg-stone-800 hover:bg-stone-100 dark:hover:bg-stone-700 border border-stone-200 dark:border-stone-700 rounded-lg"
                  >
                    <Printer className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                    <span>{proofState.proof.primaryActionLabel || 'Cetak / Unduh Struk'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={closeProof}
                  data-testid="system-proof-done-btn"
                  className="ka-press flex-1 inline-flex items-center justify-center min-h-[44px] px-4 py-2 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-200/70 dark:hover:bg-stone-800 rounded-lg"
                >
                  Selesai
                </button>
              </div>
            </div>
          </>
        )}
      </SpringSheetOverlay>
    </SystemFeedbackContext.Provider>
  );
}
