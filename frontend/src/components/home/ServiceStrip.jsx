import { Headset, RotateCcw, Truck, Wallet } from 'lucide-react';
import { contact, siteInfo } from '../../data/site';
import { FREE_DELIVERY_FROM } from '../../lib/pricing';

/** Delivery, payment and support at a glance, under the hero. Only what the store really offers. */
export default function ServiceStrip() {
  const payments = [siteInfo.payments?.cashOnDelivery !== false && 'cash on delivery', siteInfo.payments?.bankTransfer !== false && 'bank transfer'].filter(Boolean).join(' or ');
  const items = [
    { icon: Truck, title: 'UAE-wide delivery', text: `Free over AED ${FREE_DELIVERY_FROM}, to all 7 emirates` },
    { icon: Wallet, title: 'Secure payment', text: payments ? `Pay by ${payments}` : 'No card details needed' },
    { icon: RotateCcw, title: '7-day returns', text: 'On unopened items' },
    { icon: Headset, title: 'Customer support', text: `Call ${contact.phone}` },
  ];
  return (
    <section aria-label="Delivery, payment and support" className="border-b border-line bg-white">
      <ul className="shell grid grid-cols-2 gap-x-5 gap-y-4 py-5 lg:grid-cols-4">
        {items.map(({ icon: Icon, title, text }) => (
          <li key={title} className="flex items-start gap-2.5 sm:items-center sm:gap-3">
            <Icon size={24} strokeWidth={1.7} className="shrink-0 text-blue" aria-hidden="true" />
            <span className="min-w-0">
              <span className="block text-[13.5px] font-bold leading-tight text-navy sm:text-[14px]">{title}</span>
              <span className="mt-0.5 block text-[12px] leading-snug text-ink/70 sm:text-[12.5px]">{text}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
