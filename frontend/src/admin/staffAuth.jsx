import { useCallback, useMemo, useRef, useState } from 'react';
import { ApiError } from '../lib/api';
import { createSessionClient } from '../lib/authClient';
import { AuthContext } from '../context/auth';

// Staff sign-in for the admin dashboard: /api/auth/staff/* on the order server (Argon2id
// passwords, 12-hour sessions, accounts made with `npm run create-staff` in backend/).
// Kept apart from customer sign-in: the dashboard gets its own AuthContext, so `useAuth()` in
// admin pages means the staff member, and a customer signed in on the store is left alone.
//
// The token is kept in memory only and never restored on load: a refresh or a new tab asks
// for the password again (see adminSignIn.js). Within a page, the token is renewed with the
// staff cookie before it runs out, so a long working session isn't cut off every 15 minutes.

const staffSession = createSessionClient({ base: '/staff', lock: 'idealpack-staff-auth-refresh' });

const NOT_AVAILABLE = 'Password reset isn’t available yet. Ask an admin to set a new password, or run npm run create-staff on the server.';

const userFrom = (account) => ({
  uid: account.id,
  email: account.email,
  displayName: account.name ?? '',
  emailVerified: true,
  role: account.role,
  metadata: {},
  async getIdToken(force = false) {
    const token = await staffSession.token(force);
    if (!token) throw new ApiError('Your session has expired. Please sign in again.', { status: 401 });
    return token;
  },
});

export function StaffAuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const leaving = useRef(null);

  const signOut = useCallback(() => {
    leaving.current ??= (async () => {
      try {
        setUser(null);
        await staffSession.logout();
      } finally {
        leaving.current = null;
      }
    })();
    return leaving.current;
  }, []);

  const value = useMemo(
    () => ({
      user,
      loading: false,
      isAuthConfigured: true,
      account: { status: 'none', profile: null, type: null, wholesale: false, wholesaleStatus: 'none' },
      /** The third argument (old 'memory' option) is ignored: staff sessions are always memory-only. */
      async signIn(email, password) {
        await leaving.current;
        const data = await staffSession.login({ email, password });
        const next = userFrom(data.account);
        setUser(next);
        return next;
      },
      signOut,
      async resetPassword() {
        throw Object.assign(new Error(NOT_AVAILABLE), { code: 'not_available' });
      },
      getToken: () => (user ? staffSession.token() : Promise.resolve(null)),
    }),
    [user, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
