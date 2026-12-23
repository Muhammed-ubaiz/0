import { Headset, RotateCcw, Truck, Wallet } from 'lucide-react';
import { contact, siteInfo } from '../../data/site';
import { FREE_DELIVERY_FROM } from '../../lib/pricing';

/** Delivery, payment, returns and support in four columns above the footer. Only what the store really offers. */
export default function ServiceStrip() {
  const payments = [siteInfo.payments?.cashOnDelivery !== false && 'cash on delivery', siteInfo.payments?.bankTransfer !== false && 'bank transfer'].filter(Boolean).join(' or ');
  const items = [
    { icon: Truck, title: 'UAE-wide delivery', text: `Free over AED ${FREE_DELIVERY_FROM}, to all 7 emirates` },
    { icon: Wallet, title: 'Secure payment', text: payments ? `Pay by ${payments}` : 'No card details needed' },
    { icon: RotateCcw, title: '7-day returns', text: 'On unopened items' },
    { icon: Headset, title: 'Customer support', text: `Call ${contact.phone}` },
  ];
  return (
    <section aria-label="Delivery, payment and support" className="pb-8 pt-3 sm:pb-10 sm:pt-4">
      <div className="shell">
        <ul className="grid grid-cols-2 gap-x-4 gap-y-5 rounded-[20px] bg-white p-5 shadow-card ring-1 ring-line/60 sm:p-6 lg:grid-cols-4 lg:divide-x lg:divide-line lg:gap-0 lg:px-2">
          {items.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex items-start gap-3 lg:justify-center lg:px-5">
              <span className="grid size-11 shrink-0 place-items-center rounded-full bg-sky text-brand">
                <Icon size={21} strokeWidth={1.7} aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-[13.5px] font-bold leading-tight text-navy sm:text-[14px]">{title}</span>
                <span className="mt-0.5 block text-[12px] leading-snug text-ink/65 sm:text-[12.5px]">{text}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
