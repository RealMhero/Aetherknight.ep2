import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  inMemoryPersistence,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type Auth,
  type User,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore, initializeFirestore, type Firestore } from 'firebase/firestore';
import { get, getDatabase, ref } from 'firebase/database';
import { isSuperGmEmail, validateCharacterName } from '../shared/moderation';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
const databaseURL = (firebaseConfig as { databaseURL?: string }).databaseURL || '';
export const USE_REALTIME_DATABASE = Boolean(databaseURL && !firebaseConfig.firestoreDatabaseId);

function createFirestoreInstance(): Firestore {
  const dbId = firebaseConfig.firestoreDatabaseId;
  try {
    // Force long polling so writes skip WebChannel streaming probes that can
    // hang inside restricted iframes, mobile WebViews, or proxied networks.
    return initializeFirestore(
      app,
      {
        experimentalForceLongPolling: true,
      },
      dbId || undefined,
    );
  } catch {
    return dbId ? getFirestore(app, dbId) : getFirestore(app);
  }
}

export const db = createFirestoreInstance();
export const rtdb = databaseURL ? getDatabase(app, databaseURL) : null;

function createAuthInstance(): Auth {
  try {
    // Omit popupRedirectResolver at startup so @firebase/auth does not proactively
    // inject cross-origin apis.google.com/js/api.js scripts on page load, and
    // include inMemoryPersistence for restricted iframe environments.
    return initializeAuth(app, {
      persistence: [
        indexedDBLocalPersistence,
        browserLocalPersistence,
        browserSessionPersistence,
        inMemoryPersistence,
      ],
    });
  } catch {
    return getAuth(app);
  }
}

export const auth = createAuthInstance();
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export interface FirebaseAuthDomainStatus {
  checked: boolean;
  authorized: boolean;
  hostname: string;
  projectId: string;
}

