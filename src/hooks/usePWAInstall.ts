import { useEffect, useMemo, useState } from 'react';
import {
  isIosDeviceUserAgent,
  resolvePwaInstallStrategy,
  type PwaInstallStrategy,
} from '../lib/pwa/install-platform';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

let cachedBeforeInstallPrompt: BeforeInstallPromptEvent | null = null;

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    cachedBeforeInstallPrompt = event as BeforeInstallPromptEvent;
  });
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    () => cachedBeforeInstallPrompt
  );
  const [isInstalled, setIsInstalled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true
    );
  });
  const [userAgent, setUserAgent] = useState<string>(() =>
    typeof window !== 'undefined' ? window.navigator.userAgent : ''
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);
    setUserAgent(window.navigator.userAgent);

    if (cachedBeforeInstallPrompt) {
      setDeferredPrompt(cachedBeforeInstallPrompt);
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      cachedBeforeInstallPrompt = e as BeforeInstallPromptEvent;
      setDeferredPrompt(cachedBeforeInstallPrompt);
    };

    const handleAppInstalled = () => {
      cachedBeforeInstallPrompt = null;
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async () => {
    const promptEvent = deferredPrompt || cachedBeforeInstallPrompt;
    if (!promptEvent) return false;
    await promptEvent.prompt();
    const { outcome } = await promptEvent.userChoice;
    if (outcome === 'accepted') {
      cachedBeforeInstallPrompt = null;
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  const isIOS = useMemo(() => isIosDeviceUserAgent(userAgent), [userAgent]);
  const strategy: PwaInstallStrategy = useMemo(
    () =>
      resolvePwaInstallStrategy({
        userAgent,
        isStandalone: isInstalled,
        hasNativePrompt: Boolean(deferredPrompt),
      }),
    [deferredPrompt, isInstalled, userAgent]
  );

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    strategy,
    install,
  };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}
