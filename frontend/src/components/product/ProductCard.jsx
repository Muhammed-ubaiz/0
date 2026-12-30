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
import { fitStyle } from '../../lib/imageFit';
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
// Wholesale prices are only sent to approved wholesale accounts; everyone else sees this instead.
const HIDDEN_PRICE = 'Trade price';
const HIDDEN_NOTE = 'For approved accounts';

export default function ProductCard({ product, badge, highlightPrice = false, priority = false, layout = 'grid', variant = 'retail' }) {
  const { addToCart } = useCart();
  const { canBuyWholesale, wholesalePricesReady } = useAuth();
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
  // Approved accounts can press add while their wholesale prices load: the cart says to wait a moment.
  const canBuy = product.in_stock !== false && (isValidPrice(trade ? tradePrice : range.from) || (mode === 'wholesale' && canBuyWholesale && !wholesalePricesReady));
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

  const iconButton = 'grid size-8 place-items-center rounded-full bg-white/90 text-navy shadow-card transition-colors';
  const round = 'grid size-8 shrink-0 place-items-center rounded-full transition-colors sm:size-9';
  const sizes = list ? '208px' : '(min-width: 1280px) 17vw, (min-width: 1024px) 26vw, (min-width: 768px) 34vw, 52vw';
  const pill = 'rounded-full px-2 py-[3px] text-[10.5px] font-bold text-white';
  const wideButton = `flex items-center justify-center gap-2 rounded-[10px] text-[13px] font-bold transition-colors ${list ? 'w-full sm:w-48' : 'w-full'}`;

  return (
    <article
      className={`group relative flex h-full rounded-[16px] bg-white p-2 ring-1 ring-line transition-shadow duration-200 hover:shadow-[0_12px_28px_-16px_rgb(0_35_77/0.35)] sm:p-2.5 ${
        list ? 'flex-row gap-3 sm:gap-4' : 'flex-col'
      }`}
    >
      <div className={`relative shrink-0 overflow-hidden rounded-[12px] bg-white ${list ? 'w-28 self-start aspect-square sm:w-48' : 'aspect-square'}`}>
        {/* The same link as the name below: clickable, but skipped by keyboard and screen readers so it isn't announced twice. */}
        <Link to={productLink} tabIndex={-1} aria-hidden="true" className="absolute inset-0 p-[4%]">
          {!loaded && <Package size={30} strokeWidth={1.5} aria-hidden="true" className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-navy/15" />}
          <div style={fitStyle(product.image)} className={`size-full [transform:var(--fit,none)] transition-opacity duration-500 ${second ? 'group-hover:opacity-0' : ''}`}>
            <img
              src={imageUrl(product.image, 420)}
              srcSet={srcSet(product.image)}
              sizes={sizes}
              width="420"
              height="420"
              alt=""
              loading={priority ? 'eager' : 'lazy'}
              decoding="async"
              onLoad={() => setLoaded(true)}
              className={`size-full object-contain photo-clean transition-[transform,opacity] duration-500 ease-out ${loaded ? 'opacity-100' : 'opacity-0'} ${second ? '' : 'group-hover:scale-[1.06]'}`}
            />
          </div>
          {second && (
            <div style={fitStyle(second)} className="absolute inset-[4%] opacity-0 transition-opacity duration-500 [transform:var(--fit,none)] group-hover:opacity-100">
              <img src={imageUrl(second, 420)} srcSet={srcSet(second)} sizes={sizes} width="420" height="420" alt="" loading="lazy" decoding="async" className="size-full object-contain photo-clean" />
            </div>
          )}
        </Link>

        <div className="pointer-events-none absolute left-2 top-2 flex flex-col items-start gap-1">
          {off > 0 && <span className={`${pill} bg-red`}>−{off}%</span>}
          {badge && <span className={`${pill} bg-blue`}>{badge}</span>}
          {wholesale && !trade && <span className={`${pill} bg-navy`}>Wholesale</span>}
        </div>
        {product.in_stock === false && <span className="pointer-events-none absolute bottom-2 left-2 rounded-full bg-white px-2 py-[3px] text-[10.5px] font-bold text-red ring-1 ring-red/20">Out of stock</span>}

        <div className="absolute right-2 top-2 flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => toggleWishlist(product)}
            aria-label={`${saved ? 'Remove from wishlist' : 'Add to wishlist'}: ${product.title}`}
            aria-pressed={saved}
            className={`${iconButton} hover:text-red`}
          >
            <Heart size={15} className={saved ? 'fill-red text-red' : ''} />
          </button>
          {trade && !list && (quote ? (
            <button type="button" onClick={() => quote(product, moq)} aria-label={`Request a quote: ${product.title}`} title="Request a quote" className={`${iconButton} hover:text-blue max-lg:hidden lg:translate-x-2 lg:opacity-0 lg:transition-all lg:group-hover:translate-x-0 lg:group-hover:opacity-100 lg:focus-visible:translate-x-0 lg:focus-visible:opacity-100`}>
              <FileText size={15} aria-hidden="true" />
            </button>
          ) : (
            <Link to={`/wholesale?quote=${product.handle}#bulk-enquiry`} aria-label={`Request a quote: ${product.title}`} title="Request a quote" className={`${iconButton} hover:text-blue max-lg:hidden lg:translate-x-2 lg:opacity-0 lg:transition-all lg:group-hover:translate-x-0 lg:group-hover:opacity-100 lg:focus-visible:translate-x-0 lg:focus-visible:opacity-100`}>
              <FileText size={15} aria-hidden="true" />
            </Link>
          ))}
          <button
            type="button"
            onClick={() => setQuickView(true)}
            aria-label={`Quick view: ${product.title}`}
            className={`${iconButton} hover:text-blue max-lg:hidden lg:translate-x-2 lg:opacity-0 lg:transition-all lg:group-hover:translate-x-0 lg:group-hover:opacity-100 lg:focus-visible:translate-x-0 lg:focus-visible:opacity-100`}
          >
            <Eye size={15} />
          </button>
          <button
            type="button"
            onClick={handleCompare}
            aria-label={`${inCompare ? 'Remove from compare' : 'Add to compare'}: ${product.title}`}
            aria-pressed={inCompare}
            className={`${iconButton} ${inCompare ? '!bg-brand text-white' : 'hover:text-blue max-lg:hidden lg:translate-x-2 lg:opacity-0 lg:transition-all lg:group-hover:translate-x-0 lg:group-hover:opacity-100 lg:focus-visible:translate-x-0 lg:focus-visible:opacity-100'}`}
          >
            <ArrowRightLeft size={14} />
          </button>
        </div>
      </div>

      <div className={`flex min-w-0 flex-1 flex-col px-0.5 ${list ? 'py-1 sm:py-2' : 'pt-2.5'}`}>
        {list && <p className="truncate text-[11px] font-semibold uppercase tracking-[0.06em] text-blue">{categoryName(product.category)}</p>}
        <h3 className={`font-semibold leading-[1.35] tracking-normal ${list ? 'mt-1 text-[15px] sm:text-[16px]' : 'text-[12.5px] sm:text-[13px]'}`}>
          <Link to={productLink} className={`text-ink hover:text-blue ${list ? 'line-clamp-2' : 'line-clamp-2 min-h-[2.7em]'}`}>
            {product.title}
          </Link>
        </h3>
        <p className={`mt-0.5 truncate text-[11.5px] text-ink/60 ${list ? '' : 'h-[17px]'}`}>{trade && moq > 1 ? [spec, `Min. ${moq} packs`].filter(Boolean).join(' · ') : spec}</p>

        {trade && !list ? (
          <>
            <div className="mt-auto flex items-end justify-between gap-1.5 pt-2">
              <p className="min-w-0 overflow-hidden leading-tight">
                <span className="block whitespace-nowrap text-[13px] font-extrabold text-navy min-[360px]:text-[14px] sm:text-[15px]">{locked ? HIDDEN_PRICE : formatAED(tradePrice)}</span>
                <span className={`block h-4 truncate text-[11.5px] ${tiers.length && !locked ? 'font-semibold text-blue' : 'text-ink/50'}`}>
                  {locked ? HIDDEN_NOTE : tiers.length ? `From ${formatAED(tiers[tiers.length - 1].price)} at ${tiers[tiers.length - 1].minQty}+` : perPiece ? `${formatAED(perPiece)} / pc` : ''}
                </span>
              </p>
              <div className="flex shrink-0">
                {locked ? (
                  <WholesaleLock icon />
                ) : options ? (
                  <Link to={productLink} aria-label={`Choose options for ${product.title}`} className={`${round} bg-navy text-white hover:bg-blue`}>
                    <ShoppingCart size={15} aria-hidden="true" />
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={handleAdd}
                    disabled={!canBuy}
                    aria-label={canBuy ? `${added ? 'Added' : 'Add'} ${moq} ${moq === 1 ? 'pack' : 'packs'} of ${product.title} to cart` : `Out of stock: ${product.title}`}
                    className={`${round} ${added ? 'bg-success text-white' : 'bg-navy text-white hover:bg-blue'} disabled:cursor-not-allowed disabled:bg-line disabled:text-ink/40`}
                  >
                    {added ? <Check size={15} aria-hidden="true" /> : <ShoppingCart size={15} aria-hidden="true" />}
                  </button>
                )}
              </div>
            </div>
          </>
        ) : trade ? (
          <div className="mt-auto pt-2">
            <p className="whitespace-nowrap text-[15px] font-extrabold leading-tight text-navy sm:text-[16px]">
              {locked ? HIDDEN_PRICE : <>{formatAED(tradePrice)} <span className="text-[11.5px] font-semibold text-ink/60">/ pack</span></>}
            </p>
            {tiers.length > 0 && !locked && (
              <p className="mt-0.5 truncate text-[11.5px] font-semibold text-blue">
                From {formatAED(tiers[tiers.length - 1].price)} at {tiers[tiers.length - 1].minQty}+ packs
              </p>
            )}
            {/* MOQ and pack size come from the admin dashboard; older products fall back to the name and 1 pack. */}
            <dl className="mt-2 grid grid-cols-2 gap-1.5 text-[11.5px]">
              <div className="rounded-[10px] bg-mist px-2 py-1">
                <dt className="text-ink/60">MOQ</dt>
                <dd className="font-bold text-navy">{moq} {moq === 1 ? 'pack' : 'packs'}</dd>
              </div>
              <div className="rounded-[10px] bg-mist px-2 py-1">
                <dt className="text-ink/60">{packLabel(pack) ? 'Per pack' : 'Stock'}</dt>
                <dd className="truncate font-bold text-navy">{packLabel(pack) ?? (product.in_stock === false ? 'Out' : 'In stock')}</dd>
              </div>
            </dl>
            <p className="mt-1 h-4 truncate text-[11.5px] text-ink/60">{locked ? HIDDEN_NOTE : perPiece ? `${formatAED(perPiece)} per piece` : ''}</p>
            {locked ? (
              <WholesaleLock size="sm" short className="mt-2 w-full" />
            ) : options ? (
              <Link to={productLink} aria-label={`Choose options for ${product.title}`} className={`${wideButton} mt-2 h-[34px] bg-navy text-white hover:bg-blue`}>Choose options</Link>
            ) : (
              <div className="mt-2 flex flex-wrap gap-1.5">
                <QuantityStepper value={quantity} onChange={setQuantity} min={moq} size="sm" />
                <button
                  type="button"
                  onClick={handleAdd}
                  disabled={!canBuy}
                  aria-label={`${added ? 'Added' : 'Add'} ${quantity} ${quantity === 1 ? 'pack' : 'packs'} of ${product.title} to cart`}
                  className={`flex h-[34px] min-w-[40px] flex-1 items-center justify-center gap-1.5 rounded-[10px] text-[13px] font-bold text-white transition-colors disabled:bg-line disabled:text-ink/40 ${added ? 'bg-success' : 'bg-navy hover:bg-blue'}`}
                >
                  {added ? <Check size={16} aria-hidden="true" /> : <ShoppingCart size={16} aria-hidden="true" />}
                  <span className="max-sm:sr-only">{added ? 'Added' : 'Add'}</span>
                </button>
              </div>
            )}
            {quote ? (
              <button type="button" onClick={() => quote(product, quantity)} className="mt-1.5 flex h-8 w-full items-center justify-center gap-1.5 rounded-[10px] text-[12.5px] font-semibold text-blue hover:bg-sky">
                <FileText size={14} aria-hidden="true" /> Request a quote
              </button>
            ) : (
              <Link to={`/wholesale?quote=${product.handle}#bulk-enquiry`} className="mt-1.5 flex h-8 w-full items-center justify-center gap-1.5 rounded-[10px] text-[12.5px] font-semibold text-blue hover:bg-sky">
                <FileText size={14} aria-hidden="true" /> Request a quote
              </Link>
            )}
          </div>
        ) : list ? (
          <div className="mt-auto pt-2 sm:flex sm:items-end sm:justify-between sm:gap-6">
            <div>
              <div className="flex flex-wrap items-baseline gap-x-2">
                <p className={`whitespace-nowrap text-[16px] font-extrabold leading-tight sm:text-[17px] ${off || highlightPrice ? 'text-red' : 'text-navy'}`}>{locked ? HIDDEN_PRICE : <>{range.varies && <span className="text-[12px] font-semibold text-ink/60">From </span>}{formatAED(range.from)}</>}</p>
                {off > 0 && !options && !locked && <s className="whitespace-nowrap text-[12.5px] text-ink/50">{formatAED(product.compare_at_price)}</s>}
              </div>
              <div className="mt-0.5 flex h-4 items-center justify-between gap-2">
                <span className="truncate text-[11.5px] text-ink/60">{locked ? HIDDEN_NOTE : perPiece ? `${formatAED(perPiece)} / pc` : ''}</span>
                <StockLine inStock={product.in_stock !== false} />
              </div>
            </div>
            {locked ? (
              <WholesaleLock size="sm" short className="mt-2.5 w-full sm:w-48" />
            ) : options ? (
              <Link to={productLink} aria-label={`Choose options for ${product.title}`} className={`${wideButton} mt-2.5 h-9 bg-navy text-white hover:bg-blue`}>
                Choose options
              </Link>
            ) : (
              <button
                type="button"
                onClick={handleAdd}
                disabled={!canBuy}
                aria-label={`${added ? 'Added' : 'Add to cart'}: ${product.title}`}
                className={`${wideButton} mt-2.5 h-9 disabled:bg-line disabled:text-ink/40 ${added ? 'bg-success text-white' : 'bg-navy text-white hover:bg-blue'}`}
              >
                {added ? <Check size={16} aria-hidden="true" /> : <ShoppingCart size={16} aria-hidden="true" />}
                {added ? 'Added' : 'Add to cart'}
              </button>
            )}
          </div>
        ) : (
          <div className="mt-auto flex items-end justify-between gap-1.5 pt-2">
            <p className="min-w-0 leading-tight">
              <span className={`block whitespace-nowrap text-[13px] font-extrabold min-[360px]:text-[14px] sm:text-[15px] ${off || highlightPrice ? 'text-red' : 'text-navy'}`}>
                {locked ? HIDDEN_PRICE : <>{range.varies && <span className="text-[11px] font-semibold text-ink/60">From </span>}{formatAED(range.from)}</>}
              </span>
              <span className="block h-4 truncate whitespace-nowrap text-[11.5px] text-ink/50">
                {locked ? HIDDEN_NOTE : off > 0 && !options ? <s>{formatAED(product.compare_at_price)}</s> : perPiece ? `${formatAED(perPiece)} / pc` : ''}
              </span>
            </p>
            {/* A wholesale-only pack in a retail row: the same round button as the wholesale cards. */}
            {locked ? <WholesaleLock icon /> : options ? (
              <Link to={productLink} aria-label={`Choose options for ${product.title}`} className={`${round} bg-navy text-white hover:bg-blue`}>
                <ShoppingCart size={15} aria-hidden="true" />
              </Link>
            ) : (
              <button
                type="button"
                onClick={handleAdd}
                disabled={!canBuy}
                aria-label={canBuy ? `${added ? 'Added' : 'Add to cart'}: ${product.title}` : `Out of stock: ${product.title}`}
                className={`${round} ${added ? 'bg-success text-white' : 'bg-navy text-white hover:bg-blue'} disabled:cursor-not-allowed disabled:bg-line disabled:text-ink/40`}
              >
                {added ? <Check size={15} aria-hidden="true" /> : <ShoppingCart size={15} aria-hidden="true" />}
              </button>
            )}
          </div>
        )}
      </div>

      <AnimatePresence>{quickView && <QuickView product={product} onClose={closeQuickView} />}</AnimatePresence>
    </article>
  );
}
