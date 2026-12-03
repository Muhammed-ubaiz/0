import { useMemo } from 'react';
import CatalogView from '../components/catalog/CatalogView';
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
      {/* No visible page header, on request; the title stays for screen readers and search engines. */}
      <h1 className="sr-only">{collection.title}</h1>
      <div className="shell-wide py-6 lg:py-8">
        <CatalogView key={slug} base={items} keepOrder={collection.keepOrder} />
      </div>
    </>
  );
}
