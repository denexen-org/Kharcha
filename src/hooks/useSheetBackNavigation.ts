import { useEffect, useRef } from 'react';

let nextSheetToken = 1;

/**
 * Integrates modal sheets with the Android system back button (and browser Back).
 * While a sheet is open, pressing Back closes the sheet instead of exiting the PWA.
 */
export function useSheetBackNavigation(open: boolean, onClose: () => void): void {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open || typeof window === 'undefined' || !window.history?.pushState) {
      return;
    }

    const token = `kharcha-sheet-${nextSheetToken++}`;
    let closedByPopState = false;

    try {
      const currentState =
        window.history.state && typeof window.history.state === 'object'
          ? window.history.state
          : {};
      window.history.pushState({ ...currentState, __kharchaSheetToken: token }, '');
    } catch {
      return;
    }

    const handlePopState = () => {
      closedByPopState = true;
      onCloseRef.current();
    };

    window.addEventListener('popstate', handlePopState);

    return () => {
      window.removeEventListener('popstate', handlePopState);
      if (!closedByPopState) {
        const state = window.history.state as { __kharchaSheetToken?: string } | null;
        if (state?.__kharchaSheetToken === token) {
          window.history.back();
        }
      }
    };
  }, [open]);
}
