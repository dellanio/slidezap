/**
 * The pieces of the Firebase SDK the panel uses, and nothing else. Only ever reached through a
 * dynamic import, so the SDK is downloaded by the account pages alone, and static re-exports
 * let the bundler drop the rest of the library.
 */
export { initializeApp } from 'firebase/app';
export {
  GoogleAuthProvider,
  browserLocalPersistence,
  browserPopupRedirectResolver,
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  indexedDBLocalPersistence,
  initializeAuth,
  linkWithCredential,
  onIdTokenChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
