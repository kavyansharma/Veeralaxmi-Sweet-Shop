import React from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Minus,
  Plus,
  RefreshCw,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { useCart } from '../context/CartContext';
import { DELIVERY_POLICY, getFreeDeliveryStatus } from '../config/siteConfig';
import { formatPricePaise, formatWeightGrams } from '../lib/catalogService';
import { CornerFlourish, SectionDivider } from './Ornament';
import DeliveryPolicyCard from './DeliveryPolicyCard';
import ProductImagePlaceholder from './ProductImagePlaceholder';

export default function CartPage({ onNavigateHome, onNavigatePath, onSelectProduct }) {
  const [failedThumbIds, setFailedThumbIds] = React.useState({});
  const {
    items,
    totalItems,
    subtotalPaise,
    hasUnavailableItems,
    hasUnverifiedItems,
    hasProvisionalTestItems,
    catalogLoading,
    catalogError,
    refetchCatalog,
    updateQuantity,
    removeItem,
    clearCart,
  } = useCart();

  const checkoutBlocked =
    catalogLoading || Boolean(catalogError) || hasUnavailableItems || hasUnverifiedItems;

  const formattedSubtotal = formatPricePaise(subtotalPaise) || '₹0';
  const freeDelivery = getFreeDeliveryStatus(subtotalPaise, DELIVERY_POLICY.freeDeliveryAbovePaise);

  return (
    <section className="py-12 sm:py-16 lg:py-20 heritage-pattern-ivory min-h-[72vh]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Back Link & Header */}
        <div className="mb-8">
          <a
            href="/#sweets"
            onClick={(e) => {
              e.preventDefault();
              onNavigateHome('sweets');
            }}
            className="inline-flex items-center gap-2 text-sm font-medium text-umber-dark hover:text-maroon transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-gold rounded-sm"
          >
            <ArrowLeft className="w-4 h-4 text-gold-dark" aria-hidden="true" />
            <span>Continue Browsing Sweets</span>
          </a>
        </div>

        <div className="text-center max-w-2xl mx-auto mb-12">
          <p className="text-xs uppercase tracking-[0.26em] text-gold-dark font-semibold mb-2">
            Online Ordering
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-burgundy">
            Your Sweet Basket
          </h1>
          <SectionDivider className="my-4" />
          <p className="text-sm sm:text-base text-umber">
            {totalItems === 0
              ? 'Select freshly prepared traditional sweets and savouries to begin your order.'
              : `${totalItems} ${totalItems === 1 ? 'item' : 'items'} selected for your order.`}
          </p>
        </div>

        {/* Empty Cart State */}
        {items.length === 0 ? (
          <div className="max-w-xl mx-auto bg-white border border-gold/35 shadow-heritage p-8 sm:p-12 text-center gold-double-frame">
            <div className="w-14 h-14 mx-auto flex items-center justify-center border border-gold/45 bg-ivory text-maroon mb-5">
              <ShoppingBag className="w-6 h-6" aria-hidden="true" />
            </div>
            <h2 className="font-display text-2xl font-semibold text-burgundy">
              Your Cart Is Currently Empty
            </h2>
            <p className="mt-3 text-sm sm:text-base text-umber leading-relaxed">
              Explore our freshly prepared Mysore Pak, Jangiri, Laddu, Adhirasam, Halwa, and
              traditional savouries to add them to your basket.
            </p>
            <div className="mt-7">
              <a
                href="/#sweets"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigateHome('sweets');
                }}
                className="inline-flex items-center gap-2 px-6 py-3 bg-maroon hover:bg-burgundy text-ivory text-sm font-medium border border-gold/50 rounded-[2px] transition-colors shadow-sm"
              >
                <span>Explore Our Sweets</span>
                <ArrowRight className="w-4 h-4 text-gold-pale" aria-hidden="true" />
              </a>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Cart Items List */}
            <div className="lg:col-span-8 space-y-4">
              {hasProvisionalTestItems && (
                <div
                  role="status"
                  data-testid="cart-test-prices-banner"
                  className="flex items-start gap-3 p-4 bg-ivory border border-maroon/45 text-sm text-burgundy shadow-sm"
                >
                  <AlertTriangle className="w-5 h-5 text-maroon shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <p className="text-xs sm:text-sm font-semibold uppercase tracking-[0.15em] text-maroon">
                      TEST PRICES — NOT FINAL
                    </p>
                    <p className="mt-1 text-xs sm:text-sm text-umber">
                      Your cart contains provisional test variants. You can test quantities,
                      persistence, and checkout form validation, while final order submission
                      remains locked until approved shop prices are loaded.
                    </p>
                  </div>
                </div>
              )}

              {catalogError && (
                <div
                  role="alert"
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-white border border-maroon/40 text-sm text-burgundy shadow-sm"
                >
                  <div className="flex items-start gap-3">
                    <AlertTriangle className="w-5 h-5 text-maroon shrink-0 mt-0.5" aria-hidden="true" />
                    <p>
                      Unable to verify current catalogue prices and availability right now. Please
                      retry before proceeding to checkout.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={refetchCatalog}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-ivory hover:bg-ivory-dark border border-gold/45 text-xs font-medium text-burgundy shrink-0 self-start sm:self-center"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Retry</span>
                  </button>
                </div>
              )}

              {!catalogError && hasUnavailableItems && (
                <div
                  role="alert"
                  className="flex items-start gap-3 p-4 bg-white border border-maroon/40 text-sm text-burgundy shadow-sm"
                >
                  <AlertTriangle className="w-5 h-5 text-maroon shrink-0 mt-0.5" aria-hidden="true" />
                  <p>
                    One or more items in your cart are currently out of stock or exceed available
                    stock. Please adjust quantities or remove unavailable items before checking out.
                  </p>
                </div>
              )}

              <div className="bg-white border border-gold/35 shadow-heritage divide-y divide-gold/20">
                {items.map((item) => {
                  const unitPrice = formatPricePaise(item.unitPricePaise);
                  const lineTotal = formatPricePaise(item.lineTotalPaise);
                  const weightText = formatWeightGrams(item.weightGrams);
                  const productHref = item.productSlug
                    ? `/products/${encodeURIComponent(item.productSlug)}`
                    : '#sweets';

                  return (
                    <div
                      key={item.variantId}
                      className="p-4 sm:p-6 flex flex-col sm:flex-row gap-4 sm:gap-5 items-start sm:items-center"
                    >
                      {/* Thumbnail */}
                      <a
                        href={productHref}
                        onClick={(e) => {
                          if (!item.productSlug) return;
                          e.preventDefault();
                          onSelectProduct(item.productSlug);
                        }}
                        className="w-24 h-20 sm:w-28 sm:h-24 shrink-0 overflow-hidden border border-gold/30 bg-ivory-dark/50 block"
                      >
                        {item.imageUrl && !failedThumbIds[item.variantId] ? (
                          <img
                            src={item.imageUrl}
                            alt={item.imageAlt}
                            onError={() =>
                              setFailedThumbIds((prev) => ({ ...prev, [item.variantId]: true }))
                            }
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <ProductImagePlaceholder productName={item.productName} size="thumb" />
                        )}
                      </a>

                      {/* Details */}
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <h2 className="font-display text-lg sm:text-xl font-semibold text-burgundy leading-snug">
                              {item.productSlug ? (
                                <a
                                  href={productHref}
                                  onClick={(e) => {
                                    e.preventDefault();
                                    onSelectProduct(item.productSlug);
                                  }}
                                  className="hover:text-maroon transition-colors"
                                >
                                  {item.productName}
                                </a>
                              ) : (
                                item.productName
                              )}
                            </h2>
                            <p className="text-xs sm:text-sm text-umber mt-0.5">
                              Pack: <strong className="font-medium text-burgundy">{item.variantLabel}</strong>
                              {weightText && weightText !== item.variantLabel ? ` (${weightText})` : ''}
                            </p>
                            {unitPrice && (
                              <p className="text-xs text-umber-light mt-1">
                                Unit price: {unitPrice}
                              </p>
                            )}
                          </div>

                          <p className="font-display text-lg sm:text-xl font-semibold text-maroon">
                            {lineTotal || '—'}
                          </p>
                        </div>

                        {item.unavailableReason && (
                          <p className="mt-2 text-xs font-medium text-maroon bg-ivory px-2.5 py-1.5 border border-maroon/25 inline-block">
                            {item.unavailableReason}
                          </p>
                        )}

                        {/* Quantity Controls & Remove */}
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                          <div className="inline-flex items-center border border-gold/40 bg-ivory-light rounded-[2px]">
                            <button
                              type="button"
                              onClick={() => updateQuantity(item.variantId, item.quantity - 1)}
                              aria-label={`Decrease quantity of ${item.productName} (${item.variantLabel})`}
                              className="p-2 text-burgundy hover:text-maroon focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                            >
                              <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <span
                              className="px-3.5 text-sm font-semibold text-burgundy min-w-[2.25rem] text-center"
                              aria-label={`Quantity ${item.quantity}`}
                            >
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateQuantity(item.variantId, item.quantity + 1)}
                              disabled={item.quantity >= item.maxQuantity}
                              aria-label={`Increase quantity of ${item.productName} (${item.variantLabel})`}
                              className="p-2 text-burgundy hover:text-maroon disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                            >
                              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => removeItem(item.variantId)}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-umber hover:text-maroon transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-gold rounded-sm px-2 py-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Remove</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={clearCart}
                  className="text-xs font-medium text-umber-light hover:text-maroon underline transition-colors"
                >
                  Clear Cart
                </button>
              </div>
            </div>

            {/* Order Summary Sidebar */}
            <aside className="lg:col-span-4 lg:sticky lg:top-28">
              <div className="relative bg-white border border-gold/40 shadow-heritage p-6 sm:p-8">
                <CornerFlourish
                  position="tl"
                  className="absolute top-2 left-2 text-gold/55 pointer-events-none"
                />
                <CornerFlourish
                  position="br"
                  className="absolute bottom-2 right-2 text-gold/55 pointer-events-none"
                />

                <h2 className="font-display text-2xl font-semibold text-burgundy">
                  Order Summary
                </h2>
                <div className="w-10 h-px bg-gold/60 my-4" aria-hidden="true" />

                <dl className="space-y-3 text-sm">
                  <div className="flex items-center justify-between text-umber-dark">
                    <dt>Subtotal ({totalItems} {totalItems === 1 ? 'item' : 'items'})</dt>
                    <dd className="font-medium text-burgundy">{formattedSubtotal}</dd>
                  </div>
                  <div className="flex items-center justify-between text-umber-dark">
                    <dt>Delivery Charges</dt>
                    <dd className="text-right">
                      {freeDelivery.qualifies ? (
                        <span className="font-semibold text-maroon">FREE (within 30 km)</span>
                      ) : (
                        <span className="text-xs text-umber-light">₹20 – ₹50 (by road distance)</span>
                      )}
                    </dd>
                  </div>
                  <div className="pt-3 border-t border-gold/25 flex items-baseline justify-between">
                    <dt className="font-display text-lg font-semibold text-burgundy">
                      {freeDelivery.qualifies ? 'Estimated Total' : 'Product Subtotal'}
                    </dt>
                    <dd className="font-display text-2xl font-semibold text-maroon">
                      {formattedSubtotal}
                    </dd>
                  </div>
                </dl>

                <DeliveryPolicyCard
                  variant="compact"
                  subtotalPaise={subtotalPaise}
                  className="mt-5"
                />

                <p className="mt-3 text-[11px] text-umber-light leading-relaxed">
                  Actual road driving distance (up to 30 km) and delivery fee are verified on our
                  server at checkout.
                </p>

                <div className="mt-6 space-y-3">
                  <button
                    type="button"
                    disabled={checkoutBlocked}
                    onClick={() => onNavigatePath('/checkout')}
                    className="w-full inline-flex items-center justify-center gap-2 px-6 py-3.5 bg-maroon hover:bg-burgundy disabled:bg-umber-light/40 disabled:cursor-not-allowed text-ivory text-sm font-medium tracking-wide border border-gold/50 rounded-[2px] transition-all shadow-sm hover:shadow-gold focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                  >
                    <span>
                      {catalogLoading ? 'Verifying Live Prices…' : 'Proceed to Checkout'}
                    </span>
                    <ArrowRight className="w-4 h-4 text-gold-pale" aria-hidden="true" />
                  </button>

                  <a
                    href="/#sweets"
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigateHome('sweets');
                    }}
                    className="w-full inline-flex items-center justify-center px-5 py-2.5 bg-ivory-light hover:bg-ivory text-burgundy text-xs sm:text-sm font-medium border border-gold/35 rounded-[2px] transition-colors"
                  >
                    Add More Sweets
                  </a>
                </div>
              </div>
            </aside>
          </div>
        )}
      </div>
    </section>
  );
}

