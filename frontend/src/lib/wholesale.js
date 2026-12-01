// Wholesale products: bulk packs whose name says "Wholesale" or "Bulk". Only signed-in
// business accounts with a shop address can buy them; the server checks this too.
// Keep in step with backend/lib/wholesale.js.
const WHOLESALE = /\b(wholesale|bulk)\b/i;

export const isWholesale = (product) => WHOLESALE.test(product?.title ?? '');
