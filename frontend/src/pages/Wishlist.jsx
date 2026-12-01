import { Heart } from 'lucide-react';
import ProductGrid from '../components/product/ProductGrid';
import Button from '../components/ui/Button';
import EmptyState from '../components/ui/EmptyState';
import PageIntro from '../components/ui/PageIntro';
import Seo from '../components/ui/Seo';
import { useWishlist } from '../context/cart';
import { getProduct } from '../lib/catalog';

export default function Wishlist() {
  const { wishlist } = useWishlist();
  const items = wishlist.map((item) => getProduct(item.handle)).filter(Boolean);

  return (
    <>
      <Seo title="Your wishlist" noindex />
      <PageIntro title="Your wishlist" intro={items.length ? `${items.length} saved ${items.length === 1 ? 'product' : 'products'}.` : undefined} crumbs={[{ label: 'Wishlist' }]} />
      {items.length ? (
        <div className="shell py-10 lg:py-14">
          <ProductGrid key={items.length} products={items} />
        </div>
      ) : (
        <EmptyState icon={Heart} title="Nothing saved yet" text="Tap the heart on any product to keep it here for your next order.">
          <Button to="/shop">Browse products</Button>
        </EmptyState>
      )}
    </>
  );
}
