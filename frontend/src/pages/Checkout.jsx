import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { Banknote, Building2, CheckCircle2, Lock, MessageCircle, Store } from 'lucide-react';
import CartPending from '../components/catalog/CartPending';
import CouponField from '../components/catalog/CouponField';
import OrderSummary from '../components/catalog/OrderSummary';
import Button from '../components/ui/Button';
import Field from '../components/ui/Field';
import PageIntro from '../components/ui/PageIntro';
import Seo from '../components/ui/Seo';
import WhatsAppIcon from '../components/ui/WhatsAppIcon';
import { useAuth } from '../context/auth';
import { useCart } from '../context/cart';
import { siteInfo, whatsappLink } from '../data/site';
import { showAlert } from '../lib/alert';
import { api, isApiConfigured } from '../lib/api';
import { formatAED, imageUrl } from '../lib/catalog';
import { totalsFor } from '../lib/pricing';
import { rules, validate } from '../lib/validation';

const EMIRATES = ['Dubai', 'Abu Dhabi', 'Sharjah', 'Ajman', 'Umm Al Quwain', 'Ras Al Khaimah', 'Fujairah'];

const PAYMENTS = [
  { value: 'cash_on_delivery', icon: Banknote, title: 'Cash on delivery', text: 'Pay when your order arrives.' },
  { value: 'bank_transfer', icon: Building2, title: 'Bank transfer', text: 'We’ll send our bank details to confirm your order.' },
];

const PAYMENT_NAMES = Object.fromEntries(PAYMENTS.map(({ value, title }) => [value, title]));

// The methods switched on in the admin settings (both until the settings load).
const offeredPayments = () => PAYMENTS.filter(({ value }) => (value === 'cash_on_delivery' ? siteInfo.payments?.cashOnDelivery : siteInfo.payments?.bankTransfer) !== false);

const CHECKS = {
  firstName: rules.name,
  email: rules.email,
  phone: rules.phone,
  address: rules.address,
};

// Fields in the order they appear, so the first problem gets focus.
const FIELD_ORDER = ['firstName', 'email', 'phone', 'address'];

const newRequestId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

/** The whole order as a WhatsApp message, for when the order API can't be reached. */
function orderMessage(cart, form, total) {
  const address = [form.building, form.address, form.city, form.emirate].map((part) => part.trim()).filter(Boolean).join(', ');
  const sections = [
    ['Hello Ideal Pack, I would like to place this order:'],
    cart.map((item) => `• ${item.quantity} × ${item.title} (${formatAED(item.price * item.quantity)})`),
    [`Total: ${formatAED(total)} (incl. delivery and VAT)`, `Payment: ${PAYMENT_NAMES[form.paymentMethod]}`],
    [
      `Name: ${`${form.firstName} ${form.lastName}`.trim()}`,
      `Phone: ${form.phone.trim()}`,
      `Email: ${form.email.trim()}`,
      `Address: ${address}`,
      ...(form.notes.trim() ? [`Notes: ${form.notes.trim()}`] : []),
    ],
  ];
  return sections.map((lines) => lines.join('\n')).join('\n\n');
}

function Step({ number, title, children }) {
  return (
    <section className="rounded-md border border-line bg-white p-5 sm:p-7">
      <h2 className="flex items-center gap-3 text-xl font-bold">
        <span className="grid size-7 place-items-center rounded-full bg-navy font-mono text-[12px] font-medium text-white">{number}</span>
        {title}
      </h2>
      <div className="mt-5">{children}</div>
    </section>
  );
}

function Confirmation({ order }) {
  const message = `Hello Ideal Pack, I placed order ${order.orderId} for ${formatAED(order.totalAmount)}.`;
  return (
    <div className="shell max-w-xl py-16 text-center lg:py-24">
      <Seo title="Order received" noindex />
      <CheckCircle2 size={52} className="mx-auto text-blue" aria-hidden="true" />
      <h1 className="mt-5 text-4xl font-bold">Thank you for your order</h1>
      <p className="mt-3 text-[16px] leading-relaxed text-ink/75">We’ve received it and will contact you at {order.customer.phone} to arrange delivery.</p>
      <dl className="mt-8 grid grid-cols-2 gap-px overflow-hidden rounded-md border border-line bg-navy/12 text-left">
        <div className="bg-white p-4">
          <dt className="text-[13px] text-ink/70">Order number</dt>
          <dd className="mt-1 font-mono text-[15px] text-navy">{order.orderId}</dd>
        </div>
        <div className="bg-white p-4">
          <dt className="text-[13px] text-ink/70">Total</dt>
          <dd className="mt-1 font-mono text-[15px] text-navy">{formatAED(order.totalAmount)}</dd>
        </div>
      </dl>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Button href={whatsappLink(message)} target="_blank" rel="noreferrer" variant="navy"><MessageCircle size={17} /> Confirm on WhatsApp</Button>
        <Button to="/shop" variant="outline">Continue shopping</Button>
      </div>
    </div>
  );
}

