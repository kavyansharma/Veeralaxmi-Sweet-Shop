import React from 'react';
import { Gift, MapPinOff, Truck } from 'lucide-react';
import { DELIVERY_POLICY, getFreeDeliveryStatus } from '../config/siteConfig';
import { formatPricePaise } from '../lib/catalogService';

/**
 * Displays Veeralakshmi Sweet Stall's confirmed road-distance delivery policy:
 * - Up to 10 km: ₹20
 * - 10 km – 30 km: ₹50
 * - Above 30 km: Delivery unavailable
 * - Orders above ₹1,000: FREE DELIVERY (within 30 km service area only)
 */
export default function DeliveryPolicyCard({
  variant = 'compact',
  subtotalPaise = null,
  thresholdPaise = DELIVERY_POLICY.freeDeliveryAbovePaise,
  maxDistanceKm = DELIVERY_POLICY.maxDistanceKm,
  className = '',
}) {
  const hasSubtotal = typeof subtotalPaise === 'number' && Number.isFinite(subtotalPaise);
  const freeStatus = hasSubtotal ? getFreeDeliveryStatus(subtotalPaise, thresholdPaise) : null;
  const thresholdText = formatPricePaise(thresholdPaise) || DELIVERY_POLICY.freeDeliveryThresholdLabel;

  if (variant === 'section') {
    return (
      <div
        id="delivery-info"
        className={`bg-white border border-gold/35 shadow-sm p-6 sm:p-8 ${className}`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 shrink-0 flex items-center justify-center border border-gold/45 bg-ivory text-maroon">
              <Truck className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-[0.22em] text-gold-dark font-semibold">
                Road-Distance Delivery Policy
              </p>
              <h3 className="font-display text-xl sm:text-2xl font-semibold text-burgundy">
                Delivery Charges
              </h3>
            </div>
          </div>

          <div className="inline-flex items-center gap-2 px-3.5 py-2 bg-maroon text-ivory border border-gold/55 text-xs sm:text-sm font-medium rounded-[2px] w-fit">
            <Gift className="w-4 h-4 text-gold-pale shrink-0" aria-hidden="true" />
            <span>
              Free delivery on orders above {thresholdText} (within {maxDistanceKm} km)
            </span>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          {DELIVERY_POLICY.bands.map((band) => (
            <div
              key={band.id}
              className="p-4 bg-ivory-light border border-gold/30 flex items-center justify-between sm:flex-col sm:items-start gap-2"
            >
              <div>
                <p className="font-display text-base sm:text-lg font-semibold text-burgundy">
                  {band.name}
                </p>
                <p className="text-xs text-umber mt-0.5">{band.description}</p>
              </div>
              <p className="font-display text-xl sm:text-2xl font-semibold text-maroon shrink-0">
                {band.feeLabel}
              </p>
            </div>
          ))}

          <div className="p-4 bg-ivory-dark/45 border border-gold/30 flex items-center justify-between sm:flex-col sm:items-start gap-2">
            <div>
              <p className="font-display text-base sm:text-lg font-semibold text-burgundy">
                Above {maxDistanceKm} km
              </p>
              <p className="text-xs text-umber mt-0.5">
                Outside our {maxDistanceKm} km road delivery radius
              </p>
            </div>
            <p className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-maroon uppercase tracking-wide shrink-0">
              <MapPinOff className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Delivery Unavailable</span>
            </p>
          </div>
        </div>

        <p className="mt-4 text-xs text-umber-light leading-relaxed">
          Charges are calculated from the actual road driving distance from Veeralakshmi Sweet Stall
          at checkout. Free delivery applies automatically when your eligible product subtotal is
          above <strong className="text-burgundy">{thresholdText}</strong> (before delivery charges)
          and your delivery address is within{' '}
          <strong className="text-burgundy">{maxDistanceKm} km</strong>. Store pickup is always free.
        </p>
      </div>
    );
  }

  return (
    <div
      className={`p-4 bg-ivory-light border border-gold/35 text-xs sm:text-sm ${className}`}
      aria-label="Road-distance delivery charges"
    >
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-gold/25">
        <span className="inline-flex items-center gap-1.5 text-xs uppercase tracking-[0.16em] text-gold-dark font-semibold">
          <Truck className="w-3.5 h-3.5 text-maroon" aria-hidden="true" />
          Delivery Charges (Road Distance)
        </span>
        <span className="text-[11px] font-semibold text-maroon">
          Up to {maxDistanceKm} km
        </span>
      </div>

      <dl className="mt-2.5 space-y-1.5 text-xs text-umber-dark">
        {DELIVERY_POLICY.bands.map((band) => (
          <div key={band.id} className="flex items-center justify-between gap-3">
            <dt>{band.name}</dt>
            <dd className="font-semibold text-burgundy">{band.feeLabel}</dd>
          </div>
        ))}
        <div className="flex items-center justify-between gap-3 text-umber">
          <dt>Above {maxDistanceKm} km</dt>
          <dd className="font-medium text-maroon">Delivery unavailable</dd>
        </div>
        <div className="pt-1.5 border-t border-gold/20 flex items-center justify-between gap-3">
          <dt className="font-medium text-burgundy">
            Orders above {thresholdText} (within {maxDistanceKm} km)
          </dt>
          <dd className="font-semibold text-maroon uppercase tracking-wide text-[11px] shrink-0">
            Free Delivery
          </dd>
        </div>
      </dl>

      {freeStatus && (
        <div
          className={`mt-3 px-3 py-2 border text-xs leading-relaxed ${
            freeStatus.qualifies
              ? 'bg-maroon text-ivory border-gold/55'
              : 'bg-white text-umber border-gold/30'
          }`}
        >
          {freeStatus.qualifies ? (
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Gift className="w-3.5 h-3.5 text-gold-pale shrink-0" aria-hidden="true" />
              <span>
                You qualify for <strong>FREE DELIVERY</strong> on addresses within {maxDistanceKm}{' '}
                km (product subtotal above {thresholdText}).
              </span>
            </span>
          ) : freeStatus.isExactlyAtThreshold ? (
            <span>
              <strong className="text-burgundy">
                Free delivery on orders above {thresholdText} (within {maxDistanceKm} km):
              </strong>{' '}
              Add one more item so your subtotal exceeds {thresholdText} to unlock free delivery.
            </span>
          ) : (
            <span>
              <strong className="text-burgundy">
                Free delivery on orders above {thresholdText} (within {maxDistanceKm} km):
              </strong>{' '}
              Add more than {formatPricePaise(freeStatus.gapToThresholdPaise)} in sweets (before
              delivery charges) to unlock free delivery.
            </span>
          )}
        </div>
      )}
    </div>
  );
}
