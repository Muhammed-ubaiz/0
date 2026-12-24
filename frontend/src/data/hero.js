import { runtime } from './runtime';

// The two homepage hero slides. Headings and buttons are real HTML; the photos are
// generated banner images (no text inside them) in frontend/public/hero/:
//   <name>-1920.webp  1920 × 800  desktop
//   <name>-1280.webp  1280 × 533  laptops and tablets
//   <name>-mobile.webp 768 × 1000 phones (products in the lower half, space for text above)
//   <name>-top.webp     800 × ~450 the product arrangement alone, for the photo at the top of the phone banner
// To replace a photo, overwrite those three files with the same names and sizes.

// Homepage slides are retail only; the wholesale page has its own slides (wholesaleSlides below).
export const heroSlides = [
  {
    id: 'everyday',
    theme: 'light',
    eyebrow: 'Everyday packaging essentials',
    title: 'Packaging That Elevates Your Business',
    text: 'Discover premium packaging solutions for every business, every occasion, and every need.',
    primary: { label: 'Shop Now', to: '/shop' },
    // Phones: the product photo on top, these words and the button underneath on a curved blue panel.
    mobile: {
      eyebrow: 'The smart packaging choice',
      title: 'Your Business. Our Packaging.',
      text: 'Everything you need to pack, protect and deliver.',
      primary: { label: 'Shop Collection', to: '/shop' },
      top: '/hero/retail-top.webp',
    },
    image: {
      name: 'retail',
      alt: 'Paper cups, takeaway food boxes, shopping bags, tissue boxes and disposable food containers on a light blue background',
      // Where the photo is anchored when the screen crops it.
      position: '75% 50%',
      mobilePosition: '50% 100%',
    },
  },
  {
    id: 'food',
    theme: 'dark',
    eyebrow: 'Food packaging collection',
    title: 'Fresh Ideas. Better Packaging.',
    text: 'Explore our range of practical and reliable food packaging solutions.',
    primary: { label: 'Explore Collection', to: '/food-packaging' },
    mobile: {
      top: '/hero/wholesale-top.webp',
    },
    image: {
      // Shared with the wholesale page banner until a dedicated food-packaging photo is added.
      name: 'wholesale',
      alt: 'Paper cups, kraft food boxes, aluminium and takeaway containers and paper bags on a deep blue background',
      position: '75% 50%',
      mobilePosition: '50% 100%',
    },
  },
];

// The wholesale page banner, kept apart from the homepage slides. The second slide is filled with real
// wholesale products on the page (pages/Wholesale.jsx), so no retail banner or offer ever shows there.
export const wholesaleSlides = [
  {
    id: 'wholesale',
    theme: 'dark',
    eyebrow: 'For restaurants, cafés and businesses',
    title: 'Wholesale Packaging Solutions',
    text: 'Premium packaging products at competitive bulk prices.',
    primary: { label: 'Shop Wholesale', to: '/wholesale#wholesale-catalogue' },
    mobile: { top: '/hero/wholesale-top.webp' },
    image: {
      name: 'wholesale',
      alt: 'Paper cups, kraft food boxes, aluminium and takeaway containers and paper bags on a deep blue background',
      position: '75% 50%',
      mobilePosition: '50% 100%',
    },
  },
  {
    id: 'bulk',
    type: 'picks',
    tone: 'sky',
    eyebrow: 'Bulk packs',
    title: 'Buy More. Save More.',
    text: 'Bulk packaging solutions for restaurants, cafés, and businesses.',
    primary: { label: 'Explore Wholesale', to: '/wholesale#wholesale-catalogue' },
  },
];

/** Image URLs for a slide: phone, laptop/tablet and large desktop. */
export const heroImage = (name) => ({
  mobile: `/hero/${name}-mobile.webp`,
  medium: `/hero/${name}-1280.webp`,
  large: `/hero/${name}-1920.webp`,
});

/**
 * The homepage slides: the admin dashboard's active homepage banners (at most two) when
 * there are any, otherwise the built-in slides above. Wholesale banners are never included.
 */
export function homeSlides() {
  const banners = runtime()?.banners?.home ?? [];
  if (!banners.length) return heroSlides;
  return banners.map(bannerSlide);
}

/** The wholesale page banner from the dashboard, or null for the built-in one. */
export const wholesaleBanner = () => {
  const banner = runtime()?.banners?.wholesale?.[0];
  return banner ? bannerSlide(banner) : null;
};

function bannerSlide(banner) {
  return {
    id: banner.id,
    theme: banner.theme === 'light' ? 'light' : 'dark',
    eyebrow: banner.eyebrow ?? '',
    title: banner.heading,
    text: banner.subheading ?? '',
    primary: banner.buttonText && banner.buttonLink ? { label: banner.buttonText, to: banner.buttonLink } : null,
    image: {
      urls: { mobile: banner.mobileImage || banner.desktopImage, medium: banner.desktopImage, large: banner.desktopImage },
      alt: '',
      position: '70% 50%',
      mobilePosition: '50% 50%',
    },
  };
}
