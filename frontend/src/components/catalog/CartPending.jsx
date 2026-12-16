import { Loader2, RefreshCw } from 'lucide-react';
import { useCart } from '../../context/cart';
import Button from '../ui/Button';

/** Shown instead of the cart while it's being fetched, or when that failed. */
export default function CartPending() {
  const { cartStatus, retryCart } = useCart();
  return (
    <div className="flex min-h-64 flex-1 flex-col items-center justify-center px-8 py-16 text-center">
      {cartStatus === 'error' ? (
        <div role="alert">
          <p className="text-lg font-bold text-navy">We couldn’t load your cart</p>
          <p className="mt-1.5 text-[14.5px] text-ink/70">Your items are still saved. Check your connection and try again.</p>
          <Button variant="outline" className="mt-5" onClick={retryCart}><RefreshCw size={16} aria-hidden="true" /> Try again</Button>
        </div>
      ) : (
        <p role="status" className="flex items-center gap-2.5 text-[15px] text-ink/75">
          <Loader2 size={20} className="animate-spin text-blue" aria-hidden="true" /> Loading your cart…
        </p>
      )}
    </div>
  );
}
