import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowRightLeft, Check, FileText, Heart, MessageCircle, PackageSearch, RotateCcw, ShoppingCart, Store, Truck, Wallet } from 'lucide-react';
import ProductShelf from '../components/home/ProductShelf';
import ProductGallery from '../components/product/ProductGallery';
import VariantPicker from '../components/product/VariantPicker';
import WholesaleLock from '../components/product/WholesaleLock';
import WholesaleProductView from '../components/product/WholesaleProductView';
import Button from '../components/ui/Button';
import EmptyState from '../components/ui/EmptyState';
import { Breadcrumbs } from '../components/ui/PageIntro';
import QuantityStepper from '../components/ui/QuantityStepper';
import Seo from '../components/ui/Seo';
import { useAuth } from '../context/auth';
import { useCart, useWishlist } from '../context/cart';
import { whatsappLink } from '../data/site';
import { MATERIALS, categoryName, discountPercent, formatAED, getProduct, imageUrl, inCategory, materialsOf, shortTitle, wholesaleInCategory, wholesaleProducts } from '../lib/catalog';
import { DELIVERY_FEE, FREE_DELIVERY_FROM, vatNote } from '../lib/pricing';
import { isValidPrice, lineTotal, originalPrice, packLabel, packOf, pricePerPiece, roundAED, specsOf } from '../lib/productData';
import { breadcrumbLd, productLd } from '../lib/seo';
import { COMPARE_MAX, compareList, recentlyViewed } from '../lib/storedList';
import { toast } from '../lib/alert';
import { findVariant, retailPriceRange, sellsRetail, sellsWholesale, unitPrice, variantsOf, wholesaleMoq } from '../lib/wholesale';

const PROMISES = [
  { icon: Truck, text: `Delivery across all 7 emirates. Free over AED ${FREE_DELIVERY_FROM}.` },
  { icon: Wallet, text: 'Pay by cash on delivery or bank transfer.' },
  { icon: RotateCcw, text: 'Unopened items can be returned within 7 days.' },
];

export default function ProductDetails() {
  const { handle } = useParams();
  return <ProductView key={handle} handle={handle} />;
}

function Tabs({ tabs }) {
  const [active, setActive] = useState(tabs[0].key);
  const tab = tabs.find((item) => item.key === active);
  return (
    <div>
      <div className="no-scrollbar flex gap-1 overflow-x-auto border-b border-line" role="tablist" aria-label="Product information">
        {tabs.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            id={`tab-${item.key}`}
            aria-selected={item.key === active}
            aria-controls={`panel-${item.key}`}
            onClick={() => setActive(item.key)}
            className={`-mb-px h-12 shrink-0 border-b-2 px-4 text-[14.5px] font-bold transition-colors ${item.key === active ? 'border-brand text-brand' : 'border-transparent text-ink/65 hover:text-navy'}`}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`panel-${tab.key}`} aria-labelledby={`tab-${tab.key}`} className="py-6">
        {tab.content}
      </div>
    </div>
  );
}

