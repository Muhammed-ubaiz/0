import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { imageUrl, inCategory } from '../../lib/catalog';

/**
 * Hand-picked compact products for each banner (long items such as mops and brooms
 * leave mostly empty tiles). Picks are matched by the start of the product handle,
 * and any that are missing are filled from the rest of the category.
 */
function photos(category, picks) {
  const list = inCategory(category);
  const chosen = picks.map((start) => list.find((product) => product.handle.startsWith(start))).filter(Boolean);
  const seen = new Set(chosen.map((product) => product.image));
  const rest = list.filter((product) => product.image && !seen.has(product.image) && !/handle|stick|broom|mop|brush|squeegee/i.test(product.title));
  return [...chosen, ...rest].slice(0, 3);
}

const BANNERS = [
  {
    key: 'cleaning',
    eyebrow: 'Home and kitchen care',
    title: 'Cleaning and Hygiene Essentials',
    text: 'Microfiber cloths, spray mops and everyday cleaning supplies.',
    cta: 'Shop Cleaning Tools',
    to: '/category/cleaning-tools',
    dark: true,
    items: photos('cleaning-tools', ['premium-spray-mop-with-healthy-stick-bucket-set', 'glass-cleaner-spray-650-ml', 'premium-microfiber-cleaning-towels']),
  },
  {
    key: 'eco',
    eyebrow: 'Lower-impact range',
    title: 'Eco-Friendly Packaging',
    text: 'Kraft, paper and biodegradable options for takeaway and catering.',
    cta: 'Shop Sustainable Products',
    to: '/category/eco-friendly-products',
    dark: false,
    items: photos('eco-friendly-products', ['eco-friendly-kraft-paper-lunch-boxes', 'kraft-paper-salad-bowls-with-lids', 'bio-degradable-bowl-16oz']),
  },
];

function Tile({ product, large = false }) {
  return (
    <span className={`grid place-items-center overflow-hidden rounded-md bg-white ${large ? 'row-span-2' : ''}`}>
      <img
        src={imageUrl(product.image, large ? 360 : 200)}
        alt=""
        width={large ? 180 : 100}
        height={large ? 180 : 100}
        loading="lazy"
        decoding="async"
        className="size-full object-contain p-2 photo-clean transition-transform duration-500 group-hover:scale-[1.04] sm:p-3"
      />
    </span>
  );
}

/** Two side-by-side retail campaign banners, stacked on phones. */
export default function PromoBanners() {
  return (
    <section className="bg-white py-6 lg:py-8" aria-label="Promotions">
      <div className="shell grid gap-4 md:grid-cols-2 lg:gap-6">
        {BANNERS.map((banner) => (
          <Link
            key={banner.key}
            to={banner.to}
            className={`group grid grid-cols-[1fr_42%] items-center gap-4 overflow-hidden rounded-md p-5 sm:gap-6 sm:p-7 lg:p-8 ${banner.dark ? 'on-dark bg-brand' : 'border border-line bg-sky'}`}
          >
            <div className="min-w-0">
              <p className={`text-[11px] font-bold uppercase tracking-[0.12em] sm:text-[11.5px] ${banner.dark ? 'text-white/75' : 'text-blue'}`}>{banner.eyebrow}</p>
              <h3 className={`mt-2 text-[19px] font-extrabold leading-[1.15] sm:text-[24px] xl:text-[26px] ${banner.dark ? 'text-white' : 'text-navy'}`}>{banner.title}</h3>
              <p className={`mt-2 text-[13px] leading-relaxed sm:text-[14.5px] ${banner.dark ? 'text-white/80' : 'text-ink/75'}`}>{banner.text}</p>
              <span
                className={`mt-4 inline-flex min-h-10 items-center gap-2 rounded-md px-4 py-2 text-[13px] leading-tight font-bold transition-colors sm:mt-5 sm:min-h-11 sm:px-5 sm:text-[13.5px] ${
                  banner.dark ? 'bg-white text-brand group-hover:bg-sky' : 'bg-brand text-white group-hover:bg-navy'
                }`}
              >
                {banner.cta} <ArrowRight size={16} className="transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </span>
            </div>

            {/* One large photo and two smaller ones, all real products from the range. */}
            <div className="grid aspect-square grid-cols-[1.35fr_1fr] grid-rows-2 gap-2 sm:gap-2.5">
              {banner.items.map((product, index) => (
                <Tile key={product.handle} product={product} large={index === 0} />
              ))}
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
