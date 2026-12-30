import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useAuth } from '../context/auth';
import { api as apiCall, apiFile } from '../lib/api';
import { adminSignInSnapshot, isSigningIn, isTrustedAdminSession, noteAuthState, subscribeAdminSignIn } from './adminSignIn';
import { createAdminApi, readStaff } from './adminApi';
import { ROLES, can, permissionsFor } from './shared/roles';
import { SessionContext } from './useSession';

/** A message the person signing in can act on, for each way the role check can fail. */
function explain(error) {
  if (error.unavailable) return 'The order server could not be reached, so your access could not be checked.';
  return error.message || 'Your access could not be checked. Please try again.';
}

// The signed-in staff member, from the order server (/api/admin/me). It is read again on every
// sign-in and page load, so a role change applies straight away. The server checks the role on
// every request; hiding menu items here is only convenience.
export function AdminSessionProvider({ children }) {
  // Inside the dashboard, useAuth() is staff sign-in (staffAuth.jsx), not the store's customers.
  const { user: authUser, loading, isAuthConfigured, signOut } = useAuth();
  const [staff, setStaff] = useState({ status: 'loading', data: null, error: '' });
  // A session restored from the browser is never used here: the dashboard
  // always starts at the login form (see adminSignIn.js).
  // Re-checked whenever the login form starts or finishes a sign-in.
  const signInState = useSyncExternalStore(subscribeAdminSignIn, adminSignInSnapshot);
  const user = isTrustedAdminSession(authUser) ? authUser : null;
  // While the form is signing in, nobody is trusted yet and nothing is signed out.
  const stale = Boolean(authUser) && !user && !isSigningIn() && !signInState.endsWith('|1');

  useEffect(() => {
    if (!loading) noteAuthState(authUser);
  }, [authUser, loading]);

  useEffect(() => {
    // Clear the restored session (an older admin login saved in the browser, or a customer
    // signed in on the store), so it can't be picked up again.
    if (!loading && stale) signOut().catch(() => {});
  }, [loading, stale, signOut]);

  useEffect(() => {
    if (loading) return undefined;
    let cancelled = false;
    if (!user) {
      Promise.resolve().then(() => !cancelled && setStaff({ status: 'signed-out', data: null, error: '' }));
      return () => (cancelled = true);
    }
    Promise.resolve()
      .then(() => !cancelled && setStaff((current) => ({ ...current, status: 'loading' })))
      // No role: no access. Admins are added by an admin (Settings → Team), or the first one
      // through ADMIN_EMAILS on the server.
      .then(() => readStaff(user))
      .then((record) => {
        if (cancelled) return;
        if (!record) return setStaff({ status: 'denied', data: null, error: '' });
        setStaff({ status: 'ready', data: { ...record, api: createAdminApi(user) }, error: '' });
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
  // The order server's admin API (emails, invoices): the same staff member, checked again on the server.
  const server = useCallback(async (path, options = {}) => {
    if (!user) throw new Error('Not signed in as staff.');
    return apiCall(`/api/admin${path}`, { ...options, token: await user.getIdToken() });
  }, [user]);
  const serverFile = useCallback(async (path) => {
    if (!user) throw new Error('Not signed in as staff.');
    return apiFile(`/api/admin${path}`, { token: await user.getIdToken() });
  }, [user]);
  const value = useMemo(
    () => ({
      user,
      isAuthConfigured,
      status: loading ? 'loading' : staff.status,
      staff: staff.data && { uid: user?.uid, email: user?.email, name: user?.displayName, role: staff.data.role, roleName: ROLES[staff.data.role], permissions: permissionsFor(staff.data.role) },
      error: staff.error,
      can: (permission) => can(staff.data?.role, permission),
      call,
      server,
      serverFile,
    }),
    [user, loading, isAuthConfigured, staff, call, server, serverFile],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

