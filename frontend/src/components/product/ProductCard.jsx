import { useCallback, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import { Link } from 'react-router-dom';
import { Check, Eye, Heart, Package, ShoppingBag } from 'lucide-react';
import { useAuth } from '../../context/auth';
import { useCart, useWishlist } from '../../context/cart';
import { isWholesale } from '../../lib/wholesale';
import WholesaleLock from './WholesaleLock';
import QuickView from './QuickView';
import { categoryName, discountPercent, formatAED, imageUrl, productSpecs } from '../../lib/catalog';

/**
 * Product tile used across the store. A red badge appears only for a genuine
 * discount; `badge` adds a neutral label such as "New".
 */
export default function ProductCard({ product, badge, highlightPrice = false, priority = false }) {
  const { addToCart } = useCart();
  const { canBuyWholesale } = useAuth();
  const { toggleWishlist, isInWishlist } = useWishlist();
  const [added, setAdded] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [quickView, setQuickView] = useState(false);
  const closeQuickView = useCallback(() => setQuickView(false), []);

  const off = discountPercent(product);
  const { pricePerPiece } = productSpecs(product);
  const saved = isInWishlist(product.handle);
  const wholesale = isWholesale(product);
  const locked = wholesale && !canBuyWholesale;

  const handleAdd = () => {
    addToCart(product);
    setAdded(true);
    setTimeout(() => setAdded(false), 1400);
  };

  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-md border border-navy/10 bg-white transition-[border-color,box-shadow] duration-200 hover:border-blue/35 hover:shadow-[0_10px_30px_-18px_rgb(8_37_77/0.45)]">
      <div className="relative aspect-[5/4] overflow-hidden bg-white">
        <Link to={`/product/${product.handle}`} aria-label={product.title} className="absolute inset-0 p-3 sm:p-4">
          {!loaded && <Package size={30} strokeWidth={1.5} aria-hidden="true" className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-navy/15" />}
          <img
            src={imageUrl(product.image, 420)}
            srcSet={[240, 360, 480, 640].map((width) => `${imageUrl(product.image, width)} ${width}w`).join(', ')}
            sizes="(min-width: 1536px) 18vw, (min-width: 1024px) 23vw, (min-width: 640px) 33vw, 46vw"
            width="420"
            height="336"
            alt=""
            loading={priority ? 'eager' : 'lazy'}
            decoding="async"
            onLoad={() => setLoaded(true)}
            className={`size-full object-contain photo-clean transition-[transform,opacity] duration-500 ease-out group-hover:scale-[1.06] ${loaded ? 'opacity-100' : 'opacity-0'}`}
          />
        </Link>

        <div className="pointer-events-none absolute left-2.5 top-2.5 flex flex-col items-start gap-1">
          {off > 0 && <span className="rounded-sm bg-red px-2 py-0.5 text-[11.5px] font-bold text-white">−{off}%</span>}
          {badge && <span className="rounded-sm bg-blue px-2 py-0.5 text-[11px] font-bold text-white">{badge}</span>}
          {wholesale && <span className="rounded-sm bg-navy px-2 py-0.5 text-[11px] font-bold text-white">Wholesale</span>}
        </div>

        <button
          type="button"
          onClick={() => toggleWishlist(product)}
          aria-label={saved ? 'Remove from wishlist' : 'Add to wishlist'}
          aria-pressed={saved}
          className="absolute right-2 top-2 grid size-9 place-items-center rounded-full border border-navy/10 bg-white text-navy transition-colors hover:border-red/40 hover:text-red"
        >
          <Heart size={16} className={saved ? 'fill-red text-red' : ''} />
        </button>

        <button
          type="button"
          onClick={() => setQuickView(true)}
          aria-label={`Quick view: ${product.title}`}
          className="absolute right-2 top-12 grid size-9 place-items-center rounded-full border border-navy/10 bg-white text-navy transition-colors hover:text-blue lg:inset-x-3 lg:bottom-3 lg:top-auto lg:flex lg:h-9 lg:w-auto lg:translate-y-2 lg:items-center lg:justify-center lg:gap-1.5 lg:rounded-md lg:border-0 lg:bg-navy lg:text-[13px] lg:font-semibold lg:text-white lg:opacity-0 lg:transition-all lg:duration-200 lg:hover:bg-blue lg:hover:text-white lg:group-hover:translate-y-0 lg:group-hover:opacity-100 lg:focus-visible:translate-y-0 lg:focus-visible:opacity-100"
        >
          <Eye size={16} aria-hidden="true" />
          <span className="hidden lg:inline">Quick view</span>
        </button>
      </div>

      <div className="flex flex-1 flex-col border-t border-navy/8 px-3.5 pb-3.5 pt-3 sm:px-4 sm:pb-4">
        <p className="truncate text-[11.5px] font-semibold uppercase tracking-[0.06em] text-blue">{categoryName(product.category)}</p>
        <h3 className="mt-1 text-[14px] font-semibold leading-[1.4] tracking-normal">
          <Link to={`/product/${product.handle}`} className="line-clamp-2 min-h-[2.8em] text-navy hover:text-blue">
            {product.title}
          </Link>
        </h3>

        <div className="mt-auto pt-2">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <p className={`whitespace-nowrap font-mono text-[17px] font-extrabold leading-tight ${off || highlightPrice ? 'text-red' : 'text-navy'}`}>{formatAED(product.price)}</p>
            {off > 0 && <s className="whitespace-nowrap font-mono text-[12.5px] text-ink/70">{formatAED(product.compare_at_price)}</s>}
          </div>
          <p className="mt-0.5 h-4 whitespace-nowrap font-mono text-[11.5px] text-ink/70">{pricePerPiece ? `${formatAED(pricePerPiece)} per piece` : ''}</p>
          {locked ? (
            <WholesaleLock size="sm" short className="mt-2.5 w-full" />
          ) : (
            <button
              type="button"
              onClick={handleAdd}
              aria-label={`Add ${product.title} to cart`}
              className={`mt-2.5 flex h-9 w-full items-center justify-center gap-2 rounded-md text-[13.5px] font-bold transition-colors duration-200 ${added ? 'bg-navy text-white' : 'bg-blue text-white hover:bg-navy'}`}
            >
              {added ? <Check size={16} aria-hidden="true" /> : <ShoppingBag size={16} aria-hidden="true" />}
              {added ? 'Added' : 'Add to cart'}
            </button>
          )}
        </div>
      </div>

      <AnimatePresence>{quickView && <QuickView product={product} onClose={closeQuickView} />}</AnimatePresence>
    </article>
  );
}
