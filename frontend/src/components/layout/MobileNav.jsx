import { NavLink, useNavigate } from 'react-router-dom';
import { Heart, Home, LayoutGrid, Search, ShoppingCart } from 'lucide-react';
import { useCart, useWishlist } from '../../context/cart';

const item = 'relative flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold';
const tone = ({ isActive }) => `${item} ${isActive ? 'text-brand' : 'text-ink/70'}`;

function Count({ value }) {
  if (!value) return null;
  return (
    <span className="absolute -right-2.5 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-red px-1 font-mono text-[10px] font-bold text-white">
      {value > 99 ? '99+' : value}
    </span>
  );
}

/** Bottom navigation bar on phones and small tablets. */
export default function MobileNav() {
  const { totalItems, setIsCartOpen } = useCart();
  const { wishlistCount } = useWishlist();
  const navigate = useNavigate();

  // The search field sits at the top of every page on phones: scroll up and put the cursor in it.
  const focusSearch = () => {
    const input = document.getElementById('mobile-search');
    if (!input) return navigate('/shop');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    input.focus({ preventScroll: true });
  };

  return (
    <nav aria-label="Shortcuts" className="fixed inset-x-0 bottom-0 z-30 flex h-16 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_-10px_rgb(0_35_77/0.3)] lg:hidden">
      <NavLink to="/" end className={tone}>
        <Home size={21} aria-hidden="true" /> Home
      </NavLink>
      <NavLink to="/categories" className={tone}>
        <LayoutGrid size={21} aria-hidden="true" /> Categories
      </NavLink>
      <button type="button" onClick={focusSearch} className={`${item} text-ink/70`}>
        <Search size={21} aria-hidden="true" /> Search
      </button>
      <NavLink to="/wishlist" className={tone}>
        <span className="relative">
          <Heart size={21} aria-hidden="true" />
          <Count value={wishlistCount} />
        </span>
        Wishlist
      </NavLink>
      <button type="button" onClick={() => setIsCartOpen(true)} className={`${item} text-ink/70`}>
        <span className="relative">
          <ShoppingCart size={21} aria-hidden="true" />
          <Count value={totalItems} />
        </span>
        Cart
      </button>
    </nav>
  );
}
