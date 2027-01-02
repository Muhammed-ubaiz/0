import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Clock, CreditCard, RotateCcw, XCircle } from 'lucide-react';
import DateRange from '../DateRange';
import ExportMenu from '../ExportMenu';
import { BarList } from '../charts';
import { usePaged } from '../hooks';
import { SERIES, aed, dateTime, inRange, number, paymentEvents, statusLabel } from '../lib';
import { useDateRange } from '../useDateRange';
import { useSalesOrders } from '../useSalesOrders';
import { Card, Empty, ErrorNote, FilterSelect, PageHeader, Pagination, SearchInput, StatCard, StatusBadge, Table, TableSkeleton, td } from '../ui';

const PAYMENT_STATUSES = ['pending', 'paid', 'failed', 'refunded'];
const METHODS = ['cash_on_delivery', 'bank_transfer', 'card'];
const total = (list) => Math.round(list.reduce((sum, order) => sum + (order.totalAmount || 0), 0) * 100) / 100;

// When the payment last changed, from the order's history.
const lastPayment = (order) => [...(order.statusHistory ?? [])].reverse().find((entry) => entry.payment);

/**
 * Payments: one row per order, with its payment method, status and reference. Statuses are
 * recorded on the order (Orders → open an order → Payment), with proof: a bank transfer needs
 * its reference, and cash on delivery is only marked paid once the order is delivered or a
 * receipt number is entered.
 */
