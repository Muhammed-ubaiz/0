import { Link } from 'react-router-dom';
import { ChevronDown } from 'lucide-react';
import PageIntro from '../components/ui/PageIntro';
import Seo from '../components/ui/Seo';
import { contact, whatsappLink } from '../data/site';
import { DELIVERY_FEE, FREE_DELIVERY_FROM, TAX, vatNote } from '../lib/pricing';

// Answers repeat what the store already states in its checkout, policies and contact page.
const GROUPS = [
  {
    title: 'Orders and delivery',
    items: [
      ['Where do you deliver?', `To all 7 emirates from our base in Sharjah.`],
      ['How much is delivery?', `AED ${DELIVERY_FEE} on orders under AED ${FREE_DELIVERY_FROM}. Delivery is free on orders of AED ${FREE_DELIVERY_FROM} or more.`],
      ['How do I track my order?', `After you order, our team confirms by phone or WhatsApp. For an update, message us on WhatsApp at ${contact.whatsapp} with your name and order details.`],
      ['Are prices inclusive of VAT?', !vatNote() ? 'No VAT is charged on our prices.' : TAX.pricesInclude ? `Yes. Every price on the store ${vatNote()}.` : `No. VAT of ${TAX.vatRate}% is added to your total before you order.`],
    ],
  },
  {
    title: 'Payment',
    items: [
      ['How can I pay?', 'Cash on delivery, or bank transfer. If you choose bank transfer, we send our bank details to confirm your order.'],
      ['Do I need a card to order?', 'No. The store does not take card payments, so no card details are needed.'],
    ],
  },
  {
    title: 'Wholesale and business',
    items: [
      ['Do you offer wholesale prices?', 'Yes. Send us your product list and quantities through the wholesale enquiry form and our team will quote your business.'],
      ['How do I buy wholesale packs?', 'Wholesale packs can be bought with a signed-in business account. Register, then add your shop name and address in your account.'],
      ['Can you print our logo on packaging?', 'Choose “Custom printing” on the contact form and tell us what you need. Custom orders cannot be returned unless faulty.'],
    ],
  },
  {
    title: 'Returns',
    items: [
      ['Can I return an item?', 'Unopened items in their original, undamaged packaging can be returned within 7 days of delivery. Contact us first to arrange the return.'],
      ['Can I return opened packaging?', 'For hygiene reasons, opened food-contact packaging can only be returned if it is faulty.'],
      ['How are refunds paid?', 'By bank transfer, or as a cash refund for cash-on-delivery orders, within 14 days of us receiving the returned items.'],
    ],
  },
];

export default function Faq() {
  const all = GROUPS.flatMap((group) => group.items);
  return (
    <>
      <Seo
        title="Frequently asked questions"
        path="/faq"
        description={`Delivery, payment, wholesale and returns at Ideal Pack. Free UAE delivery over AED ${FREE_DELIVERY_FROM}.`}
        jsonLd={{
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: all.map(([question, answer]) => ({ '@type': 'Question', name: question, acceptedAnswer: { '@type': 'Answer', text: answer } })),
        }}
      />
      <PageIntro title="Frequently asked questions" intro="Delivery, payment, wholesale and returns." crumbs={[{ label: 'FAQ' }]} />
      <div className="shell grid gap-10 py-10 lg:grid-cols-[1fr_320px] lg:py-14">
        <div className="space-y-10">
          {GROUPS.map((group) => (
            <section key={group.title} aria-labelledby={`faq-${group.title}`}>
              <h2 id={`faq-${group.title}`} className="text-[20px] font-extrabold">{group.title}</h2>
              <div className="mt-3 divide-y divide-line rounded-md border border-line">
                {group.items.map(([question, answer]) => (
                  <details key={question} className="group">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-4 py-4 text-[15px] font-semibold text-navy hover:bg-mist [&::-webkit-details-marker]:hidden">
                      {question}
                      <ChevronDown size={18} className="shrink-0 text-ink/65 transition-transform group-open:rotate-180" aria-hidden="true" />
                    </summary>
                    <p className="px-4 pb-4 text-[14.5px] leading-relaxed text-ink/75">{answer}</p>
                  </details>
                ))}
              </div>
            </section>
          ))}
        </div>
        <aside className="h-fit rounded-md bg-brand p-6 text-white on-dark lg:sticky lg:top-36">
          <h2 className="text-[19px] font-extrabold text-white">Still have a question?</h2>
          <p className="mt-2 text-[14px] leading-relaxed text-white/80">Our team in Sharjah answers by phone, WhatsApp and email.</p>
          <div className="mt-5 grid gap-2">
            <a href={whatsappLink('Hello Ideal Pack, I have a question.')} target="_blank" rel="noreferrer" className="flex h-11 items-center justify-center rounded-md bg-white text-[14px] font-bold text-brand hover:bg-sky">WhatsApp {contact.whatsapp}</a>
            <a href={contact.phoneHref} className="flex h-11 items-center justify-center rounded-md border border-white/35 text-[14px] font-bold text-white hover:bg-white/10">Call {contact.phone}</a>
            <Link to="/contact" className="flex h-11 items-center justify-center rounded-md text-[14px] font-semibold text-white/90 hover:bg-white/10">Contact form</Link>
          </div>
        </aside>
      </div>
    </>
  );
}
