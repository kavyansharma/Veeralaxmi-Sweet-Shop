import React, { useEffect } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  MapPin,
  MessageCircle,
  Package,
  Store,
  Truck,
} from 'lucide-react';
import { buildOrderConfirmationWhatsAppUrl, siteConfig } from '../config/siteConfig';
import { useCatalog } from '../context/CatalogContext';
import { formatPricePaise, formatWeightGrams } from '../lib/catalogService';
import { CornerFlourish, SectionDivider } from './Ornament';

function formatIstDateTime(isoString) {
  if (!isoString) return '';
  try {
    return new Intl.DateTimeFormat('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Kolkata',
    }).format(new Date(isoString));
  } catch {
    return isoString;
  }
}

export default function OrderConfirmationPage({ order, onNavigateHome }) {
  const { storeSettings } = useCatalog();

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  if (!order || !order.order_number) {
    return (
      <section className="py-16 sm:py-24 heritage-pattern-ivory min-h-[70vh]">
        <div className="max-w-xl mx-auto px-4 sm:px-6 text-center">
          <div className="bg-white border border-gold/35 shadow-heritage p-8 sm:p-12 gold-double-frame">
            <div className="w-12 h-12 mx-auto flex items-center justify-center border border-gold/45 bg-ivory text-maroon mb-4">
              <Package className="w-5 h-5" aria-hidden="true" />
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-burgundy">
              No Recent Order Found
            </h1>
            <SectionDivider className="my-4" />
            <p className="text-sm sm:text-base text-umber leading-relaxed">
              Your order confirmation appears here immediately after placing an order. Explore our
              collection to start a new order.
            </p>
            <div className="mt-7">
              <a
                href="/#sweets"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigateHome('sweets');
                }}
                className="inline-flex items-center gap-2 px-6 py-3 bg-maroon hover:bg-burgundy text-ivory text-sm font-medium border border-gold/50 rounded-[2px] transition-colors"
              >
                <span>Explore Our Sweets</span>
                <ArrowRight className="w-4 h-4 text-gold-pale" aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      </section>
    );
  }

  const isPickup = order.fulfillment_type === 'pickup';
  const paymentMethodLabel =
    order.payment_method_preference === 'pay_at_pickup' || isPickup
      ? siteConfig.provisionalPaymentMethods.pickup.label
      : siteConfig.provisionalPaymentMethods.delivery.label;
  const whatsappUrl = buildOrderConfirmationWhatsAppUrl(
    order,
    order.store_whatsapp_number || storeSettings?.whatsapp_number
  );

  return (
    <section className="py-12 sm:py-16 lg:py-20 heritage-pattern-ivory min-h-[75vh]">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="relative bg-white border border-gold/45 shadow-heritage-lg p-6 sm:p-10 lg:p-12">
          <CornerFlourish
            position="tl"
            className="hidden sm:block absolute top-3 left-3 text-gold/65 pointer-events-none"
          />
          <CornerFlourish
            position="tr"
            className="hidden sm:block absolute top-3 right-3 text-gold/65 pointer-events-none"
          />
          <CornerFlourish
            position="bl"
            className="hidden sm:block absolute bottom-3 left-3 text-gold/65 pointer-events-none"
          />
          <CornerFlourish
            position="br"
            className="hidden sm:block absolute bottom-3 right-3 text-gold/65 pointer-events-none"
          />

          {/* Confirmation Header */}
          <div className="text-center">
            <div className="w-14 h-14 mx-auto flex items-center justify-center rounded-full bg-maroon text-gold-pale border border-gold/60 shadow-sm mb-5">
              <CheckCircle2 className="w-7 h-7" aria-hidden="true" />
            </div>

            <p className="text-xs uppercase tracking-[0.26em] text-gold-dark font-semibold">
              Order Placed Successfully
            </p>
            <h1 className="mt-2 font-display text-3xl sm:text-4xl font-semibold text-burgundy">
              Thank You for Your Order
            </h1>
            <SectionDivider className="my-5" />
            <p className="text-sm sm:text-base text-umber max-w-xl mx-auto leading-relaxed">
              Your order has been received by <strong>{siteConfig.brandName}</strong>. Please save
              your order number below for reference.
            </p>
          </div>

          {/* Order Number Banner */}
          <div className="mt-8 p-5 bg-maroon text-ivory border border-gold/50 text-center">
            <p className="text-[11px] uppercase tracking-[0.24em] text-gold-pale">Order Number</p>
            <p className="mt-1 font-display text-2xl sm:text-3xl font-semibold tracking-wider text-ivory">
              {order.order_number}
            </p>
            {order.placed_at && (
              <p className="mt-1.5 text-xs text-ivory/80">
                Placed on {formatIstDateTime(order.placed_at)} IST
              </p>
            )}
          </div>

          {/* Status & Fulfillment Grid */}
          <div className="mt-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-4 bg-ivory-light border border-gold/30">
              <div className="flex items-center gap-2 text-xs uppercase tracking-[0.18em] text-gold-dark font-semibold">
                {isPickup ? (
                  <Store className="w-4 h-4 text-maroon" aria-hidden="true" />
                ) : (
                  <Truck className="w-4 h-4 text-maroon" aria-hidden="true" />
                )}
                <span>{isPickup ? 'Store Pickup' : 'Home Delivery'}</span>
              </div>
              <p className="mt-2 text-sm font-medium text-burgundy">
                {order.customer_name || 'Customer'}
              </p>
              {order.customer_phone && (
                <p className="text-xs text-umber mt-0.5">{order.customer_phone}</p>
              )}
              {!isPickup && order.is_for_someone_else && (
                <div className="mt-2.5 pt-2.5 border-t border-gold/25">
                  <p className="text-[10px] uppercase tracking-[0.16em] text-maroon font-semibold">
                    Ordered for Someone Else — Recipient
                  </p>
                  <p className="mt-0.5 text-xs font-semibold text-burgundy">
                    {order.recipient_name}
                  </p>
                  {order.recipient_phone && (
                    <p className="text-xs text-umber">{order.recipient_phone}</p>
                  )}
                </div>
              )}
              {isPickup ? (
                <p className="mt-2 text-xs text-umber flex items-start gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-maroon shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{order.pickup_address}</span>
                </p>
              ) : (
                order.delivery_address_summary && (
                  <p className="mt-2 text-xs text-umber whitespace-pre-line leading-relaxed">
                    {order.delivery_address_summary}
                  </p>
                )
              )}
              {order.delivery_zone_name && (
                <p className="mt-1.5 text-[11px] text-umber-light">
                  Zone: {order.delivery_zone_name}
                  {order.estimated_delivery_text ? ` · ${order.estimated_delivery_text}` : ''}
                </p>
              )}
            </div>

            <div className="p-4 bg-ivory-light border border-gold/30 space-y-2.5 text-sm">
              <div>
                <p className="text-xs uppercase tracking-[0.18em] text-gold-dark font-semibold">
                  Order Status
                </p>
                <p className="mt-1 font-medium text-burgundy capitalize">
                  {String(order.status || 'pending').replace(/_/g, ' ')}
                </p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-[0.18em] text-gold-dark font-semibold">
                  Payment Status
                </p>
                <p className="mt-1 font-medium text-burgundy">
                  Unpaid — {paymentMethodLabel}
                </p>
                <p className="text-[11px] text-umber-light mt-0.5">
                  Provisional payment method; settle on {isPickup ? 'pickup' : 'delivery'}.
                </p>
              </div>
            </div>
          </div>

          {/* Itemized Server Snapshot Table */}
          <div className="mt-7 border border-gold/30">
            <div className="px-4 py-3 bg-ivory border-b border-gold/25">
              <h2 className="font-display text-lg font-semibold text-burgundy">Order Details</h2>
            </div>

            <ul className="divide-y divide-gold/15 px-4">
              {(order.items || []).map((item, idx) => (
                <li
                  key={`${item.product_name}-${item.variant_label}-${idx}`}
                  className="py-3.5 flex items-start justify-between gap-4 text-sm"
                >
                  <div>
                    <p className="font-medium text-burgundy">{item.product_name}</p>
                    <p className="text-xs text-umber-light mt-0.5">
                      {item.variant_label}
                      {item.weight_grams ? ` (${formatWeightGrams(item.weight_grams)})` : ''} ×{' '}
                      {item.quantity} · {formatPricePaise(item.unit_price_paise)} each
                    </p>
                  </div>
                  <span className="font-medium text-maroon shrink-0">
                    {formatPricePaise(item.line_total_paise)}
                  </span>
                </li>
              ))}
            </ul>

            <dl className="px-4 py-4 bg-ivory-light border-t border-gold/25 space-y-2 text-sm">
              <div className="flex items-center justify-between text-umber-dark">
                <dt>Subtotal</dt>
                <dd className="font-medium text-burgundy">
                  {formatPricePaise(order.subtotal_paise)}
                </dd>
              </div>
              <div className="flex items-center justify-between text-umber-dark">
                <dt>
                  {isPickup ? 'Store Pickup' : 'Delivery Charges'}
                  {!isPickup &&
                    order.delivery_distance_km !== null &&
                    order.delivery_distance_km !== undefined && (
                      <span className="ml-1.5 text-xs text-umber-light">
                        ({Number(order.delivery_distance_km).toFixed(1)} km road distance)
                      </span>
                    )}
                </dt>
                <dd className="font-medium text-burgundy">
                  {order.delivery_fee_paise === 0
                    ? 'Free'
                    : formatPricePaise(order.delivery_fee_paise)}
                </dd>
              </div>
              <div className="pt-2.5 border-t border-gold/30 flex items-baseline justify-between">
                <dt className="font-display text-lg font-semibold text-burgundy">Total Amount</dt>
                <dd className="font-display text-2xl font-semibold text-maroon">
                  {formatPricePaise(order.total_paise)}
                </dd>
              </div>
            </dl>
          </div>

          {order.special_instructions && (
            <div className="mt-5 p-4 bg-ivory-light border border-gold/25 text-xs sm:text-sm text-umber">
              <strong className="text-burgundy">Your Order Notes:</strong>{' '}
              {order.special_instructions}
            </div>
          )}

          {/* Actions */}
          <div className="mt-8 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3">
            {whatsappUrl ? (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-maroon hover:bg-burgundy text-ivory text-sm font-medium border border-gold/50 rounded-[2px] transition-colors"
              >
                <MessageCircle className="w-4 h-4 text-gold-pale" aria-hidden="true" />
                <span>Share Order on WhatsApp</span>
              </a>
            ) : (
              <button
                type="button"
                disabled
                title="WhatsApp sharing will be enabled once the store WhatsApp number is configured."
                className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-ivory-dark text-umber-light text-sm font-medium border border-gold/25 rounded-[2px] cursor-not-allowed"
              >
                <MessageCircle className="w-4 h-4 text-umber-light" aria-hidden="true" />
                <span>WhatsApp Sharing Unavailable</span>
              </button>
            )}

            <a
              href="/#sweets"
              onClick={(e) => {
                e.preventDefault();
                onNavigateHome('sweets');
              }}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-ivory-light hover:bg-ivory text-burgundy text-sm font-medium border border-gold/45 rounded-[2px] transition-colors"
            >
              <span>Continue Shopping</span>
              <ArrowRight className="w-4 h-4 text-maroon" aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}

