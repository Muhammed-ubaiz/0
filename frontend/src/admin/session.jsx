import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/auth';
import { isFirebaseConfigured } from '../firebase';
import { claimInitialAdmin, createAdminApi, readStaff } from './firebaseAdmin';
import { ROLES, can, permissionsFor } from './shared/roles';
import { SessionContext } from './useSession';

/** A message the person signing in can act on, for each way the role check can fail. */
function explain(error) {
  if (!isFirebaseConfigured) return 'Firebase is not set up on this site (VITE_FIREBASE_API_KEY, VITE_FIREBASE_APP_ID).';
  if (error.status === 403) return 'Your access could not be checked: the Firestore security rules may not be deployed yet.';
  return error.message || 'Your access could not be checked. Please try again.';
}

// The signed-in staff member, from their admins/{uid} record in Firestore. It is read again
// on every sign-in and page load, so a role change applies straight away. Firestore's rules
// check the same record on every read and write; hiding menu items here is only convenience.
export function AdminSessionProvider({ children }) {
  const { user, loading, isAuthConfigured } = useAuth();
  const [staff, setStaff] = useState({ status: 'loading', data: null, error: '' });

  useEffect(() => {
    if (loading) return undefined;
    let cancelled = false;
    if (!user) {
      Promise.resolve().then(() => !cancelled && setStaff({ status: 'signed-out', data: null, error: '' }));
      return () => (cancelled = true);
    }
    Promise.resolve()
      .then(() => !cancelled && setStaff((current) => ({ ...current, status: 'loading' })))
      // No record yet: the store owner's account sets itself up as the first admin
      // (allowed only for that account by firestore.rules); for anyone else this is refused.
      .then(async () => (await readStaff(user)) ?? (await claimInitialAdmin(user)))
      .then((record) => {
        if (cancelled) return;
        if (!record) return setStaff({ status: 'denied', data: null, error: '' });
        setStaff({ status: 'ready', data: { ...record, api: createAdminApi(user, record) }, error: '' });
      })
      .catch((error) => {
        if (cancelled) return;
        // Signed in, but the check itself failed: say why instead of looping back to the login page.
        setStaff({ status: 'error', data: null, error: explain(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [user, loading]);

  const api = staff.data?.api;
  const call = useCallback((path, options) => (api ? api(path, options) : Promise.reject(new Error('Not signed in as staff.'))), [api]);
  const value = useMemo(
    () => ({
      user,
      isAuthConfigured,
      status: loading ? 'loading' : staff.status,
      staff: staff.data && { uid: user?.uid, email: user?.email, name: user?.displayName, role: staff.data.role, roleName: ROLES[staff.data.role], permissions: permissionsFor(staff.data.role) },
      error: staff.error,
      can: (permission) => can(staff.data?.role, permission),
      call,
    }),
    [user, loading, isAuthConfigured, staff, call],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

