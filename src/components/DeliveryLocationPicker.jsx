import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  AlertCircle,
  CheckCircle2,
  Crosshair,
  Loader2,
  MapPin,
  MapPinOff,
  Navigation,
  RefreshCw,
  Search,
} from 'lucide-react';
import { SHOP_ORIGIN } from '../config/siteConfig';
import { formatPricePaise } from '../lib/catalogService';
import { geocodeDeliveryLocation } from '../lib/checkoutService';

function createShopDivIcon() {
  return L.divIcon({
    className: 'vlss-map-marker-shop',
    html: `<div style="display:flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:9999px;background:#651D2B;border:2px solid #DFC797;color:#F8F1E5;font-weight:700;font-size:10px;font-family:Georgia,serif;box-shadow:0 3px 10px rgba(0,0,0,0.35);">VLS</div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  });
}

function createCustomerDivIcon() {
  return L.divIcon({
    className: 'vlss-map-marker-customer',
    html: `<div style="position:relative;width:24px;height:24px;"><div style="width:24px;height:24px;border-radius:9999px 9999px 9999px 0;transform:rotate(-45deg);background:#B18A45;border:2px solid #42131D;box-shadow:0 3px 8px rgba(0,0,0,0.35);"></div><div style="position:absolute;top:7px;left:7px;width:10px;height:10px;border-radius:9999px;background:#F8F1E5;"></div></div>`,
    iconSize: [24, 24],
    iconAnchor: [12, 24],
  });
}

/**
 * Interactive OpenStreetMap + Leaflet delivery location picker for checkout.
 * - Centered on VeeraLakshmi Tea and Sweet Stall (9.5114384, 78.0939178, configurable via storeSettings)
 * - Lets customers locate their typed address, click/drag on the map, or use GPS
 * - Triggers server-side road-distance calculation via parent callback
 * - Displays verified road distance, fee, or out-of-range (> 30 km) rejection clearly
 */
export default function DeliveryLocationPicker({
  shopOrigin = SHOP_ORIGIN,
  addressQuery = '',
  isForSomeoneElse = false,
  selectedCoords = null,
  onSelectCoords,
  onAddressDetected,
  quote = null,
  quoteLoading = false,
  quoteError = '',
  onRetryQuote,
  onSwitchToPickup,
  subtotalPaise = 0,
}) {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const customerMarkerRef = useRef(null);
  const shopOriginRef = useRef(shopOrigin);
  shopOriginRef.current = shopOrigin;

  const [locatingAddress, setLocatingAddress] = useState(false);
  const [locatingGps, setLocatingGps] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [resolvedAddressLabel, setResolvedAddressLabel] = useState('');

  const originLat = Number(shopOrigin?.latitude ?? SHOP_ORIGIN.latitude);
  const originLng = Number(shopOrigin?.longitude ?? SHOP_ORIGIN.longitude);
  const maxKm = Number(shopOrigin?.maxDeliveryDistanceKm ?? SHOP_ORIGIN.maxDeliveryDistanceKm);
  const shopName = shopOrigin?.shopName || SHOP_ORIGIN.shopName;

  // Initialize Leaflet map once
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container || mapInstanceRef.current) return;

    const map = L.map(container, {
      center: [originLat, originLng],
      zoom: 12,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    // Fixed shop marker
    L.marker([originLat, originLng], { icon: createShopDivIcon() })
      .addTo(map)
      .bindPopup(`<strong>${shopName}</strong><br/>Delivery origin`);

    // Subtle visual radius guides (10 km and 30 km) — clearly noted as guide only;
    // actual fee uses road driving distance calculated server-side.
    L.circle([originLat, originLng], {
      radius: 10000,
      color: '#B18A45',
      weight: 1.5,
      dashArray: '4 4',
      fillColor: '#DFC797',
      fillOpacity: 0.08,
    }).addTo(map);

    L.circle([originLat, originLng], {
      radius: maxKm * 1000,
      color: '#651D2B',
      weight: 1.5,
      dashArray: '6 4',
      fillColor: '#651D2B',
      fillOpacity: 0.03,
    }).addTo(map);

    map.on('click', (evt) => {
      const lat = Number(evt.latlng.lat.toFixed(6));
      const lng = Number(evt.latlng.lng.toFixed(6));
      setLookupError('');
      setResolvedAddressLabel('');
      onSelectCoords({ latitude: lat, longitude: lng, source: 'map_click' });

      // Best-effort reverse lookup to show readable location label
      geocodeDeliveryLocation({ mode: 'reverse', latitude: lat, longitude: lng })
        .then((rev) => {
          if (rev?.displayName) {
            setResolvedAddressLabel(rev.displayName);
          }
          if (onAddressDetected && (rev?.city || rev?.postalCode)) {
            onAddressDetected(rev);
          }
        })
        .catch(() => {
          // Optional enhancement only; road quote still works from coordinates
        });
    });

    mapInstanceRef.current = map;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      customerMarkerRef.current = null;
    };
  }, [originLat, originLng, maxKm, shopName]);

  // Sync customer pin marker when selectedCoords changes
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (!selectedCoords) {
      if (customerMarkerRef.current) {
        customerMarkerRef.current.remove();
        customerMarkerRef.current = null;
      }
      return;
    }

    const latLng = [selectedCoords.latitude, selectedCoords.longitude];
    if (!customerMarkerRef.current) {
      const marker = L.marker(latLng, {
        icon: createCustomerDivIcon(),
        draggable: true,
      }).addTo(map);

      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        const lat = Number(pos.lat.toFixed(6));
        const lng = Number(pos.lng.toFixed(6));
        setLookupError('');
        setResolvedAddressLabel('');
        onSelectCoords({ latitude: lat, longitude: lng, source: 'map_drag' });
      });

      customerMarkerRef.current = marker;
    } else {
      customerMarkerRef.current.setLatLng(latLng);
    }

    // Frame both shop and customer pin comfortably
    const bounds = L.latLngBounds([
      [originLat, originLng],
      [selectedCoords.latitude, selectedCoords.longitude],
    ]);
    map.fitBounds(bounds.pad(0.25), { maxZoom: 14 });
  }, [selectedCoords?.latitude, selectedCoords?.longitude, originLat, originLng]);

  const handleLocateTypedAddress = async () => {
    const query = addressQuery.trim();
    if (query.length < 3) {
      setLookupError(
        'Enter your delivery address, city, or PIN code in Step 2 below first, or click directly on the map to drop your pin.'
      );
      return;
    }

    setLookupError('');
    setLocatingAddress(true);
    try {
      const result = await geocodeDeliveryLocation({ mode: 'forward', query });
      setResolvedAddressLabel(result.displayName || query);
      onSelectCoords({
        latitude: Number(result.latitude.toFixed(6)),
        longitude: Number(result.longitude.toFixed(6)),
        addressLabel: result.displayName || query,
        source: 'address_lookup',
      });
    } catch (err) {
      setLookupError(
        err?.message || 'Unable to locate this address. Please click directly on the map.'
      );
    } finally {
      setLocatingAddress(false);
    }
  };

  const handleUseCurrentLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLookupError(
        'Location detection is not supported in this browser. Please click directly on the map.'
      );
      return;
    }

    setLookupError('');
    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = Number(position.coords.latitude.toFixed(6));
        const lng = Number(position.coords.longitude.toFixed(6));
        setLocatingGps(false);
        setResolvedAddressLabel('');
        onSelectCoords({ latitude: lat, longitude: lng, source: 'gps' });

        geocodeDeliveryLocation({ mode: 'reverse', latitude: lat, longitude: lng })
          .then((rev) => {
            if (rev?.displayName) setResolvedAddressLabel(rev.displayName);
            if (onAddressDetected && (rev?.city || rev?.postalCode)) {
              onAddressDetected(rev);
            }
          })
          .catch(() => {});
      },
      (geoErr) => {
        setLocatingGps(false);
        const msg =
          geoErr?.code === 1
            ? 'Location permission was denied. Please click directly on the map or locate your typed address.'
            : 'Unable to fetch your current GPS location. Please click directly on the map.';
        setLookupError(msg);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  };

  const feeFreeEligible = subtotalPaise > 100000;
  const computedDisplayFeePaise =
    quote?.serviceable && typeof quote.baseDeliveryFeePaise === 'number'
      ? feeFreeEligible
        ? 0
        : quote.baseDeliveryFeePaise
      : null;

  return (
    <div id="checkout-delivery-location" className="mt-5 pt-5 border-t border-gold/20 space-y-3.5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <p className="text-xs uppercase tracking-[0.18em] text-umber-dark font-semibold">
            Optional Map Pin &amp; Road Distance Check
          </p>
          <p className="text-xs text-umber mt-0.5">
            {isForSomeoneElse
              ? `Ordering for someone else: enter the recipient's full address manually below. Optionally click "Locate Typed Address" or place a pin on the map at the recipient's location.`
              : `Optional convenience — type your address manually below, or click on the map / use current location to pre-fill and check exact road distance from ${shopName}.`}
          </p>
        </div>
      </div>

      {/* Location Action Buttons */}
      <div className="flex flex-wrap gap-2.5">
        <button
          type="button"
          onClick={handleLocateTypedAddress}
          disabled={locatingAddress || locatingGps}
          className="inline-flex items-center gap-2 px-3.5 py-2 bg-maroon hover:bg-burgundy disabled:opacity-50 text-ivory text-xs font-medium border border-gold/45 rounded-[2px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
        >
          {locatingAddress ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-gold-pale" aria-hidden="true" />
          ) : (
            <Search className="w-3.5 h-3.5 text-gold-pale" aria-hidden="true" />
          )}
          <span>Locate Typed Address on Map</span>
        </button>

        {!isForSomeoneElse && (
          <button
            type="button"
            onClick={handleUseCurrentLocation}
            disabled={locatingGps || locatingAddress}
            className="inline-flex items-center gap-2 px-3.5 py-2 bg-ivory-light hover:bg-ivory disabled:opacity-50 text-burgundy text-xs font-medium border border-gold/45 rounded-[2px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
          >
            {locatingGps ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-maroon" aria-hidden="true" />
            ) : (
              <Crosshair className="w-3.5 h-3.5 text-maroon" aria-hidden="true" />
            )}
            <span>Use My Current Location (Optional)</span>
          </button>
        )}
      </div>

      {lookupError && (
        <div
          role="alert"
          className="p-3 bg-maroon/5 border border-maroon/35 text-xs text-maroon flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{lookupError}</span>
        </div>
      )}

      {/* Interactive Map Container */}
      <div className="relative border border-gold/40 bg-ivory-light overflow-hidden">
        <div
          ref={mapContainerRef}
          className="w-full h-64 sm:h-72 z-0"
          aria-label="Interactive delivery location map"
        />
        <div className="px-3 py-1.5 bg-ivory border-t border-gold/25 flex flex-wrap items-center justify-between gap-2 text-[11px] text-umber-light">
          <span className="inline-flex items-center gap-1.5">
            <MapPin className="w-3 h-3 text-maroon" aria-hidden="true" />
            <span>
              Origin: <strong className="text-burgundy">{shopName}</strong> (rings are visual
              guides; exact charge uses road distance)
            </span>
          </span>
          {selectedCoords && (
            <span className="text-[11px] font-medium text-maroon">
              Delivery pin placed
            </span>
          )}
        </div>
      </div>

      {resolvedAddressLabel && (
        <p className="text-xs text-umber bg-ivory-light px-3 py-2 border border-gold/25">
          <strong className="text-burgundy">Selected map point:</strong> {resolvedAddressLabel}
        </p>
      )}

      {/* Road Distance Calculation Status */}
      {quoteLoading && (
        <div
          role="status"
          className="p-3.5 bg-ivory-light border border-gold/35 text-xs sm:text-sm text-burgundy flex items-center gap-2.5"
        >
          <Loader2 className="w-4 h-4 animate-spin text-maroon shrink-0" aria-hidden="true" />
          <span>Calculating actual road driving distance from {shopName}…</span>
        </div>
      )}

      {!quoteLoading && quoteError && (
        <div
          role="alert"
          className="p-3.5 bg-maroon/5 border border-maroon/40 text-xs sm:text-sm text-maroon flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{quoteError}</span>
          </div>
          {selectedCoords && onRetryQuote && (
            <button
              type="button"
              onClick={onRetryQuote}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-ivory border border-maroon/35 text-xs font-medium text-maroon shrink-0 self-start sm:self-center"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Retry</span>
            </button>
          )}
        </div>
      )}

      {!quoteLoading && !quoteError && quote && !quote.serviceable && (
        <div
          role="alert"
          data-testid="delivery-out-of-range"
          className="p-4 bg-maroon text-ivory border border-gold/55 text-xs sm:text-sm space-y-2.5 shadow-sm"
        >
          <div className="flex items-start gap-2.5">
            <MapPinOff className="w-5 h-5 text-gold-pale shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-semibold text-ivory">
                Delivery Unavailable — Road Distance {Number(quote.distanceKm).toFixed(1)} km
              </p>
              <p className="mt-1 text-ivory/90 leading-relaxed">
                {quote.reason ||
                  `Delivery is only available within ${maxKm} km road distance from ${shopName}. Free delivery on orders above ₹1,000 applies only within ${maxKm} km.`}
              </p>
            </div>
          </div>
          {onSwitchToPickup && (
            <button
              type="button"
              onClick={onSwitchToPickup}
              className="inline-flex items-center gap-2 px-3.5 py-2 bg-gold hover:bg-gold-light text-burgundy-deep text-xs font-semibold rounded-[2px] transition-colors"
            >
              <span>Switch to Store Pickup (Free)</span>
            </button>
          )}
        </div>
      )}

      {!quoteLoading && !quoteError && quote && quote.serviceable && (
        <div
          role="status"
          data-testid="delivery-quote-verified"
          className="p-3.5 bg-ivory border border-gold/55 text-xs sm:text-sm text-burgundy flex flex-col sm:flex-row sm:items-center justify-between gap-2"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-maroon shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-semibold text-burgundy">
                Verified Road Distance: {Number(quote.distanceKm).toFixed(1)} km
                {quote.durationMinutes ? ` (~${quote.durationMinutes} min drive)` : ''}
              </p>
              <p className="text-xs text-umber mt-0.5">
                {computedDisplayFeePaise === 0 ? (
                  <>
                    <strong className="text-maroon">FREE DELIVERY</strong> — Product subtotal is
                    above ₹1,000 and within {maxKm} km (standard fee{' '}
                    {formatPricePaise(quote.baseDeliveryFeePaise)} waived).
                  </>
                ) : (
                  <>
                    Band: <strong>{quote.bandName}</strong> · Delivery charge:{' '}
                    <strong className="text-maroon">
                      {formatPricePaise(computedDisplayFeePaise)}
                    </strong>
                  </>
                )}
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-gold/40 text-[10px] uppercase tracking-[0.14em] text-gold-dark font-semibold self-start sm:self-center shrink-0">
            <Navigation className="w-3 h-3 text-maroon" aria-hidden="true" />
            <span>Road Verified</span>
          </span>
        </div>
      )}
    </div>
  );
}