function ProductView({ handle }) {
  const product = getProduct(handle);
  const navigate = useNavigate();
  const { addToCart } = useCart();
  const { user, canBuyWholesale, wholesalePricesReady } = useAuth();
  const { toggleWishlist, isInWishlist } = useWishlist();
  const comparing = compareList.use();
  const recent = recentlyViewed.use();
  const [params] = useSearchParams();
  // A product sold in both stores opens in the mode the visitor came from (?mode=wholesale).
  const canRetail = product ? sellsRetail(product) : false;
  const canTrade = product ? sellsWholesale(product) : false;
  const [mode, setMode] = useState(() => ((params.get('mode') === 'wholesale' || !canRetail) && canTrade ? 'wholesale' : 'retail'));
  const moq = mode === 'wholesale' && product ? wholesaleMoq(product) : 1;
  const [quantity, setQuantity] = useState(moq);
  const [added, setAdded] = useState(false);
  // Starts on the first option that can be bought.
  const [variantId, setVariantId] = useState(() => {
    const options = variantsOf(product);
    return (options.find((option) => option.in_stock !== false) ?? options[0])?.id;
  });
  // The list as it was when this page opened, so this product doesn't appear in its own "recently viewed".
  const [earlier] = useState(() => recent.filter((item) => item !== handle));

  useEffect(() => {
    if (product) recentlyViewed.add(product.handle);
  }, [product]);

  if (!product) {
    return (
      <>
        <Seo title="Product not found" noindex />
        <EmptyState heading="h1" icon={PackageSearch} title="Product not found" text="This product may no longer be available.">
          <Button to="/shop">Back to shop</Button>
        </EmptyState>
      </>
    );
  }

  const images = product.images?.length ? product.images : [product.image];
  const variant = findVariant(product, variantId);
  const specs = specsOf(product, variant);
  const price = unitPrice(product, mode, quantity, variant);
  // The regular price belongs to the product's own price, not to an option priced on its own.
  const off = mode === 'retail' && price === product.price ? discountPercent(product) : 0;
  const sku = variant?.sku || product.sku;
  const tiers = mode === 'wholesale' ? (product.wholesale?.tiers ?? []) : [];
  const switchMode = (next) => {
    setMode(next);
    setQuantity(next === 'wholesale' ? wholesaleMoq(product) : 1);
  };
  const saved = isInWishlist(product.handle);
  const inCompare = comparing.includes(product.handle);
  const wholesale = mode === 'wholesale';
  const locked = wholesale && !canBuyWholesale;
  const pack = packOf(product, { variant, mode });
  const range = retailPriceRange(product);
  const perPiece = pricePerPiece(price, pack.pieces);
  const priced = isValidPrice(price);
  // A wholesale price that is hidden (no approved account) or still loading doesn't make the pack out of stock.
  const priceHidden = mode === 'wholesale' && (!canBuyWholesale || !wholesalePricesReady);
  const inStock = (variant ?? product).in_stock !== false && (priced || priceHidden);
  const materials = materialsOf(product).map((id) => MATERIALS.find((item) => item.id === id).label);
  const name = shortTitle(product);
  // Wholesale packs and retail products are listed separately, so related items stay on the same side.
  const related = (
    wholesale
      ? [...wholesaleInCategory(product.category), ...wholesaleProducts.filter((item) => item.category !== product.category)]
      : inCategory(product.category)
  ).filter((item) => item.handle !== product.handle);
  const quoteLink = `/wholesale?quote=${product.handle}#bulk-enquiry`;
  const crumbs = wholesale
    ? [{ label: 'Home', to: '/' }, { label: 'Wholesale', to: '/wholesale' }, { label: name }]
    : [{ label: 'Home', to: '/' }, { label: categoryName(product.category), to: `/category/${product.category}` }, { label: name }];
  const recentProducts = earlier.map(getProduct).filter(Boolean);

  const facts = [
    // A wholesale pack is sold by the pack: one pack is the smallest order the cart takes.
    ['Minimum order', wholesale ? `${moq} ${moq === 1 ? 'pack' : 'packs'}` : null],
    ['Carton quantity', wholesale && product.wholesale?.cartonQty ? `${product.wholesale.cartonQty} packs per carton` : null],
    ['Capacity', specs.capacity],
    // Details entered in the admin come first; otherwise they are read from the product name.
    ['Size', specs.size],
    ['Colour', product.color || null],
    [pack.pieces ? 'Pack quantity' : 'Pack sizes', packLabel(pack)],
    ['Price per piece', perPiece ? formatAED(perPiece) : null],
  ].filter(([, value]) => value);

  const rows = [
    ['SKU', sku],
    ['Option', variant?.name],
    ['Category', categoryName(product.category)],
    ['Material', product.material || materials.join(', ') || null],
    ...facts,
    ['Brand', product.vendor],
    ['Availability', inStock ? 'In stock' : 'Out of stock'],
  ].filter(([, value]) => value);

  const enquiry = whatsappLink(`Hello Ideal Pack, I'd like to ask about ${product.title} (SKU ${sku}${variant ? `, ${variant.name}` : ''}), quantity ${quantity}.`);

  const add = () => {
    if (!addToCart(product, quantity, mode, variantId)) return;
    setAdded(true);
    setTimeout(() => setAdded(false), 1500);
  };

  const buyNow = () => {
    if (addToCart(product, quantity, mode, variantId)) navigate('/checkout');
  };

  const toggleCompare = () => {
    if (!inCompare && comparing.length >= COMPARE_MAX) {
      toast(`You can compare up to ${COMPARE_MAX} products`, { tone: 'error', action: { label: 'Compare', to: '/compare' } });
      return;
    }
    compareList.toggle(product.handle);
    toast(inCompare ? 'Removed from compare' : 'Added to compare', inCompare ? {} : { action: { label: 'Compare', to: '/compare' } });
  };

  const tabs = [
    {
      key: 'description',
      label: 'Description',
      content: (
        <div className="max-w-3xl space-y-4 text-[15px] leading-relaxed text-ink/80">
          <p>{product.description}</p>
          {facts.length > 0 && (
            <ul className="grid gap-2 sm:grid-cols-2">
              {facts.map(([label, value]) => (
                <li key={label} className="flex items-center gap-2.5 text-[14px]">
                  <Check size={16} className="shrink-0 text-brand" aria-hidden="true" />
                  <span><strong className="font-semibold text-navy">{label}:</strong> {value}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ),
    },
    {
      key: 'specs',
      label: 'Specifications',
      content: (
        <dl className="max-w-2xl overflow-hidden rounded-md border border-line">
          {rows.map(([label, value], index) => (
            <div key={label} className={`grid grid-cols-[150px_1fr] gap-4 px-4 py-3 text-[14px] sm:grid-cols-[200px_1fr] ${index % 2 ? 'bg-white' : 'bg-mist'}`}>
              <dt className="font-semibold text-ink/70">{label}</dt>
              <dd className="text-navy">{value}</dd>
            </div>
          ))}
          <p className="border-t border-line px-4 py-2.5 text-[12.5px] text-ink/65">Size, capacity and pack details come from our product records. Ask us if you need exact measurements.</p>
        </dl>
      ),
    },
    {
      key: 'delivery',
      label: 'Delivery and returns',
      content: (
        <div className="grid max-w-3xl gap-5 text-[14.5px] leading-relaxed text-ink/80 sm:grid-cols-2">
          <div>
            <h3 className="flex items-center gap-2 text-[16px] font-bold"><Truck size={18} className="text-brand" aria-hidden="true" /> Delivery</h3>
            <p className="mt-2">We deliver to all 7 emirates from Sharjah. Delivery is AED {DELIVERY_FEE} on orders under AED {FREE_DELIVERY_FROM}, and free from AED {FREE_DELIVERY_FROM}. Pay by cash on delivery or bank transfer.</p>
          </div>
          <div>
            <h3 className="flex items-center gap-2 text-[16px] font-bold"><RotateCcw size={18} className="text-brand" aria-hidden="true" /> Returns</h3>
            <p className="mt-2">
              Unopened items in their original packaging can be returned within 7 days of delivery. Opened food-contact packaging can only be returned if faulty.{' '}
              <Link to="/refund-policy" className="font-semibold text-blue hover:underline">Read the full policy</Link>
            </p>
          </div>
        </div>
      ),
    },
  ];

  // Both stores: switch between retail and wholesale buying.
  const modeSwitch = canRetail && canTrade && (
    <div className={`mt-4 grid grid-cols-2 gap-1 border border-line p-1 ${wholesale ? 'rounded-[12px]' : 'rounded-md'}`} role="group" aria-label="Buying as">
      {[['retail', 'Retail'], ['wholesale', 'Wholesale']].map(([value, label]) => (
        <button key={value} type="button" aria-pressed={mode === value} onClick={() => switchMode(value)} className={`h-9 text-[13.5px] font-bold transition-colors ${wholesale ? 'rounded-[9px]' : 'rounded-sm'} ${mode === value ? 'bg-brand text-white' : 'text-navy hover:bg-mist'}`}>
          {label}
        </button>
      ))}
    </div>
  );

  const seo = (
    <Seo
      title={name}
      path={`/product/${product.handle}`}
      description={`${name}${priced && !wholesale ? `, ${range.varies ? `from ${formatAED(range.from)}` : formatAED(price)}` : ''}. ${product.description.startsWith(product.title) ? 'Delivered across the UAE.' : product.description}`}
      image={imageUrl(images[0], 1200)}
      type="product"
      jsonLd={[
        productLd(product, mode),
        breadcrumbLd(crumbs.map((crumb) => crumb.to ? crumb : { ...crumb, to: `/product/${product.handle}` })),
      ]}
    />
  );

  // Wholesale packs have their own B2B layout; the retail page below is unchanged.
  if (wholesale) {
    return (
      <>
        {seo}
        <WholesaleProductView
          page={{
            product, images, name, sku, variant, variantId, setVariantId, price, moq, quantity, setQuantity, tiers, pack, perPiece,
            priced, inStock, specs, materials, locked, added, add, buyNow, saved, toggleWishlist, inCompare, toggleCompare,
            quoteLink, enquiry, crumbs, related, recentProducts, modeSwitch,
          }}
        />
      </>
    );
  }

  return (
    <>
      {seo}
      <div className="shell py-5 pb-24 lg:py-7 lg:pb-12">
        <Breadcrumbs items={crumbs} />

        <div className="mt-5 grid gap-7 md:grid-cols-2 lg:grid-cols-[1.15fr_1fr] lg:gap-12">
          <div className="min-w-0 md:sticky md:top-36 md:self-start">
            <ProductGallery
              images={images}
              title={product.title}
              badge={
                (off > 0 || wholesale) && (
                  <div className="pointer-events-none absolute left-3 top-3 flex flex-col items-start gap-1">
                    {off > 0 && <span className="rounded-sm bg-red px-2 py-1 text-[12.5px] font-bold text-white">−{off}%</span>}
                    {wholesale && <span className="rounded-sm bg-navy px-2 py-1 text-[12px] font-bold text-white">Wholesale</span>}
                  </div>
                )
              }
            />
          </div>

          <div className="min-w-0">
            <Link to={`/category/${product.category}`} className="text-[12px] font-bold uppercase tracking-[0.08em] text-blue hover:underline">
              {categoryName(product.category)}
            </Link>
            <h1 className="mt-2 text-[22px] font-extrabold leading-[1.25] tracking-[-0.02em] sm:text-[28px] md:text-[23px] lg:text-[28px]">{product.title}</h1>
            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[13px]">
              <span className="text-ink/65">SKU: <span className="font-mono font-semibold text-navy">{sku}</span></span>
              {inStock ? (
                <span className="inline-flex items-center gap-1.5 font-semibold text-success"><span className="size-2 rounded-full bg-success" aria-hidden="true" /> In stock</span>
              ) : (
                <span className="font-semibold text-red">Out of stock</span>
              )}
              {product.vendor && <span className="text-ink/65">Brand: <span className="font-semibold text-navy">{product.vendor}</span></span>}
            </div>

            <div className="mt-5 rounded-md border border-line bg-mist p-4 sm:p-5">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className={`font-mono text-[30px] font-extrabold leading-none sm:text-[34px] ${off ? 'text-red' : 'text-navy'}`}>{formatAED(price)}</span>
                {off > 0 && (
                  <>
                    <s className="font-mono text-[17px] text-ink/65">{formatAED(product.compare_at_price)}</s>
                    <span className="rounded-sm bg-red px-1.5 py-0.5 text-[12px] font-bold text-white">Save {formatAED(roundAED(originalPrice(product) - product.price))}</span>
                  </>
                )}
              </div>
              <p className="mt-2 text-[13px] text-ink/65">
                {wholesale ? 'Wholesale price per pack' : 'Price'}{vatNote() && `${wholesale ? ',' : ''} ${vatNote()}`}{perPiece ? <> · <span className="font-mono font-semibold text-navy">{formatAED(perPiece)}</span> per piece</> : null}
              </p>
            </div>

            {canRetail && canTrade && (
              <div className="mt-4 grid grid-cols-2 gap-1 rounded-md border border-line p-1" role="group" aria-label="Buying as">
                {[['retail', 'Retail'], ['wholesale', 'Wholesale']].map(([value, label]) => (
                  <button key={value} type="button" aria-pressed={mode === value} onClick={() => switchMode(value)} className={`h-9 rounded-sm text-[13.5px] font-bold transition-colors ${mode === value ? 'bg-brand text-white' : 'text-navy hover:bg-mist'}`}>
                    {label}
                  </button>
                ))}
              </div>
            )}
            <VariantPicker product={product} value={variantId} onChange={setVariantId} className="mt-4" />
            {tiers.length > 0 && (
              <table className="mt-4 w-full overflow-hidden rounded-md border border-line text-[13.5px]">
                <caption className="sr-only">Quantity pricing</caption>
                <thead className="bg-mist text-left text-[12px] uppercase tracking-[0.06em] text-ink/65">
                  <tr><th className="px-3 py-2 font-semibold">Packs</th><th className="px-3 py-2 font-semibold">Price per pack</th></tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {[{ minQty: moq, price: product.wholesale?.price ?? product.price }, ...tiers].map((tier, index, list) => (
                    <tr key={tier.minQty} className={quantity >= tier.minQty && (index === list.length - 1 || quantity < list[index + 1].minQty) ? 'bg-sky font-semibold' : ''}>
                      <td className="px-3 py-2">{index === list.length - 1 ? `${tier.minQty}+` : `${tier.minQty} – ${list[index + 1].minQty - 1}`}</td>
                      <td className="px-3 py-2 font-mono">{formatAED(tier.price)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {facts.length > 0 && (
              <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-2 lg:grid-cols-3">
                {facts.slice(0, 3).map(([label, value]) => (
                  <div key={label} className="rounded-md border border-line px-3 py-2.5">
                    <dt className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-ink/65">{label}</dt>
                    <dd className="mt-0.5 text-[14px] font-bold text-navy">{value}</dd>
                  </div>
                ))}
              </dl>
            )}

            <div className="mt-5 flex flex-wrap gap-2.5">
              {locked ? (
                <WholesaleLock className="min-w-0 flex-1" />
              ) : (
                <>
                  <QuantityStepper value={quantity} onChange={setQuantity} min={moq} />
                  <Button size="md" variant="brand" className="min-w-[160px] flex-1" onClick={add} disabled={!inStock}>
                    {added ? <Check size={18} /> : <ShoppingCart size={18} />} {added ? 'Added to cart' : 'Add to Cart'}
                  </Button>
                </>
              )}
            </div>
            {wholesale && (
              <p className="mt-3 rounded-md border border-blue/25 bg-sky px-4 py-3 text-[13.5px] leading-relaxed text-navy">
                <strong>Wholesale product.</strong>{' '}
                {canBuyWholesale
                  ? 'Your business account can buy this pack.'
                  : user
                    ? 'Add your shop name and address to your account to buy wholesale packs.'
                    : 'Sign in with a business account (shop name and address) to buy wholesale packs.'}
              </p>
            )}
            {!locked && (
              <Button variant="navy" className="mt-2.5 w-full" onClick={buyNow} disabled={!inStock}>
                Buy Now
              </Button>
            )}

            <div className="mt-3 grid grid-cols-3 gap-2">
              {[
                { icon: Heart, label: saved ? 'Saved' : 'Wishlist', onClick: () => toggleWishlist(product), pressed: saved, iconClass: saved ? 'fill-red text-red' : '' },
                { icon: ArrowRightLeft, label: inCompare ? 'Comparing' : 'Compare', onClick: toggleCompare, pressed: inCompare },
                { icon: FileText, label: wholesale ? 'Get a quote' : 'Bulk enquiry', onClick: () => navigate(quoteLink) },
              ].map(({ icon: Icon, label, onClick, pressed, iconClass = '' }) => (
                <button
                  key={label}
                  type="button"
                  onClick={onClick}
                  aria-pressed={pressed}
                  className={`flex h-11 items-center justify-center gap-1.5 rounded-md border text-[13px] font-semibold transition-colors ${pressed ? 'border-brand bg-sky text-brand' : 'border-line text-navy hover:border-navy/40 hover:bg-mist'}`}
                >
                  <Icon size={16} className={iconClass} aria-hidden="true" /> {label}
                </button>
              ))}
            </div>
            <a href={enquiry} target="_blank" rel="noreferrer" className="mt-2 flex h-11 items-center justify-center gap-2 rounded-md text-[13.5px] font-semibold text-navy hover:bg-mist">
              <MessageCircle size={17} aria-hidden="true" /> Ask about this product on WhatsApp
            </a>

            <ul className="mt-4 divide-y divide-line rounded-md border border-line">
              {PROMISES.map(({ icon: Icon, text }) => (
                <li key={text} className="flex items-center gap-3 px-4 py-3 text-[13.5px] text-navy">
                  <Icon size={18} className="shrink-0 text-brand" aria-hidden="true" />
                  {text}
                </li>
              ))}
              {!wholesale && (
                <li className="flex items-center gap-3 px-4 py-3 text-[13.5px] text-navy">
                  <Store size={18} className="shrink-0 text-brand" aria-hidden="true" />
                  Need cartons? <Link to="/wholesale" className="font-semibold text-blue hover:underline">See wholesale packs</Link>
                </li>
              )}
            </ul>
          </div>
        </div>

        <div className="mt-10 lg:mt-14">
          <Tabs tabs={tabs} />
        </div>
      </div>

      {related.length > 0 && (
        <ProductShelf
          id="pdp-related"
          title={wholesale ? 'Related Wholesale Products' : 'Related Products'}
          tinted
          tabs={[{ key: 'related', label: categoryName(product.category), items: related.slice(0, 12), linkTo: wholesale ? '/wholesale' : `/category/${product.category}` }]}
        />
      )}
      {recentProducts.length > 0 && (
        <ProductShelf id="pdp-recent" title="Recently Viewed" tabs={[{ key: 'recent', label: 'Recently viewed', items: recentProducts, linkTo: '/shop' }]} />
      )}

      {/* Sticky buy bar on phones and tablets. */}
      <div className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-3 border-t border-line bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-4px_16px_-10px_rgb(0_35_77/0.3)] lg:hidden">
        <div className="min-w-0">
          <p className="font-mono text-[17px] font-extrabold leading-tight text-navy">{formatAED(priced ? lineTotal(price, quantity) : null)}</p>
          <p className="text-[11.5px] text-ink/65">{quantity > 1 ? `${quantity} × ${formatAED(price)}` : vatNote()}</p>
        </div>
        {locked ? (
          <WholesaleLock className="flex-1" />
        ) : (
          <Button variant="brand" className="flex-1" onClick={add} disabled={!inStock}>
            {added ? <Check size={17} /> : <ShoppingCart size={17} />} {added ? 'Added' : 'Add to Cart'}
          </Button>
        )}
      </div>

    </>
  );
}
