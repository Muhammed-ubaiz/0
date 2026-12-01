import { useCart } from '../../context/cart';
import { formatAED } from '../../lib/catalog';

export default function OrderSummary({ children }) {
  const { subtotal, shipping, total } = useCart();
  const row = 'flex justify-between text-[14.5px]';
  const vat = total - total / 1.05;

  return (
    <div className="rounded-[10px] border border-navy/12 bg-white p-6 shadow-card">
      <h2 className="text-xl font-bold">Order summary</h2>
      <div className="mt-4 space-y-2.5">
        <div className={row}>
          <span className="text-ink/75">Subtotal</span>
          <span className="font-mono text-[14px] text-navy">{formatAED(subtotal)}</span>
        </div>
        <div className={row}>
          <span className="text-ink/75">UAE delivery</span>
          <span className="font-mono text-[14px] text-navy">{shipping ? formatAED(shipping) : 'Free'}</span>
        </div>
      </div>
      <div className="mt-4 flex items-baseline justify-between border-t border-navy/12 pt-4">
        <span className="font-semibold text-navy">Total</span>
        <span className="font-display text-2xl font-bold text-navy">{formatAED(total)}</span>
      </div>
      <p className="mt-1 text-right text-[12.5px] text-ink/70">Includes 5% VAT of {formatAED(vat)}</p>
      {children}
    </div>
  );
}
