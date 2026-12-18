import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft, Ban, Check, ChevronRight, CircleAlert, CreditCard, Download, ExternalLink, FileText, Loader2, MapPin, MessageCircle, Package, RefreshCw, RotateCcw, Search, Truck,
} from 'lucide-react';
import { useAuth } from '../../context/auth';
import { useCart } from '../../context/cart';
import { whatsappLink } from '../../data/site';
import { askConfirm, showError, toast } from '../../lib/alert';
import { saveBlob } from '../../lib/api';
import { PLACEHOLDER_IMAGE, formatAED, imageUrl } from '../../lib/catalog';
import Button from '../ui/Button';
import { FILTERS, PAYMENT, PAYMENT_STATUS, STATUS, STATUS_TONE, addressLine, canCancel, itemCount, itemsLabel, lineInfo, when } from './orderInfo';

const PAGE = 8;
const DATES = [
  { key: 'any', label: 'Any time', days: null },
  { key: '30', label: 'Last 30 days', days: 30 },
  { key: '90', label: 'Last 3 months', days: 90 },
  { key: '180', label: 'Last 6 months', days: 180 },
  { key: '365', label: 'Last 12 months', days: 365 },
];

export const StatusPill = ({ status }) => (
  <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-[12.5px] font-bold ${STATUS_TONE[status] ?? 'bg-sky text-blue'}`}>{STATUS[status] ?? status}</span>
);

export function Problem({ error, onRetry }) {
  return (
    <div role="alert" className="rounded-xl border border-red/25 bg-[#fdecee]/40 p-5 text-[14.5px] text-ink/80">
      <p className="flex items-start gap-2 font-semibold text-navy"><CircleAlert size={18} className="mt-0.5 shrink-0 text-red" aria-hidden="true" /> {error.unavailable ? 'Your orders can’t be shown right now.' : error.message}</p>
      {error.unavailable && <p className="mt-1.5">Online ordering isn’t connected at the moment. For an order you placed with us, message our team on WhatsApp.</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={onRetry}><RefreshCw size={15} aria-hidden="true" /> Try again</Button>
        <Button size="sm" variant="outline" href={whatsappLink('Hello Ideal Pack, I have a question about my order.')} target="_blank" rel="noreferrer"><MessageCircle size={15} aria-hidden="true" /> WhatsApp</Button>
      </div>
    </div>
  );
}

/** "Buy again", "Cancel order" and invoice downloads, for one order. */
function useOrderActions(order) {
  const { addToCart } = useCart();
  const { downloadInvoice } = useAuth();
  const [busy, setBusy] = useState('');

  const buyAgain = () => {
    let added = 0;
    order.items.forEach((line) => {
      const { product } = lineInfo(line);
      if (product && addToCart(product, line.quantity, line.mode, line.variantId ?? undefined)) added += 1;
    });
    const missing = order.items.length - added;
    if (missing) toast(added ? `${added} of ${order.items.length} products added. The others aren’t available to order right now.` : 'These products aren’t available to order right now.', { tone: added ? 'info' : 'error' });
  };

  // There is no online cancellation: the request goes to the team, who stop the order.
  const cancel = async () => {
    const ok = await askConfirm({
      title: `Cancel order ${order.orderId}?`,
      message: 'We’ll open WhatsApp with a cancellation request for this order. Our team will confirm once it’s cancelled.',
      confirmLabel: 'Request cancellation',
      cancelLabel: 'Keep order',
      danger: true,
    });
    if (ok) window.open(whatsappLink(`Hello Ideal Pack, please cancel my order ${order.orderId} (placed ${when(order.createdAt)}, ${formatAED(order.totalAmount)}).`), '_blank', 'noopener,noreferrer');
  };

  const download = async (kind = 'invoice') => {
    const doc = kind === 'credit-note' ? order.creditNote : order.invoice;
    if (!doc) return;
    setBusy(kind);
    try {
      saveBlob(await downloadInvoice(order.orderId, kind), `${doc.number}.pdf`);
    } catch (err) {
      showError(err.message, 'Download failed');
    } finally {
      setBusy('');
    }
  };

  return { buyAgain, cancel, download, busy };
}

function Thumb({ image, title, size = 'size-16' }) {
  return (
    <span className={`${size} grid shrink-0 place-items-center overflow-hidden rounded-lg border border-line bg-white`}>
      <img src={imageUrl(image || PLACEHOLDER_IMAGE, 160)} alt={title} loading="lazy" className="size-full object-contain p-1" />
    </span>
  );
}

/** One product of an order: photo, name, SKU, category, quantity and prices. */
function Line({ line, compact = false }) {
  const { image, category } = lineInfo(line);
  return (
    <li className="flex gap-3.5 py-3 first:pt-0 last:pb-0">
      <Thumb image={image} title={line.title} size={compact ? 'size-14' : 'size-16 sm:size-20'} />
      <div className="min-w-0 flex-1">
        <Link to={`/product/${line.handle}`} className="line-clamp-2 text-[14.5px] font-semibold leading-snug text-navy hover:text-blue">{line.title}</Link>
        <p className="mt-0.5 flex flex-wrap gap-x-3 text-[12.5px] text-ink/60">
          {line.sku && <span>SKU <span className="font-mono">{line.sku}</span></span>}
          {category && <span>{category}</span>}
          {line.mode === 'wholesale' && <span className="font-semibold text-blue">Wholesale</span>}
        </p>
        <p className="mt-1 text-[13px] text-ink/75">Qty {line.quantity} × {formatAED(line.price)}</p>
      </div>
      <p className="shrink-0 font-mono text-[14px] font-semibold text-navy">{formatAED(line.lineTotal)}</p>
    </li>
  );
}

function Amounts({ order }) {
  const row = 'flex justify-between gap-4';
  return (
    <dl className="space-y-1.5 text-[14px]">
      <div className={row}><dt className="text-ink/70">Items ({itemCount(order)})</dt><dd className="font-mono">{formatAED(order.subtotal)}</dd></div>
      <div className={row}><dt className="text-ink/70">Shipping</dt><dd className="font-mono">{order.deliveryFee ? formatAED(order.deliveryFee) : 'Free'}</dd></div>
      {order.discount > 0 && <div className={`${row} text-success`}><dt>Discount{order.coupon ? ` (${order.coupon})` : ''}</dt><dd className="font-mono">−{formatAED(order.discount)}</dd></div>}
      {!order.pricesIncludeVat && <div className={row}><dt className="text-ink/70">VAT ({order.vatRate}%)</dt><dd className="font-mono">{formatAED(order.vatIncluded)}</dd></div>}
      <div className={`${row} border-t border-line pt-2 text-[15.5px] font-bold text-navy`}><dt>Order total</dt><dd className="font-mono">{formatAED(order.totalAmount)}</dd></div>
      {order.pricesIncludeVat && order.vatIncluded > 0 && <p className="text-right text-[12px] text-ink/55">Includes {order.vatRate}% VAT of {formatAED(order.vatIncluded)}</p>}
    </dl>
  );
}

/** An order in the list: Amazon-style header, products, money and the actions. */
function OrderCard({ order, onOpen }) {
  const { buyAgain, cancel, download, busy } = useOrderActions(order);
  const head = 'text-[11.5px] font-bold uppercase tracking-[0.06em] text-ink/55';
  return (
    <li className="overflow-hidden rounded-xl border border-line bg-white shadow-card transition-shadow hover:shadow-[0_8px_24px_rgb(0_35_77/0.08)]">
      <div className="grid grid-cols-2 gap-x-6 gap-y-2 border-b border-line bg-sky/40 px-4 py-3 sm:flex sm:flex-wrap sm:items-start sm:px-5">
        <div><p className={head}>Order placed</p><p className="text-[13.5px] text-navy">{when(order.createdAt, true)}</p></div>
        <div><p className={head}>Total</p><p className="font-mono text-[13.5px] font-semibold text-navy">{formatAED(order.totalAmount)}</p></div>
        <div className="col-span-2 min-w-0 sm:col-span-1 sm:max-w-[16rem]"><p className={head}>Ship to</p><p className="truncate text-[13.5px] text-navy">{addressLine(order.shippingAddress)}</p></div>
        <div className="col-span-2 sm:col-span-1 sm:ml-auto sm:text-right"><p className={head}>Order #</p><p className="font-mono text-[13.5px] font-bold text-navy">{order.orderId}</p></div>
      </div>

      <div className="grid gap-5 p-4 sm:p-5 lg:grid-cols-[1fr_220px]">
        <div className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <StatusPill status={order.orderStatus} />
            {order.tracking?.number && <span className="text-[13px] text-ink/65">Tracking {order.tracking.number}</span>}
          </div>
          <ul className="divide-y divide-line">{order.items.map((line) => <Line key={`${line.handle}-${line.mode}-${line.variantId ?? ''}`} line={line} />)}</ul>
          <div className="mt-4 grid gap-3 rounded-lg bg-mist/70 p-3.5 text-[13.5px] sm:grid-cols-2">
            <p className="flex gap-2"><CreditCard size={16} className="mt-0.5 shrink-0 text-blue" aria-hidden="true" /><span><span className="font-semibold text-navy">{PAYMENT[order.paymentMethod] ?? order.paymentMethod}</span><br /><span className="text-ink/65">{PAYMENT_STATUS[order.paymentStatus] ?? order.paymentStatus}</span></span></p>
            <p className="flex gap-2"><MapPin size={16} className="mt-0.5 shrink-0 text-blue" aria-hidden="true" /><span className="text-ink/75">{addressLine(order.shippingAddress)}</span></p>
          </div>
        </div>

        <div className="flex flex-col gap-4">
          <Amounts order={order} />
          <div className="grid gap-2">
            <Button size="sm" onClick={() => onOpen(order.orderId)}>View order details</Button>
            <Button size="sm" variant="outline" onClick={() => onOpen(order.orderId, true)}><Truck size={15} aria-hidden="true" /> Track order</Button>
            <Button size="sm" variant="outline" onClick={buyAgain}><RotateCcw size={15} aria-hidden="true" /> Buy again</Button>
            {order.invoice && (
              <Button size="sm" variant="outline" onClick={() => download('invoice')} disabled={busy === 'invoice'}>
                {busy === 'invoice' ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Download size={15} aria-hidden="true" />} Invoice
              </Button>
            )}
            {canCancel(order.orderStatus) && <Button size="sm" variant="outline" className="text-red hover:border-red" onClick={cancel}><Ban size={15} aria-hidden="true" /> Cancel order</Button>}
          </div>
        </div>
      </div>
    </li>
  );
}

/** Tracking: placed → confirmed → processing → packed → shipped → delivered, with the date of each step reached. */
function Timeline({ order }) {
  const reached = new Map(order.timeline.map((entry) => [entry.status, entry.at]));
  const stopped = ['cancelled', 'returned', 'delivery_failed'].includes(order.orderStatus);
  const current = order.steps.indexOf(order.orderStatus);
  return (
    <ol>
      {order.steps.map((step, index) => {
        const done = reached.has(step) || (!stopped && index <= current);
        const last = index === order.steps.length - 1;
        return (
          <li key={step} className="relative flex gap-3 pb-5 last:pb-0">
            {!last && <span className={`absolute left-[13px] top-7 h-[calc(100%-22px)] w-0.5 ${done && (index < current || reached.has(order.steps[index + 1])) ? 'bg-blue' : 'bg-line'}`} aria-hidden="true" />}
            <span className={`relative grid size-7 shrink-0 place-items-center rounded-full border-2 transition-colors ${done ? 'border-blue bg-blue text-white' : 'border-line bg-white text-ink/30'}`}>
              {done ? <Check size={14} strokeWidth={3} aria-hidden="true" /> : <span className="size-1.5 rounded-full bg-current" />}
            </span>
            <span className="min-w-0 pt-0.5">
              <span className={`block text-[14px] font-semibold ${done ? 'text-navy' : 'text-ink/45'}`}>{STATUS[step]}</span>
              <span className="block text-[12.5px] text-ink/60">{reached.get(step) ? when(reached.get(step), true) : done ? '' : 'Not yet'}</span>
            </span>
          </li>
        );
      })}
      {stopped && (
        <li className="mt-5 flex gap-3">
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-red text-white"><CircleAlert size={15} aria-hidden="true" /></span>
          <span className="pt-0.5">
            <span className="block text-[14px] font-semibold text-red">{STATUS[order.orderStatus]}</span>
            {reached.get(order.orderStatus) && <span className="block text-[12.5px] text-ink/60">{when(reached.get(order.orderStatus), true)}</span>}
          </span>
        </li>
      )}
    </ol>
  );
}

function Panel({ icon: Icon, title, children, id }) {
  return (
    <section id={id} className="rounded-xl border border-line bg-white p-4 shadow-card sm:p-5">
      <h4 className="mb-3 flex items-center gap-2 text-[15px] font-bold text-navy"><Icon size={17} className="text-blue" aria-hidden="true" /> {title}</h4>
      {children}
    </section>
  );
}

function OrderDetail({ orderId, track, onBack }) {
  const { loadOrder } = useAuth();
  const [state, setState] = useState({ status: 'loading', order: null, error: null });
  const fetchOrder = useCallback(() => loadOrder(orderId).then((order) => setState({ status: 'ready', order, error: null }), (error) => setState({ status: 'error', order: null, error })), [loadOrder, orderId]);
  useEffect(() => {
    fetchOrder();
  }, [fetchOrder]);
  useEffect(() => {
    if (track && state.status === 'ready') document.getElementById('order-tracking')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [track, state.status]);
  const load = () => {
    setState({ status: 'loading', order: null, error: null });
    fetchOrder();
  };

  const back = (
    <button type="button" onClick={onBack} className="mb-4 inline-flex items-center gap-1.5 text-[14px] font-semibold text-blue hover:text-navy">
      <ArrowLeft size={16} aria-hidden="true" /> All orders
    </button>
  );
  if (state.status === 'loading') return <div>{back}<Loading text="Loading the order…" /></div>;
  if (state.status === 'error') return <div>{back}<Problem error={state.error} onRetry={load} /></div>;
  return <div>{back}<OrderView order={state.order} /></div>;
}

function OrderView({ order }) {
  const { buyAgain, cancel, download, busy } = useOrderActions(order);
  const docs = [order.invoice && { key: 'invoice', label: 'Invoice', ...order.invoice }, order.creditNote && { key: 'credit-note', label: 'Credit note', ...order.creditNote }].filter(Boolean);
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-line bg-sky/40 p-4 sm:p-5">
        <div>
          <p className="text-[12px] font-bold uppercase tracking-[0.06em] text-ink/55">Order</p>
          <h3 className="font-mono text-[18px] font-bold text-navy">{order.orderId}</h3>
          <p className="text-[13.5px] text-ink/65">Placed {when(order.createdAt, true)} · {itemsLabel(order)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill status={order.orderStatus} />
          <Button size="sm" variant="outline" className="bg-white" onClick={buyAgain}><RotateCcw size={15} aria-hidden="true" /> Buy again</Button>
          {canCancel(order.orderStatus) && <Button size="sm" variant="outline" className="bg-white text-red hover:border-red" onClick={cancel}><Ban size={15} aria-hidden="true" /> Cancel order</Button>}
        </div>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_280px]">
        <div className="min-w-0 space-y-5">
          <Panel icon={Package} title="Products">
            <ul className="divide-y divide-line">{order.items.map((line) => <Line key={`${line.handle}-${line.mode}-${line.variantId ?? ''}`} line={line} />)}</ul>
          </Panel>
          <div className="grid gap-5 sm:grid-cols-2">
            <Panel icon={MapPin} title="Delivery address">
              <p className="text-[14px] leading-relaxed text-ink/75">{addressLine(order.shippingAddress)}</p>
              {order.billingAddress && <p className="mt-3 text-[13.5px] text-ink/70"><span className="font-semibold text-navy">Bill to:</span> {order.billingAddress.name}, {addressLine(order.billingAddress)}</p>}
            </Panel>
            <Panel icon={CreditCard} title="Payment">
              <dl className="space-y-1 text-[14px]">
                <div className="flex justify-between gap-3"><dt className="text-ink/65">Method</dt><dd className="font-semibold text-navy">{PAYMENT[order.paymentMethod] ?? order.paymentMethod}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-ink/65">Status</dt><dd className="font-semibold text-navy">{PAYMENT_STATUS[order.paymentStatus] ?? order.paymentStatus}</dd></div>
              </dl>
            </Panel>
          </div>
          <Panel icon={FileText} title="Order summary">
            <Amounts order={order} />
            <div className="mt-4 border-t border-line pt-4">
              {docs.length ? (
                <ul className="space-y-2">
                  {docs.map((doc) => (
                    <li key={doc.key} className="flex flex-wrap items-center justify-between gap-2 text-[14px]">
                      <span className="text-ink/75">{doc.label} <span className="font-mono font-semibold text-ink">{doc.number}</span> · {when(doc.issuedAt)}</span>
                      <Button size="sm" variant="outline" onClick={() => download(doc.key)} disabled={busy === doc.key}>
                        {busy === doc.key ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Download size={15} aria-hidden="true" />} Download PDF
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[13.5px] text-ink/65">{['cancelled', 'returned'].includes(order.orderStatus) ? 'This order wasn’t invoiced.' : 'Your invoice will be ready here, and emailed to you, once the order is delivered or paid.'}</p>
              )}
            </div>
          </Panel>
        </div>

        <div className="lg:sticky lg:top-36 lg:self-start">
          <Panel icon={Truck} title="Order timeline" id="order-tracking">
            <Timeline order={order} />
            {order.tracking && (
              <div className="mt-4 rounded-lg bg-sky px-3 py-2.5 text-[13.5px]">
                <p className="font-semibold text-navy">{order.tracking.carrier || 'Courier'}</p>
                {order.tracking.url ? (
                  <a href={order.tracking.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-blue hover:text-navy">{order.tracking.number} <ExternalLink size={12} aria-hidden="true" /></a>
                ) : (
                  <p className="font-mono">{order.tracking.number}</p>
                )}
              </div>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}

export const Loading = ({ text }) => <p className="flex items-center gap-2 py-6 text-[14.5px] text-ink/75"><Loader2 size={17} className="animate-spin" aria-hidden="true" /> {text}</p>;

export function NoOrders() {
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed border-line px-6 py-12 text-center">
      <span className="grid size-14 place-items-center rounded-full bg-sky text-blue"><Package size={24} aria-hidden="true" /></span>
      <p className="mt-3 text-[17px] font-bold text-navy">No orders yet</p>
      <p className="mt-1 max-w-sm text-[14px] text-ink/70">Orders you place while signed in appear here, with their delivery status and invoices.</p>
      <Button to="/shop" className="mt-4">Start shopping</Button>
    </div>
  );
}

/**
 * Every order of the signed-in customer (`orders` comes from the order server, for this account only),
 * with status tabs, search, date range, sorting and "Load more". ?order=ID opens one; &track=1 jumps
 * to its timeline.
 */
export default function AccountOrders({ orders }) {
  const [params, setParams] = useSearchParams();
  const open = params.get('order');
  // ?status=delivered (from the overview's counts) opens the list with that filter.
  const [filter, setFilter] = useState(() => (FILTERS.some((f) => f.key === params.get('status')) ? params.get('status') : 'all'));
  const [query, setQuery] = useState('');
  const [range, setRange] = useState('any');
  const [sort, setSort] = useState('newest');
  const [shown, setShown] = useState(PAGE);
  // Date ranges count back from when the page opened.
  const [now] = useState(() => Date.now());

  const show = (orderId, track = false) => {
    const next = new URLSearchParams(params);
    if (orderId) next.set('order', orderId);
    else next.delete('order');
    if (track) next.set('track', '1');
    else next.delete('track');
    setParams(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const list = orders.list;
  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.key, list.filter((o) => f.match(o.orderStatus)).length])), [list]);
  const results = useMemo(() => {
    const words = query.trim().toLowerCase();
    const days = DATES.find((d) => d.key === range)?.days;
    const since = days ? now - days * 86400000 : null;
    const match = FILTERS.find((f) => f.key === filter).match;
    return list
      .filter((o) => match(o.orderStatus))
      .filter((o) => !since || Date.parse(o.createdAt) >= since)
      .filter((o) => !words || o.orderId.toLowerCase().includes(words) || o.items.some((line) => line.title.toLowerCase().includes(words) || (line.sku ?? '').toLowerCase().includes(words)))
      .sort((a, b) => (sort === 'newest' ? -1 : 1) * String(a.createdAt).localeCompare(String(b.createdAt)));
  }, [list, filter, query, range, sort, now]);

  // Any change of filter starts from the first page again.
  const reset = (setter) => (value) => {
    setter(value);
    setShown(PAGE);
  };

  if (open) return <OrderDetail key={open} orderId={open} track={params.get('track') === '1'} onBack={() => show(null)} />;
  if (orders.status === 'loading') return <Loading text="Loading your orders…" />;
  if (orders.status === 'error') return <Problem error={orders.error} onRetry={orders.reload} />;
  if (!list.length) return <NoOrders />;

  const control = 'h-10 rounded-lg border border-line bg-white px-3 text-[14px] text-navy transition-colors hover:border-navy/30 focus:border-blue focus:outline-none';
  return (
    <div>
      <div role="tablist" aria-label="Order status" className="-mx-1 flex flex-wrap gap-1.5 px-1">
        {FILTERS.map((f) => {
          const active = filter === f.key;
          return (
            <button
              key={f.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => reset(setFilter)(f.key)}
              className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13.5px] font-semibold transition-colors ${active ? 'border-brand bg-brand text-white' : 'border-line bg-white text-navy hover:border-navy/30 hover:bg-mist'}`}
            >
              {f.label}
              <span className={`rounded-full px-1.5 text-[11.5px] ${active ? 'bg-white/20' : 'bg-mist text-ink/60'}`}>{counts[f.key]}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-4 grid gap-2.5 sm:grid-cols-[1fr_auto_auto]">
        <label className="relative">
          <span className="sr-only">Search orders</span>
          <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink/45" aria-hidden="true" />
          <input type="search" value={query} onChange={(event) => reset(setQuery)(event.target.value)} placeholder="Search by order number or product" className={`${control} w-full pl-9`} />
        </label>
        <label>
          <span className="sr-only">Order date</span>
          <select value={range} onChange={(event) => reset(setRange)(event.target.value)} className={`${control} w-full`}>
            {DATES.map((d) => <option key={d.key} value={d.key}>{d.label}</option>)}
          </select>
        </label>
        <label>
          <span className="sr-only">Sort</span>
          <select value={sort} onChange={(event) => setSort(event.target.value)} className={`${control} w-full`}>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </select>
        </label>
      </div>

      <p className="mt-4 text-[13.5px] text-ink/65">{results.length} {results.length === 1 ? 'order' : 'orders'}{filter !== 'all' || query || range !== 'any' ? ' match' : ''}</p>
      {results.length ? (
        <ul className="mt-3 space-y-4">{results.slice(0, shown).map((order) => <OrderCard key={order.orderId} order={order} onOpen={show} />)}</ul>
      ) : (
        <div className="mt-3 rounded-xl border border-dashed border-line px-6 py-10 text-center text-[14px] text-ink/70">
          No orders match.{' '}
          <button type="button" className="font-semibold text-blue hover:text-navy" onClick={() => { setFilter('all'); setQuery(''); setRange('any'); setShown(PAGE); }}>Show all orders</button>
        </div>
      )}
      {results.length > shown && (
        <div className="mt-5 text-center">
          <Button variant="outline" onClick={() => setShown((n) => n + PAGE)}>Load more orders <ChevronRight size={16} className="rotate-90" aria-hidden="true" /></Button>
        </div>
      )}
    </div>
  );
}
