import React from 'react';
import {
  Clock,
  Flame,
  Wheat,
  Sparkles,
  HeartHandshake,
  BookOpen,
} from 'lucide-react';
import Reveal from './Reveal';
import { SectionDivider } from './Ornament';

const features = [
  {
    number: '01',
    icon: Clock,
    title: '45+ Years of Experience',
    description:
      'More than four decades of dedicated craftsmanship, mastering the delicate balance of heat, texture, and aroma in every batch.',
  },
  {
    number: '02',
    icon: Flame,
    title: 'Traditional Taste',
    description:
      'Authentic South Indian flavours rooted in Tamil Nadu culinary heritage — rich, comforting, and unmistakable from the very first bite.',
  },
  {
    number: '03',
    icon: Wheat,
    title: 'Quality Ingredients',
    description:
      'Carefully selected gram flour, aromatic ghee, pure jaggery, fragrant cardamom, and handpicked nuts for honest, dependable quality.',
  },
  {
    number: '04',
    icon: Sparkles,
    title: 'Freshly Prepared Sweets',
    description:
      'Prepared in fresh traditional batches so every Mysore Pak, Jangiri, Laddu, and Murukku reaches your home at its crisp, fragrant best.',
  },
  {
    number: '05',
    icon: HeartHandshake,
    title: 'Customer Trust',
    description:
      'Built quietly over generations of returning families who count on us for daily treats, auspicious offerings, and grand celebrations.',
  },
  {
    number: '06',
    icon: BookOpen,
    title: 'Traditional Recipes',
    description:
      'Preserving time-honoured methods and original proportions without shortcuts, keeping classic flavours faithful to their roots.',
  },
];

export default function WhyChooseUs() {
  return (
    <section
      id="why-choose-us"
      className="py-20 sm:py-28 heritage-pattern-ivory border-b border-gold/20"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <Reveal className="text-center max-w-2xl mx-auto">
          <p className="text-xs uppercase tracking-[0.26em] text-gold-dark font-semibold mb-3">
            Our Promise
          </p>
          <h2 className="font-display text-3xl sm:text-4xl lg:text-[2.75rem] font-semibold text-burgundy leading-tight">
            Why Generations Choose Us
          </h2>
          <SectionDivider className="my-5" />
          <p className="text-base sm:text-lg text-umber leading-relaxed">
            True heritage is earned through unwavering care, honest ingredients, and respect for
            every customer who walks through our doors.
          </p>
        </Reveal>

        {/* Heritage Architectural Ledger Grid (seamless 1px antique-gold dividers at all breakpoints) */}
        <Reveal delay={100} className="mt-14">
          <div className="border border-gold/40 bg-gold/30 shadow-heritage">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-px">
              {features.map((feature) => {
                const Icon = feature.icon;
                return (
                  <div
                    key={feature.number}
                    className="group p-7 sm:p-9 bg-ivory-light hover:bg-ivory transition-colors duration-300"
                  >
                    <div className="flex items-center justify-between mb-6">
                      <div className="w-12 h-12 flex items-center justify-center border border-gold/45 bg-ivory text-maroon group-hover:bg-maroon group-hover:text-gold-pale transition-colors duration-300">
                        <Icon className="w-5 h-5 stroke-[1.75]" aria-hidden="true" />
                      </div>
                      <span className="font-serif text-lg tracking-[0.15em] text-gold-dark/80 font-medium">
                        {feature.number}
                      </span>
                    </div>

                    <h3 className="font-display text-xl sm:text-2xl font-semibold text-burgundy group-hover:text-maroon transition-colors">
                      {feature.title}
                    </h3>

                    <div
                      className="w-8 h-px bg-gold/60 my-3.5 transition-all duration-300 group-hover:w-14"
                      aria-hidden="true"
                    />

                    <p className="text-sm sm:text-[15px] text-umber leading-relaxed">
                      {feature.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

