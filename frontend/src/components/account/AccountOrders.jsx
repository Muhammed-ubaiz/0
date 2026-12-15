import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Check, ChevronRight, CircleAlert, Download, ExternalLink, FileText, Loader2, MessageCircle, Package, RefreshCw, Truck } from 'lucide-react';
import { useAuth } from '../../context/auth';
import { whatsappLink } from '../../data/site';
import { saveBlob } from '../../lib/api';
import { formatAED } from '../../lib/catalog';
import Button from '../ui/Button';

// What each order status means to a customer.
const LABELS = {
  pending: 'Order received',
  confirmed: 'Confirmed',
  processing: 'Being prepared',
  packed: 'Packed',
  shipped: 'On the way',
  delivered: 'Delivered',
  delivery_failed: 'Delivery attempt failed',
  cancelled: 'Cancelled',
  returned: 'Returned',
};
const TONES = {
  delivered: 'bg-[#e9f7ef] text-success',
  cancelled: 'bg-[#fdecee] text-red',
  returned: 'bg-[#fdecee] text-red',
  delivery_failed: 'bg-[#fdecee] text-red',
  pending: 'bg-[#fff4dc] text-[#8a5a00]',
};
const PAYMENT = { cash_on_delivery: 'Cash on delivery', bank_transfer: 'Bank transfer' };
const date = (iso, time = false) => (iso ? new Date(iso).toLocaleString('en-AE', time ? { dateStyle: 'medium', timeStyle: 'short' } : { dateStyle: 'medium' }) : '');

