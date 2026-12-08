import { useCallback, useMemo } from 'react';
import { isRealSale } from './lib';
import { useAdminData } from './useSession';

/**
 * The orders that count as real sales, for the dashboard and reports: everything in the
 * Firestore orders collection placed on or after the sales launch date (Settings → Store),
 * minus orders marked as tests. Nothing is removed from the database.
 */
export function useSalesOrders({ enabled = true } = {}) {
  const orders = useAdminData('/orders', { enabled });
  const start = useAdminData('/sales-start', { enabled });
  const salesStart = start.data?.salesStartDate || '';
  const data = useMemo(() => (orders.data ?? []).filter((order) => isRealSale(order, salesStart)), [orders.data, salesStart]);
  const { reload: reloadOrders } = orders;
  const { reload: reloadStart } = start;
  const reload = useCallback(() => {
    reloadOrders();
    reloadStart();
  }, [reloadOrders, reloadStart]);
  return { data, salesStart, loading: orders.loading || start.loading, error: orders.error || start.error, reload };
}
