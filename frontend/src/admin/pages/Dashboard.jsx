import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, ArrowRight, Ban, Boxes, CheckCircle2, Clock, CreditCard, DollarSign, Eye, Package, PackageCheck, PackageX, ShoppingCart, Truck, Users, Wallet,
} from 'lucide-react';
import { imageUrl } from '../../lib/catalog';
import DateRange from '../DateRange';
import { useDateRange } from '../useDateRange';
import { BarList, ColumnChart, DonutChart } from '../charts';
import {
  ORDER_STATUSES, SERIES, aed, aedShort, channelSales, date, dateTime, growth, inRange, number, paymentEvents, previousRange, salesSeries, salesSummary,
  statusLabel, stockState, topProducts,
} from '../lib';
import { useAdminData, useSession } from '../useSession';
import { useSalesOrders } from '../useSalesOrders';
import { cx } from '../hooks';
import { AButton, Card, ErrorNote, PageHeader, Skeleton, StatCard, StatusBadge, Table, Tabs, Trend, td } from '../ui';

const PERIODS = [['day', 'Daily'], ['week', 'Weekly'], ['month', 'Monthly'], ['year', 'Yearly']];
const viewAll = (to, label = 'View all') => (
  <Link to={to} className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-blue hover:text-navy">{label} <ArrowRight size={13} aria-hidden="true" /></Link>
);

/** A small figure inside a card: label, value and an optional trend. */
function Metric({ label, value, change, icon: Icon, tone = 'blue', to }) {
  const tones = { blue: 'bg-sky text-brand', amber: 'bg-[#fff6e0] text-[#8a5a00]', green: 'bg-[#e9f7ef] text-[#0f7a3d]', red: 'bg-[#fdeef0] text-[#b3141f]', neutral: 'bg-mist text-ink/60' };
  const body = (
    <>
      {Icon && <span className={cx('grid size-7 shrink-0 place-items-center rounded-md', tones[tone])}><Icon size={14} aria-hidden="true" /></span>}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[11.5px] text-ink/50">{label}</span>
        <span className="block text-[15px] font-bold tabular-nums text-ink">{value}</span>
      </span>
      {change !== undefined && <Trend change={change} label="" />}
    </>
  );
  const classes = 'flex items-center gap-2.5 rounded-lg border border-line/70 bg-white px-3 py-2.5';
  return to ? <Link to={to} className={cx(classes, 'transition-colors hover:border-navy/20 hover:bg-mist/40')}>{body}</Link> : <div className={classes}>{body}</div>;
}

