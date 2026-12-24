import { Mail } from 'lucide-react';
import NewsletterForm from '../ui/NewsletterForm';

/** "Stay in the Loop": the newsletter sign-up as a dark blue rounded-sm band near the end of the homepage. */
export default function NewsletterBand() {
  return (
    <section className="py-3 sm:py-4" aria-labelledby="home-newsletter">
      <div className="shell">
        <div className="on-dark relative overflow-hidden rounded-[20px] bg-navy px-5 py-7 sm:px-8 lg:flex lg:items-center lg:justify-between lg:gap-10 lg:px-12 lg:py-9">
          <div aria-hidden="true" className="absolute -left-16 -top-20 size-56 rounded-full bg-white/[0.04]" />
          <div className="relative flex items-center gap-4 sm:gap-5">
            <span className="grid size-14 shrink-0 place-items-center rounded-full bg-white text-navy sm:size-[72px]">
              <Mail size={28} strokeWidth={1.6} aria-hidden="true" />
            </span>
            <div>
              <h2 id="home-newsletter" className="font-serif text-[22px] font-semibold leading-tight text-white sm:text-[26px]">Stay in the Loop</h2>
              <p className="mt-1 max-w-md text-[13.5px] leading-relaxed text-white/75 sm:text-[14.5px]">One short email when we add new packaging, offers or price updates.</p>
            </div>
          </div>
          <NewsletterForm className="relative mt-5 max-w-[480px] lg:mt-0" />
        </div>
      </div>
    </section>
  );
}
