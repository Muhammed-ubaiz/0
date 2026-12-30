import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../context/auth';

/** The signed-in customer's orders, loaded once for the overview and the orders list. */
export default function useOrders() {
  const { loadOrders } = useAuth();
  const [state, setState] = useState({ status: 'loading', list: [], error: null });
  const fetchOrders = useCallback(
    () => loadOrders().then((list) => setState({ status: 'ready', list: list ?? [], error: null }), (error) => setState({ status: 'error', list: [], error })),
    [loadOrders],
  );
  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);
  const reload = useCallback(() => {
    setState({ status: 'loading', list: [], error: null });
    fetchOrders();
  }, [fetchOrders]);
  return { ...state, reload };
}
