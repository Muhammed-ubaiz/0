import { Suspense, useEffect, useRef } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { contact, whatsappLink } from '../../data/site';
import PageSkeleton from '../ui/PageSkeleton';
import WhatsAppIcon from '../ui/WhatsAppIcon';
import AnnouncementBar from './AnnouncementBar';
import CartDrawer from './CartDrawer';
import ErrorBoundary from './ErrorBoundary';
import Footer from './Footer';
import Header from './Header';
import MobileNav from './MobileNav';
import CompareBar from '../product/CompareBar';
import { compareList } from '../../lib/storedList';

export default function StoreLayout() {
  const { pathname } = useLocation();
  const lastPath = useRef(null);

  useEffect(() => {
    const samePage = lastPath.current === pathname;
    lastPath.current = pathname;
    // Changing filters or sorting on a listing keeps your place; a new page starts at the top.
    if (!samePage) window.scrollTo(0, 0);
  }, [pathname]);

  // Product pages have their own sticky "Add to cart" bar, and checkout needs a clear form on phones.
  const ownBottomBar = pathname.startsWith('/product/') || pathname === '/checkout';
  const onCompare = pathname === '/compare';
  // Lift the WhatsApp button above the compare bar while it is showing.
  const comparing = compareList.use().length > 0 && !onCompare;

  return (
    <div className={`flex min-h-screen flex-col ${ownBottomBar ? '' : 'max-lg:pb-16'}`}>
      <a href="#main" className="sr-only z-[70] rounded-md bg-navy px-4 py-3 font-semibold text-white focus:not-sr-only focus:fixed focus:left-3 focus:top-3">
        Skip to content
      </a>
      <AnnouncementBar />
      <Header />
      <main id="main" tabIndex={-1} className="flex-1 outline-none">
        <ErrorBoundary resetKey={pathname}>
          <Suspense fallback={<PageSkeleton />}>
            <Outlet />
          </Suspense>
        </ErrorBoundary>
      </main>
      <Footer />
      <CartDrawer />
      {!ownBottomBar && <MobileNav />}
      {!onCompare && pathname !== '/checkout' && <CompareBar />}
      {/* Shown only while a WhatsApp business number is configured in data/site.js. On phones it fades out
          while it would cover the homepage banner (HeroSlider adds .wa-over-hero to the page). */}
      {contact.whatsappNumber && pathname !== '/checkout' && (
        <a
          href={whatsappLink('Hello Ideal Pack, I have a question about packaging.')}
          target="_blank"
          rel="noreferrer"
          aria-label="Chat with us on WhatsApp"
          className={`fixed right-4 z-30 size-12 items-center justify-center rounded-full bg-whatsapp text-white shadow-[0_10px_28px_-8px_rgb(37_211_102/0.65)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-whatsapp-dark lg:bottom-6 lg:right-6 max-md:[.wa-over-hero_&]:pointer-events-none max-md:[.wa-over-hero_&]:opacity-0 ${
            ownBottomBar ? 'hidden lg:flex' : comparing ? 'bottom-36 flex' : 'bottom-20 flex'
          }`}
        >
          <WhatsAppIcon size={26} />
        </a>
      )}
    </div>
  );
}
