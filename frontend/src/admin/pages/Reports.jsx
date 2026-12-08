import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { ColumnChart } from '../charts';
import ExportMenu from '../ExportMenu';
import { ORDER_STATUSES, SERIES, aed, aedShort, channelSales, countsAsRevenue, growth, inRange, number, orderChannel, previousRange, revenueOf, salesSeries, salesSummary, statusLabel, stockState, topProducts, date } from '../lib';
import { useAdminData } from '../useSession';
import { useSalesOrders } from '../useSalesOrders';
import { Card, ErrorNote, PageHeader, Skeleton, StatCard, Table, Tabs, td } from '../ui';
import DateRange from '../DateRange';
import { useDateRange } from '../useDateRange';

const REPORTS = [['sales', 'Sales'], ['products', 'Products'], ['categories', 'Categories'], ['orders', 'Orders'], ['inventory', 'Inventory'], ['customers', 'Customers']];

function GrowthCell({ value, previous }) {
  const change = growth(value, previous);
  if (change == null) return <span className="text-ink/45">–</span>;
  const Icon = change > 0 ? ArrowUpRight : change < 0 ? ArrowDownRight : Minus;
  return <span className={`inline-flex items-center gap-0.5 font-semibold ${change > 0 ? 'text-success' : change < 0 ? 'text-red' : 'text-ink/55'}`}><Icon size={13} aria-hidden="true" />{change > 0 ? '+' : ''}{change}%</span>;
}

// Money columns go to Excel as numbers; everything else as text.
const money = (label, pick) => ({ label, type: 'number', value: (r) => (pick(r) ?? 0).toFixed(2), display: (r) => aed(pick(r)) });
const count = (label, pick) => ({ label, type: 'number', value: pick });

function ReportTable({ title, head, rows, filename, columns, subtitle, summary }) {
  return (
    <Card title={title} bodyClass="p-0" actions={<ExportMenu size="sm" filename={filename.replace(/\.csv$/, '')} title={title} subtitle={subtitle} rows={rows} columns={columns} summary={summary} />}>
      <Table head={head} minWidth={640}>
        {rows.map((row, index) => (
          <tr key={index} className="hover:bg-mist/60">
            {columns.map((column, col) => (
              <td key={column.label} className={`${td} ${col ? 'font-mono' : ''}`}>{column.display ? column.display(row) : column.value(row)}</td>
            ))}
          </tr>
        ))}
      </Table>
      {!rows.length && <p className="px-4 py-8 text-center text-[13.5px] text-ink/55">No sales data available.</p>}
    </Card>
  );
}

