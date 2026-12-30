import { createElement, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRightLeft, Boxes, Check, Clock, FileText, Headset, Heart, Lock, MessageCircle, RotateCcw, Share2, ShieldCheck, ShoppingCart, Store, Truck } from 'lucide-react';
import ProductShelf from '../home/ProductShelf';
import ProductGallery from './ProductGallery';
import VariantPicker from './VariantPicker';
import Button from '../ui/Button';
import { Breadcrumbs } from '../ui/PageIntro';
import QuantityStepper from '../ui/QuantityStepper';
import { useAuth } from '../../context/auth';
import { categoryName, formatAED } from '../../lib/catalog';
import { DELIVERY_FEE, FREE_DELIVERY_FROM, vatNote } from '../../lib/pricing';
import { lineTotal, packLabel } from '../../lib/productData';
import { toast } from '../../lib/alert';

// Only what the store really does (delivery, quotes, phone and WhatsApp support, the two payment methods).
const BENEFITS = [
  { icon: Truck, title: 'UAE Delivery', text: `All 7 emirates from Sharjah. Free over AED ${FREE_DELIVERY_FROM}.` },
  { icon: Boxes, title: 'Bulk Purchasing', text: 'Order by the pack, or ask for a quote on larger volumes.' },
  { icon: Headset, title: 'Business Support', text: 'Our sales team helps by phone and WhatsApp.' },
  { icon: ShieldCheck, title: 'Secure Checkout', text: 'Signed-in checkout. Pay cash on delivery or by bank transfer.' },
];

const card = 'rounded-[16px] border border-line bg-white';
const iconButton = 'grid size-9 place-items-center rounded-full border transition-colors';

/** What a customer who can't buy wholesale yet should do next: sign in, request an account, or wait for approval. */
function useAccess() {
  const { user, account } = useAuth();
  const { pathname, search } = useLocation();
  const pending = account.wholesaleStatus === 'pending';
  if (!user) {
    return {
      to: '/wholesale/login',
      from: `${pathname}${search}`,
      icon: Lock,
      label: 'Request Wholesale Account',
      text: 'Wholesale packs are sold to approved business accounts. Sign in with your wholesale account, or apply with your shop details.',
    };
  }
  if (account.type === 'customer') {
    return {
      to: '/wholesale/signup',
      icon: Store,
      label: 'Apply for Wholesale',
      text: 'You’re signed in with a customer account. Wholesale packs are sold to separate, approved wholesale accounts.',
    };
  }
  if (pending) {
    return {
      to: '/wholesale/dashboard',
      icon: Clock,
      label: 'View Request Status',
      text: 'Your wholesale account request is being reviewed. You can order this pack as soon as it is approved.',
    };
  }
  return {
    to: '/wholesale/dashboard',
    from: `${pathname}${search}`,
    icon: Lock,
    label: 'Request Wholesale Account',
    text: 'Wholesale packs are sold to approved business accounts. Send your shop details from your wholesale dashboard.',
  };
}

function AccessLink({ access, className = '' }) {
  return (
    <Link
      to={access.to}
      state={access.from ? { from: access.from } : undefined}
      className={`flex h-11 items-center justify-center gap-2 rounded-[10px] bg-navy px-4 text-[14px] font-bold text-white transition-colors hover:bg-blue ${className}`}
    >
      {createElement(access.icon, { size: 17, 'aria-hidden': 'true' })} {access.label}
    </Link>
  );
}

function Tabs({ tabs }) {
  const [active, setActive] = useState(tabs[0].key);
  const tab = tabs.find((item) => item.key === active);
  return (
    <div className={`${card} overflow-hidden`}>
      <div className="no-scrollbar flex gap-1 overflow-x-auto border-b border-line px-2 sm:px-4" role="tablist" aria-label="Product information">
        {tabs.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            id={`tab-${item.key}`}
            aria-selected={item.key === active}
            aria-controls={`panel-${item.key}`}
            onClick={() => setActive(item.key)}
            className={`-mb-px h-12 shrink-0 border-b-2 px-3 text-[14px] font-bold transition-colors sm:px-4 sm:text-[14.5px] ${item.key === active ? 'border-brand text-brand' : 'border-transparent text-ink/65 hover:text-navy'}`}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`panel-${tab.key}`} aria-labelledby={`tab-${tab.key}`} className="p-4 sm:p-6">
        {tab.content}
      </div>
    </div>
  );
}

