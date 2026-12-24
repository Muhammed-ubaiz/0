import { Link } from 'react-router-dom';
import { ArrowRightLeft, X } from 'lucide-react';
import { getProduct, imageUrl } from '../../lib/catalog';
import { COMPARE_MAX, compareList } from '../../lib/storedList';

/** Floating bar listing the products picked for comparison. */
export default function CompareBar() {
  const handles = compareList.use();
  if (!handles.length) return null;
  const items = handles.map(getProduct).filter(Boolean);

  return (
    <div className="fixed bottom-[76px] left-1/2 z-30 flex w-[calc(100%-1.5rem)] max-w-xl -translate-x-1/2 items-center gap-3 rounded-md border border-line bg-white p-2.5 shadow-panel lg:bottom-5">
      <div className="flex shrink-0 -space-x-2">
        {items.map((product) => (
          <img key={product.handle} src={imageUrl(product.image, 80)} alt="" width="36" height="36" className="size-9 rounded-sm border border-line bg-white object-contain p-0.5" />
        ))}
      </div>
      <p className="min-w-0 flex-1 text-[13px] font-semibold text-navy">
        Compare <span className="font-mono">{items.length}</span>/{COMPARE_MAX}
        <span className="hidden text-ink/65 sm:inline"> · pick up to {COMPARE_MAX}</span>
      </p>
      <Link to="/compare" className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md bg-brand px-3.5 text-[13px] font-bold text-white hover:bg-navy">
        <ArrowRightLeft size={15} aria-hidden="true" /> Compare
      </Link>
      <button type="button" onClick={compareList.clear} aria-label="Clear compare list" className="grid size-9 shrink-0 place-items-center rounded-md text-ink/65 hover:bg-mist hover:text-navy">
        <X size={17} />
      </button>
    </div>
  );
}