export default function Reports() {
  // Real sales only: orders from the sales launch date on, without test orders.
  const orders = useSalesOrders();
  const catalogue = useAdminData('/products');
  const customers = useAdminData('/customers');
  const dates = useDateRange('30d', orders.salesStart);
  const [params, setParams] = useSearchParams();
  const tab = REPORTS.some(([key]) => key === params.get('tab')) ? params.get('tab') : 'sales';
  const setTab = (value) => setParams({ tab: value }, { replace: true });
  const [rank, setRank] = useState('best');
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
  const prevRange = previousRange(from, to);
  const summary = salesSummary(list);
  const prevSummary = salesSummary((orders.data ?? []).filter((order) => inRange(order.createdAt, prevRange.from, prevRange.to)));
  const range = `${date(from)} – ${date(to)}`;
  const comparison = [
    ['Net revenue', summary.net, prevSummary.net, true],
    ['Gross sales', summary.gross, prevSummary.gross, true],
    ['Discounts', summary.discounts, prevSummary.discounts, true],
    ['Refunds', summary.refunds, prevSummary.refunds, true],
    ['Delivery charges', summary.delivery, prevSummary.delivery, true],
    ['Orders', summary.orders, prevSummary.orders, false],
    ['Average order value', summary.average, prevSummary.average, true],
    ['Units sold', summary.units, prevSummary.units, false],
  ].map(([metric, current, previous, isMoney]) => ({ metric, current, previous, isMoney }));
  const sold = new Map(topProducts(list, 100000).map((row) => [row.handle, row]));
  const productRows = rank === 'best'
    ? [...sold.values()]
    : products.filter((p) => p.status === 'active').map((p) => sold.get(p.handle) ?? { handle: p.handle, title: p.title, sku: p.sku, quantity: 0, revenue: 0 }).sort((a, b) => a.quantity - b.quantity || a.revenue - b.revenue);

  return (
    <>
      <PageHeader title="Reports" description={`Real orders only${orders.salesStart ? `, from the sales launch on ${date(orders.salesStart)}` : ''}. Revenue is the total of orders that were not cancelled or returned: goods after coupons, plus delivery, VAT included.`} actions={<DateRange {...dates} />} />
      <ErrorNote error={orders.error || catalogue.error} onRetry={() => { orders.reload(); catalogue.reload(); }} />
      <div className="mb-4"><Tabs tabs={REPORTS} value={tab} onChange={setTab} /></div>
      {loading ? (
        <Skeleton className="h-96" />
      ) : (
        <div className="space-y-4">
          {tab === 'sales' && (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatCard label="Net revenue" value={aedShort(summary.net)} note={`${counted.length} orders, after discounts and refunds`} />
                <StatCard label="Gross sales" value={aedShort(summary.gross)} note="Goods before coupons" />
                <StatCard label="Total discounts" value={aedShort(summary.discounts)} note="Coupon discounts" />
                <StatCard label="Refunds" value={aedShort(summary.refunds)} note="Returned or refunded orders" />
                <StatCard label="Retail sales" value={aedShort(split.retail)} note="Retail lines, before delivery" />
                <StatCard label="Wholesale sales" value={aedShort(split.wholesale)} note="Wholesale lines, before delivery" />
                <StatCard label="Average order value" value={aed(avg)} />
                <StatCard label="Delivery charges" value={aedShort(summary.delivery)} />
              </div>
              <ReportTable
                title="Sales comparison and growth"
                subtitle={`${range}, compared with ${date(prevRange.from)} – ${date(prevRange.to)}`}
                head={['Measure', 'This period', 'Previous period', 'Growth']}
                rows={comparison}
                filename={`sales-comparison-${from}-to-${to}`}
                columns={[
                  { label: 'Measure', value: (r) => r.metric },
                  { label: 'This period', type: 'number', value: (r) => (r.isMoney ? r.current.toFixed(2) : r.current), display: (r) => (r.isMoney ? aed(r.current) : number(r.current)) },
                  { label: 'Previous period', type: 'number', value: (r) => (r.isMoney ? r.previous.toFixed(2) : r.previous), display: (r) => (r.isMoney ? aed(r.previous) : number(r.previous)) },
                  { label: 'Growth %', type: 'number', value: (r) => growth(r.current, r.previous) ?? '', display: (r) => <GrowthCell value={r.current} previous={r.previous} /> },
                ]}
              />
              <Card title="Retail and wholesale sales" actions={<select aria-label="Group by" value={period} onChange={(event) => setPeriod(event.target.value)} className="h-8 rounded-md border border-line px-2 pr-7 text-[13px]"><option value="day">Daily</option><option value="week">Weekly</option><option value="month">Monthly</option><option value="year">Yearly</option></select>}>
                <ColumnChart caption="Retail and wholesale sales" data={series} series={[{ key: 'retail', label: 'Retail', color: SERIES.retail }, { key: 'wholesale', label: 'Wholesale', color: SERIES.wholesale }]} format={aedShort} />
              </Card>
              <ReportTable
                title="Sales by period"
                head={['Period', 'Orders', 'Revenue', 'Retail', 'Wholesale']}
                rows={series}
                filename={`sales-${period}-${from}-to-${to}`}
                subtitle={range}
                summary={[['Net revenue', aed(summary.net)], ['Orders', number(summary.orders)], ['Average order', aed(summary.average)], ['Discounts', aed(summary.discounts)], ['Refunds', aed(summary.refunds)]]}
                columns={[
                  { label: 'Period', value: (r) => r.label },
                  count('Orders', (r) => r.orders),
                  money('Revenue (AED)', (r) => r.revenue),
                  money('Retail (AED)', (r) => r.retail),
                  money('Wholesale (AED)', (r) => r.wholesale),
                ]}
              />
            </>
          )}

          {tab === 'products' && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[13px] text-ink/60">Show</span>
                {[['best', 'Best-selling'], ['least', 'Least-selling (incl. no sales)']].map(([key, label]) => (
                  <button key={key} type="button" onClick={() => setRank(key)} aria-pressed={rank === key} className={`h-8 rounded-full border px-3 text-[13px] font-semibold ${rank === key ? 'border-brand bg-brand text-white' : 'border-line bg-white text-ink/70 hover:border-brand/40'}`}>{label}</button>
                ))}
              </div>
              <ReportTable
                title={rank === 'best' ? 'Best-selling products' : 'Least-selling products'}
                subtitle={range}
                head={['Product', 'SKU', 'Units sold', 'Revenue']}
                rows={productRows}
                filename={`products-${rank}-selling-${from}-to-${to}`}
                columns={[
                  { label: 'Product', value: (r) => r.title },
                  { label: 'SKU', value: (r) => r.sku ?? '' },
                  count('Units sold', (r) => r.quantity),
                  money('Revenue (AED)', (r) => r.revenue),
                ]}
              />
            </>
          )}

          {tab === 'categories' && (
            <ReportTable
              title="Category performance"
              head={['Category', 'Orders', 'Units sold', 'Revenue']}
              rows={categoryRows}
              subtitle={range}
              filename={`categories-${from}-to-${to}.csv`}
              columns={[
                { label: 'Category', value: (r) => r.name },
                count('Orders', (r) => r.orders),
                count('Units sold', (r) => r.quantity),
                money('Revenue (AED)', (r) => r.revenue),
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
                subtitle={range}
                filename={`orders-by-status-${from}-to-${to}.csv`}
                columns={[
                  { label: 'Status', value: (r) => statusLabel(r.status) },
                  count('Orders', (r) => r.items.length),
                  money('Value (AED)', (r) => r.items.reduce((s, o) => s + o.totalAmount, 0)),
                ]}
              />
              <ReportTable
                title="Orders by emirate"
                head={['Emirate', 'Orders', 'Revenue']}
                rows={Object.entries(Object.groupBy(counted, (o) => o.shippingAddress?.emirate ?? 'Unknown')).map(([emirate, items]) => ({ emirate, items })).sort((a, b) => b.items.length - a.items.length)}
                subtitle={range}
                filename={`orders-by-emirate-${from}-to-${to}.csv`}
                columns={[
                  { label: 'Emirate', value: (r) => r.emirate },
                  count('Orders', (r) => r.items.length),
                  money('Revenue (AED)', (r) => revenueOf(r.items)),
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
                { label: 'Stock', type: 'number', value: (p) => p.stock ?? '', display: (p) => p.stock ?? 'not tracked' },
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
              subtitle={range}
              filename={`customers-${from}-to-${to}.csv`}
              columns={[
                { label: 'Customer', value: (r) => `${r.name} <${r.email}>`, display: (r) => <span><span className="block font-sans font-semibold">{r.name}</span><span className="block font-sans text-[12px] text-ink/55">{r.email}</span></span> },
                { label: 'Type', value: (r) => r.type },
                count('Orders', (r) => r.orders),
                money('Spent (AED)', (r) => r.spent),
              ]}
            />
          )}
          {tab === 'customers' && customers.data && <p className="text-[12.5px] text-ink/55">{number(customers.data.length)} customers in total, {number(customers.data.filter((c) => c.type === 'business').length)} with a business account.</p>}
        </div>
      )}
    </>
  );
}
