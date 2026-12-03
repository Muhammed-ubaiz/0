import { useCallback, useEffect, useMemo, useState } from 'react';
import { getProduct } from '../lib/catalog';
import { isWholesale } from '../lib/wholesale';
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

  const addToCart = useCallback((product, quantity = 1) => {
    const known = getProduct(product?.handle);
    const amount = cleanQuantity(quantity);
    if (!known || !amount) return false;
    // Wholesale packs need a signed-in business account; the server checks this again at checkout.
    if (isWholesale(known) && !canBuyWholesale) return false;
    setCart((current) => {
      const existing = current.find((item) => item.handle === known.handle);
      if (!existing) return [...current, cartLine(known, amount)];
      return current.map((item) => (item.handle === known.handle ? { ...item, quantity: Math.min(MAX_QUANTITY, item.quantity + amount) } : item));
    });
    setIsCartOpen(true);
    return true;
  }, [canBuyWholesale]);

  const removeFromCart = useCallback((handle) => {
    setCart((current) => current.filter((item) => item.handle !== handle));
  }, []);

  const updateQuantity = useCallback((handle, delta) => {
    setCart((current) =>
      current.flatMap((item) => {
        if (item.handle !== handle) return [item];
        const next = item.quantity + delta;
        return next > 0 ? [{ ...item, quantity: Math.min(MAX_QUANTITY, next) }] : [];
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
      hasWholesale: cart.some((item) => isWholesale(item)),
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
