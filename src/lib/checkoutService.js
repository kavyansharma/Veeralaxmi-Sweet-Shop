import { supabase } from './supabase';

/**
 * Generates a RFC 4122 UUIDv4 idempotency key for checkout submission safety.
 */
export function generateIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Fetches active delivery zones and singleton store settings from Supabase
 * for checkout fulfillment, minimum order, and delivery fee estimation.
 */
export async function fetchCheckoutConfig() {
  const [zonesRes, settingsRes] = await Promise.all([
    supabase
      .from('delivery_zones')
      .select(
        'id, name, postal_codes, delivery_fee_paise, min_order_paise, free_delivery_threshold_paise, estimated_delivery_text, display_order'
      )
      .eq('is_active', true)
      .order('display_order', { ascending: true })
      .order('name', { ascending: true }),
    supabase
      .from('store_settings')
      .select(
        'store_name, address_text, opening_hours_text, contact_phone, whatsapp_number, is_accepting_orders, min_order_paise, default_delivery_fee_paise'
      )
      .eq('singleton_key', true)
      .maybeSingle(),
  ]);

  if (zonesRes.error) {
    throw new Error(`Unable to load delivery zones: ${zonesRes.error.message}`);
  }

  if (settingsRes.error) {
    throw new Error(`Unable to load store ordering settings: ${settingsRes.error.message}`);
  }

  return {
    deliveryZones: zonesRes.data || [],
    storeSettings: settingsRes.data || null,
  };
}

/**
 * Places a customer order through the server-authoritative PostgreSQL RPC
 * `public.place_customer_order(...)`.
 *
 * Only variant UUIDs, quantities, fulfillment selection, and customer contact/delivery
 * details are sent — all prices, delivery fees, and totals are calculated and verified
 * strictly on the database side.
 */
export async function placeCustomerOrder({
  idempotencyKey,
  fulfillmentType,
  deliveryZoneId,
  customerName,
  customerPhone,
  customerEmail,
  deliveryAddressLine1,
  deliveryAddressLine2,
  deliveryLandmark,
  deliveryCity,
  deliveryState,
  deliveryPostalCode,
  occasionType,
  specialInstructions,
  paymentMethodPreference,
  items,
}) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('Your cart is empty. Please add at least one item before placing an order.');
  }

  const sanitizedItems = items.map((item) => ({
    product_variant_id: item.variantId,
    quantity: Math.floor(Number(item.quantity)),
  }));

  const { data, error } = await supabase.rpc('place_customer_order', {
    p_idempotency_key: idempotencyKey,
    p_fulfillment_type: fulfillmentType,
    p_delivery_zone_id: fulfillmentType === 'delivery' ? deliveryZoneId || null : null,
    p_customer_name: customerName.trim(),
    p_customer_phone: customerPhone.trim(),
    p_customer_email: customerEmail?.trim() || null,
    p_delivery_address_line1:
      fulfillmentType === 'delivery' ? deliveryAddressLine1?.trim() || null : null,
    p_delivery_address_line2:
      fulfillmentType === 'delivery' ? deliveryAddressLine2?.trim() || null : null,
    p_delivery_landmark:
      fulfillmentType === 'delivery' ? deliveryLandmark?.trim() || null : null,
    p_delivery_city: fulfillmentType === 'delivery' ? deliveryCity?.trim() || null : null,
    p_delivery_state: fulfillmentType === 'delivery' ? deliveryState?.trim() || 'Tamil Nadu' : null,
    p_delivery_postal_code:
      fulfillmentType === 'delivery' ? deliveryPostalCode?.trim() || null : null,
    p_occasion_type: occasionType || null,
    p_special_instructions: specialInstructions?.trim() || null,
    p_payment_method_preference: paymentMethodPreference,
    p_items: sanitizedItems,
  });

  if (error) {
    throw new Error(error.message || 'Unable to place your order right now. Please try again.');
  }

  if (!data || !data.order_number) {
    throw new Error('Order could not be confirmed by the server. Please try again.');
  }

  return data;
}