export default function Dashboard() {
  const { can, staff } = useSession();
  // Real sales only: orders from the sales launch date on, without test orders.
  const orders = useSalesOrders({ enabled: can('orders.read') });
  const catalogue = useAdminData('/products', { enabled: can('products.read') });
  const customers = useAdminData('/customers', { enabled: can('customers.read') });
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
  const products = useMemo(() => catalogue.data?.products ?? [], [catalogue.data]);
  const byHandle = useMemo(() => new Map(products.map((product) => [product.handle, product])), [products]);
  const live = products.filter((product) => product.status !== 'archived');
  const active = live.filter((product) => product.status === 'active');
  const stock = { ok: 0, low: 0, out: 0, untracked: 0 };
  live.forEach((product) => { stock[stockState(product)] += 1; });
  const alerts = live.filter((product) => ['out', 'low'].includes(stockState(product))).sort((a, b) => (a.stock ?? 0) - (b.stock ?? 0));
  const split = channelSales(inPeriod);
  const series = useMemo(() => salesSeries(inPeriod, period, from, to), [inPeriod, period, from, to]);
  const transactions = paymentEvents(all).slice(0, 5);
  const top = topProducts(inPeriod, 5);
  const buyers = new Set(inPeriod.map((order) => (order.customer?.email ?? '').toLowerCase()).filter(Boolean)).size;
  const count = (statuses) => inPeriod.filter((order) => statuses.includes(order.orderStatus)).length;

  const showOrders = can('orders.read');
  const showProducts = can('products.read');
  const loading = (showOrders && orders.loading) || (showProducts && catalogue.loading);
  const first = staff?.name ? staff.name.split(' ')[0] : '';

  return (
    <>
      <PageHeader
        title={first ? `Welcome back, ${first}` : 'Dashboard'}
        description={orders.salesStart ? `Real orders since the sales launch on ${date(orders.salesStart)} · amounts in AED` : 'Real orders and products from your store · amounts in AED'}
        actions={showOrders && <DateRange {...dates} />}
      />

      {showOrders && !orders.loading && !orders.salesStart && can('settings.write') && (
        <p className="mb-4 flex items-center gap-2 rounded-xl border border-line/80 bg-white px-4 py-2.5 text-[12.5px] text-ink/65">
          <Clock size={14} className="shrink-0 text-blue" aria-hidden="true" />
          <span>Every order in the database is counted. To leave out test orders placed before you started selling, set the <Link to="/admin/settings" className="font-semibold text-blue hover:underline">sales launch date</Link>.</span>
        </p>
      )}
      <ErrorNote error={orders.error || catalogue.error} onRetry={() => { orders.reload(); catalogue.reload(); }} />

      <div className="space-y-4">
        {/* Headline figures */}
        {loading ? (
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[118px]" />)}</div>
        ) : (
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            {showOrders && <StatCard label="Total revenue" value={aed(now.net)} trend={growth(now.net, before.net)} note={before.net > 0 ? 'vs previous period' : 'Net, after discounts and refunds'} icon={DollarSign} />}
            {showOrders && <StatCard label="Total orders" value={number(now.orders)} trend={growth(now.orders, before.orders)} note={before.orders > 0 ? 'vs previous period' : `${number(now.pending)} pending`} icon={ShoppingCart} to="/admin/orders" />}
            {showProducts && <StatCard label="Total products" value={number(active.length)} note={`${number(stock.low + stock.out)} need restocking`} icon={Package} to="/admin/retail-products" />}
            {can('customers.read') && <StatCard label="Total customers" value={customers.loading ? '…' : number(customers.data?.length)} note={`${number(buyers)} ordered in this period`} icon={Users} to="/admin/customers" />}
          </div>
        )}

        {/* Sales performance and revenue split */}
        {showOrders && (
          <div className="grid gap-4 xl:grid-cols-12">
            <Card className="xl:col-span-8" title="Sales performance" actions={<Tabs tabs={PERIODS} value={period} onChange={setPeriod} />}>
              <div className="mb-4 grid grid-cols-2 gap-2.5 md:grid-cols-4">
                <Metric label="Net revenue" value={aedShort(now.net)} change={growth(now.net, before.net)} />
                <Metric label="Orders" value={number(now.orders)} change={growth(now.orders, before.orders)} />
                <Metric label="Average order" value={aedShort(now.average)} change={growth(now.average, before.average)} />
                <Metric label="Units sold" value={number(now.units)} change={growth(now.units, before.units)} />
              </div>
              <ColumnChart caption="Revenue by period" data={series} series={[{ key: 'retail', label: 'Retail', color: SERIES.retail }, { key: 'wholesale', label: 'Wholesale', color: SERIES.wholesale }]} format={aedShort} height={230} />
            </Card>

            <Card className="xl:col-span-4" title="Revenue analytics" actions={viewAll('/admin/reports', 'Reports')}>
              <DonutChart
                segments={[{ key: 'retail', label: 'Retail', value: split.retail, color: SERIES.retail }, { key: 'wholesale', label: 'Wholesale', value: split.wholesale, color: SERIES.wholesale }]}
                format={aedShort}
                centerLabel="Goods sold"
                centerValue={aedShort(split.retail + split.wholesale)}
              />
              <ul className="mt-4 space-y-2">
                {[['Retail', split.retail, SERIES.retail], ['Wholesale', split.wholesale, SERIES.wholesale]].map(([label, value, color]) => {
                  const share = split.retail + split.wholesale > 0 ? Math.round((value / (split.retail + split.wholesale)) * 100) : 0;
                  return (
                    <li key={label} className="flex items-center gap-2.5 text-[13px]">
                      <span className="size-2.5 rounded-sm" style={{ background: color }} aria-hidden="true" />
                      <span className="text-ink/70">{label}</span>
                      <span className="ml-auto font-semibold tabular-nums">{aed(value)}</span>
                      <span className="w-10 text-right text-[12px] text-ink/45 tabular-nums">{share}%</span>
                    </li>
                  );
                })}
              </ul>
              <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-line/70 pt-3 text-[12.5px]">
                {[['Gross sales', now.gross], ['Discounts', now.discounts], ['Refunds', now.refunds], ['Delivery', now.delivery]].map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-2"><dt className="text-ink/50">{label}</dt><dd className="font-semibold tabular-nums">{aedShort(value)}</dd></div>
                ))}
              </dl>
            </Card>
          </div>
        )}

        {/* Order statistics, inventory and payments */}
        <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
          {showOrders && (
            <Card title="Order statistics" actions={viewAll('/admin/orders')}>
              <div className="grid grid-cols-2 gap-2.5">
                <Metric label="Pending" value={number(now.pending)} icon={Clock} tone="amber" to="/admin/orders?status=pending" />
                <Metric label="In progress" value={number(count(['confirmed', 'processing', 'packed']))} icon={PackageCheck} to="/admin/shipping" />
                <Metric label="Shipped" value={number(count(['shipped']))} icon={Truck} to="/admin/shipping?stage=transit" />
                <Metric label="Completed" value={number(now.completedCount)} icon={CheckCircle2} tone="green" to="/admin/orders?status=delivered" />
                <Metric label="Cancelled" value={number(now.cancelled)} icon={Ban} tone="red" to="/admin/orders?status=cancelled" />
                <Metric label="Pending payments" value={number(now.pendingPayments.length)} icon={Wallet} tone="amber" to="/admin/payments?status=pending" />
              </div>
              <div className="mt-4">
                <BarList items={ORDER_STATUSES.map((status) => ({ key: status, label: statusLabel(status), value: inPeriod.filter((order) => order.orderStatus === status).length })).filter((item) => item.value)} format={number} empty="No orders in this period." />
              </div>
            </Card>
          )}

          {can('inventory.read') && (
            <Card title="Inventory overview" actions={viewAll('/admin/inventory')}>
              <div className="grid grid-cols-2 gap-2.5">
                <Metric label="In stock" value={number(stock.ok)} icon={Boxes} tone="green" to="/admin/inventory" />
                <Metric label="Low stock" value={number(stock.low)} icon={AlertTriangle} tone="amber" to="/admin/inventory?stock=low" />
                <Metric label="Out of stock" value={number(stock.out)} icon={PackageX} tone="red" to="/admin/inventory?stock=out" />
                <Metric label="Not tracked" value={number(stock.untracked)} icon={Package} tone="neutral" />
              </div>
              {live.length > 0 && (
                <div className="mt-4 flex h-2 overflow-hidden rounded-full bg-mist" role="img" aria-label={`In stock ${stock.ok}, low ${stock.low}, out ${stock.out}, not tracked ${stock.untracked}`}>
                  {[['ok', '#16a34a'], ['low', '#f2a600'], ['out', '#e52330'], ['untracked', '#cbd2dc']].map(([key, color]) => stock[key] > 0 && <span key={key} style={{ width: `${(stock[key] / live.length) * 100}%`, background: color }} />)}
                </div>
              )}
              {alerts.length ? (
                <ul className="mt-3 divide-y divide-line/70">
                  {alerts.slice(0, 4).map((product) => (
                    <li key={product.handle} className="flex items-center justify-between gap-3 py-2 text-[13px]">
                      <span className="min-w-0 truncate">{product.title}</span>
                      <StatusBadge status={stockState(product)} label={product.stock === 0 ? 'Out of stock' : `${product.stock} left`} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-[12.5px] text-ink/50">No tracked product is low on stock. Stock is tracked for products with a stock quantity set.</p>
              )}
            </Card>
          )}

          {showOrders && (
            <Card title="Recent transactions" actions={viewAll('/admin/payments')}>
              {transactions.length ? (
                <ul className="divide-y divide-line/70">
                  {transactions.map((event) => (
                    <li key={`${event.order.id}-${event.at}`} className="flex items-center gap-3 py-2.5">
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-mist text-ink/60"><CreditCard size={15} aria-hidden="true" /></span>
                      <span className="min-w-0 flex-1">
                        <Link to={`/admin/orders?open=${event.order.id}`} className="block truncate font-mono text-[12px] font-semibold text-ink hover:text-blue">{event.order.id}</Link>
                        <span className="block truncate text-[11.5px] text-ink/50">{statusLabel(event.order.paymentMethod)} · {dateTime(event.at)}</span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block text-[13px] font-semibold tabular-nums">{aed(event.order.totalAmount)}</span>
                        <StatusBadge status={event.status} />
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="flex flex-col items-center py-8 text-center">
                  <span className="grid size-11 place-items-center rounded-xl border border-line bg-mist text-ink/40"><CreditCard size={20} aria-hidden="true" /></span>
                  <p className="mt-3 text-[13.5px] font-semibold">No transactions yet</p>
                  <p className="mt-0.5 text-[12.5px] text-ink/50">Payments recorded on orders appear here.</p>
                </div>
              )}
            </Card>
          )}
        </div>

        {/* Recent orders and top-selling products */}
        {showOrders && (
          <div className="grid gap-4 xl:grid-cols-12">
            <Card className="xl:col-span-8" title="Recent orders" bodyClass="p-0" actions={viewAll('/admin/orders')}>
              <Table head={['Order ID', 'Customer', 'Date', 'Products', 'Amount', 'Payment', 'Status', '']} minWidth={820}>
                {all.slice(0, 7).map((order) => {
                  const items = order.items ?? [];
                  return (
                    <tr key={order.id} className="hover:bg-mist/50">
                      <td className={`${td} font-mono text-[12px] font-semibold`}>{order.id}</td>
                      <td className={td}>
                        <span className="block max-w-40 truncate font-medium">{order.customer?.name}</span>
                        <span className="block max-w-40 truncate text-[11.5px] text-ink/50">{order.customer?.email}</span>
                      </td>
                      <td className={`${td} whitespace-nowrap text-ink/60`}>{date(order.createdAt)}</td>
                      <td className={`${td} text-ink/70`}>
                        <span className="block max-w-44 truncate">{items[0]?.title ?? '–'}</span>
                        {items.length > 1 && <span className="block text-[11.5px] text-ink/45">+{items.length - 1} more</span>}
                      </td>
                      <td className={`${td} whitespace-nowrap font-semibold tabular-nums`}>{aed(order.totalAmount)}</td>
                      <td className={td}><StatusBadge status={order.paymentStatus ?? 'pending'} /></td>
                      <td className={td}><StatusBadge status={order.orderStatus} /></td>
                      <td className={`${td} text-right`}>
                        <AButton to={`/admin/orders?open=${order.id}`} size="sm" variant="secondary" aria-label={`View order ${order.id}`}><Eye size={14} /> View</AButton>
                      </td>
                    </tr>
                  );
                })}
              </Table>
              {!orders.loading && !all.length && (
                <div className="flex flex-col items-center px-6 py-10 text-center">
                  <span className="grid size-11 place-items-center rounded-xl border border-line bg-mist text-ink/40"><ShoppingCart size={20} aria-hidden="true" /></span>
                  <p className="mt-3 text-[13.5px] font-semibold">No sales data available</p>
                  <p className="mt-0.5 text-[12.5px] text-ink/50">Orders placed on the store appear here.</p>
                </div>
              )}
            </Card>

            <Card className="xl:col-span-4" title="Top selling products" actions={viewAll('/admin/reports?tab=products', 'Report')}>
              {top.length ? (
                <ul className="space-y-3">
                  {top.map((row, index) => {
                    const product = byHandle.get(row.handle);
                    const state = product ? stockState(product) : 'untracked';
                    return (
                      <li key={row.handle} className="flex items-center gap-3">
                        <span className="w-4 shrink-0 text-center text-[12px] font-bold text-ink/35">{index + 1}</span>
                        {product?.image ? (
                          <img src={imageUrl(product.image, 96)} alt="" width="44" height="44" loading="lazy" className="size-11 shrink-0 rounded-lg border border-line/80 bg-white object-contain p-0.5" />
                        ) : (
                          <span className="grid size-11 shrink-0 place-items-center rounded-lg border border-line/80 bg-mist text-ink/30"><Package size={18} aria-hidden="true" /></span>
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-semibold">{row.title}</span>
                          <span className="block text-[11.5px] text-ink/50">
                            {number(row.quantity)} sold · {product ? (state === 'untracked' ? 'Stock not tracked' : `${number(product.stock)} in stock`) : 'Removed product'}
                          </span>
                        </span>
                        <span className="shrink-0 text-[13px] font-bold tabular-nums">{aedShort(row.revenue)}</span>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="flex flex-col items-center py-8 text-center">
                  <span className="grid size-11 place-items-center rounded-xl border border-line bg-mist text-ink/40"><Package size={20} aria-hidden="true" /></span>
                  <p className="mt-3 text-[13.5px] font-semibold">No sales data available</p>
                  <p className="mt-0.5 text-[12.5px] text-ink/50">Best sellers appear once orders come in.</p>
                </div>
              )}
            </Card>
          </div>
        )}
      </div>
    </>
  );
}
