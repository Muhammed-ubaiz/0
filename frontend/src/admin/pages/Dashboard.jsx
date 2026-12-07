import { useMemo, useState } from 'react';
import DateRange from '../DateRange';
import { useDateRange } from '../useDateRange';
import { Link } from 'react-router-dom';
import { AlertTriangle, Clock, DollarSign, PackageX, ShoppingBag, ShoppingCart, Store, Users, Warehouse } from 'lucide-react';
import { BarList, ColumnChart } from '../charts';
import { ORDER_STATUSES, SERIES, aed, aedShort, channelSales, dateTime, inRange, number, orderChannel, revenueOf, salesSeries, statusLabel, stockState, topProducts } from '../lib';
import { useAdminData, useSession } from '../useSession';
import { Card, ErrorNote, PageHeader, Skeleton, StatCard, StatusBadge, Table, td } from '../ui';

export default function Dashboard() {
  const { can, staff } = useSession();
  const orders = useAdminData('/orders', { enabled: can('orders.read') });
  const catalogue = useAdminData('/products', { enabled: can('products.read') });
  const customers = useAdminData('/customers', { enabled: can('customers.read') });
  const enquiries = useAdminData('/enquiries', { enabled: can('enquiries.read') });
  const dates = useDateRange();
  const [period, setPeriod] = useState('day');
  const { from, to } = dates.range;

  const inPeriod = useMemo(() => (orders.data ?? []).filter((order) => inRange(order.createdAt, from, to)), [orders.data, from, to]);
  const products = catalogue.data?.products ?? [];
  const live = products.filter((product) => product.status !== 'archived');
  const low = live.filter((product) => stockState(product) === 'low');
  const out = live.filter((product) => stockState(product) === 'out');
  const split = channelSales(inPeriod);
  const series = useMemo(() => salesSeries(inPeriod, period, from, to), [inPeriod, period, from, to]);
  const statusCounts = ORDER_STATUSES.map((status) => ({ key: status, label: statusLabel(status), value: inPeriod.filter((order) => order.orderStatus === status).length })).filter((item) => item.value);

  const showOrders = can('orders.read');
  const loading = (showOrders && orders.loading) || (can('products.read') && catalogue.loading);

  return (
    <>
      <PageHeader
        title={`Welcome${staff?.name ? `, ${staff.name.split(' ')[0]}` : ''}`}
        description="Store performance from live orders and products."
        actions={showOrders && <DateRange {...dates} />}
      />
      <div className="space-y-4">
        <ErrorNote error={orders.error || catalogue.error} onRetry={() => { orders.reload(); catalogue.reload(); }} />

        {loading ? (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">{Array.from({ length: 10 }, (_, i) => <Skeleton key={i} className="h-[92px]" />)}</div>
        ) : (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            {showOrders && (
              <>
                <StatCard label="Total revenue" value={aedShort(revenueOf(inPeriod))} note="Excludes cancelled and returned" icon={DollarSign} />
                <StatCard label="Total orders" value={number(inPeriod.length)} icon={ShoppingCart} to="/admin/orders" />
                <StatCard label="Retail orders" value={number(inPeriod.filter((order) => orderChannel(order) !== 'wholesale').length)} note="Includes mixed carts" icon={ShoppingBag} />
                <StatCard label="Wholesale orders" value={number(inPeriod.filter((order) => orderChannel(order) !== 'retail').length)} note="Includes mixed carts" icon={Warehouse} />
                <StatCard label="Pending orders" value={number((orders.data ?? []).filter((order) => order.orderStatus === 'pending').length)} note="All time, to confirm" icon={Clock} tone="amber" to="/admin/orders?status=pending" />
              </>
            )}
            {can('products.read') && (
              <>
                <StatCard label="Retail products" value={number(live.filter((p) => p.channel !== 'wholesale' && p.status === 'active').length)} note="Active, incl. sold in both" icon={Store} to="/admin/retail-products" />
                <StatCard label="Wholesale products" value={number(live.filter((p) => p.channel !== 'retail' && p.status === 'active').length)} note="Active, incl. sold in both" icon={Warehouse} to="/admin/wholesale-products" />
                <StatCard label="Low stock" value={number(low.length)} icon={AlertTriangle} tone="amber" to="/admin/inventory?stock=low" />
                <StatCard label="Out of stock" value={number(out.length)} icon={PackageX} tone="red" to="/admin/inventory?stock=out" />
              </>
            )}
            {can('customers.read') && <StatCard label="Total customers" value={customers.loading ? '…' : number(customers.data?.length)} icon={Users} to="/admin/customers" />}
          </div>
        )}

        {showOrders && (
          <div className="grid gap-4 xl:grid-cols-3">
            <Card
              className="xl:col-span-2"
              title="Sales"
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
          </div>
        )}

        <div className="grid gap-4 lg:grid-cols-3">
          {showOrders && (
            <Card title="Order status">
              <BarList items={statusCounts} format={number} empty="No orders in this period." />
            </Card>
          )}
          {showOrders && (
            <Card title="Top-selling products">
              <BarList items={topProducts(inPeriod, 6).map((row) => ({ key: row.handle, label: row.title, value: row.revenue }))} format={aedShort} empty="No sales in this period." />
            </Card>
          )}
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
        </div>

        <div className="grid gap-4 xl:grid-cols-3">
          {showOrders && (
            <Card className="xl:col-span-2" title="Recent orders" bodyClass="p-0" actions={<Link to="/admin/orders" className="text-[13px] font-semibold text-blue">All orders</Link>}>
              <Table head={['Order', 'Customer', 'Date', 'Type', 'Total', 'Status']} minWidth={640}>
                {(orders.data ?? []).slice(0, 8).map((order) => (
                  <tr key={order.id} className="hover:bg-mist/60">
                    <td className={`${td} font-mono text-[12.5px]`}><Link to={`/admin/orders?open=${order.id}`} className="font-semibold text-blue hover:underline">{order.id}</Link></td>
                    <td className={td}>{order.customer?.name}</td>
                    <td className={`${td} whitespace-nowrap text-ink/60`}>{dateTime(order.createdAt)}</td>
                    <td className={td}><span className="capitalize">{orderChannel(order)}</span></td>
                    <td className={`${td} font-mono`}>{aed(order.totalAmount)}</td>
                    <td className={td}><StatusBadge status={order.orderStatus} /></td>
                  </tr>
                ))}
              </Table>
              {!orders.loading && !(orders.data ?? []).length && <p className="px-4 py-8 text-center text-[13.5px] text-ink/55">No orders yet.</p>}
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
