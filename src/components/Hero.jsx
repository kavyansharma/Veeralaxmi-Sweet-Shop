import React from 'react';
import { ArrowRight, MessageCircle } from 'lucide-react';
import { CornerFlourish } from './Ornament';

export default function Hero() {
  return (
    <section
      id="home"
      className="relative overflow-hidden bg-burgundy-deep text-ivory"
      aria-label="Veeralakshmi Sweet Stall Heritage Hero"
    >
      {/* Full-bleed editorial photography */}
      <div className="absolute inset-0">
        <img
          src="/images/hero-sweets.jpg"
          alt="Traditional Tamil Nadu sweets including Mysore Pak, Jangiri, Laddu, Adhirasam, and Kaju Katli arranged on antique brass platters and fresh banana leaves"
          className="w-full h-full object-cover object-center scale-[1.01]"
          fetchPriority="high"
        />
        {/* Rich maroon & warm charcoal editorial gradient for crisp text contrast */}
        <div
          className="absolute inset-0 bg-gradient-to-r from-burgundy-deep/95 via-burgundy/80 to-burgundy-deep/45"
          aria-hidden="true"
        />
        <div
          className="absolute inset-0 bg-gradient-to-t from-burgundy-deep/90 via-transparent to-burgundy-deep/35"
          aria-hidden="true"
        />
      </div>

      {/* Subtle architectural gold frame inside hero */}
      <div
        className="pointer-events-none absolute inset-4 sm:inset-6 lg:inset-8 border border-gold/25 hidden sm:block"
        aria-hidden="true"
      >
        <CornerFlourish position="tl" className="absolute -top-0.5 -left-0.5 text-gold/70" />
        <CornerFlourish position="tr" className="absolute -top-0.5 -right-0.5 text-gold/70" />
        <CornerFlourish position="bl" className="absolute -bottom-0.5 -left-0.5 text-gold/70" />
        <CornerFlourish position="br" className="absolute -bottom-0.5 -right-0.5 text-gold/70" />
      </div>

      {/* Main Content */}
      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-24 sm:py-28 lg:py-36 min-h-[82vh] flex flex-col justify-center">
        <div className="max-w-2xl">
          {/* Heritage Eyebrow */}
          <div className="inline-flex items-center gap-2.5 sm:gap-3 mb-5 sm:mb-6">
            <span className="h-px w-6 sm:w-8 bg-gold shrink-0" aria-hidden="true" />
            <span className="text-[10px] sm:text-xs uppercase tracking-[0.18em] sm:tracking-[0.26em] text-gold-pale font-medium whitespace-nowrap">
              Tamil Nadu Traditional Sweet Shop
            </span>
          </div>

          {/* Headline */}
          <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl xl:text-[4.25rem] font-semibold text-ivory leading-[1.08] tracking-tight">
            45 Years of <span className="italic font-normal text-gold-pale">Sweet Tradition</span>
          </h1>

          {/* Delicate gold rule */}
          <div className="mt-6 mb-6 flex items-center gap-3" aria-hidden="true">
            <span className="h-px w-16 bg-gold/80" />
            <span className="w-2 h-2 rotate-45 border border-gold-pale bg-gold/30" />
            <span className="h-px w-8 bg-gold/40" />
          </div>

          {/* Subheading */}
          <p className="text-base sm:text-lg lg:text-xl text-ivory/90 font-light leading-relaxed max-w-xl">
            Bringing generations together with the timeless taste of tradition, love and freshly
            prepared sweets.
          </p>

          {/* CTA Buttons */}
          <div className="mt-9 flex flex-col sm:flex-row items-stretch sm:items-center gap-4">
            <a
              href="#sweets"
              className="inline-flex items-center justify-center gap-2.5 px-7 py-3.5 bg-gold hover:bg-gold-light text-burgundy-deep font-semibold text-sm tracking-wide rounded-sm transition-all duration-300 shadow-gold focus:outline-none focus-visible:ring-2 focus-visible:ring-ivory"
            >
              <span>Explore Our Sweets</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </a>

            <a
              href="#contact"
              className="inline-flex items-center justify-center gap-2.5 px-7 py-3.5 bg-burgundy/70 hover:bg-maroon text-ivory font-medium text-sm tracking-wide border border-gold/60 rounded-sm backdrop-blur-sm transition-all duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
            >
              <MessageCircle className="w-4 h-4 text-gold-pale" aria-hidden="true" />
              <span>Order Your Sweets</span>
            </a>
          </div>
        </div>
      </div>

      {/* Bottom Heritage Ribbon */}
      <div className="relative z-10 border-t border-gold/25 bg-burgundy-deep/85 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-6 text-center sm:text-left">
            <div className="flex items-center justify-center sm:justify-start gap-2.5">
              <span className="w-1.5 h-1.5 rotate-45 bg-gold shrink-0" aria-hidden="true" />
              <span className="text-xs sm:text-[13px] tracking-wide text-ivory/90">
                Over 45 Years of Traditional Sweet-Making
              </span>
            </div>
            <div className="flex items-center justify-center sm:justify-center gap-2.5">
              <span className="w-1.5 h-1.5 rotate-45 bg-gold shrink-0" aria-hidden="true" />
              <span className="text-xs sm:text-[13px] tracking-wide text-ivory/90">
                Freshly Prepared Authentic Tamil Nadu Recipes
              </span>
            </div>
            <div className="flex items-center justify-center sm:justify-end gap-2.5">
              <span className="w-1.5 h-1.5 rotate-45 bg-gold shrink-0" aria-hidden="true" />
              <span className="text-xs sm:text-[13px] tracking-wide text-ivory/90">
                Trusted by Generations for Every Celebration
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

