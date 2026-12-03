import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Clock,
  Leaf,
  MessageCircle,
  Minus,
  Plus,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
} from 'lucide-react';
import { useCatalog } from '../context/CatalogContext';
import { useCart } from '../context/CartContext';
import {
  fetchProductBySlug,
  formatPricePaise,
  formatWeightGrams,
  isProvisionalTestVariant,
  productHasProvisionalTestVariants,
} from '../lib/catalogService';
import {
  formatKgFromGrams,
  getAvailableStockGrams,
  getVariantMaxOrderablePacks,
} from '../lib/inventoryUtils';
import { buildProductWhatsAppUrl } from '../config/siteConfig';
import { CornerFlourish, SectionDivider } from './Ornament';
import DeliveryPolicyCard from './DeliveryPolicyCard';
import ProductImagePlaceholder from './ProductImagePlaceholder';
import SweetCard from './SweetCard';

export default function ProductDetails({
  slug,
  onNavigateHome,
  onSelectProduct,
  onNavigatePath,
}) {
  const { products: catalogProducts, storeSettings, loading: catalogLoading } = useCatalog();
  const { addItem } = useCart();

  const cachedProduct = useMemo(
    () => catalogProducts.find((item) => item.slug === slug) || null,
    [catalogProducts, slug]
  );

  const [fetchedProduct, setFetchedProduct] = useState(null);
  const [loading, setLoading] = useState(!cachedProduct);
  const [error, setError] = useState(null);
  const [retryCount, setRetryCount] = useState(0);

  const product = cachedProduct || fetchedProduct;

  const [selectedVariantId, setSelectedVariantId] = useState(null);
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const [imageFailed, setImageFailed] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const [justAdded, setJustAdded] = useState(false);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [slug]);

  useEffect(() => {
    if (cachedProduct) {
      setFetchedProduct(cachedProduct);
      setLoading(false);
      setError(null);
      return;
    }

    if (catalogLoading) {
      setLoading(true);
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);

    fetchProductBySlug(slug)
      .then((data) => {
        if (!active) return;
        setFetchedProduct(data);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err?.message || 'Unable to load product details right now.');
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [slug, cachedProduct, catalogLoading, retryCount]);

  useEffect(() => {
    if (!product) {
      setSelectedVariantId(null);
      setSelectedImageIndex(0);
      setQuantity(1);
      return;
    }
    setSelectedVariantId(product.defaultVariant?.id || product.variants[0]?.id || null);
    setSelectedImageIndex(0);
    setQuantity(1);
    setJustAdded(false);
  }, [product?.id]);

  const handleBackToSweets = (e) => {
    e.preventDefault();
    onNavigateHome('sweets');
  };

  const allVariants = product?.allVariants || [];
  const selectedVariant =
    allVariants.find((v) => v.id === selectedVariantId) ||
    product?.defaultVariant ||
    allVariants[0] ||
    null;

  const isProductOutOfStock = Boolean(product?.isOutOfStock || !product?.isAvailable);
  const selectedVariantMaxPacks =
    product && selectedVariant && !isProductOutOfStock
      ? getVariantMaxOrderablePacks(product, selectedVariant, 0)
      : 0;
  const isSelectedVariantOrderable = Boolean(selectedVariant && selectedVariantMaxPacks > 0);
  const maxOrderableQty = Math.max(1, selectedVariantMaxPacks);

  useEffect(() => {
    setQuantity((prev) => Math.min(maxOrderableQty, Math.max(1, prev)));
  }, [selectedVariant?.id, maxOrderableQty]);

  const handleAddToCart = () => {
    if (!product || !selectedVariant || !isSelectedVariantOrderable) return;
    const added = addItem(product, selectedVariant, quantity);
    if (added) {
      setJustAdded(true);
      window.setTimeout(() => setJustAdded(false), 2400);
    }
  };

  const formattedPrice = selectedVariant ? formatPricePaise(selectedVariant.price_paise) : null;
  const formattedCompareAt =
    selectedVariant?.compare_at_price_paise &&
    selectedVariant.compare_at_price_paise > selectedVariant.price_paise
      ? formatPricePaise(selectedVariant.compare_at_price_paise)
      : null;

  const images = product?.images || [];
  const activeImage = images[selectedImageIndex] || images[0] || null;

  useEffect(() => {
    setImageFailed(false);
  }, [activeImage?.image_url, product?.id]);

  const relatedProducts = useMemo(() => {
    if (!product) return [];
    return catalogProducts
      .filter((item) => item.id !== product.id && item.categoryId === product.categoryId)
      .slice(0, 4);
  }, [catalogProducts, product]);

  const whatsappUrl = product
    ? buildProductWhatsAppUrl(
        product.name,
        selectedVariant?.label || formatWeightGrams(selectedVariant?.weight_grams),
        storeSettings?.whatsapp_number
      )
    : null;

  return (
    <section className="py-12 sm:py-16 lg:py-20 heritage-pattern-ivory min-h-[70vh]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Back Breadcrumb */}
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <a
            href="/#sweets"
            onClick={handleBackToSweets}
            className="inline-flex items-center gap-2 text-sm font-medium text-umber-dark hover:text-maroon transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-gold rounded-sm"
          >
            <ArrowLeft className="w-4 h-4 text-gold-dark" aria-hidden="true" />
            <span>Back to Our Sweets</span>
          </a>

          {product?.category?.name && (
            <nav aria-label="Breadcrumb" className="text-xs text-umber-light flex items-center gap-2">
              <a
                href="/#home"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigateHome('home');
                }}
                className="hover:text-maroon transition-colors"
              >
                Home
              </a>
              <span aria-hidden="true">/</span>
              <a href="/#sweets" onClick={handleBackToSweets} className="hover:text-maroon transition-colors">
                {product.category.name}
              </a>
              <span aria-hidden="true">/</span>
              <span className="text-burgundy font-medium">{product.name}</span>
            </nav>
          )}
        </div>

        {/* Loading State */}
        {loading && (
          <div
            role="status"
            aria-live="polite"
            className="bg-white border border-gold/30 p-6 sm:p-10 shadow-heritage animate-pulse"
          >
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
              <div className="lg:col-span-6 aspect-[4/3] bg-ivory-dark" />
              <div className="lg:col-span-6 space-y-5">
                <div className="h-3 w-28 bg-ivory-dark rounded-sm" />
                <div className="h-9 w-3/4 bg-ivory-dark rounded-sm" />
                <div className="h-4 w-full bg-ivory-dark/80 rounded-sm" />
                <div className="h-4 w-5/6 bg-ivory-dark/80 rounded-sm" />
                <div className="pt-4 grid grid-cols-3 gap-3">
                  <div className="h-14 bg-ivory-dark rounded-[2px]" />
                  <div className="h-14 bg-ivory-dark rounded-[2px]" />
                  <div className="h-14 bg-ivory-dark rounded-[2px]" />
                </div>
                <div className="h-12 w-full bg-ivory-dark rounded-[2px]" />
              </div>
            </div>
          </div>
        )}

        {/* Error State */}
        {!loading && error && (
          <div
            role="alert"
            className="max-w-xl mx-auto bg-white border border-gold/40 shadow-heritage p-8 sm:p-10 text-center gold-double-frame"
          >
            <div className="w-12 h-12 mx-auto flex items-center justify-center border border-gold/45 bg-ivory text-maroon mb-4">
              <AlertCircle className="w-5 h-5" aria-hidden="true" />
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-burgundy">
              Unable to Load Sweet Details
            </h1>
            <p className="mt-2 text-sm text-umber leading-relaxed">{error}</p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setRetryCount((c) => c + 1)}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-maroon hover:bg-burgundy text-ivory text-sm font-medium border border-gold/50 rounded-[2px] transition-colors"
              >
                <RefreshCw className="w-4 h-4 text-gold-pale" aria-hidden="true" />
                <span>Try Again</span>
              </button>
              <a
                href="/#sweets"
                onClick={handleBackToSweets}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-ivory hover:bg-ivory-dark text-burgundy text-sm font-medium border border-gold/45 rounded-[2px] transition-colors"
              >
                <span>Back to Collection</span>
              </a>
            </div>
          </div>
        )}

        {/* Not Found / Unavailable State */}
        {!loading && !error && !product && (
          <div className="max-w-xl mx-auto bg-white border border-gold/35 shadow-heritage p-8 sm:p-12 text-center gold-double-frame">
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-burgundy">
              Sweet Not Currently Available
            </h1>
            <SectionDivider className="my-4" />
            <p className="text-sm sm:text-base text-umber leading-relaxed">
              This item is either unavailable right now or no longer listed in our active
              collection.
            </p>
            <div className="mt-7">
              <a
                href="/#sweets"
                onClick={handleBackToSweets}
                className="inline-flex items-center gap-2 px-6 py-3 bg-maroon hover:bg-burgundy text-ivory text-sm font-medium border border-gold/50 rounded-[2px] transition-colors"
              >
                <ArrowLeft className="w-4 h-4 text-gold-pale" aria-hidden="true" />
                <span>Explore Available Sweets</span>
              </a>
            </div>
          </div>
        )}

        {/* Product Detail Editorial Layout */}
        {!loading && !error && product && (
          <>
            <article className="relative bg-white border border-gold/35 shadow-heritage p-5 sm:p-8 lg:p-12">
              <CornerFlourish
                position="tl"
                className="hidden sm:block absolute top-3 left-3 text-gold/55 pointer-events-none"
              />
              <CornerFlourish
                position="br"
                className="hidden sm:block absolute bottom-3 right-3 text-gold/55 pointer-events-none"
              />

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
                {/* Product Photography Gallery */}
                <div className="lg:col-span-6">
                  <div className="relative aspect-[4/3] overflow-hidden border border-gold/35 bg-burgundy-deep shadow-sm">
                    {activeImage?.image_url && !imageFailed ? (
                      <img
                        src={activeImage.image_url}
                        alt={activeImage.alt_text || product.name}
                        decoding="async"
                        onError={() => setImageFailed(true)}
                        className="w-full h-full object-cover object-center"
                      />
                    ) : (
                      <ProductImagePlaceholder productName={product.name} size="detail" />
                    )}
                    {isProductOutOfStock && (
                      <span
                        data-testid="product-detail-out-of-stock-badge"
                        className="absolute top-3 right-3 z-20 px-3 py-1 bg-maroon text-ivory text-xs uppercase tracking-[0.16em] font-semibold border border-gold/60 shadow-sm"
                      >
                        Out of Stock
                      </span>
                    )}
                  </div>

                  {images.length > 1 && (
                    <div
                      className="mt-4 grid grid-cols-4 sm:grid-cols-5 gap-3"
                      role="list"
                      aria-label="Product gallery thumbnails"
                    >
                      {images.map((img, idx) => {
                        const isSelected = idx === selectedImageIndex;
                        return (
                          <button
                            key={img.id}
                            type="button"
                            onClick={() => setSelectedImageIndex(idx)}
                            aria-label={`View image ${idx + 1} of ${product.name}`}
                            aria-current={isSelected ? 'true' : undefined}
                            className={`relative aspect-square overflow-hidden border transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-gold ${
                              isSelected
                                ? 'border-maroon ring-1 ring-maroon'
                                : 'border-gold/30 opacity-75 hover:opacity-100 hover:border-gold'
                            }`}
                          >
                            <img
                              src={img.image_url}
                              alt={img.alt_text || `${product.name} view ${idx + 1}`}
                              className="w-full h-full object-cover"
                            />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Product Information & Variant Selector */}
                <div className="lg:col-span-6 flex flex-col">
                  <div className="flex flex-wrap items-center gap-2.5 mb-3">
                    {product.category?.name && (
                      <span className="text-[11px] uppercase tracking-[0.22em] text-gold-dark font-semibold">
                        {product.category.name}
                      </span>
                    )}
                    {product.isVegetarian && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-ivory border border-gold/35 text-[11px] text-umber-dark font-medium">
                        <Leaf className="w-3 h-3 text-gold-dark" aria-hidden="true" />
                        Pure Vegetarian
                      </span>
                    )}
                  </div>

                  <h1 className="font-display text-3xl sm:text-4xl font-semibold text-burgundy leading-tight">
                    {product.name}
                  </h1>

                  <SectionDivider align="left" className="my-5" />

                  {(product.description || product.shortDescription) && (
                    <p className="text-sm sm:text-base text-umber-dark leading-relaxed">
                      {product.description || product.shortDescription}
                    </p>
                  )}

                  {/* Selected Variant Price Banner */}
                  <div className="mt-6 p-4 sm:p-5 bg-ivory-light border border-gold/30">
                    {(isProvisionalTestVariant(selectedVariant) ||
                      productHasProvisionalTestVariants(product)) && (
                      <div
                        role="status"
                        data-testid="product-test-prices-notice"
                        className="mb-3 px-3 py-2 bg-white border border-maroon/40 text-xs text-maroon"
                      >
                        <strong className="uppercase tracking-[0.14em]">
                          TEST PRICES — NOT FINAL
                        </strong>
                        <span className="block text-umber mt-0.5">
                          Provisional test pack price for cart testing only. Actual order submission
                          is locked until final shop prices are set.
                        </span>
                      </div>
                    )}

                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div className="flex items-baseline gap-2.5">
                        <span className="font-display text-2xl sm:text-3xl font-semibold text-maroon">
                          {formattedPrice || 'Price on enquiry'}
                        </span>
                        {formattedCompareAt && (
                          <span className="text-sm text-umber-light line-through">
                            {formattedCompareAt}
                          </span>
                        )}
                      </div>

                      {selectedVariant && (
                        <span className="text-xs uppercase tracking-[0.16em] text-umber font-medium">
                          {selectedVariant.label}
                          {selectedVariant.weight_grams
                            ? ` · ${formatWeightGrams(selectedVariant.weight_grams)}`
                            : ''}
                        </span>
                      )}
                    </div>

                    {selectedVariant && (
                      <p className="mt-2 text-xs text-umber">
                        {isProductOutOfStock ? (
                          <strong className="text-maroon">
                            Out of Stock — currently unavailable for online ordering.
                          </strong>
                        ) : !isSelectedVariantOrderable ? (
                          <strong className="text-maroon">
                            Currently out of stock for this pack size.
                          </strong>
                        ) : product.inventoryTracked ? (
                          `In stock (${formatKgFromGrams(getAvailableStockGrams(product))} available)`
                        ) : selectedVariant.stock_quantity !== null ? (
                          `In stock (${selectedVariant.stock_quantity} available)`
                        ) : (
                          'Freshly prepared to order in traditional batches.'
                        )}
                      </p>
                    )}
                  </div>

                  {/* Weight / Variant Picker */}
                  <div className="mt-6">
                    <p className="text-xs uppercase tracking-[0.2em] text-umber-dark font-semibold mb-3">
                      Select Weight / Pack
                    </p>

                    {allVariants.length > 0 ? (
                      <div
                        className="grid grid-cols-2 sm:grid-cols-3 gap-3"
                        role="radiogroup"
                        aria-label={`Weight options for ${product.name}`}
                      >
                        {allVariants.map((variant) => {
                          const isSelected = selectedVariant?.id === variant.id;
                          const isAvailable =
                            !isProductOutOfStock &&
                            getVariantMaxOrderablePacks(product, variant, 0) > 0;
                          const priceText = formatPricePaise(variant.price_paise);

                          return (
                            <button
                              key={variant.id}
                              type="button"
                              role="radio"
                              aria-checked={isSelected}
                              disabled={!isAvailable}
                              onClick={() => setSelectedVariantId(variant.id)}
                              className={`relative p-3 text-left border rounded-[2px] transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-gold ${
                                !isAvailable
                                  ? 'bg-ivory/50 border-gold/20 text-umber-light opacity-60 cursor-not-allowed'
                                  : isSelected
                                    ? 'bg-maroon text-ivory border-gold shadow-sm'
                                    : 'bg-ivory-light text-burgundy border-gold/35 hover:border-maroon'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-sm font-semibold">{variant.label}</span>
                                {isSelected && isAvailable && (
                                  <Check className="w-3.5 h-3.5 text-gold-pale shrink-0" aria-hidden="true" />
                                )}
                              </div>
                              <p
                                className={`mt-1 font-display text-base font-semibold ${
                                  isSelected && isAvailable ? 'text-gold-pale' : 'text-maroon'
                                }`}
                              >
                                {priceText || 'Enquire'}
                              </p>
                              <p
                                className={`text-[11px] mt-0.5 ${
                                  isSelected && isAvailable ? 'text-ivory/80' : 'text-umber-light'
                                }`}
                              >
                                {isAvailable
                                  ? formatWeightGrams(variant.weight_grams)
                                  : 'Out of Stock'}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="text-sm text-umber bg-ivory-light border border-gold/25 p-4">
                        Pack sizes and pricing are available on direct enquiry.
                      </p>
                    )}
                  </div>

                  {/* Quantity & Primary Add to Cart / WhatsApp Actions */}
                  <div className="mt-7 space-y-3">
                    {isSelectedVariantOrderable ? (
                      <div className="flex flex-col sm:flex-row gap-3">
                        <div className="inline-flex items-center justify-between border border-gold/45 bg-ivory-light rounded-[2px] sm:w-36 shrink-0">
                          <button
                            type="button"
                            onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                            disabled={quantity <= 1}
                            aria-label="Decrease quantity"
                            className="p-3 text-burgundy hover:text-maroon disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                          >
                            <Minus className="w-4 h-4" aria-hidden="true" />
                          </button>
                          <span
                            className="px-3 text-sm font-semibold text-burgundy select-none"
                            aria-live="polite"
                          >
                            {quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => setQuantity((q) => Math.min(maxOrderableQty, q + 1))}
                            disabled={quantity >= maxOrderableQty}
                            aria-label="Increase quantity"
                            className="p-3 text-burgundy hover:text-maroon disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                          >
                            <Plus className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={handleAddToCart}
                          className="flex-1 inline-flex items-center justify-center gap-2.5 px-6 py-3.5 bg-maroon hover:bg-burgundy text-ivory text-sm font-medium tracking-wide border border-gold/50 rounded-[2px] transition-all shadow-sm hover:shadow-gold focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                        >
                          {justAdded ? (
                            <>
                              <Check className="w-4 h-4 text-gold-pale" aria-hidden="true" />
                              <span>Added to Cart</span>
                            </>
                          ) : (
                            <>
                              <ShoppingBag className="w-4 h-4 text-gold-pale" aria-hidden="true" />
                              <span>
                                Add to Cart
                                {selectedVariant?.label ? ` — ${selectedVariant.label}` : ''}
                              </span>
                            </>
                          )}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled
                        className="w-full inline-flex items-center justify-center gap-2 px-6 py-3.5 bg-ivory-dark text-umber-light text-sm font-medium border border-gold/30 rounded-[2px] cursor-not-allowed"
                      >
                        {allVariants.length === 0
                          ? 'Available on Direct Enquiry'
                          : 'Currently Out of Stock'}
                      </button>
                    )}

                    {justAdded && onNavigatePath && (
                      <div className="flex items-center justify-between px-4 py-2.5 bg-ivory border border-gold/40 text-xs sm:text-sm text-burgundy rounded-[2px]">
                        <span>Added to your sweet basket.</span>
                        <a
                          href="/cart"
                          onClick={(e) => {
                            e.preventDefault();
                            onNavigatePath('/cart');
                          }}
                          className="font-semibold text-maroon underline hover:text-burgundy"
                        >
                          View Cart →
                        </a>
                      </div>
                    )}

                    {whatsappUrl ? (
                      <a
                        href={whatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full inline-flex items-center justify-center gap-2.5 px-6 py-3 bg-ivory-light hover:bg-ivory text-burgundy text-sm font-medium tracking-wide border border-gold/45 rounded-[2px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                      >
                        <MessageCircle className="w-4 h-4 text-maroon" aria-hidden="true" />
                        <span>
                          Enquire on WhatsApp
                          {selectedVariant?.label ? ` — ${selectedVariant.label}` : ''}
                        </span>
                      </a>
                    ) : (
                      <button
                        type="button"
                        disabled
                        title="WhatsApp enquiry will be enabled once the store WhatsApp number is configured."
                        className="w-full inline-flex items-center justify-center gap-2.5 px-6 py-3 bg-ivory-light/70 text-umber-light text-sm font-medium tracking-wide border border-gold/25 rounded-[2px] cursor-not-allowed"
                      >
                        <MessageCircle className="w-4 h-4 text-umber-light" aria-hidden="true" />
                        <span>WhatsApp Enquiry Unavailable</span>
                      </button>
                    )}
                  </div>

                  {/* Delivery Charges Policy */}
                  <DeliveryPolicyCard variant="compact" className="mt-6" />

                  {/* Optional Product Metadata from Supabase */}
                  {(product.ingredients ||
                    product.allergens.length > 0 ||
                    product.shelfLifeDays ||
                    selectedVariant?.sku) && (
                    <dl className="mt-8 pt-6 border-t border-gold/25 space-y-3.5 text-sm">
                      {product.ingredients && (
                        <div>
                          <dt className="text-xs uppercase tracking-[0.18em] text-gold-dark font-semibold">
                            Ingredients
                          </dt>
                          <dd className="mt-1 text-umber leading-relaxed">{product.ingredients}</dd>
                        </div>
                      )}

                      {product.allergens.length > 0 && (
                        <div>
                          <dt className="text-xs uppercase tracking-[0.18em] text-gold-dark font-semibold">
                            Allergen Information
                          </dt>
                          <dd className="mt-1 text-umber">
                            Contains: {product.allergens.join(', ')}
                          </dd>
                        </div>
                      )}

                      <div className="flex flex-wrap gap-x-6 gap-y-2 pt-1 text-xs text-umber">
                        {product.shelfLifeDays && (
                          <span className="inline-flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-gold-dark" aria-hidden="true" />
                            Best before {product.shelfLifeDays}{' '}
                            {product.shelfLifeDays === 1 ? 'day' : 'days'}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1.5">
                          <ShieldCheck className="w-3.5 h-3.5 text-gold-dark" aria-hidden="true" />
                          Traditional Veeralakshmi Recipe
                        </span>
                        {selectedVariant?.sku && (
                          <span className="text-umber-light">SKU: {selectedVariant.sku}</span>
                        )}
                      </div>
                    </dl>
                  )}
                </div>
              </div>
            </article>

            {/* Related Sweets from Same Category */}
            {relatedProducts.length > 0 && (
              <div className="mt-16">
                <div className="text-center max-w-xl mx-auto mb-10">
                  <p className="text-xs uppercase tracking-[0.26em] text-gold-dark font-semibold mb-2">
                    More From This Category
                  </p>
                  <h2 className="font-display text-2xl sm:text-3xl font-semibold text-burgundy">
                    You May Also Enjoy
                  </h2>
                  <SectionDivider className="my-4" />
                </div>

                <div className="grid grid-cols-1 min-[380px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3.5 sm:gap-6 lg:gap-7">
                  {relatedProducts.map((item) => (
                    <SweetCard
                      key={item.id}
                      product={item}
                      onSelectProduct={onSelectProduct}
                    />
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}

