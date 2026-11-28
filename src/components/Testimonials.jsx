import React, { useState } from 'react';
import { ChevronLeft, ChevronRight, Quote, Info } from 'lucide-react';
import { testimonials } from '../data/testimonials';
import Reveal from './Reveal';
import { SectionDivider } from './Ornament';

export default function Testimonials() {
  const [currentIndex, setCurrentIndex] = useState(0);

  const handlePrev = () => {
    setCurrentIndex((prev) => (prev - 1 + testimonials.length) % testimonials.length);
  };

  const handleNext = () => {
    setCurrentIndex((prev) => (prev + 1) % testimonials.length);
  };

  const active = testimonials[currentIndex];

  return (
    <section
      id="testimonials"
      className="py-20 sm:py-28 bg-ivory-light border-b border-gold/20"
    >
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        <Reveal className="text-center max-w-2xl mx-auto">
          <p className="text-xs uppercase tracking-[0.26em] text-gold-dark font-semibold mb-3">
            Customer Voices
          </p>
          <h2 className="font-display text-3xl sm:text-4xl lg:text-[2.75rem] font-semibold text-burgundy leading-tight">
            Sweet Words From Our Customers
          </h2>
          <SectionDivider className="my-5" />

          {/* Clear Placeholder Disclosure Banner */}
          <div className="inline-flex items-center gap-2 px-4 py-2 bg-ivory border border-gold/40 text-xs text-umber-dark rounded-[2px]">
            <Info className="w-3.5 h-3.5 text-gold-dark shrink-0" aria-hidden="true" />
            <span>
              Example testimonials shown below — replace with real customer feedback in{' '}
              <code className="font-mono text-[11px] text-maroon">src/data/testimonials.js</code>.
            </span>
          </div>
        </Reveal>

        {/* Editorial Carousel */}
        <Reveal delay={100} className="mt-12">
          <div
            className="relative bg-white border border-gold/35 shadow-heritage p-7 sm:p-12 lg:p-14 gold-double-frame"
            aria-roledescription="carousel"
            aria-label="Customer testimonials showcase"
          >
            <div className="flex flex-col items-center text-center max-w-3xl mx-auto">
              {/* Transparent Label on Every Card */}
              <span className="inline-block px-3 py-1 bg-ivory-dark/80 border border-gold/40 text-[11px] font-medium tracking-wide text-umber-dark mb-6">
                {active.badge}
              </span>

              <Quote
                className="w-9 h-9 text-gold/70 mb-5 stroke-[1.4]"
                aria-hidden="true"
              />

              <blockquote className="font-serif italic text-xl sm:text-2xl lg:text-[1.7rem] text-burgundy leading-relaxed min-h-[7.5rem] sm:min-h-[6.5rem] flex items-center">
                “{active.quote}”
              </blockquote>

              <div className="mt-7 pt-5 border-t border-gold/25 w-full max-w-xs">
                <p className="font-display text-base sm:text-lg font-semibold text-maroon">
                  {active.author}
                </p>
                <p className="text-xs uppercase tracking-[0.18em] text-umber-light mt-1">
                  {active.occasion}
                </p>
              </div>
            </div>

            {/* Carousel Controls */}
            <div className="mt-9 flex items-center justify-center gap-4">
              <button
                type="button"
                onClick={handlePrev}
                aria-label="Previous example testimonial"
                className="w-10 h-10 flex items-center justify-center border border-gold/45 bg-ivory hover:bg-maroon text-burgundy hover:text-ivory transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>

              <div className="flex items-center gap-2.5" role="tablist" aria-label="Choose testimonial">
                {testimonials.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={idx === currentIndex}
                    aria-label={`View example testimonial ${idx + 1}`}
                    onClick={() => setCurrentIndex(idx)}
                    className={`h-2 transition-all duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-gold ${
                      idx === currentIndex ? 'w-8 bg-maroon' : 'w-2 bg-gold/45 hover:bg-gold'
                    }`}
                  />
                ))}
              </div>

              <button
                type="button"
                onClick={handleNext}
                aria-label="Next example testimonial"
                className="w-10 h-10 flex items-center justify-center border border-gold/45 bg-ivory hover:bg-maroon text-burgundy hover:text-ivory transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
              >
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

