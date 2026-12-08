import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, ArrowDownRight, ArrowUpRight, Ban, Boxes, CheckCircle2, Clock, CreditCard, DollarSign, Minus, PackageX, Receipt, ShoppingCart, TrendingUp, Users, Wallet,
} from 'lucide-react';
import DateRange from '../DateRange';
import { useDateRange } from '../useDateRange';
import { BarList, ColumnChart } from '../charts';
import {
  ORDER_STATUSES, SERIES, aed, aedShort, channelSales, date, dateTime, growth, inRange, number, orderChannel, paymentEvents, previousRange, salesSeries, salesSummary,
  statusLabel, stockState, topProducts,
} from '../lib';
import { useAdminData, useSession } from '../useSession';
import { useSalesOrders } from '../useSalesOrders';
import { Card, ErrorNote, PageHeader, Skeleton, StatCard, StatusBadge, Table, td } from '../ui';

/** "+12.5% vs previous period", or a plain note when there is nothing to compare with. */
function Change({ value, previous }) {
  const change = growth(value, previous);
  if (change == null) return <span className="text-ink/50">{value > 0 ? 'New this period' : 'No earlier data to compare'}</span>;
  const Icon = change > 0 ? ArrowUpRight : change < 0 ? ArrowDownRight : Minus;
  return (
    <span className={`inline-flex items-center gap-0.5 font-semibold ${change > 0 ? 'text-success' : change < 0 ? 'text-red' : 'text-ink/55'}`}>
      <Icon size={13} aria-hidden="true" />{change > 0 ? '+' : ''}{change}%<span className="ml-1 font-normal text-ink/50">vs previous period</span>
    </span>
  );
}

