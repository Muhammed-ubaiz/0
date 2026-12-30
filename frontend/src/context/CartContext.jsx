import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { getProduct } from '../lib/catalog';
import { customerCart as store } from '../lib/customerCart';
import { defaultMode, findVariant, hasVariants, sellsRetail, sellsWholesale, wholesaleMoq } from '../lib/wholesale';
import { isValidPrice, unitPrice } from '../lib/productData';
import { useAuth } from './auth';
import { FREE_DELIVERY_FROM, MAX_QUANTITY, cleanCart, cleanQuantity, lineKey, savedProduct, totalsFor } from '../lib/pricing';
import { CartContext, WishlistContext } from './cart';
import { askSignIn, toast } from '../lib/alert';
import { wishlistList } from '../lib/storedList';

// Where the cart used to be kept: one copy per browser, shared by everyone who signed in on it.
const OLD_CART_KEY = 'idealpack_cart';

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
  const { user, loading: authLoading, canBuyWholesale, wholesalePricesReady, pricesVersion } = useAuth();
  const uid = user?.uid ?? null;
  const saved = useSyncExternalStore(store.subscribe, store.get);
  const wishlistHandles = wishlistList.use();
  // Always rebuilt from the catalogue, so stale storage can't set prices.
  // pricesVersion: an approved wholesale account's private prices arrived (or were taken out) after the page loaded.
  const wishlist = useMemo(() => wishlistHandles.map(getProduct).filter(Boolean).map(savedProduct), [wishlistHandles, pricesVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  // The drawer is open for one user only, so it closes when the account changes.
  const [openFor, setOpenFor] = useState(null);
  const drawerOwner = uid ?? 'guest';

  useEffect(() => {
    forgetOldCart();
    store.setUser(uid);
  }, [uid]);
  useEffect(() => () => store.setUser(null), []);
  useEffect(() => store.onSaveFailed(() => toast('Your cart couldn’t be saved. Check your connection and try again.', { tone: 'error' })), []);

  // Checked while rendering too: only items that belong to the user signed in right now are shown.
  const mine = Boolean(uid) && saved.uid === uid;
  const cart = useMemo(() => (mine ? cleanCart(saved.items, getProduct) : []), [mine, saved.items, pricesVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  const cartStatus = authLoading || (uid && !mine) ? 'loading' : mine ? saved.status : 'ready';

  const setIsCartOpen = useCallback((open) => setOpenFor(open ? drawerOwner : null), [drawerOwner]);

  // mode: 'retail' (store price) or 'wholesale' (wholesale price, tiers and MOQ). The server re-checks all of it.
  // variant: the ID of the chosen size or colour, for products that have options.
  const addToCart = useCallback((product, quantity = 1, mode, variantId) => {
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
    if (lineMode === 'wholesale' && !wholesalePricesReady) {
      toast('Loading your wholesale prices. Please try again in a moment.', { tone: 'info' });
      return false;
    }
    const variant = findVariant(known, variantId);
    if (!variant && hasVariants(known)) {
      toast('Please choose an option first', { tone: 'info', action: { label: 'Choose', to: `/product/${known.handle}` } });
      return false;
    }
    if (!isValidPrice(unitPrice(known, lineMode, amount, variant))) {
      toast('That product has no price right now. Please contact us to order it.', { tone: 'error' });
      return false;
    }
    if ((variant ?? known).in_stock === false) {
      toast('That product is out of stock.', { tone: 'error' });
      return false;
    }
    const key = lineKey(known.handle, lineMode, variant?.id);
    const floor = lineMode === 'wholesale' ? wholesaleMoq(known) : 1;
    const accepted = store.update(uid, (items) => {
      const existing = items.get(key);
      const next = Math.min(MAX_QUANTITY, Math.max(floor, (existing?.quantity ?? 0) + amount));
      return [[key, { key, handle: known.handle, mode: lineMode, ...(variant ? { variant: variant.id } : {}), quantity: next, addedAt: existing?.addedAt ?? Date.now() }]];
    });
    if (!accepted) {
      toast('Your cart couldn’t be loaded, so nothing was added. Please try again.', { tone: 'error' });
      store.retry();
      return false;
    }
    setIsCartOpen(true);
    return true;
  }, [uid, authLoading, canBuyWholesale, wholesalePricesReady, setIsCartOpen]);

  const removeFromCart = useCallback((key) => {
    store.update(uid, (items) => (items.has(key) ? [[key, null]] : []));
  }, [uid]);

  // Wholesale lines can't go below their minimum order; tier prices follow the new quantity.
  // Only less of a line can be taken when it's sold out, or wholesale without an approved account.
  const updateQuantity = useCallback((key, delta) => {
    const line = cart.find((item) => item.key === key);
    if (line && delta > 0 && !line.in_stock) {
      toast('That product is out of stock.', { tone: 'error' });
      return;
    }
    if (line?.mode === 'wholesale' && !canBuyWholesale && line.quantity + delta >= 1) {
      toast('Wholesale packs need an approved wholesale account. You can remove them from your cart.', { tone: 'info' });
      return;
    }
    store.update(uid, (items) => {
      const item = items.get(key);
      const product = item && getProduct(item.handle);
      if (!product) return [];
      const next = item.quantity + delta;
      if (next < 1) return [[key, null]];
      const floor = item.mode === 'wholesale' ? wholesaleMoq(product) : 1;
      return [[key, { ...item, quantity: Math.min(MAX_QUANTITY, Math.max(floor, next)) }]];
    });
  }, [uid, cart, canBuyWholesale]);

  // Tied to the user it was created for: after switching account it can't empty the next one's cart.
  const clearCart = useCallback(() => {
    store.update(uid, (items) => [...items.keys()].map((key) => [key, null]));
  }, [uid]);

  const toggleWishlist = useCallback((product) => {
    const known = getProduct(product?.handle);
    if (!known) return;
    const already = wishlist.some((item) => item.handle === known.handle);
    toast(already ? 'Removed from your wishlist' : 'Saved to your wishlist', already ? {} : { action: { label: 'View', to: '/wishlist' } });
    wishlistList.toggle(known.handle);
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
