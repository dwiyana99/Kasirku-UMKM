import React, { useState } from 'react';
import { Check, Copy, Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { ViewportPortal, useBodyScrollLock } from './ui/ModalShell';
import { triggerHaptic } from '../lib/platform/haptics';

interface PWAInstallButtonProps {
  compact?: boolean;
  variant?: 'secondary' | 'primary' | 'subtle';
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  variant = 'secondary',
  className = '',
}) => {
  const { isInstalled, strategy, install } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  useBodyScrollLock(guideOpen);

  if (isInstalled || strategy.channel === 'INSTALLED') {
    return null;
  }

  const handleClick = async () => {
    triggerHaptic('light');
    if (strategy.canTriggerDirectPrompt) {
      setInstalling(true);
      try {
        const accepted = await install();
        if (!accepted) {
          // If dismissed or blocked, leave user unbothered (no nag)
          return;
        }
      } finally {
        setInstalling(false);
      }
      return;
    }
    setGuideOpen(true);
  };

  const handleCopyUrl = async () => {
    if (typeof window === 'undefined') return;
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopiedLink(true);
      triggerHaptic('light');
      window.setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      setCopiedLink(false);
    }
  };

  const variantClasses =
    variant === 'primary'
      ? 'bg-emerald-600 hover:bg-emerald-700 text-white border border-emerald-600'
      : variant === 'subtle'
      ? 'bg-transparent hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-200 border border-stone-200 dark:border-stone-700'
      : 'bg-white dark:bg-[#1C1917] hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-800 dark:text-stone-100 border border-stone-300 dark:border-stone-700';

  const sizeClasses = compact
    ? 'w-full min-h-[44px] px-3.5 py-2.5 text-xs'
    : 'min-h-[44px] px-4 py-2.5 text-sm';

  return (
    <>
      <button
        type="button"
        data-testid="pwa-download-app-btn"
        disabled={installing}
        onClick={() => void handleClick()}
        className={`ka-press inline-flex items-center justify-center gap-2 rounded-lg font-semibold whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-1 disabled:opacity-60 ${variantClasses} ${sizeClasses} ${className}`}
        aria-label="Download aplikasi KasirAkun ke layar utama"
      >
        <Download
          className={`shrink-0 ${compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} ${
            variant === 'primary' ? 'text-white' : 'text-emerald-700 dark:text-emerald-400'
          }`}
          strokeWidth={1.75}
        />
        <span>{installing ? 'Membuka Instalasi...' : strategy.buttonLabel}</span>
      </button>

      {guideOpen && (
        <ViewportPortal>
          <div
            className="ka-backdrop-enter fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-stone-950/55 backdrop-blur-[2px] p-0 sm:p-4 overscroll-contain"
            onClick={() => setGuideOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="pwa-install-guide-title"
              data-testid="pwa-install-guide-modal"
              onClick={(e) => e.stopPropagation()}
              className="ka-sheet-slide-up sm:ka-modal-enter w-full sm:max-w-md rounded-t-2xl sm:rounded-xl border-t sm:border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#1C1917] p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 shadow-xl"
            >
              {/* Mobile drag handle visual cue */}
              <div
                aria-hidden="true"
                className="sm:hidden w-10 h-1 rounded-full bg-stone-300 dark:bg-stone-700 mx-auto mb-4"
              />

              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center shrink-0">
                    {strategy.channel === 'IOS_SAFARI' ? (
                      <Share className="w-4 h-4 text-emerald-700 dark:text-emerald-400" strokeWidth={1.75} />
                    ) : (
                      <Smartphone className="w-4 h-4 text-emerald-700 dark:text-emerald-400" strokeWidth={1.75} />
                    )}
                  </div>
                  <div className="min-w-0">
                    <h3
                      id="pwa-install-guide-title"
                      className="text-base font-bold tracking-[-0.015em] text-stone-900 dark:text-stone-50"
                    >
                      {strategy.modalTitle}
                    </h3>
                    <p className="mt-1 text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                      {strategy.modalSubtitle}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setGuideOpen(false)}
                  aria-label="Tutup panduan pasang aplikasi"
                  className="ka-press min-h-[40px] min-w-[40px] -mt-1 -mr-1 inline-flex items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800 hover:text-stone-800 dark:hover:text-stone-100 shrink-0"
                >
                  <X className="h-4 w-4" strokeWidth={1.75} />
                </button>
              </div>

              <ol className="mt-5 space-y-3 border-t border-stone-200 dark:border-stone-800 pt-4">
                {strategy.steps.map((stepText, idx) => (
                  <li key={idx} className="flex items-start gap-3 text-sm text-stone-700 dark:text-stone-200 leading-relaxed">
                    <span className="font-mono text-xs font-semibold tabular-nums text-emerald-700 dark:text-emerald-400 w-5 shrink-0 pt-0.5">
                      0{idx + 1}.
                    </span>
                    <span>{stepText}</span>
                  </li>
                ))}
              </ol>

              <div className="mt-6 flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2.5">
                {strategy.showCopyLinkAction && (
                  <button
                    type="button"
                    data-testid="pwa-copy-link-btn"
                    onClick={() => void handleCopyUrl()}
                    className="ka-press flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 px-4 py-2.5 text-xs font-semibold text-stone-800 dark:text-stone-100"
                  >
                    {copiedLink ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" strokeWidth={2} />
                        <span>Link Tersalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-stone-500" strokeWidth={1.75} />
                        <span>Salin Link Aplikasi</span>
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setGuideOpen(false)}
                  className="ka-press flex-1 min-h-[44px] rounded-lg bg-emerald-600 hover:bg-emerald-700 px-4 py-2.5 text-xs font-semibold text-white"
                >
                  Mengerti
                </button>
              </div>
            </div>
          </div>
        </ViewportPortal>
      )}
    </>
  );
};
