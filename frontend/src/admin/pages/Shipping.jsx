import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertOctagon, CheckCircle2, PackageCheck, Truck } from 'lucide-react';
import ExportMenu from '../ExportMenu';
import { usePaged } from '../hooks';
import { SHIP_WAITING, aed, dateTime, number, statusLabel } from '../lib';
import { useSalesOrders } from '../useSalesOrders';
import { Card, Empty, ErrorNote, FilterSelect, PageHeader, Pagination, SearchInput, StatCard, StatusBadge, Table, TableSkeleton, Tabs, td } from '../ui';

const STAGES = {
  waiting: { label: 'To ship', match: (o) => SHIP_WAITING.includes(o.orderStatus) },
  transit: { label: 'In transit', match: (o) => o.orderStatus === 'shipped' },
  failed: { label: 'Failed deliveries', match: (o) => o.orderStatus === 'delivery_failed' },
  delivered: { label: 'Delivered', match: (o) => o.orderStatus === 'delivered' },
  all: { label: 'All shipments', match: (o) => o.orderStatus !== 'pending' && o.orderStatus !== 'cancelled' },
};
const EMIRATES = ['Abu Dhabi', 'Dubai', 'Sharjah', 'Ajman', 'Umm Al Quwain', 'Ras Al Khaimah', 'Fujairah'];
const addressOf = (o) => {
  const a = o.shippingAddress ?? {};
  return [a.buildingVilla, a.address, a.city, a.emirate].filter(Boolean).join(', ');
};

/** Shipping: confirmed orders by delivery stage. Status and tracking are updated on the order. */
export default function Shipping() {
  const orders = useSalesOrders();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const [emirate, setEmirate] = useState('');
  const stage = STAGES[params.get('stage')] ? params.get('stage') : 'waiting';

  const counts = Object.fromEntries(Object.entries(STAGES).map(([key, item]) => [key, orders.data.filter(item.match)]));
  const rows = useMemo(() => {
    const term = query.trim().toLowerCase();
    return orders.data.filter((o) => STAGES[stage].match(o) && (!emirate || o.shippingAddress?.emirate === emirate)
      && (!term || `${o.id} ${o.customer?.name} ${o.customer?.phone} ${o.tracking?.number ?? ''}`.toLowerCase().includes(term)));
  }, [orders.data, stage, emirate, query]);
  const paged = usePaged(rows, 25);
  const charges = counts.all.reduce((sum, o) => sum + (o.deliveryFee || 0), 0);

  const columns = [
    { label: 'Order', value: (o) => o.id },
    { label: 'Order date', value: (o) => o.createdAt?.slice(0, 10) },
    { label: 'Customer', value: (o) => o.customer?.name ?? '' },
    { label: 'Phone', value: (o) => o.customer?.phone ?? '' },
    { label: 'Delivery address', value: addressOf },
    { label: 'Status', value: (o) => statusLabel(o.orderStatus) },
    { label: 'Carrier', value: (o) => o.tracking?.carrier ?? '' },
    { label: 'Tracking number', value: (o) => o.tracking?.number ?? '' },
    { label: 'Shipping charge (AED)', type: 'number', value: (o) => (o.deliveryFee ?? 0).toFixed(2) },
  ];

  return (
    <>
      <PageHeader
        title="Shipping"
        description="Deliveries of confirmed orders. Change the status or add tracking from the order."
        actions={<ExportMenu filename={`shipping-${stage}`} title={`Shipping: ${STAGES[stage].label}`} subtitle={emirate || 'All emirates'} rows={rows} columns={columns} summary={[['Orders', number(rows.length)], ['Shipping charges', aed(rows.reduce((s, o) => s + (o.deliveryFee || 0), 0))]]} />}
      />
      <ErrorNote error={orders.error} onRetry={orders.reload} />
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Pending shipments" value={number(counts.waiting.length)} note="Confirmed, not yet shipped" icon={PackageCheck} tone="amber" />
          <StatCard label="In transit" value={number(counts.transit.length)} icon={Truck} />
          <StatCard label="Delivered" value={number(counts.delivered.length)} note={`Shipping charges on all shipments: ${aed(charges)}`} icon={CheckCircle2} />
          <StatCard label="Failed deliveries" value={number(counts.failed.length)} note="Send again, return or cancel" icon={AlertOctagon} tone="red" />
        </div>

        <Tabs tabs={Object.entries(STAGES).map(([key, item]) => [key, `${item.label} (${counts[key].length})`])} value={stage} onChange={(value) => { setParams({ stage: value }, { replace: true }); paged.setPage(1); }} />

        <Card bodyClass="p-0">
          <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
            <SearchInput value={query} onChange={(value) => { setQuery(value); paged.setPage(1); }} placeholder="Order ID, customer, phone or tracking number" className="min-w-[220px] flex-1" />
            <FilterSelect label="Emirate" value={emirate} onChange={(value) => { setEmirate(value); paged.setPage(1); }}>
              <option value="">All emirates</option>
              {EMIRATES.map((value) => <option key={value} value={value}>{value}</option>)}
            </FilterSelect>
          </div>
          {orders.loading ? (
            <TableSkeleton columns={7} />
          ) : (
            <>
              <Table head={['Order', 'Customer', 'Delivery address', 'Tracking', 'Charge', 'Status']} minWidth={900}>
                {paged.rows.map((order) => (
                  <tr key={order.id} className="hover:bg-mist/60">
                    <td className={`${td} font-mono text-[12.5px]`}>
                      <Link to={`/admin/orders?open=${order.id}`} className="font-semibold text-blue hover:underline">{order.id}</Link>
                      <span className="block font-sans text-[11.5px] text-ink/50">{dateTime(order.createdAt)}</span>
                    </td>
                    <td className={td}><span className="block font-semibold">{order.customer?.name}</span><span className="block text-[12px] text-ink/55">{order.customer?.phone}</span></td>
                    <td className={`${td} max-w-[280px] text-[13px] text-ink/75`}>{addressOf(order)}</td>
                    <td className={`${td} text-[13px]`}>
                      {order.tracking?.number ? (
                        <>
                          <span className="block">{order.tracking.carrier || 'Carrier not set'}</span>
                          {order.tracking.url ? <a href={order.tracking.url} target="_blank" rel="noreferrer" className="font-mono text-[12.5px] text-blue hover:underline">{order.tracking.number}</a> : <span className="font-mono text-[12.5px]">{order.tracking.number}</span>}
                        </>
                      ) : <span className="text-ink/45">No tracking yet</span>}
                    </td>
                    <td className={`${td} whitespace-nowrap font-mono`}>{order.deliveryFee ? aed(order.deliveryFee) : 'Free'}</td>
                    <td className={td}><StatusBadge status={order.orderStatus} /></td>
                  </tr>
                ))}
              </Table>
              {!rows.length && <Empty icon={Truck} title={orders.data.length ? `No orders in “${STAGES[stage].label}”` : 'No shipping data available'} text={orders.data.length ? undefined : 'Confirmed orders appear here for delivery.'} />}
              <Pagination {...paged} onChange={paged.setPage} />
            </>
          )}
        </Card>
      </div>
    </>
  );
}