export default function Dashboard() {
  const { can, staff } = useSession();
  // Real sales only: orders from the sales launch date on, without test orders.
  const orders = useSalesOrders({ enabled: can('orders.read') });
  const catalogue = useAdminData('/products', { enabled: can('products.read') });
  const customers = useAdminData('/customers', { enabled: can('customers.read') });
  const enquiries = useAdminData('/enquiries', { enabled: can('enquiries.read') });
  const dates = useDateRange('30d', orders.salesStart);
  const [period, setPeriod] = useState('day');
  const { from, to } = dates.range;

  const all = orders.data;
  const inPeriod = useMemo(() => all.filter((order) => inRange(order.createdAt, from, to)), [all, from, to]);
  const previous = useMemo(() => {
    const range = previousRange(from, to);
    return all.filter((order) => inRange(order.createdAt, range.from, range.to));
  }, [all, from, to]);
  const now = salesSummary(inPeriod);
  const before = salesSummary(previous);
  const products = catalogue.data?.products ?? [];
  const live = products.filter((product) => product.status !== 'archived');
  const low = live.filter((product) => stockState(product) === 'low');
  const out = live.filter((product) => stockState(product) === 'out');
  const split = channelSales(inPeriod);
  const series = useMemo(() => salesSeries(inPeriod, period, from, to), [inPeriod, period, from, to]);
  const statusCounts = ORDER_STATUSES.map((status) => ({ key: status, label: statusLabel(status), value: inPeriod.filter((order) => order.orderStatus === status).length })).filter((item) => item.value);
  const transactions = paymentEvents(all).slice(0, 6);
  const buyers = new Set(inPeriod.map((order) => (order.customer?.email ?? '').toLowerCase()).filter(Boolean)).size;

  const showOrders = can('orders.read');
  const loading = (showOrders && orders.loading) || (can('products.read') && catalogue.loading);
  const perf = [
    ['Net revenue', now.net, before.net, aed],
    ['Orders', now.orders, before.orders, number],
    ['Average order value', now.average, before.average, aed],
    ['Units sold', now.units, before.units, number],
    ['Customers who ordered', buyers, new Set(previous.map((o) => (o.customer?.email ?? '').toLowerCase()).filter(Boolean)).size, number],
  ];

  return (
    <>
      <PageHeader
        title={`Welcome${staff?.name ? `, ${staff.name.split(' ')[0]}` : ''}`}
        description={orders.salesStart ? `Store performance from real orders since the sales launch on ${date(orders.salesStart)}. All amounts in AED.` : 'Store performance from real orders and products. All amounts in AED.'}
        actions={showOrders && <DateRange {...dates} />}
      />
      <div className="space-y-4">
        {showOrders && !orders.loading && !orders.salesStart && can('settings.write') && (
          <p className="rounded-md border border-line bg-white px-4 py-2.5 text-[13px] text-ink/65">
            Every order in the database is counted. To leave out test orders placed before you started selling, set the <Link to="/admin/settings" className="font-semibold text-blue hover:underline">sales launch date</Link>.
          </p>
        )}
        <ErrorNote error={orders.error || catalogue.error} onRetry={() => { orders.reload(); catalogue.reload(); }} />

        {loading ? (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">{Array.from({ length: 12 }, (_, i) => <Skeleton key={i} className="h-[104px]" />)}</div>
        ) : (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
            {showOrders && (
              <>
                <StatCard label="Total revenue" value={aedShort(now.net)} note={<Change value={now.net} previous={before.net} />} icon={DollarSign} />
                <StatCard label="Total sales" value={aedShort(now.completed)} note={`${number(now.completedCount)} delivered ${now.completedCount === 1 ? 'order' : 'orders'}`} icon={TrendingUp} />
                <StatCard label="Total orders" value={number(now.orders)} note={<Change value={now.orders} previous={before.orders} />} icon={ShoppingCart} to="/admin/orders" />
                {can('customers.read') && <StatCard label="Total customers" value={customers.loading ? '…' : number(customers.data?.length)} note={`${number(buyers)} ordered in this period`} icon={Users} to="/admin/customers" />}
                <StatCard label="Average order value" value={aed(now.average)} note="Cancelled and returned left out" icon={Receipt} />
                <StatCard label="Pending orders" value={number(all.filter((order) => order.orderStatus === 'pending').length)} note="All time, to confirm" icon={Clock} tone="amber" to="/admin/orders?status=pending" />
                <StatCard label="Completed orders" value={number(now.completedCount)} note="Delivered" icon={CheckCircle2} to="/admin/orders?status=delivered" />
                <StatCard label="Cancelled orders" value={number(now.cancelled)} note="In this period" icon={Ban} tone="red" to="/admin/orders?status=cancelled" />
                <StatCard label="Pending payments" value={number(now.pendingPayments.length)} note={`${aed(now.pendingPayments.reduce((s, o) => s + (o.totalAmount || 0), 0))} to collect`} icon={Wallet} tone="amber" to="/admin/payments?status=pending" />
              </>
            )}
            {can('products.read') && (
              <>
                <StatCard label="Total products" value={number(live.filter((p) => p.status === 'active').length)} note={`${number(live.length)} including drafts`} icon={Boxes} to="/admin/retail-products" />
                <StatCard label="Low stock" value={number(low.length)} icon={AlertTriangle} tone="amber" to="/admin/inventory?stock=low" />
                <StatCard label="Out of stock" value={number(out.length)} icon={PackageX} tone="red" to="/admin/inventory?stock=out" />
              </>
            )}
          </div>
        )}

        {showOrders && (
          <div className="grid gap-4 xl:grid-cols-3">
            <Card
              className="xl:col-span-2"
              title="Revenue"
              actions={
                <select aria-label="Group sales by" value={period} onChange={(event) => setPeriod(event.target.value)} className="h-8 rounded-md border border-line px-2 pr-7 text-[13px]">
                  <option value="day">Daily</option>
                  <option value="week">Weekly</option>
                  <option value="month">Monthly</option>
                  <option value="year">Yearly</option>
                </select>
              }
            >
              <ColumnChart caption="Revenue by period" data={series} series={[{ key: 'revenue', label: 'Revenue', color: SERIES.retail }]} format={aedShort} />
            </Card>
            <Card title="Sales performance">
              <p className="text-[12.5px] text-ink/55">This period compared with the same number of days before it.</p>
              <dl className="mt-3 divide-y divide-line">
                {perf.map(([label, value, prev, format]) => (
                  <div key={label} className="py-2.5">
                    <div className="flex items-baseline justify-between gap-3">
                      <dt className="text-[13px] text-ink/70">{label}</dt>
                      <dd className="font-mono text-[14.5px] font-bold">{format(value)}</dd>
                    </div>
                    <p className="mt-0.5 text-[12px]"><Change value={value} previous={prev} /></p>
                  </div>
                ))}
              </dl>
            </Card>
          </div>
        )}

        {showOrders && (
          <div className="grid gap-4 lg:grid-cols-3">
            <Card title="Retail vs wholesale sales">
              <p className="text-[12.5px] text-ink/55">Goods sold, by line type</p>
              <div className="mt-3 grid grid-cols-2 gap-3">
                {[['Retail', split.retail, SERIES.retail], ['Wholesale', split.wholesale, SERIES.wholesale]].map(([label, value, color]) => (
                  <div key={label} className="rounded-md border border-line p-3">
                    <p className="flex items-center gap-1.5 text-[12.5px] text-ink/60"><span className="size-2.5 rounded-sm" style={{ background: color }} aria-hidden="true" />{label}</p>
                    <p className="mt-1 font-mono text-[17px] font-bold">{aedShort(value)}</p>
                  </div>
                ))}
              </div>
              <div className="mt-4">
                <ColumnChart caption="Retail and wholesale sales by period" height={140} data={series} series={[{ key: 'retail', label: 'Retail', color: SERIES.retail }, { key: 'wholesale', label: 'Wholesale', color: SERIES.wholesale }]} format={aedShort} />
              </div>
            </Card>
            <Card title="Best-selling products" actions={<Link to="/admin/reports?tab=products" className="text-[13px] font-semibold text-blue">Report</Link>}>
              <BarList items={topProducts(inPeriod, 6).map((row) => ({ key: row.handle, label: `${row.title} · ${number(row.quantity)} sold`, value: row.revenue }))} format={aedShort} empty="No sales data available." />
            </Card>
            <Card title="Order status">
              <BarList items={statusCounts} format={number} empty="No sales data available." />
            </Card>
          </div>
        )}

        <div className="grid gap-4 xl:grid-cols-3">
          {showOrders && (
            <Card className="xl:col-span-2" title="Recent orders" bodyClass="p-0" actions={<Link to="/admin/orders" className="text-[13px] font-semibold text-blue">All orders</Link>}>
              <Table head={['Order', 'Customer', 'Date', 'Type', 'Total', 'Payment', 'Status']} minWidth={720}>
                {all.slice(0, 8).map((order) => (
                  <tr key={order.id} className="hover:bg-mist/60">
                    <td className={`${td} font-mono text-[12.5px]`}><Link to={`/admin/orders?open=${order.id}`} className="font-semibold text-blue hover:underline">{order.id}</Link></td>
                    <td className={td}>{order.customer?.name}</td>
                    <td className={`${td} whitespace-nowrap text-ink/60`}>{dateTime(order.createdAt)}</td>
                    <td className={td}><span className="capitalize">{orderChannel(order)}</span></td>
                    <td className={`${td} font-mono`}>{aed(order.totalAmount)}</td>
                    <td className={td}><StatusBadge status={order.paymentStatus ?? 'pending'} /></td>
                    <td className={td}><StatusBadge status={order.orderStatus} /></td>
                  </tr>
                ))}
              </Table>
              {!orders.loading && !all.length && <p className="px-4 py-8 text-center text-[13.5px] text-ink/55">No sales data available.</p>}
            </Card>
          )}
          {showOrders && (
            <Card title="Recent transactions" actions={<Link to="/admin/payments" className="text-[13px] font-semibold text-blue">Payments</Link>}>
              {transactions.length ? (
                <ul className="divide-y divide-line">
                  {transactions.map((event) => (
                    <li key={`${event.order.id}-${event.at}`} className="flex items-center justify-between gap-3 py-2.5">
                      <span className="min-w-0">
                        <Link to={`/admin/orders?open=${event.order.id}`} className="block truncate font-mono text-[12.5px] font-semibold text-blue hover:underline">{event.order.id}</Link>
                        <span className="block truncate text-[12px] text-ink/55">{statusLabel(event.order.paymentMethod)} · {dateTime(event.at)}</span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block font-mono text-[13px] font-semibold">{aed(event.order.totalAmount)}</span>
                        <StatusBadge status={event.status} />
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="py-6 text-center">
                  <CreditCard size={22} className="mx-auto text-ink/30" aria-hidden="true" />
                  <p className="mt-2 text-[13.5px] text-ink/55">No payment transactions yet.</p>
                </div>
              )}
            </Card>
          )}
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          {can('inventory.read') && (
            <Card title="Low-stock alerts" actions={<Link to="/admin/inventory?stock=low" className="text-[13px] font-semibold text-blue">Inventory</Link>}>
              {[...out, ...low].length ? (
                <ul className="divide-y divide-line">
                  {[...out, ...low].slice(0, 7).map((product) => (
                    <li key={product.handle} className="flex items-center justify-between gap-3 py-2 text-[13.5px]">
                      <span className="min-w-0 truncate">{product.title}</span>
                      <StatusBadge status={stockState(product)} label={product.stock === 0 ? 'Out of stock' : `${product.stock} left`} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="py-6 text-center text-[13.5px] text-ink/55">No tracked product is low on stock. Stock is tracked for products with a stock quantity set.</p>
              )}
            </Card>
          )}
          {can('enquiries.read') && (
            <Card title="Recent enquiries" actions={<Link to="/admin/enquiries" className="text-[13px] font-semibold text-blue">All</Link>}>
              {(enquiries.data ?? []).filter((item) => item.type !== 'newsletter').length ? (
                <ul className="divide-y divide-line">
                  {(enquiries.data ?? []).filter((item) => item.type !== 'newsletter').slice(0, 6).map((item) => (
                    <li key={item.id} className="py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-[13.5px] font-semibold">{item.name}</span>
                        <StatusBadge status={item.status} />
                      </div>
                      <p className="mt-0.5 truncate text-[12.5px] text-ink/55">{statusLabel(item.type)} · {dateTime(item.createdAt)}</p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="py-6 text-center text-[13.5px] text-ink/55">{enquiries.loading ? 'Loading…' : 'No enquiries yet.'}</p>
              )}
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
