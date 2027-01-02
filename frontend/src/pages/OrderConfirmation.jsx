import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircle2, Clock, MessageCircle, PackageSearch, XCircle } from 'lucide-react';
import RequireAuth from '../components/layout/RequireAuth';
import Button from '../components/ui/Button';
import EmptyState from '../components/ui/EmptyState';
import PageSkeleton from '../components/ui/PageSkeleton';
import Seo from '../components/ui/Seo';
import { useAuth } from '../context/auth';
import { useCart } from '../context/cart';
import { whatsappLink } from '../data/site';
import { formatAED } from '../lib/catalog';
import { rememberedOrder } from '../lib/session';

const PAYMENT = {
  cash_on_delivery: { name: 'Cash on delivery', next: 'Please have the amount ready when your order arrives.' },
  bank_transfer: { name: 'Bank transfer', next: 'We’ll send you our bank details to complete the payment.' },
  card: { name: 'Card', next: '' },
};
// A card payment is confirmed by Stripe's webhook, usually within seconds: the page asks the server again meanwhile.
const CHECK_EVERY_MS = 3000;
const CHECKS = 20;
const addressText = (a = {}) => [a.buildingVilla, a.address, a.city, a.emirate].filter(Boolean).join(', ');

/** /order-confirmation/:orderId, shown after checkout. A refresh loads the order from the server again. */
export default function OrderConfirmation() {
  const { user } = useAuth();
  const { orderId } = useParams();
  return <RequireAuth><Confirmation key={`${user?.uid}:${orderId}`} orderId={orderId} /></RequireAuth>;
}