export async function checkFirebaseAuthDomain(): Promise<FirebaseAuthDomainStatus> {
  const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
  const projectId = firebaseConfig.projectId || '';
  if (!hostname || hostname === 'localhost' || hostname === '127.0.0.1') {
    return { checked: true, authorized: true, hostname, projectId };
  }
  try {
    const res = await fetch(
      `https://www.googleapis.com/identitytoolkit/v3/relyingparty/getProjectConfig?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
    );
    if (!res.ok) {
      return { checked: false, authorized: true, hostname, projectId };
    }
    const data = (await res.json()) as { authorizedDomains?: string[] };
    const domains = Array.isArray(data.authorizedDomains) ? data.authorizedDomains : [];
    const authorized = domains.some(
      (d) => d.toLowerCase() === hostname.toLowerCase(),
    );
    return { checked: true, authorized, hostname, projectId };
  } catch {
    return { checked: false, authorized: true, hostname, projectId };
  }
}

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
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: Array<{
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }>;
  };
}

export class FirebasePermissionError extends Error {
  readonly code = 'firebase-permission-denied';
  constructor(message: string) {
    super(message);
    this.name = 'FirebasePermissionError';
  }
}

export function isFirebasePermissionError(error: unknown): boolean {
  if (error instanceof FirebasePermissionError) return true;
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code).toLowerCase()
      : '';
  if (code.includes('permission')) return true;
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error ?? '').toLowerCase();
  return msg.includes('permission denied') || msg.includes('permission_denied') || msg.includes('insufficient permissions');
}

export function isTransientFirestoreError(error: unknown): boolean {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code).toLowerCase()
      : '';
  if (
    code.includes('unavailable') ||
    code.includes('deadline-exceeded') ||
    code.includes('cancelled') ||
    code.includes('aborted') ||
    code.includes('network')
  ) {
    return true;
  }
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error ?? '').toLowerCase();
  return (
    msg.includes('unavailable') ||
    msg.includes('timed out') ||
    msg.includes('timeout') ||
    msg.includes('deadline') ||
    msg.includes('client is offline') ||
    msg.includes('offline') ||
    msg.includes('network') ||
    msg.includes('failed to fetch') ||
    msg.includes('transport errored')
  );
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const rawCode =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';
  const rawMessage = error instanceof Error ? error.message : String(error ?? '');
  const detailedError =
    rawCode && !rawMessage.toLowerCase().includes(rawCode.toLowerCase())
      ? `${rawCode}: ${rawMessage}`
      : rawMessage || rawCode || 'Unknown Firestore error';

  const errInfo: FirestoreErrorInfo = {
    error: detailedError,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  if (isFirebasePermissionError(error)) {
    throw new FirebasePermissionError(JSON.stringify(errInfo));
  }
  throw new Error(JSON.stringify(errInfo));
}

export function formatFirestoreSaveError(error: unknown, fallback: string): string {
  if (isFirebasePermissionError(error)) {
    return USE_REALTIME_DATABASE
      ? 'ไม่มีสิทธิ์บันทึกข้อมูลบน Realtime Database (กรุณาอัปเดตกฎ Rules ใน Firebase Console > Realtime Database > Rules)'
      : 'ไม่มีสิทธิ์บันทึกข้อมูลบน Firebase (กรุณาตรวจสอบการเข้าสู่ระบบและกฎ Firestore)';
  }
  const raw = error instanceof Error ? error.message : String(error ?? '');
  let inner = raw;
  try {
    const parsed = JSON.parse(raw) as { error?: unknown };
    if (typeof parsed?.error === 'string' && parsed.error) {
      inner = parsed.error;
    }
  } catch {
    // Use raw message if not JSON
  }
  const lower = inner.toLowerCase();
  if (lower.includes('permission') || lower.includes('insufficient')) {
    return USE_REALTIME_DATABASE
      ? 'ไม่มีสิทธิ์บันทึกข้อมูลบน Realtime Database (กรุณาอัปเดตกฎ Rules ใน Firebase Console > Realtime Database > Rules)'
      : 'ไม่มีสิทธิ์บันทึกข้อมูลบน Firebase (กรุณาตรวจสอบการเข้าสู่ระบบและกฎ Firestore)';
  }
  if (
    lower.includes('offline') ||
    lower.includes('unavailable') ||
    lower.includes('network') ||
    lower.includes('timed out') ||
    lower.includes('timeout') ||
    lower.includes('deadline')
  ) {
    return 'ไม่สามารถเชื่อมต่อ Firebase ได้ชั่วคราว กรุณาลองซิงค์อีกครั้ง';
  }
  return inner || fallback;
}

let connectionReachable: boolean | null = null;
let connectionProbeAt = 0;
let connectionProbePromise: Promise<boolean> | null = null;

function withProbeTimeout<T>(promise: Promise<T>, ms = 2500): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = globalThis.setTimeout(() => {
      reject(new Error('unavailable: probe timeout (client is offline)'));
    }, ms);
    promise.then(
      (val) => {
        globalThis.clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        globalThis.clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export async function testConnection(force = false): Promise<boolean> {
  const now = Date.now();
  if (!force && connectionReachable !== null && (connectionReachable || now - connectionProbeAt < 15000)) {
    return connectionReachable;
  }
  if (connectionProbePromise) return connectionProbePromise;

  connectionProbePromise = (async () => {
    try {
      if (USE_REALTIME_DATABASE && rtdb) {
        await withProbeTimeout(get(ref(rtdb, 'worldMaps/village_stamina_v1')), 5000);
      } else {
        await withProbeTimeout(getDocFromServer(doc(db, 'test', 'connection')), 5000);
      }
      connectionReachable = true;
      return true;
    } catch (err) {
      connectionReachable = false;
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      if (msg.includes('the client is offline')) {
        console.error('Please check your Firebase configuration.', msg);
      } else if (msg.includes('offline') || msg.includes('unavailable')) {
        console.warn('Firebase connection unavailable, continuing with local fallback:', msg);
      }
      return false;
    } finally {
      connectionProbeAt = Date.now();
      connectionProbePromise = null;
    }
  })();

  return connectionProbePromise;
}

export function formatFirebaseAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'ยกเลิกการเข้าสู่ระบบด้วย Google';
    case 'auth/popup-blocked':
      return 'เบราว์เซอร์บล็อกป๊อปอัป กรุณาอนุญาตป๊อปอัปแล้วลองอีกครั้ง';
    case 'auth/invalid-email':
      return 'รูปแบบอีเมลไม่ถูกต้อง';
    case 'auth/user-disabled':
      return 'บัญชีนี้ถูกระงับการใช้งาน';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'อีเมลหรือรหัสผ่านไม่ถูกต้อง หากยังไม่มีบัญชีกรุณากดสมัครสมาชิก';
    case 'auth/email-already-in-use':
      return 'อีเมลนี้ถูกใช้งานแล้ว กรุณาเข้าสู่ระบบแทน';
    case 'auth/weak-password':
      return 'รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร';
    case 'auth/operation-not-allowed':
    case 'auth/configuration-not-found':
      return 'ระบบอีเมล/รหัสผ่านยังไม่ถูกเปิดใช้งานใน Firebase Console (Authentication > Sign-in method > Email/Password) หรือใช้ปุ่มเข้าสู่ระบบ Google แทน';
    case 'auth/too-many-requests':
      return 'มีการลองเข้าสู่ระบบหลายครั้งเกินไป กรุณารอสักครู่แล้วลองใหม่';
    case 'auth/unauthorized-domain': {
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      return `โดเมนนี้ (${host}) ยังไม่ได้รับอนุญาตใน Firebase Authentication > Settings > Authorized domains`;
    }
    case 'auth/account-exists-with-different-credential':
      return 'อีเมลนี้เชื่อมต่อกับวิธีเข้าสู่ระบบอื่นไว้แล้ว กรุณาใช้วิธีเดิมในการเข้าสู่ระบบ';
    case 'auth/network-request-failed':
      return 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ยืนยันตัวตนได้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่';
    case 'auth/internal-error':
      return 'ไม่สามารถเปิดหน้าต่างเข้าสู่ระบบ Google ในเบราว์เซอร์/กรอบแสดงผลนี้ได้ กรุณาเข้าสู่ระบบด้วยอีเมลและรหัสผ่านหรือเปิดหน้าเว็บโดยตรง';
    default:
      return error instanceof Error ? error.message : 'ไม่สามารถเข้าสู่ระบบได้ในขณะนี้';
  }
}

function withGoogleScriptCors<T>(task: () => Promise<T>): Promise<T> {
  if (typeof document === 'undefined') {
    return task();
  }
  const origCreateElement = document.createElement.bind(document);
  document.createElement = ((tagName: string, options?: ElementCreationOptions) => {
    const el = origCreateElement(tagName, options);
    if (typeof tagName === 'string' && tagName.toLowerCase() === 'script') {
      const scriptEl = el as HTMLScriptElement;
      const origSetAttribute = scriptEl.setAttribute.bind(scriptEl);
      scriptEl.setAttribute = (name: string, value: string) => {
        if (name.toLowerCase() === 'src' && typeof value === 'string' && value.startsWith('https://apis.google.com/')) {
          scriptEl.crossOrigin = 'anonymous';
        }
        origSetAttribute(name, value);
      };
      const protoDesc = Object.getOwnPropertyDescriptor(HTMLScriptElement.prototype, 'src');
      if (protoDesc?.set && protoDesc?.get) {
        Object.defineProperty(scriptEl, 'src', {
          configurable: true,
          enumerable: true,
          get: () => protoDesc.get!.call(scriptEl),
          set: (val: string) => {
            if (typeof val === 'string' && val.startsWith('https://apis.google.com/')) {
              scriptEl.crossOrigin = 'anonymous';
            }
            protoDesc.set!.call(scriptEl, val);
          },
        });
      }
    }
    return el;
  }) as typeof document.createElement;

  return task().finally(() => {
    document.createElement = origCreateElement;
  });
}

export async function signInWithGoogle(): Promise<User> {
  return withGoogleScriptCors(async () => {
    const result = await signInWithPopup(auth, googleProvider, browserPopupRedirectResolver);
    return result.user;
  });
}

export async function signInWithEmail(email: string, password: string): Promise<User> {
  const cleanEmail = email.trim();
  const result = await signInWithEmailAndPassword(auth, cleanEmail, password);
  return result.user;
}

let pendingRegistration: { email: string; name: string } | null = null;

export function getPendingRegistrationName(clear = false, email?: string | null): string | null {
  if (!pendingRegistration) return null;
  if (email && pendingRegistration.email !== email.trim().toLowerCase()) {
    return null;
  }
  const val = pendingRegistration.name;
  if (clear) {
    pendingRegistration = null;
  }
  return val;
}

export function clearPendingRegistrationName(email?: string | null): void {
  if (!pendingRegistration) return;
  if (!email || pendingRegistration.email === email.trim().toLowerCase()) {
    pendingRegistration = null;
  }
}

export async function registerWithEmail(
  email: string,
  password: string,
  displayName: string,
): Promise<User> {
  const cleanEmail = email.trim();
  const allowGm = isSuperGmEmail(cleanEmail);
  const rawName = displayName.trim();
  if (rawName) {
    const check = validateCharacterName(rawName, { minLength: 2, maxLength: 32, allowGm });
    if (!check.ok) {
      throw new Error(check.reason);
    }
  }
  const emailLocal = cleanEmail.split('@')[0] || 'Knight';
  const fallbackSafe = validateCharacterName(emailLocal, { minLength: 2, maxLength: 24, allowGm }).ok
    ? emailLocal
    : 'Knight';
  const cleanName = rawName ? rawName.slice(0, 32) : fallbackSafe;
  if (rawName) {
    pendingRegistration = { email: cleanEmail.toLowerCase(), name: cleanName };
  }
  try {
    const result = await createUserWithEmailAndPassword(auth, cleanEmail, password);
    await updateProfile(result.user, { displayName: cleanName });
    void sendEmailVerification(result.user).catch(() => {});
    return result.user;
  } catch (err) {
    clearPendingRegistrationName(cleanEmail);
    throw err;
  }
}

export async function signOutAccount(): Promise<void> {
  pendingRegistration = null;
  await signOut(auth);
}