/** Starts fresh for each account: no name, address, coupon or order carries over to the next customer. */
export default function Checkout() {
  const { user } = useAuth();
  return <CheckoutForm key={user?.uid ?? 'guest'} />;
}

function CheckoutForm() {
  const { cart, cartStatus, clearCart, hasWholesale } = useCart();
  const { user, account, canBuyWholesale } = useAuth();
  // Addresses saved on the customer's account fill in the delivery step.
  const savedAddresses = account.profile?.addresses ?? [];
  const applySavedAddress = (id) => {
    const item = savedAddresses.find((entry) => entry.id === id);
    if (!item) return;
    const [first = '', ...rest] = (item.name ?? '').split(' ');
    setForm((current) => ({
      ...current,
      firstName: values.firstName || first,
      lastName: values.lastName || rest.join(' '),
      phone: values.phone || item.phone || '',
      emirate: item.emirate || current.emirate,
      city: item.city ?? '',
      address: item.address ?? '',
      building: item.buildingVilla ?? '',
    }));
    setErrors((current) => ({ ...current, emirate: undefined, address: undefined, firstName: undefined, phone: undefined }));
  };
  const { state, pathname } = useLocation();
  const profile = account.profile;
  // Shop details from an approved or requested business account (customers/{uid}.wholesale).
  const shop = profile?.wholesale?.businessName ? profile.wholesale : null;
  // Wholesale packs in the cart need a signed-in business account with a shop address.
  // Below the store's minimum order (admin settings), the order can't be placed yet.
  const { toMinimum, minOrder } = totalsFor(cart);
  const blocked = (hasWholesale && !canBuyWholesale) || toMinimum > 0;
  // Contact fields start empty (undefined) and show the signed-in customer's details until edited.
  const [form, setForm] = useState({
    firstName: undefined, lastName: undefined, email: undefined, phone: undefined, emirate: 'Dubai', city: '', address: '', building: '', paymentMethod: offeredPayments()[0]?.value ?? 'cash_on_delivery', notes: (state?.uid === user?.uid && state?.note) || '',
  });
  const [accountFirst = '', ...accountRest] = (profile?.name || user?.displayName || '').trim().split(/\s+/);
  const accountDetails = user ? { firstName: accountFirst, lastName: accountRest.join(' '), email: user.email ?? '', phone: profile?.phone ?? '' } : {};
  const values = { ...form, ...Object.fromEntries(['firstName', 'lastName', 'email', 'phone'].map((key) => [key, form[key] ?? accountDetails[key] ?? ''])) };
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [failure, setFailure] = useState(null);
  const [order, setOrder] = useState(null);
  // A coupon the server accepted for this cart: { code, discount }. Re-checked when the order is placed.
  const [appliedCoupon, setCoupon] = useState(null);
  // A discount belongs to the cart it was checked against: if the cart changes, it's dropped
  // (the customer applies the code again and the server re-checks it).
  const cartKey = cart.map((item) => `${item.key}:${item.quantity}`).join('|');
  const coupon = appliedCoupon?.cartKey === cartKey ? appliedCoupon : null;
  // What the server will charge: coupon, delivery and VAT worked out the same way it does.
  const payable = totalsFor(cart, coupon?.discount ?? 0).total;
  const sending = useRef(false);
  // False once this customer has left the page or signed out: a late answer then shows nothing.
  const shown = useRef(false);
  useEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
    };
  }, []);
  // One id per checkout, so a retried or repeated submit can't create a second order.
  const requestId = useRef(null);

  if (order) return <Confirmation order={order} />;
  if (cartStatus !== 'ready') return <><Seo title="Checkout" noindex /><CartPending /></>;
  // While an order is being sent the cart may empty just before the thank-you page shows.
  if (!cart.length && !submitting) return <Navigate to="/cart" replace />;

  const bind = (name) => ({
    name,
    value: values[name],
    error: errors[name],
    onChange: (event) => {
      const { value } = event.target;
      setForm((current) => ({ ...current, [name]: value }));
      if (errors[name]) setErrors((current) => ({ ...current, [name]: undefined }));
    },
  });

  const submit = async (event) => {
    event.preventDefault();
    if (sending.current || blocked) return;

    const found = validate(values, CHECKS);
    setErrors(found);
    const first = FIELD_ORDER.find((name) => found[name]);
    if (first) {
      event.currentTarget.elements.namedItem(first)?.focus();
      return;
    }

    sending.current = true;
    requestId.current ??= newRequestId();
    setFailure(null);
    setSubmitting(true);
    try {
      const data = await api('/api/orders', {
        method: 'POST',
        timeout: 30000,
        token: user ? await user.getIdToken() : undefined,
        headers: { 'Idempotency-Key': requestId.current },
        body: {
          // The server looks up prices itself; it only needs what and how many.
          items: cart.map(({ handle, quantity, mode }) => ({ handle, quantity, mode })),
          couponCode: coupon?.code,
          customer: { name: `${values.firstName} ${values.lastName}`.trim(), email: values.email.trim(), phone: values.phone.trim() },
          shippingAddress: { emirate: form.emirate, city: form.city.trim() || form.emirate, address: form.address.trim(), buildingVilla: form.building.trim() },
          paymentMethod: form.paymentMethod,
          expectedTotal: payable,
          notes: form.notes.trim(),
        },
      });
      if (!data.order?.orderId) throw new Error('No order number returned');
      clearCart();
      if (!shown.current) return;
      setOrder(data.order);
      showAlert({ tone: 'success', title: 'Order placed', text: `Your order number is ${data.order.orderId}.` });
    } catch (error) {
      if (!shown.current) return;
      // 422: the coupon can't be used any more (expired, used up, switched off). Show why and
      // drop it, so the customer can place the order without it.
      if (error.status === 422 && coupon) setCoupon(null);
      const unavailable = error.unavailable !== false;
      let message = [400, 401, 403, 409, 422].includes(error.status) ? error.message : '';
      if (error.status === 422 && coupon) message += ' We’ve removed the coupon: check the new total and place your order again.';
      // Also kept on the page, so the WhatsApp option stays after the pop-up is closed.
      setFailure({ unavailable, message });
      showAlert({
        tone: 'error',
        title: 'Order not placed',
        text: message || 'We couldn’t place your order online, and you have not been charged.',
        action: unavailable ? { label: 'Send order on WhatsApp', href: whatsappLink(orderMessage(cart, values, payable)) } : undefined,
      });
    } finally {
      sending.current = false;
      setSubmitting(false);
    }
  };

  return (
    <>
      <Seo title="Checkout" noindex />
      <PageIntro title="Checkout" crumbs={[{ label: 'Cart', to: '/cart' }, { label: 'Checkout' }]} />
      <form onSubmit={submit} noValidate className="shell grid items-start gap-6 py-8 lg:grid-cols-[1fr_400px] lg:gap-8 lg:py-12">
        <div className="space-y-5">
          {blocked && (
            <div role="alert" className="flex flex-col gap-3 rounded-md border border-blue/30 bg-sky p-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-bold text-navy">Your cart has wholesale packs</p>
                <p className="mt-1 text-[14px] leading-relaxed text-ink/80">
                  {user
                    ? 'Add your shop name and address to your account to buy them, or remove them from your cart.'
                    : 'Sign in with your business account to buy them, or remove them from your cart.'}
                </p>
              </div>
              <Link
                to={user ? '/account' : '/login'}
                state={{ from: pathname }}
                className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-md bg-brand px-5 text-[14px] font-bold text-white hover:bg-navy"
              >
                {user ? <Store size={16} aria-hidden="true" /> : <Lock size={15} aria-hidden="true" />}
                {user ? 'Add shop details' : 'Sign in'}
              </Link>
            </div>
          )}
          {shop && (
            <button
              type="button"
              onClick={() => {
                const [first, ...rest] = (shop.contactName || profile.name || user?.displayName || '').split(' ');
                setForm((current) => ({
                  ...current,
                  firstName: values.firstName || first || '',
                  lastName: values.lastName || rest.join(' '),
                  email: values.email || user?.email || '',
                  phone: values.phone || shop.phone || '',
                  emirate: shop.emirate || current.emirate,
                  city: current.city || shop.area || '',
                  address: current.address || shop.address || '',
                  building: current.building || shop.businessName,
                }));
                setErrors({});
              }}
              className="flex w-full items-center gap-3 rounded-md border border-line bg-white p-4 text-left transition-colors hover:border-blue"
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-md bg-sky text-blue">
                <Store size={18} aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-[14.5px] font-bold text-navy">Use my shop details</span>
                <span className="block truncate text-[13px] text-ink/70">{shop.businessName} · {[shop.area, shop.emirate].filter(Boolean).join(', ')}</span>
              </span>
            </button>
          )}
          <Step number="1" title="Contact details">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="First name" required autoComplete="given-name" {...bind('firstName')} />
              <Field label="Last name" autoComplete="family-name" {...bind('lastName')} />
              <Field label="Email" type="email" required autoComplete="email" inputMode="email" {...bind('email')} />
              <Field label="Phone" type="tel" required autoComplete="tel" inputMode="tel" placeholder="050 123 4567" hint="UAE mobile or landline" {...bind('phone')} />
            </div>
          </Step>

          <Step number="2" title="Delivery address">
            {savedAddresses.length > 0 && (
              <Field as="select" label="Deliver to a saved address" value="" onChange={(event) => applySavedAddress(event.target.value)} className="mb-4">
                <option value="">Choose a saved address…</option>
                {savedAddresses.map((item) => <option key={item.id} value={item.id}>{item.label || 'Address'}: {[item.buildingVilla, item.address, item.emirate].filter(Boolean).join(', ')}</option>)}
              </Field>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field as="select" label="Emirate" required {...bind('emirate')}>
                {EMIRATES.map((emirate) => <option key={emirate}>{emirate}</option>)}
              </Field>
              <Field label="City or area" autoComplete="address-level2" {...bind('city')} />
              <Field label="Street address" required autoComplete="street-address" className="sm:col-span-2" {...bind('address')} />
              <Field label="Building, villa or office" className="sm:col-span-2" {...bind('building')} />
              <Field as="textarea" label="Order notes" maxLength={1000} className="sm:col-span-2" {...bind('notes')} />
            </div>
          </Step>

          <Step number="3" title="Payment">
            <fieldset>
              <legend className="sr-only">Payment method</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                {offeredPayments().map(({ value, icon: Icon, title, text }) => {
                  const active = form.paymentMethod === value;
                  return (
                    <label key={value} className={`flex cursor-pointer gap-3 rounded-lg border p-4 transition-colors ${active ? 'border-blue bg-mist' : 'border-navy/15 hover:border-navy/40'}`}>
                      <input type="radio" name="paymentMethod" value={value} checked={active} onChange={bind('paymentMethod').onChange} className="mt-1 accent-blue" />
                      <span>
                        <span className="flex items-center gap-2 text-[15px] font-semibold text-navy"><Icon size={17} aria-hidden="true" /> {title}</span>
                        <span className="mt-1 block text-[13.5px] text-ink/70">{text}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          </Step>
        </div>

        <div className="lg:sticky lg:top-36">
          <OrderSummary discount={coupon?.discount ?? 0}>
            <ul className="mt-5 max-h-64 space-y-3 overflow-y-auto border-t border-line pt-4">
              {cart.map((item) => (
                <li key={item.key} className="flex items-center gap-3">
                  <img src={imageUrl(item.image, 96)} alt="" width="44" height="44" className="size-11 shrink-0 rounded border border-line object-contain p-0.5" />
                  <span className="line-clamp-1 flex-1 text-[13px] text-navy">{item.quantity} × {item.title}</span>
                  <span className="shrink-0 font-mono text-[12.5px] text-navy">{formatAED(item.price * item.quantity)}</span>
                </li>
              ))}
            </ul>
            {isApiConfigured && <CouponField key={cartKey} cart={cart} cartKey={cartKey} email={values.email} applied={coupon} onApply={setCoupon} />}
            {failure && (
              <div role="alert" className="mt-4 rounded-md border border-red/40 p-3 text-[13.5px] text-ink">
                <p className="font-semibold text-red">
                  {failure.message || 'We couldn’t place your order online, and you have not been charged.'}
                </p>
                {failure.unavailable && (
                  <>
                    <p className="mt-1">Send the same order to us on WhatsApp and our team will confirm it with you.</p>
                    <a
                      href={whatsappLink(orderMessage(cart, values, payable))}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-3 flex h-11 items-center justify-center gap-2 rounded-md bg-whatsapp px-4 text-[14px] font-bold text-white transition-colors hover:bg-whatsapp-dark"
                    >
                      <WhatsAppIcon size={20} /> Send order on WhatsApp
                    </a>
                  </>
                )}
              </div>
            )}
            {toMinimum > 0 && (
              <p role="status" className="mt-4 rounded-md border border-blue/30 bg-sky px-3 py-2.5 text-[13.5px] text-navy">
                The minimum order is <strong>{formatAED(minOrder)}</strong>. Add <strong>{formatAED(toMinimum)}</strong> more to place your order.
              </p>
            )}
            <Button type="submit" variant="red" size="lg" className="mt-5 w-full" disabled={submitting || blocked}>
              {submitting ? 'Placing order…' : `Place order · ${formatAED(payable)}`}
            </Button>
            <p className="mt-3 text-center text-[12.5px] leading-relaxed text-ink/70">
              By placing your order you agree to our <Link to="/terms" className="font-semibold text-blue underline-offset-2 hover:underline">Terms</Link> and{' '}
              <Link to="/refund-policy" className="font-semibold text-blue underline-offset-2 hover:underline">Return &amp; Refund Policy</Link>.
            </p>
            <Link to="/cart" className="mt-3 block text-center text-[14px] font-semibold text-blue hover:text-navy">Back to cart</Link>
          </OrderSummary>
        </div>
      </form>
    </>
  );
}
