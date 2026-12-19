import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
  User
} from 'firebase/auth';
import {
  initializeFirestore,
  getFirestore,
  enableNetwork,
  disableNetwork,
  doc,
  getDocFromServer,
  type Firestore
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

// Initialize Firebase App safely as a singleton
export const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

// Initialize Firestore with designated database ID and auto-detected long polling
// (timeoutSeconds: 15 prevents premature 10s backend timeouts behind proxies/mobile networks)
function createFirestoreInstance(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        experimentalAutoDetectLongPolling: true,
        experimentalLongPollingOptions: { timeoutSeconds: 15 },
        ignoreUndefinedProperties: true
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreInstance();

// Pause Firestore network streams when browser is offline so it doesn't stall for 10s retrying streams
if (typeof window !== 'undefined') {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    disableNetwork(db).catch(() => {});
  }
  window.addEventListener('offline', () => {
    disableNetwork(db).catch(() => {});
  });
  window.addEventListener('online', () => {
    enableNetwork(db).catch(() => {});
  });
}

// Initialize Firebase Auth
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Diagnostic connection check (deferred and skipped when offline)
export async function validateFirestoreConnection() {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return;
  }
  try {
    await getDocFromServer(doc(db, 'systemSettings', 'public'));
  } catch (error) {
    if (error instanceof Error && /offline|unavailable/i.test(error.message)) {
      import('../utils/systemTelemetry')
        .then(({ logSystemEvent }) => {
          logSystemEvent({
            level: 'warn',
            category: 'firestore',
            source: 'Firebase SDK',
            message: 'Firestore en modo offline al iniciar',
            detail: error.message
          });
        })
        .catch(() => {});
    }
  }
}

if (typeof window !== 'undefined') {
  setTimeout(() => {
    if (typeof navigator === 'undefined' || navigator.onLine) {
      void validateFirestoreConnection();
    }
  }, 1500);
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write'
}

export interface FirestoreErrorInfo {
  error: string;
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

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email
        })) || []
    },
    operationType,
    path
  };
  import('../utils/systemTelemetry')
    .then(({ logSystemEvent }) => {
      logSystemEvent({
        level: 'error',
        category: 'firestore',
        source: 'Firestore',
        message: `Fallo ${operationType.toUpperCase()} en ${path || 'colección'}`,
        detail: errInfo.error
      });
    })
    .catch(() => {});
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export interface FormattedAuthError {
  code: string;
  message: string;
  hint?: string;
  canTryRedirect: boolean;
}

export function isLikelyInAppBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /FBAN|FBAV|Instagram|WhatsApp|Line\/|TikTok|Snapchat|MicroMessenger|wv\)/i.test(ua);
}

export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia?.('(display-mode: standalone)')?.matches === true ||
    nav.standalone === true
  );
}

export function formatFirebaseAuthError(err: unknown): FormattedAuthError {
  const rawObj = err && typeof err === 'object' ? (err as { code?: unknown; message?: unknown }) : {};
  const code = typeof rawObj.code === 'string' ? rawObj.code : 'auth/unknown';
  const host = typeof window !== 'undefined' ? window.location.hostname : '';
  const inApp = isLikelyInAppBrowser();
  const standalone = isStandalonePwa();

  if (inApp) {
    return {
      code,
      message: 'Estás abriendo la app dentro del navegador interno de otra aplicación (como WhatsApp, Instagram o Facebook).',
      hint: 'Tocá los 3 puntos arriba y elegí "Abrir en Chrome" o "Abrir en Safari" para iniciar sesión con Google sin bloqueos.',
      canTryRedirect: false
    };
  }

  switch (code) {
    case 'auth/unauthorized-domain':
      return {
        code,
        message: `El dominio "${host || 'actual'}" no está autorizado todavía en Firebase para iniciar sesión con Google.`,
        hint: 'Agregá este dominio en Firebase Console → Authentication → Settings → Authorized domains.',
        canTryRedirect: false
      };
    case 'auth/popup-blocked':
      return {
        code,
        message: 'Tu celular bloqueó la ventana emergente de Google.',
        hint: 'Usá el botón de abajo para entrar de forma directa sin ventana emergente.',
        canTryRedirect: true
      };
    case 'auth/operation-not-supported-in-this-browser':
      return {
        code,
        message: 'Este navegador móvil no permite ventanas emergentes de Google.',
        hint: standalone
          ? 'Probá el acceso directo de abajo o abrí Vortex ID en Chrome/Safari.'
          : 'Probá el acceso directo de abajo para iniciar sesión con Google.',
        canTryRedirect: true
      };
    case 'auth/popup-closed-by-user':
      return {
        code,
        message: 'La ventana de Google se cerró antes de completar el ingreso.',
        hint: 'Si se cerró sola en tu celular, usá el botón "Entrar sin ventana emergente" de abajo.',
        canTryRedirect: true
      };
    case 'auth/cancelled-popup-request':
      return {
        code,
        message: 'Se canceló el intento anterior porque ya había otra ventana de Google abriéndose.',
        hint: 'Volvé a intentar o usá el acceso directo de abajo.',
        canTryRedirect: true
      };
    case 'auth/network-request-failed':
      return {
        code,
        message: 'No hubo conexión estable con Google.',
        hint: 'Revisá tu señal de datos o Wi-Fi y volvé a intentar.',
        canTryRedirect: false
      };
    case 'auth/web-storage-unsupported':
      return {
        code,
        message: 'Tu navegador tiene bloqueadas las cookies o el almacenamiento.',
        hint: 'Desactivá el modo incógnito o permití cookies para este sitio y reintentá.',
        canTryRedirect: false
      };
    default:
      return {
        code,
        message: 'No se pudo iniciar sesión con Google en este dispositivo.',
        hint: 'Probá con el acceso directo sin ventana emergente o abrí la app desde Chrome/Safari.',
        canTryRedirect: true
      };
  }
}

export async function loginWithGoogle(): Promise<User | null> {
  try {
    const cred = await signInWithPopup(auth, googleProvider);
    return cred.user;
  } catch (err: unknown) {
    console.error('Google Sign-in Error:', err);
    throw err;
  }
}

export async function loginWithGoogleRedirect(): Promise<void> {
  try {
    await signInWithRedirect(auth, googleProvider);
  } catch (err: unknown) {
    console.error('Google Redirect Sign-in Error:', err);
    throw err;
  }
}

export async function completeGoogleRedirectLogin(): Promise<User | null> {
  try {
    const res = await getRedirectResult(auth);
    return res?.user ?? null;
  } catch (err: unknown) {
    console.error('Google Redirect Result Error:', err);
    throw err;
  }
}

export async function logoutUser(): Promise<void> {
  try {
    await signOut(auth);
  } catch (err: unknown) {
    console.error('Sign-out Error:', err);
    throw err;
  }
}
