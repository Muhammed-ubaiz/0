import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { categoryName, formatAED, imageUrl, retailProducts, searchProducts } from '../../lib/catalog';
import { isWholesale } from '../../lib/wholesale';

/**
 * Product search with live suggestions (autocomplete). Arrow keys move through
 * the suggestions, Enter opens the highlighted product or searches the shop.
 */
export default function SearchBox({ className = '', size = 'md', inputId }) {
  const [query, setQuery] = useState('');
  const [openOn, setOpenOn] = useState(null);
  const [active, setActive] = useState(-1);
  const box = useRef(null);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const listId = useId();
  const open = openOn === pathname && Boolean(query.trim());
  const setOpen = (next) => setOpenOn(next ? pathname : null);

  // The store search covers retail products; matching wholesale packs get a link to the wholesale page.
  const { suggestions, wholesaleMatches } = useMemo(() => {
    const all = searchProducts(query);
    return { suggestions: all.filter((product) => !isWholesale(product)).slice(0, 6), wholesaleMatches: all.filter(isWholesale).length };
  }, [query]);

  useEffect(() => {
    const onDown = (event) => {
      if (!box.current?.contains(event.target)) setOpenOn(null);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, []);

  const go = (to) => {
    setOpen(false);
    setActive(-1);
    navigate(to);
  };

  const submit = (event) => {
    event?.preventDefault();
    if (active >= 0 && suggestions[active]) return go(`/product/${suggestions[active].handle}`);
    if (query.trim()) go(`/shop?q=${encodeURIComponent(query.trim())}`);
  };

  const onKeyDown = (event) => {
    if (event.key === 'Escape') {
      setOpen(false);
      setActive(-1);
    } else if (event.key === 'ArrowDown' && suggestions.length) {
      event.preventDefault();
      setOpen(true);
      setActive((current) => (current + 1) % suggestions.length);
    } else if (event.key === 'ArrowUp' && suggestions.length) {
      event.preventDefault();
      setActive((current) => (current <= 0 ? suggestions.length - 1 : current - 1));
    }
  };

  const large = size === 'lg';

  return (
    <div ref={box} className={`relative ${className}`}>
      <form
        role="search"
        onSubmit={submit}
        className={`flex items-center rounded-md border-2 border-brand/80 bg-white transition-colors hover:border-brand focus-within:border-blue focus-within:ring-2 focus-within:ring-blue/15 ${large ? 'h-12' : 'h-11'}`}
      >
        <Search size={18} className="ml-3.5 shrink-0 text-ink/50" aria-hidden="true" />
        <input
          type="search"
          id={inputId}
          value={query}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(-1);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder={large ? `Search ${retailProducts.length} products by name, size or material` : 'Search products, sizes, materials'}
          aria-label="Search products"
          className="h-full min-w-0 flex-1 bg-transparent px-3 text-[15px] outline-none placeholder:text-ink/50 [&::-webkit-search-cancel-button]:hidden"
        />
        <button
          type="submit"
          className={`m-1 flex shrink-0 items-center justify-center gap-2 rounded-[5px] bg-brand font-semibold text-white transition-colors hover:bg-navy ${large ? 'h-10 px-5 text-[14px]' : 'size-9'}`}
        >
          {large ? 'Search' : <Search size={17} aria-hidden="true" />}
          {!large && <span className="sr-only">Search</span>}
        </button>
      </form>

      {open && (
        <div className="absolute inset-x-0 top-full z-50 mt-1.5 overflow-hidden rounded-md border border-line bg-white shadow-panel">
          {suggestions.length ? (
            <>
              <p className="border-b border-line px-4 py-2 text-[11.5px] font-semibold uppercase tracking-[0.08em] text-ink/70">Products</p>
              <ul id={listId} role="listbox" aria-label="Suggested products">
                {suggestions.map((product, index) => (
                  <li
                    key={product.handle}
                    id={`${listId}-${index}`}
                    role="option"
                    aria-selected={index === active}
                    onPointerDown={(event) => event.preventDefault()}
                    onClick={() => go(`/product/${product.handle}`)}
                    onMouseEnter={() => setActive(index)}
                    className={`flex cursor-pointer items-center gap-3 px-4 py-2 ${index === active ? 'bg-mist' : ''}`}
                  >
                    <img src={imageUrl(product.image, 96)} alt="" width="44" height="44" className="size-11 shrink-0 object-contain photo-clean" />
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-1 text-[13.5px] font-semibold text-navy">{product.title}</span>
                      <span className="block text-[12px] text-ink/70">{categoryName(product.category)}</span>
                    </span>
                    <span className="shrink-0 font-mono text-[13px] font-semibold text-navy">{formatAED(product.price)}</span>
                  </li>
                ))}
              </ul>
              <button type="button" onClick={() => go(`/shop?q=${encodeURIComponent(query.trim())}`)} className="w-full border-t border-line px-4 py-3 text-left text-[13.5px] font-semibold text-blue hover:bg-mist">
                See all results for “{query.trim()}”
              </button>
            </>
          ) : (
            <p id={listId} className="px-4 py-4 text-[13.5px] text-ink/70">
              No products match “{query.trim()}”. Try a size or material, such as 500 ml or kraft.
            </p>
          )}
          {wholesaleMatches > 0 && (
            <button type="button" onClick={() => go(`/wholesale?q=${encodeURIComponent(query.trim())}#wholesale-catalogue`)} className="flex w-full items-center justify-between gap-3 border-t border-line bg-sky/60 px-4 py-3 text-left text-[13.5px] font-semibold text-brand hover:bg-sky">
              <span>{wholesaleMatches} matching wholesale {wholesaleMatches === 1 ? 'pack' : 'packs'}</span>
              <span className="shrink-0 text-[12.5px]">Wholesale →</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
