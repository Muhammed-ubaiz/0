import { Link } from 'react-router-dom';
import { ArrowRightLeft, ShoppingCart, X } from 'lucide-react';
import WholesaleLock from '../components/product/WholesaleLock';
import Button from '../components/ui/Button';
import EmptyState from '../components/ui/EmptyState';
import PageIntro from '../components/ui/PageIntro';
import Seo from '../components/ui/Seo';
import { useAuth } from '../context/auth';
import { useCart } from '../context/cart';
import { MATERIALS, categoryName, formatAED, getProduct, imageUrl, materialsOf } from '../lib/catalog';
import { packLabel, packOf, pricePerPiece, specsOf } from '../lib/productData';
import { defaultMode, priceText, retailPriceRange, unitPrice } from '../lib/wholesale';

/** One price per piece, or none when it isn't known or the options differ. */
function perPiece(product) {
  const mode = defaultMode(product);
  if (mode === 'retail' && retailPriceRange(product).varies) return '–';
  const each = pricePerPiece(mode === 'retail' ? retailPriceRange(product).from : unitPrice(product, mode), packOf(product, { mode }).pieces);
  return each ? formatAED(each) : '–';
}
import { COMPARE_MAX, compareList } from '../lib/storedList';
import { isWholesale } from '../lib/wholesale';

const ROWS = [
  ['Price', priceText],
  ['Price per piece', perPiece],
  ['Category', (product) => categoryName(product.category)],
  ['Capacity', (product) => specsOf(product).capacity ?? '–'],
  ['Dimensions', (product) => specsOf(product).size ?? '–'],
  ['Pack quantity', (product) => packLabel(packOf(product, { mode: defaultMode(product) })) ?? '–'],
  ['Material', (product) => materialsOf(product).map((id) => MATERIALS.find((item) => item.id === id).label).join(', ') || '–'],
  ['Availability', (product) => (product.in_stock === false ? 'Out of stock' : 'In stock')],
  ['SKU', (product) => product.sku],
];

export default function Compare() {
  const handles = compareList.use();
  const items = handles.map(getProduct).filter(Boolean);
  const { addToCart } = useCart();
  const { canBuyWholesale } = useAuth();

  return (
    <>
      <Seo title="Compare products" noindex />
      <PageIntro title="Compare products" intro={`Compare up to ${COMPARE_MAX} products side by side.`} crumbs={[{ label: 'Compare' }]}>
        {items.length > 0 && <Button variant="outline" size="sm" onClick={compareList.clear}>Clear all</Button>}
      </PageIntro>
      {items.length ? (
        <div className="shell py-8 lg:py-12">
          <div className="overflow-x-auto rounded-md border border-line">
            <table className="w-full min-w-[640px] table-fixed border-collapse text-left text-[14px]">
              <caption className="sr-only">Product comparison</caption>
              <colgroup>
                <col className="w-[140px] sm:w-[180px]" />
                {items.map((product) => <col key={product.handle} />)}
              </colgroup>
              <thead>
                <tr className="align-top">
                  <td className="border-b border-line bg-mist p-4" />
                  {items.map((product) => (
                    <th key={product.handle} scope="col" className="border-b border-l border-line p-4 font-normal">
                      <div className="relative">
                        <button type="button" onClick={() => compareList.remove(product.handle)} aria-label={`Remove ${product.title}`} className="absolute -right-1 -top-1 grid size-8 place-items-center rounded-full text-ink/50 hover:bg-mist hover:text-navy">
                          <X size={16} />
                        </button>
                        <Link to={`/product/${product.handle}`} className="block">
                          <img src={imageUrl(product.image, 300)} alt="" width="140" height="140" className="mx-auto size-28 object-contain photo-clean sm:size-36" />
                          <span className="mt-3 line-clamp-3 text-[13.5px] font-semibold leading-snug text-navy hover:text-blue">{product.title}</span>
                        </Link>
                        {isWholesale(product) && !canBuyWholesale ? (
                          <WholesaleLock size="sm" short className="mt-3 w-full" />
                        ) : (
                          <Button size="sm" className="mt-3 w-full" onClick={() => addToCart(product)} disabled={product.in_stock === false}>
                            <ShoppingCart size={15} /> {product.in_stock === false ? 'Out of stock' : 'Add to cart'}
                          </Button>
                        )}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ROWS.map(([label, value], index) => (
                  <tr key={label} className={index % 2 ? 'bg-white' : 'bg-mist/60'}>
                    <th scope="row" className="border-b border-line p-4 text-[13px] font-semibold text-ink/70">{label}</th>
                    {items.map((product) => (
                      <td key={product.handle} className={`border-b border-l border-line p-4 text-navy ${label === 'Price' ? 'font-mono font-bold' : ''}`}>{value(product)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-[12.5px] text-ink/55">Capacity, dimensions and material are read from each product’s name.</p>
        </div>
      ) : (
        <EmptyState icon={ArrowRightLeft} title="Nothing to compare yet" text="Use the compare button on any product to add it here.">
          <Button to="/shop">Browse products</Button>
        </EmptyState>
      )}
    </>
  );
}
