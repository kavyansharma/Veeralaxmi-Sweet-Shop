import React, { useEffect, useState, useCallback } from 'react';
import { Maximize2, X, ChevronLeft, ChevronRight } from 'lucide-react';
import { galleryItems } from '../data/gallery';
import Reveal from './Reveal';
import { SectionDivider } from './Ornament';

export default function Gallery() {
  const [activeIndex, setActiveIndex] = useState(null);

  const closeLightbox = useCallback(() => setActiveIndex(null), []);

  const showPrev = useCallback(() => {
    setActiveIndex((prev) =>
      prev === null ? null : (prev - 1 + galleryItems.length) % galleryItems.length
    );
  }, []);

  const showNext = useCallback(() => {
    setActiveIndex((prev) => (prev === null ? null : (prev + 1) % galleryItems.length));
  }, []);

  useEffect(() => {
    if (activeIndex === null) return;

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') closeLightbox();
      if (e.key === 'ArrowLeft') showPrev();
      if (e.key === 'ArrowRight') showNext();
    };

    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [activeIndex, closeLightbox, showPrev, showNext]);

  const aspectClassMap = {
    portrait: 'aspect-[4/5]',
    landscape: 'aspect-[4/3]',
    square: 'aspect-square',
  };

  const activeItem = activeIndex !== null ? galleryItems[activeIndex] : null;

  return (
    <section
      id="gallery"
      className="py-20 sm:py-28 bg-ivory-dark/55 border-b border-gold/20"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <Reveal className="text-center max-w-2xl mx-auto">
          <p className="text-xs uppercase tracking-[0.26em] text-gold-dark font-semibold mb-3">
            Photo Gallery
          </p>
          <h2 className="font-display text-3xl sm:text-4xl lg:text-[2.75rem] font-semibold text-burgundy leading-tight">
            A Glimpse Into Our Sweet World
          </h2>
          <SectionDivider className="my-5" />
          <p className="text-base sm:text-lg text-umber leading-relaxed">
            Warm trays of freshly made sweets, festive assortments, and the timeless sights of a
            traditional Tamil Nadu sweet counter.
          </p>
        </Reveal>

        {/* Editorial Masonry Layout */}
        <div className="mt-14 columns-1 sm:columns-2 lg:columns-3 gap-5 -mb-5">
          {galleryItems.map((item, index) => (
            <Reveal key={item.id} delay={(index % 3) * 80} className="break-inside-avoid mb-5">
              <figure className="group relative overflow-hidden border border-gold/30 bg-burgundy-deep shadow-sm hover:shadow-heritage transition-all duration-300">
                <button
                  type="button"
                  onClick={() => setActiveIndex(index)}
                  aria-label={`View larger photograph: ${item.title}`}
                  className="block w-full text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                >
                  <div className={`relative w-full overflow-hidden ${aspectClassMap[item.aspect] || 'aspect-[4/3]'}`}>
                    <img
                      src={item.image}
                      alt={item.alt}
                      loading="lazy"
                      className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                    />
                    <div
                      className="absolute inset-0 bg-gradient-to-t from-burgundy-deep/95 via-burgundy-deep/35 to-transparent opacity-85 group-hover:opacity-95 transition-opacity duration-300"
                      aria-hidden="true"
                    />
                    <span
                      className="absolute top-3 right-3 w-9 h-9 flex items-center justify-center bg-burgundy-deep/75 border border-gold/45 text-gold-pale opacity-90 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity duration-300"
                      aria-hidden="true"
                    >
                      <Maximize2 className="w-4 h-4" />
                    </span>

                    <figcaption className="absolute inset-x-0 bottom-0 p-5 text-ivory">
                      <span className="text-[10px] uppercase tracking-[0.22em] text-gold-pale font-medium">
                        {item.category}
                      </span>
                      <h3 className="font-display text-lg sm:text-xl font-semibold text-ivory mt-1">
                        {item.title}
                      </h3>
                      <p className="text-xs sm:text-sm text-ivory/80 mt-1 line-clamp-2 font-light">
                        {item.caption}
                      </p>
                    </figcaption>
                  </div>
                </button>
              </figure>
            </Reveal>
          ))}
        </div>
      </div>

      {/* Lightbox Modal */}
      {activeItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Gallery photo: ${activeItem.title}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-burgundy-deep/95 backdrop-blur-sm p-4 sm:p-8"
          onClick={closeLightbox}
        >
          <div
            className="relative max-w-4xl w-full bg-burgundy border border-gold/45 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Top Bar */}
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-gold/25 bg-burgundy-deep/70">
              <span className="text-xs uppercase tracking-[0.22em] text-gold-pale">
                {activeItem.category} &nbsp;·&nbsp; {activeIndex + 1} / {galleryItems.length}
              </span>
              <button
                type="button"
                onClick={closeLightbox}
                className="p-1.5 text-ivory/80 hover:text-ivory border border-gold/30 hover:border-gold rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                aria-label="Close gallery lightbox"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            {/* Image Container */}
            <div className="relative bg-burgundy-deep flex items-center justify-center max-h-[70vh]">
              <img
                src={activeItem.image}
                alt={activeItem.alt}
                className="max-h-[70vh] w-auto max-w-full object-contain"
              />

              <button
                type="button"
                onClick={showPrev}
                aria-label="Previous photograph"
                className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center bg-burgundy-deep/80 hover:bg-maroon text-ivory border border-gold/45 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
              >
                <ChevronLeft className="w-5 h-5" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={showNext}
                aria-label="Next photograph"
                className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center bg-burgundy-deep/80 hover:bg-maroon text-ivory border border-gold/45 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
              >
                <ChevronRight className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            {/* Caption */}
            <div className="px-6 py-4 bg-burgundy text-ivory border-t border-gold/25">
              <h3 className="font-display text-xl font-semibold text-ivory">{activeItem.title}</h3>
              <p className="text-sm text-ivory/80 mt-1 font-light">{activeItem.caption}</p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

