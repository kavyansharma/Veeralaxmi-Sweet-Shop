import { DEFAULT_SHOP_ORIGIN, isValidCoordinate } from './_lib/roadDelivery.js';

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

async function fetchWithTimeout(url, options = {}, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function handleGeocodeRequest(req, res, env = process.env) {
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

  const mode = body?.mode === 'reverse' ? 'reverse' : 'forward';

  try {
    if (mode === 'reverse') {
      const latitude = Number(body?.latitude);
      const longitude = Number(body?.longitude);
      if (!isValidCoordinate(latitude, longitude)) {
        return sendJson(res, 400, { error: 'Invalid coordinates for reverse lookup.' });
      }

      if (env.GOOGLE_ROUTES_API_KEY) {
        const gUrl = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${encodeURIComponent(
          `${latitude},${longitude}`
        )}&key=${encodeURIComponent(env.GOOGLE_ROUTES_API_KEY)}`;
        const gRes = await fetchWithTimeout(gUrl, {}, 8000);
        if (gRes.ok) {
          const gData = await gRes.json();
          const first = gData?.results?.[0];
          if (first) {
            return sendJson(res, 200, {
              latitude,
              longitude,
              displayName: first.formatted_address || '',
              city:
                first.address_components?.find((c) =>
                  c.types?.includes('locality') || c.types?.includes('administrative_area_level_2')
                )?.long_name || '',
              postalCode:
                first.address_components?.find((c) => c.types?.includes('postal_code'))
                  ?.long_name || '',
            });
          }
        }
      }

      const nomUrl = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
        latitude
      )}&lon=${encodeURIComponent(longitude)}&zoom=18&addressdetails=1`;
      const nomRes = await fetchWithTimeout(
        nomUrl,
        {
          headers: {
            Accept: 'application/json',
            'User-Agent': 'VeeralakshmiSweetStall/1.0',
          },
        },
        8000
      );

      if (!nomRes.ok) {
        return sendJson(res, 200, {
          latitude,
          longitude,
          displayName: '',
          city: '',
          postalCode: '',
        });
      }

      const data = await nomRes.json();
      const addr = data?.address || {};
      return sendJson(res, 200, {
        latitude,
        longitude,
        displayName: data?.display_name || '',
        houseNumber: addr.house_number || '',
        road: addr.road || addr.pedestrian || '',
        areaLocality: addr.suburb || addr.neighbourhood || addr.quarter || addr.hamlet || '',
        city: addr.city || addr.town || addr.village || addr.county || '',
        state: addr.state || '',
        postalCode: typeof addr.postcode === 'string' ? addr.postcode.replace(/\D/g, '').slice(0, 6) : '',
      });
    }

    // Forward geocode from typed address text
    const query = typeof body?.query === 'string' ? body.query.trim() : '';
    if (query.length < 3) {
      return sendJson(res, 400, {
        error: 'Please enter your delivery address or city/PIN code before locating on the map.',
      });
    }

    const fullQuery = /india/i.test(query) ? query : `${query}, Tamil Nadu, India`;

    if (env.GOOGLE_ROUTES_API_KEY) {
      const gUrl = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(
        fullQuery
      )}&region=in&key=${encodeURIComponent(env.GOOGLE_ROUTES_API_KEY)}`;
      const gRes = await fetchWithTimeout(gUrl, {}, 8000);
      if (gRes.ok) {
        const gData = await gRes.json();
        const first = gData?.results?.[0];
        if (first?.geometry?.location) {
          return sendJson(res, 200, {
            latitude: Number(first.geometry.location.lat),
            longitude: Number(first.geometry.location.lng),
            displayName: first.formatted_address || query,
            provider: 'google',
          });
        }
      }
    }

    // Bias search viewbox around the shop (~100 km box) while allowing broader India results
    const lat = DEFAULT_SHOP_ORIGIN.latitude;
    const lng = DEFAULT_SHOP_ORIGIN.longitude;
    const viewbox = `${lng - 1.0},${lat + 1.0},${lng + 1.0},${lat - 1.0}`;

    const nomUrl = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(
      fullQuery
    )}&countrycodes=in&limit=1&addressdetails=1&viewbox=${encodeURIComponent(viewbox)}`;

    const nomRes = await fetchWithTimeout(
      nomUrl,
      {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'VeeralakshmiSweetStall/1.0',
        },
      },
      8000
    );

    if (!nomRes.ok) {
      return sendJson(res, 502, {
        error: 'Address lookup service is temporarily unavailable. Please drop a pin directly on the map.',
      });
    }

    const results = await nomRes.json();
    const first = Array.isArray(results) ? results[0] : null;
    if (!first) {
      return sendJson(res, 404, {
        error:
          'We could not find that exact address automatically. Please click directly on the map to place your delivery pin.',
      });
    }

    const foundLat = Number(first.lat);
    const foundLng = Number(first.lon);
    if (!isValidCoordinate(foundLat, foundLng)) {
      return sendJson(res, 404, {
        error: 'Could not determine valid coordinates for this address. Please click on the map to place your pin.',
      });
    }

    return sendJson(res, 200, {
      latitude: foundLat,
      longitude: foundLng,
      displayName: first.display_name || query,
      provider: 'nominatim',
    });
  } catch (err) {
    return sendJson(res, 502, {
      error:
        err?.message ||
        'Address lookup timed out. Please click directly on the map to select your delivery location.',
    });
  }
}

export default async function handler(req, res) {
  return handleGeocodeRequest(req, res, process.env);
}

