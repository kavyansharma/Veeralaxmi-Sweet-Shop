import { createClient } from '@supabase/supabase-js';
import {
  DEFAULT_SHOP_ORIGIN,
  evaluateRoadDeliveryPolicy,
  fetchRoadDrivingDistance,
  isValidCoordinate,
} from './_lib/roadDelivery.js';

function getSupabaseOrigin(env) {
  const raw = env.SUPABASE_URL || env.VITE_SUPABASE_URL || '';
  if (!raw) return '';
  try {
    return new URL(raw).origin;
  } catch {
    return raw.replace(/\/+$/, '');
  }
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body);
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8').trim();
  return text ? JSON.parse(text) : {};
}

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

export async function handleDeliveryQuoteRequest(req, res, env = process.env) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendJson(res, 405, { error: 'Method not allowed. Use POST.' });
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch {
    return sendJson(res, 400, { error: 'Invalid JSON request payload.' });
  }

  const latitude = Number(body?.latitude);
  const longitude = Number(body?.longitude);
  const subtotalPaise = Number(body?.subtotalPaise || 0);
  const addressLabel =
    typeof body?.addressLabel === 'string' ? body.addressLabel.trim().slice(0, 300) : null;

  if (!isValidCoordinate(latitude, longitude)) {
    return sendJson(res, 400, {
      error: 'Please select a valid delivery location on the map or locate your address first.',
    });
  }

  const supabaseUrl = getSupabaseOrigin(env);
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY || '';
  const anonKey = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || '';

  // Load configurable shop origin & max distance from store_settings
  let origin = { ...DEFAULT_SHOP_ORIGIN };
  const readKey = serviceRoleKey || anonKey;
  let adminSupabase = null;

  if (supabaseUrl && serviceRoleKey) {
    adminSupabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  if (supabaseUrl && readKey) {
    try {
      const reader =
        adminSupabase ||
        createClient(supabaseUrl, readKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        });

      const { data: settings } = await reader
        .from('store_settings')
        .select('store_name, store_latitude, store_longitude, max_delivery_distance_km')
        .eq('singleton_key', true)
        .maybeSingle();

      if (settings) {
        const lat = Number(settings.store_latitude);
        const lng = Number(settings.store_longitude);
        const maxKm = Number(settings.max_delivery_distance_km);
        if (isValidCoordinate(lat, lng)) {
          origin.latitude = lat;
          origin.longitude = lng;
        }
        if (Number.isFinite(maxKm) && maxKm > 0 && maxKm <= 200) {
          origin.maxDeliveryDistanceKm = maxKm;
        }
        if (settings.store_name) {
          origin.shopName = settings.store_name;
        }
      }
    } catch {
      // Fall back safely to confirmed shop coordinates (9.5114384, 78.0939178, 30 km)
    }
  }

  // 1. Calculate actual road driving distance server-side
  let route;
  try {
    route = await fetchRoadDrivingDistance(
      { latitude: origin.latitude, longitude: origin.longitude },
      { latitude, longitude },
      env
    );
  } catch (err) {
    return sendJson(res, 502, {
      error:
        err?.message ||
        'Unable to calculate road driving distance right now. Please try again in a moment.',
    });
  }

  // 2. Evaluate confirmed delivery policy (<= 10 km ₹20, <= 30 km ₹50, > 30 km unavailable, > ₹1,000 free within 30 km)
  const quote = evaluateRoadDeliveryPolicy({
    distanceMeters: route.distanceMeters,
    subtotalPaise: Number.isFinite(subtotalPaise) ? subtotalPaise : 0,
    maxDistanceKm: origin.maxDeliveryDistanceKm,
  });

  // 3. Reject out-of-service-area (> 30 km) cleanly — even if subtotal > ₹1,000
  if (!quote.serviceable) {
    return sendJson(res, 200, {
      serviceable: false,
      quoteId: null,
      verified: false,
      distanceMeters: quote.distanceMeters,
      distanceKm: quote.distanceKm,
      durationMinutes:
        typeof route.durationSeconds === 'number'
          ? Math.max(1, Math.round(route.durationSeconds / 60))
          : null,
      maxDistanceKm: quote.maxDistanceKm,
      baseDeliveryFeePaise: null,
      deliveryFeePaise: null,
      freeDeliveryApplied: false,
      bandName: null,
      provider: route.provider,
      origin: {
        latitude: origin.latitude,
        longitude: origin.longitude,
        shopName: origin.shopName,
      },
      reason: quote.reason,
    });
  }

  // 4. Persist tamper-proof server quote in public.delivery_quotes (requires service_role)
  if (!adminSupabase) {
    return sendJson(res, 503, {
      error:
        'Server delivery verification is not configured yet (missing SUPABASE_SERVICE_ROLE_KEY in server environment). Checkout cannot proceed with an unverified delivery fee.',
      serverConfigurationRequired: true,
      serviceable: true,
      quoteId: null,
      verified: false,
      distanceMeters: quote.distanceMeters,
      distanceKm: quote.distanceKm,
      maxDistanceKm: quote.maxDistanceKm,
      baseDeliveryFeePaise: quote.baseDeliveryFeePaise,
      deliveryFeePaise: quote.deliveryFeePaise,
      freeDeliveryApplied: quote.freeDeliveryApplied,
      bandName: quote.bandName,
      provider: route.provider,
    });
  }

  // Match active zone ID if present
  let matchedZoneId = null;
  try {
    const { data: zoneRow } = await adminSupabase
      .from('delivery_zones')
      .select('id')
      .eq('is_active', true)
      .eq('name', quote.bandName)
      .maybeSingle();
    matchedZoneId = zoneRow?.id || null;
  } catch {
    matchedZoneId = null;
  }

  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  const { data: inserted, error: insertError } = await adminSupabase
    .from('delivery_quotes')
    .insert({
      origin_latitude: origin.latitude,
      origin_longitude: origin.longitude,
      destination_latitude: latitude,
      destination_longitude: longitude,
      destination_label: addressLabel,
      road_distance_meters: quote.distanceMeters,
      road_duration_seconds: route.durationSeconds,
      routing_provider: route.provider,
      max_distance_km: quote.maxDistanceKm,
      is_serviceable: true,
      delivery_zone_id: matchedZoneId,
      base_delivery_fee_paise: quote.baseDeliveryFeePaise,
      expires_at: expiresAt,
    })
    .select('id, expires_at')
    .single();

  if (insertError || !inserted?.id) {
    return sendJson(res, 503, {
      error:
        'Unable to record a server-verified delivery quote. Ensure the road-distance SQL migration has been applied in Supabase.',
      detail: insertError?.message || null,
    });
  }

  return sendJson(res, 200, {
    serviceable: true,
    verified: true,
    quoteId: inserted.id,
    expiresAt: inserted.expires_at,
    distanceMeters: quote.distanceMeters,
    distanceKm: quote.distanceKm,
    durationMinutes:
      typeof route.durationSeconds === 'number'
        ? Math.max(1, Math.round(route.durationSeconds / 60))
        : null,
    maxDistanceKm: quote.maxDistanceKm,
    baseDeliveryFeePaise: quote.baseDeliveryFeePaise,
    deliveryFeePaise: quote.deliveryFeePaise,
    freeDeliveryApplied: quote.freeDeliveryApplied,
    bandName: quote.bandName,
    deliveryZoneId: matchedZoneId,
    provider: route.provider,
    origin: {
      latitude: origin.latitude,
      longitude: origin.longitude,
      shopName: origin.shopName,
    },
    reason: null,
  });
}

export default async function handler(req, res) {
  return handleDeliveryQuoteRequest(req, res, process.env);
}

