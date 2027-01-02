import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Banknote, Building2, CreditCard, Store, Truck } from 'lucide-react';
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
import { askConfirm, showAlert, toast } from '../lib/alert';
import { refreshStorefront } from '../data/runtime';
import { api, isApiConfigured } from '../lib/api';
import { formatAED, imageUrl } from '../lib/catalog';
import { cartKeyOf, orderLines, totalsFor } from '../lib/pricing';
import { lineTotal } from '../lib/productData';
import { rememberOrder, withToken } from '../lib/session';
import { EMIRATES, rules, validate } from '../lib/validation';

const PAYMENTS = [
  { value: 'cash_on_delivery', icon: Banknote, title: 'Cash on delivery', text: 'Pay when your order arrives.' },
  { value: 'bank_transfer', icon: Building2, title: 'Bank transfer', text: 'We’ll send our bank details to confirm your order.' },
  { value: 'card', icon: CreditCard, title: 'Card payment', text: 'Pay by card on Stripe’s secure payment page.' },
];

const PAYMENT_NAMES = Object.fromEntries(PAYMENTS.map(({ value, title }) => [value, title]));

// The methods switched on in the admin settings (cash and transfer until the settings load). Card
// only when the server says Stripe is set up.
const SWITCHES = { cash_on_delivery: 'cashOnDelivery', bank_transfer: 'bankTransfer' };
const offeredPayments = () => PAYMENTS.filter(({ value }) => (value === 'card' ? siteInfo.payments?.card === true : siteInfo.payments?.[SWITCHES[value]] !== false));

const CHECKS = {
  firstName: rules.name,
  email: rules.email,
  phone: rules.phone,
  city: rules.city,
  address: rules.address,
  terms: (value) => (value ? '' : 'Please accept the terms to place your order.'),
};

// Only checked when the customer is billed somewhere else.
const BILLING_CHECKS = {
  billingName: rules.name,
  billingCity: rules.city,
  billingAddress: rules.address,
};

// Fields in the order they appear, so the first problem gets focus.
const FIELD_ORDER = ['firstName', 'email', 'phone', 'city', 'address', 'billingName', 'billingCity', 'billingAddress', 'terms'];

const newRequestId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

/** Building and flat or office, saved together on the order. */
const buildingLine = ({ building, unit }) => [building.trim(), unit.trim()].filter(Boolean).join(', ');

