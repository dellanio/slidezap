/**
 * The signed-in presenter. Firebase is loaded on the first call to `startSession`, which only the
 * sign-in page and the panel make.
 */
import type { Auth, AuthCredential } from 'firebase/auth';
import {
  PUBLIC_FIREBASE_API_KEY,
  PUBLIC_FIREBASE_APP_ID,
  PUBLIC_FIREBASE_AUTH_DOMAIN,
  PUBLIC_FIREBASE_AUTH_EMULATOR,
  PUBLIC_FIREBASE_PROJECT_ID,
} from '$app/env/public';
import { authEmulatorOrigin } from '../config.ts';
import { authProblem, reportsResetFailure } from './problems.ts';

export interface SessionUser {
  uid: string;
  email: string;
  name: string | null;
  emailVerified: boolean;
}

/** A Google sign-in waiting for the presenter to prove the account is theirs. */
export type PendingLink = AuthCredential;

type Sdk = typeof import('./sdk.ts');

let user = $state.raw<SessionUser | null>(null);
let ready = $state(false);
let loading: Promise<{ sdk: Sdk; auth: Auth }> | null = null;

export const session = {
  get user(): SessionUser | null {
    return user;
  },
  /** False until Firebase has said whether somebody is signed in. */
  get ready(): boolean {
    return ready;
  },
};

function update(auth: Auth): void {
  const current = auth.currentUser;
  user = current
    ? {
        uid: current.uid,
        email: current.email ?? '',
        name: current.displayName,
        emailVerified: current.emailVerified,
      }
    : null;
  ready = true;
}

async function load(): Promise<{ sdk: Sdk; auth: Auth }> {
  const sdk = await import('./sdk.ts');
  const app = sdk.initializeApp({
    apiKey: PUBLIC_FIREBASE_API_KEY,
    authDomain: PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: PUBLIC_FIREBASE_PROJECT_ID,
    appId: PUBLIC_FIREBASE_APP_ID,
  });
  const auth = sdk.initializeAuth(app, {
    persistence: [sdk.indexedDBLocalPersistence, sdk.browserLocalPersistence],
  });
  const emulator = authEmulatorOrigin(PUBLIC_FIREBASE_PROJECT_ID, PUBLIC_FIREBASE_AUTH_EMULATOR);
  if (emulator) sdk.connectAuthEmulator(auth, emulator, { disableWarnings: true });
  await new Promise<void>((resolve) => {
    sdk.onIdTokenChanged(auth, () => {
      update(auth);
      resolve();
    });
  });
  return { sdk, auth };
}

export function startSession(): Promise<{ sdk: Sdk; auth: Auth }> {
  loading ??= load().catch((error: unknown) => {
    loading = null;
    throw error;
  });
  return loading;
}

/** A token good for the next call; the SDK renews it when it is about to expire. */
export async function idToken(force = false): Promise<string | null> {
  const { auth } = await startSession();
  return (await auth.currentUser?.getIdToken(force)) ?? null;
}

/** Google's credential is linked only after the account's own method has signed in. */
export async function signIn(email: string, password: string, link?: PendingLink): Promise<void> {
  const { sdk, auth } = await startSession();
  const { user: signedIn } = await sdk.signInWithEmailAndPassword(auth, email, password);
  if (link) await sdk.linkWithCredential(signedIn, link).catch(() => {});
}

async function sendVerification(locale: string): Promise<void> {
  const { sdk, auth } = await startSession();
  if (!auth.currentUser) return;
  auth.languageCode = locale;
  await sdk.sendEmailVerification(auth.currentUser);
}

/** True when the confirmation e-mail went out; the account exists either way. */
export async function signUp(
  name: string,
  email: string,
  password: string,
  locale: string,
): Promise<boolean> {
  const { sdk, auth } = await startSession();
  const { user: created } = await sdk.createUserWithEmailAndPassword(auth, email, password);
  await sdk.updateProfile(created, { displayName: name });
  // The token must be renewed to carry the name.
  await created.getIdToken(true);
  update(auth);
  try {
    await sendVerification(locale);
    return true;
  } catch {
    return false;
  }
}

export const resendVerification = sendVerification;

/** Asks Firebase again, and renews the token so that the server sees the confirmation. */
export async function refreshVerification(): Promise<boolean> {
  const { sdk, auth } = await startSession();
  if (!auth.currentUser) return false;
  await sdk.reload(auth.currentUser);
  await auth.currentUser.getIdToken(true);
  update(auth);
  return auth.currentUser.emailVerified;
}

export async function sendReset(email: string, locale: string): Promise<void> {
  const { sdk, auth } = await startSession();
  auth.languageCode = locale;
  try {
    await sdk.sendPasswordResetEmail(auth, email);
  } catch (error) {
    if (reportsResetFailure(authProblem(error))) throw error;
  }
}

/** Returns the credential to link when the e-mail already signs in another way. */
export async function signInWithGoogle(locale: string): Promise<PendingLink | null> {
  const { sdk, auth } = await startSession();
  auth.languageCode = locale;
  try {
    await sdk.signInWithPopup(auth, new sdk.GoogleAuthProvider(), sdk.browserPopupRedirectResolver);
    return null;
  } catch (error) {
    if (authProblem(error) !== 'otherMethod') throw error;
    const credential = sdk.GoogleAuthProvider.credentialFromError(
      error as Parameters<typeof sdk.GoogleAuthProvider.credentialFromError>[0],
    );
    if (!credential) throw error;
    return credential;
  }
}

export async function signOut(): Promise<void> {
  const { sdk, auth } = await startSession();
  await sdk.signOut(auth);
}

/** The ways this account signs in, to ask for the right proof. */
export async function signInMethods(): Promise<{ password: boolean; google: boolean }> {
  const { auth } = await startSession();
  const providers = auth.currentUser?.providerData.map((each) => each.providerId) ?? [];
  return { password: providers.includes('password'), google: providers.includes('google.com') };
}

/** When the person last proved who they are, in milliseconds; 0 when nobody is signed in. */
export async function lastSignIn(): Promise<number> {
  const { auth } = await startSession();
  const result = await auth.currentUser?.getIdTokenResult();
  return result ? Date.parse(result.authTime) : 0;
}

export async function reauthenticate(password: string): Promise<void> {
  const { sdk, auth } = await startSession();
  const current = auth.currentUser;
  if (!current?.email) return;
  const credential = sdk.EmailAuthProvider.credential(current.email, password);
  await sdk.reauthenticateWithCredential(current, credential);
  await current.getIdToken(true);
}

export async function reauthenticateWithGoogle(locale: string): Promise<void> {
  const { sdk, auth } = await startSession();
  if (!auth.currentUser) return;
  auth.languageCode = locale;
  await sdk.reauthenticateWithPopup(
    auth.currentUser,
    new sdk.GoogleAuthProvider(),
    sdk.browserPopupRedirectResolver,
  );
  await auth.currentUser.getIdToken(true);
}

/** Removes the sign-in itself from Firebase Authentication, and signs out with it. */
export async function deleteSignIn(): Promise<void> {
  const { sdk, auth } = await startSession();
  if (auth.currentUser) await sdk.deleteUser(auth.currentUser);
}
