/**
 * Centralized editable configuration for Veeralakshmi Sweet Stall.
 * Update the placeholder values below with the shop's live details.
 */

export const WHATSAPP_NUMBER = '+919894616191';

/**
 * Confirmed shop origin & road-distance delivery policy for Veeralakshmi Sweet Stall.
 *
 * Rules:
 * - Shop origin: VeeraLakshmi Tea and Sweet Stall (9.5114384, 78.0939178)
 * - Road distance up to and including 10 km:             ₹20 (2000 paise)
 * - Road distance above 10 km and up to 30 km:           ₹50 (5000 paise)
 * - Road distance above 30 km:                           Delivery unavailable
 * - Product subtotal strictly above ₹1,000 (> 100000p):  FREE DELIVERY (ONLY within 30 km)
 */
export const SHOP_ORIGIN = {
  shopName: 'VeeraLakshmi Tea and Sweet Stall',
  latitude: 9.5114384,
  longitude: 78.0939178,
  maxDeliveryDistanceKm: 30,
};

export const DELIVERY_POLICY = {
  maxDistanceKm: SHOP_ORIGIN.maxDeliveryDistanceKm,
  freeDeliveryAbovePaise: 100000,
  freeDeliveryThresholdLabel: '₹1,000',
  freeDeliveryNotice: 'Free delivery on orders above ₹1,000 (within 30 km)',
  unavailableBeyondNotice: 'Delivery unavailable beyond 30 km',
  bands: [
    {
      id: 'within-10-km',
      name: 'Up to 10 km',
      maxKm: 10,
      feePaise: 2000,
      feeLabel: '₹20',
      description: 'Road distance up to and including 10 km',
    },
    {
      id: 'within-30-km',
      name: '10 km – 30 km',
      maxKm: 30,
      feePaise: 5000,
      feeLabel: '₹50',
      description: 'Road distance above 10 km and up to 30 km',
    },
  ],
};

/**
 * Evaluates road-distance delivery eligibility & fee in paise strictly from
 * verified road distance (meters) and eligible product subtotal (before delivery).
 *
 * Returns { serviceable, deliveryFeePaise, baseDeliveryFeePaise, freeDeliveryApplied, bandName, reason }.
 */
export function calculateRoadDeliveryFee({
  fulfillmentType = 'delivery',
  distanceMeters = null,
  subtotalPaise = 0,
  maxDistanceKm = DELIVERY_POLICY.maxDistanceKm,
}) {
  if (fulfillmentType === 'pickup') {
    return {
      serviceable: true,
      deliveryFeePaise: 0,
      baseDeliveryFeePaise: 0,
      freeDeliveryApplied: false,
      bandName: 'Store Pickup',
      reason: null,
    };
  }

  if (typeof distanceMeters !== 'number' || !Number.isFinite(distanceMeters) || distanceMeters < 0) {
    return {
      serviceable: false,
      deliveryFeePaise: null,
      baseDeliveryFeePaise: null,
      freeDeliveryApplied: false,
      bandName: null,
      reason: 'Please verify your delivery location to calculate road distance.',
    };
  }

  const roundedMeters = Math.round(distanceMeters);
  const maxMeters = Math.round(Number(maxDistanceKm || 30) * 1000);
  const safeSubtotal =
    typeof subtotalPaise === 'number' && Number.isFinite(subtotalPaise) && subtotalPaise > 0
      ? Math.round(subtotalPaise)
      : 0;

  // Strictly reject deliveries beyond 30 km EVEN IF subtotal > ₹1,000
  if (roundedMeters > maxMeters) {
    const distanceKm = (roundedMeters / 1000).toFixed(1);
    return {
      serviceable: false,
      deliveryFeePaise: null,
      baseDeliveryFeePaise: null,
      freeDeliveryApplied: false,
      bandName: null,
      reason: `Delivery is unavailable beyond ${maxDistanceKm} km (road distance: ${distanceKm} km). Free delivery on orders above ₹1,000 applies only within ${maxDistanceKm} km.`,
    };
  }

  const baseDeliveryFeePaise = roundedMeters <= 10000 ? 2000 : 5000;
  const bandName = roundedMeters <= 10000 ? 'Within 10 km' : 'Within 30 km';
  const freeDeliveryApplied = safeSubtotal > DELIVERY_POLICY.freeDeliveryAbovePaise;
  const deliveryFeePaise = freeDeliveryApplied ? 0 : baseDeliveryFeePaise;

  return {
    serviceable: true,
    deliveryFeePaise,
    baseDeliveryFeePaise,
    freeDeliveryApplied,
    bandName,
    reason: null,
  };
}

/**
 * Evaluates free-delivery eligibility strictly on product subtotal > threshold.
 */
