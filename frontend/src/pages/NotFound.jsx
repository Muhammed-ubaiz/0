import { Link } from 'react-router-dom';
import { PackageX } from 'lucide-react';
import SearchBox from '../components/layout/SearchBox';
import Button from '../components/ui/Button';
import Seo from '../components/ui/Seo';
import { categoriesBySize, imageUrl } from '../lib/catalog';

export default function NotFound() {
  return (
    <>
      <Seo title="Page not found" noindex />
      <div className="shell py-14 text-center lg:py-20">
        <span className="mx-auto grid size-16 place-items-center rounded-full bg-sky text-brand">
          <PackageX size={30} aria-hidden="true" />
        </span>
        <h1 className="mt-5 text-[28px] font-extrabold sm:text-[36px]">Page not found</h1>
        <p className="mx-auto mt-2 max-w-md text-[15px] text-ink/70">The page you’re looking for has moved or no longer exists. Try a search, or pick a category.</p>
        <SearchBox className="mx-auto mt-6 max-w-lg text-left" />
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <Button to="/">Back to home</Button>
          <Button to="/shop" variant="outline">Shop all products</Button>
        </div>
        <ul className="mx-auto mt-12 grid max-w-4xl grid-cols-3 gap-3 sm:grid-cols-6">
          {categoriesBySize.slice(0, 6).map((category) => (
            <li key={category.handle}>
              <Link to={`/category/${category.handle}`} className="group block rounded-md border border-line p-3 hover:border-blue/40">
                <img src={imageUrl(category.image, 160)} alt="" width="80" height="80" loading="lazy" className="mx-auto size-16 object-contain photo-clean" />
                <span className="mt-2 block text-[12.5px] font-semibold leading-snug text-navy group-hover:text-blue">{category.name}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
