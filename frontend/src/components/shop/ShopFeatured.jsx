import { featuredProducts } from '../../lib/catalog';
import ProductGrid from '../product/ProductGrid';
import SectionHeading from '../ui/SectionHeading';

const PICKS = featuredProducts().slice(0, 4);

// Same single-row layout as the homepage product section: 4 cards on desktop, 3 on tablets, 2 on phones.
export default function ShopFeatured() {
  return (
    <section className="border-t border-navy/10 bg-white py-10 lg:py-12">
      <div className="shell">
        <SectionHeading
          eyebrow="Featured"
          title="Kitchen favourites"
          intro="Containers and trays for everyday service. Add them in one tap, or open Quick view for photos and sizes."
        />
        <ProductGrid products={PICKS} columns="lg:grid-cols-4" mobileLimit={2} tabletLimit={3} />
      </div>
    </section>
  );
}
