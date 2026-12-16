import { BadgeCheck, Boxes, Headset, ShieldCheck, Truck, Wallet } from 'lucide-react';
import { contact } from '../../data/site';
import { FREE_DELIVERY_FROM, MIN_ORDER, TAX } from '../../lib/pricing';
import { categoriesBySize, retailProducts } from '../../lib/catalog';

// Only what the store already states: food-grade range, prices, delivery terms, payment
// methods and contact channels. No certifications, customer counts or guarantees.
const BENEFITS = [
  { icon: BadgeCheck, title: 'Quality Packaging', text: 'Food-grade containers, trays and cups for kitchens and catering.' },
  { icon: Wallet, title: 'Competitive Pricing', text: `Clear prices${TAX.pricesInclude ? ' with VAT included' : ''}${MIN_ORDER ? '.' : ', and no minimum order.'}` },
  { icon: Boxes, title: 'Wide Range', text: `${retailProducts.length} products across ${categoriesBySize.length} categories.` },
  { icon: Headset, title: 'Customer Support', text: `Call ${contact.phone} or WhatsApp ${contact.whatsapp}.` },
  { icon: Truck, title: 'Reliable Delivery', text: `To all 7 emirates from Sharjah. Free over AED ${FREE_DELIVERY_FROM}.` },
  { icon: ShieldCheck, title: 'Secure Shopping', text: 'Pay cash on delivery or by bank transfer. No card details needed.' },
];

/** "Why choose Ideal Pack" benefits grid. */
export default function WhyChoose() {
  return (
    <section className="border-t border-line bg-white py-10 lg:py-14" aria-labelledby="home-why">
      <div className="shell">
        <h2 id="home-why" className="text-center text-[22px] font-extrabold leading-tight tracking-[-0.02em] sm:text-[28px]">Why Choose Ideal Pack</h2>
        <ul className="mt-7 grid grid-cols-2 gap-x-4 gap-y-7 md:grid-cols-3 xl:grid-cols-6">
          {BENEFITS.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex flex-col items-center text-center">
              <span className="grid size-14 place-items-center rounded-full bg-sky text-brand">
                <Icon size={25} strokeWidth={1.8} aria-hidden="true" />
              </span>
              <span className="mt-3 text-[14.5px] font-bold text-navy">{title}</span>
              <span className="mt-1 max-w-[220px] text-[13px] leading-snug text-ink/65">{text}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