const StatusPill = ({ status }) => (
  <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[12.5px] font-bold ${TONES[status] ?? 'bg-sky text-blue'}`}>{LABELS[status] ?? status}</span>
);

function Problem({ error, onRetry }) {
  return (
    <div role="alert" className="rounded-md border border-red/25 bg-[#fdecee]/50 p-5 text-[14.5px] text-ink/80">
      <p className="flex items-start gap-2 font-semibold text-navy"><CircleAlert size={18} className="mt-0.5 shrink-0 text-red" aria-hidden="true" /> {error.unavailable ? 'Your orders can’t be shown right now.' : error.message}</p>
      {error.unavailable && <p className="mt-1.5">Online ordering isn’t connected at the moment. For an order you placed with us, message our team on WhatsApp.</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={onRetry}><RefreshCw size={15} aria-hidden="true" /> Try again</Button>
        <Button size="sm" variant="outline" href={whatsappLink('Hello Ideal Pack, I have a question about my order.')} target="_blank" rel="noreferrer"><MessageCircle size={15} aria-hidden="true" /> WhatsApp</Button>
      </div>
    </div>
  );
}

/** Tracking: the usual steps, ticked as the order moves along. */
function Timeline({ order }) {
  const reached = new Map(order.timeline.map((entry) => [entry.status, entry.at]));
  const stopped = ['cancelled', 'returned', 'delivery_failed'].includes(order.orderStatus);
  const current = order.steps.indexOf(order.orderStatus);
  return (
    <ol className="space-y-0">
      {order.steps.map((step, index) => {
        const done = reached.has(step) || (!stopped && index <= current);
        const last = index === order.steps.length - 1;
        return (
          <li key={step} className="relative flex gap-3 pb-5 last:pb-0">
            {!last && <span className={`absolute left-[11px] top-6 h-[calc(100%-18px)] w-0.5 ${done && index < current ? 'bg-blue' : 'bg-line'}`} aria-hidden="true" />}
            <span className={`relative grid size-6 shrink-0 place-items-center rounded-full border-2 ${done ? 'border-blue bg-blue text-white' : 'border-line bg-white'}`}>
              {done && <Check size={13} strokeWidth={3} aria-hidden="true" />}
            </span>
            <span className="min-w-0 pt-0.5">
              <span className={`block text-[14px] font-semibold ${done ? 'text-navy' : 'text-ink/50'}`}>{LABELS[step]}</span>
              {reached.get(step) && <span className="block text-[12.5px] text-ink/60">{date(reached.get(step), true)}</span>}
            </span>
          </li>
        );
      })}
      {stopped && (
        <li className="flex gap-3 pt-5">
          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-red text-white"><CircleAlert size={14} aria-hidden="true" /></span>
          <span className="pt-0.5">
            <span className="block text-[14px] font-semibold text-red">{LABELS[order.orderStatus]}</span>
            {reached.get(order.orderStatus) && <span className="block text-[12.5px] text-ink/60">{date(reached.get(order.orderStatus), true)}</span>}
          </span>
        </li>
      )}
    </ol>
  );
}

/** Download buttons for the order's invoice and credit note, once issued. */
function Documents({ order }) {
  const { downloadInvoice } = useAuth();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const docs = [order.invoice && { key: 'invoice', label: 'Invoice', ...order.invoice }, order.creditNote && { key: 'credit-note', label: 'Credit note', ...order.creditNote }].filter(Boolean);
  const download = async (doc) => {
    setBusy(doc.key);
    setError('');
    try {
      saveBlob(await downloadInvoice(order.orderId, doc.key), `${doc.number}.pdf`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  };
  return (
    <div className="rounded-md border border-line p-4 text-[14px]">
      <p className="flex items-center gap-2 font-semibold text-navy"><FileText size={16} className="text-blue" aria-hidden="true" /> Invoice</p>
      {docs.length ? (
        <ul className="mt-2 space-y-2">
          {docs.map((doc) => (
            <li key={doc.key} className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-ink/75">{doc.label} <span className="font-mono font-semibold text-ink">{doc.number}</span> · {date(doc.issuedAt)}</span>
              <Button size="sm" variant="outline" onClick={() => download(doc)} disabled={busy === doc.key}>
                {busy === doc.key ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Download size={15} aria-hidden="true" />} Download PDF
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-ink/65">{['cancelled', 'returned'].includes(order.orderStatus) ? 'This order wasn’t invoiced.' : 'Your invoice will be ready here, and emailed to you, once the order is delivered or paid.'}</p>
      )}
      {error && <p role="alert" className="mt-2 text-[13px] text-red">{error}</p>}
    </div>
  );
}

function OrderDetail({ orderId, onBack }) {
  const { loadOrder } = useAuth();
  const [state, setState] = useState({ status: 'loading', order: null, error: null });
  // The effect only starts the request; state changes in its callbacks.
  const fetchOrder = useCallback(() => loadOrder(orderId).then((order) => setState({ status: 'ready', order, error: null }), (error) => setState({ status: 'error', order: null, error })), [loadOrder, orderId]);
  useEffect(() => {
    fetchOrder();
  }, [fetchOrder]);
  const load = () => {
    setState({ status: 'loading', order: null, error: null });
    fetchOrder();
  };

  const back = (
    <button type="button" onClick={onBack} className="mb-4 inline-flex items-center gap-1.5 text-[14px] font-semibold text-blue hover:text-navy">
      <ArrowLeft size={16} aria-hidden="true" /> All orders
    </button>
  );
  if (state.status === 'loading') return <div>{back}<p className="flex items-center gap-2 text-[14.5px] text-ink/75"><Loader2 size={17} className="animate-spin" aria-hidden="true" /> Loading the order…</p></div>;
  if (state.status === 'error') return <div>{back}<Problem error={state.error} onRetry={load} /></div>;
  const { order } = state;
  const a = order.shippingAddress ?? {};
  return (
    <div>
      {back}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-mono text-[17px] font-bold text-navy">{order.orderId}</h3>
          <p className="text-[13.5px] text-ink/65">Placed {date(order.createdAt, true)}</p>
        </div>
        <StatusPill status={order.orderStatus} />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_260px]">
        <div className="space-y-5">
          <div className="overflow-hidden rounded-md border border-line">
            <ul className="divide-y divide-line">
              {order.items.map((line) => (
                <li key={`${line.handle}-${line.mode}`} className="flex items-center justify-between gap-3 px-4 py-3 text-[14px]">
                  <span className="min-w-0">
                    <Link to={`/product/${line.handle}`} className="line-clamp-2 font-semibold text-navy hover:text-blue">{line.title}</Link>
                    <span className="text-[12.5px] text-ink/60">{line.quantity} × {formatAED(line.price)}{line.mode === 'wholesale' ? ' · wholesale' : ''}</span>
                  </span>
                  <span className="shrink-0 font-mono text-[13.5px] text-navy">{formatAED(line.lineTotal)}</span>
                </li>
              ))}
            </ul>
            <dl className="space-y-1.5 border-t border-line bg-mist/50 px-4 py-3 text-[14px]">
              <div className="flex justify-between"><dt className="text-ink/70">Subtotal</dt><dd className="font-mono">{formatAED(order.subtotal)}</dd></div>
              {order.discount > 0 && <div className="flex justify-between text-success"><dt>Coupon {order.coupon}</dt><dd className="font-mono">−{formatAED(order.discount)}</dd></div>}
              <div className="flex justify-between"><dt className="text-ink/70">Delivery</dt><dd className="font-mono">{order.deliveryFee ? formatAED(order.deliveryFee) : 'Free'}</dd></div>
              {!order.pricesIncludeVat && <div className="flex justify-between"><dt className="text-ink/70">VAT ({order.vatRate}%)</dt><dd className="font-mono">{formatAED(order.vatIncluded)}</dd></div>}
              <div className="flex justify-between border-t border-line pt-2 text-[15px] font-bold text-navy"><dt>Total</dt><dd className="font-mono">{formatAED(order.totalAmount)}</dd></div>
              {order.pricesIncludeVat && order.vatIncluded > 0 && <p className="text-right text-[12.5px] text-ink/60">Includes {order.vatRate}% VAT of {formatAED(order.vatIncluded)}</p>}
            </dl>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-md border border-line p-4 text-[14px]">
              <p className="font-semibold text-navy">Delivery address</p>
              <p className="mt-1 text-ink/75">{[a.buildingVilla, a.address, a.city, a.emirate].filter(Boolean).join(', ')}</p>
            </div>
            <div className="rounded-md border border-line p-4 text-[14px]">
              <p className="font-semibold text-navy">Payment</p>
              <p className="mt-1 text-ink/75">{PAYMENT[order.paymentMethod] ?? order.paymentMethod} · {order.paymentStatus === 'paid' ? 'Paid' : order.paymentStatus === 'refunded' ? 'Refunded' : 'Not paid yet'}</p>
            </div>
          </div>
          <Documents order={order} />
        </div>

        <aside className="rounded-md border border-line p-4">
          <p className="mb-3 flex items-center gap-2 font-semibold text-navy"><Truck size={17} className="text-blue" aria-hidden="true" /> Tracking</p>
          <Timeline order={order} />
          {order.tracking && (
            <div className="mt-4 rounded-md bg-sky px-3 py-2.5 text-[13.5px]">
              <p className="font-semibold text-navy">{order.tracking.carrier || 'Courier'}</p>
              {order.tracking.url ? (
                <a href={order.tracking.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-blue hover:text-navy">{order.tracking.number} <ExternalLink size={12} aria-hidden="true" /></a>
              ) : (
                <p className="font-mono">{order.tracking.number}</p>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

/** The customer's orders; ?order=ID opens one with its tracking. */
export default function AccountOrders() {
  const { loadOrders } = useAuth();
  const [params, setParams] = useSearchParams();
  const open = params.get('order');
  const [state, setState] = useState({ status: 'loading', orders: [], error: null });
  const fetchOrders = useCallback(() => loadOrders().then((orders) => setState({ status: 'ready', orders, error: null }), (error) => setState({ status: 'error', orders: [], error })), [loadOrders]);
  useEffect(() => {
    if (!open) fetchOrders();
  }, [open, fetchOrders]);
  const load = () => {
    setState({ status: 'loading', orders: [], error: null });
    fetchOrders();
  };

  const show = (orderId) => {
    const next = new URLSearchParams(params);
    if (orderId) next.set('order', orderId);
    else next.delete('order');
    setParams(next);
  };

  if (open) return <OrderDetail orderId={open} onBack={() => show(null)} />;
  if (state.status === 'loading') return <p className="flex items-center gap-2 text-[14.5px] text-ink/75"><Loader2 size={17} className="animate-spin" aria-hidden="true" /> Loading your orders…</p>;
  if (state.status === 'error') return <Problem error={state.error} onRetry={load} />;
  if (!state.orders.length) {
    return (
      <div className="flex flex-col items-center rounded-md border border-dashed border-line px-6 py-12 text-center">
        <span className="grid size-12 place-items-center rounded-full bg-sky text-blue"><Package size={22} aria-hidden="true" /></span>
        <p className="mt-3 text-[16px] font-bold text-navy">No orders yet</p>
        <p className="mt-1 max-w-sm text-[14px] text-ink/70">Orders you place while signed in appear here, with their delivery status.</p>
        <Button to="/shop" className="mt-4">Start shopping</Button>
      </div>
    );
  }
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-md border border-line">
      {state.orders.map((order) => (
        <li key={order.orderId}>
          <button type="button" onClick={() => show(order.orderId)} className="flex w-full flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-3.5 text-left transition-colors hover:bg-mist/60">
            <span className="min-w-0 flex-1">
              <span className="block font-mono text-[14px] font-bold text-navy">{order.orderId}</span>
              <span className="block text-[13px] text-ink/65">{date(order.createdAt)} · {order.items.reduce((sum, line) => sum + line.quantity, 0)} items</span>
            </span>
            <StatusPill status={order.orderStatus} />
            <span className="w-24 text-right font-mono text-[14px] font-semibold text-navy">{formatAED(order.totalAmount)}</span>
            <ChevronRight size={17} className="text-ink/35" aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  );
}
