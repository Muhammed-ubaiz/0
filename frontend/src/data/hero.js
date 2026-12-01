// The two homepage hero slides. Headings and buttons are real HTML; the photos are
// generated banner images (no text inside them) in frontend/public/hero/:
//   <name>-1920.webp  1920 × 800  desktop
//   <name>-1280.webp  1280 × 533  laptops and tablets
//   <name>-mobile.webp 768 × 1000 phones (products in the lower half, space for text above)
// To replace a photo, overwrite those three files with the same names and sizes.

export const heroSlides = [
  {
    id: 'wholesale',
    theme: 'dark',
    eyebrow: 'Wholesale and bulk supply',
    title: 'Wholesale Packaging Solutions',
    text: 'Premium packaging products in bulk at competitive prices. Built for businesses that demand quality.',
    primary: { label: 'Shop Wholesale', to: '/shop?q=wholesale' },
    secondary: { label: 'Explore Products', to: '/shop' },
    image: {
      name: 'wholesale',
      alt: 'Stacked cardboard cartons, paper cups, kraft food boxes, aluminium and takeaway containers and paper bags on a deep blue background',
      // Where the photo is anchored when the screen crops it.
      position: '75% 50%',
      mobilePosition: '50% 100%',
    },
  },
  {
    id: 'retail',
    theme: 'light',
    eyebrow: 'Retail and everyday packaging',
    title: 'Everyday Packaging, Exceptional Quality',
    text: 'Discover premium packaging essentials for your home, business and everyday needs.',
    primary: { label: 'Shop Retail', to: '/shop' },
    secondary: { label: 'View Collections', to: '/categories' },
    image: {
      name: 'retail',
      alt: 'Paper cups, takeaway food boxes, shopping bags, tissue boxes and disposable food containers on a light blue background',
      position: '75% 50%',
      mobilePosition: '50% 100%',
    },
  },
];

/** Image URLs for a slide: phone, laptop/tablet and large desktop. */
export const heroImage = (name) => ({
  mobile: `/hero/${name}-mobile.webp`,
  medium: `/hero/${name}-1280.webp`,
  large: `/hero/${name}-1920.webp`,
});
