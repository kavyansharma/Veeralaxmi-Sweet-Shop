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
 * Fetches active delivery zones and singleton store settings (including
 * configurable shop coordinates and maximum delivery distance) from Supabase.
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
      .select('*')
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
 * Requests a server-verified road-distance delivery quote from /api/delivery-quote.
 * The server calculates actual road driving distance from the configured shop
 * coordinates and persists a tamper-proof quote in public.delivery_quotes.
 */
export async function requestRoadDeliveryQuote({
  latitude,
  longitude,
  addressLabel = '',
  subtotalPaise = 0,
}) {
  const res = await fetch('/api/delivery-quote', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      latitude,
      longitude,
      addressLabel,
      subtotalPaise,
    }),
  });

  let payload = null;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }

  if (!res.ok) {
    const err = new Error(
      payload?.error || `Unable to calculate road delivery distance (HTTP ${res.status}).`
    );
    err.status = res.status;
    err.payload = payload;
    throw err;
  }

  return payload;
}

/**
 * Geocodes a typed customer delivery address (or reverse-geocodes map pin
 * coordinates) through the server-side /api/geocode endpoint.
 */
export async function geocodeDeliveryLocation(params) {
  const res = await fetch('/api/geocode', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });

  let payload = null;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }

  if (!res.ok) {
    throw new Error(
      payload?.error || 'Could not locate that address. Please click directly on the map.'
    );
  }

  return payload;
}

/**
 * Places a customer order through the server-authoritative PostgreSQL RPC
 * `public.place_customer_order(...)`.
 *
 * For delivery orders, passes `p_delivery_quote_id` (created exclusively by the
 * server-side routing endpoint) so PostgreSQL computes and verifies all prices,
 * road distance eligibility (<= 30 km), and delivery charges strictly server-side.
 */
export async function placeCustomerOrder({
  idempotencyKey,
  fulfillmentType,
  deliveryZoneId,
  deliveryQuoteId,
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

  const rpcParams = {
    p_idempotency_key: idempotencyKey,
    p_fulfillment_type: fulfillmentType,
    p_delivery_zone_id: fulfillmentType === 'delivery' ? deliveryZoneId || null : null,
    p_delivery_quote_id: fulfillmentType === 'delivery' ? deliveryQuoteId || null : null,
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
  };

  const { data, error } = await supabase.rpc('place_customer_order', rpcParams);

  if (error) {
    throw new Error(error.message || 'Unable to place your order right now. Please try again.');
  }

  if (!data || !data.order_number) {
    throw new Error('Order could not be confirmed by the server. Please try again.');
  }

  return data;
}
