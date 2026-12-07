import { useCart } from '../../context/cart';
import { formatAED } from '../../lib/catalog';

/** discount: a coupon discount the server has confirmed (checkout only). */
export default function OrderSummary({ children, discount = 0 }) {
  const { subtotal, shipping, total: cartTotal } = useCart();
  const total = Math.round((cartTotal - discount) * 100) / 100;
  const row = 'flex justify-between text-[14.5px]';
  const vat = total - total / 1.05;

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
      </div>
      <div className="mt-4 flex items-baseline justify-between border-t border-line pt-4">
        <span className="font-semibold text-navy">Total</span>
        <span className="font-display text-2xl font-bold text-navy">{formatAED(total)}</span>
      </div>
      <p className="mt-1 text-right text-[12.5px] text-ink/70">Includes 5% VAT of {formatAED(vat)}</p>
      {children}
    </div>
  );
}
