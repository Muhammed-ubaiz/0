import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { ColumnChart } from '../charts';
import { ORDER_STATUSES, SERIES, aed, aedShort, channelSales, countsAsRevenue, downloadCsv, inRange, number, orderChannel, revenueOf, salesSeries, statusLabel, stockState, topProducts } from '../lib';
import { useAdminData } from '../useSession';
import { AButton, Card, ErrorNote, PageHeader, Skeleton, StatCard, Table, Tabs, td } from '../ui';
import DateRange from '../DateRange';
import { useDateRange } from '../useDateRange';

const REPORTS = [['sales', 'Sales'], ['products', 'Products'], ['categories', 'Categories'], ['orders', 'Orders'], ['inventory', 'Inventory'], ['customers', 'Customers']];

function ReportTable({ title, head, rows, filename, columns }) {
  return (
    <Card title={title} bodyClass="p-0" actions={<AButton size="sm" variant="secondary" disabled={!rows.length} onClick={() => downloadCsv(filename, rows, columns)}><Download size={14} /> CSV</AButton>}>
      <Table head={head} minWidth={640}>
        {rows.map((row, index) => (
          <tr key={index} className="hover:bg-mist/60">
            {columns.map((column, col) => (
              <td key={column.label} className={`${td} ${col ? 'font-mono' : ''}`}>{column.display ? column.display(row) : column.value(row)}</td>
            ))}
          </tr>
        ))}
      </Table>
      {!rows.length && <p className="px-4 py-8 text-center text-[13.5px] text-ink/55">No data for this period.</p>}
    </Card>
  );
}

