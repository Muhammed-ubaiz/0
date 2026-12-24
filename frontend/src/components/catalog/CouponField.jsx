import { useState } from 'react';
import { Check, Loader2, Tag, X } from 'lucide-react';
import { useAuth } from '../../context/auth';
import { showError, toast } from '../../lib/alert';
import { api } from '../../lib/api';
import { formatAED } from '../../lib/catalog';
import { orderLines } from '../../lib/pricing';

/**
 * Coupon code box for the cart and checkout. The server works out the discount (and checks it again
 * when the order is placed), so the browser never decides what a code is worth.
 * `cartKey` ties the discount to this exact cart; `email` lets the server check a
 * per-customer limit before the order is placed.
 */
export default function CouponField({ cart, cartKey, email, applied, onApply }) {
  const { user } = useAuth();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  const apply = async () => {
    const value = code.trim().toUpperCase();
    if (!value) return;
    setBusy(true);
    try {
      const data = await api('/api/coupons/validate', {
        method: 'POST',
        token: user ? await user.getIdToken() : undefined,
        body: { code: value, email: email?.trim() || undefined, items: orderLines(cart) },
      });
      onApply({ code: data.code, discount: data.discount, title: data.title, cartKey });
      toast(`${data.code} applied: you save ${formatAED(data.discount)}`);
    } catch (error) {
      showError(error.unavailable ? 'We could not check the code right now. Please try again.' : error.message, 'Coupon not applied');
    } finally {
      setBusy(false);
    }
  };

  if (applied) {
    return (
      <p className="mt-4 flex items-center justify-between gap-3 rounded-md border border-success/30 bg-white px-3 py-2.5 text-[13.5px] text-success">
        <span className="flex items-center gap-2 font-semibold"><Check size={16} aria-hidden="true" /> {applied.code} applied · −{formatAED(applied.discount)}</span>
        <button type="button" onClick={() => { onApply(null); toast('Coupon removed', { tone: 'info' }); }} aria-label="Remove coupon" className="grid size-7 place-items-center rounded-sm text-ink/65 hover:bg-mist hover:text-navy">
          <X size={15} />
        </button>
      </p>
    );
  }

  return (
    <div className="mt-4">
      <label htmlFor="coupon" className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-navy">
        <Tag size={14} aria-hidden="true" /> Coupon code
      </label>
      <div className="flex gap-2">
        <input
          id="coupon"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              apply();
            }
          }}
          maxLength={30}
          autoComplete="off"
          className="h-10 min-w-0 flex-1 rounded-md border border-line px-3 text-[14px] uppercase placeholder:normal-case focus:border-blue"
          placeholder="Enter code"
        />
        <button type="button" onClick={apply} disabled={busy || !code.trim()} className="flex h-10 shrink-0 items-center gap-1.5 rounded-md border border-brand px-4 text-[13.5px] font-bold text-brand hover:bg-brand hover:text-white disabled:opacity-50">
          {busy && <Loader2 size={15} className="animate-spin" aria-hidden="true" />} Apply
        </button>
      </div>
    </div>
  );
}