function Confirmation({ orderId }) {
  const { user, loadOrder } = useAuth();
  const { clearCart } = useCart();
  // The order just placed, if it belongs to whoever is signed in now. A card order's payment is
  // always read from the server (never from the page address).
  const remembered = rememberedOrder(user.uid, orderId);
  const handed = remembered?.paymentMethod === 'card' ? null : remembered;
  const [result, setResult] = useState({ order: handed, error: null });
  const waiting = !result.order && !result.error;
  const [checks, setChecks] = useState(0);
  const loaded = result.order;
  const card = loaded?.paymentMethod === 'card';
  const confirming = card && loaded.paymentStatus === 'pending' && loaded.orderStatus === 'pending';
  const paid = card && loaded.paymentStatus === 'paid';
  const notPaid = card && !paid && !confirming;

  useEffect(() => {
    if (!confirming || checks >= CHECKS) return undefined;
    const timer = setTimeout(() => {
      loadOrder(orderId).then(
        (order) => setResult({ order, error: null }),
        () => {},
      ).finally(() => setChecks((count) => count + 1));
    }, CHECK_EVERY_MS);
    return () => clearTimeout(timer);
  }, [confirming, checks, orderId, loadOrder]);

  // The cart was kept while the customer was on Stripe's page; empty it once the payment is confirmed.
  const emptied = useRef(false);
  useEffect(() => {
    if (!paid || emptied.current) return;
    emptied.current = true;
    clearCart();
  }, [paid, clearCart]);

  useEffect(() => {
    if (!waiting) return undefined;
    let active = true;
    loadOrder(orderId).then(
      (order) => active && setResult({ order, error: null }),
      (error) => active && setResult({ order: null, error }),
    );
    return () => {
      active = false;
    };
  }, [waiting, orderId, loadOrder]);

  if (waiting) return <><Seo title="Your order" noindex /><PageSkeleton /></>;
  if (result.error) {
    const missing = result.error.status === 404;
    return (
      <>
        <Seo title="Your order" noindex />
        <EmptyState heading="h1" icon={PackageSearch} title={missing ? 'Order not found' : 'We couldn’t load this order'} text={missing ? 'Check the order number, or see all your orders in your account.' : 'Please try again in a moment, or see your orders in your account.'}>
          {!missing && <Button onClick={() => setResult({ order: null, error: null })}>Try again</Button>}
          <Button to="/account" variant={missing ? 'brand' : 'outline'}>My orders</Button>
        </EmptyState>
      </>
    );
  }

  const { order } = result;
  const payment = PAYMENT[order.paymentMethod] ?? { name: order.paymentMethod, next: '' };
  const contactLine = `We’ll contact you${order.customer?.phone ? ` at ${order.customer.phone}` : ''} to arrange delivery.`;
  const heading = confirming
    ? { Icon: Clock, title: 'Confirming your payment…', text: checks >= CHECKS ? 'We haven’t received the payment confirmation yet. If you completed the payment, it will show here shortly.' : 'This usually takes a few seconds. Please keep this page open.' }
    : notPaid
      ? { Icon: XCircle, title: 'Payment not completed', text: 'You have not been charged, and this order was cancelled. Your cart is still saved, so you can try again.' }
      : { Icon: CheckCircle2, title: 'Thank you for your order', text: paid ? `Your card payment is confirmed. ${contactLine}` : `We’ve received it and will contact you${order.customer?.phone ? ` at ${order.customer.phone}` : ''} to arrange delivery.` };
  const paymentNote = card ? (paid ? 'Paid by card.' : confirming ? 'Waiting for the payment confirmation.' : 'Not paid.') : payment.next;
  const row = 'flex justify-between gap-4';
  return (
    <div className="bg-white">
      <Seo title="Order received" noindex />
      <div className="shell max-w-3xl py-10 lg:py-14">
        <div className="text-center">
          <heading.Icon size={52} className={`mx-auto ${notPaid ? 'text-red' : 'text-blue'}`} aria-hidden="true" />
          <h1 className="mt-4 text-[30px] font-extrabold leading-tight tracking-[-0.02em] sm:text-[38px]">{heading.title}</h1>
          <p role="status" className="mx-auto mt-2 max-w-lg text-[15.5px] leading-relaxed text-ink/75">{heading.text}</p>
          <p className="mt-4 text-[14.5px] text-ink/75">Order number <strong className="font-mono text-navy">{order.orderId}</strong></p>
        </div>

        <div className="mt-8 rounded-md border border-line bg-white">
          <ul className="divide-y divide-line">
            {order.items.map((line) => (
              <li key={`${line.handle}-${line.mode}-${line.variantId ?? ''}`} className="flex justify-between gap-4 px-5 py-3.5 text-[14px]">
                <span className="text-navy">{line.quantity} × {line.title}</span>
                <span className="shrink-0 font-mono text-navy">{formatAED(line.lineTotal)}</span>
              </li>
            ))}
          </ul>
          <dl className="space-y-2 border-t border-line px-5 py-4 text-[14px]">
            <div className={row}><dt className="text-ink/70">Subtotal</dt><dd className="font-mono">{formatAED(order.subtotal)}</dd></div>
            {order.discount > 0 && <div className={`${row} text-success`}><dt>Coupon {order.coupon}</dt><dd className="font-mono">−{formatAED(order.discount)}</dd></div>}
            <div className={row}><dt className="text-ink/70">Delivery</dt><dd className="font-mono">{order.deliveryFee ? formatAED(order.deliveryFee) : 'Free'}</dd></div>
            <div className={row}><dt className="text-ink/70">VAT ({order.vatRate}%{order.pricesIncludeVat === false ? '' : ', included'})</dt><dd className="font-mono">{formatAED(order.vatIncluded)}</dd></div>
            <div className={`${row} border-t border-line pt-3 text-[16px] font-bold text-navy`}><dt>Total</dt><dd className="font-mono">{formatAED(order.totalAmount)}</dd></div>
          </dl>
          <dl className="grid gap-5 border-t border-line px-5 py-4 text-[14px] sm:grid-cols-2">
            <div><dt className="font-semibold text-navy">Deliver to</dt><dd className="mt-1 text-ink/75">{addressText(order.shippingAddress)}</dd></div>
            {order.billingAddress && <div><dt className="font-semibold text-navy">Bill to</dt><dd className="mt-1 text-ink/75">{order.billingAddress.name}, {addressText(order.billingAddress)}</dd></div>}
            <div><dt className="font-semibold text-navy">Payment: {payment.name}</dt><dd className="mt-1 text-ink/75">{paymentNote}</dd></div>
          </dl>
        </div>

        <div className="mt-6 flex flex-wrap justify-center gap-3">
          {confirming && checks >= CHECKS && <Button onClick={() => setChecks(0)}>Check again</Button>}
          {notPaid && <Button to="/checkout">Back to checkout</Button>}
          <Button to="/account">Track this order</Button>
          <Button to="/shop" variant="outline" className="bg-white">Continue shopping</Button>
          <Button href={whatsappLink(`Hello Ideal Pack, I have a question about order ${order.orderId}.`)} target="_blank" rel="noreferrer" variant="outline" className="bg-white"><MessageCircle size={17} aria-hidden="true" /> Ask on WhatsApp</Button>
        </div>
      </div>
    </div>
  );
}
