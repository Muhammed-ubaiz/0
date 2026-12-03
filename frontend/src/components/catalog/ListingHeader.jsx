import { Link } from 'react-router-dom';
import { categoriesBySize, imageUrl } from '../../lib/catalog';
import { Breadcrumbs } from '../ui/PageIntro';

/** Title band for every product listing: breadcrumbs, title, description and count. */
export default function ListingHeader({ crumbs, title, eyebrow, intro, count, image, activeCategory, showCategories = false }) {
  return (
    <div className="border-b border-line bg-mist">
      <div className="shell-wide py-5 lg:py-7">
        <Breadcrumbs items={[{ label: 'Home', to: '/' }, ...crumbs]} />
        <div className="mt-3 flex items-center gap-4 lg:gap-5">
          {image && (
            <span className="hidden size-20 shrink-0 place-items-center overflow-hidden rounded-md border border-line bg-white p-2 sm:grid lg:size-24">
              <img src={imageUrl(image, 200)} alt="" width="96" height="96" className="size-full object-contain photo-clean" />
            </span>
          )}
          <div className="min-w-0">
            {eyebrow && <p className="text-[12px] font-bold uppercase tracking-[0.12em] text-blue">{eyebrow}</p>}
            <h1 className="text-[26px] font-extrabold leading-tight tracking-[-0.025em] sm:text-[34px]">{title}</h1>
            {intro && <p className="mt-1.5 max-w-3xl text-[14.5px] leading-relaxed text-ink/70">{intro}</p>}
            {count != null && <p className="mt-1.5 text-[13px] font-semibold text-ink/60">{count} {count === 1 ? 'product' : 'products'}</p>}
          </div>
        </div>
        {showCategories && (
          <nav aria-label="Categories" className="no-scrollbar -mx-1 mt-5 flex gap-2 overflow-x-auto px-1">
            {categoriesBySize.map((category) => (
              <Link
                key={category.handle}
                to={`/category/${category.handle}`}
                aria-current={category.handle === activeCategory ? 'page' : undefined}
                className={`flex h-10 shrink-0 items-center gap-2 rounded-md border pl-1.5 pr-3 text-[13px] font-semibold transition-colors ${
                  category.handle === activeCategory ? 'border-brand bg-brand text-white' : 'border-line bg-white text-navy hover:border-brand/50'
                }`}
              >
                <img src={imageUrl(category.image, 64)} alt="" width="28" height="28" loading="lazy" className="size-7 rounded-sm bg-white object-contain" />
                {category.name}
              </Link>
            ))}
          </nav>
        )}
      </div>
    </div>
  );
}
