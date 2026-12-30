import { Link, useLocation } from 'react-router-dom';
import { Clock, Lock, Store } from 'lucide-react';
import { useAuth } from '../../context/auth';

/**
 * Replaces "Add to cart" on wholesale products for customers who can't buy them yet:
 * signed out → sign in; signed in → request a wholesale account (or see that it's pending).
 */
export default function WholesaleLock({ className = '', size = 'md', short = false, icon = false, onClick }) {
  const { user, account } = useAuth();
  const pending = account.wholesaleStatus === 'pending';
  const customer = Boolean(user) && account.type === 'customer';
  const target = !user ? '/wholesale/login' : customer ? '/wholesale/signup' : '/wholesale/dashboard';
  const { pathname, search } = useLocation();
  const from = `${pathname}${search}`;
  const signedIn = Boolean(user);
  const height = size === 'sm' ? 'h-9 text-[13px]' : size === 'lg' ? 'h-12 text-[15px]' : 'h-11 text-[14px]';

  const label = !signedIn ? 'Sign in to buy wholesale' : customer ? 'Wholesale account needed' : pending ? 'Wholesale approval pending' : 'Request a wholesale account';
  const symbol = !signedIn ? <Lock size={15} aria-hidden="true" /> : pending ? <Clock size={15} aria-hidden="true" /> : <Store size={16} aria-hidden="true" />;

  // A round icon button for compact product cards; the full wording is its label and tooltip.
  if (icon) {
    return (
      <Link to={target} state={{ from }} onClick={onClick} aria-label={label} title={label} className={`grid size-8 shrink-0 place-items-center rounded-full bg-navy text-white transition-colors hover:bg-blue sm:size-9 ${className}`}>
        {symbol}
      </Link>
    );
  }

  return (
    <Link
      to={target}
      state={{ from }}
      onClick={onClick}
      className={`flex items-center justify-center gap-2 rounded-[10px] border border-blue bg-white px-3 font-bold text-blue transition-colors hover:bg-blue hover:text-white ${height} ${className}`}
    >
      {symbol}
      {!signedIn ? (short ? 'Sign in to buy' : 'Sign in to buy wholesale') : customer ? (short ? 'Wholesale only' : 'Wholesale account needed') : pending ? (short ? 'Approval pending' : 'Wholesale approval pending') : short ? 'Request wholesale' : 'Request a wholesale account'}
    </Link>
  );
}
