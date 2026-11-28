/**
 * Centralized editable configuration for Veeralakshmi Sweet Stall.
 * Update the placeholder values below with the shop's live details.
 */

export const WHATSAPP_NUMBER = 'YOUR_WHATSAPP_NUMBER';

export const siteConfig = {
  brandName: 'Veeralakshmi Sweet Stall',
  tagline: '45 Years of Sweet Tradition',
  yearsOfHeritage: '45+',
  whatsappNumber: WHATSAPP_NUMBER,

  // Editable shop contact placeholders — replace with actual store details
  contact: {
    address: '[ADD SHOP ADDRESS]',
    phone: '[ADD PHONE NUMBER]',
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
 * Builds a universal WhatsApp link (desktop & mobile compatible)
 * using the single configurable WHATSAPP_NUMBER above.
 */
export function buildWhatsAppUrl(message) {
  const encodedMessage = encodeURIComponent(message);
  const sanitizedNumber = String(WHATSAPP_NUMBER).replace(/[^\dA-Z_]/gi, '');
  return `https://wa.me/${sanitizedNumber}?text=${encodedMessage}`;
}

export function buildProductWhatsAppUrl(productName, variantLabel) {
  const itemText = variantLabel ? `${productName} (${variantLabel})` : productName;
  return buildWhatsAppUrl(
    `Hello, I would like to enquire about ordering ${itemText} from Veeralakshmi Sweet Stall.`
  );
}

export function buildOccasionWhatsAppUrl(occasionTitle) {
  return buildWhatsAppUrl(
    `Hello, I would like to enquire about traditional sweet orders for ${occasionTitle} from Veeralakshmi Sweet Stall.`
  );
}

export function buildGeneralWhatsAppUrl() {
  return buildWhatsAppUrl(
    'Hello, I would like to enquire about ordering freshly prepared sweets from Veeralakshmi Sweet Stall.'
  );
}

export function buildOrderConfirmationWhatsAppUrl(order) {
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
  return buildWhatsAppUrl(lines.join('\n'));
}

/**
 * Checks whether a placeholder URL has been replaced with a real http(s) URL.
 */
export function isConfiguredUrl(value) {
  return typeof value === 'string' && /^https?:\/\//i.test(value.trim());
}

/**
 * Checks whether a placeholder phone string contains dialable digits.
 */
export function buildTelHref(phoneValue) {
  const digits = String(phoneValue || '').replace(/[^\d+]/g, '');
  return digits.length >= 6 ? `tel:${digits}` : '#contact';
}

