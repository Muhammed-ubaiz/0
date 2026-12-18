import { useCallback, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import { Link } from 'react-router-dom';
import { ArrowRightLeft, Check, Eye, FileText, Heart, Package, ShoppingCart } from 'lucide-react';
import { useAuth } from '../../context/auth';
import { useCart, useWishlist } from '../../context/cart';
import { useQuote } from '../../context/quote';
import QuantityStepper from '../ui/QuantityStepper';
import { defaultMode, hasVariants, isWholesale, retailPriceRange, unitPrice, wholesaleMoq } from '../../lib/wholesale';
import { COMPARE_MAX, compareList } from '../../lib/storedList';
import { toast } from '../../lib/alert';
import WholesaleLock from './WholesaleLock';
import QuickView from './QuickView';
import { categoryName, discountPercent, formatAED, imageUrl, specLine } from '../../lib/catalog';
import { isValidPrice, packLabel, packOf, pricePerPiece } from '../../lib/productData';

const srcSet = (url) => [240, 360, 480, 640].map((width) => `${imageUrl(url, width)} ${width}w`).join(', ');

function StockLine({ inStock }) {
  return inStock ? (
    // Phones have no room for the label beside the price, so it is left to the product page there.
    <span className="hidden items-center gap-1 text-[12px] font-semibold text-success sm:inline-flex">
      <span className="size-1.5 rounded-full bg-success" aria-hidden="true" /> In stock
    </span>
  ) : (
    <span className="text-[12px] font-semibold text-red">Out of stock</span>
  );
}

/**
 * Product tile used across the store. A red badge appears only for a genuine
 * discount; `badge` adds a neutral label such as "New". layout="list" gives a
 * wide row for the catalogue's list view.
 */
export default function ProductCard({ product, badge, highlightPrice = false, priority = false, layout = 'grid', variant = 'retail' }) {
  const { addToCart } = useCart();
  const { canBuyWholesale } = useAuth();
  const { toggleWishlist, isInWishlist } = useWishlist();
  const comparing = compareList.use();
  const [added, setAdded] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [quickView, setQuickView] = useState(false);
  const trade = variant === 'wholesale';
  const moq = trade ? wholesaleMoq(product) : 1;
  const [quantity, setQuantity] = useState(moq);
  const quote = useQuote();
  const closeQuickView = useCallback(() => setQuickView(false), []);

  const off = discountPercent(product);
  const mode = trade ? 'wholesale' : defaultMode(product);
  const tradePrice = trade ? unitPrice(product, 'wholesale', quantity) : unitPrice(product, mode);
  const pack = packOf(product, { mode });
  const tiers = trade ? (product.wholesale?.tiers ?? []) : [];
  const spec = specLine(product, mode);
  const saved = isInWishlist(product.handle);
  const inCompare = comparing.includes(product.handle);
  const wholesale = trade || isWholesale(product);
  const locked = mode === 'wholesale' && !canBuyWholesale;
  // Sizes or colours are chosen on the product page.
  const options = hasVariants(product);
  const range = retailPriceRange(product);
  // Options at different prices have no single price per piece.
  const perPiece = trade || !range.varies ? pricePerPiece(trade ? tradePrice : range.from, pack.pieces) : null;
  const canBuy = product.in_stock !== false && isValidPrice(trade ? tradePrice : range.from);
  const productLink = `/product/${product.handle}${trade ? '?mode=wholesale' : ''}`;
  const second = product.images?.[1];
  const list = layout === 'list';

  const handleAdd = () => {
    if (!addToCart(product, trade ? quantity : 1, mode)) return;
    setAdded(true);
    setTimeout(() => setAdded(false), 1400);
  };

  const handleCompare = () => {
    if (!inCompare && comparing.length >= COMPARE_MAX) {
      toast(`You can compare up to ${COMPARE_MAX} products`, { tone: 'error', action: { label: 'Compare', to: '/compare' } });
      return;
    }
    compareList.toggle(product.handle);
    toast(inCompare ? 'Removed from compare' : 'Added to compare', inCompare ? {} : { action: { label: 'Compare', to: '/compare' } });
  };

  const iconButton = 'grid size-8 place-items-center rounded-full border border-line bg-white text-navy shadow-card transition-colors sm:size-9';

  return (
    <article
      className={`group relative flex h-full overflow-hidden rounded-md border border-line bg-white transition-[border-color,box-shadow] duration-200 hover:border-blue/40 hover:shadow-lift ${
        list ? 'flex-row' : 'flex-col'
      }`}
    >
      <div className={`relative shrink-0 overflow-hidden bg-white ${list ? 'w-32 sm:w-52' : 'aspect-square'}`}>
        {/* The same link as the name below: clickable, but skipped by keyboard and screen readers so it isn't announced twice. */}
        <Link to={productLink} tabIndex={-1} aria-hidden="true" className="absolute inset-0 p-3 sm:p-4">
          {!loaded && <Package size={30} strokeWidth={1.5} aria-hidden="true" className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-navy/15" />}
          <img
            src={imageUrl(product.image, 420)}
            srcSet={srcSet(product.image)}
            sizes={list ? '208px' : '(min-width: 1280px) 18vw, (min-width: 1024px) 23vw, (min-width: 768px) 31vw, 46vw'}
            width="420"
            height="420"
            alt=""
            loading={priority ? 'eager' : 'lazy'}
            decoding="async"
            onLoad={() => setLoaded(true)}
            className={`size-full object-contain photo-clean transition-[transform,opacity] duration-500 ease-out ${loaded ? 'opacity-100' : 'opacity-0'} ${second ? 'group-hover:opacity-0' : 'group-hover:scale-[1.05]'}`}
          />
          {second && (
            <img
              src={imageUrl(second, 420)}
              srcSet={srcSet(second)}
              sizes={list ? '208px' : '(min-width: 1280px) 18vw, (min-width: 1024px) 23vw, (min-width: 768px) 31vw, 46vw'}
              width="420"
              height="420"
              alt=""
              loading="lazy"
              decoding="async"
              className="absolute inset-0 size-full object-contain p-3 opacity-0 photo-clean transition-opacity duration-500 group-hover:opacity-100 sm:p-4"
            />
          )}
        </Link>

        <div className="pointer-events-none absolute left-2 top-2 flex flex-col items-start gap-1">
          {off > 0 && <span className="rounded-sm bg-red px-1.5 py-0.5 text-[11px] font-bold text-white">−{off}%</span>}
          {badge && <span className="rounded-sm bg-blue px-1.5 py-0.5 text-[11px] font-bold text-white">{badge}</span>}
          {wholesale && <span className="rounded-sm bg-navy px-1.5 py-0.5 text-[11px] font-bold text-white">Wholesale</span>}
        </div>

        <div className="absolute right-1.5 top-1.5 flex flex-col gap-1 sm:right-2 sm:top-2 sm:gap-1.5">
          <button
            type="button"
            onClick={() => toggleWishlist(product)}
            aria-label={`${saved ? 'Remove from wishlist' : 'Add to wishlist'}: ${product.title}`}
            aria-pressed={saved}
            className={`${iconButton} hover:border-red/40 hover:text-red`}
          >
            <Heart size={16} className={saved ? 'fill-red text-red' : ''} />
          </button>
          <button
            type="button"
            onClick={() => setQuickView(true)}
            aria-label={`Quick view: ${product.title}`}
            className={`${iconButton} hover:text-blue lg:translate-x-2 lg:opacity-0 lg:transition-all lg:group-hover:translate-x-0 lg:group-hover:opacity-100 lg:focus-visible:translate-x-0 lg:focus-visible:opacity-100`}
          >
            <Eye size={16} />
          </button>
          <button
            type="button"
            onClick={handleCompare}
            aria-label={`${inCompare ? 'Remove from compare' : 'Add to compare'}: ${product.title}`}
            aria-pressed={inCompare}
            className={`${iconButton} ${inCompare ? 'border-brand bg-brand text-white' : 'hover:text-blue max-lg:hidden lg:translate-x-2 lg:opacity-0 lg:transition-all lg:group-hover:translate-x-0 lg:group-hover:opacity-100 lg:focus-visible:translate-x-0 lg:focus-visible:opacity-100'}`}
          >
            <ArrowRightLeft size={15} />
          </button>
        </div>
      </div>

      <div className={`flex min-w-0 flex-1 flex-col ${list ? 'border-l border-line p-3.5 sm:p-5' : 'border-t border-line px-3 pb-3 pt-2.5 sm:px-3.5 sm:pb-3.5'}`}>
        <p className="truncate text-[11px] font-semibold uppercase tracking-[0.06em] text-blue">{categoryName(product.category)}</p>
        <h3 className={`mt-1 font-semibold leading-[1.4] tracking-normal ${list ? 'text-[15px] sm:text-[16px]' : 'text-[13px] sm:text-[13.5px]'}`}>
          <Link to={productLink} className={`text-ink hover:text-blue ${list ? 'line-clamp-2' : 'line-clamp-2 min-h-[2.8em]'}`}>
            {product.title}
          </Link>
        </h3>
        <p className={`mt-1 truncate text-[12px] text-ink/65 ${list ? '' : 'h-[18px]'}`}>{spec}</p>

        {trade ? (
          <div className="mt-auto pt-2">
            <p className="whitespace-nowrap font-mono text-[16px] font-extrabold leading-tight text-navy sm:text-[17px]">
              {formatAED(tradePrice)} <span className="font-sans text-[11.5px] font-semibold text-ink/65">/ pack</span>
            </p>
            {tiers.length > 0 && (
              <p className="mt-0.5 truncate text-[11.5px] font-semibold text-blue">
                From {formatAED(tiers[tiers.length - 1].price)} at {tiers[tiers.length - 1].minQty}+ packs
              </p>
            )}
            {/* MOQ and pack size come from the admin dashboard; older products fall back to the name and 1 pack. */}
            <dl className="mt-2 grid grid-cols-2 gap-px overflow-hidden rounded border border-line bg-line text-[11.5px]">
              <div className="bg-mist px-2 py-1">
                <dt className="text-ink/65">MOQ</dt>
                <dd className="font-bold text-navy">{moq} {moq === 1 ? 'pack' : 'packs'}</dd>
              </div>
              <div className="bg-mist px-2 py-1">
                <dt className="text-ink/65">{packLabel(pack) ? 'Per pack' : 'Stock'}</dt>
                <dd className="truncate font-bold text-navy">{packLabel(pack) ?? (product.in_stock === false ? 'Out' : 'In stock')}</dd>
              </div>
            </dl>
            <p className="mt-1 h-4 truncate font-mono text-[11.5px] text-ink/65">{perPiece ? `${formatAED(perPiece)} per piece` : ''}</p>
            {locked ? (
              <WholesaleLock size="sm" short className="mt-2 w-full" />
            ) : options ? (
              <Link to={productLink} aria-label={`Choose options for ${product.title}`} className="mt-2 flex h-[34px] items-center justify-center rounded-md bg-brand text-[13px] font-bold text-white transition-colors hover:bg-navy">Choose options</Link>
            ) : (
              <div className="mt-2 flex flex-wrap gap-1.5">
                <QuantityStepper value={quantity} onChange={setQuantity} min={moq} size="sm" />
                <button
                  type="button"
                  onClick={handleAdd}
                  disabled={!canBuy}
                  aria-label={`${added ? 'Added' : 'Add'} ${quantity} ${quantity === 1 ? 'pack' : 'packs'} of ${product.title} to cart`}
                  className={`flex h-[34px] min-w-[40px] flex-1 items-center justify-center gap-1.5 rounded-md text-[13px] font-bold text-white transition-colors disabled:bg-mist disabled:text-ink/65 ${added ? 'bg-navy' : 'bg-brand hover:bg-navy'}`}
                >
                  {added ? <Check size={16} aria-hidden="true" /> : <ShoppingCart size={16} aria-hidden="true" />}
                  <span className="max-sm:sr-only">{added ? 'Added' : 'Add'}</span>
                </button>
              </div>
            )}
            {quote ? (
              <button type="button" onClick={() => quote(product, quantity)} className="mt-1.5 flex h-8 w-full items-center justify-center gap-1.5 rounded-md text-[12.5px] font-semibold text-blue hover:bg-sky">
                <FileText size={14} aria-hidden="true" /> Request a quote
              </button>
            ) : (
              <Link to={`/wholesale?quote=${product.handle}#bulk-enquiry`} className="mt-1.5 flex h-8 w-full items-center justify-center gap-1.5 rounded-md text-[12.5px] font-semibold text-blue hover:bg-sky">
                <FileText size={14} aria-hidden="true" /> Request a quote
              </Link>
            )}
          </div>
        ) : (
        <div className={`mt-auto pt-2 ${list ? 'sm:flex sm:items-end sm:justify-between sm:gap-6' : ''}`}>
          <div>
            <div className="flex flex-wrap items-baseline gap-x-2">
              <p className={`whitespace-nowrap font-mono text-[16px] font-extrabold leading-tight sm:text-[17px] ${off || highlightPrice ? 'text-red' : 'text-navy'}`}>{range.varies && <span className="font-sans text-[12px] font-semibold text-ink/65">From </span>}{formatAED(range.from)}</p>
              {off > 0 && !options && <s className="whitespace-nowrap font-mono text-[12.5px] text-ink/65">{formatAED(product.compare_at_price)}</s>}
            </div>
            <div className="mt-0.5 flex h-4 items-center justify-between gap-2">
              <span className="truncate font-mono text-[11.5px] text-ink/65">{perPiece ? `${formatAED(perPiece)} / pc` : ''}</span>
              <StockLine inStock={product.in_stock !== false} />
            </div>
          </div>
          {locked ? (
            <WholesaleLock size="sm" short className={`mt-2.5 ${list ? 'w-full sm:w-48' : 'w-full'}`} />
          ) : options ? (
            <Link to={productLink} aria-label={`Choose options for ${product.title}`} className={`mt-2.5 flex h-9 items-center justify-center rounded-md bg-brand text-[13px] font-bold text-white transition-colors hover:bg-navy ${list ? 'w-full sm:w-48' : 'w-full'}`}>
              Choose options
            </Link>
          ) : (
            <button
              type="button"
              onClick={handleAdd}
              disabled={!canBuy}
              aria-label={`${added ? 'Added' : 'Add to cart'}: ${product.title}`}
              className={`mt-2.5 flex h-9 items-center justify-center gap-2 rounded-md text-[13px] font-bold transition-colors duration-200 disabled:bg-mist disabled:text-ink/65 ${list ? 'w-full sm:w-48' : 'w-full'} ${
                added ? 'bg-navy text-white' : 'bg-brand text-white hover:bg-navy'
              }`}
            >
              {added ? <Check size={16} aria-hidden="true" /> : <ShoppingCart size={16} aria-hidden="true" />}
              {added ? 'Added' : 'Add to cart'}
            </button>
          )}
        </div>
        )}
      </div>

      <AnimatePresence>{quickView && <QuickView product={product} onClose={closeQuickView} />}</AnimatePresence>
    </article>
  );
}
