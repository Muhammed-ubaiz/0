import { createContext, useCallback, useContext, useEffect, useState } from 'react';

// The signed-in staff member and their permissions, as the server reports them.
// Hiding a menu item here is only for convenience: the server checks every request.
export const SessionContext = createContext(null);
export const useSession = () => useContext(SessionContext);

/** Loads an admin endpoint; `reload` fetches again after a change. */
export function useAdminData(path, { enabled = true } = {}) {
  const { call, status } = useSession();
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const [version, setVersion] = useState(0);
  const ready = enabled && status === 'ready' && path;

  useEffect(() => {
    if (!ready) return undefined;
    let cancelled = false;
    Promise.resolve()
      .then(() => !cancelled && setState((current) => ({ ...current, loading: true })))
      .then(() => call(path))
      .then((data) => !cancelled && setState({ data, error: null, loading: false }))
      .catch((error) => !cancelled && setState({ data: null, error, loading: false }));
    return () => {
      cancelled = true;
    };
  }, [ready, path, call, version]);

  return { ...state, reload: useCallback(() => setVersion((n) => n + 1), []), setData: (next) => setState((current) => ({ ...current, data: typeof next === 'function' ? next(current.data) : next })) };
}
