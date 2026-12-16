import { Breadcrumbs } from '../ui/PageIntro';

/** The slim top of a product listing: where you are, what it is and how many products it has. */
export default function ListingHeader({ title, count, crumbs = [], intro }) {
  return (
    <div className="border-b border-line bg-mist">
      <div className="shell-wide py-4 sm:py-5">
        <Breadcrumbs items={[{ label: 'Home', to: '/' }, ...crumbs, { label: title }]} />
        <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="text-[22px] font-extrabold leading-tight tracking-[-0.02em] sm:text-[28px]">{title}</h1>
          {count != null && <p className="text-[14px] text-ink/70">{count.toLocaleString('en-AE')} {count === 1 ? 'product' : 'products'}</p>}
        </div>
        {intro && <p className="mt-1 max-w-2xl text-[14px] leading-relaxed text-ink/70">{intro}</p>}
      </div>
    </div>
  );
}
