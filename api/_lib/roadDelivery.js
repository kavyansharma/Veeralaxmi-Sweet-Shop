/**
 * Shared server-side road-distance routing & delivery pricing engine.
 *
 * Policy (VeeraLakshmi Tea and Sweet Stall):
 * - Fixed default origin: 9.5114384, 78.0939178 (configurable via store_settings)
 * - Road distance <= 10 km:                ₹20  (2000 paise)
 * - Road distance > 10 km and <= 30 km:    ₹50  (5000 paise)
 * - Road distance > 30 km:                 Delivery unavailable (rejected even if subtotal > ₹1,000)
 * - Product subtotal strictly > ₹1,000:    FREE DELIVERY (ONLY within 30 km)
 *
 * Uses actual road driving distance (Google Routes API / OpenRouteService / OSRM),
 * NEVER straight-line Haversine distance.
 */

export const DEFAULT_SHOP_ORIGIN = {
  shopName: 'VeeraLakshmi Tea and Sweet Stall',
  latitude: 9.5114384,
  longitude: 78.0939178,
  maxDeliveryDistanceKm: 30,
};

export const FREE_DELIVERY_THRESHOLD_PAISE = 100000; // Strictly > ₹1,000

/**
 * Pure, deterministic delivery fee evaluation from road distance (meters)
 * and eligible product subtotal (paise, before delivery charges).
 */
export function evaluateRoadDeliveryPolicy({
  distanceMeters,
  subtotalPaise = 0,
  maxDistanceKm = DEFAULT_SHOP_ORIGIN.maxDeliveryDistanceKm,
}) {
  if (typeof distanceMeters !== 'number' || !Number.isFinite(distanceMeters) || distanceMeters < 0) {
    return {
      serviceable: false,
      distanceMeters: null,
      distanceKm: null,
      maxDistanceKm,
      baseDeliveryFeePaise: null,
      deliveryFeePaise: null,
      freeDeliveryApplied: false,
      bandName: null,
      reason: 'Unable to calculate a valid driving route to the selected location.',
    };
  }

  const roundedMeters = Math.round(distanceMeters);
  const distanceKm = Math.round((roundedMeters / 1000) * 100) / 100;
  const maxMeters = Math.round(Number(maxDistanceKm || 30) * 1000);
  const safeSubtotal =
    typeof subtotalPaise === 'number' && Number.isFinite(subtotalPaise) && subtotalPaise > 0
      ? Math.round(subtotalPaise)
      : 0;

  // Reject any destination beyond 30 km, EVEN IF subtotal > ₹1,000
  if (roundedMeters > maxMeters) {
    return {
      serviceable: false,
      distanceMeters: roundedMeters,
      distanceKm,
      maxDistanceKm: Number(maxDistanceKm || 30),
      baseDeliveryFeePaise: null,
      deliveryFeePaise: null,
      freeDeliveryApplied: false,
      bandName: null,
      reason: `Delivery is unavailable beyond ${Number(maxDistanceKm || 30)} km from ${DEFAULT_SHOP_ORIGIN.shopName} (road distance: ${distanceKm.toFixed(1)} km). Free delivery above ₹1,000 applies only within ${Number(maxDistanceKm || 30)} km. Please choose Store Pickup or an address within ${Number(maxDistanceKm || 30)} km.`,
    };
  }

  const bandName = roundedMeters <= 10000 ? 'Within 10 km' : 'Within 30 km';
  const baseDeliveryFeePaise = roundedMeters <= 10000 ? 2000 : 5000;
  const freeDeliveryApplied = safeSubtotal > FREE_DELIVERY_THRESHOLD_PAISE;
  const deliveryFeePaise = freeDeliveryApplied ? 0 : baseDeliveryFeePaise;

  return {
    serviceable: true,
    distanceMeters: roundedMeters,
    distanceKm,
    maxDistanceKm: Number(maxDistanceKm || 30),
    baseDeliveryFeePaise,
    deliveryFeePaise,
    freeDeliveryApplied,
    bandName,
    reason: null,
  };
}

