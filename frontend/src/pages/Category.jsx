import { useNavigate, useParams } from 'react-router-dom';
import { PackageSearch } from 'lucide-react';
import CatalogView from '../components/catalog/CatalogView';
import ListingHeader from '../components/catalog/ListingHeader';
import Button from '../components/ui/Button';
import EmptyState from '../components/ui/EmptyState';
import Seo from '../components/ui/Seo';
import { formatAED, getCategory, imageUrl, inCategory } from '../lib/catalog';
import { FREE_DELIVERY_FROM } from '../lib/pricing';
import { breadcrumbLd, itemListLd } from '../lib/seo';
import { startingPrice } from '../lib/wholesale';

export default function CategoryPage() {
  const { handle } = useParams();
  const navigate = useNavigate();
  const category = getCategory(handle);

  if (!category) {
    return (
      <>
        <Seo title="Category not found" noindex />
        <EmptyState heading="h1" icon={PackageSearch} title="Category not found" text="This category may have moved. Browse the full range instead.">
          <Button to="/categories">All categories</Button>
        </EmptyState>
      </>
    );
  }

  const parent = category.parent ? getCategory(category.parent) : null;
  const items = inCategory(handle);
  const lowest = Math.min(...items.map(startingPrice).filter((price) => price !== null));

  return (
    <>
      <Seo
        title={`${category.name} | Wholesale & retail packaging`}
        path={`/category/${handle}`}
        description={`Shop ${items.length} ${category.name.toLowerCase()}${items.length ? ` from ${formatAED(lowest)}` : ''}. Delivery across all 7 emirates. Free delivery on orders over AED ${FREE_DELIVERY_FROM}.`}
        image={imageUrl(category.image, 1200)}
        jsonLd={[
          breadcrumbLd([{ label: 'Home', to: '/' }, { label: 'Categories', to: '/categories' }, { label: category.name, to: `/category/${handle}` }]),
          itemListLd(items.slice(0, 24)),
        ]}
      />
      <ListingHeader title={category.name} count={items.length} crumbs={[{ label: 'Categories', to: '/categories' }, ...(parent ? [{ label: parent.name, to: `/category/${parent.handle}` }] : [])]} />
      <div className="shell-wide py-6 lg:py-8">
        <CatalogView key={handle} lockedCategory={handle} onNavigateCategory={(next) => navigate(next ? `/category/${next}` : '/shop')} />
      </div>
    </>
  );
}
