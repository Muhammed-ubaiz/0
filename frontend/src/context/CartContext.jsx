import { useCallback, useEffect, useMemo, useState } from 'react';
import { getProduct } from '../lib/catalog';
import { defaultMode, sellsRetail, sellsWholesale, wholesaleMoq } from '../lib/wholesale';
import { useAuth } from './auth';
import { FREE_DELIVERY_FROM, MAX_QUANTITY, cartLine, cleanCart, cleanQuantity, cleanWishlist, totalsFor } from '../lib/pricing';
import { CartContext, WishlistContext } from './cart';
import { toast } from '../lib/toast';

const CART_KEY = 'idealpack_cart';
const WISHLIST_KEY = 'idealpack_wishlist';

// Saved data is rebuilt from the catalogue, so edited or stale storage can't set prices.
function load(key, clean) {
  try {
    return clean(JSON.parse(localStorage.getItem(key) ?? '[]'), getProduct);
  } catch {
    return [];
  }
}

function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be full or blocked (private mode); the cart still works for this visit.
  }
}

export function CartProvider({ children }) {
  const [cart, setCart] = useState(() => load(CART_KEY, cleanCart));
  const [wishlist, setWishlist] = useState(() => load(WISHLIST_KEY, cleanWishlist));
  const [isCartOpen, setIsCartOpen] = useState(false);
  const { canBuyWholesale } = useAuth();

  useEffect(() => save(CART_KEY, cart), [cart]);
  useEffect(() => save(WISHLIST_KEY, wishlist), [wishlist]);

  // mode: 'retail' (store price) or 'wholesale' (wholesale price, tiers and MOQ). The server re-checks all of it.
  const addToCart = useCallback((product, quantity = 1, mode) => {
    const known = getProduct(product?.handle);
    const amount = cleanQuantity(quantity);
    if (!known || !amount) return false;
    const lineMode = mode ?? defaultMode(known);
    if (lineMode === 'wholesale' ? !sellsWholesale(known) : !sellsRetail(known)) return false;
    // Wholesale lines need a signed-in business account; the server checks this again at checkout.
    if (lineMode === 'wholesale' && !canBuyWholesale) return false;
    const key = `${known.handle}:${lineMode}`;
    setCart((current) => {
      const existing = current.find((item) => item.key === key);
      const floor = lineMode === 'wholesale' ? wholesaleMoq(known) : 1;
      const next = Math.min(MAX_QUANTITY, Math.max(floor, (existing?.quantity ?? 0) + amount));
      const line = cartLine(known, next, lineMode);
      return existing ? current.map((item) => (item.key === key ? line : item)) : [...current, line];
    });
    setIsCartOpen(true);
    return true;
  }, [canBuyWholesale]);

  const removeFromCart = useCallback((key) => {
    setCart((current) => current.filter((item) => item.key !== key));
  }, []);

  // Wholesale lines can't go below their minimum order; tier prices follow the new quantity.
  const updateQuantity = useCallback((key, delta) => {
    setCart((current) =>
      current.flatMap((item) => {
        if (item.key !== key) return [item];
        const product = getProduct(item.handle);
        const floor = item.mode === 'wholesale' ? wholesaleMoq(product) : 1;
        const next = item.quantity + delta;
        if (next < 1) return [];
        return [cartLine(product, Math.min(MAX_QUANTITY, Math.max(floor, next)), item.mode)];
      }),
    );
  }, []);

  const clearCart = useCallback(() => setCart([]), []);

  const toggleWishlist = useCallback((product) => {
    const known = getProduct(product?.handle);
    if (!known) return;
    const saved = wishlist.some((item) => item.handle === known.handle);
    toast(saved ? 'Removed from your wishlist' : 'Saved to your wishlist', saved ? {} : { action: { label: 'View', to: '/wishlist' } });
    setWishlist((current) =>
      current.some((item) => item.handle === known.handle)
        ? current.filter((item) => item.handle !== known.handle)
        : [...current, ...cleanWishlist([known], getProduct)],
    );
  }, [wishlist]);

  const cartValue = useMemo(() => {
    const totals = totalsFor(cart);
    return {
      cart,
      addToCart,
      removeFromCart,
      updateQuantity,
      clearCart,
      isCartOpen,
      setIsCartOpen,
      totalItems: totals.items,
      subtotal: totals.subtotal,
      shipping: totals.delivery,
      total: totals.total,
      freeShippingThreshold: FREE_DELIVERY_FROM,
      amountToFreeShipping: totals.toFreeDelivery,
      maxQuantity: MAX_QUANTITY,
      // True when the cart holds wholesale packs (checkout then needs a business account).
      hasWholesale: cart.some((item) => item.mode === 'wholesale'),
    };
  }, [cart, isCartOpen, addToCart, removeFromCart, updateQuantity, clearCart]);

  const wishlistValue = useMemo(
    () => ({
      wishlist,
      toggleWishlist,
      isInWishlist: (handle) => wishlist.some((item) => item.handle === handle),
      wishlistCount: wishlist.length,
    }),
    [wishlist, toggleWishlist],
  );

  return (
    <CartContext.Provider value={cartValue}>
      <WishlistContext.Provider value={wishlistValue}>{children}</WishlistContext.Provider>
    </CartContext.Provider>
  );
}
