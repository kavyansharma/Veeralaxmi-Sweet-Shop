import React from 'react';

/**
 * Traditional Tamil Nadu lamp & lotus inspired geometric brand emblem.
 */
export function BrandEmblem({ className = 'w-10 h-10', variant = 'maroon' }) {
  const isLight = variant === 'light';
  const outerFill = isLight ? '#651D2B' : '#42131D';
  const strokeColor = '#DFC797';
  const accentGold = '#B18A45';

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="64" height="64" rx="10" fill={outerFill} />
      <rect x="4" y="4" width="56" height="56" rx="7" stroke={accentGold} strokeWidth="1.4" />
      <rect
        x="8"
        y="8"
        width="48"
        height="48"
        rx="4"
        stroke={strokeColor}
        strokeOpacity="0.35"
        strokeWidth="0.9"
      />
      {/* Traditional South Indian vilakku flame / lotus silhouette */}
      <path
        d="M32 13C35.2 19.6 41 24.4 41 31.6C41 36.6 37 40.2 32 40.2C27 40.2 23 36.6 23 31.6C23 24.4 28.8 19.6 32 13Z"
        stroke={strokeColor}
        strokeWidth="1.6"
        fill="#651D2B"
      />
      <path
        d="M32 19.2C33.8 23.2 36.6 26.2 36.6 30.8C36.6 33.7 34.5 35.9 32 35.9C29.5 35.9 27.4 33.7 27.4 30.8C27.4 26.2 30.2 23.2 32 19.2Z"
        fill={accentGold}
      />
      {/* Brass lamp base / lotus petal arc */}
      <path
        d="M17.5 44.5C21.8 42.1 26.7 41.2 32 41.2C37.3 41.2 42.2 42.1 46.5 44.5C43.1 48.1 38 49.8 32 49.8C26 49.8 20.9 48.1 17.5 44.5Z"
        stroke={strokeColor}
        strokeWidth="1.5"
        fill="#651D2B"
      />
      <circle cx="32" cy="10.2" r="1.4" fill={strokeColor} />
      <circle cx="14.5" cy="32" r="1.3" fill={accentGold} />
      <circle cx="49.5" cy="32" r="1.3" fill={accentGold} />
    </svg>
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

