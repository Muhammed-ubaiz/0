import { useCart } from '../../context/cart';
import { formatAED } from '../../lib/catalog';
import { totalsFor } from '../../lib/pricing';

/** discount: a coupon discount the server has confirmed (checkout only). */
export default function OrderSummary({ children, discount = 0 }) {
  const { cart } = useCart();
  // The same totals the server works out: coupon, delivery and VAT from the admin settings.
  const { subtotal, delivery: shipping, total, vat, vatRate, pricesIncludeVat } = totalsFor(cart, discount);
  const row = 'flex justify-between text-[14.5px]';

  return (
    <div className="rounded-md border border-line bg-white p-6 shadow-card">
      <h2 className="text-xl font-bold">Order summary</h2>
      <div className="mt-4 space-y-2.5">
        <div className={row}>
          <span className="text-ink/75">Subtotal</span>
          <span className="font-mono text-[14px] text-navy">{formatAED(subtotal)}</span>
        </div>
        {discount > 0 && (
          <div className={row}>
            <span className="text-success">Coupon discount</span>
            <span className="font-mono text-[14px] text-success">−{formatAED(discount)}</span>
          </div>
        )}
        <div className={row}>
          <span className="text-ink/75">UAE delivery</span>
          <span className="font-mono text-[14px] text-navy">{shipping ? formatAED(shipping) : 'Free'}</span>
        </div>
        {!pricesIncludeVat && (
          <div className={row}>
            <span className="text-ink/75">VAT ({vatRate}%)</span>
            <span className="font-mono text-[14px] text-navy">{formatAED(vat)}</span>
          </div>
        )}
      </div>
      <div className="mt-4 flex items-baseline justify-between border-t border-line pt-4">
        <span className="font-semibold text-navy">Total</span>
        <span className="font-display text-2xl font-bold text-navy">{formatAED(total)}</span>
      </div>
      {pricesIncludeVat && <p className="mt-1 text-right text-[12.5px] text-ink/70">Includes {vatRate}% VAT of {formatAED(vat)}</p>}
      {children}
    </div>
  );
}
