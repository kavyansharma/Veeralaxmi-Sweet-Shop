import React, { useEffect, useState } from 'react';
import { Menu, X, ShoppingBag, ShoppingCart } from 'lucide-react';
import { siteConfig } from '../config/siteConfig';
import { useCart } from '../context/CartContext';
import { BrandLogo } from './Ornament';

export default function Navbar({
  isSubPage = false,
  activeRoute = 'home',
  onNavigateSection,
  onNavigatePath,
}) {
  const { totalItems } = useCart();
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [activeId, setActiveId] = useState(activeRoute === 'product' ? 'sweets' : 'home');

  useEffect(() => {
    if (activeRoute === 'product') {
      setActiveId('sweets');
    } else if (isSubPage) {
      setActiveId('');
    }
  }, [activeRoute, isSubPage]);

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 24);
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    if (isSubPage) {
      return;
    }

    const sectionIds = siteConfig.navigation.map((item) => item.id);
    let ticking = false;

    const updateActiveSection = () => {
      const scrollOffset = 150;
      let current = sectionIds[0];

      for (const id of sectionIds) {
        const el = document.getElementById(id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top <= scrollOffset) {
          current = id;
        }
      }

      // If near the very bottom of the page, highlight Contact
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 40) {
        current = 'contact';
      }

      setActiveId(current);
      ticking = false;
    };

    const onScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(updateActiveSection);
        ticking = true;
      }
    };

    updateActiveSection();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [isSubPage]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    if (mobileOpen) {
      document.body.style.overflow = 'hidden';
      window.addEventListener('keydown', handleKeyDown);
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [mobileOpen]);

  const handleNavClick = (e, id) => {
    setActiveId(id);
    setMobileOpen(false);
    if (isSubPage && onNavigateSection) {
      e.preventDefault();
      onNavigateSection(id);
    }
  };

  const handleOpenCart = (e) => {
    setMobileOpen(false);
    if (onNavigatePath) {
      e.preventDefault();
      onNavigatePath('/cart');
    }
  };

  return (
    <>
      <header
        className={`sticky top-0 z-50 transition-all duration-300 ${
          scrolled
            ? 'bg-ivory/95 backdrop-blur-md border-b border-gold/30 shadow-heritage'
            : 'bg-ivory/95 border-b border-gold/20'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between gap-2 h-20">
            {/* Brand Logo */}
            <a
              href={isSubPage ? '/#home' : '#home'}
              onClick={(e) => handleNavClick(e, 'home')}
              className="flex items-center gap-2.5 sm:gap-3.5 min-w-0 group focus:outline-none focus-visible:ring-2 focus-visible:ring-gold rounded-sm"
              aria-label="Veeralakshmi Sweet Stall — Home"
            >
              <BrandLogo
                imgClassName="h-9 sm:h-11"
                className="transition-transform duration-300 group-hover:scale-[1.02]"
              />
              <div className="flex flex-col min-w-0">
                <span className="font-display text-sm sm:text-lg font-semibold text-burgundy tracking-tight leading-tight truncate">
                  {siteConfig.brandName}
                </span>
                <span className="text-[8.5px] sm:text-[10px] uppercase tracking-[0.06em] sm:tracking-[0.2em] text-gold-dark font-medium mt-0.5 truncate">
                  {siteConfig.tagline}
                </span>
              </div>
            </a>

            {/* Desktop Navigation */}
            <nav aria-label="Main navigation" className="hidden lg:flex items-center gap-6">
              {siteConfig.navigation.map((item) => {
                const isActive = activeId === item.id;
                return (
                  <a
                    key={item.id}
                    href={isSubPage ? `/${item.href}` : item.href}
                    onClick={(e) => handleNavClick(e, item.id)}
                    className={`relative text-sm font-medium tracking-wide transition-colors duration-200 py-1 ${
                      isActive ? 'text-maroon' : 'text-umber-dark hover:text-maroon'
                    }`}
                    aria-current={isActive ? 'page' : undefined}
                  >
                    {item.label}
                    <span
                      className={`absolute left-0 right-0 -bottom-0.5 h-[1.5px] bg-gold transition-transform duration-300 origin-left ${
                        isActive ? 'scale-x-100' : 'scale-x-0'
                      }`}
                    />
                  </a>
                );
              })}

              <a
                href="/cart"
                onClick={handleOpenCart}
                aria-label={`Shopping cart with ${totalItems} ${totalItems === 1 ? 'item' : 'items'}`}
                className={`relative inline-flex items-center gap-2 px-3.5 py-2.5 border rounded-sm text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-gold ${
                  activeRoute === 'cart' || activeRoute === 'checkout'
                    ? 'bg-ivory-dark text-maroon border-gold'
                    : 'bg-ivory-light hover:bg-ivory-dark text-burgundy border-gold/40 hover:border-gold'
                }`}
              >
                <ShoppingCart className="w-4 h-4 text-maroon" aria-hidden="true" />
                <span>Cart</span>
                <span
                  data-testid="navbar-cart-count"
                  className="inline-flex items-center justify-center min-w-[1.25rem] h-5 px-1 text-[11px] font-semibold bg-maroon text-ivory rounded-sm"
                >
                  {totalItems}
                </span>
              </a>

              <a
                href={isSubPage ? '/#sweets' : '#sweets'}
                onClick={(e) => handleNavClick(e, 'sweets')}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-maroon hover:bg-burgundy text-ivory text-sm font-medium tracking-wide border border-gold/50 rounded-sm transition-all duration-300 shadow-sm hover:shadow-gold focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
              >
                <ShoppingBag className="w-4 h-4 text-gold-pale" aria-hidden="true" />
                <span>Order Now</span>
              </a>
            </nav>

            {/* Mobile Cart + Menu Toggle */}
            <div className="flex items-center gap-2 lg:hidden">
              <a
                href="/cart"
                onClick={handleOpenCart}
                aria-label={`Shopping cart with ${totalItems} ${totalItems === 1 ? 'item' : 'items'}`}
                className="relative inline-flex items-center justify-center p-2.5 text-burgundy hover:text-maroon border border-gold/35 rounded-sm bg-ivory-light focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
              >
                <ShoppingCart className="w-5 h-5" aria-hidden="true" />
                <span className="absolute -top-1.5 -right-1.5 min-w-[1.15rem] h-[1.15rem] px-1 flex items-center justify-center text-[10px] font-semibold bg-maroon text-ivory rounded-sm border border-gold/50">
                  {totalItems}
                </span>
              </a>

              <a
                href={isSubPage ? '/#sweets' : '#sweets'}
                onClick={(e) => handleNavClick(e, 'sweets')}
                className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 bg-maroon text-ivory text-xs font-medium tracking-wide border border-gold/50 rounded-sm"
              >
                Order Now
              </a>
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="p-2.5 text-burgundy hover:text-maroon border border-gold/30 rounded-sm bg-ivory-light focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                aria-label="Open navigation menu"
                aria-expanded={mobileOpen}
                aria-controls="mobile-nav-drawer"
              >
                <Menu className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      <div
        id="mobile-nav-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Mobile navigation"
        className={`fixed inset-0 z-50 lg:hidden transition-opacity duration-300 ${
          mobileOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      >
        {/* Backdrop */}
        <div
          className="absolute inset-0 bg-burgundy-deep/75 backdrop-blur-sm"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />

        {/* Drawer Panel */}
        <div
          className={`absolute top-0 right-0 bottom-0 w-full max-w-[330px] bg-ivory border-l border-gold/40 shadow-2xl flex flex-col transition-transform duration-300 ease-out ${
            mobileOpen ? 'translate-x-0' : 'translate-x-full'
          }`}
        >
          <div className="flex items-start justify-between gap-3 px-5 py-5 border-b border-gold/25 bg-burgundy text-ivory">
            <div className="flex flex-col items-start gap-2 min-w-0">
              <BrandLogo variant="on-dark" imgClassName="h-9" />
              <div className="min-w-0">
                <p className="font-display text-sm font-semibold leading-tight truncate">
                  {siteConfig.brandName}
                </p>
                <p className="text-[9px] tracking-[0.16em] uppercase text-gold-pale mt-0.5">
                  {siteConfig.tagline}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="p-2 shrink-0 text-ivory/80 hover:text-ivory border border-gold/30 rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
              aria-label="Close navigation menu"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>

          <nav className="flex-1 overflow-y-auto px-6 py-8 flex flex-col gap-1" aria-label="Mobile navigation links">
            {siteConfig.navigation.map((item) => {
              const isActive = activeId === item.id;
              return (
                <a
                  key={item.id}
                  href={isSubPage ? `/${item.href}` : item.href}
                  onClick={(e) => handleNavClick(e, item.id)}
                  className={`flex items-center justify-between px-3 py-3.5 rounded-sm font-serif text-xl border-b border-gold/15 transition-colors ${
                    isActive
                      ? 'text-maroon font-semibold bg-ivory-dark/70'
                      : 'text-burgundy hover:text-maroon hover:bg-ivory-dark/40'
                  }`}
                >
                  <span>{item.label}</span>
                  {isActive && <span className="w-1.5 h-1.5 rotate-45 bg-gold" aria-hidden="true" />}
                </a>
              );
            })}

            <a
              href="/cart"
              onClick={handleOpenCart}
              className="mt-2 flex items-center justify-between px-3 py-3.5 rounded-sm font-serif text-xl border-b border-gold/15 text-burgundy hover:text-maroon hover:bg-ivory-dark/40 transition-colors"
            >
              <span className="inline-flex items-center gap-2.5">
                <ShoppingCart className="w-4 h-4 text-maroon" aria-hidden="true" />
                <span>Cart</span>
              </span>
              <span className="px-2 py-0.5 text-xs font-sans font-semibold bg-maroon text-ivory rounded-sm">
                {totalItems}
              </span>
            </a>
          </nav>

          <div className="p-6 border-t border-gold/25 bg-ivory-dark/50">
            <a
              href={isSubPage ? '/#sweets' : '#sweets'}
              onClick={(e) => handleNavClick(e, 'sweets')}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 bg-maroon hover:bg-burgundy text-ivory text-sm font-medium tracking-wide border border-gold/50 rounded-sm transition-colors"
            >
              <ShoppingBag className="w-4 h-4 text-gold-pale" aria-hidden="true" />
              <span>Order Now</span>
            </a>
          </div>
        </div>
      </div>
    </>
  );
}

