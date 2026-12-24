import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import PageIntro from '../components/ui/PageIntro';
import Reveal from '../components/ui/Reveal';
import Seo from '../components/ui/Seo';
import { breadcrumbLd } from '../lib/seo';
import { categoriesBySize, imageUrl } from '../lib/catalog';
import { fitStyle } from '../lib/imageFit';

export default function CategoriesPage() {
  return (
    <>
      <Seo title="All packaging categories" description={`Browse all ${categoriesBySize.length} packaging ranges: aluminium, black base, kraft, clear containers, paper products, cups, cleaning tools and more.`} jsonLd={breadcrumbLd([{ label: 'Home', to: '/' }, { label: 'Categories', to: '/categories' }])} />
      <PageIntro title="All categories" intro="Choose a range to see every size and pack available." crumbs={[{ label: 'Categories' }]} />
      <div className="shell grid grid-cols-2 gap-2 py-6 min-[360px]:gap-3 sm:grid-cols-3 sm:gap-4 sm:py-10 lg:grid-cols-4 lg:py-14">
        {categoriesBySize.map((category, index) => (
          <Reveal key={category.handle} delay={Math.min(index, 5) * 0.04}>
            <Link to={`/category/${category.handle}`} className="group flex h-full flex-col rounded-[16px] bg-white p-2 ring-1 ring-line transition-shadow duration-200 hover:shadow-[0_12px_28px_-16px_rgb(0_35_77/0.35)] sm:p-2.5">
              <div className="relative aspect-[4/3] overflow-hidden rounded-[12px] bg-white p-[4%]">
                <div style={fitStyle(category.image)} className="size-full [transform:var(--fit,none)]">
                  <img src={imageUrl(category.image, 360)} alt="" loading="lazy" className="size-full object-contain photo-clean transition-transform duration-500 group-hover:scale-105" />
                </div>
              </div>
              <div className="flex flex-1 flex-col px-1 pb-1 pt-2.5 sm:px-1.5">
                <h2 className="text-[14px] font-extrabold leading-tight tracking-[-0.01em] text-navy min-[360px]:text-[15px] sm:text-[17px]">{category.name}</h2>
                <p className="mt-1 text-[11.5px] text-ink/60 sm:text-[12.5px]">{category.retail_count} products</p>
                <p className="mt-2 line-clamp-2 text-[13px] leading-relaxed text-ink/70 max-sm:hidden">{category.description}</p>
                <span className="mt-auto inline-flex items-center gap-1 pt-2.5 text-[12px] font-bold text-brand group-hover:text-navy sm:text-[13px]">
                  Browse <ArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </span>
              </div>
            </Link>
          </Reveal>
        ))}
      </div>
    </>
  );
}
