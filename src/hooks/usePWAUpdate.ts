import { useCallback, useEffect, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';

export interface PWAUpdateState {
  updateAvailable: boolean;
  applyUpdate: () => void;
  dismissUpdate: () => void;
}

export function usePWAUpdate(): PWAUpdateState {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const updateSWRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }

    let swRegistration: ServiceWorkerRegistration | undefined;
    let intervalId: number | undefined;

    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        setUpdateAvailable(true);
      },
      onRegisteredSW(_swUrl, registration) {
        swRegistration = registration;
        if (registration) {
          intervalId = window.setInterval(() => {
            if (navigator.onLine) {
              void registration.update().catch(() => undefined);
            }
          }, 60 * 60 * 1000);
        }
      },
      onRegisterError() {
        // Ignore service worker registration errors in unsupported contexts.
      },
    });

    updateSWRef.current = updateSW;

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && navigator.onLine && swRegistration) {
        void swRegistration.update().catch(() => undefined);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (intervalId !== undefined) {
        window.clearInterval(intervalId);
      }
    };
  }, []);

  const applyUpdate = useCallback(() => {
    if (updateSWRef.current) {
      void updateSWRef.current(true);
    } else if (typeof window !== 'undefined') {
      window.location.reload();
    }
  }, []);

  const dismissUpdate = useCallback(() => {
    setUpdateAvailable(false);
  }, []);

  return {
    updateAvailable,
    applyUpdate,
    dismissUpdate,
  };
}
