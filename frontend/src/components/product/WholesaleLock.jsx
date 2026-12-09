import { Link, useLocation } from 'react-router-dom';
import { Clock, Lock, Store } from 'lucide-react';
import { useAuth } from '../../context/auth';

/**
 * Replaces "Add to cart" on wholesale products for customers who can't buy them yet:
 * signed out → sign in; signed in → request a wholesale account (or see that it's pending).
 */
export default function WholesaleLock({ className = '', size = 'md', short = false, onClick }) {
  const { user, account } = useAuth();
  const pending = account.wholesaleStatus === 'pending';
  const { pathname, search } = useLocation();
  const from = `${pathname}${search}`;
  const signedIn = Boolean(user);
  const height = size === 'sm' ? 'h-9 text-[13px]' : size === 'lg' ? 'h-12 text-[15px]' : 'h-11 text-[14px]';

  return (
    <Link
      to={signedIn ? '/account?tab=wholesale' : '/login'}
      state={{ from }}
      onClick={onClick}
      className={`flex items-center justify-center gap-2 rounded-md border border-blue bg-white px-3 font-bold text-blue transition-colors hover:bg-blue hover:text-white ${height} ${className}`}
    >
      {!signedIn ? <Lock size={15} aria-hidden="true" /> : pending ? <Clock size={15} aria-hidden="true" /> : <Store size={16} aria-hidden="true" />}
      {!signedIn ? (short ? 'Sign in to buy' : 'Sign in to buy wholesale') : pending ? (short ? 'Approval pending' : 'Wholesale approval pending') : short ? 'Request wholesale' : 'Request a wholesale account'}
    </Link>
  );
}