export function isValidCoordinate(lat, lng) {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Computes actual driving road distance using a server-side routing API:
 * 1. Google Routes API v2 (when GOOGLE_ROUTES_API_KEY is configured server-side)
 * 2. OpenRouteService Driving API (when OPENROUTESERVICE_API_KEY is configured server-side)
 * 3. OSRM OpenStreetMap Driving Router (zero-key road routing)
 *
 * NEVER falls back to straight-line / Haversine distance.
 */
export async function fetchRoadDrivingDistance(origin, destination, env = process.env) {
  if (!isValidCoordinate(origin.latitude, origin.longitude) || !isValidCoordinate(destination.latitude, destination.longitude)) {
    throw new Error('Invalid origin or destination coordinates.');
  }

  // Exact same point (within ~1 meter): 0m driving distance
  if (
    Math.abs(origin.latitude - destination.latitude) < 1e-6 &&
    Math.abs(origin.longitude - destination.longitude) < 1e-6
  ) {
    return {
      distanceMeters: 0,
      durationSeconds: 0,
      provider: env.GOOGLE_ROUTES_API_KEY
        ? 'google_routes'
        : env.OPENROUTESERVICE_API_KEY
          ? 'openrouteservice'
          : 'osrm',
    };
  }

  // 1. Google Routes API v2 (server-side key only)
  if (env.GOOGLE_ROUTES_API_KEY) {
    const res = await fetchWithTimeout(
      'https://routes.googleapis.com/directions/v2:computeRoutes',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': env.GOOGLE_ROUTES_API_KEY,
          'X-Goog-FieldMask': 'routes.distanceMeters,routes.duration',
        },
        body: JSON.stringify({
          origin: {
            location: {
              latLng: { latitude: origin.latitude, longitude: origin.longitude },
            },
          },
          destination: {
            location: {
              latLng: { latitude: destination.latitude, longitude: destination.longitude },
            },
          },
          travelMode: 'DRIVE',
          routingPreference: 'TRAFFIC_UNAWARE',
        }),
      },
      8000
    );

    if (!res.ok) {
      throw new Error(`Road routing service returned HTTP ${res.status}.`);
    }

    const data = await res.json();
    const route = data?.routes?.[0];
    if (!route || typeof route.distanceMeters !== 'number') {
      throw new Error('No drivable road route was found to this location.');
    }

    const durationSeconds =
      typeof route.duration === 'string' && route.duration.endsWith('s')
        ? Math.round(Number(route.duration.slice(0, -1)))
        : null;

    return {
      distanceMeters: Math.round(route.distanceMeters),
      durationSeconds: Number.isFinite(durationSeconds) ? durationSeconds : null,
      provider: 'google_routes',
    };
  }

  // 2. OpenRouteService Driving API (server-side key only)
  if (env.OPENROUTESERVICE_API_KEY) {
    const res = await fetchWithTimeout(
      'https://api.openrouteservice.org/v2/directions/driving-car',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: env.OPENROUTESERVICE_API_KEY,
        },
        body: JSON.stringify({
          coordinates: [
            [origin.longitude, origin.latitude],
            [destination.longitude, destination.latitude],
          ],
        }),
      },
      8000
    );

    if (!res.ok) {
      throw new Error(`OpenRouteService returned HTTP ${res.status}.`);
    }

    const data = await res.json();
    const summary = data?.routes?.[0]?.summary;
    if (!summary || typeof summary.distance !== 'number') {
      throw new Error('No drivable road route was found to this location.');
    }

    return {
      distanceMeters: Math.round(summary.distance),
      durationSeconds:
        typeof summary.duration === 'number' ? Math.round(summary.duration) : null,
      provider: 'openrouteservice',
    };
  }

  // 3. OSRM OpenStreetMap Driving Router (actual road network distance)
  const osrmBase = (env.OSRM_BASE_URL || 'https://router.project-osrm.org').replace(/\/+$/, '');
  const osrmUrl = `${osrmBase}/route/v1/driving/${origin.longitude},${origin.latitude};${destination.longitude},${destination.latitude}?overview=false&alternatives=false`;

  const res = await fetchWithTimeout(
    osrmUrl,
    {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'VeeralakshmiSweetStall/1.0',
      },
    },
    9000
  );

  if (!res.ok) {
    throw new Error(`Road routing service temporarily unavailable (HTTP ${res.status}).`);
  }

  const data = await res.json();
  if (data?.code !== 'Ok' || !Array.isArray(data.routes) || data.routes.length === 0) {
    throw new Error('No drivable road route was found to the selected location.');
  }

  const route = data.routes[0];
  if (typeof route.distance !== 'number' || !Number.isFinite(route.distance)) {
    throw new Error('Road routing service did not return a valid driving distance.');
  }

  return {
    distanceMeters: Math.round(route.distance),
    durationSeconds: typeof route.duration === 'number' ? Math.round(route.duration) : null,
    provider: 'osrm',
  };
}

