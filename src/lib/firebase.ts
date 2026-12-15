import { initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  fetchSignInMethodsForEmail,
  getAdditionalUserInfo,
  getAuth,
  GoogleAuthProvider,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { clearUserScopedBrowserCache } from './browserCache';

const app = initializeApp(firebaseConfig);

function createOptimizedFirestore(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
          cacheSizeBytes: 40 * 1024 * 1024,
        }),
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createOptimizedFirestore();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Short-lived in-memory handoff so onAuthStateChanged never races ahead of updateProfile during sign-up
let pendingRegistration: { email: string; displayName: string; ts: number } | null = null;

export function setPendingRegistrationName(email: string, displayName: string): void {
  const cleanEmail = email.trim().toLowerCase();
  const cleanName = displayName.trim();
  if (!cleanEmail || !cleanName) return;
  pendingRegistration = { email: cleanEmail, displayName: cleanName, ts: Date.now() };
}

export function consumePendingRegistrationName(email: string): string {
  if (!pendingRegistration) return '';
  const cleanEmail = email.trim().toLowerCase();
  const fresh = Date.now() - pendingRegistration.ts < 60_000;
  const matched = fresh && pendingRegistration.email === cleanEmail;
  const name = matched ? pendingRegistration.displayName : '';
  if (matched || !fresh) {
    pendingRegistration = null;
  }
  return name;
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

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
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
    operationType,
    path,
  };
  console.error('Cloud sync error:', JSON.stringify(errInfo));
  throw new Error('Unable to sync your changes right now. Please try again.');
}

/**
 * Queries Firebase Auth for sign-in methods linked to an email address.
 * Note: When Firebase Email Enumeration Protection is enabled (default on newer projects),
 * Firebase intentionally returns `[]` for all emails. Only treat non-empty results as definitive.
 */
export async function checkEmailSignInMethods(email: string): Promise<string[]> {
  try {
    return await fetchSignInMethodsForEmail(auth, email.trim().toLowerCase());
  } catch {
    return [];
  }
}

export async function signInWithGoogle(): Promise<{ user: User; isNewUser: boolean }> {
  const result = await signInWithPopup(auth, googleProvider);
  const additional = getAdditionalUserInfo(result);
  return {
    user: result.user,
    isNewUser: Boolean(additional?.isNewUser),
  };
}

export async function registerWithEmailPassword(
  email: string,
  password: string,
  displayName: string
): Promise<User> {
  const cleanEmail = email.trim().toLowerCase();
  const trimmedName = displayName.trim();
  if (trimmedName) {
    setPendingRegistrationName(cleanEmail, trimmedName);
  }
  const credential = await createUserWithEmailAndPassword(auth, cleanEmail, password);
  if (trimmedName) {
    await updateProfile(credential.user, { displayName: trimmedName });
  }
  return credential.user;
}

export async function signInWithEmailPassword(email: string, password: string): Promise<User> {
  const credential = await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
  return credential.user;
}

export async function requestPasswordReset(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim().toLowerCase());
}

export async function updateAuthDisplayName(displayName: string): Promise<void> {
  const currentUser = auth.currentUser;
  const trimmed = displayName.trim();
  if (!currentUser || !trimmed) return;
  await updateProfile(currentUser, { displayName: trimmed });
}

export async function signOutUser(): Promise<void> {
  await clearUserScopedBrowserCache().catch(() => {});
  await signOut(auth);
}

export function userHasPasswordProvider(user: User | null): boolean {
  if (!user || !Array.isArray(user.providerData)) return false;
  return user.providerData.some((p) => p?.providerId === 'password');
}

export async function verifyCurrentLoginPassword(password: string): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.email) {
    throw new Error('Please sign in again before exporting a protected report.');
  }
  const credential = EmailAuthProvider.credential(currentUser.email, password);
  await reauthenticateWithCredential(currentUser, credential);
}

export function getFirebaseAuthErrorCode(error: unknown): string {
  return typeof error === 'object' && error !== null && 'code' in error
    ? String((error as { code?: unknown }).code)
    : '';
}

export function mapFirebaseAuthError(error: unknown): string {
  const code = getFirebaseAuthErrorCode(error);
  if (code) {
    console.error('[Valence Auth]', code, error);
  }
  const host = typeof window !== 'undefined' ? window.location.hostname : '';

  switch (code) {
    case 'auth/unauthorized-domain':
      return host === '127.0.0.1'
        ? 'Google Sign-In is not authorized for 127.0.0.1. Open http://localhost:3000 instead, or add 127.0.0.1 under Firebase Console → Authentication → Settings → Authorized domains.'
        : `Google Sign-In is not authorized for "${host || 'this domain'}". Add "${host || 'localhost'}" under Firebase Console (${firebaseConfig.projectId}) → Authentication → Settings → Authorized domains.`;
    case 'auth/operation-not-allowed':
      return 'This sign-in method is currently disabled in Firebase Console. Enable Email/Password or Google under Authentication → Sign-in method.';
    case 'auth/email-already-in-use':
      return 'An account with this email is already registered. Please sign in with your password or use Continue with Google.';
    case 'auth/account-exists-with-different-credential':
      return 'An account with this email already exists using another sign-in method. Try signing in with email/password or Google.';
    case 'auth/user-not-found':
      return 'No account was found with this email address. Please create an account first or use Continue with Google.';
    case 'auth/wrong-password':
      return 'Incorrect password. Please try again or use Forgot password to reset it.';
    case 'auth/invalid-credential':
      return 'Incorrect email or password, or this email is not registered with a password yet. Create an account if you are new, or use Continue with Google.';
    case 'auth/weak-password':
      return 'Password is too weak. Use at least 8 characters with letters and numbers.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment before trying again.';
    case 'auth/requires-recent-login':
      return 'For your security, please sign out and sign back in to confirm your identity.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before completing.';
    case 'auth/cancelled-popup-request':
      return 'A previous sign-in window was cancelled. Please click Continue with Google again.';
    case 'auth/popup-blocked':
      return 'Sign-in window was blocked by your browser. Please allow popups for this site and try again.';
    case 'auth/app-not-authorized':
    case 'auth/invalid-api-key':
      return 'Firebase authentication configuration is not authorized for this origin. Verify API key restrictions and Authorized domains in Google Cloud / Firebase Console.';
    case 'auth/internal-error':
      return 'Google Sign-In encountered an origin or browser popup error. Ensure you are on http://localhost:3000 with popups allowed and localhost listed in Firebase Authorized domains.';
    case 'auth/network-request-failed':
      return 'Network connection interrupted. Please check your connection and try again.';
    default:
      return 'Authentication could not be completed. Please try again.';
  }
}
