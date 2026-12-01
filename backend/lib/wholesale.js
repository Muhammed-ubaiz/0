// Wholesale products: bulk packs whose name says "Wholesale" or "Bulk". They can only
// be bought by a signed-in business account with a shop address on file.
// Keep in step with frontend/src/lib/wholesale.js.
import { EMIRATES, isUaePhone } from './orders.js';

const WHOLESALE = /\b(wholesale|bulk)\b/i;

export const isWholesale = (product) => WHOLESALE.test(product?.title ?? '');

const clean = (value, min, max) => {
  if (typeof value !== 'string') return null;
  const text = value.trim().replace(/\s+/g, ' ');
  return text.length >= min && text.length <= max ? text : null;
};

export class ProfileError extends Error {
  constructor(message) {
    super(message);
    this.status = 400;
  }
}

/** Validates the business details a customer saves on their account. */
export function buildBusinessProfile(body, user, now = new Date()) {
  const businessName = clean(body?.businessName, 2, 120);
  if (!businessName) throw new ProfileError('Please enter your shop or business name.');
  const contactName = clean(body?.contactName ?? '', 0, 100);
  if (contactName === null) throw new ProfileError('Contact name can be up to 100 characters.');
  if (!isUaePhone(body?.phone)) throw new ProfileError('Please enter a UAE phone number.');
  if (!EMIRATES.includes(body?.emirate)) throw new ProfileError('Please choose an emirate.');
  const area = clean(body?.area, 2, 100);
  if (!area) throw new ProfileError('Please enter the area or city of your shop.');
  const address = clean(body?.address, 5, 300);
  if (!address) throw new ProfileError('Please enter your shop address.');

  return {
    uid: user.uid,
    email: user.email ?? null,
    businessName,
    contactName: contactName || null,
    phone: String(body.phone).trim(),
    emirate: body.emirate,
    area,
    address,
    updatedAt: now.toISOString(),
  };
}

/** A profile is enough for wholesale buying once it has a business name and shop address. */
export const isBusinessProfile = (profile) => Boolean(profile?.businessName && profile?.address && profile?.phone);
