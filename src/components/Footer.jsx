import React from 'react';
import { Instagram, Facebook, MessageCircle, MapPin, Phone, Clock } from 'lucide-react';
import {
  siteConfig,
  buildGeneralWhatsAppUrl,
  buildTelHref,
  isConfiguredUrl,
  resolveDisplayPhone,
} from '../config/siteConfig';
import { useCatalog } from '../context/CatalogContext';
import { BrandLogo } from './Ornament';

export default function Footer({ isProductDetail = false, onNavigateSection }) {
  const { storeSettings } = useCatalog();
  const currentYear = new Date().getFullYear();
  const hasInstagram = isConfiguredUrl(siteConfig.social.instagram);
  const hasFacebook = isConfiguredUrl(siteConfig.social.facebook);
  const whatsappUrl = buildGeneralWhatsAppUrl(storeSettings?.whatsapp_number);
  const phone = resolveDisplayPhone(storeSettings?.contact_phone);
  const telHref = buildTelHref(phone);
  const isDialable = telHref.startsWith('tel:');

  const handleFooterNav = (e, id) => {
    if (isProductDetail && onNavigateSection) {
      e.preventDefault();
      onNavigateSection(id);
    }
  };

  return (
    <footer className="bg-burgundy text-ivory border-t-2 border-gold/60">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-10 lg:gap-8">
          {/* Brand Column */}
          <div className="lg:col-span-4">
            <a
              href={isProductDetail ? '/#home' : '#home'}
              onClick={(e) => handleFooterNav(e, 'home')}
              className="inline-flex flex-col items-start gap-3 group"
              aria-label="Veeralakshmi Sweet Stall — Home"
            >
              <BrandLogo
                variant="on-dark"
                imgClassName="h-12 sm:h-14"
                className="transition-transform duration-300 group-hover:scale-[1.02]"
              />
              <div>
                <p className="font-display text-xl font-semibold text-ivory leading-tight">
                  {siteConfig.brandName}
                </p>
                <p className="text-[11px] uppercase tracking-[0.2em] text-gold-pale mt-0.5">
                  {siteConfig.tagline}
                </p>
              </div>
            </a>

            <p className="mt-5 text-sm text-ivory/75 leading-relaxed max-w-sm font-light">
              A traditional Tamil Nadu sweet stall bringing generations together with freshly
              prepared heritage sweets, timeless recipes, and warm family hospitality for over 45
              years.
            </p>
          </div>

          {/* Navigation Column */}
          <div className="lg:col-span-2">
            <h3 className="font-display text-base font-semibold text-gold-pale tracking-wide mb-4">
              Explore
            </h3>
            <ul className="space-y-2.5">
              {siteConfig.navigation.map((item) => (
                <li key={item.id}>
                  <a
                    href={isProductDetail ? `/${item.href}` : item.href}
                    onClick={(e) => handleFooterNav(e, item.id)}
                    className="text-sm text-ivory/80 hover:text-gold-pale transition-colors"
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* Contact Placeholders Column */}
          <div className="lg:col-span-3">
            <h3 className="font-display text-base font-semibold text-gold-pale tracking-wide mb-4">
              Visit Our Stall
            </h3>
            <ul className="space-y-3 text-sm text-ivory/80 font-light">
              <li className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-gold-pale shrink-0 mt-0.5" aria-hidden="true" />
                <a
                  href={siteConfig.contact.googleMapsLocationUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-gold-pale underline-offset-4 hover:underline transition-colors"
                >
                  {storeSettings?.address_text?.trim() || siteConfig.contact.shopLocationName}
                </a>
              </li>
              <li className="flex items-start gap-2.5">
                <Phone className="w-4 h-4 text-gold-pale shrink-0 mt-0.5" aria-hidden="true" />
                {isDialable ? (
                  <a
                    href={telHref}
                    aria-label={`Call ${siteConfig.brandName} at ${phone}`}
                    className="hover:text-gold-pale underline-offset-4 hover:underline transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-gold rounded-[2px]"
                  >
                    {phone}
                  </a>
                ) : (
                  <span>{phone}</span>
                )}
              </li>
              <li className="flex items-start gap-2.5">
                <Clock className="w-4 h-4 text-gold-pale shrink-0 mt-0.5" aria-hidden="true" />
                <span>{siteConfig.contact.openingHours}</span>
              </li>
            </ul>
          </div>

          {/* Connect Column */}
          <div className="lg:col-span-3">
            <h3 className="font-display text-base font-semibold text-gold-pale tracking-wide mb-4">
              Connect &amp; Order
            </h3>
            <div className="flex flex-col gap-3">
              {whatsappUrl ? (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2.5 px-4 py-2.5 bg-maroon hover:bg-maroon-light border border-gold/45 text-ivory text-sm font-medium rounded-[2px] transition-colors w-fit"
                >
                  <MessageCircle className="w-4 h-4 text-gold-pale" aria-hidden="true" />
                  <span>Order on WhatsApp</span>
                </a>
              ) : (
                <button
                  type="button"
                  disabled
                  title="WhatsApp ordering will be enabled once the store WhatsApp number is configured."
                  className="inline-flex items-center gap-2.5 px-4 py-2.5 bg-burgundy-deep/60 border border-gold/20 text-ivory/50 text-sm font-medium rounded-[2px] w-fit cursor-not-allowed"
                >
                  <MessageCircle className="w-4 h-4 text-ivory/40" aria-hidden="true" />
                  <span>WhatsApp Unavailable</span>
                </button>
              )}

              <div className="mt-2 flex items-center gap-3">
                <a
                  href={hasInstagram ? siteConfig.social.instagram : '#contact'}
                  target={hasInstagram ? '_blank' : undefined}
                  rel={hasInstagram ? 'noopener noreferrer' : undefined}
                  aria-label="Instagram (editable placeholder)"
                  title={
                    hasInstagram
                      ? 'Follow on Instagram'
                      : `Instagram placeholder: ${siteConfig.social.instagram}`
                  }
                  className="inline-flex items-center gap-2 px-3 py-2 border border-gold/30 hover:border-gold text-ivory/80 hover:text-gold-pale text-xs transition-colors"
                >
                  <Instagram className="w-4 h-4" aria-hidden="true" />
                  <span>Instagram</span>
                </a>

                <a
                  href={hasFacebook ? siteConfig.social.facebook : '#contact'}
                  target={hasFacebook ? '_blank' : undefined}
                  rel={hasFacebook ? 'noopener noreferrer' : undefined}
                  aria-label="Facebook (editable placeholder)"
                  title={
                    hasFacebook
                      ? 'Follow on Facebook'
                      : `Facebook placeholder: ${siteConfig.social.facebook}`
                  }
                  className="inline-flex items-center gap-2 px-3 py-2 border border-gold/30 hover:border-gold text-ivory/80 hover:text-gold-pale text-xs transition-colors"
                >
                  <Facebook className="w-4 h-4" aria-hidden="true" />
                  <span>Facebook</span>
                </a>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Copyright Strip */}
        <div className="mt-12 pt-6 border-t border-gold/25 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-ivory/65">
          <p>
            &copy; {currentYear} {siteConfig.brandName}. All rights reserved.
          </p>
          <p className="tracking-[0.16em] uppercase text-gold-pale/80 text-[11px]">
            {siteConfig.tagline}
          </p>
        </div>
      </div>
    </footer>
  );
}

