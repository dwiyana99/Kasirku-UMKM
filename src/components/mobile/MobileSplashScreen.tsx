import React, { useEffect, useState } from 'react';
import { Store } from 'lucide-react';
import {
  getAppExperienceLabel,
  markMobileSplashShown,
} from '../../lib/platform/app-experience';

interface MobileSplashScreenProps {
  onComplete: () => void;
  durationMs?: number;
}

/**
 * Animated cold-start splash screen shown inside Android APK/AAB builds and
 * installed PWA standalone mode (plus `?platform=android` / `?platform=pwa`
 * previews). Matches the native splash background (#059669).
 */
export function MobileSplashScreen({ onComplete, durationMs = 1050 }: MobileSplashScreenProps) {
  const [phase, setPhase] = useState<'enter' | 'exit'>('enter');
  const experienceLabel = getAppExperienceLabel();

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      markMobileSplashShown();
      onComplete();
      return;
    }

    const exitTimer = window.setTimeout(() => {
      setPhase('exit');
    }, Math.max(450, durationMs - 240));

    const doneTimer = window.setTimeout(() => {
      markMobileSplashShown();
      onComplete();
    }, durationMs);

    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(doneTimer);
    };
  }, [durationMs, onComplete]);

  return (
    <div
      data-testid="mobile-splash-screen"
      role="status"
      aria-label="Memuat KasirAkun UMKM"
      className={`fixed inset-0 z-[120] flex flex-col items-center justify-between bg-[#059669] px-6 py-14 text-white transition-opacity duration-200 ${
        phase === 'exit' ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
    >
      <div className="h-6" aria-hidden="true" />

      <div
        className={`flex flex-col items-center text-center transition-transform duration-300 ease-out ${
          phase === 'exit' ? 'scale-105' : 'scale-100'
        }`}
      >
        <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-white/15 ring-1 ring-white/25 backdrop-blur-xs">
          <Store className="h-10 w-10 text-white" strokeWidth={1.75} />
        </div>
        <h1 className="mt-5 text-2xl font-bold tracking-[-0.03em] text-white">
          KasirAkun UMKM
        </h1>
        <p className="mt-1.5 text-sm font-medium text-emerald-50/90">
          Kasir, Stok &amp; Pembukuan Usaha
        </p>
      </div>

      <div className="flex flex-col items-center gap-3">
        <div className="h-1 w-24 overflow-hidden rounded-full bg-white/25">
          <div className="h-full w-full origin-left animate-[kaSplashProgress_900ms_ease-out_forwards] rounded-full bg-white" />
        </div>
        <span className="text-xs font-medium text-emerald-100">{experienceLabel}</span>
      </div>
    </div>
  );
}
