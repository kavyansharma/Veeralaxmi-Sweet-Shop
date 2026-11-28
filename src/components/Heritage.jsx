import React from 'react';
import Reveal from './Reveal';
import { HeritageSeal, SectionDivider } from './Ornament';

export default function Heritage() {
  return (
    <section
      id="our-story"
      className="relative py-20 sm:py-28 heritage-pattern-ivory border-b border-gold/20"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">
          {/* Editorial Photography Column */}
          <Reveal className="lg:col-span-5 relative">
            <div className="relative mx-auto max-w-md lg:max-w-none">
              {/* Decorative antique-gold offset frame */}
              <div
                className="hidden sm:block absolute -top-4 -left-4 right-4 bottom-4 border border-gold/50 pointer-events-none"
                aria-hidden="true"
              />
              <div className="relative overflow-hidden border border-gold/40 bg-burgundy-deep shadow-heritage-lg">
                <img
                  src="/images/heritage-craft.jpg"
                  alt="Traditional South Indian sweet preparation featuring golden ghee Mysore Pak in a brass tray beside a bronze uruli, cardamom pods, and roasted cashews"
                  className="w-full aspect-[4/5] object-cover"
                  loading="lazy"
                />
                <div
                  className="absolute inset-0 bg-gradient-to-t from-burgundy-deep/30 via-transparent to-transparent pointer-events-none"
                  aria-hidden="true"
                />
              </div>

              {/* Overlapping 45+ Years Heritage Seal */}
              <div className="absolute -bottom-6 right-4 sm:-right-6 z-10">
                <HeritageSeal />
              </div>
            </div>
          </Reveal>

          {/* Brand Story Column */}
          <Reveal delay={120} className="lg:col-span-7 pt-4 lg:pt-0">
            <p className="text-xs uppercase tracking-[0.26em] text-gold-dark font-semibold mb-3">
              Our Story
            </p>
            <h2 className="font-display text-3xl sm:text-4xl lg:text-[2.75rem] font-semibold text-burgundy leading-[1.16]">
              45 Years of Tradition, Taste &amp; Trust
            </h2>

            <SectionDivider align="left" className="my-6" />

            <div className="space-y-5 text-umber-dark text-base sm:text-[17px] leading-[1.8] font-normal">
              <p>
                For over 45 years, <strong className="font-semibold text-burgundy">Veeralakshmi Sweet Stall</strong>{' '}
                has been a warm, familiar part of family life — where the fragrance of warm ghee,
                roasted cashews, jaggery, and freshly crushed cardamom greets every visitor at the
                counter.
              </p>

              <p>
                In Tamil Nadu, sweets are never merely confections; they mark joyful beginnings,
                auspicious festivals, cherished reunions, and moments of gratitude shared among
                loved ones. Guided by time-honoured sweet-making methods and carefully preserved
                traditional recipes, every batch is crafted with patience, honesty, and respect for
                authentic flavour.
              </p>

              <p>
                What began as a commitment to honest ingredients and genuine taste has grown into
                something far more enduring: the trust of generations who return not only for the
                sweetness of our Mysore Pak, Jangiri, Adhirasam, and Halwa, but for the comfort of
                tradition kept faithfully alive.
              </p>
            </div>

            {/* Editorial Heritage Pillars Strip */}
            <div className="mt-10 pt-8 border-t border-gold/30 grid grid-cols-1 sm:grid-cols-3 gap-6">
              <div>
                <p className="font-display text-2xl font-semibold text-maroon">45+ Years</p>
                <p className="text-sm text-umber mt-1 leading-relaxed">
                  Serving families with steadfast warmth and heritage craft.
                </p>
              </div>
              <div>
                <p className="font-display text-2xl font-semibold text-maroon">Authentic</p>
                <p className="text-sm text-umber mt-1 leading-relaxed">
                  Time-honoured Tamil Nadu recipes preserved without shortcuts.
                </p>
              </div>
              <div>
                <p className="font-display text-2xl font-semibold text-maroon">Fresh Daily</p>
                <p className="text-sm text-umber mt-1 leading-relaxed">
                  Prepared with quality ingredients for pure, memorable flavour.
                </p>
              </div>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

