// Wholesale prices for an approved wholesale account. The catalogue everyone loads has none
// (lib/productData.js, splitWholesalePrices); they are put into the products of this page in
// memory only, and never saved in this browser's catalogue copy. AuthContext loads them after an
// approved account signs in and takes them out again at sign-out.
//
// PLACEHOLDER: they used to be read straight from the database (wholesalePrices/{handle}). Until the order server
// has a wholesale-prices route for approved accounts, none are loaded.
// TODO(postgres): GET /api/account/wholesale-prices with the signed-in user's token.
import { products } from '../data/products';
import { splitWholesalePrices } from './productData.js';

let applied = false;

/** Reads the wholesale prices and puts them into the catalogue. Resolves to how many products got prices. */
export async function applyWholesalePrices() {
  applied = false;
  return 0;
}

/** Takes the wholesale prices out of the catalogue again (sign-out, or the account is no longer approved). */
export function clearWholesalePrices() {
  if (!applied) return false;
  for (const product of products) Object.assign(product, splitWholesalePrices(product).public);
  applied = false;
  return true;
}