export function getFreeDeliveryStatus(
  subtotalPaise = 0,
  thresholdPaise = DELIVERY_POLICY.freeDeliveryAbovePaise
) {
  const safeSubtotal =
    typeof subtotalPaise === 'number' && Number.isFinite(subtotalPaise) && subtotalPaise > 0
      ? subtotalPaise
      : 0;
  const qualifies = thresholdPaise !== null && safeSubtotal > thresholdPaise;
  const gapToThresholdPaise =
    thresholdPaise !== null && safeSubtotal < thresholdPaise ? thresholdPaise - safeSubtotal : 0;
  const isExactlyAtThreshold = thresholdPaise !== null && safeSubtotal === thresholdPaise;

  return {
    qualifies,
    thresholdPaise,
    gapToThresholdPaise,
    isExactlyAtThreshold,
  };
}

export const siteConfig = {
  brandName: 'Veeralakshmi Sweet Stall',
  tagline: '45 Years of Sweet Tradition',
  yearsOfHeritage: '45+',
  whatsappNumber: WHATSAPP_NUMBER,

  // Editable shop contact details — confirmed shop location, phone & Google Maps links
  contact: {
    shopLocationName: 'VeeraLakshmi Tea and Sweet Stall',
    address: 'VeeraLakshmi Tea and Sweet Stall',
    phone: '9894616191',
    openingHours: '[ADD OPENING HOURS]',
    googleMapsLocationUrl:
      'https://www.google.com/maps/search/VeeraLakshmi+Tea+and+Sweet+Stall/@9.5114384,78.0939178,17z',
    googleMapsEmbedUrl:
      'https://maps.google.com/maps?q=9.5114384,78.0939178&hl=en&z=17&output=embed',
    googleMapsDirectionsUrl:
      'https://www.google.com/maps/dir/?api=1&destination=9.5114384,78.0939178',
  },

  // Editable social links — replace with live profiles when ready
  social: {
    instagram: '[ADD INSTAGRAM URL]',
    facebook: '[ADD FACEBOOK URL]',
  },

  // Configurable provisional payment methods (subject to final client approval before online gateway integration)
  provisionalPaymentMethods: {
    delivery: {
      code: 'pay_on_delivery',
      label: 'Pay on Delivery',
      badge: 'Provisional Payment Method',
      description:
        'Pay via cash or UPI when your freshly prepared sweets arrive. Final payment options will be confirmed by the store.',
    },
    pickup: {
      code: 'pay_at_pickup',
      label: 'Pay at Store Pickup',
      badge: 'Provisional Payment Method',
      description:
        'Pay directly at the Veeralakshmi Sweet Stall counter when collecting your order.',
    },
  },

  navigation: [
    { label: 'Home', href: '#home', id: 'home' },
    { label: 'Our Story', href: '#our-story', id: 'our-story' },
    { label: 'Sweets', href: '#sweets', id: 'sweets' },
    { label: 'Specials', href: '#specials', id: 'specials' },
    { label: 'Gallery', href: '#gallery', id: 'gallery' },
    { label: 'Contact', href: '#contact', id: 'contact' },
  ],
};

/**
 * Resolves a usable WhatsApp phone number in international format (digits only,
 * e.g. "919894616191" for India +919894616191), prioritizing the live Supabase
 * store_settings.whatsapp_number and falling back to WHATSAPP_NUMBER.
 */
export function resolveWhatsAppNumber(preferredNumber) {
  const candidates = [preferredNumber, WHATSAPP_NUMBER];
  for (const candidate of candidates) {
    if (typeof candidate !== 'string' && typeof candidate !== 'number') continue;
    const raw = String(candidate).trim();
    if (!raw || /YOUR_WHATSAPP_NUMBER|ADD /i.test(raw)) continue;
    const digits = raw.replace(/\D/g, '');
    if (digits.length === 10) {
      return `91${digits}`;
    }
    if (digits.length >= 11 && digits.length <= 15) {
      return digits;
    }
  }
  return null;
}

/**
 * Builds a universal WhatsApp link (desktop & mobile compatible)
 * using the live store_settings.whatsapp_number when available.
 * Returns null if no real WhatsApp number is configured.
 */
export function buildWhatsAppUrl(message, preferredNumber) {
  const digits = resolveWhatsAppNumber(preferredNumber);
  if (!digits) return null;
  const encodedMessage = encodeURIComponent(message);
  return `https://wa.me/${digits}?text=${encodedMessage}`;
}

export function buildProductWhatsAppUrl(productName, variantLabel, preferredNumber) {
  const itemText = variantLabel ? `${productName} (${variantLabel})` : productName;
  return buildWhatsAppUrl(
    `Hello, I would like to enquire about ordering ${itemText} from Veeralakshmi Sweet Stall.`,
    preferredNumber
  );
}

