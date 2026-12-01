import { Link } from 'react-router-dom';
import { ArrowRight, Check } from 'lucide-react';
import { contact, whatsappLink } from '../../data/site';
import { categories, formatAED, imageUrl, newArrivals, products } from '../../lib/catalog';
import Reveal from '../ui/Reveal';

const BULK = newArrivals(40).filter((product) => /wholesale|bulk/i.test(product.title)).slice(0, 3);

// Facts the store already states elsewhere on the site.
const POINTS = [
  `${products.length} products across ${categories.length} categories`,
  'Carton and repeat-order pricing for businesses',
  'Delivery to all 7 emirates from Sharjah',
  'Pay by cash on delivery or bank transfer',
];

/** Bulk and wholesale section: what the store offers trade customers, and how to ask. */
export default function WholesaleBand() {
  return (
    <section className="on-dark bg-navy py-14 text-white lg:py-20" aria-labelledby="home-wholesale">
      <div className="shell grid items-center gap-10 lg:grid-cols-[1fr_1.1fr] lg:gap-16">
        <Reveal>
          <p className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-[0.12em] text-white/70">
            <span className="h-0.5 w-5 bg-white/60" aria-hidden="true" /> Bulk orders and wholesale
          </p>
          <h2 id="home-wholesale" className="mt-3 text-[30px] font-extrabold leading-[1.1] tracking-[-0.03em] text-white sm:text-[38px]">
            Supplying restaurants, cafés and retailers by the carton
          </h2>
          <p className="mt-4 max-w-lg text-[16px] leading-relaxed text-white/75">
            Tell us what you use each month and our team in Sharjah will send pricing for your business.
          </p>
          <ul className="mt-6 grid gap-2.5 sm:grid-cols-2">
            {POINTS.map((point) => (
              <li key={point} className="flex items-start gap-2.5 text-[14.5px] text-white/90">
                <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-blue">
                  <Check size={12} strokeWidth={3} aria-hidden="true" />
                </span>
                {point}
              </li>
            ))}
          </ul>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/contact?type=wholesale" className="group inline-flex h-12 items-center gap-2 rounded-md bg-white px-6 text-[15px] font-bold text-navy transition-colors hover:bg-mist">
              Request a bulk quote <ArrowRight size={17} className="transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </Link>
            <a
              href={whatsappLink('Hello Ideal Pack, I would like wholesale pricing.')}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-12 items-center rounded-md border border-white/35 px-6 text-[15px] font-bold text-white transition-colors hover:border-white hover:bg-white/10"
            >
              WhatsApp {contact.whatsapp}
            </a>
          </div>
        </Reveal>

        <Reveal delay={0.08}>
          <div className="rounded-md bg-white/5 p-3 ring-1 ring-white/10 sm:p-4">
            <p className="px-1 pb-3 text-[13px] font-semibold text-white/70">Recently added bulk packs</p>
            <ul className="space-y-2.5">
              {BULK.map((product) => (
                <li key={product.handle}>
                  <Link to={`/product/${product.handle}`} className="group flex items-center gap-4 rounded-md bg-white p-3 transition-colors hover:bg-mist">
                    <span className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-md sm:size-20">
                      <img src={imageUrl(product.image, 200)} alt="" width="80" height="80" loading="lazy" className="size-full object-contain photo-clean" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 text-[14px] font-semibold leading-snug text-navy group-hover:text-blue">{product.title}</span>
                      <span className="mt-1 block font-mono text-[14px] font-extrabold text-navy">{formatAED(product.price)}</span>
                    </span>
                    <ArrowRight size={17} className="shrink-0 text-navy/40 transition-colors group-hover:text-blue" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
            <Link to="/shop?q=wholesale" className="mt-3 flex h-11 items-center justify-center gap-2 rounded-md text-[14px] font-bold text-white transition-colors hover:bg-white/10">
              See all bulk packs <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
