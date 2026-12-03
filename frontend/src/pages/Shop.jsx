import { useSearchParams } from 'react-router-dom';
import CatalogView from '../components/catalog/CatalogView';
import ListingHeader from '../components/catalog/ListingHeader';
import Seo from '../components/ui/Seo';
import { retailProducts } from '../lib/catalog';
import { breadcrumbLd } from '../lib/seo';

export default function Shop() {
  const [params] = useSearchParams();
  const q = params.get('q') ?? '';

  return (
    <>
      <Seo
        title={q ? `Search results for “${q}”` : 'Shop all packaging'}
        path="/shop"
        noindex={Boolean(q)}
        description={`Shop all ${retailProducts.length} packaging products: aluminium containers, foil, black base boxes, kraft bowls, paper cups and more. Filter by price, material and size.`}
        jsonLd={breadcrumbLd([{ label: 'Home', to: '/' }, { label: 'Shop', to: '/shop' }])}
      />
      <ListingHeader
        crumbs={q ? [{ label: 'Shop', to: '/shop' }, { label: 'Search results' }] : [{ label: 'Shop' }]}
        title={q ? `Search results for “${q}”` : 'Shop all packaging'}
        intro={q ? null : 'Food containers, aluminium, kraft, paper, cleaning and hygiene supplies for businesses and homes across the UAE.'}
        showCategories={!q}
      />
      <div className="shell-wide py-6 lg:py-8">
        <CatalogView />
      </div>
    </>
  );
}
