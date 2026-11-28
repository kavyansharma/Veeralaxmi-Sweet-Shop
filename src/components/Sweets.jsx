import React, { useEffect, useState } from 'react';
import { AlertCircle, MessageCircle, RefreshCw, Sparkles } from 'lucide-react';
import { useCatalog } from '../context/CatalogContext';
import { buildGeneralWhatsAppUrl } from '../config/siteConfig';
import SweetCard from './SweetCard';
import Reveal from './Reveal';
import { SectionDivider } from './Ornament';

export default function Sweets({ onSelectProduct }) {
  const {
    categories,
    products,
    storeSettings,
    hasProvisionalTestPrices,
    loading,
    error,
    refetch,
  } = useCatalog();
  const [selectedCategoryId, setSelectedCategoryId] = useState('all');
  const generalWhatsAppUrl = buildGeneralWhatsAppUrl(storeSettings?.whatsapp_number);

  useEffect(() => {
    if (
      selectedCategoryId !== 'all' &&
      !categories.some((cat) => cat.id === selectedCategoryId)
    ) {
      setSelectedCategoryId('all');
    }
  }, [categories, selectedCategoryId]);

  const filteredProducts =
    selectedCategoryId === 'all'
      ? products
      : products.filter((item) => item.categoryId === selectedCategoryId);

  return (
    <section
      id="sweets"
      className="py-20 sm:py-28 bg-ivory-light border-b border-gold/20"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <Reveal className="text-center max-w-2xl mx-auto">
          <p className="text-xs uppercase tracking-[0.26em] text-gold-dark font-semibold mb-3">
            Our Collection
          </p>
          <h2 className="font-display text-3xl sm:text-4xl lg:text-[2.75rem] font-semibold text-burgundy leading-tight">
            A Taste of Tradition
          </h2>
          <SectionDivider className="my-5" />
          <p className="text-base sm:text-lg text-umber leading-relaxed">
            Discover the timeless flavours of our traditional sweet collection.
          </p>
        </Reveal>

        {/* Category Filter Tabs (only shown when categories or products exist) */}
        {!loading && !error && (categories.length > 0 || products.length > 0) && (
          <div
            role="tablist"
            aria-label="Filter sweets and savouries"
            className="mt-10 mb-10 flex flex-wrap items-center justify-center gap-2 sm:gap-3"
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedCategoryId === 'all'}
              onClick={() => setSelectedCategoryId('all')}
              className={`px-4 sm:px-5 py-2 text-xs sm:text-sm font-medium tracking-wide border transition-all duration-200 rounded-[2px] focus:outline-none focus-visible:ring-2 focus-visible:ring-gold ${
                selectedCategoryId === 'all'
                  ? 'bg-maroon text-ivory border-gold/60 shadow-sm'
                  : 'bg-ivory text-umber-dark border-gold/30 hover:border-gold hover:text-maroon'
              }`}
            >
              All{' '}
              <span
                className={
                  selectedCategoryId === 'all' ? 'text-gold-pale' : 'text-umber-light'
                }
              >
                ({products.length})
              </span>
            </button>

            {categories.map((category) => {
              const active = selectedCategoryId === category.id;
              const count = products.filter((p) => p.categoryId === category.id).length;

              return (
                <button
                  key={category.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedCategoryId(category.id)}
                  className={`px-4 sm:px-5 py-2 text-xs sm:text-sm font-medium tracking-wide border transition-all duration-200 rounded-[2px] focus:outline-none focus-visible:ring-2 focus-visible:ring-gold ${
                    active
                      ? 'bg-maroon text-ivory border-gold/60 shadow-sm'
                      : 'bg-ivory text-umber-dark border-gold/30 hover:border-gold hover:text-maroon'
                  }`}
                >
                  {category.name}{' '}
                  <span className={active ? 'text-gold-pale' : 'text-umber-light'}>
                    ({count})
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Loading State */}
        {loading && (
          <div
            role="status"
            aria-live="polite"
            aria-label="Loading sweet collection"
            className="mt-12"
          >
            <div className="grid grid-cols-1 min-[380px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3.5 sm:gap-6 lg:gap-7">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div
                  key={idx}
                  className="bg-white border border-gold/25 rounded-[2px] overflow-hidden animate-pulse"
                >
                  <div className="aspect-[4/3] bg-ivory-dark" />
                  <div className="p-4 sm:p-5 space-y-3">
                    <div className="h-5 w-2/3 bg-ivory-dark rounded-sm" />
                    <div className="space-y-1.5">
                      <div className="h-3 w-full bg-ivory-dark/80 rounded-sm" />
                      <div className="h-3 w-4/5 bg-ivory-dark/80 rounded-sm" />
                    </div>
                    <div className="pt-3 border-t border-gold/15 space-y-3">
                      <div className="flex justify-between">
                        <div className="h-5 w-16 bg-ivory-dark rounded-sm" />
                        <div className="h-3 w-12 bg-ivory-dark/80 rounded-sm" />
                      </div>
                      <div className="h-9 w-full bg-ivory-dark rounded-[2px]" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-6 text-center text-xs uppercase tracking-[0.2em] text-umber-light">
              Loading freshly prepared collection…
            </p>
          </div>
        )}

        {/* Error State */}
        {!loading && error && (
          <div
            role="alert"
            className="mt-12 max-w-xl mx-auto bg-white border border-gold/40 shadow-heritage p-8 sm:p-10 text-center gold-double-frame"
          >
            <div className="w-12 h-12 mx-auto flex items-center justify-center border border-gold/45 bg-ivory text-maroon mb-4">
              <AlertCircle className="w-5 h-5" aria-hidden="true" />
            </div>
            <h3 className="font-display text-2xl font-semibold text-burgundy">
              Unable to Load Collection
            </h3>
            <p className="mt-2 text-sm text-umber leading-relaxed">{error}</p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={refetch}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-maroon hover:bg-burgundy text-ivory text-sm font-medium border border-gold/50 rounded-[2px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
              >
                <RefreshCw className="w-4 h-4 text-gold-pale" aria-hidden="true" />
                <span>Try Again</span>
              </button>
              {generalWhatsAppUrl ? (
                <a
                  href={generalWhatsAppUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-ivory hover:bg-ivory-dark text-burgundy text-sm font-medium border border-gold/45 rounded-[2px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                >
                  <MessageCircle className="w-4 h-4 text-maroon" aria-hidden="true" />
                  <span>Enquire on WhatsApp</span>
                </a>
              ) : (
                <button
                  type="button"
                  disabled
                  title="WhatsApp enquiry will be enabled once the store WhatsApp number is configured."
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-ivory/70 text-umber-light text-sm font-medium border border-gold/25 rounded-[2px] cursor-not-allowed"
                >
                  <MessageCircle className="w-4 h-4 text-umber-light" aria-hidden="true" />
                  <span>WhatsApp Unavailable</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Empty State (no products in Supabase yet, or none in selected category) */}
        {!loading && !error && filteredProducts.length === 0 && (
          <div className="mt-12 max-w-xl mx-auto bg-white border border-gold/35 shadow-heritage p-8 sm:p-12 text-center gold-double-frame">
            <div className="w-12 h-12 mx-auto flex items-center justify-center border border-gold/45 bg-ivory text-maroon mb-4">
              <Sparkles className="w-5 h-5" aria-hidden="true" />
            </div>
            <h3 className="font-display text-2xl font-semibold text-burgundy">
              {products.length === 0
                ? 'Our Online Sweet Menu Is Being Prepared'
                : 'No Available Sweets in This Category'}
            </h3>
            <p className="mt-3 text-sm sm:text-base text-umber leading-relaxed">
              {products.length === 0
                ? 'Fresh traditional sweets and savouries will appear here as soon as our catalogue is published. In the meantime, you can enquire directly via WhatsApp.'
                : 'There are currently no available items listed under this category. View all categories or message us for custom orders.'}
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              {selectedCategoryId !== 'all' && products.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedCategoryId('all')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-ivory hover:bg-ivory-dark text-burgundy text-sm font-medium border border-gold/45 rounded-[2px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                >
                  <span>View All Sweets</span>
                </button>
              )}
              {generalWhatsAppUrl ? (
                <a
                  href={generalWhatsAppUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-6 py-2.5 bg-maroon hover:bg-burgundy text-ivory text-sm font-medium border border-gold/50 rounded-[2px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                >
                  <MessageCircle className="w-4 h-4 text-gold-pale" aria-hidden="true" />
                  <span>Enquire on WhatsApp</span>
                </a>
              ) : (
                <button
                  type="button"
                  disabled
                  title="WhatsApp enquiry will be enabled once the store WhatsApp number is configured."
                  className="inline-flex items-center gap-2 px-6 py-2.5 bg-ivory-dark text-umber-light text-sm font-medium border border-gold/25 rounded-[2px] cursor-not-allowed"
                >
                  <MessageCircle className="w-4 h-4 text-umber-light" aria-hidden="true" />
                  <span>WhatsApp Unavailable</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Responsive Product Grid: 4 col xl, 3 col md, 2 col mobile, 1 col very narrow */}
        {!loading && !error && filteredProducts.length > 0 && (
          <>
            {hasProvisionalTestPrices && (
              <div
                role="status"
                data-testid="test-prices-banner"
                className="mb-8 max-w-3xl mx-auto px-4 py-3 bg-ivory border border-maroon/40 text-center shadow-sm"
              >
                <p className="text-xs sm:text-sm font-semibold uppercase tracking-[0.16em] text-maroon">
                  TEST PRICES — NOT FINAL
                </p>
                <p className="mt-1 text-xs sm:text-sm text-umber">
                  Provisional test pack sizes and prices are currently displayed for cart and
                  storefront testing. Live order submission remains locked until final shop prices
                  are approved by Veeralakshmi Sweet Stall.
                </p>
              </div>
            )}

            <div className="grid grid-cols-1 min-[380px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3.5 sm:gap-6 lg:gap-7">
              {filteredProducts.map((product, index) => (
                <Reveal key={product.id} delay={(index % 4) * 60} className="h-full">
                  <SweetCard product={product} onSelectProduct={onSelectProduct} />
                </Reveal>
              ))}
            </div>

            <p className="mt-10 text-center text-xs text-umber-light tracking-wide">
              All sweets and savouries are freshly prepared in traditional batches. Click any sweet
              to explore available weights, ingredients, and pricing.
            </p>
          </>
        )}
      </div>
    </section>
  );
}
