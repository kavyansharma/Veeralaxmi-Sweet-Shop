import React, { useEffect, useState } from 'react';
import { MapPin, Phone, Clock, MessageCircle, Navigation, ExternalLink } from 'lucide-react';
import {
  siteConfig,
  buildGeneralWhatsAppUrl,
  buildProductWhatsAppUrl,
  buildShopDirectionsUrl,
  buildShopMapsEmbedUrl,
  buildTelHref,
  resolveDisplayPhone,
} from '../config/siteConfig';
import { useCatalog } from '../context/CatalogContext';
import { formatPricePaise } from '../lib/catalogService';
import Reveal from './Reveal';
import { CornerFlourish, SectionDivider } from './Ornament';
import DeliveryPolicyCard from './DeliveryPolicyCard';

export default function Contact() {
  const { products, storeSettings, loading } = useCatalog();
  const [selectedProductId, setSelectedProductId] = useState('');

  useEffect(() => {
    if (products.length === 0) {
      setSelectedProductId('');
      return;
    }
    if (!products.some((p) => p.id === selectedProductId)) {
      setSelectedProductId(products[0].id);
    }
  }, [products, selectedProductId]);

  const liveWhatsAppNumber = storeSettings?.whatsapp_number;
  const generalWhatsAppUrl = buildGeneralWhatsAppUrl(liveWhatsAppNumber);
  const selectedProduct = products.find((p) => p.id === selectedProductId) || products[0] || null;
  const quickEnquiryUrl = selectedProduct
    ? buildProductWhatsAppUrl(
        selectedProduct.name,
        selectedProduct.defaultVariant?.label,
        liveWhatsAppNumber
      )
    : generalWhatsAppUrl;

  const shopLocationName = siteConfig.contact.shopLocationName;
  const displayAddress = storeSettings?.address_text?.trim() || shopLocationName;
  const openingHours = storeSettings?.opening_hours_text?.trim() || siteConfig.contact.openingHours;
  const phone = resolveDisplayPhone(storeSettings?.contact_phone);
  const telHref = buildTelHref(phone);
  const isDialable = telHref.startsWith('tel:');

  const googleMapsEmbedUrl = buildShopMapsEmbedUrl(storeSettings);
  const googleMapsDirectionsUrl = buildShopDirectionsUrl(storeSettings);
  const googleMapsLocationUrl = siteConfig.contact.googleMapsLocationUrl;

  return (
    <section
      id="contact"
      className="py-20 sm:py-28 heritage-pattern-ivory"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <Reveal className="text-center max-w-2xl mx-auto">
          <p className="text-xs uppercase tracking-[0.26em] text-gold-dark font-semibold mb-3">
            Visit &amp; Order
          </p>
          <h2 className="font-display text-3xl sm:text-4xl lg:text-[2.75rem] font-semibold text-burgundy leading-tight">
            Visit Us &amp; Taste Tradition
          </h2>
          <SectionDivider className="my-5" />
          <p className="text-base sm:text-lg text-umber leading-relaxed">
            Step into our sweet stall for freshly prepared traditional sweets or send your order
            enquiry directly via WhatsApp.
          </p>
        </Reveal>

        {/* Delivery Charges & Information */}
        <Reveal delay={60} className="mt-10">
          <DeliveryPolicyCard
            variant="section"
            maxDistanceKm={
              Number(storeSettings?.max_delivery_distance_km) > 0
                ? Number(storeSettings.max_delivery_distance_km)
                : 30
            }
          />
        </Reveal>

        <div className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Left: Heritage Shop Contact Information Card */}
          <Reveal className="lg:col-span-5 flex">
            <div className="relative w-full bg-maroon text-ivory p-7 sm:p-10 border border-gold/45 shadow-heritage-lg flex flex-col justify-between">
              <CornerFlourish
                position="tl"
                className="absolute top-2.5 left-2.5 text-gold-pale/60 pointer-events-none"
              />
              <CornerFlourish
                position="br"
                className="absolute bottom-2.5 right-2.5 text-gold-pale/60 pointer-events-none"
              />

              <div>
                <p className="text-[11px] uppercase tracking-[0.24em] text-gold-pale font-medium">
                  {siteConfig.tagline}
                </p>
                <h3 className="font-display text-2xl sm:text-3xl font-semibold text-ivory mt-1.5">
                  {shopLocationName}
                </h3>

                <div className="w-12 h-px bg-gold/60 my-6" aria-hidden="true" />

                <dl className="space-y-6">
                  <div className="flex items-start gap-4">
                    <div className="w-10 h-10 shrink-0 flex items-center justify-center border border-gold/40 bg-burgundy text-gold-pale">
                      <MapPin className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <div>
                      <dt className="text-xs uppercase tracking-[0.18em] text-gold-pale font-medium">
                        Shop Location
                      </dt>
                      <dd className="mt-1 text-sm sm:text-base text-ivory/90 leading-relaxed">
                        <a
                          href={googleMapsLocationUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hover:text-gold-pale underline-offset-4 hover:underline transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-gold rounded-[2px]"
                        >
                          {displayAddress}
                        </a>
                      </dd>
                    </div>
                  </div>

                  <div className="flex items-start gap-4">
                    <div className="w-10 h-10 shrink-0 flex items-center justify-center border border-gold/40 bg-burgundy text-gold-pale">
                      <Phone className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <div>
                      <dt className="text-xs uppercase tracking-[0.18em] text-gold-pale font-medium">
                        Phone
                      </dt>
                      <dd className="mt-1 text-sm sm:text-base text-ivory/90">
                        {isDialable ? (
                          <a
                            href={telHref}
                            aria-label={`Call ${shopLocationName} at ${phone}`}
                            className="hover:text-gold-pale underline-offset-4 hover:underline transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-gold rounded-[2px]"
                          >
                            {phone}
                          </a>
                        ) : (
                          phone
                        )}
                      </dd>
                    </div>
                  </div>

                  <div className="flex items-start gap-4">
                    <div className="w-10 h-10 shrink-0 flex items-center justify-center border border-gold/40 bg-burgundy text-gold-pale">
                      <Clock className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <div>
                      <dt className="text-xs uppercase tracking-[0.18em] text-gold-pale font-medium">
                        Opening Hours
                      </dt>
                      <dd className="mt-1 text-sm sm:text-base text-ivory/90">{openingHours}</dd>
                    </div>
                  </div>
                </dl>
              </div>

              {/* Direct Call & Directions Actions */}
              <div className="mt-9 pt-6 border-t border-gold/25 flex flex-col gap-3">
                <a
                  href={googleMapsDirectionsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3.5 bg-gold hover:bg-gold-light text-burgundy-deep font-semibold text-sm tracking-wide rounded-[2px] transition-colors shadow-gold focus:outline-none focus-visible:ring-2 focus-visible:ring-ivory"
                >
                  <Navigation className="w-4 h-4" aria-hidden="true" />
                  <span>Get Directions</span>
                </a>

                <a
                  href={telHref}
                  title={isDialable ? `Call ${phone}` : undefined}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 bg-burgundy hover:bg-burgundy-deep text-ivory text-xs sm:text-sm font-medium border border-gold/45 rounded-[2px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                >
                  <Phone className="w-4 h-4 text-gold-pale" aria-hidden="true" />
                  <span>Call {phone}</span>
                </a>
              </div>
            </div>
          </Reveal>

          {/* Right: Single WhatsApp Sweet Enquiry + Interactive Shop Location Map */}
          <Reveal delay={100} className="lg:col-span-7 flex flex-col gap-6">
            {/* WhatsApp Enquiry Section (Single WhatsApp Enquiry button) */}
            <div className="bg-white border border-gold/30 p-6 sm:p-7 shadow-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-display text-xl sm:text-2xl font-semibold text-burgundy">
                  WhatsApp Enquiry
                </h3>
                {isDialable && (
                  <a
                    href={telHref}
                    className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-maroon hover:text-burgundy underline-offset-4 hover:underline"
                    aria-label={`Contact number ${phone}`}
                  >
                    <Phone className="w-3.5 h-3.5 text-gold-dark" aria-hidden="true" />
                    <span>{phone}</span>
                  </a>
                )}
              </div>
              <p className="text-sm text-umber mt-1.5">
                Select a sweet or savoury below to open WhatsApp with a ready-to-send enquiry
                message.
              </p>

              <div className="mt-5 flex flex-col sm:flex-row gap-3">
                {products.length > 0 ? (
                  <>
                    <label htmlFor="quick-sweet-select" className="sr-only">
                      Choose a sweet or savoury
                    </label>
                    <select
                      id="quick-sweet-select"
                      value={selectedProduct?.id || ''}
                      onChange={(e) => setSelectedProductId(e.target.value)}
                      className="flex-1 px-4 py-3 bg-ivory-light border border-gold/40 text-burgundy text-sm font-medium rounded-[2px] focus:outline-none focus:ring-2 focus:ring-gold focus:border-gold"
                    >
                      {products.map((item) => {
                        const variant = item.defaultVariant;
                        const priceText = variant ? formatPricePaise(variant.price_paise) : null;
                        const suffix = [variant?.label, priceText].filter(Boolean).join(' — ');
                        return (
                          <option key={item.id} value={item.id}>
                            {suffix ? `${item.name} (${suffix})` : item.name}
                          </option>
                        );
                      })}
                    </select>
                  </>
                ) : (
                  <p className="flex-1 px-4 py-3 bg-ivory-light border border-gold/30 text-umber text-sm rounded-[2px]">
                    {loading
                      ? 'Loading available sweets…'
                      : 'Send a direct WhatsApp message to enquire about today’s freshly prepared sweets.'}
                  </p>
                )}

                {quickEnquiryUrl ? (
                  <a
                    href={quickEnquiryUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="contact-whatsapp-enquiry"
                    className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-maroon hover:bg-burgundy text-ivory text-sm font-medium border border-gold/50 rounded-[2px] transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                  >
                    <MessageCircle className="w-4 h-4 text-gold-pale" aria-hidden="true" />
                    <span>WhatsApp Enquiry</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    disabled
                    title="WhatsApp enquiry will be enabled once the store WhatsApp number is configured."
                    className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-ivory-dark text-umber-light text-sm font-medium border border-gold/25 rounded-[2px] whitespace-nowrap cursor-not-allowed"
                  >
                    <MessageCircle className="w-4 h-4 text-umber-light" aria-hidden="true" />
                    <span>WhatsApp Unavailable</span>
                  </button>
                )}
              </div>
            </div>

            {/* Interactive Shop Location Map */}
            <div
              id="map-embed-frame"
              className="flex-1 min-h-[320px] sm:min-h-[360px] bg-white border border-gold/35 shadow-sm overflow-hidden flex flex-col"
            >
              <div className="px-5 py-3.5 bg-ivory-light border-b border-gold/25 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <MapPin className="w-4 h-4 text-maroon shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-[10px] uppercase tracking-[0.2em] text-gold-dark font-semibold">
                      Shop Location
                    </p>
                    <p className="font-display text-base sm:text-lg font-semibold text-burgundy truncate">
                      {shopLocationName}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href={googleMapsDirectionsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="shop-location-directions"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-maroon hover:bg-burgundy text-ivory text-xs font-medium border border-gold/50 rounded-[2px] transition-colors"
                  >
                    <Navigation className="w-3.5 h-3.5 text-gold-pale" aria-hidden="true" />
                    <span>Get Directions</span>
                  </a>
                  <a
                    href={googleMapsLocationUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Open ${shopLocationName} in Google Maps`}
                    className="inline-flex items-center gap-1 px-2.5 py-2 bg-white hover:bg-ivory text-burgundy text-xs font-medium border border-gold/40 rounded-[2px] transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-gold-dark" aria-hidden="true" />
                    <span className="hidden sm:inline">Maps</span>
                  </a>
                </div>
              </div>

              <iframe
                title={`${shopLocationName} — Interactive Google Map`}
                src={googleMapsEmbedUrl}
                className="w-full flex-1 min-h-[280px] sm:min-h-[320px] border-0"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                allowFullScreen
              />
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
