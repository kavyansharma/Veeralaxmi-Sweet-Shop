import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { CatalogProvider } from './context/CatalogContext';
import { CartProvider } from './context/CartContext';
import Navbar from './components/Navbar';
import Hero from './components/Hero';
import Heritage from './components/Heritage';
import Sweets from './components/Sweets';
import Specials from './components/Specials';
import WhyChooseUs from './components/WhyChooseUs';
import Gallery from './components/Gallery';
import Testimonials from './components/Testimonials';
import Contact from './components/Contact';
import Footer from './components/Footer';
import ProductDetails from './components/ProductDetails';
import CartPage from './components/CartPage';
import CheckoutPage from './components/CheckoutPage';
import OrderConfirmationPage from './components/OrderConfirmationPage';

const AdminApp = lazy(() => import('./admin/AdminApp'));

const LAST_ORDER_STORAGE_KEY = 'vlss_last_order_confirmation_v1';

function parseRoute(pathname) {
  if (/^\/admin(?:\/.*)?$/.test(pathname)) return { name: 'admin', pathname };
  if (/^\/cart\/?$/.test(pathname)) return { name: 'cart' };
  if (/^\/checkout\/?$/.test(pathname)) return { name: 'checkout' };
  if (/^\/order-confirmation\/?$/.test(pathname)) return { name: 'order-confirmation' };

  const productMatch = pathname.match(/^\/products\/([^/]+)\/?$/);
  if (productMatch) {
    let slug = productMatch[1];
    try {
      slug = decodeURIComponent(slug);
    } catch {
      // keep raw slug if malformed encoding
    }
    return { name: 'product', slug };
  }

  return { name: 'home' };
}

function loadStoredOrderConfirmation() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(LAST_ORDER_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export default function App() {
  const [route, setRoute] = useState(() =>
    typeof window !== 'undefined' ? parseRoute(window.location.pathname) : { name: 'home' }
  );
  const [confirmedOrder, setConfirmedOrder] = useState(loadStoredOrderConfirmation);

  useEffect(() => {
    const handlePopState = () => {
      setRoute(parseRoute(window.location.pathname));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigatePath = useCallback((pathname) => {
    if (window.location.pathname !== pathname) {
      window.history.pushState({}, '', pathname);
    }
    setRoute(parseRoute(pathname));
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  const handleSelectProduct = useCallback(
    (slug) => {
      navigatePath(`/products/${encodeURIComponent(slug)}`);
    },
    [navigatePath]
  );

  const handleNavigateSection = useCallback((sectionId = 'home') => {
    const hash = sectionId && sectionId !== 'home' ? `/#${sectionId}` : '/';
    if (
      window.location.pathname !== '/' ||
      window.location.hash !== (sectionId !== 'home' ? `#${sectionId}` : '')
    ) {
      window.history.pushState({}, '', hash);
    }
    setRoute({ name: 'home' });

    window.requestAnimationFrame(() => {
      if (sectionId && sectionId !== 'home') {
        const el = document.getElementById(sectionId);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth' });
          return;
        }
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }, []);

  const handleOrderConfirmed = useCallback((orderData) => {
    setConfirmedOrder(orderData);
    try {
      window.sessionStorage.setItem(LAST_ORDER_STORAGE_KEY, JSON.stringify(orderData));
    } catch {
      // Ignore sessionStorage errors in private mode
    }
    if (window.location.pathname !== '/order-confirmation') {
      window.history.pushState({}, '', '/order-confirmation');
    }
    setRoute({ name: 'order-confirmation' });
  }, []);

  const isSubPage = route.name !== 'home';

  if (route.name === 'admin') {
    return (
      <Suspense
        fallback={
          <div className="min-h-screen heritage-pattern-ivory flex items-center justify-center text-sm text-umber">
            Loading Admin Console…
          </div>
        }
      >
        <AdminApp pathname={route.pathname} onNavigatePath={navigatePath} />
      </Suspense>
    );
  }

  return (
    <CatalogProvider>
      <CartProvider>
        <div className="min-h-screen flex flex-col bg-ivory text-burgundy">
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:px-4 focus:py-2 focus:bg-maroon focus:text-ivory focus:border focus:border-gold"
          >
            Skip to main content
          </a>

          <Navbar
            isSubPage={isSubPage}
            activeRoute={route.name}
            onNavigateSection={handleNavigateSection}
            onNavigatePath={navigatePath}
          />

          <main id="main-content" className="flex-1">
            {route.name === 'product' && (
              <ProductDetails
                slug={route.slug}
                onNavigateHome={handleNavigateSection}
                onSelectProduct={handleSelectProduct}
                onNavigatePath={navigatePath}
              />
            )}

            {route.name === 'cart' && (
              <CartPage
                onNavigateHome={handleNavigateSection}
                onNavigatePath={navigatePath}
                onSelectProduct={handleSelectProduct}
              />
            )}

            {route.name === 'checkout' && (
              <CheckoutPage
                onNavigateHome={handleNavigateSection}
                onNavigatePath={navigatePath}
                onOrderConfirmed={handleOrderConfirmed}
              />
            )}

            {route.name === 'order-confirmation' && (
              <OrderConfirmationPage
                order={confirmedOrder}
                onNavigateHome={handleNavigateSection}
              />
            )}

            {route.name === 'home' && (
              <>
                <Hero />
                <Heritage />
                <Sweets onSelectProduct={handleSelectProduct} />
                <Specials />
                <WhyChooseUs />
                <Gallery />
                <Testimonials />
                <Contact />
              </>
            )}
          </main>

          <Footer
            isProductDetail={isSubPage}
            onNavigateSection={handleNavigateSection}
          />
        </div>
      </CartProvider>
    </CatalogProvider>
  );
}
