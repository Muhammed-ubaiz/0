import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ShoppingBag, Trash2 } from 'lucide-react';
import CartPending from '../components/catalog/CartPending';
import CouponField from '../components/catalog/CouponField';
import OrderSummary from '../components/catalog/OrderSummary';
import FreeDeliveryMeter from '../components/layout/FreeDeliveryMeter';
import Button from '../components/ui/Button';
import EmptyState from '../components/ui/EmptyState';
import Field from '../components/ui/Field';
import PageIntro from '../components/ui/PageIntro';
import QuantityStepper from '../components/ui/QuantityStepper';
import Seo from '../components/ui/Seo';
import { useAuth } from '../context/auth';
import { useCart } from '../context/cart';
import { formatAED, imageUrl } from '../lib/catalog';
import { isApiConfigured } from '../lib/api';
import { cartKeyOf, totalsFor } from '../lib/pricing';
import { lineTotal } from '../lib/productData';

/** Starts fresh for each account, so one customer's order notes never carry over to the next. */
export default function Cart() {
  const { user } = useAuth();
  return <CartContents key={user?.uid ?? 'guest'} user={user} />;
}

function CartContents({ user }) {
  const { cart, cartStatus, updateQuantity, removeFromCart, totalItems } = useCart();
  const { toMinimum, minOrder } = totalsFor(cart);
  const [note, setNote] = useState('');
  // A code the server accepted for exactly this cart. Checkout gets it too, and the order re-checks it.
  const [accepted, setCoupon] = useState(null);
  const cartKey = cartKeyOf(cart);
  const coupon = accepted?.cartKey === cartKey ? accepted : null;
  const soldOut = cart.some((item) => !item.in_stock);

  if (cartStatus !== 'ready') {
    return (
      <>
        <Seo title="Your cart" noindex />
        <PageIntro title="Your cart" crumbs={[{ label: 'Cart' }]} />
        <CartPending />
      </>
    );
  }

  if (!cart.length) {
    return (
      <>
        <Seo title="Your cart" noindex />
        <PageIntro title="Your cart" crumbs={[{ label: 'Cart' }]} />
        <EmptyState icon={ShoppingBag} title="Your cart is empty" text={user ? 'Browse the range and add what your kitchen needs.' : 'Sign in to add products and see your saved cart.'}>
          {!user && <Button to="/login" state={{ from: '/cart' }}>Sign in</Button>}
          <Button to="/shop" variant={user ? 'brand' : 'outline'}>Start shopping</Button>
        </EmptyState>
      </>
    );
  }

  return (
    <>
      <Seo title="Your cart" noindex />
      <PageIntro title="Your cart" intro={`${totalItems} ${totalItems === 1 ? 'item' : 'items'} ready for checkout.`} crumbs={[{ label: 'Cart' }]} />
      <div className="shell grid grid-cols-1 items-start gap-8 py-8 lg:grid-cols-[1fr_380px] lg:py-12">
        <div>
          <FreeDeliveryMeter />
          <ul className="mt-5 divide-y divide-line border-y border-line">
            {cart.map((item) => (
              <li key={item.key} className="grid grid-cols-[80px_minmax(0,1fr)] gap-4 py-5 sm:grid-cols-[96px_minmax(0,1fr)_auto]">
                <Link to={`/product/${item.handle}`} aria-label={item.title} className="aspect-square rounded-md border border-line p-2">
                  <img src={imageUrl(item.image, 192)} alt="" className="size-full object-contain" />
                </Link>
                <div className="min-w-0">
                  <Link to={`/product/${item.handle}`} className="line-clamp-2 text-[15px] font-semibold leading-snug text-navy hover:text-blue">
                    {item.title}
                  </Link>
                  <p className="mt-1 font-mono text-[12.5px] text-ink/70">{item.mode === 'wholesale' && <span className="mr-1.5 rounded-sm bg-navy px-1.5 py-px font-sans text-[10.5px] font-bold text-white">Wholesale</span>}{formatAED(item.price)} each</p>
                  {item.variantName && <p className="mt-0.5 text-[13px] text-ink/70">Option: <span className="font-semibold text-navy">{item.variantName}</span></p>}
                  {!item.in_stock && <p className="mt-1 text-[13px] font-semibold text-red">Out of stock. Please remove it to check out.</p>}
                  <div className="mt-3 flex items-center gap-2">
                    <QuantityStepper size="sm" value={item.quantity} onChange={(next) => updateQuantity(item.key, next - item.quantity)} />
                    <button type="button" onClick={() => removeFromCart(item.key)} className="flex h-8 items-center gap-1.5 rounded-md px-2 text-[13px] font-medium text-ink/70 hover:bg-mist hover:text-navy">
                      <Trash2 size={15} /> Remove
                    </button>
                  </div>
                </div>
                <p className="col-start-2 font-display text-lg font-bold text-navy sm:col-start-3 sm:text-right">{formatAED(lineTotal(item.price, item.quantity))}</p>
              </li>
            ))}
          </ul>
          <Field as="textarea" label="Order notes (optional)" className="mt-6" placeholder="Delivery instructions or special requests" value={note} onChange={(event) => setNote(event.target.value)} />
        </div>

        <div className="lg:sticky lg:top-36">
          <OrderSummary discount={coupon?.discount ?? 0}>
            {isApiConfigured && <CouponField key={cartKey} cart={cart} cartKey={cartKey} email={user?.email} applied={coupon} onApply={setCoupon} />}
            {toMinimum > 0 && (
              <p role="status" className="mt-4 rounded-md border border-blue/30 bg-sky px-3 py-2.5 text-[13.5px] text-navy">
                The minimum order is <strong>{formatAED(minOrder)}</strong>. Add <strong>{formatAED(toMinimum)}</strong> more to check out.
              </p>
            )}
            {toMinimum > 0 || soldOut ? (
              <Button size="lg" className="mt-5 w-full" disabled>Proceed to checkout</Button>
            ) : (
              <Button to="/checkout" state={{ note, coupon, uid: user?.uid }} size="lg" className="mt-5 w-full">
                Proceed to checkout <ArrowRight size={18} aria-hidden="true" />
              </Button>
            )}
            <Link to="/shop" className="mt-3 block text-center text-[14px] font-semibold text-blue hover:text-navy">Continue shopping</Link>
          </OrderSummary>
        </div>
      </div>
    </>
  );
}
