// Store policies. Drafted from how the store works today (cash on delivery or bank
// transfer, AED 15 delivery under AED 200, delivery to all 7 emirates).
// The business owner must review these before launch, in particular the
// return window and refund method in the Return & Refund Policy.
import { vatNote } from '../lib/pricing.js';
import { contact } from './site';

export const POLICY_UPDATED = '26 November 2026';

export const policies = {
  'privacy-policy': {
    title: 'Privacy Policy',
    description: 'How Ideal Pack collects, uses and protects the personal information you share when you order or contact us.',
    sections: [
      ['Who we are', [`Ideal Pack ("we", "us") sells food packaging from ${contact.address}. You can reach us at ${contact.email} or ${contact.phone}.`]],
      [
        'What we collect',
        [
          'When you place an order: your name, email address, phone number, delivery address, the products you ordered and any notes you add.',
          'When you send an enquiry: your name, business name (if given), email address, phone number and your message.',
          'Your cart and wishlist are saved only in your own browser (local storage) so they are still there when you come back. They are not sent to us until you place an order.',
        ],
      ],
      [
        'How we use it',
        [
          'To process, deliver and support your order, including calling or messaging you about delivery.',
          'To reply to your enquiries and send quotes you ask for.',
          'To keep the records the law requires, such as invoices and VAT records.',
          'We do not sell your personal information, and we do not use it for advertising.',
        ],
      ],
      [
        'Who we share it with',
        [
          'Delivery partners, only the details needed to deliver your order.',
          'Google Firebase, which hosts this website and stores orders and enquiries for us.',
          'If you choose to contact us on WhatsApp, your messages are handled under WhatsApp’s own privacy policy.',
          'Product photos are loaded from Shopify’s image servers and fonts from Google Fonts, which receive your IP address as part of normal web requests.',
        ],
      ],
      ['How long we keep it', ['We keep order records for as long as UAE tax and commercial law requires, and enquiries for as long as needed to answer them and follow up.']],
      [
        'Your rights',
        [`You can ask to see, correct or delete the personal information we hold about you, subject to legal record-keeping duties. Email ${contact.email} and we will respond within 30 days.`],
      ],
      ['Changes', ['If we change this policy we will update the date at the top of this page.']],
    ],
  },
  terms: {
    title: 'Terms and Conditions',
    description: 'The terms that apply when you buy packaging from the Ideal Pack online store.',
    sections: [
      ['About these terms', [`These terms apply to orders placed on this website with Ideal Pack, ${contact.address}. By placing an order you agree to them.`]],
      [
        'Prices and payment',
        [
          `All prices are in UAE dirhams (AED)${vatNote() ? ` and ${vatNote().replace('cludes', 'clude')}` : ''}.`,
          'You can pay by cash on delivery or by bank transfer. For bank transfer we send our bank details when we confirm your order, and we dispatch once payment is received.',
          'If a price on the website is clearly wrong, we will contact you before accepting the order.',
        ],
      ],
      [
        'Orders',
        [
          'Your order is a request to buy. It is accepted when we confirm it by phone, WhatsApp or email.',
          'We may decline or cancel an order, for example if a product is unavailable or the delivery details can’t be confirmed. If you have already paid, we refund you in full.',
        ],
      ],
      [
        'Delivery',
        [
          'We deliver to all 7 emirates. Delivery costs AED 15 on orders under AED 200 and is free on orders of AED 200 or more.',
          'We will agree a delivery time with you when we confirm your order. Please check your order when it arrives.',
        ],
      ],
      ['Returns and refunds', ['Our Return & Refund Policy explains what to do if something is wrong with your order.']],
      ['Product information', ['We describe products and sizes as accurately as we can. Photos are for illustration and colours may vary slightly.']],
      ['Law', ['These terms are governed by the laws of the United Arab Emirates and the Emirate of Sharjah.']],
      ['Contact', [`Questions about these terms: ${contact.email}, ${contact.phone} or WhatsApp ${contact.whatsapp}.`]],
    ],
  },
  'refund-policy': {
    title: 'Return & Refund Policy',
    description: 'What to do if your Ideal Pack order arrives damaged, incomplete or incorrect, and how refunds work.',
    sections: [
      [
        'Damaged, missing or wrong items',
        [
          'Please check your order on delivery. If anything is damaged, missing or not what you ordered, contact us within 48 hours of delivery with your order number and a photo.',
          'We will replace the item or refund it, whichever you prefer.',
        ],
      ],
      [
        'Changing your mind',
        [
          'Unopened items in their original, undamaged packaging can be returned within 7 days of delivery. Contact us first to arrange the return.',
          'For hygiene reasons we cannot accept returns of opened food-contact packaging unless it is faulty.',
          'For change-of-mind returns, the delivery charge is not refunded.',
        ],
      ],
      [
        'Refunds',
        [
          'Approved refunds are made by bank transfer, or as a cash refund for cash-on-delivery orders, within 14 days of us receiving the returned items.',
        ],
      ],
      ['Custom and printed orders', ['Custom-printed packaging and special orders are made to your specification and cannot be returned unless they are faulty.']],
      ['How to contact us', [`WhatsApp ${contact.whatsapp}, call ${contact.phone} or email ${contact.email}.`]],
    ],
  },
};
