import { BadgeCheck, Quote, Star } from 'lucide-react';
import { testimonials } from '../../data/site';

// Real customer quotes only (data/site.js); entries still marked placeholder never show.
const quotes = testimonials.filter((item) => !item.placeholder && item.quote && item.name);

/** "Trusted by Our Customers": up to three genuine quotes. Hidden until real ones are added. */
export default function Testimonials() {
  if (!quotes.length) return null;
  return (
    <section className="py-3 sm:py-4" aria-labelledby="home-testimonials">
      <div className="shell">
        <div className="rounded-[20px] bg-white p-4 shadow-card ring-1 ring-line/60 sm:p-5 lg:p-6">
          <h2 id="home-testimonials" className="mb-4 text-[18px] font-extrabold tracking-[-0.02em] text-navy sm:text-[21px]">Trusted by Our Customers</h2>
          <ul className="no-scrollbar flex snap-x gap-3 overflow-x-auto sm:gap-4 lg:grid lg:grid-cols-3">
            {quotes.slice(0, 3).map((item) => (
              <li key={item.name + item.quote.slice(0, 20)} className="w-[85%] shrink-0 snap-start rounded-[16px] bg-mist p-4 sm:w-[60%] lg:w-auto">
                <figure>
                  <Quote size={20} className="text-blue/40" aria-hidden="true" />
                  {Number.isFinite(item.rating) && (
                    <p className="mt-1 flex gap-0.5" aria-label={`Rated ${item.rating} out of 5`}>
                      {Array.from({ length: 5 }, (_, index) => (
                        <Star key={index} size={14} className={index < item.rating ? 'fill-[#f5a623] text-[#f5a623]' : 'text-line'} aria-hidden="true" />
                      ))}
                    </p>
                  )}
                  <blockquote className="mt-2 text-[14px] leading-relaxed text-ink/80">“{item.quote}”</blockquote>
                  <figcaption className="mt-3 text-[13.5px]">
                    <span className="flex items-center gap-1 font-bold text-navy">
                      {item.name}
                      {item.verified && <BadgeCheck size={15} className="text-blue" aria-label="Verified customer" />}
                    </span>
                    {item.role && <span className="text-ink/60">{item.role}</span>}
                  </figcaption>
                </figure>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
