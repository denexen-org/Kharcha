import { useEffect, useState } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { auth, googleProvider, isUsingSameOriginAuth } from '../firebase/client';
import { getFriendlyAuthError } from '../firebase/errors';
import { isIosStandaloneMode, readBrowserDetectEnv } from '../lib/pwaDetect';

const PENDING_REDIRECT_KEY = 'kharcha:pending-google-redirect';

function readPendingRedirectFlag(): boolean {
  try {
    return window.sessionStorage.getItem(PENDING_REDIRECT_KEY) === '1';
  } catch {
    return false;
  }
}

function writePendingRedirectFlag(pending: boolean): void {
  try {
    if (pending) {
      window.sessionStorage.setItem(PENDING_REDIRECT_KEY, '1');
    } else {
      window.sessionStorage.removeItem(PENDING_REDIRECT_KEY);
    }
  } catch {
    // Ignore storage quota or private mode restrictions.
  }
}

function getErrorCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error && typeof error.code === 'string') {
    return error.code;
  }
  return '';
}

export interface AuthState {
  user: User | null;
  loading: boolean;
  signingIn: boolean;
  authError: string | null;
  isIosStandalone: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithGoogleRedirect: () => Promise<void>;
  signOut: () => Promise<void>;
  clearAuthError: () => void;
}

export function useAuth(): AuthState {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isIosStandalone] = useState<boolean>(() =>
    isIosStandaloneMode(readBrowserDetectEnv())
  );

  useEffect(() => {
    let active = true;
    const hadPendingRedirect = readPendingRedirectFlag();
    let authStateReady = false;
    let redirectCheckReady = !hadPendingRedirect;

    const finishLoadingIfReady = () => {
      if (active && authStateReady && redirectCheckReady) {
        setLoading(false);
      }
    };

    // Always resolve any pending redirect sign-in on mount.
    void getRedirectResult(auth)
      .then((result) => {
        if (!active) return;
        if (result?.user) {
          writePendingRedirectFlag(false);
          setUser(result.user);
          setAuthError(null);
        } else if (hadPendingRedirect && !auth.currentUser) {
          writePendingRedirectFlag(false);
          setAuthError(
            isIosStandalone && !isUsingSameOriginAuth
              ? 'iPhone blocked the redirect sign-in back into the Home Screen app. Tap "Continue with Google" again (uses popup), or open kharcha-daily.vercel.app in Safari.'
              : 'Sign-in did not complete after returning to Kharcha. Please tap Continue with Google again.'
          );
        }
      })
      .catch((error) => {
        if (!active) return;
        writePendingRedirectFlag(false);
        setAuthError(getFriendlyAuthError(error, isIosStandalone));
      })
      .finally(() => {
        redirectCheckReady = true;
        finishLoadingIfReady();
      });

    const unsubscribe = onAuthStateChanged(
      auth,
      (nextUser) => {
        if (!active) return;
        setUser(nextUser);
        if (nextUser) {
          writePendingRedirectFlag(false);
          setAuthError(null);
        }
        authStateReady = true;
        finishLoadingIfReady();
      },
      (error) => {
        if (!active) return;
        setAuthError(getFriendlyAuthError(error, isIosStandalone));
        authStateReady = true;
        finishLoadingIfReady();
      }
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, [isIosStandalone]);

  const signInWithGoogleRedirect = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      writePendingRedirectFlag(true);
      await signInWithRedirect(auth, googleProvider);
    } catch (error) {
      writePendingRedirectFlag(false);
      setAuthError(getFriendlyAuthError(error, isIosStandalone));
      setSigningIn(false);
    }
  };

  const signInWithGoogle = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      // Keep signInWithPopup as the default across desktop, Android, and iOS 16.4+
      // standalone PWAs (popup avoids third-party cookie blocking when authDomain is
      // on firebaseapp.com). If same-origin auth is explicitly enabled on iOS
      // standalone, redirect works seamlessly inside the standalone container.
      if (isIosStandalone && isUsingSameOriginAuth) {
        writePendingRedirectFlag(true);
        await signInWithRedirect(auth, googleProvider);
        return;
      }

      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      const code = getErrorCode(error);
      if (
        isIosStandalone &&
        (code === 'auth/operation-not-supported-in-this-environment' ||
          code === 'auth/popup-blocked')
      ) {
        try {
          writePendingRedirectFlag(true);
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirectError) {
          writePendingRedirectFlag(false);
          setAuthError(getFriendlyAuthError(redirectError, true));
          return;
        }
      }
      setAuthError(getFriendlyAuthError(error, isIosStandalone));
    } finally {
      setSigningIn(false);
    }
  };

  const signOut = async () => {
    setAuthError(null);
    try {
      await firebaseSignOut(auth);
    } catch (error) {
      setAuthError(getFriendlyAuthError(error, isIosStandalone));
    }
  };

  return {
    user,
    loading,
    signingIn,
    authError,
    isIosStandalone,
    signInWithGoogle,
    signInWithGoogleRedirect,
    signOut,
    clearAuthError: () => setAuthError(null),
  };
}
