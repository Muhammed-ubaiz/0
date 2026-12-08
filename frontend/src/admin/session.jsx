import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/auth';
import { isApiConfigured } from '../lib/api';
import { adminApi } from './lib';

/**
 * The staff profile for a signed-in user. A role given after the user signed in is only in
 * a fresh ID token, so a refusal (403) is retried once with a refreshed token before it counts.
 */
async function loadStaff(user) {
  try {
    return await adminApi(user, '/me');
  } catch (error) {
    if (error.status !== 403) throw error;
    await user.getIdToken(true);
    return adminApi(user, '/me');
  }
}

/** A message the person signing in can act on, for each way the role check can fail. */
function explain(error) {
  if (!isApiConfigured) return 'The admin service is not connected on this site yet (VITE_API_URL is not set), so your role can’t be checked.';
  if (error.unavailable && !error.status) return 'We couldn’t reach the admin service. Check that the backend is running, then try again.';
  if (error.status === 401) return `The server couldn’t verify your sign-in (${error.message}). Sign out and sign in again.`;
  return error.message;
}
import { SessionContext } from './useSession';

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
      .then(() => loadStaff(user))
      .then((data) => !cancelled && setStaff({ status: 'ready', data, error: '' }))
      .catch((error) => {
        if (cancelled) return;
        // Signed in, but no access or no answer: say why instead of looping back to the login page.
        setStaff({ status: error.status === 403 ? 'denied' : 'error', data: null, error: explain(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [user, loading]);

  const call = useCallback((path, options) => adminApi(user, path, options), [user]);
  const value = useMemo(
    () => ({
      user,
      isAuthConfigured,
      status: loading ? 'loading' : staff.status,
      staff: staff.data,
      error: staff.error,
      can: (permission) => Boolean(staff.data?.permissions?.includes(permission)),
      call,
    }),
    [user, loading, isAuthConfigured, staff, call],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