/** The whole order as a WhatsApp message, for when the order API can't be reached. */
function orderMessage(cart, form, total, vatRate) {
  const address = [buildingLine(form), form.address, form.city, form.emirate].map((part) => part.trim()).filter(Boolean).join(', ');
  const sections = [
    ['Hello Ideal Pack, I would like to place this order:'],
    cart.map((item) => `• ${item.quantity} × ${item.title}${item.variantName ? `, ${item.variantName}` : ''} (${formatAED(lineTotal(item.price, item.quantity))})`),
    [`Total: ${formatAED(total)} (incl. delivery${vatRate > 0 ? ' and VAT' : ''})`, `Payment: ${PAYMENT_NAMES[form.paymentMethod]}`],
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
      unit: '',
    }));
    setErrors((current) => ({ ...current, city: undefined, address: undefined, firstName: undefined, phone: undefined }));
  };
  const { state, search } = useLocation();
  const navigate = useNavigate();
  const profile = account.profile;
  // Shop details from an approved or requested business account (customers/{uid}.wholesale).
  const shop = profile?.wholesale?.businessName ? profile.wholesale : null;
  // Wholesale packs in the cart need a signed-in business account with a shop address.
  // Below the store's minimum order (admin settings), the order can't be placed yet.
  const { toMinimum, minOrder } = totalsFor(cart);
  const needsWholesale = hasWholesale && !canBuyWholesale;
  const blocked = needsWholesale || toMinimum > 0;
  const soldOut = cart.filter((item) => !item.in_stock);
  // The address marked as default on the account page is filled in until the customer changes it.
  const usual = savedAddresses.find((item) => item.isDefault);
  // Contact and address fields start empty (undefined) and show the signed-in customer's details until edited.
  const [form, setForm] = useState({
    firstName: undefined, lastName: undefined, email: undefined, phone: undefined, emirate: undefined, city: undefined, address: undefined, building: undefined, unit: '',
    billingSame: true, billingName: '', billingEmirate: 'Dubai', billingCity: '', billingAddress: '', billingBuilding: '', terms: false, paymentMethod: offeredPayments()[0]?.value ?? 'cash_on_delivery', notes: (state?.uid === user?.uid && state?.note) || '',
  });
  const [accountFirst = '', ...accountRest] = (profile?.name || user?.displayName || '').trim().split(/\s+/);
  const accountDetails = user ? { firstName: accountFirst, lastName: accountRest.join(' '), email: user.email ?? '', phone: profile?.phone ?? '' } : {};
  const addressDetails = { emirate: usual?.emirate || 'Dubai', city: usual?.city ?? '', address: usual?.address ?? '', building: usual?.buildingVilla ?? '' };
  const filled = { ...accountDetails, ...addressDetails };
  const values = { ...form, ...Object.fromEntries(['firstName', 'lastName', 'email', 'phone', 'emirate', 'city', 'address', 'building'].map((key) => [key, form[key] ?? filled[key] ?? ''])) };
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  // Set once the order is saved, so the emptied cart doesn't send the customer to the cart page.
  const [placed, setPlaced] = useState(false);
  const [failure, setFailure] = useState(null);
  // A coupon the server accepted for this cart: { code, discount }. Re-checked when the order is placed.
  const [appliedCoupon, setCoupon] = useState((state?.uid === user?.uid && state?.coupon) || null);
  // A discount belongs to the cart it was checked against: if the cart changes, it's dropped
  // (the customer applies the code again and the server re-checks it).
  const cartKey = cartKeyOf(cart);
  const coupon = appliedCoupon?.cartKey === cartKey ? appliedCoupon : null;
  // What the server will charge: coupon, delivery and VAT worked out the same way it does.
  const { total: payable, delivery: deliveryFee, vatRate } = totalsFor(cart, coupon?.discount ?? 0);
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
  // Back from Stripe's page without paying (cancel_url): nothing was charged, and the cart is still here.
  const cancelledPayment = new URLSearchParams(search).get('payment') === 'cancelled';
  useEffect(() => {
    if (cancelledPayment) toast('Card payment cancelled. You have not been charged.');
  }, [cancelledPayment]);

  if (cartStatus !== 'ready') return <><Seo title="Checkout" noindex /><CartPending /></>;
  // After an order the cart empties just before the confirmation page shows.
  if (!cart.length && !submitting && !placed) return <Navigate to="/cart" replace />;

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

    const found = { ...validate(values, CHECKS), ...(form.billingSame ? {} : validate(values, BILLING_CHECKS)) };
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
      const card = form.paymentMethod === 'card';
      // Card: the order is saved with payment pending and the server answers with Stripe's payment page.
      const data = await withToken(user, (token) => api(card ? '/api/checkout/session' : '/api/orders', {
        method: 'POST',
        timeout: 30000,
        token,
        headers: { 'Idempotency-Key': requestId.current },
        body: {
          // The server looks up prices itself; it only needs what and how many.
          items: orderLines(cart),
          couponCode: coupon?.code,
          customer: { name: `${values.firstName} ${values.lastName}`.trim(), email: values.email.trim(), phone: values.phone.trim() },
          shippingAddress: { emirate: values.emirate, city: values.city.trim(), address: values.address.trim(), buildingVilla: buildingLine(values) },
          billingAddress: form.billingSame ? undefined : { name: form.billingName.trim(), emirate: form.billingEmirate, city: form.billingCity.trim(), address: form.billingAddress.trim(), buildingVilla: form.billingBuilding.trim() },
          paymentMethod: form.paymentMethod,
          expectedTotal: payable,
          notes: form.notes.trim(),
        },
      }));
      if (!data.order?.orderId) throw new Error('No order number returned');
      if (card && data.url) {
        // The cart is kept until the payment is confirmed (order confirmation page), so a customer
        // who cancels on Stripe's page comes back to it.
        setPlaced(true);
        window.location.assign(data.url);
        return;
      }
      setPlaced(true);
      clearCart();
      if (!shown.current) return;
      rememberOrder(user.uid, data.order);
      navigate(`/order-confirmation/${data.order.orderId}`, { replace: true });
      toast(`Order ${data.order.orderId} placed`);
    } catch (error) {
      if (!shown.current) return;
      // The page has older prices, delivery, VAT or stock than the server: load the new ones, so
      // the customer sees the real cart and total before ordering. Their cart is kept.
      if (error.code === 'prices_changed' || error.code === 'out_of_stock') {
        const prices = error.code === 'prices_changed';
        const reload = await askConfirm({ title: prices ? 'Prices have changed' : 'Out of stock', message: `${error.message} We’ll reload the page with the latest ${prices ? 'prices' : 'stock'}; your cart stays as it is.`, confirmLabel: prices ? 'Show new prices' : 'Update my cart', cancelLabel: 'Not now' });
        if (reload) {
          await refreshStorefront();
          window.location.reload();
        }
        return;
      }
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
        action: unavailable ? { label: 'Send order on WhatsApp', href: whatsappLink(orderMessage(cart, values, payable, vatRate)) } : undefined,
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
      <form onSubmit={submit} noValidate className="shell grid grid-cols-1 items-start gap-6 py-8 lg:grid-cols-[1fr_400px] lg:gap-8 lg:py-12">
        <div className="space-y-5">
          {needsWholesale && (
            <div role="alert" className="flex flex-col gap-3 rounded-md border border-blue/30 bg-sky p-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-bold text-navy">Your cart has wholesale packs</p>
                <p className="mt-1 text-[14px] leading-relaxed text-ink/80">
                  {account.wholesaleStatus === 'pending'
                    ? 'Your wholesale account is waiting for approval. Remove the packs to order the rest now.'
                    : account.type === 'wholesale' ? 'Send your shop details from your wholesale dashboard to buy them, or remove them from your cart.' : 'Wholesale packs need a separate wholesale account. Remove them from your cart to order the rest.'}
                </p>
              </div>
              <Link
                to={account.wholesaleStatus === 'pending' || account.type !== 'wholesale' ? '/cart' : '/wholesale/dashboard'}
                className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-md bg-brand px-5 text-[14px] font-bold text-white hover:bg-navy"
              >
                <Store size={16} aria-hidden="true" /> {account.wholesaleStatus === 'pending' || account.type !== 'wholesale' ? 'Edit cart' : 'Add shop details'}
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
                  city: shop.area || '',
                  address: shop.address || '',
                  building: shop.businessName,
                  unit: '',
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
              <Field label="City or area" required autoComplete="address-level2" placeholder="For example, Al Quoz" {...bind('city')} />
              <Field label="Street address" required autoComplete="street-address" className="sm:col-span-2" {...bind('address')} />
              <Field label="Building or villa" {...bind('building')} maxLength={120} />
              <Field label="Flat, floor or office" {...bind('unit')} maxLength={60} />
              <Field as="textarea" label="Order notes" maxLength={1000} className="sm:col-span-2" {...bind('notes')} />
            </div>
          </Step>

          <Step number="3" title="Delivery method">
            {/* One method today: the store's own delivery, at the fee set in the admin. */}
            <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-blue bg-mist p-4">
              <input type="radio" name="deliveryMethod" value="standard" checked readOnly className="mt-1 accent-blue" />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center justify-between gap-x-3 text-[15px] font-semibold text-navy">
                  <span className="flex items-center gap-2"><Truck size={17} aria-hidden="true" /> Standard UAE delivery</span>
                  <span className="font-mono text-[14px]">{deliveryFee ? formatAED(deliveryFee) : 'Free'}</span>
                </span>
                <span className="mt-1 block text-[13.5px] text-ink/70">We’ll contact you to arrange the delivery time.</span>
              </span>
            </label>
          </Step>

          <Step number="4" title="Billing address">
            <label className="flex w-fit cursor-pointer items-center gap-2.5 text-[14.5px] text-navy">
              <input type="checkbox" checked={form.billingSame} onChange={(event) => { const { checked } = event.target; setForm((current) => ({ ...current, billingSame: checked })); }} className="size-4 accent-blue" />
              Same as my delivery address
            </label>
            {!form.billingSame && (
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <Field label="Name or company" required autoComplete="billing organization" className="sm:col-span-2" {...bind('billingName')} maxLength={120} />
                <Field as="select" label="Emirate" required {...bind('billingEmirate')}>
                  {EMIRATES.map((emirate) => <option key={emirate}>{emirate}</option>)}
                </Field>
                <Field label="City or area" required autoComplete="billing address-level2" {...bind('billingCity')} maxLength={100} />
                <Field label="Street address" required autoComplete="billing street-address" className="sm:col-span-2" {...bind('billingAddress')} maxLength={300} />
                <Field label="Building, flat or office" className="sm:col-span-2" {...bind('billingBuilding')} maxLength={200} />
              </div>
            )}
          </Step>

          <Step number="5" title="Payment">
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
                  <img src={imageUrl(item.image, 96)} alt="" width="44" height="44" className="size-11 shrink-0 rounded-sm border border-line object-contain p-0.5" />
                  <span className="line-clamp-1 flex-1 text-[13px] text-navy">{item.quantity} × {item.title}{item.variantName ? ` (${item.variantName})` : ''}</span>
                  <span className="shrink-0 font-mono text-[12.5px] text-navy">{formatAED(lineTotal(item.price, item.quantity))}</span>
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
                      href={whatsappLink(orderMessage(cart, values, payable, vatRate))}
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
            {soldOut.length > 0 && (
              <p role="alert" className="mt-4 rounded-md border border-red/40 px-3 py-2.5 text-[13.5px] text-ink">
                Out of stock: {soldOut.map((item) => item.title).join(', ')}. <Link to="/cart" className="font-semibold text-blue underline">Edit your cart</Link> to continue.
              </p>
            )}
            <div className="mt-5">
              <label className="flex cursor-pointer items-start gap-2.5 text-[13.5px] leading-relaxed text-ink/80">
                <input
                  type="checkbox"
                  name="terms"
                  checked={form.terms}
                  aria-invalid={errors.terms ? true : undefined}
                  aria-describedby={errors.terms ? 'terms-error' : undefined}
                  onChange={(event) => {
                    const { checked } = event.target;
                    setForm((current) => ({ ...current, terms: checked }));
                    setErrors((current) => ({ ...current, terms: undefined }));
                  }}
                  className="mt-1 size-4 shrink-0 accent-blue"
                />
                <span>
                  I agree to the <Link to="/terms" target="_blank" className="font-semibold text-blue underline-offset-2 hover:underline">Terms</Link> and{' '}
                  <Link to="/refund-policy" target="_blank" className="font-semibold text-blue underline-offset-2 hover:underline">Return &amp; Refund Policy</Link>.
                </span>
              </label>
              {errors.terms && <p id="terms-error" className="mt-1.5 text-[13px] font-medium text-red">{errors.terms}</p>}
            </div>
            <Button type="submit" variant="brand" size="lg" className="mt-4 w-full" disabled={submitting || placed || blocked || soldOut.length > 0}>
              {submitting ? 'Placing order…' : `${form.paymentMethod === 'card' ? 'Pay by card' : 'Place order'} · ${formatAED(payable)}`}
            </Button>
            <Link to="/cart" className="mt-3 block text-center text-[14px] font-semibold text-blue hover:text-navy">Back to cart</Link>
          </OrderSummary>
        </div>
      </form>
    </>
  );
}
