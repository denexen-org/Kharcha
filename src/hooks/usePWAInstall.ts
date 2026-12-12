import { useCallback, useEffect, useState } from 'react';
import {
  detectIosBrowserContext,
  getInstallPromptMode,
  isStandaloneDisplayMode,
  readBrowserDetectEnv,
  type InstallPromptMode,
  type IosBrowserContext,
} from '../lib/pwaDetect';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const IOS_HINT_DISMISSED_KEY = 'kharcha:ios-install-hint-dismissed:v1';

function readHintDismissed(): boolean {
  try {
    return window.localStorage.getItem(IOS_HINT_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(() =>
    isStandaloneDisplayMode(readBrowserDetectEnv())
  );
  const [iosContext, setIosContext] = useState<IosBrowserContext>(() =>
    detectIosBrowserContext(readBrowserDetectEnv())
  );
  const [hintDismissed, setHintDismissed] = useState<boolean>(() => readHintDismissed());

  useEffect(() => {
    const syncEnv = () => {
      const env = readBrowserDetectEnv();
      setIsInstalled(isStandaloneDisplayMode(env));
      setIosContext(detectIosBrowserContext(env));
    };

    syncEnv();

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    const standaloneMql =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(display-mode: standalone)')
        : null;

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    standaloneMql?.addEventListener?.('change', syncEnv);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      standaloneMql?.removeEventListener?.('change', syncEnv);
    };
  }, []);

  const install = useCallback(async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  }, [deferredPrompt]);

  const dismissHint = useCallback(() => {
    setHintDismissed(true);
    try {
      window.localStorage.setItem(IOS_HINT_DISMISSED_KEY, '1');
    } catch {
      // Ignore storage restrictions.
    }
  }, []);

  const isInstallable = Boolean(deferredPrompt) && !isInstalled;
  const isIOS = iosContext !== 'not-ios';
  const installPromptMode: InstallPromptMode = getInstallPromptMode({
    isInstalled,
    canNativeInstall: isInstallable,
    iosContext,
    hintDismissed,
  });

  return {
    isInstallable,
    isInstalled,
    isIOS,
    iosContext,
    installPromptMode,
    hintDismissed,
    dismissHint,
    install,
  };
}