function Rows({ rows }) {
  return (
    <dl className="max-w-2xl overflow-hidden rounded-[12px] border border-line">
      {rows.map(([label, value], index) => (
        <div key={label} className={`grid grid-cols-[130px_1fr] gap-4 px-4 py-3 text-[14px] sm:grid-cols-[200px_1fr] ${index % 2 ? 'bg-white' : 'bg-mist'}`}>
          <dt className="font-semibold text-ink/70">{label}</dt>
          <dd className="min-w-0 break-words text-navy">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Quantity pricing set in the admin: the row for the chosen quantity is highlighted. */
function Tiers({ tiers, moq, basePrice, quantity }) {
  const list = [{ minQty: moq, price: basePrice }, ...tiers];
  return (
    <table className="w-full overflow-hidden rounded-[12px] border border-line text-[13.5px]">
      <caption className="sr-only">Quantity pricing</caption>
      <thead className="bg-mist text-left text-[12px] uppercase tracking-[0.06em] text-ink/65">
        <tr><th className="px-3 py-2 font-semibold">Packs</th><th className="px-3 py-2 font-semibold">Price per pack</th></tr>
      </thead>
      <tbody className="divide-y divide-line">
        {list.map((tier, index) => (
          <tr key={tier.minQty} className={quantity >= tier.minQty && (index === list.length - 1 || quantity < list[index + 1].minQty) ? 'bg-sky font-semibold' : ''}>
            <td className="px-3 py-2">{index === list.length - 1 ? `${tier.minQty}+` : `${tier.minQty} – ${list[index + 1].minQty - 1}`}</td>
            <td className="px-3 py-2 font-mono">{formatAED(tier.price)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * The product page for a wholesale pack: gallery, compact price and pack facts, buying (or how to get a
 * business account), benefits, details tabs and related wholesale packs. Prices, MOQ and approval come from
 * the product page (ProductDetails), so cart, checkout and wholesale rules work the same as before.
 */
export default function WholesaleProductView({ page }) {
  const {
    product, images, name, sku, variant, variantId, setVariantId, price, moq, quantity, setQuantity, tiers, pack, perPiece,
    priced, inStock, specs, materials, locked, added, add, buyNow, saved, toggleWishlist, inCompare, toggleCompare,
    quoteLink, enquiry, crumbs, related, recentProducts, modeSwitch,
  } = page;
  const access = useAccess();
  const total = priced ? lineTotal(price, quantity) : null;
  const cartonQty = product.wholesale?.cartonQty;
  const catalogueLink = `/wholesale?category=${product.category}#wholesale-catalogue`;

  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: name, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast('Link copied');
    } catch (error) {
      if (error?.name !== 'AbortError') toast('Could not share this link', { tone: 'error' });
    }
  };

  // Pack facts from the product record; anything not recorded is left out.
  const packFacts = [
    ['Min. order', `${moq} ${moq === 1 ? 'pack' : 'packs'}`],
    pack.pieces ? ['Pack qty', packLabel(pack)] : null,
    perPiece && !locked ? ['Per piece', formatAED(perPiece)] : null,
    cartonQty ? ['Carton', `${cartonQty} packs`] : null,
  ].filter(Boolean);

  const specRows = [
    ['SKU', sku],
    ['Option', variant?.name],
    ['Category', categoryName(product.category)],
    ['Material', product.material || materials.join(', ') || null],
    ['Capacity', specs.capacity],
    ['Size', specs.size],
    ['Colour', product.color || null],
    ['Brand', product.vendor],
    ['Availability', inStock ? 'In stock' : 'Out of stock'],
  ].filter(([, value]) => value);

  const packRows = [
    ['Sold as', 'Packs (one pack is one unit in the cart)'],
    ['Minimum order', `${moq} ${moq === 1 ? 'pack' : 'packs'}`],
    [pack.pieces ? 'Pack quantity' : 'Pack sizes', packLabel(pack)],
    ['Price per piece', perPiece && !locked ? formatAED(perPiece) : null],
    ['Carton quantity', cartonQty ? `${cartonQty} packs per carton` : null],
  ].filter(([, value]) => value);

  const tabs = [
    product.description && {
      key: 'description',
      label: 'Product Description',
      content: <p className="max-w-3xl text-[15px] leading-relaxed text-ink/80">{product.description}</p>,
    },
    specRows.length > 0 && { key: 'specs', label: 'Specifications', content: <Rows rows={specRows} /> },
    {
      key: 'packaging',
      label: 'Packaging Details',
      content: (
        <div className="max-w-2xl space-y-4">
          <Rows rows={packRows} />
          {tiers.length > 0 && <Tiers tiers={tiers} moq={moq} basePrice={product.wholesale?.price ?? product.price} quantity={quantity} />}
        </div>
      ),
    },
    {
      key: 'delivery',
      label: 'Delivery Information',
      content: (
        <div className="grid max-w-3xl gap-5 text-[14.5px] leading-relaxed text-ink/80 sm:grid-cols-2">
          <div>
            <h3 className="flex items-center gap-2 text-[16px] font-bold text-navy"><Truck size={18} className="text-brand" aria-hidden="true" /> Delivery</h3>
            <p className="mt-2">We deliver to all 7 emirates from Sharjah. Delivery is AED {DELIVERY_FEE} on orders under AED {FREE_DELIVERY_FROM}, and free from AED {FREE_DELIVERY_FROM}. Pay by cash on delivery or bank transfer.</p>
          </div>
          <div>
            <h3 className="flex items-center gap-2 text-[16px] font-bold text-navy"><RotateCcw size={18} className="text-brand" aria-hidden="true" /> Returns</h3>
            <p className="mt-2">
              Unopened items in their original packaging can be returned within 7 days of delivery. Opened food-contact packaging can only be returned if faulty.{' '}
              <Link to="/refund-policy" className="font-semibold text-blue hover:underline">Read the full policy</Link>
            </p>
          </div>
        </div>
      ),
    },
  ].filter(Boolean);

  return (
    <>
      <div className="shell py-5 lg:py-7 lg:pb-12">
        <Breadcrumbs items={crumbs} />

        <div className="mt-4 grid gap-6 md:grid-cols-2 md:gap-7 lg:mt-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-10">
          <div className="min-w-0 md:sticky md:top-36 md:self-start">
            <ProductGallery
              images={images}
              title={product.title}
              fill
              badge={<span className="pointer-events-none absolute left-3 top-3 rounded-full bg-navy px-2.5 py-1 text-[11.5px] font-bold text-white">Wholesale</span>}
            />
          </div>

          <div className="min-w-0">
            <div className="flex items-start justify-between gap-3">
              <Link to={catalogueLink} className="pt-1 text-[11.5px] font-bold uppercase tracking-[0.1em] text-blue hover:underline">
                {categoryName(product.category)}
              </Link>
              <div className="flex shrink-0 gap-2">
                <button type="button" onClick={() => toggleWishlist(product)} aria-pressed={saved} aria-label={saved ? 'Remove from wishlist' : 'Add to wishlist'} title={saved ? 'Saved' : 'Wishlist'} className={`${iconButton} ${saved ? 'border-red/30 bg-red/5 text-red' : 'border-line text-navy hover:border-navy/40'}`}>
                  <Heart size={16} className={saved ? 'fill-red' : ''} aria-hidden="true" />
                </button>
                <button type="button" onClick={toggleCompare} aria-pressed={inCompare} aria-label={inCompare ? 'Remove from compare' : 'Add to compare'} title="Compare" className={`${iconButton} ${inCompare ? 'border-brand bg-sky text-brand' : 'border-line text-navy hover:border-navy/40'}`}>
                  <ArrowRightLeft size={15} aria-hidden="true" />
                </button>
                <button type="button" onClick={share} aria-label="Share this product" title="Share" className={`${iconButton} border-line text-navy hover:border-navy/40`}>
                  <Share2 size={15} aria-hidden="true" />
                </button>
              </div>
            </div>
            <h1 className="mt-1.5 text-[20px] font-extrabold leading-[1.25] tracking-[-0.02em] text-navy sm:text-[22px] lg:text-[25px]">{product.title}</h1>
            <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12.5px]">
              <span className="text-ink/65">SKU <span className="font-mono font-semibold text-navy">{sku}</span></span>
              {product.vendor && (
                <>
                  <span className="h-3.5 w-px bg-line" aria-hidden="true" />
                  <span className="text-ink/65">Brand <span className="font-semibold text-navy">{product.vendor}</span></span>
                </>
              )}
              <span className="h-3.5 w-px bg-line" aria-hidden="true" />
              {inStock ? (
                <span className="inline-flex items-center gap-1.5 font-semibold text-success"><span className="size-2 rounded-full bg-success" aria-hidden="true" /> In stock</span>
              ) : (
                <span className="font-semibold text-red">Out of stock</span>
              )}
            </div>

            {modeSwitch}
            <VariantPicker product={product} value={variantId} onChange={setVariantId} className="mt-4" />

            <section className={`${card} mt-4 overflow-hidden`} aria-label="Wholesale price">
              <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1 px-4 py-3 sm:px-5">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-ink/55">Wholesale price</p>
                  <p className="mt-1 flex items-baseline gap-1.5">
                    {locked ? (
                      // Wholesale prices are only sent to approved wholesale accounts.
                      <span className="text-[17px] font-extrabold leading-tight text-navy sm:text-[18px]">Shown to approved wholesale accounts</span>
                    ) : (
                      <>
                        <span className="font-mono text-[24px] font-extrabold leading-none text-navy sm:text-[26px]">{formatAED(price)}</span>
                        <span className="text-[13px] font-semibold text-ink/60">/ pack</span>
                      </>
                    )}
                  </p>
                </div>
                {vatNote() && !locked && <p className="text-[12.5px] text-ink/60">{vatNote()[0].toUpperCase() + vatNote().slice(1)}</p>}
              </div>
              {/* One column per fact (two rows of two on phones when there are four), so no cell is left empty. */}
              <dl className={`grid gap-px border-t border-line bg-line ${['grid-cols-1', 'grid-cols-2', 'grid-cols-3', 'grid-cols-2 sm:grid-cols-4'][packFacts.length - 1]}`}>
                {packFacts.map(([label, value]) => (
                  <div key={label} className="min-w-0 bg-white px-3 py-2 min-[400px]:px-4 sm:px-5">
                    <dt className="whitespace-nowrap text-[11px] font-semibold uppercase tracking-[0.06em] text-ink/55">{label}</dt>
                    <dd className="mt-0.5 whitespace-nowrap text-[13.5px] font-bold text-navy">{value}</dd>
                  </div>
                ))}
              </dl>
            </section>

            {tiers.length > 0 && !locked && (
              <div className="mt-3">
                <Tiers tiers={tiers} moq={moq} basePrice={product.wholesale?.price ?? product.price} quantity={quantity} />
              </div>
            )}

            {locked ? (
              <section className={`${card} mt-3 p-4`} aria-labelledby="wholesale-unlock">
                <div className="flex gap-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-sky text-brand"><Lock size={16} aria-hidden="true" /></span>
                  <div>
                    <h2 id="wholesale-unlock" className="text-[15px] font-extrabold text-navy">Unlock Wholesale Purchasing</h2>
                    <p className="mt-1 text-[13px] leading-relaxed text-ink/70">{access.text}</p>
                  </div>
                </div>
                <AccessLink access={access} className="mt-3.5 w-full" />
              </section>
            ) : (
              <section className={`${card} mt-3 p-4`} aria-label="Buy this pack">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <p className="mb-1.5 text-[12px] font-semibold text-ink/65">Quantity (packs)</p>
                    <QuantityStepper value={quantity} onChange={(next) => setQuantity(Math.max(moq, next))} min={moq} />
                  </div>
                  <div className="text-right">
                    <p className="text-[12px] font-semibold text-ink/65">Total</p>
                    <p className="font-mono text-[20px] font-extrabold leading-tight text-navy">{formatAED(total)}</p>
                    <p className="text-[12px] text-ink/60">{quantity} × {formatAED(price)}</p>
                  </div>
                </div>
                {moq > 1 && <p className="mt-3 text-[12.5px] text-ink/65">Minimum order is {moq} packs.</p>}
                <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
                  <Button variant="brand" className="w-full" onClick={add} disabled={!inStock}>
                    {added ? <Check size={18} /> : <ShoppingCart size={18} />} {added ? 'Added to cart' : 'Add to Cart'}
                  </Button>
                  <Button variant="navy" className="w-full" onClick={buyNow} disabled={!inStock}>
                    Buy Now
                  </Button>
                </div>
              </section>
            )}

            <div className="mt-2.5 grid grid-cols-2 gap-2.5 [&>a]:h-10 [&>a]:text-[13px]">
              <Link to={quoteLink} className="flex h-11 items-center justify-center gap-2 rounded-[10px] border border-line text-[13.5px] font-semibold text-navy hover:border-navy/40 hover:bg-mist">
                <FileText size={16} aria-hidden="true" /> Request a quote
              </Link>
              <a href={enquiry} target="_blank" rel="noreferrer" className="flex h-11 items-center justify-center gap-2 rounded-[10px] border border-line text-[13.5px] font-semibold text-navy hover:border-navy/40 hover:bg-mist">
                <MessageCircle size={16} aria-hidden="true" /> Ask on WhatsApp
              </a>
            </div>

            <ul className="mt-4 grid grid-cols-2 gap-2.5">
              {BENEFITS.map(({ icon: Icon, title, text }) => (
                <li key={title} className="flex gap-2.5 rounded-[12px] bg-mist px-3 py-2.5">
                  <Icon size={17} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block text-[12.5px] font-bold text-navy">{title}</span>
                    <span className="mt-0.5 block text-[11.5px] leading-snug text-ink/65">{text}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-8 lg:mt-12">
          <Tabs tabs={tabs} />
        </div>
      </div>

      {related.length > 0 && (
        <ProductShelf
          id="pdp-related"
          title="You May Also Need"
          cardVariant="wholesale"
          tabs={[{ key: 'related', label: 'Wholesale', items: related.slice(0, 12), linkTo: '/wholesale#wholesale-catalogue' }]}
        />
      )}
      {recentProducts.length > 0 && (
        <ProductShelf id="pdp-recent" title="Recently Viewed" tabs={[{ key: 'recent', label: 'Recently viewed', items: recentProducts, linkTo: '/shop' }]} />
      )}

      {/* Room for the sticky bar under the last section on phones and tablets. */}
      <div className="h-20 lg:hidden" aria-hidden="true" />

      {/* Sticky bar on phones and tablets: total and add to cart, or the way to a business account. */}
      <div className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-3 border-t border-line bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-4px_16px_-10px_rgb(0_35_77/0.3)] lg:hidden">
        {locked ? (
          <AccessLink access={access} className="flex-1" />
        ) : (
          <>
            <div className="min-w-0">
              <p className="font-mono text-[17px] font-extrabold leading-tight text-navy">{formatAED(total)}</p>
              <p className="text-[11.5px] text-ink/65">{quantity} {quantity === 1 ? 'pack' : 'packs'} × {formatAED(price)}</p>
            </div>
            <Button variant="brand" className="flex-1" onClick={add} disabled={!inStock}>
              {added ? <Check size={17} /> : <ShoppingCart size={17} />} {added ? 'Added' : 'Add to Cart'}
            </Button>
          </>
        )}
      </div>
    </>
  );
}
