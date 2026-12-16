import { Check } from 'lucide-react';
import Button from '../ui/Button';

const POINTS = ['Carton and bulk packs', 'Wholesale prices for approved businesses', 'Quotes on request'];

/** Points businesses to the separate wholesale page. No wholesale products are listed on the homepage. */
export default function WholesaleBanner() {
  return (
    <section className="bg-white py-8 lg:py-12" aria-labelledby="home-wholesale">
      <div className="shell">
        <div className="on-dark grid gap-6 rounded-md bg-navy p-6 text-white sm:p-9 lg:grid-cols-[1fr_auto] lg:items-center lg:gap-12 lg:p-12">
          <div>
            <h2 id="home-wholesale" className="text-[24px] font-extrabold leading-[1.15] tracking-[-0.02em] text-white sm:text-[32px]">Buying for a restaurant, café or shop?</h2>
            <p className="mt-2.5 max-w-xl text-[15px] leading-relaxed text-white/80">Our wholesale range has its own page, with the minimum order shown on every product.</p>
            <ul className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-[14px] font-semibold text-white/90">
              {POINTS.map((point) => (
                <li key={point} className="flex items-center gap-2"><Check size={16} className="shrink-0" aria-hidden="true" /> {point}</li>
              ))}
            </ul>
          </div>
          <div className="flex flex-col gap-2.5 sm:flex-row lg:flex-col">
            <Button to="/wholesale" variant="white" size="lg">See the wholesale range</Button>
            <Button to="/wholesale#bulk-enquiry" variant="outlineLight" size="lg">Send a bulk enquiry</Button>
          </div>
        </div>
      </div>
    </section>
  );
}
