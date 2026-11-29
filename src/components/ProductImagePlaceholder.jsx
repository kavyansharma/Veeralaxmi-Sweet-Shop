import React from 'react';
import { BrandLogo, CornerFlourish } from './Ornament';

/**
 * Branded Veeralakshmi Sweet Stall placeholder rendered whenever a product
 * does not yet have an uploaded photograph (or if an image fails to load).
 * Uses the site's burgundy, ivory, and antique-gold heritage palette so cards
 * and detail pages stay cohesive until real photography is uploaded via /admin.
 */
export default function ProductImagePlaceholder({
  productName = '',
  size = 'card',
  className = '',
}) {
  if (size === 'thumb') {
    return (
      <div
        role="img"
        aria-label={productName ? `${productName} — Photo Coming Soon` : 'Photo Coming Soon'}
        className={`relative w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-burgundy via-maroon to-burgundy-deep text-gold-pale p-2 text-center select-none ${className}`}
      >
        <div
          className="absolute inset-1.5 border border-gold/45 pointer-events-none"
          aria-hidden="true"
        />
        <span className="font-display text-xs font-semibold tracking-wider text-ivory/95">
          VLS
        </span>
        <span className="mt-0.5 text-[7px] uppercase tracking-[0.14em] text-gold-pale/90 leading-tight">
          Photo Soon
        </span>
      </div>
    );
  }

  const isDetail = size === 'detail';

  return (
    <div
      role="img"
      aria-label={productName ? `${productName} — Photo Coming Soon` : 'Photo Coming Soon'}
      className={`relative w-full h-full flex flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-burgundy via-maroon to-burgundy-deep text-ivory select-none ${
        isDetail ? 'p-8 sm:p-12' : 'pt-8 pb-3 px-3 sm:pt-7 sm:pb-4 sm:px-5'
      } ${className}`}
    >
      {/* Subtle heritage radial glow */}
      <div
        className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(223,199,151,0.14)_0%,transparent_68%)] pointer-events-none"
        aria-hidden="true"
      />

      {/* Inner antique-gold double border frame */}
      <div
        className={`absolute ${
          isDetail ? 'inset-3.5 sm:inset-5' : 'inset-2 sm:inset-2.5'
        } border border-gold/45 pointer-events-none`}
        aria-hidden="true"
      />
      <div
        className={`absolute ${
          isDetail ? 'inset-5 sm:inset-6' : 'inset-3 sm:inset-3.5'
        } border border-gold/20 pointer-events-none`}
        aria-hidden="true"
      />

      {/* Ornamental corner flourishes */}
      <CornerFlourish
        position="tl"
        className={`absolute ${
          isDetail
            ? 'top-5 left-5 sm:top-7 sm:left-7'
            : 'hidden sm:block top-3 left-3 w-4 h-4'
        } text-gold-pale/55 pointer-events-none`}
      />
      <CornerFlourish
        position="br"
        className={`absolute ${
          isDetail ? 'bottom-5 right-5 sm:bottom-7 sm:right-7' : 'bottom-3 right-3 w-3.5 h-3.5 sm:w-4 sm:h-4'
        } text-gold-pale/55 pointer-events-none`}
      />

      {/* Centered Branded Content */}
      <div className="relative z-10 flex flex-col items-center text-center max-w-[88%]">
        <BrandLogo
          variant="on-dark"
          imgClassName={isDetail ? 'h-12 sm:h-16' : 'h-6 sm:h-9'}
          className={isDetail ? 'px-3.5 py-2' : 'px-1.5 py-0.5 sm:px-2 sm:py-1'}
          alt=""
        />

        {/* Antique-gold ornamental diamond rule */}
        <div
          className={`flex items-center justify-center gap-2 ${isDetail ? 'my-4 sm:my-5' : 'my-1.5 sm:my-3'}`}
          aria-hidden="true"
        >
          <span className={`${isDetail ? 'w-12' : 'w-6 sm:w-7'} h-px bg-gold/60`} />
          <span className="w-1.5 h-1.5 rotate-45 bg-gold-pale" />
          <span className={`${isDetail ? 'w-12' : 'w-6 sm:w-7'} h-px bg-gold/60`} />
        </div>

        <p
          className={`font-display font-medium tracking-wide text-gold-pale ${
            isDetail ? 'text-xl sm:text-2xl' : 'text-[11px] sm:text-sm'
          }`}
        >
          Photo Coming Soon
        </p>

        {isDetail && productName && (
          <p className="mt-1.5 text-xs sm:text-sm text-ivory/75 font-light">
            {productName} · Freshly prepared at Veeralakshmi Sweet Stall
          </p>
        )}
      </div>
    </div>
  );
}
