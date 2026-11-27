import { auth } from './client';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    isSignedIn: boolean;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    providerIds: string[];
  };
}

export function createFirestoreErrorInfo(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  return {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      isSignedIn: Boolean(auth.currentUser),
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      providerIds:
        auth.currentUser?.providerData?.map((provider) => provider.providerId) || [],
    },
    operationType,
    path,
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo = createFirestoreErrorInfo(error, operationType, path);
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function getErrorCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error && typeof error.code === 'string') {
    return error.code;
  }
  return '';
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error ?? '');
}

export function getFriendlyAuthError(error: unknown): string {
  const code = getErrorCode(error);
  const message = getErrorMessage(error).toLowerCase();

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Sign-in was cancelled. Tap Continue with Google whenever you are ready.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Your browser blocked the Google sign-in popup. Allow popups for this page and try again.';
  }
  if (code === 'auth/network-request-failed' || message.includes('network')) {
    return 'No internet connection. Check your connection and try signing in again.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'This domain is not authorized for Google sign-in yet. Check your Firebase Auth settings.';
  }
  return 'Could not sign in with Google right now. Please try again.';
}

export function getFriendlyFirestoreMessage(error: unknown): string {
  const code = getErrorCode(error);
  const message = getErrorMessage(error).toLowerCase();

  if (
    code === 'permission-denied' ||
    message.includes('missing or insufficient permissions') ||
    message.includes('permission-denied')
  ) {
    return 'Permission denied. Make sure you are signed in with the authorized Google account.';
  }
  if (
    code === 'unavailable' ||
    message.includes('offline') ||
    message.includes('network') ||
    message.includes('failed to fetch')
  ) {
    return 'No internet connection. Your change is waiting — tap Retry when back online.';
  }
  if (message.includes('quota exceeded')) {
    return 'Daily free Firestore quota was reached. It resets tomorrow.';
  }
  return 'Could not sync right now. Tap Retry to try again.';
}
