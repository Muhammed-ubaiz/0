import { BadgeCheck, Headset, Store, Truck, Wallet } from 'lucide-react';
import { contact } from '../../data/site';

// Only claims the business already makes: delivery terms, payment methods and contact channels.
const BENEFITS = [
  { icon: Truck, title: 'UAE-wide delivery', text: 'All 7 emirates. Free over AED 200.' },
  { icon: BadgeCheck, title: 'Food-grade packaging', text: 'For restaurants, cafés and catering.' },
  { icon: Wallet, title: 'Pay your way', text: 'Cash on delivery or bank transfer.' },
  { icon: Store, title: 'Wholesale pricing', text: 'Carton prices for businesses.' },
  { icon: Headset, title: 'Real support', text: `Call or WhatsApp ${contact.whatsapp}.` },
];

/** Store benefits strip, shown under the hero. */
export default function TrustBar() {
  return (
    <section className="border-b border-navy/8 bg-white" aria-label="Why shop with Ideal Pack">
      <ul className="shell grid grid-cols-2 gap-x-4 py-2 sm:py-0 lg:grid-cols-5 lg:gap-x-0 lg:divide-x lg:divide-navy/8">
        {BENEFITS.map(({ icon: Icon, title, text }) => (
          <li key={title} className="flex items-center gap-3 py-3 last:col-span-2 sm:py-5 lg:justify-center lg:px-4 lg:last:col-span-1 lg:first:pl-0 lg:last:pr-0">
            <span className="grid size-11 shrink-0 place-items-center rounded-md bg-[#eaf2fb] text-blue">
              <Icon size={21} aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block text-[14.5px] font-bold text-navy">{title}</span>
              <span className="block text-[13px] leading-snug text-ink/70">{text}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
