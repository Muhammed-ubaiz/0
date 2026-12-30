// Where a signed-in customer's cart is saved. The interface is the one lib/cartStore.js expects:
//   listen(uid, onItems, onError)  returns an unsubscribe function
//   save(uid, changes)             changes: [[key, item | null]]; null removes the item
//
// For now the cart is kept in this browser, under the account's ID (so two people who sign in on
// the same computer each see only their own cart). It does not follow the customer to another
// device yet. Items hold only product handles, options and quantities; prices are always taken
// from the catalogue again (context/CartContext.jsx) and re-checked by the server at checkout.
// TODO(postgres): GET/PUT /api/account/cart on the order server, so the cart follows the account.
const keyFor = (uid) => `idealpack_account_cart_${uid}`;
const listeners = new Map();

function read(uid) {
  try {
    const items = JSON.parse(localStorage.getItem(keyFor(uid)) ?? '[]');
    return Array.isArray(items) ? items.filter((item) => item && typeof item.key === 'string') : [];
  } catch {
    return [];
  }
}

function notify(uid) {
  const items = read(uid);
  (listeners.get(uid) ?? new Set()).forEach((onItems) => onItems(items));
}

// Another tab changed the same account's cart.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    for (const uid of listeners.keys()) if (event.key === keyFor(uid)) notify(uid);
  });
}

export const cartBackend = {
  listen(uid, onItems) {
    let stopped = false;
    const own = (items) => !stopped && onItems(items);
    if (!listeners.has(uid)) listeners.set(uid, new Set());
    listeners.get(uid).add(own);
    Promise.resolve().then(() => own(read(uid)));
    return () => {
      stopped = true;
      listeners.get(uid)?.delete(own);
    };
  },

  async save(uid, changes) {
    const items = new Map(read(uid).map((item) => [item.key, item]));
    changes.forEach(([key, item]) => (item ? items.set(key, { ...item, key }) : items.delete(key)));
    localStorage.setItem(keyFor(uid), JSON.stringify([...items.values()]));
    notify(uid);
  },
};