export function buildOccasionWhatsAppUrl(occasionTitle, preferredNumber) {
  return buildWhatsAppUrl(
    `Hello, I would like to enquire about traditional sweet orders for ${occasionTitle} from Veeralakshmi Sweet Stall.`,
    preferredNumber
  );
}

export function buildGeneralWhatsAppUrl(preferredNumber) {
  return buildWhatsAppUrl(
    'Hello, I would like to enquire about ordering freshly prepared sweets from Veeralakshmi Sweet Stall.',
    preferredNumber
  );
}

export function buildOrderConfirmationWhatsAppUrl(order, preferredNumber) {
  const orderNumber = order?.order_number || '';
  const fulfillment = order?.fulfillment_type === 'pickup' ? 'Store Pickup' : 'Home Delivery';
  const lines = [
    `Hello Veeralakshmi Sweet Stall, I just placed an online order (${orderNumber}).`,
    `Fulfillment: ${fulfillment}`,
  ];
  if (Array.isArray(order?.items) && order.items.length > 0) {
    lines.push(
      'Items: ' +
        order.items
          .map((item) => `${item.product_name} (${item.variant_label}) × ${item.quantity}`)
          .join(', ')
    );
  }
  return buildWhatsAppUrl(lines.join('\n'), preferredNumber || order?.store_whatsapp_number);
}

/**
 * Builds the Google Maps embed URL from configurable store_settings coordinates
 * (or admin-configured google_maps_embed_url), defaulting to the confirmed shop location.
 */
export function buildShopMapsEmbedUrl(storeSettings) {
  if (isConfiguredUrl(storeSettings?.google_maps_embed_url)) {
    return storeSettings.google_maps_embed_url.trim();
  }
  const lat = Number(storeSettings?.store_latitude);
  const lng = Number(storeSettings?.store_longitude);
  const resolvedLat = Number.isFinite(lat) ? lat : SHOP_ORIGIN.latitude;
  const resolvedLng = Number.isFinite(lng) ? lng : SHOP_ORIGIN.longitude;
  return `https://maps.google.com/maps?q=${encodeURIComponent(
    `${resolvedLat},${resolvedLng}`
  )}&hl=en&z=17&output=embed`;
}

/**
 * Builds the Google Maps "Get Directions" navigation URL from configurable
 * store_settings coordinates (or admin-configured google_maps_directions_url).
 */
export function buildShopDirectionsUrl(storeSettings) {
  if (isConfiguredUrl(storeSettings?.google_maps_directions_url)) {
    return storeSettings.google_maps_directions_url.trim();
  }
  const lat = Number(storeSettings?.store_latitude);
  const lng = Number(storeSettings?.store_longitude);
  const resolvedLat = Number.isFinite(lat) ? lat : SHOP_ORIGIN.latitude;
  const resolvedLng = Number.isFinite(lng) ? lng : SHOP_ORIGIN.longitude;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
    `${resolvedLat},${resolvedLng}`
  )}`;
}

/**
 * Checks whether a placeholder URL has been replaced with a real http(s) URL.
 */
export function isConfiguredUrl(value) {
  return typeof value === 'string' && /^https?:\/\//i.test(value.trim());
}

/**
 * Resolves the shop's display phone number, preferring a valid live
 * store_settings.contact_phone and falling back to siteConfig.contact.phone.
 */
export function resolveDisplayPhone(preferredPhone) {
  const candidates = [preferredPhone, siteConfig.contact.phone];
  for (const candidate of candidates) {
    if (typeof candidate !== 'string' && typeof candidate !== 'number') continue;
    const raw = String(candidate).trim();
    if (!raw || /ADD /i.test(raw)) continue;
    return raw;
  }
  return siteConfig.contact.phone;
}

/**
 * Builds a clickable tel: href in international format for India
 * (e.g., "9894616191" -> "tel:+919894616191") when dialable digits exist.
 */
export function buildTelHref(phoneValue) {
  const raw = String(phoneValue || '').trim();
  if (!raw || /ADD /i.test(raw)) return '#contact';
  const cleaned = raw.replace(/[^\d+]/g, '');
  const digitsOnly = cleaned.replace(/\D/g, '');
  if (digitsOnly.length < 6) return '#contact';
  if (cleaned.startsWith('+')) {
    return `tel:+${digitsOnly}`;
  }
  if (digitsOnly.length === 10) {
    return `tel:+91${digitsOnly}`;
  }
  if (digitsOnly.length === 12 && digitsOnly.startsWith('91')) {
    return `tel:+${digitsOnly}`;
  }
  return `tel:${cleaned}`;
}

