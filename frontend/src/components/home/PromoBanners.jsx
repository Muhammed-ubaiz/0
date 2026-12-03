import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { imageUrl, inCategory } from '../../lib/catalog';

const uniquePhotos = (list, count) => {
  const seen = new Set();
  return list.filter((product) => product.image && !seen.has(product.image) && seen.add(product.image)).slice(0, count);
};

const BANNERS = [
  {
    key: 'cleaning',
    eyebrow: 'Home and kitchen care',
    title: 'Cleaning and Hygiene Essentials',
    text: 'Microfiber cloths, dusters, mops and everyday cleaning supplies.',
    cta: 'Shop Cleaning Tools',
    to: '/category/cleaning-tools',
    dark: true,
    items: uniquePhotos(inCategory('cleaning-tools'), 3),
  },
  {
    key: 'eco',
    eyebrow: 'Lower-impact range',
    title: 'Eco-Friendly Packaging',
    text: 'Kraft, paper and biodegradable options for takeaway and catering.',
    cta: 'Shop Sustainable Products',
    to: '/category/eco-friendly-products',
    dark: false,
    items: uniquePhotos(inCategory('eco-friendly-products'), 3),
  },
];

/** Two side-by-side retail campaign banners, stacked on phones. */
export default function PromoBanners() {
  return (
    <section className="bg-white py-6 lg:py-8" aria-label="Promotions">
      <div className="shell grid gap-4 md:grid-cols-2 lg:gap-6">
        {BANNERS.map((banner) => (
          <Link
            key={banner.key}
            to={banner.to}
            className={`group relative flex min-h-[220px] items-center overflow-hidden rounded-md p-6 sm:min-h-[250px] sm:p-8 ${banner.dark ? 'on-dark bg-brand' : 'bg-sky'}`}
          >
            <div className="relative z-10 max-w-[62%] lg:max-w-[55%]">
              <p className={`text-[11.5px] font-bold uppercase tracking-[0.12em] ${banner.dark ? 'text-white/75' : 'text-blue'}`}>{banner.eyebrow}</p>
              <h3 className={`mt-2 text-[21px] font-extrabold leading-[1.15] sm:text-[26px] ${banner.dark ? 'text-white' : 'text-navy'}`}>{banner.title}</h3>
              <p className={`mt-2 text-[13.5px] leading-relaxed sm:text-[14.5px] ${banner.dark ? 'text-white/80' : 'text-ink/75'}`}>{banner.text}</p>
              <span
                className={`mt-5 inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-md px-4 text-[13.5px] font-bold transition-colors sm:h-11 sm:px-5 ${
                  banner.dark ? 'bg-white text-brand group-hover:bg-sky' : 'bg-brand text-white group-hover:bg-navy'
                }`}
              >
                {banner.cta} <ArrowRight size={16} className="transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </span>
            </div>
            {/* A composition of real product photos from the range. */}
            <div className="absolute -right-4 bottom-0 top-0 flex w-[44%] items-center justify-center sm:right-2">
              <div className="relative h-[78%] w-full">
                {banner.items.map((product, index) => (
                  <span
                    key={product.handle}
                    className={`absolute grid place-items-center overflow-hidden rounded-md bg-white shadow-lift transition-transform duration-500 group-hover:-translate-y-1 ${
                      ['left-[8%] top-0 size-[58%] z-20', 'right-0 top-[22%] size-[46%] z-10', 'bottom-0 left-0 size-[42%] z-30 max-sm:hidden'][index]
                    }`}
                  >
                    <img src={imageUrl(product.image, 300)} alt="" width="160" height="160" loading="lazy" decoding="async" className="size-full object-contain p-2 photo-clean" />
                  </span>
                ))}
              </div>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
