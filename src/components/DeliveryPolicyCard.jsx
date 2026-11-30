import React from 'react';
import { Gift, Truck } from 'lucide-react';
import { DELIVERY_POLICY, getFreeDeliveryStatus } from '../config/siteConfig';
import { formatPricePaise } from '../lib/catalogService';

/**
 * Displays Veeralakshmi Sweet Stall's confirmed distance-band delivery charges
 * and free-delivery threshold consistently across the storefront.
 *
 * Variants:
 * - "section": Full editorial Delivery Information card for the home page (#contact)
 * - "compact": Clean summary card for Product Details, Cart, and Checkout pages
 */
export default function DeliveryPolicyCard({
  variant = 'compact',
  subtotalPaise = null,
  thresholdPaise = DELIVERY_POLICY.freeDeliveryAbovePaise,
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
                Delivery Information
              </p>
              <h3 className="font-display text-xl sm:text-2xl font-semibold text-burgundy">
                Delivery Charges
              </h3>
            </div>
          </div>

          <div className="inline-flex items-center gap-2 px-3.5 py-2 bg-maroon text-ivory border border-gold/55 text-xs sm:text-sm font-medium rounded-[2px] w-fit">
            <Gift className="w-4 h-4 text-gold-pale shrink-0" aria-hidden="true" />
            <span>Free delivery on orders above {thresholdText}</span>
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
        </div>

        <p className="mt-4 text-xs text-umber-light leading-relaxed">
          Free delivery applies automatically when your eligible product subtotal is above{' '}
          <strong className="text-burgundy">{thresholdText}</strong> (calculated before delivery
          charges). Store pickup from Veeralakshmi Sweet Stall is always free.
        </p>
      </div>
    );
  }

  return (
    <div
      className={`p-4 bg-ivory-light border border-gold/35 text-xs sm:text-sm ${className}`}
      aria-label="Delivery charges information"
    >
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-gold/25">
        <span className="inline-flex items-center gap-1.5 text-xs uppercase tracking-[0.16em] text-gold-dark font-semibold">
          <Truck className="w-3.5 h-3.5 text-maroon" aria-hidden="true" />
          Delivery Charges
        </span>
        <span className="text-[11px] font-semibold text-maroon">
          Free above {thresholdText}
        </span>
      </div>

      <dl className="mt-2.5 space-y-1.5 text-xs text-umber-dark">
        {DELIVERY_POLICY.bands.map((band) => (
          <div key={band.id} className="flex items-center justify-between gap-3">
            <dt>{band.name}</dt>
            <dd className="font-semibold text-burgundy">{band.feeLabel}</dd>
          </div>
        ))}
        <div className="pt-1.5 border-t border-gold/20 flex items-center justify-between gap-3">
          <dt className="font-medium text-burgundy">Orders above {thresholdText}</dt>
          <dd className="font-semibold text-maroon uppercase tracking-wide text-[11px]">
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
                You qualify for <strong>FREE DELIVERY</strong> (product subtotal above{' '}
                {thresholdText}).
              </span>
            </span>
          ) : freeStatus.isExactlyAtThreshold ? (
            <span>
              <strong className="text-burgundy">Free delivery on orders above {thresholdText}:</strong>{' '}
              Add one more item so your subtotal exceeds {thresholdText} to unlock free delivery.
            </span>
          ) : (
            <span>
              <strong className="text-burgundy">Free delivery on orders above {thresholdText}:</strong>{' '}
              Add more than {formatPricePaise(freeStatus.gapToThresholdPaise)} in sweets (before
              delivery charges) to unlock free delivery.
            </span>
          )}
        </div>
      )}
    </div>
  );
}