export default function Reports() {
  const orders = useAdminData('/orders');
  const catalogue = useAdminData('/products');
  const customers = useAdminData('/customers');
  const dates = useDateRange('30d');
  const [tab, setTab] = useState('sales');
  const [period, setPeriod] = useState('day');
  const { from, to } = dates.range;

  const list = useMemo(() => (orders.data ?? []).filter((order) => inRange(order.createdAt, from, to)), [orders.data, from, to]);
  const counted = list.filter(countsAsRevenue);
  const products = catalogue.data?.products ?? [];
  const categories = catalogue.data?.categories ?? [];
  const productIndex = new Map(products.map((product) => [product.handle, product]));

  const series = useMemo(() => salesSeries(list, period, from, to), [list, period, from, to]);
  const split = channelSales(list);
  const revenue = revenueOf(list);

  const categoryRows = useMemo(() => {
    const map = new Map();
    counted.forEach((order) => (order.items ?? []).forEach((line) => {
      const handle = productIndex.get(line.handle)?.category ?? 'unknown';
      const row = map.get(handle) ?? { name: categories.find((c) => c.handle === handle)?.name ?? 'Removed products', quantity: 0, revenue: 0, orders: new Set() };
      row.quantity += line.quantity;
      row.revenue += line.lineTotal || 0;
      row.orders.add(order.id);
      map.set(handle, row);
    }));
    return [...map.values()].map((row) => ({ ...row, orders: row.orders.size })).sort((a, b) => b.revenue - a.revenue);
    // productIndex and categories derive from catalogue data, which `counted` already depends on through `list`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [counted.length, list, catalogue.data]);

  const loading = orders.loading || catalogue.loading;
  const avg = counted.length ? revenue / counted.length : 0;

  return (
    <>
      <PageHeader title="Reports" description="Revenue is the total of orders that were not cancelled or returned: goods after coupons, plus delivery, VAT included." actions={<DateRange {...dates} />} />
      <ErrorNote error={orders.error || catalogue.error} onRetry={() => { orders.reload(); catalogue.reload(); }} />
      <div className="mb-4"><Tabs tabs={REPORTS} value={tab} onChange={setTab} /></div>
      {loading ? (
        <Skeleton className="h-96" />
      ) : (
        <div className="space-y-4">
          {tab === 'sales' && (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatCard label="Revenue" value={aedShort(revenue)} note={`${counted.length} orders`} />
                <StatCard label="Retail sales" value={aedShort(split.retail)} note="Retail lines, before delivery" />
                <StatCard label="Wholesale sales" value={aedShort(split.wholesale)} note="Wholesale lines, before delivery" />
                <StatCard label="Average order" value={aed(avg)} />
              </div>
              <Card title="Retail and wholesale sales" actions={<select aria-label="Group by" value={period} onChange={(event) => setPeriod(event.target.value)} className="h-8 rounded-md border border-line px-2 pr-7 text-[13px]"><option value="day">Daily</option><option value="week">Weekly</option><option value="month">Monthly</option><option value="year">Yearly</option></select>}>
                <ColumnChart caption="Retail and wholesale sales" data={series} series={[{ key: 'retail', label: 'Retail', color: SERIES.retail }, { key: 'wholesale', label: 'Wholesale', color: SERIES.wholesale }]} format={aedShort} />
              </Card>
              <ReportTable
                title="Sales by period"
                head={['Period', 'Orders', 'Revenue', 'Retail', 'Wholesale']}
                rows={series}
                filename={`sales-${from}-to-${to}.csv`}
                columns={[
                  { label: 'Period', value: (r) => r.label },
                  { label: 'Orders', value: (r) => r.orders },
                  { label: 'Revenue', value: (r) => r.revenue.toFixed(2), display: (r) => aed(r.revenue) },
                  { label: 'Retail', value: (r) => r.retail.toFixed(2), display: (r) => aed(r.retail) },
                  { label: 'Wholesale', value: (r) => r.wholesale.toFixed(2), display: (r) => aed(r.wholesale) },
                ]}
              />
            </>
          )}

          {tab === 'products' && (
            <ReportTable
              title="Product performance"
              head={['Product', 'SKU', 'Units sold', 'Revenue']}
              rows={topProducts(list, 500)}
              filename={`products-${from}-to-${to}.csv`}
              columns={[
                { label: 'Product', value: (r) => r.title },
                { label: 'SKU', value: (r) => r.sku ?? '' },
                { label: 'Units sold', value: (r) => r.quantity },
                { label: 'Revenue', value: (r) => r.revenue.toFixed(2), display: (r) => aed(r.revenue) },
              ]}
            />
          )}

          {tab === 'categories' && (
            <ReportTable
              title="Category performance"
              head={['Category', 'Orders', 'Units sold', 'Revenue']}
              rows={categoryRows}
              filename={`categories-${from}-to-${to}.csv`}
              columns={[
                { label: 'Category', value: (r) => r.name },
                { label: 'Orders', value: (r) => r.orders },
                { label: 'Units sold', value: (r) => r.quantity },
                { label: 'Revenue', value: (r) => r.revenue.toFixed(2), display: (r) => aed(r.revenue) },
              ]}
            />
          )}

          {tab === 'orders' && (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatCard label="Orders placed" value={number(list.length)} />
                <StatCard label="Retail orders" value={number(list.filter((o) => orderChannel(o) === 'retail').length)} />
                <StatCard label="Wholesale orders" value={number(list.filter((o) => orderChannel(o) === 'wholesale').length)} />
                <StatCard label="Cancelled or returned" value={number(list.length - counted.length)} />
              </div>
              <ReportTable
                title="Orders by status"
                head={['Status', 'Orders', 'Value']}
                rows={ORDER_STATUSES.map((status) => ({ status, items: list.filter((o) => o.orderStatus === status) })).filter((r) => r.items.length)}
                filename={`orders-by-status-${from}-to-${to}.csv`}
                columns={[
                  { label: 'Status', value: (r) => statusLabel(r.status) },
                  { label: 'Orders', value: (r) => r.items.length },
                  { label: 'Value', value: (r) => r.items.reduce((s, o) => s + o.totalAmount, 0).toFixed(2), display: (r) => aed(r.items.reduce((s, o) => s + o.totalAmount, 0)) },
                ]}
              />
              <ReportTable
                title="Orders by emirate"
                head={['Emirate', 'Orders', 'Revenue']}
                rows={Object.entries(Object.groupBy(counted, (o) => o.shippingAddress?.emirate ?? 'Unknown')).map(([emirate, items]) => ({ emirate, items })).sort((a, b) => b.items.length - a.items.length)}
                filename={`orders-by-emirate-${from}-to-${to}.csv`}
                columns={[
                  { label: 'Emirate', value: (r) => r.emirate },
                  { label: 'Orders', value: (r) => r.items.length },
                  { label: 'Revenue', value: (r) => revenueOf(r.items).toFixed(2), display: (r) => aed(revenueOf(r.items)) },
                ]}
              />
            </>
          )}

          {tab === 'inventory' && (
            <ReportTable
              title="Inventory (current)"
              head={['Product', 'SKU', 'Type', 'Stock', 'Status']}
              rows={products.filter((p) => p.status !== 'archived').sort((a, b) => (a.stock ?? Infinity) - (b.stock ?? Infinity))}
              filename="inventory-report.csv"
              columns={[
                { label: 'Product', value: (p) => p.title },
                { label: 'SKU', value: (p) => p.sku ?? '' },
                { label: 'Type', value: (p) => p.channel },
                { label: 'Stock', value: (p) => p.stock ?? 'not tracked' },
                { label: 'Status', value: (p) => ({ ok: 'In stock', low: 'Low stock', out: 'Out of stock', untracked: 'Not tracked' })[stockState(p)] },
              ]}
            />
          )}

          {tab === 'customers' && (
            <ReportTable
              title="Customers by spending in this period"
              head={['Customer', 'Type', 'Orders', 'Spent']}
              rows={Object.values(Object.groupBy(counted, (o) => (o.customer?.email ?? '').toLowerCase()))
                .map((items) => ({ name: items[0].customer?.name, email: items[0].customer?.email, type: items.some((o) => o.business) ? 'Business' : 'Retail', orders: items.length, spent: revenueOf(items) }))
                .sort((a, b) => b.spent - a.spent)}
              filename={`customers-${from}-to-${to}.csv`}
              columns={[
                { label: 'Customer', value: (r) => `${r.name} <${r.email}>`, display: (r) => <span><span className="block font-sans font-semibold">{r.name}</span><span className="block font-sans text-[12px] text-ink/55">{r.email}</span></span> },
                { label: 'Type', value: (r) => r.type },
                { label: 'Orders', value: (r) => r.orders },
                { label: 'Spent', value: (r) => r.spent.toFixed(2), display: (r) => aed(r.spent) },
              ]}
            />
          )}
          {tab === 'customers' && customers.data && <p className="text-[12.5px] text-ink/55">{number(customers.data.length)} customers in total, {number(customers.data.filter((c) => c.type === 'business').length)} with a business account.</p>}
        </div>
      )}
    </>
  );
}
