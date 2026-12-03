import React, { useEffect, useState } from 'react';
import { Check, MessageCircle, ShoppingBag } from 'lucide-react';
import { buildProductWhatsAppUrl } from '../config/siteConfig';
import {
  formatPricePaise,
  formatWeightGrams,
  isProvisionalTestVariant,
} from '../lib/catalogService';
import { getVariantMaxOrderablePacks } from '../lib/inventoryUtils';
import { useCatalog } from '../context/CatalogContext';
import { useCart } from '../context/CartContext';
import ProductImagePlaceholder from './ProductImagePlaceholder';

export default function SweetCard({ product, onSelectProduct }) {
  const { storeSettings } = useCatalog();
  const { addItem } = useCart();
  const allVariants = product.allVariants || product.variants || [];
  const availableVariants = product.variants || [];
  const [selectedVariantId, setSelectedVariantId] = useState(
    product.defaultVariant?.id || availableVariants[0]?.id || allVariants[0]?.id || null
  );
  const [justAdded, setJustAdded] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);

  const primaryImage = product.primaryImage;

  useEffect(() => {
    setSelectedVariantId(
      product.defaultVariant?.id || availableVariants[0]?.id || allVariants[0]?.id || null
    );
  }, [product.id, product.defaultVariant?.id]);

  useEffect(() => {
    setImageFailed(false);
  }, [primaryImage?.image_url]);

  const activeVariant =
    allVariants.find((v) => v.id === selectedVariantId) ||
    product.defaultVariant ||
    availableVariants[0] ||
    allVariants[0] ||
    null;

  const isProductOutOfStock = Boolean(product.isOutOfStock || !product.isAvailable);
  const activeVariantMaxPacks = activeVariant
    ? getVariantMaxOrderablePacks(product, activeVariant, 0)
    : 0;
  const canAddToCart = Boolean(!isProductOutOfStock && activeVariant && activeVariantMaxPacks > 0);

  const formattedPrice = activeVariant ? formatPricePaise(activeVariant.price_paise) : null;
  const formattedCompareAt =
    activeVariant?.compare_at_price_paise &&
    activeVariant.compare_at_price_paise > activeVariant.price_paise
      ? formatPricePaise(activeVariant.compare_at_price_paise)
      : null;

  const unitLabel = activeVariant
    ? activeVariant.label || formatWeightGrams(activeVariant.weight_grams)
    : '';

  const whatsappUrl = buildProductWhatsAppUrl(
    product.name,
    unitLabel,
    storeSettings?.whatsapp_number
  );
  const productHref = `/products/${encodeURIComponent(product.slug)}`;
  const categoryLabel = product.category?.name || 'Collection';
  const summaryText = product.shortDescription || product.description;
  const showRealImage = Boolean(primaryImage?.image_url && !imageFailed);

  const handleOpenProduct = (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    if (onSelectProduct) {
      e.preventDefault();
      onSelectProduct(product.slug);
    }
  };

  const handleAddToCart = () => {
    if (!canAddToCart) return;
    const added = addItem(product, activeVariant, 1);
    if (added) {
      setJustAdded(true);
      window.setTimeout(() => setJustAdded(false), 1500);
    }
  };

  return (
    <article className="group h-full flex flex-col bg-white border border-gold/25 hover:border-gold/70 shadow-sm hover:shadow-heritage transition-all duration-300 overflow-hidden rounded-[2px]">
      {/* Product Image */}
      <a
        href={productHref}
        onClick={handleOpenProduct}
        aria-label={`View details for ${product.name}`}
        className="relative block aspect-[4/3] overflow-hidden bg-burgundy-deep focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-gold"
      >
        {showRealImage ? (
          <>
            <img
              src={primaryImage.image_url}
              alt={primaryImage.alt_text || product.name}
              loading="lazy"
              decoding="async"
              onError={() => setImageFailed(true)}
              className="w-full h-full object-cover object-center transition-transform duration-700 ease-out group-hover:scale-105"
            />
            <div
              className="absolute inset-0 bg-gradient-to-t from-burgundy-deep/45 via-transparent to-burgundy-deep/10 opacity-65 group-hover:opacity-45 transition-opacity duration-300 pointer-events-none"
              aria-hidden="true"
            />
          </>
        ) : (
          <ProductImagePlaceholder productName={product.name} size="card" />
        )}
        <span className="absolute top-2.5 left-2.5 z-20 px-2 sm:px-2.5 py-0.5 sm:py-1 bg-burgundy/90 backdrop-blur-sm text-gold-pale text-[9px] sm:text-[10px] uppercase tracking-[0.16em] font-medium border border-gold/40 max-w-[75%] truncate">
          {categoryLabel}
        </span>
        {isProductOutOfStock && (
          <span
            data-testid="sweet-card-out-of-stock-badge"
            className="absolute top-2.5 right-2.5 z-20 px-2 sm:px-2.5 py-0.5 sm:py-1 bg-maroon text-ivory text-[9px] sm:text-[10px] uppercase tracking-[0.14em] font-semibold border border-gold/60 shadow-sm"
          >
            Out of Stock
          </span>
        )}
      </a>

      {/* Product Body */}
      <div className="flex flex-1 flex-col p-3.5 sm:p-5">
        <h3 className="font-display text-base sm:text-xl font-semibold text-burgundy group-hover:text-maroon transition-colors leading-snug">
          <a
            href={productHref}
            onClick={handleOpenProduct}
            className="focus:outline-none focus-visible:underline"
          >
            {product.name}
          </a>
        </h3>

        {summaryText && (
          <p className="mt-1.5 sm:mt-2 text-xs sm:text-sm text-umber leading-relaxed flex-1">
            {summaryText}
          </p>
        )}

        {/* Interactive Weight / Variant Pills when multiple variants exist */}
        {allVariants.length > 1 && (
          <div
            className="mt-3 flex flex-wrap gap-1.5"
            role="group"
            aria-label={`Select weight for ${product.name}`}
          >
            {allVariants.map((variant) => {
              const isSelected = activeVariant?.id === variant.id;
              const isVariantOrderable =
                !isProductOutOfStock && getVariantMaxOrderablePacks(product, variant, 0) > 0;
              return (
                <button
                  key={variant.id}
                  type="button"
                  disabled={!isVariantOrderable}
                  onClick={() => setSelectedVariantId(variant.id)}
                  className={`px-2.5 py-1 text-[10px] sm:text-[11px] font-medium border rounded-[2px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-gold ${
                    !isVariantOrderable
                      ? 'bg-ivory/50 text-umber-light/70 border-gold/20 line-through cursor-not-allowed'
                      : isSelected
                        ? 'bg-maroon text-ivory border-gold/70 shadow-sm'
                        : 'bg-ivory-light text-umber-dark border-gold/35 hover:border-gold hover:text-maroon'
                  }`}
                >
                  {variant.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Live Price & Cart / WhatsApp Actions */}
        <div className="mt-auto pt-3.5 sm:pt-4">
          <div className="pt-3 sm:pt-3.5 border-t border-gold/20 flex flex-col gap-2.5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="font-display text-lg sm:text-xl font-semibold text-maroon tracking-tight">
                  {formattedPrice || 'Price on enquiry'}
                </span>
                {formattedCompareAt && (
                  <span className="text-xs text-umber-light line-through">{formattedCompareAt}</span>
                )}
                {isProvisionalTestVariant(activeVariant) && (
                  <span className="px-1.5 py-0.5 bg-ivory border border-maroon/35 text-[9px] uppercase tracking-[0.12em] font-semibold text-maroon">
                    TEST PRICE
                  </span>
                )}
              </div>
              {unitLabel && (
                <span className="text-[10px] sm:text-[11px] text-umber-light">{unitLabel}</span>
              )}
            </div>

            {canAddToCart ? (
              <button
                type="button"
                onClick={handleAddToCart}
                aria-label={`Add ${product.name}${unitLabel ? ` (${unitLabel})` : ''} to cart`}
                className={`w-full inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3.5 py-2.5 text-xs sm:text-sm font-semibold tracking-wide border rounded-[2px] shadow-sm transition-all duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-gold ${
                  justAdded
                    ? 'bg-burgundy text-gold-pale border-gold'
                    : 'bg-maroon hover:bg-burgundy text-ivory border-gold/50 group-hover:border-gold hover:shadow-gold'
                }`}
              >
                {justAdded ? (
                  <>
                    <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-gold-pale shrink-0" aria-hidden="true" />
                    <span>Added to Cart</span>
                  </>
                ) : (
                  <>
                    <ShoppingBag className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-gold-pale shrink-0" aria-hidden="true" />
                    <span>Add to Cart</span>
                  </>
                )}
              </button>
            ) : isProductOutOfStock || allVariants.length > 0 ? (
              <button
                type="button"
                disabled
                aria-label={`${product.name} is out of stock`}
                className="w-full inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3.5 py-2.5 bg-ivory-dark/80 text-umber-light text-xs sm:text-sm font-semibold tracking-wide border border-gold/30 rounded-[2px] cursor-not-allowed"
              >
                <span>Out of Stock</span>
              </button>
            ) : whatsappUrl ? (
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Enquire about ${product.name} via WhatsApp`}
              className="w-full inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-3.5 py-2 sm:py-2.5 bg-ivory hover:bg-ivory-dark text-burgundy text-xs sm:text-sm font-medium tracking-wide border border-gold/45 rounded-[2px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
            >
              <MessageCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-maroon shrink-0" aria-hidden="true" />
              <span>Enquire on WhatsApp</span>
            </a>
          ) : (
            <button
              type="button"
              disabled
              title="WhatsApp enquiry will be enabled once the store WhatsApp number is configured."
              className="w-full inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-3.5 py-2 sm:py-2.5 bg-ivory/70 text-umber-light text-xs sm:text-sm font-medium tracking-wide border border-gold/25 rounded-[2px] cursor-not-allowed"
            >
              <MessageCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-umber-light shrink-0" aria-hidden="true" />
              <span>WhatsApp Unavailable</span>
            </button>
          )}

          {(canAddToCart || isProductOutOfStock) && (
            <div className="flex items-center justify-between pt-0.5 text-[11px] text-umber-light">
              <a
                href={productHref}
                onClick={handleOpenProduct}
                className="hover:text-maroon transition-colors"
              >
                View details
              </a>
              {whatsappUrl ? (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 hover:text-maroon transition-colors"
                >
                  <MessageCircle className="w-3 h-3" aria-hidden="true" />
                  <span>WhatsApp</span>
                </a>
              ) : (
                <span
                  aria-disabled="true"
                  title="WhatsApp enquiry will be enabled once the store WhatsApp number is configured."
                  className="inline-flex items-center gap-1 text-umber-light/60 cursor-not-allowed"
                >
                  <MessageCircle className="w-3 h-3" aria-hidden="true" />
                  <span>WhatsApp</span>
                </span>
              )}
            </div>
          )}
          </div>
        </div>
      </div>
    </article>
  );
}
