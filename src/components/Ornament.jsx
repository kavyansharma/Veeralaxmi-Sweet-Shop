import React from 'react';

export const BRAND_LOGO_SRC = '/images/veeralakshmi-logo.jpg';

/**
 * Official Veeralakshmi Sweet Stall logo rendered at its natural 1024x558
 * aspect ratio (no stretching, cropping, or distortion) inside a refined
 * ivory/antique-gold heritage frame that integrates cleanly on light or dark
 * burgundy backgrounds.
 */
export function BrandLogo({
  imgClassName = 'h-10 sm:h-11',
  className = '',
  variant = 'light',
  alt = 'Veeralakshmi Sweet Stall logo',
}) {
  const frameStyles =
    variant === 'on-dark'
      ? 'bg-white px-2.5 py-1.5 border border-gold/60 shadow-sm rounded-[2px]'
      : variant === 'plain'
        ? 'bg-white'
        : 'bg-white px-2 py-1 border border-gold/40 shadow-sm rounded-[2px]';

  return (
    <span className={`inline-flex items-center justify-center shrink-0 ${frameStyles} ${className}`}>
      <img
        src={BRAND_LOGO_SRC}
        alt={alt}
        width="1024"
        height="558"
        decoding="async"
        className={`w-auto max-w-full object-contain block select-none ${imgClassName}`}
      />
    </span>
  );
}

/**
 * Fine antique-gold South Indian diamond & lotus horizontal divider.
 */
export function SectionDivider({ align = 'center', tone = 'gold', className = '' }) {
  const stroke = tone === 'light' ? '#DFC797' : '#B18A45';
  const alignClass = align === 'left' ? 'justify-start' : 'justify-center';

  return (
    <div className={`flex items-center gap-3 ${alignClass} ${className}`} aria-hidden="true">
      {align === 'center' && (
        <span className="h-px w-12 sm:w-20 bg-gradient-to-r from-transparent to-gold/70" />
      )}
      <svg width="28" height="14" viewBox="0 0 28 14" fill="none" className="shrink-0">
        <path
          d="M14 1L18.5 7L14 13L9.5 7L14 1Z"
          stroke={stroke}
          strokeWidth="1.2"
          fill={stroke}
          fillOpacity="0.18"
        />
        <circle cx="3.5" cy="7" r="1.5" fill={stroke} fillOpacity="0.8" />
        <circle cx="24.5" cy="7" r="1.5" fill={stroke} fillOpacity="0.8" />
      </svg>
      <span className="h-px w-12 sm:w-20 bg-gradient-to-l from-transparent to-gold/70" />
    </div>
  );
}

/**
 * Decorative circular 45+ Years heritage seal medallion.
 */
export function HeritageSeal({ className = '' }) {
  return (
    <div
      className={`inline-flex items-center justify-center rounded-full bg-burgundy text-ivory p-2 shadow-heritage-lg border border-gold/60 ${className}`}
      aria-label="Over 45 years of sweet tradition"
    >
      <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-full border border-dashed border-gold/70 flex flex-col items-center justify-center text-center px-2">
        <span className="text-[9px] sm:text-[10px] tracking-[0.22em] uppercase text-gold-pale font-medium">
          Heritage
        </span>
        <span className="font-display text-3xl sm:text-4xl font-semibold text-ivory leading-none my-0.5">
          45<span className="text-gold-light">+</span>
        </span>
        <span className="text-[9px] sm:text-[10px] tracking-[0.18em] uppercase text-gold-pale leading-tight">
          Years of Trust
        </span>
      </div>
    </div>
  );
}

/**
 * Subtle South Indian ornamental corner flourish.
 */
export function CornerFlourish({ position = 'tl', className = '' }) {
  const rotation = {
    tl: '',
    tr: 'rotate-90',
    br: 'rotate-180',
    bl: '-rotate-90',
  }[position];

  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`${rotation} ${className}`}
    >
      <path d="M1 23V4C1 2.34315 2.34315 1 4 1H23" stroke="currentColor" strokeWidth="1.2" />
      <path d="M5 17V7C5 5.89543 5.89543 5 7 5H17" stroke="currentColor" strokeWidth="0.9" strokeOpacity="0.6" />
      <circle cx="5" cy="5" r="1.4" fill="currentColor" />
    </svg>
  );
}

