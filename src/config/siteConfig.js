/**
 * Centralized editable configuration for Veeralakshmi Sweet Stall.
 * Update the placeholder values below with the shop's live details.
 */

export const WHATSAPP_NUMBER = '+919894616191';

/**
 * Confirmed delivery policy for Veeralakshmi Sweet Stall.
 * Free delivery applies strictly when the eligible product subtotal is
 * ABOVE ₹1,000 (> 100000 paise), calculated before delivery charges.
 */
export const DELIVERY_POLICY = {
  freeDeliveryAbovePaise: 100000,
  freeDeliveryThresholdLabel: '₹1,000',
  freeDeliveryNotice: 'Free delivery on orders above ₹1,000',
  bands: [
    {
      id: 'within-10-km',
      name: 'Within 10 km',
      feePaise: 2000,
      feeLabel: '₹20',
      description: 'Local delivery within 10 km of our stall',
    },
    {
      id: 'within-30-km',
      name: 'Within 30 km',
      feePaise: 5000,
      feeLabel: '₹50',
      description: 'Extended local delivery within 30 km',
    },
    {
      id: 'overall-delivery-area',
      name: 'Overall delivery area',
      feePaise: 10000,
      feeLabel: '₹100',
      description: 'Overall serviceable delivery area',
    },
  ],
};

/**
 * Computes delivery fee in paise based strictly on eligible product subtotal
 * (before delivery charges) and selected delivery zone / policy band.
 *
 * Rules:
 * - Store pickup -> ₹0
 * - Eligible product subtotal strictly > free_delivery_threshold_paise (₹1,000) -> ₹0
 * - Otherwise -> selected zone delivery_fee_paise (₹20 / ₹50 / ₹100)
 */
export function calculateDeliveryFeePaise({
  fulfillmentType = 'delivery',
  subtotalPaise = 0,
  selectedZone = null,
  storeSettings = null,
}) {
  if (fulfillmentType === 'pickup') return 0;

  const safeSubtotal =
    typeof subtotalPaise === 'number' && Number.isFinite(subtotalPaise) && subtotalPaise > 0
      ? subtotalPaise
      : 0;

  if (selectedZone) {
    const threshold =
      selectedZone.free_delivery_threshold_paise !== null &&
      selectedZone.free_delivery_threshold_paise !== undefined
        ? selectedZone.free_delivery_threshold_paise
        : null;

    if (threshold !== null && safeSubtotal > threshold) {
      return 0;
    }
    return selectedZone.delivery_fee_paise || 0;
  }

  if (safeSubtotal > DELIVERY_POLICY.freeDeliveryAbovePaise) {
    return 0;
  }
  return storeSettings?.default_delivery_fee_paise ?? 10000;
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

  // Editable shop contact details — update remaining placeholders with actual store details
  contact: {
    address: '[ADD SHOP ADDRESS]',
    phone: '9894616191',
    openingHours: '[ADD OPENING HOURS]',
    googleMapsEmbedUrl: '[ADD GOOGLE MAPS EMBED URL]',
    googleMapsDirectionsUrl: '[ADD GOOGLE MAPS DIRECTIONS URL]',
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

