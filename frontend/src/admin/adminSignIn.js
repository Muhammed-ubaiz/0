// The dashboard accepts only a session that was started from the admin login form during this
// page load. Admin sign-in uses Firebase's in-memory persistence, so a refresh or a new tab
// always asks for the email and password again; and a session Firebase restores from the
// browser (an older admin login, or a customer signed in on the store) is never trusted here.
// Nothing in this file is written to localStorage, sessionStorage or cookies.

let trustedUid = null;
let signingIn = false;

/** Called by the admin login form around its sign-in attempt. */
export function beginAdminSignIn() {
  signingIn = true;
}

/** Ends the attempt; `user` is the account Firebase signed in, when it succeeded. */
export function endAdminSignIn(user) {
  signingIn = false;
  if (user) trustedUid = user.uid;
}

/** True when this Firebase user signed in through the admin form in this page load. */
export function isTrustedAdminSession(user) {
  // Signed out: forget who it was, so only a new sign-in through the form counts.
  if (!user) {
    trustedUid = null;
    return false;
  }
  if (signingIn && trustedUid !== user.uid) trustedUid = user.uid;
  return trustedUid === user.uid;
}
