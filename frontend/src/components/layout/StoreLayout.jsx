import { Suspense, useEffect, useRef } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { whatsappLink } from '../../data/site';
import WhatsAppIcon from '../ui/WhatsAppIcon';
import AnnouncementBar from './AnnouncementBar';
import CartDrawer from './CartDrawer';
import ErrorBoundary from './ErrorBoundary';
import Footer from './Footer';
import Header from './Header';

export default function StoreLayout() {
  const { pathname, search } = useLocation();
  const lastPath = useRef(null);

  useEffect(() => {
    const samePage = lastPath.current === pathname;
    lastPath.current = pathname;
    // The shop page scrolls itself: filters keep your place, and a search jumps to the results.
    if (pathname === '/shop' && (samePage || search)) return;
    window.scrollTo(0, 0);
  }, [pathname, search]);

  // These pages have their own bottom action bar or need a clear form on phones.
  const hideOnPhones = pathname.startsWith('/product/') || pathname === '/shop' || pathname.startsWith('/category/');
  // Checkout has its own WhatsApp ordering button, and the floating one would cover the order summary.
  const hideEverywhere = pathname === '/checkout';

  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only z-[70] rounded-md bg-navy px-4 py-3 font-semibold text-white focus:not-sr-only focus:fixed focus:left-3 focus:top-3">
        Skip to content
      </a>
      <AnnouncementBar />
      <Header />
      <main id="main" tabIndex={-1} className="flex-1 outline-none">
        <ErrorBoundary resetKey={pathname}>
          <Suspense fallback={<div className="min-h-screen" aria-busy="true" />}>
            <Outlet />
          </Suspense>
        </ErrorBoundary>
      </main>
      <Footer />
      <CartDrawer />
      <a
        href={whatsappLink('Hello Ideal Pack, I have a question about packaging.')}
        target="_blank"
        rel="noreferrer"
        aria-label="Chat with us on WhatsApp"
        className={`fixed bottom-5 right-5 z-30 h-14 items-center gap-2.5 rounded-full bg-whatsapp px-4 text-[15px] font-bold text-white shadow-[0_10px_28px_-8px_rgb(37_211_102/0.65)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-whatsapp-dark sm:pr-5 ${hideEverywhere ? 'hidden' : hideOnPhones ? 'hidden lg:flex' : 'flex'}`}
      >
        <WhatsAppIcon size={26} />
        <span className="hidden sm:inline">WhatsApp</span>
      </a>
    </div>
  );
}