export default function Payments() {
  const orders = useSalesOrders();
  const dates = useDateRange('30d', orders.salesStart);
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const [method, setMethod] = useState('');
  const status = params.get('status') ?? '';
  const { from, to } = dates.range;

  const inPeriod = useMemo(() => orders.data.filter((order) => order.orderStatus !== 'cancelled' && inRange(order.createdAt, from, to)), [orders.data, from, to]);
  const by = (value) => inPeriod.filter((order) => (order.paymentStatus ?? 'pending') === value);
  const rows = useMemo(() => {
    const term = query.trim().toLowerCase();
    return inPeriod.filter((order) =>
      (!status || (order.paymentStatus ?? 'pending') === status)
      && (!method || order.paymentMethod === method)
      && (!term || `${order.id} ${order.customer?.name} ${order.customer?.email} ${order.paymentReference ?? ''}`.toLowerCase().includes(term)));
  }, [inPeriod, status, method, query]);
  const paged = usePaged(rows, 25);
  const events = paymentEvents(inPeriod).slice(0, 8);
  const methods = METHODS.map((key) => {
    const list = inPeriod.filter((order) => order.paymentMethod === key);
    return { key, label: `${statusLabel(key)} · ${number(list.length)} ${list.length === 1 ? 'order' : 'orders'}`, value: total(list), color: key === 'bank_transfer' ? SERIES.wholesale : SERIES.retail };
  }).filter((item) => item.value > 0);

  const setStatus = (value) => {
    const next = new URLSearchParams(params);
    if (value) next.set('status', value);
    else next.delete('status');
    setParams(next, { replace: true });
    paged.setPage(1);
  };

  const columns = [
    { label: 'Order', value: (o) => o.id },
    { label: 'Order date', value: (o) => o.createdAt?.slice(0, 10), pdf: (o) => dateTime(o.createdAt) },
    { label: 'Customer', value: (o) => o.customer?.name ?? '' },
    { label: 'Method', value: (o) => statusLabel(o.paymentMethod) },
    { label: 'Payment status', value: (o) => statusLabel(o.paymentStatus ?? 'pending') },
    { label: 'Reference', value: (o) => o.paymentReference ?? '' },
    { label: 'Last payment update', value: (o) => lastPayment(o)?.at?.slice(0, 16).replace('T', ' ') ?? '' },
    { label: 'Amount (AED)', type: 'number', value: (o) => (o.totalAmount ?? 0).toFixed(2) },
  ];

  return (
    <>
      <PageHeader
        title="Payments"
        description="Payment status of every real order, in AED. Record a payment from the order itself, with its reference."
        actions={<>
          <DateRange {...dates} />
          <ExportMenu
            filename={`payments-${from}-to-${to}`}
            title="Payments report"
            subtitle={`${from} to ${to}`}
            rows={rows}
            columns={columns}
            summary={[['Paid', aed(total(by('paid')))], ['Pending', aed(total(by('pending')))], ['Failed', aed(total(by('failed')))], ['Refunded', aed(total(by('refunded')))]]}
          />
        </>}
      />
      <ErrorNote error={orders.error} onRetry={orders.reload} />
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Successful payments" value={aed(total(by('paid')))} note={`${number(by('paid').length)} paid`} icon={CheckCircle2} />
          <StatCard label="Pending payments" value={aed(total(by('pending')))} note={`${number(by('pending').length)} to collect`} icon={Clock} tone="amber" />
          <StatCard label="Failed payments" value={aed(total(by('failed')))} note={`${number(by('failed').length)} failed`} icon={XCircle} tone="red" />
          <StatCard label="Refunds" value={aed(total(by('refunded')))} note={`${number(by('refunded').length)} refunded`} icon={RotateCcw} tone="red" />
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="By payment method">
            <BarList items={methods} format={aed} empty="No payments in this period." />
          </Card>
          <Card title="Payment history" actions={<span className="text-[12px] text-ink/65">Latest changes</span>}>
            {events.length ? (
              <ul className="divide-y divide-line">
                {events.map((event) => (
                  <li key={`${event.order.id}-${event.at}`} className="flex items-center justify-between gap-3 py-2 text-[13px]">
                    <span className="min-w-0">
                      <Link to={`/admin/orders?open=${event.order.id}`} className="font-mono text-[12.5px] font-semibold text-blue hover:underline">{event.order.id}</Link>
                      <span className="block truncate text-[12px] text-ink/65">{dateTime(event.at)} · {event.by}{event.reference ? ` · Ref ${event.reference}` : ''}</span>
                    </span>
                    <StatusBadge status={event.status} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-6 text-center text-[13.5px] text-ink/65">No payment has been recorded yet.</p>
            )}
          </Card>
        </div>

        <Card bodyClass="p-0">
          <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
            <SearchInput value={query} onChange={(value) => { setQuery(value); paged.setPage(1); }} placeholder="Order ID, customer or reference" className="min-w-[220px] flex-1" />
            <FilterSelect label="Payment status" value={status} onChange={setStatus}>
              <option value="">All payment statuses</option>
              {PAYMENT_STATUSES.map((value) => <option key={value} value={value}>{statusLabel(value)}</option>)}
            </FilterSelect>
            <FilterSelect label="Method" value={method} onChange={(value) => { setMethod(value); paged.setPage(1); }}>
              <option value="">All methods</option>
              {METHODS.map((value) => <option key={value} value={value}>{statusLabel(value)}</option>)}
            </FilterSelect>
          </div>
          {orders.loading ? (
            <TableSkeleton columns={7} />
          ) : (
            <>
              <Table head={['Order', 'Customer', 'Method', 'Reference', 'Updated', 'Amount', 'Payment']} minWidth={880}>
                {paged.rows.map((order) => (
                  <tr key={order.id} className="hover:bg-mist/60">
                    <td className={`${td} font-mono text-[12.5px]`}>
                      <Link to={`/admin/orders?open=${order.id}`} className="font-semibold text-blue hover:underline">{order.id}</Link>
                      <span className="block font-sans text-[11.5px] text-ink/65">{dateTime(order.createdAt)}</span>
                    </td>
                    <td className={td}>{order.customer?.name}</td>
                    <td className={`${td} whitespace-nowrap`}>{statusLabel(order.paymentMethod)}</td>
                    <td className={`${td} font-mono text-[12.5px] text-ink/70`}>{order.paymentReference || '–'}</td>
                    <td className={`${td} whitespace-nowrap text-ink/65`}>{lastPayment(order) ? dateTime(lastPayment(order).at) : '–'}</td>
                    <td className={`${td} whitespace-nowrap font-mono font-semibold`}>{aed(order.totalAmount)}</td>
                    <td className={td}><StatusBadge status={order.paymentStatus ?? 'pending'} /></td>
                  </tr>
                ))}
              </Table>
              {!rows.length && <Empty icon={CreditCard} title={inPeriod.length ? 'No payments match these filters' : 'No payment data available'} text={inPeriod.length ? 'Try another status, method or date.' : 'Payments appear here once customers place orders.'} />}
              <Pagination {...paged} onChange={paged.setPage} />
            </>
          )}
        </Card>
      </div>
    </>
  );
}
