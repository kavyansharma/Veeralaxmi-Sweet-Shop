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
      payload?.error || 'Could not locate that address. Please check the address or continue typing manually.'
    );
  }

  return payload;
}

/**
 * Places a customer order through the server-authoritative PostgreSQL RPC
 * `public.place_customer_order(...)`.
 *
 * Supports complete manually typed delivery addresses and "ordering for
 * someone else" recipient snapshots without requiring GPS/location sharing.
 * All prices, subtotals, and totals are strictly computed server-side.
 */
export async function placeCustomerOrder({
  idempotencyKey,
  fulfillmentType,
  deliveryZoneId,
  deliveryQuoteId,
  customerName,
  customerPhone,
  customerEmail,
  isForSomeoneElse = false,
  recipientName = '',
  recipientPhone = '',
  deliveryHouseFlat = '',
  deliveryBuildingName = '',
  deliveryStreetRoad = '',
  deliveryAreaLocality = '',
  deliveryAddressLine1 = '',
  deliveryAddressLine2 = '',
  deliveryLandmark = '',
  deliveryCity = '',
  deliveryState = 'Tamil Nadu',
  deliveryPostalCode = '',
  occasionType = '',
  specialInstructions = '',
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

  const isDelivery = fulfillmentType === 'delivery';
  const cleanHouseFlat = isDelivery ? deliveryHouseFlat?.trim() || null : null;
  const cleanBuilding = isDelivery ? deliveryBuildingName?.trim() || null : null;
  const cleanStreet = isDelivery ? deliveryStreetRoad?.trim() || null : null;
  const cleanArea = isDelivery ? deliveryAreaLocality?.trim() || null : null;

  const composedLine1 = isDelivery
    ? (deliveryAddressLine1?.trim() ||
        [cleanHouseFlat, cleanBuilding, cleanStreet].filter(Boolean).join(', ') ||
        null)
    : null;

  const composedLine2 = isDelivery
    ? (deliveryAddressLine2?.trim() || cleanArea || null)
    : null;

  const cleanRecipientName = isDelivery
    ? (recipientName?.trim() || customerName.trim())
    : null;
  const cleanRecipientPhone = isDelivery
    ? (recipientPhone?.trim() || customerPhone.trim())
    : null;
  const cleanInstructions = specialInstructions?.trim() || null;

  const baseRpcParams = {
    p_idempotency_key: idempotencyKey,
    p_fulfillment_type: fulfillmentType,
    p_delivery_zone_id: isDelivery ? deliveryZoneId || null : null,
    p_customer_name: customerName.trim(),
    p_customer_phone: customerPhone.trim(),
    p_customer_email: customerEmail?.trim() || null,
    p_delivery_address_line1: composedLine1,
    p_delivery_address_line2: composedLine2,
    p_delivery_landmark: isDelivery ? deliveryLandmark?.trim() || null : null,
    p_delivery_city: isDelivery ? deliveryCity?.trim() || null : null,
    p_delivery_state: isDelivery ? deliveryState?.trim() || 'Tamil Nadu' : null,
    p_delivery_postal_code: isDelivery ? deliveryPostalCode?.trim() || null : null,
    p_occasion_type: occasionType || null,
    p_special_instructions: cleanInstructions,
    p_payment_method_preference: paymentMethodPreference,
    p_items: sanitizedItems,
  };

  // 1. Try newest 24-arg RPC (20261202000000_manual_delivery_address_and_recipient.sql)
  let { data, error } = await supabase.rpc('place_customer_order', {
    ...baseRpcParams,
    p_delivery_quote_id: isDelivery ? deliveryQuoteId || null : null,
    p_is_for_someone_else: isDelivery ? Boolean(isForSomeoneElse) : false,
    p_recipient_name: cleanRecipientName,
    p_recipient_phone: cleanRecipientPhone,
    p_delivery_house_flat: cleanHouseFlat,
    p_delivery_building_name: cleanBuilding,
    p_delivery_street_road: cleanStreet,
    p_delivery_area_locality: cleanArea,
  });

  // 2. Graceful backward compatibility if migration 20261202000000 has not yet been
  //    executed in Supabase SQL Editor — preserves full recipient & manual address
  //    snapshot inside existing orders columns without losing any detail!
  if (error?.code === 'PGRST202') {
    const legacyLandmark =
      isDelivery && isForSomeoneElse
        ? [
            `[For Someone Else] Recipient: ${cleanRecipientName} (${cleanRecipientPhone})`,
            deliveryLandmark?.trim(),
          ]
            .filter(Boolean)
            .join(' | ')
        : baseRpcParams.p_delivery_landmark;

    const legacyParams = {
      ...baseRpcParams,
      p_delivery_landmark: legacyLandmark,
    };

    if (isDelivery && deliveryQuoteId) {
      const res17 = await supabase.rpc('place_customer_order', {
        ...legacyParams,
        p_delivery_quote_id: deliveryQuoteId,
      });
      data = res17.data;
      error = res17.error;
    }

    if (error?.code === 'PGRST202') {
      const res16 = await supabase.rpc('place_customer_order', legacyParams);
      data = res16.data;
      error = res16.error;
    }
  }

  if (error) {
    throw new Error(error.message || 'Unable to place your order right now. Please try again.');
  }

  if (!data || !data.order_number) {
    throw new Error('Order could not be confirmed by the server. Please try again.');
  }

  return data;
}
