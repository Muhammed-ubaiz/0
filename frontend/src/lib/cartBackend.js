// The cart in Firestore: customers/{uid}/cart/{handle:mode[:variant]}, one document per product and option, so
// the same product can't be in a cart twice. firestore.rules let only that customer read or write
// it. Only what and how many is saved; prices always come from the catalogue, and the order
// server works them out again at checkout.
//
// Loading and saving are single requests (the "lite" SDK): they finish fast enough to survive a
// refresh or a closed tab. The live connection can take seconds to open, so it only brings in
// later changes, such as those made in another tab.
import { loadAuthSdk, loadFirestore, loadLiveFirestore } from '../firebase';

const items = (fs, uid) => fs.collection(fs.db, 'customers', uid, 'cart');
const read = (snapshot) => snapshot.docs.map((doc) => ({ ...doc.data(), key: doc.id }));

export const cartBackend = {
  listen(uid, onItems, onError) {
    let stopped = false;
    let live = false;
    let unsubscribe = () => {};
    const failed = (error) => !stopped && onError(error);

    loadFirestore()
      .then((fs) => {
        if (!fs) throw new Error('Firebase is not set up.');
        return stopped ? null : fs.getDocs(items(fs, uid));
      })
      .then((snapshot) => snapshot && !stopped && !live && onItems(read(snapshot)))
      .catch((error) => !live && failed(error));

    loadLiveFirestore()
      .then((fs) => {
        if (stopped || !fs) return;
        unsubscribe = fs.onSnapshot(
          items(fs, uid),
          { includeMetadataChanges: true },
          (snapshot) => {
            // Wait for the server's answer first: an empty local copy isn't an empty cart.
            if (stopped || (!live && snapshot.metadata.fromCache)) return;
            live = true;
            onItems(read(snapshot));
          },
          failed,
        );
      })
      .catch(() => {}); // the cart still works, only without updates from other tabs
    return () => {
      stopped = true;
      unsubscribe();
    };
  },

  async save(uid, changes) {
    const [fs, { auth }] = await Promise.all([loadFirestore(), loadAuthSdk()]);
    // The signed-in user changed while this was on its way: never write with someone else's sign-in.
    if (auth.currentUser?.uid !== uid) throw new Error('This cart belongs to another account.');
    const batch = fs.writeBatch(fs.db);
    changes.forEach(([key, item]) => {
      const ref = fs.doc(items(fs, uid), key);
      if (item) batch.set(ref, { handle: item.handle, mode: item.mode, ...(item.variant ? { variant: item.variant } : {}), quantity: item.quantity, addedAt: item.addedAt });
      else batch.delete(ref);
    });
    await batch.commit();
  },
};
