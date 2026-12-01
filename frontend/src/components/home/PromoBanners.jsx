import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { formatAED, imageUrl, inCategory, products } from '../../lib/catalog';
import Reveal from '../ui/Reveal';

const LOWEST = Math.min(...products.map((product) => product.price));
const UNDER_TEN = products.filter((product) => product.price < 10);
const ECO = inCategory('eco-friendly-products');

const photos = (list, count) => {
  const seen = new Set();
  return list.filter((product) => product.image && !seen.has(product.image) && seen.add(product.image)).slice(0, count);
};

function Stack({ items, dark }) {
  return (
    <div className="flex shrink-0 items-end gap-2 sm:gap-2.5">
      {items.map((product, index) => (
        <span
          key={product.handle}
          className={`grid place-items-center overflow-hidden rounded-md bg-white ${index === 1 ? 'size-24 xl:size-28' : 'size-18 xl:size-22'} ${dark ? '' : 'border border-navy/8'}`}
        >
          <img src={imageUrl(product.image, 260)} alt="" width="128" height="128" loading="lazy" decoding="async" className="size-full object-contain p-2.5 photo-clean" />
        </span>
      ))}
    </div>
  );
}

/** Two campaign banners: the eco-friendly range and everyday low prices. */
export default function PromoBanners() {
  return (
    <section className="bg-white py-4 lg:py-6" aria-label="Promotions">
      <div className="shell grid gap-4 lg:grid-cols-2 lg:gap-5">
        <Reveal className="h-full">
          <Link to="/category/eco-friendly-products" className="group flex h-full flex-col justify-between gap-6 overflow-hidden rounded-md bg-[#eaf2fb] p-7 sm:flex-row sm:items-center sm:p-9">
            <div className="min-w-0 flex-1">
              <p className="text-[12px] font-bold uppercase tracking-[0.12em] text-blue">Eco-friendly range</p>
              <h3 className="mt-2.5 text-[24px] font-extrabold leading-[1.15] tracking-[-0.025em] xl:text-[28px] text-navy">Kraft, bagasse and biodegradable packaging</h3>
              <p className="mt-3 text-[14.5px] leading-relaxed text-ink/75">{ECO.length} lower-impact options for takeaway and catering.</p>
              <span className="mt-6 inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-md bg-blue px-5 text-[14px] font-bold text-white transition-colors group-hover:bg-navy">
                Shop eco-friendly <ArrowRight size={16} className="transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </span>
            </div>
            <Stack items={photos(ECO, 3)} />
          </Link>
        </Reveal>

        <Reveal delay={0.06} className="h-full">
          <Link to="/shop?max=10&sort=price-asc" className="on-dark group flex h-full flex-col justify-between gap-6 overflow-hidden rounded-md bg-navy p-7 sm:flex-row sm:items-center sm:p-9">
            <div className="min-w-0 flex-1">
              <p className="inline-flex rounded-sm bg-red px-2 py-1 text-[12px] font-bold uppercase tracking-[0.1em] text-white">Everyday low prices</p>
              <h3 className="mt-3 text-[24px] font-extrabold leading-[1.15] tracking-[-0.025em] xl:text-[28px] text-white">
                Essentials from <span className="whitespace-nowrap">{formatAED(LOWEST)}</span>
              </h3>
              <p className="mt-3 text-[14.5px] leading-relaxed text-white/75">{UNDER_TEN.length} everyday items under AED 10, ready to restock.</p>
              <span className="mt-6 inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-md bg-white px-5 text-[14px] font-bold text-navy transition-colors group-hover:bg-mist">
                Shop under AED 10 <ArrowRight size={16} className="transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </span>
            </div>
            <Stack items={photos([...UNDER_TEN].sort((a, b) => a.price - b.price), 3)} dark />
          </Link>
        </Reveal>
      </div>
    </section>
  );
}
