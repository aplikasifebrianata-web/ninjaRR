import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  doc,
  Firestore,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
} from 'firebase/firestore';

export const firebaseConfig = {
  apiKey: 'AIzaSyB0jp5HnIHJNAsOvqoTJVu1chzniFXF7w0',
  authDomain: 'ninjarr-521f9.firebaseapp.com',
  projectId: 'ninjarr-521f9',
  storageBucket: 'ninjarr-521f9.firebasestorage.app',
  messagingSenderId: '1074505178644',
  appId: '1:1074505178644:web:fa8d3c637fb26a372ed101',
  measurementId: 'G-HGJ43YTCMP',
};

const DB_ID_STORAGE_KEY = 'simris_firestore_database_id';

export const firebaseApp =
  getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

const firestoreInstances = new Map<string, Firestore>();

export function getStoredDatabaseId(): string {
  try {
    const saved = localStorage.getItem(DB_ID_STORAGE_KEY)?.trim();
    return saved || '(default)';
  } catch {
    return '(default)';
  }
}

export function setStoredDatabaseId(databaseId: string): string {
  const normalized = databaseId.trim() || '(default)';
  try {
    localStorage.setItem(DB_ID_STORAGE_KEY, normalized);
  } catch {
    // ignore storage errors
  }
  return normalized;
}

export function getFirestoreDb(databaseId?: string): Firestore {
  const targetId = (databaseId ?? getStoredDatabaseId()).trim() || '(default)';
  const existing = firestoreInstances.get(targetId);
  if (existing) return existing;

  let instance: Firestore;
  try {
    instance =
      targetId === '(default)'
        ? initializeFirestore(firebaseApp, {
            experimentalAutoDetectLongPolling: true,
          })
        : initializeFirestore(
            firebaseApp,
            { experimentalAutoDetectLongPolling: true },
            targetId
          );
  } catch {
    instance =
      targetId === '(default)'
        ? getFirestore(firebaseApp)
        : getFirestore(firebaseApp, targetId);
  }

  firestoreInstances.set(targetId, instance);
  return instance;
}

export const db = getFirestoreDb();
export const auth = getAuth(firebaseApp);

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
  code?: string;
  databaseId?: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function extractFirebaseErrorCode(error: unknown): string | undefined {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string' && code.trim()) return code.trim();
  }
  return undefined;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
  databaseId?: string
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    code: extractFirebaseErrorCode(error),
    databaseId: databaseId ?? getStoredDatabaseId(),
    operationType,
    path,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
  };
  throw new Error(JSON.stringify(errInfo));
}

export function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  timeoutMessage: string
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error(timeoutMessage));
    }, ms);
    promise
      .then((val) => {
        window.clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        window.clearTimeout(timer);
        reject(err);
      });
  });
}

export async function testFirestoreConnection(databaseId?: string): Promise<{
  ok: boolean;
  reason?: 'offline' | 'permission' | 'not-found' | 'timeout' | 'unknown';
  code?: string;
  message?: string;
}> {
  const targetDb = getFirestoreDb(databaseId);
  try {
    await withTimeout(
      getDocFromServer(doc(targetDb, 'simris_workspaces', 'dinsos-pppa-blora')),
      9000,
      'timeout: Server Cloud Firestore tidak merespons dalam 9 detik (database mungkin belum dibuat atau terblokir).'
    );
    return { ok: true };
  } catch (error) {
    const code = extractFirebaseErrorCode(error);
    const msg = error instanceof Error ? error.message : String(error);
    if (/timeout/i.test(msg)) {
      return { ok: false, reason: 'timeout', code: code ?? 'deadline-exceeded', message: msg };
    }
    if (
      code === 'permission-denied' ||
      /permission|insufficient|access_denied|403/i.test(msg)
    ) {
      return { ok: false, reason: 'permission', code: code ?? 'permission-denied', message: msg };
    }
    if (
      code === 'not-found' ||
      /does not exist|not found/i.test(msg)
    ) {
      return { ok: false, reason: 'not-found', code: code ?? 'not-found', message: msg };
    }
    if (
      code === 'unavailable' ||
      /the client is offline|unavailable|network/i.test(msg)
    ) {
      return { ok: false, reason: 'offline', code: code ?? 'unavailable', message: msg };
    }
    return { ok: false, reason: 'unknown', code, message: msg };
  }
}
