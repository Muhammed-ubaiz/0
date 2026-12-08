import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/auth';
import { adminApi } from './lib';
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
      .then(() => adminApi(user, '/me'))
      .then((data) => !cancelled && setStaff({ status: 'ready', data, error: '' }))
      .catch((error) => {
        if (cancelled) return;
        // Signed in, but the server couldn't verify the session: show why instead of looping back to the login page.
        setStaff({ status: error.status === 403 ? 'denied' : 'error', data: null, error: error.status === 401 ? `The server could not verify your sign-in (${error.message}). Sign out and sign in again; if it keeps happening, check the backend's Firebase setup.` : error.message });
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

