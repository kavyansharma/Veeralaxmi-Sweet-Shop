import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import { occasions } from '../data/occasions';
import { buildOccasionWhatsAppUrl } from '../config/siteConfig';
import { useCatalog } from '../context/CatalogContext';
import Reveal from './Reveal';
import { CornerFlourish, SectionDivider } from './Ornament';

export default function Specials() {
  const { storeSettings } = useCatalog();
  const featuredOccasions = occasions.filter((item) => item.featured);
  const secondaryOccasions = occasions.filter((item) => !item.featured);

  return (
    <section
      id="specials"
      className="relative py-20 sm:py-28 heritage-pattern-maroon text-ivory border-b border-gold/30 overflow-hidden"
    >
      {/* Top & bottom subtle gold framing */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        {/* Section Header */}
        <Reveal className="text-center max-w-2xl mx-auto">
          <p className="text-xs uppercase tracking-[0.26em] text-gold-pale font-medium mb-3">
            Special Occasions &amp; Gifting
          </p>
          <h2 className="font-display text-3xl sm:text-4xl lg:text-[2.75rem] font-semibold text-ivory leading-tight">
            Every Celebration Deserves Something Sweet
          </h2>
          <SectionDivider tone="light" className="my-5" />
          <p className="text-base sm:text-lg text-ivory/80 font-light leading-relaxed">
            From sacred wedding rituals and joyous festivals to family milestones and thoughtful
            corporate gifting, our traditional sweet assortments honour every moment worth
            celebrating.
          </p>
        </Reveal>

        {/* Featured Top Editorial Row: Weddings & Festivals */}
        <div className="mt-14 grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8">
          {featuredOccasions.map((occasion, idx) => (
            <Reveal key={occasion.id} delay={idx * 90} className="h-full">
              <article className="group relative flex flex-col bg-burgundy-deep/80 border border-gold/35 hover:border-gold/80 transition-all duration-300 overflow-hidden h-full">
                <CornerFlourish
                  position="tl"
                  className="absolute top-2.5 left-2.5 z-20 text-gold-pale/70 pointer-events-none"
                />
                <CornerFlourish
                  position="br"
                  className="absolute bottom-2.5 right-2.5 z-20 text-gold-pale/70 pointer-events-none"
                />

                <div className="relative aspect-[16/10] overflow-hidden bg-burgundy-deep">
                  <img
                    src={occasion.image}
                    alt={occasion.alt}
                    loading="lazy"
                    className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                  />
                  <div
                    className="absolute inset-0 bg-gradient-to-t from-burgundy-deep via-burgundy-deep/20 to-transparent"
                    aria-hidden="true"
                  />
                  <span className="absolute bottom-3 left-5 text-[11px] uppercase tracking-[0.22em] text-gold-pale font-medium">
                    {occasion.subtitle}
                  </span>
                </div>

                <div className="p-6 sm:p-8 flex flex-1 flex-col justify-between">
                  <div>
                    <h3 className="font-display text-2xl sm:text-3xl font-semibold text-ivory">
                      {occasion.title}
                    </h3>
                    <p className="mt-3 text-sm sm:text-base text-ivory/80 leading-relaxed font-light">
                      {occasion.description}
                    </p>
                  </div>

                  <div className="mt-6 pt-5 border-t border-gold/20">
                    {(() => {
                      const occasionUrl = buildOccasionWhatsAppUrl(
                        occasion.title,
                        storeSettings?.whatsapp_number
                      );
                      return occasionUrl ? (
                        <a
                          href={occasionUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 text-sm font-medium text-gold-pale hover:text-ivory tracking-wide transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-gold rounded-sm"
                        >
                          <span>Enquire for {occasion.title}</span>
                          <ArrowUpRight
                            className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                            aria-hidden="true"
                          />
                        </a>
                      ) : (
                        <button
                          type="button"
                          disabled
                          title="WhatsApp enquiry will be enabled once the store WhatsApp number is configured."
                          className="inline-flex items-center gap-2 text-sm font-medium text-ivory/45 tracking-wide cursor-not-allowed"
                        >
                          <span>WhatsApp Enquiry Unavailable</span>
                        </button>
                      );
                    })()}
                  </div>
                </div>
              </article>
            </Reveal>
          ))}
        </div>

        {/* Secondary Editorial Row: Family Celebrations, Birthdays, Corporate Gifting */}
        <div className="mt-6 lg:mt-8 grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8">
          {secondaryOccasions.map((occasion, idx) => (
            <Reveal key={occasion.id} delay={idx * 90} className="h-full">
              <article className="group flex flex-col bg-burgundy-deep/75 border border-gold/30 hover:border-gold/75 transition-all duration-300 overflow-hidden h-full">
                <div className="relative aspect-[4/3] overflow-hidden bg-burgundy-deep">
                  <img
                    src={occasion.image}
                    alt={occasion.alt}
                    loading="lazy"
                    className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                  />
                  <div
                    className="absolute inset-0 bg-gradient-to-t from-burgundy-deep/85 via-transparent to-transparent"
                    aria-hidden="true"
                  />
                </div>

                <div className="p-6 flex flex-1 flex-col justify-between">
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.2em] text-gold-pale/90 font-medium">
                      {occasion.subtitle}
                    </p>
                    <h3 className="mt-1.5 font-display text-xl sm:text-2xl font-semibold text-ivory">
                      {occasion.title}
                    </h3>
                    <p className="mt-2.5 text-sm text-ivory/80 leading-relaxed font-light">
                      {occasion.description}
                    </p>
                  </div>

                  <div className="mt-5 pt-4 border-t border-gold/20">
                    {(() => {
                      const occasionUrl = buildOccasionWhatsAppUrl(
                        occasion.title,
                        storeSettings?.whatsapp_number
                      );
                      return occasionUrl ? (
                        <a
                          href={occasionUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-gold-pale hover:text-ivory tracking-wide transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-gold rounded-sm"
                        >
                          <span>Enquire Now</span>
                          <ArrowUpRight
                            className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                            aria-hidden="true"
                          />
                        </a>
                      ) : (
                        <button
                          type="button"
                          disabled
                          title="WhatsApp enquiry will be enabled once the store WhatsApp number is configured."
                          className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-ivory/45 tracking-wide cursor-not-allowed"
                        >
                          <span>WhatsApp Unavailable</span>
                        </button>
                      );
                    })()}
                  </div>
                </div>
              </article>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

