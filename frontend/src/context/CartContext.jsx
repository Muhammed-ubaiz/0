import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { getProduct } from '../lib/catalog';
import { cartBackend } from '../lib/cartBackend';
import { createCartStore } from '../lib/cartStore';
import { defaultMode, sellsRetail, sellsWholesale, wholesaleMoq } from '../lib/wholesale';
import { useAuth } from './auth';
import { FREE_DELIVERY_FROM, MAX_QUANTITY, cleanCart, cleanQuantity, cleanWishlist, totalsFor } from '../lib/pricing';
import { CartContext, WishlistContext } from './cart';
import { askSignIn, toast } from '../lib/alert';

const WISHLIST_KEY = 'idealpack_wishlist';
// Where the cart used to be kept: one copy per browser, shared by everyone who signed in on it.
const OLD_CART_KEY = 'idealpack_cart';

// The cart of the signed-in customer, kept in Firestore under their own user ID.
const store = createCartStore(cartBackend);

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
    // Storage can be full or blocked (private mode); the list still works for this visit.
  }
}

/** The old shared cart could hold anyone's items, so it is deleted and never loaded. */
function forgetOldCart() {
  try {
    localStorage.removeItem(OLD_CART_KEY);
    sessionStorage.removeItem(OLD_CART_KEY);
  } catch {
    // Storage blocked: nothing was saved there either.
  }
}

export function CartProvider({ children }) {
  const { user, loading: authLoading, canBuyWholesale } = useAuth();
  const uid = user?.uid ?? null;
  const saved = useSyncExternalStore(store.subscribe, store.get);
  const [wishlist, setWishlist] = useState(() => load(WISHLIST_KEY, cleanWishlist));
  // The drawer is open for one user only, so it closes when the account changes.
  const [openFor, setOpenFor] = useState(null);
  const drawerOwner = uid ?? 'guest';

  useEffect(() => {
    forgetOldCart();
    store.setUser(uid);
  }, [uid]);
  useEffect(() => () => store.setUser(null), []);
  useEffect(() => store.onSaveFailed(() => toast('Your cart couldn’t be saved. Check your connection and try again.', { tone: 'error' })), []);
  useEffect(() => save(WISHLIST_KEY, wishlist), [wishlist]);

  // Checked while rendering too: only items that belong to the user signed in right now are shown.
  const mine = Boolean(uid) && saved.uid === uid;
  const cart = useMemo(() => (mine ? cleanCart(saved.items, getProduct) : []), [mine, saved.items]);
  const cartStatus = authLoading || (uid && !mine) ? 'loading' : mine ? saved.status : 'ready';

  const setIsCartOpen = useCallback((open) => setOpenFor(open ? drawerOwner : null), [drawerOwner]);

  // mode: 'retail' (store price) or 'wholesale' (wholesale price, tiers and MOQ). The server re-checks all of it.
  const addToCart = useCallback((product, quantity = 1, mode) => {
    const known = getProduct(product?.handle);
    const amount = cleanQuantity(quantity);
    if (!known || !amount) return false;
    if (authLoading) {
      toast('Checking your account. Please try again in a moment.', { tone: 'info' });
      return false;
    }
    if (!uid) {
      askSignIn();
      return false;
    }
    const lineMode = mode ?? defaultMode(known);
    if (lineMode === 'wholesale' ? !sellsWholesale(known) : !sellsRetail(known)) return false;
    // Wholesale lines need a signed-in business account; the server checks this again at checkout.
    if (lineMode === 'wholesale' && !canBuyWholesale) return false;
    const key = `${known.handle}:${lineMode}`;
    const floor = lineMode === 'wholesale' ? wholesaleMoq(known) : 1;
    const accepted = store.update(uid, (items) => {
      const existing = items.get(key);
      const next = Math.min(MAX_QUANTITY, Math.max(floor, (existing?.quantity ?? 0) + amount));
      return [[key, { key, handle: known.handle, mode: lineMode, quantity: next, addedAt: existing?.addedAt ?? Date.now() }]];
    });
    if (!accepted) {
      toast('Your cart couldn’t be loaded, so nothing was added. Please try again.', { tone: 'error' });
      store.retry();
      return false;
    }
    setIsCartOpen(true);
    return true;
  }, [uid, authLoading, canBuyWholesale, setIsCartOpen]);

  const removeFromCart = useCallback((key) => {
    store.update(uid, (items) => (items.has(key) ? [[key, null]] : []));
  }, [uid]);

  // Wholesale lines can't go below their minimum order; tier prices follow the new quantity.
  const updateQuantity = useCallback((key, delta) => {
    store.update(uid, (items) => {
      const item = items.get(key);
      const product = item && getProduct(item.handle);
      if (!product) return [];
      const next = item.quantity + delta;
      if (next < 1) return [[key, null]];
      const floor = item.mode === 'wholesale' ? wholesaleMoq(product) : 1;
      return [[key, { ...item, quantity: Math.min(MAX_QUANTITY, Math.max(floor, next)) }]];
    });
  }, [uid]);

  // Tied to the user it was created for: after switching account it can't empty the next one's cart.
  const clearCart = useCallback(() => {
    store.update(uid, (items) => [...items.keys()].map((key) => [key, null]));
  }, [uid]);

  const toggleWishlist = useCallback((product) => {
    const known = getProduct(product?.handle);
    if (!known) return;
    const already = wishlist.some((item) => item.handle === known.handle);
    toast(already ? 'Removed from your wishlist' : 'Saved to your wishlist', already ? {} : { action: { label: 'View', to: '/wishlist' } });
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
      // 'loading' while the account or its cart is being fetched, 'error' when that failed, else 'ready'.
      cartStatus,
      retryCart: store.retry,
      addToCart,
      removeFromCart,
      updateQuantity,
      clearCart,
      isCartOpen: openFor === drawerOwner,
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
  }, [cart, cartStatus, openFor, drawerOwner, setIsCartOpen, addToCart, removeFromCart, updateQuantity, clearCart]);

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
