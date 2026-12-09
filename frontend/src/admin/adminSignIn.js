// The dashboard accepts only a session that was started from the admin login form during this
// page load. Admin sign-in uses Firebase's in-memory persistence, so a refresh or a new tab
// always asks for the email and password again; and a session Firebase restores from the
// browser (an older admin login, or a customer signed in on the store) is never trusted here.
// Nothing in this file is written to localStorage, sessionStorage or cookies.
//
// Only the exact account the sign-in form returned is trusted. While a sign-in is in progress
// nobody is trusted yet (a customer session that Firebase restores at that moment must not slip
// in), and the session provider re-renders as soon as the form reports the result.

let trustedUid = null;
let signingIn = false;
// The trusted account has been seen signed in; a sign-out after that forgets it.
let confirmed = false;
const listeners = new Set();
let snapshot = 'none|0';
const notify = () => {
  snapshot = `${trustedUid ?? 'none'}|${signingIn ? 1 : 0}`;
  listeners.forEach((listener) => listener());
};

/** For useSyncExternalStore: re-render when a sign-in starts or finishes. */
export const subscribeAdminSignIn = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const adminSignInSnapshot = () => snapshot;
export const isSigningIn = () => signingIn;

/** Called by the admin login form before its sign-in attempt. */
export function beginAdminSignIn() {
  signingIn = true;
  notify();
}

/** Ends the attempt; `user` is the account Firebase signed in, when it succeeded. */
export function endAdminSignIn(user) {
  signingIn = false;
  if (user) {
    trustedUid = user.uid;
    confirmed = false;
  }
  notify();
}

/** True when this Firebase user is the one the admin form signed in during this page load. */
export const isTrustedAdminSession = (user) => Boolean(user) && user.uid === trustedUid;

/** The session provider reports what Firebase says: trusted user seen, or nobody signed in. */
export function noteAuthState(user) {
  if (user && user.uid === trustedUid) confirmed = true;
  else if (!user && confirmed && !signingIn) {
    // Signed out after being signed in: only a new sign-in through the form counts.
    trustedUid = null;
    confirmed = false;
    notify();
  }
}
