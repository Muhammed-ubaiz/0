import HeroSlider from '../components/home/HeroSlider';
import ProductShelf from '../components/home/ProductShelf';
import PromoBanners from '../components/home/PromoBanners';
import TrustBar from '../components/home/TrustBar';
import WholesaleBand from '../components/home/WholesaleBand';
import Seo from '../components/ui/Seo';
import { bestSellers, featuredProducts, hasBestSellerData, newArrivals, products, specialOffers } from '../lib/catalog';
import { organizationLd } from '../lib/seo';

// Section wording follows the data: "Best sellers" only once real sales data is
// set in data/site.js (bestSellerHandles), and "Special offers" only when a
// product has a genuine compare-at price.
const best = bestSellers();
const offers = specialOffers(4);

export default function Home() {
  return (
    <>
      <Seo jsonLd={organizationLd()} description={`${products.length} food packaging products, from aluminium containers and foil to kraft bowls, paper cups and black base boxes. Delivered across all 7 emirates from Sharjah.`} />
      <HeroSlider />
      <TrustBar />
      <ProductShelf
        id="home-best"
        tabs
        tinted
        eyebrow={hasBestSellerData ? 'Best sellers' : 'Everyday essentials'}
        title={hasBestSellerData ? 'Our best-selling packaging' : 'Everyday essentials for busy kitchens'}
        products={best}
        limit={4}
        compact
        linkTo="/shop"
        linkLabel="Shop all products"
      />
      <PromoBanners />
      <ProductShelf
        id="home-featured"
        eyebrow="Featured products"
        title="Handpicked across our main ranges"
        products={featuredProducts()}
        linkTo="/categories"
        linkLabel="Browse categories"
      />
      <WholesaleBand />
      <ProductShelf
        id="home-new"
        tinted
        eyebrow="New arrivals"
        title="Recently added to the store"
        products={newArrivals(8)}
        badge="New"
        linkTo="/shop?q=wholesale"
        linkLabel="See bulk packs"
      />
      <ProductShelf
        id="home-offers"
        accent
        eyebrow={offers.isValue ? 'Everyday low prices' : 'Special offers'}
        title={offers.isValue ? 'Value picks under AED 10' : 'Products on offer'}
        products={offers.items}
        highlightPrice
        limit={4}
        linkTo={offers.isValue ? '/shop?max=10&sort=price-asc' : '/shop'}
        linkLabel={offers.isValue ? 'Shop under AED 10' : 'See all offers'}
      />
    </>
  );
}
