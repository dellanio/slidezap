/**
 * The pieces of the Firebase SDK the panel uses, and nothing else. Only ever reached through a
 * dynamic import, so the SDK is downloaded by the account pages alone, and static re-exports
 * let the bundler drop the rest of the library.
 */
export { initializeApp } from 'firebase/app';
export {
  EmailAuthProvider,
  GoogleAuthProvider,
  browserLocalPersistence,
  browserPopupRedirectResolver,
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  deleteUser,
  indexedDBLocalPersistence,
  initializeAuth,
  linkWithCredential,
  onIdTokenChanged,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
