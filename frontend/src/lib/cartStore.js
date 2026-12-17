// The signed-in customer's cart, for exactly one customer at a time.
//
// Every session belongs to one Firebase user ID. Switching user (or signing out) drops the whole
// session first: its items, its unsaved changes and its Firestore listener. Anything that arrives
// later for an old session (a snapshot, a failed save) is ignored, and every change names the
// user it was made for, so one customer's cart can never be shown to, or saved for, another.
//
// `backend` talks to Firestore (lib/cartBackend.js) and is replaced in the unit tests:
//   listen(uid, onItems, onError)  returns an unsubscribe function
//   save(uid, changes)             changes: [[key, item | null]]; null removes the item

const LOAD_TIMEOUT = 15000;
// How long a saved change outranks live updates that don't show it yet.
const ECHO_TIMEOUT = 5000;
const byAge = (a, b) => a.addedAt - b.addedAt || (a.key < b.key ? -1 : 1);

const same = (a, b) => (a?.quantity ?? 0) === (b?.quantity ?? 0);

export function createCartStore(backend, { loadTimeout = LOAD_TIMEOUT, echoTimeout = ECHO_TIMEOUT } = {}) {
  const SIGNED_OUT = { uid: null, status: 'ready', items: [] };
  let state = SIGNED_OUT;
  let session = null;
  const listeners = new Set();
  const failureListeners = new Set();
  // Sessions (also ones already left) with a change still on its way to the server.
  const saving = new Set();
  let whenSaved = [];

  const set = (next) => {
    state = next;
    listeners.forEach((listener) => listener());
  };

  /** The saved items with this tab's unsaved changes on top, so quick clicks add up correctly. */
  const current = (from) => {
    const items = new Map(from.saved);
    from.unsaved.forEach(({ item }, key) => (item ? items.set(key, item) : items.delete(key)));
    return items;
  };
  const show = (from) => set({ uid: from.uid, status: 'ready', items: [...current(from).values()].sort(byAge) });

  const stop = () => {
    if (!session) return;
    clearTimeout(session.timer);
    session.unsubscribe?.();
    session = null;
  };

  function start(uid) {
    const mine = { uid, saved: new Map(), unsaved: new Map(), waiting: [], saving: false, loaded: false, timer: 0, unsubscribe: null };
    session = mine;
    set({ uid, status: 'loading', items: [] });
    const failed = () => {
      if (session !== mine) return;
      clearTimeout(mine.timer);
      set({ uid, status: 'error', items: [] });
    };
    mine.timer = setTimeout(() => !mine.loaded && failed(), loadTimeout);
    mine.unsubscribe = backend.listen(
      uid,
      (items) => {
        if (session !== mine) return;
        clearTimeout(mine.timer);
        mine.saved = new Map(items.map((item) => [item.key, item]));
        mine.unsaved.forEach((entry, key) => entry.stored && same(mine.saved.get(key), entry.item) && mine.unsaved.delete(key));
        mine.loaded = true;
        show(mine);
        // Products added while the cart was still loading.
        mine.waiting.splice(0).forEach((change) => apply(mine, change));
      },
      failed,
    );
  }

  function apply(mine, change) {
    const changes = change(current(mine));
    if (!changes.length) return;
    changes.forEach(([key, item]) => mine.unsaved.set(key, { item, sent: false, stored: false }));
    show(mine);
    send(mine);
  }

  /** One save at a time, so an older quantity can never land on top of a newer one. */
  function send(mine) {
    if (mine.saving) return;
    const batch = [...mine.unsaved].filter(([, entry]) => !entry.sent);
    if (!batch.length) {
      saving.delete(mine);
      if (!saving.size) whenSaved.splice(0).forEach((done) => done());
      return;
    }
    mine.saving = true;
    saving.add(mine);
    batch.forEach(([, entry]) => (entry.sent = true));
    // Entries replaced by a newer change meanwhile are left alone.
    const each = (act) => batch.forEach(([key, entry]) => mine.unsaved.get(key) === entry && act(key, entry));
    const next = () => {
      mine.saving = false;
      send(mine);
    };
    backend.save(mine.uid, batch.map(([key, { item }]) => [key, item])).then(
      () => {
        each((key, entry) => {
          if (same(mine.saved.get(key), entry.item)) return mine.unsaved.delete(key);
          // Keep showing it until the live update arrives; older updates may still be on their way.
          entry.stored = true;
          if (entry.item) mine.saved.set(key, entry.item);
          else mine.saved.delete(key);
          setTimeout(() => {
            if (mine.unsaved.get(key) !== entry) return;
            mine.unsaved.delete(key);
            if (session === mine) show(mine);
          }, echoTimeout);
        });
        next();
      },
      (error) => {
        each((key) => mine.unsaved.delete(key));
        if (session === mine) {
          show(mine); // back to what is really saved
          failureListeners.forEach((listener) => listener(error));
        }
        next();
      },
    );
  }

  return {
    get: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    onSaveFailed(listener) {
      failureListeners.add(listener);
      return () => failureListeners.delete(listener);
    },
    /** The signed-in user's ID, or null. The previous cart is gone before the next one is requested. */
    setUser(uid) {
      if ((session?.uid ?? null) === uid) return;
      stop();
      set(SIGNED_OUT);
      if (uid) start(uid);
    },
    /** Resolves once every change made so far has been saved or has failed. */
    settled: () => (saving.size ? new Promise((done) => whenSaved.push(done)) : Promise.resolve()),
    /** Loads the same user's cart again after an error. */
    retry() {
      const uid = session?.uid;
      if (!uid) return;
      stop();
      start(uid);
    },
    /**
     * Changes the cart of `uid`: `change` gets the current items (a Map by key) and returns
     * [[key, item | null]]. Returns false, changing nothing, when `uid` isn't the current user.
     */
    update(uid, change) {
      if (!uid || session?.uid !== uid || state.status === 'error') return false;
      if (session.loaded) apply(session, change);
      else session.waiting.push(change);
      return true;
    },
  };
}
