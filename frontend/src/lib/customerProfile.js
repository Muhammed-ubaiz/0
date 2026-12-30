// The signed-in customer's own profile (customers/{uid}): name, phone, delivery addresses and
// their wholesale request. Wholesale approval stays with the store's admins.
//
// PLACEHOLDER: profiles used to be read and written in Firestore straight from the browser. Until
// the order server has profile routes backed by PostgreSQL, reading and saving fail with a clear
// message. Nobody can sign in meanwhile (context/AuthContext.jsx), so no page reaches them.
// TODO(postgres): GET/PUT /api/account/profile with the signed-in user's token.

export const MAX_ADDRESSES = 10;
const NONE = { status: 'none' };
const now = () => new Date().toISOString();

const UNAVAILABLE = 'Accounts are not available on this site yet.';
/**
 * 'customer' or 'wholesale': the two kinds of account are kept apart. Chosen at sign-up and never
 * changed. Older profiles have none: one that has sent a wholesale
 * request counts as wholesale, any other as a customer. No profile yet: a customer.
 */
export const accountTypeOf = (profile) =>
  profile?.accountType === 'wholesale' || profile?.accountType === 'customer'
    ? profile.accountType
    : (profile?.wholesale?.status ?? 'none') === 'none' ? 'customer' : 'wholesale';

/** Only the fields the rules allow, so older or partial records save cleanly. */
function shape(user, profile, patch = {}) {
  const next = { ...(profile ?? {}), ...patch };
  return {
    // Always saved, so an older profile keeps its type when its wholesale request changes.
    accountType: profile ? accountTypeOf(profile) : patch.accountType === 'wholesale' ? 'wholesale' : 'customer',
    uid: user.uid,
    email: user.email ?? '',
    name: String(next.name ?? user.displayName ?? '').slice(0, 100),
    phone: String(next.phone ?? '').slice(0, 30),
    addresses: Array.isArray(next.addresses) ? next.addresses.slice(0, MAX_ADDRESSES) : [],
    wholesale: next.wholesale && typeof next.wholesale === 'object' ? next.wholesale : NONE,
    // Set only by an admin; kept unchanged.
    ...(typeof profile?.blocked === 'boolean' ? { blocked: profile.blocked } : {}),
    createdAt: profile?.createdAt ?? now(),
    updatedAt: now(),
  };
}

// eslint-disable-next-line no-unused-vars
async function write(user, data) {
  throw new Error(UNAVAILABLE);
}

// eslint-disable-next-line no-unused-vars
export async function readProfile(user) {
  throw new Error(UNAVAILABLE);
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
