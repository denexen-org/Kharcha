import { initializeApp } from 'firebase/app';
import { GoogleAuthProvider, getAuth } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  persistentSingleTabManager,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

function resolveAuthDomain(): { authDomain: string; sameOrigin: boolean } {
  const flagEnabled = import.meta.env.VITE_USE_SAME_ORIGIN_AUTH === 'true';
  if (
    flagEnabled &&
    typeof window !== 'undefined' &&
    window.location.protocol === 'https:' &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1' &&
    window.location.hostname !== '0.0.0.0'
  ) {
    return { authDomain: window.location.host, sameOrigin: true };
  }
  return { authDomain: firebaseConfig.authDomain, sameOrigin: false };
}

const resolvedAuth = resolveAuthDomain();
export const isUsingSameOriginAuth = resolvedAuth.sameOrigin;

const app = initializeApp({
  ...firebaseConfig,
  authDomain: resolvedAuth.authDomain,
});

function createPersistentFirestore(): Firestore {
  const databaseId = firebaseConfig.firestoreDatabaseId;
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      databaseId
    );
  } catch {
    try {
      return initializeFirestore(
        app,
        {
          localCache: persistentLocalCache({
            tabManager: persistentSingleTabManager({}),
          }),
        },
        databaseId
      );
    } catch {
      return getFirestore(app, databaseId);
    }
  }
}

export const db = createPersistentFirestore();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

let connectionTested = false;

export async function testFirestoreConnection(): Promise<void> {
  if (connectionTested) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes('the client is offline') &&
      (typeof navigator === 'undefined' || navigator.onLine)
    ) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testFirestoreConnection();
