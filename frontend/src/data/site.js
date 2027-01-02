// Business details and homepage content. Edit here, not in components.

// The public address of the store, used for canonical links, the sitemap and
// social previews. Change VITE_SITE_URL when the custom domain goes live.
export const SITE_URL = (import.meta.env.VITE_SITE_URL || 'https://idealpackuae.com').replace(/\/$/, '');
export const SITE_NAME = 'Ideal Pack';
export const DEFAULT_DESCRIPTION =
  'Ideal Pack Store: food containers, aluminium foil, black base boxes, paper bags and eco-friendly packaging, delivered across the UAE from Sharjah.';

export const contact = {
  phone: '+971 6 564 2072',
  phoneHref: 'tel:+97165642072',
  whatsapp: '+971 54 991 0027',
  whatsappNumber: '971549910027',
  email: 'Info@idealpackstore.com',
  address: 'Sharjah Industrial Area 12, Sharjah, UAE',
  mapUrl: 'https://www.google.com/maps/search/?api=1&query=Sharjah+Industrial+Area+12+UAE',
  // Opening hours from the admin settings; empty until set there.
  hours: '',
};

// Brand details the admin dashboard can change (Settings); the defaults below are used until it loads.
export const siteInfo = {
  companyName: 'Ideal Pack',
  logoUrl: '',
  // Payment methods offered at checkout (Settings → Store → Payments).
  payments: { cashOnDelivery: true, bankTransfer: true, card: false },
  footerText: 'Food packaging, foil, paper, cleaning and storage supplies for businesses and homes across the UAE, from our base in Sharjah.',
};

export const social = [
  { label: 'Instagram', href: 'https://www.instagram.com/idealpack.uae/' },
  { label: 'Facebook', href: 'https://www.facebook.com/profile.php?id=100092517775347' },
  { label: 'YouTube', href: 'https://www.youtube.com/@idealpack2589' },
];

export const whatsappLink = (message) =>
  `https://wa.me/${contact.whatsappNumber}?text=${encodeURIComponent(message)}`;

// Main navigation bar, after the "All categories" menu.
export const nav = [
  { label: 'Home', to: '/' },
  { label: 'Shop', to: '/shop' },
  { label: 'Offers', to: '/offers' },
  { label: 'New Arrivals', to: '/new-arrivals' },
  { label: 'Wholesale', to: '/wholesale' },
  { label: 'About Us', to: '/about' },
  // Orders and their tracking live in the account (sign-in first when signed out).
  { label: 'Track Order', to: '/account?tab=orders' },
];

export const announcements = [
  'Free UAE delivery on orders over AED 200',
  'Cash on delivery available across all 7 emirates',
  'Buying in bulk? Ask our team for wholesale pricing',
];

// Add product handles to control these homepage sections by hand. Until there
// is real sales data, an empty list shows a selection across key categories.
export const featuredHandles = [];
export const bestSellerHandles = [];

// Replace with real customer quotes and set placeholder to false. Entries
// still marked placeholder show in development only and never in production.
export const testimonials = [
  {
    placeholder: true,
    quote: 'Replace this with a real quote from a restaurant or catering customer.',
    name: 'Customer name',
    role: 'Business, Emirate',
  },
  {
    placeholder: true,
    quote: 'Replace this with a real quote about delivery, quality or service.',
    name: 'Customer name',
    role: 'Business, Emirate',
  },
  {
    placeholder: true,
    quote: 'Replace this with a real quote from a wholesale customer.',
    name: 'Customer name',
    role: 'Business, Emirate',
  },
];
