// The per-customer cart store (src/lib/cartStore.js) with a pretend Firestore. Run with: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCartStore } from '../src/lib/cartStore.js';

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const item = (handle, quantity, addedAt = 1) => ({ key: `${handle}:retail`, handle, mode: 'retail', quantity, addedAt });
const add = (handle, amount = 1) => (items) => {
  const key = `${handle}:retail`;
  return [[key, item(handle, (items.get(key)?.quantity ?? 0) + amount, items.get(key)?.addedAt ?? 1)]];
};

/** Firestore stand-in: snapshots and saves only complete when the test says so. */
function setup(options) {
  const listens = [];
  const saves = [];
  const store = createCartStore({
    listen(uid, onItems, onError) {
      const entry = { uid, onItems, onError, active: true };
      listens.push(entry);
      return () => (entry.active = false);
    },
    save: (uid, changes) => new Promise((resolve, reject) => saves.push({ uid, changes, resolve, reject })),
  }, options);
  const shown = () => store.get().items.map((entry) => `${entry.handle}x${entry.quantity}`);
  return { store, listens, saves, shown };
}

test('signing out empties the cart at once, stops listening and deletes nothing', () => {
  const { store, listens, saves, shown } = setup();
  store.setUser('A');
  assert.equal(store.get().status, 'loading');
  listens[0].onItems([item('cup', 2)]);
  assert.deepEqual(shown(), ['cupx2']);
  store.setUser(null);
  assert.deepEqual(store.get(), { uid: null, status: 'ready', items: [] });
  assert.equal(listens[0].active, false);
  assert.equal(saves.length, 0);
});

test('switching account: the old cart is gone before the new one loads, and late replies are ignored', () => {
  const { store, listens, shown } = setup();
  const seen = [];
  store.subscribe(() => seen.push({ ...store.get() }));
  store.setUser('A');
  listens[0].onItems([item('cup', 2)]);
  store.setUser('B');
  assert.equal(store.get().status, 'loading');
  assert.deepEqual(shown(), []);
  listens[0].onItems([item('cup', 5)]); // A's snapshot, late
  listens[0].onError(new Error('late'));
  assert.deepEqual([store.get().uid, store.get().status, shown()], ['B', 'loading', []]);
  listens[1].onItems([item('tray', 1)]);
  assert.deepEqual(shown(), ['trayx1']);
  assert.ok(seen.filter((state) => state.uid === 'B').every((state) => state.items.every((entry) => entry.handle !== 'cup')));
});

test('rapid switching A → B → A only ever uses the newest session', () => {
  const { store, listens, shown } = setup();
  for (const uid of ['A', 'B', 'A']) store.setUser(uid);
  listens[1].onItems([item('tray', 1)]);
  listens[0].onItems([item('old', 1)]); // A's own, but from the earlier session
  assert.deepEqual(shown(), []);
  listens[2].onItems([item('cup', 3)]);
  assert.deepEqual(shown(), ['cupx3']);
  assert.deepEqual(listens.map((entry) => entry.active), [false, false, true]);
});

test('a change made for one customer never touches another’s cart', () => {
  const { store, listens, saves, shown } = setup();
  store.setUser('B');
  listens[0].onItems([item('tray', 1)]);
  assert.equal(store.update('A', (items) => [...items.keys()].map((key) => [key, null])), false);
  assert.equal(store.update(null, add('cup')), false);
  assert.deepEqual(shown(), ['trayx1']);
  assert.equal(saves.length, 0);
});

test('quick clicks add up, are saved one at a time, and older updates can’t undo them', async () => {
  const { store, listens, saves, shown } = setup();
  store.setUser('A');
  listens[0].onItems([]);
  for (let i = 0; i < 3; i += 1) store.update('A', add('cup'));
  assert.deepEqual(shown(), ['cupx3']);
  assert.equal(saves.length, 1, 'the next save waits for the first');
  saves[0].resolve();
  await tick();
  assert.deepEqual(saves.map((entry) => entry.changes[0][1].quantity), [1, 3]);
  saves[1].resolve();
  await tick();
  assert.deepEqual(shown(), ['cupx3'], 'saved, live update not here yet');
  listens[0].onItems([item('cup', 1)]); // an older update, late
  assert.deepEqual(shown(), ['cupx3']);
  listens[0].onItems([item('cup', 3)]);
  listens[0].onItems([item('cup', 7)]); // changed in another tab
  assert.deepEqual(shown(), ['cupx7']);
});

test('without live updates a saved change stays; a removed product stays removed', async () => {
  const { store, listens, saves, shown } = setup({ echoTimeout: 5 });
  store.setUser('A');
  listens[0].onItems([item('cup', 1), item('tray', 1, 2)]);
  store.update('A', (items) => [['cup:retail', null], ['tray:retail', { ...items.get('tray:retail'), quantity: 4 }]]);
  saves[0].resolve();
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(shown(), ['trayx4']);
});

test('products added while the cart loads join the saved quantity; they are dropped if the user changes', () => {
  const { store, listens, saves, shown } = setup();
  store.setUser('A');
  assert.equal(store.update('A', add('cup')), true);
  assert.equal(saves.length, 0);
  listens[0].onItems([item('cup', 5)]);
  assert.deepEqual(shown(), ['cupx6']);
  store.setUser('B');
  store.update('B', add('tray'));
  store.setUser('C');
  listens[2].onItems([]);
  assert.deepEqual(shown(), []);
  assert.equal(saves.length, 1);
});

test('a failed save goes back to what is stored, and only the same customer is told', async () => {
  const { store, listens, saves, shown } = setup();
  let told = 0;
  store.onSaveFailed(() => (told += 1));
  store.setUser('A');
  listens[0].onItems([item('cup', 1)]);
  store.update('A', add('cup'));
  saves[0].reject(new Error('denied'));
  await tick();
  assert.deepEqual([shown(), told], [['cupx1'], 1]);
  store.update('A', add('cup'));
  store.setUser('B');
  saves[1].reject(new Error('denied'));
  await tick();
  assert.deepEqual([shown(), told, store.get().uid], [[], 1, 'B']);
});

test('a cart that can’t load says so, refuses changes, and can be retried', async () => {
  const { store, listens, shown } = setup({ loadTimeout: 5 });
  store.setUser('A');
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(store.get().status, 'error');
  assert.equal(store.update('A', add('cup')), false);
  store.retry();
  assert.equal(store.get().status, 'loading');
  listens[1].onItems([item('cup', 1)]);
  assert.deepEqual(shown(), ['cupx1']);
});

test('signing out can wait for a save on its way, and only for that', async () => {
  const { store, listens, saves, shown } = setup();
  await store.settled(); // nothing to save: resolves at once
  store.setUser('A');
  listens[0].onItems([]);
  store.update('A', add('cup'));
  store.update('A', add('tray')); // waits for the first save
  let done = false;
  store.setUser(null);
  store.settled().then(() => (done = true));
  assert.deepEqual(shown(), []);
  saves[0].resolve();
  await tick();
  assert.equal(done, false, 'the second product is still being saved');
  assert.deepEqual([saves[1].uid, saves[1].changes[0][0]], ['A', 'tray:retail']);
  saves[1].reject(new Error('offline'));
  await tick();
  assert.equal(done, true, 'a failed save doesn’t hold up signing out');
  assert.deepEqual(shown(), []);
});
