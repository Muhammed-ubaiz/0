// The signed-in customer's own profile in Firestore (customers/{uid}): name, phone, delivery
// addresses and their wholesale request. firestore.rules let each customer read and write only
// their own profile, check every field, and keep wholesale approval for the store's admins.
import { loadFirestore } from '../firebase';

export const MAX_ADDRESSES = 10;
const NONE = { status: 'none' };
const now = () => new Date().toISOString();

async function db() {
  const fs = await loadFirestore();
  if (!fs) throw new Error('Accounts are not available on this site yet.');
  return fs;
}

/** Firestore's errors as messages a customer can act on. */
function explain(error) {
  if (error?.code === 'permission-denied') return new Error('That change isn’t allowed. Please refresh the page and try again.', { cause: error });
  if (error?.code === 'unavailable' || error?.code === 'deadline-exceeded') return new Error('We couldn’t reach the server. Check your connection and try again.', { cause: error });
  return new Error(error?.message || 'Something went wrong. Please try again.', { cause: error });
}

/** Only the fields the rules allow, so older or partial records save cleanly. */
function shape(user, profile, patch = {}) {
  const next = { ...(profile ?? {}), ...patch };
  return {
    uid: user.uid,
    email: user.email ?? '',
    name: String(next.name ?? user.displayName ?? '').slice(0, 100),
    phone: String(next.phone ?? '').slice(0, 30),
    addresses: Array.isArray(next.addresses) ? next.addresses.slice(0, MAX_ADDRESSES) : [],
    wholesale: next.wholesale && typeof next.wholesale === 'object' ? next.wholesale : NONE,
    // Set only by an admin; kept unchanged (the rules refuse any change by the customer).
    ...(typeof profile?.blocked === 'boolean' ? { blocked: profile.blocked } : {}),
    createdAt: profile?.createdAt ?? now(),
    updatedAt: now(),
  };
}

async function write(user, data) {
  const fs = await db();
  try {
    await fs.setDoc(fs.doc(fs.db, 'customers', user.uid), data);
    return data;
  } catch (error) {
    throw explain(error);
  }
}

export async function readProfile(user) {
  const fs = await db();
  try {
    const snap = await fs.getDoc(fs.doc(fs.db, 'customers', user.uid));
    return snap.exists() ? snap.data() : null;
  } catch (error) {
    throw explain(error);
  }
}

/**
 * The profile, created on first sign-in so every registered customer is on the admin's list.
 * Safe to call twice at once (sign-up and the sign-in listener): a lost race re-reads.
 */
export async function ensureProfile(user, extra = {}) {
  const existing = await readProfile(user);
  if (existing) return existing;
  try {
    return await write(user, shape(user, null, extra));
  } catch (error) {
    const now = await readProfile(user).catch(() => null);
    if (now) return now;
    throw error;
  }
}

/** Name and phone. */
export const saveDetails = (user, profile, { name, phone }) => write(user, shape(user, profile, { name: name.trim(), phone: phone.trim() }));

/** The full list of delivery addresses; the first marked default is used at checkout. */
export const saveAddresses = (user, profile, addresses) => write(user, shape(user, profile, { addresses }));

/** Sends shop details as a wholesale request; an admin approves it in the dashboard. */
export function requestWholesale(user, profile, business) {
  const wholesale = {
    status: 'pending',
    businessName: business.businessName.trim(),
    contactName: (business.contactName ?? '').trim(),
    phone: business.phone.trim(),
    emirate: business.emirate,
    area: business.area.trim(),
    address: business.address.trim(),
    tradeLicense: (business.tradeLicense ?? '').trim(),
    requestedAt: now(),
  };
  return write(user, shape(user, profile, { wholesale }));
}

/** Withdraws a request that hasn't been approved. */
export const withdrawWholesale = (user, profile) => write(user, shape(user, profile, { wholesale: NONE }));

export const wholesaleStatusOf = (profile) => profile?.wholesale?.status ?? 'none';
