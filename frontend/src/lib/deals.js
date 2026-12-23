// Which products show in the homepage deals row. Pure functions (no catalogue import), so they
// can be unit-tested: lib/collections.js applies them to the retail catalogue.
import { discountPercent } from './productData.js';
import { retailPriceRange } from './wholesale.js';

/**
 * Products on offer, biggest discount first. An offer is a sale price set in the admin product
 * form (price below compare_at_price); removing the sale price ends it. Kept only when in stock
 * and when the sale price is the price the product really sells at (not one option among
 * others at different prices). `list` should already be the products the page may show.
 */
export function dealProducts(list, max = 18) {
  return list
    .filter((product) => product.in_stock !== false && discountPercent(product) > 0 && retailPriceRange(product).from === product.price)
    .sort((a, b) => discountPercent(b) - discountPercent(a))
    .slice(0, max);
}

/**
 * Poster order shared by both hero modes. A poster set to 'hide' never shows. Once any candidate
 * is set to 'show' (Featured), only those show. Order: priority (1 first, unset last), then the
 * order the candidates came in.
 */
function rankPosters(candidates, max) {
  const shown = candidates.filter((product) => product.promo?.hero !== 'hide');
  const featured = shown.filter((product) => product.promo?.hero === 'show');
  const rank = (product) => (Number.isInteger(product.promo?.priority) ? product.promo.priority : 100);
  return (featured.length ? featured : shown)
    .map((product, index) => ({ product, index }))
    .sort((a, b) => rank(a.product) - rank(b.product) || a.index - b.index)
    .map(({ product }) => product)
    .slice(0, max);
}

/**
 * The posters in the homepage sale hero: products on offer (the rules above, biggest discount
 * first), set up per product in the admin form (promo: hero, title, priority, background).
 */
export function heroPosters(list, max = 12) {
  return rankPosters(dealProducts(list, Infinity), max);
}

/**
 * Posters for when nothing is on offer: products marked Featured in their poster settings, then
 * the popular products given (featured and best sellers), in stock, with a photo and a real
 * retail price. They show their normal price, never a discount.
 */
export function popularPosters(list, popular, max = 12) {
  const candidates = [...new Set([...list.filter((product) => product.promo?.hero === 'show'), ...popular])];
  return rankPosters(
    candidates.filter((product) => list.includes(product) && product.in_stock !== false && product.image && retailPriceRange(product).from > 0),
    max,
  );
}
