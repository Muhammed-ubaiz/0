import { useMemo } from 'react';
import CatalogView from '../components/catalog/CatalogView';
import ListingHeader from '../components/catalog/ListingHeader';
import Seo from '../components/ui/Seo';
import { getCollection } from '../lib/collections';
import { breadcrumbLd, itemListLd } from '../lib/seo';

/** A store collection page (wholesale, retail, new arrivals, offers, food packaging). */
export default function Collection({ slug, path }) {
  const collection = getCollection(slug);
  const items = useMemo(() => collection.items(), [collection]);

  return (
    <>
      <Seo
        title={collection.title}
        path={path}
        description={`${collection.intro} ${items.length} products, delivered across all 7 emirates.`}
        jsonLd={[breadcrumbLd([{ label: 'Home', to: '/' }, { label: collection.title, to: path }]), itemListLd(items.slice(0, 24))]}
      />
      <ListingHeader crumbs={[{ label: collection.title }]} eyebrow={collection.eyebrow} title={collection.title} intro={collection.intro} count={items.length} />
      <div className="shell-wide py-6 lg:py-8">
        <CatalogView key={slug} base={items} keepOrder={collection.keepOrder} />
      </div>
    </>
  );
}
