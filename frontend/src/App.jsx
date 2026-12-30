import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import ErrorBoundary from './components/layout/ErrorBoundary';
import RequireAuth from './components/layout/RequireAuth';
import StoreLayout from './components/layout/StoreLayout';
import AlertHost from './components/ui/AlertHost';
import PageSkeleton from './components/ui/PageSkeleton';
import { AuthProvider } from './context/AuthContext';
import { CartProvider } from './context/CartContext';
import CategoryPage from './pages/Category';
import Home from './pages/Home';
import ProductDetails from './pages/ProductDetails';
import Shop from './pages/Shop';
import { PLACEHOLDER_IMAGE } from './lib/catalog';

// A photo that fails to load shows the placeholder instead of a broken image.
document.addEventListener('error', (event) => {
  const img = event.target;
  if (!(img instanceof HTMLImageElement) || img.dataset.fellBack || !new URL(img.currentSrc || img.src, window.location.href).pathname.startsWith('/img/')) return;
  img.dataset.fellBack = 'true';
  img.removeAttribute('srcset');
  img.src = PLACEHOLDER_IMAGE;
}, true);

// Pages people land on from search load with the app; the rest load on first visit.
const About = lazy(() => import('./pages/About'));
const Account = lazy(() => import('./pages/Account'));
const Cart = lazy(() => import('./pages/Cart'));
const CategoriesPage = lazy(() => import('./pages/Categories'));
const Collection = lazy(() => import('./pages/Collection'));
const Compare = lazy(() => import('./pages/Compare'));
const Faq = lazy(() => import('./pages/Faq'));
const Wholesale = lazy(() => import('./pages/Wholesale'));
const Checkout = lazy(() => import('./pages/Checkout'));
const Contact = lazy(() => import('./pages/Contact'));
const Unsubscribe = lazy(() => import('./pages/Unsubscribe'));
const Login = lazy(() => import('./pages/Login'));
const NotFound = lazy(() => import('./pages/NotFound'));
const OrderConfirmation = lazy(() => import('./pages/OrderConfirmation'));
const Policy = lazy(() => import('./pages/Policy'));
const Register = lazy(() => import('./pages/Register'));
const Wishlist = lazy(() => import('./pages/Wishlist'));
const WholesaleDashboard = lazy(() => import('./pages/WholesaleDashboard'));
// Wholesale accounts are separate from customer accounts, with their own sign-in and sign-up.
const WholesaleLogin = lazy(() => import('./pages/wholesale/WholesaleLogin'));
const WholesaleSignup = lazy(() => import('./pages/wholesale/WholesaleSignup'));
// The admin dashboard is its own app with its own layout (no store header or footer).
const AdminApp = lazy(() => import('./admin/AdminApp'));

// Keeps links from the current Shopify-style URLs working. The web host should
// also redirect these with a 301 so search engines update.
function LegacyProduct() {
  const { handle } = useParams();
  return <Navigate to={`/product/${handle}`} replace />;
}

function LegacyCollection() {
  const { handle } = useParams();
  return <Navigate to={handle === 'all' ? '/shop' : `/category/${handle}`} replace />;
}

function Pages() {
  const { pathname } = useLocation();
  return (
    <ErrorBoundary resetKey={pathname}>
      <Suspense fallback={<PageSkeleton />}>
        <Routes>
          <Route element={<StoreLayout />}>
            <Route index element={<Home />} />
            <Route path="shop" element={<Shop />} />
            <Route path="categories" element={<CategoriesPage />} />
            <Route path="category/:handle" element={<CategoryPage />} />
            <Route path="product/:handle" element={<ProductDetails />} />
            <Route path="wholesale" element={<Wholesale />} />
            <Route path="wholesale/dashboard" element={<WholesaleDashboard />} />
            <Route path="retail" element={<Collection key="retail" slug="retail" path="/retail" />} />
            <Route path="new-arrivals" element={<Collection key="new-arrivals" slug="new-arrivals" path="/new-arrivals" />} />
            <Route path="offers" element={<Collection key="offers" slug="offers" path="/offers" />} />
            <Route path="food-packaging" element={<Collection key="food" slug="food" path="/food-packaging" />} />
            <Route path="compare" element={<Compare />} />
            <Route path="faq" element={<Faq />} />
            <Route path="wishlist" element={<Wishlist />} />
            <Route path="cart" element={<Cart />} />
            <Route path="checkout" element={<RequireAuth><Checkout /></RequireAuth>} />
            <Route path="order-confirmation/:orderId" element={<OrderConfirmation />} />
            <Route path="account" element={<Account />} />
            <Route path="about" element={<About />} />
            <Route path="contact" element={<Contact />} />
            <Route path="unsubscribe" element={<Unsubscribe />} />
            <Route path="privacy-policy" element={<Policy key="privacy-policy" slug="privacy-policy" />} />
            <Route path="terms" element={<Policy key="terms" slug="terms" />} />
            <Route path="refund-policy" element={<Policy key="refund-policy" slug="refund-policy" />} />
            <Route path="shipping-returns" element={<Navigate to="/refund-policy" replace />} />

            <Route path="products" element={<Navigate to="/shop" replace />} />
            <Route path="products/:handle" element={<LegacyProduct />} />
            <Route path="collections/:handle" element={<LegacyCollection />} />
            <Route path="about-us" element={<Navigate to="/about" replace />} />
            <Route path="contact-us" element={<Navigate to="/contact" replace />} />
            <Route path="*" element={<NotFound />} />
          </Route>
          {/* Full-screen sign-in and sign-up: no store header, footer or other page content behind them. */}
          <Route path="login" element={<Login />} />
          <Route path="register" element={<Register />} />
          <Route path="wholesale/login" element={<WholesaleLogin />} />
          <Route path="wholesale/signup" element={<WholesaleSignup />} />
          <Route path="wholesale/register" element={<Navigate to="/wholesale/signup" replace />} />
          <Route path="admin/*" element={<AdminApp />} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <AuthProvider>
        <CartProvider>
          <BrowserRouter>
            <AlertHost />
            <Pages />
          </BrowserRouter>
        </CartProvider>
      </AuthProvider>
    </MotionConfig>
  );
}
