// Homepage sale hero settings: per-product poster options and the sale heading.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { homepageInput, productInput, promoInput } from '../lib/validate.js';

test('poster options: known values only, sensible defaults, priority 1 to 99', () => {
  assert.deepEqual(promoInput(undefined), { hero: 'auto', title: '', priority: null, background: 'blue' });
  assert.deepEqual(promoInput({ hero: 'show', title: ' Foil trays ', priority: '3', background: 'ocean' }), { hero: 'show', title: 'Foil trays', priority: 3, background: 'ocean' });
  assert.deepEqual(promoInput({ hero: 'everywhere', background: 'url(evil)' }), { hero: 'auto', title: '', priority: null, background: 'blue' });
  assert.throws(() => promoInput({ priority: 0 }), /1 to 99/);
  assert.throws(() => promoInput({ priority: 2.5 }), /1 to 99/);
  assert.throws(() => promoInput({ title: 'x'.repeat(41) }));
});

test('a saved product keeps its poster options', () => {
  const product = productInput({ title: 'Foil Tray', channel: 'retail', category: 'foil', regularPrice: '10', salePrice: '8', promo: { hero: 'hide', priority: 1 } }, { categories: [{ handle: 'foil' }] });
  assert.equal(product.price, 8);
  assert.equal(product.compare_at_price, 10);
  assert.deepEqual(product.promo, { hero: 'hide', title: '', priority: 1, background: 'blue' });
});

test('homepage settings keep the sale hero heading, with defaults when empty', () => {
  const isRetailHandle = () => true;
  assert.deepEqual(homepageInput({ sections: [] }, { isRetailHandle }).saleHero, { enabled: true, heading: 'GRAND PACKAGING SALE', subtitle: 'Big Deals. Better Packaging.', popularHeading: 'POPULAR PACKAGING PICKS', popularSubtitle: 'Quality packaging for every business.' });
  assert.deepEqual(homepageInput({ sections: [], saleHero: { enabled: false, heading: 'Summer Packaging Sale', subtitle: 'Up to half off', popularHeading: 'Shop Our Favourites', popularSubtitle: '' } }, { isRetailHandle }).saleHero, { enabled: false, heading: 'Summer Packaging Sale', subtitle: 'Up to half off', popularHeading: 'Shop Our Favourites', popularSubtitle: 'Quality packaging for every business.' });
});
