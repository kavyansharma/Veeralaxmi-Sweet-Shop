import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  MapPin,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Store,
  Truck,
} from 'lucide-react';
import { useCart } from '../context/CartContext';
import {
  DELIVERY_POLICY,
  SHOP_ORIGIN,
  calculateRoadDeliveryFee,
  getFreeDeliveryStatus,
  siteConfig,
} from '../config/siteConfig';
import { formatPricePaise } from '../lib/catalogService';
import {
  fetchCheckoutConfig,
  generateIdempotencyKey,
  placeCustomerOrder,
  requestRoadDeliveryQuote,
} from '../lib/checkoutService';
import { CornerFlourish, SectionDivider } from './Ornament';
import DeliveryPolicyCard from './DeliveryPolicyCard';
import DeliveryLocationPicker from './DeliveryLocationPicker';

const OCCASION_OPTIONS = [
  { value: '', label: 'Select an occasion (optional)' },
  { value: 'everyday', label: 'Everyday / Home Enjoyment' },
  { value: 'festival', label: 'Festival Celebration' },
  { value: 'wedding', label: 'Wedding / Muhurtham' },
  { value: 'family_celebration', label: 'Family Celebration' },
  { value: 'birthday', label: 'Birthday Celebration' },
  { value: 'corporate_gifting', label: 'Corporate Gifting' },
];

export default function CheckoutPage({
  onNavigateHome,
  onNavigatePath,
  onOrderConfirmed,
}) {
  const {
    items,
    totalItems,
    subtotalPaise,
    hasUnavailableItems,
    hasUnverifiedItems,
    hasProvisionalTestItems,
    catalogLoading,
    catalogError,
    refetchCatalog,
    clearCart,
  } = useCart();

  const [configLoading, setConfigLoading] = useState(true);
  const [configError, setConfigError] = useState(null);
  const [deliveryZones, setDeliveryZones] = useState([]);
  const [storeSettings, setStoreSettings] = useState(null);
  const [configRetry, setConfigRetry] = useState(0);

  const [fulfillmentType, setFulfillmentType] = useState('delivery');
  const [isForSomeoneElse, setIsForSomeoneElse] = useState(false);
  const [showOptionalMap, setShowOptionalMap] = useState(false);
  const [selectedCoords, setSelectedCoords] = useState(null);
  const [deliveryQuote, setDeliveryQuote] = useState(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState('');
  const [quoteRetry, setQuoteRetry] = useState(0);
  const quoteRequestSeqRef = useRef(0);

  const [form, setForm] = useState({
    customerName: '',
    customerPhone: '',
    customerEmail: '',
    recipientName: '',
    recipientPhone: '',
    deliveryHouseFlat: '',
    deliveryBuildingName: '',
    deliveryStreetRoad: '',
    deliveryAreaLocality: '',
    deliveryLandmark: '',
    deliveryCity: '',
    deliveryState: 'Tamil Nadu',
    deliveryPostalCode: '',
    occasionType: '',
    specialInstructions: '',
  });

  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [testValidationPassed, setTestValidationPassed] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // One idempotency key per checkout attempt to guarantee zero duplicate orders
  const idempotencyKeyRef = useRef(generateIdempotencyKey());
  const inFlightRef = useRef(false);

  // Rotate idempotency key only if cart items or fulfillment method meaningfully change before a new submission
  const cartSignature = useMemo(
    () =>
      items
        .map((i) => `${i.variantId}:${i.quantity}`)
        .sort()
        .join('|'),
    [items]
  );

  useEffect(() => {
    idempotencyKeyRef.current = generateIdempotencyKey();
  }, [cartSignature, fulfillmentType, deliveryQuote?.quoteId]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  useEffect(() => {
    let active = true;
    setConfigLoading(true);
    setConfigError(null);

    fetchCheckoutConfig()
      .then((data) => {
        if (!active) return;
        setDeliveryZones(data.deliveryZones);
        setStoreSettings(data.storeSettings);
        setConfigLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setConfigError(
          err?.message || 'Unable to load store settings right now.'
        );
        setConfigLoading(false);
      });

    return () => {
      active = false;
    };
  }, [configRetry]);

  const shopOrigin = useMemo(() => {
    const lat = Number(storeSettings?.store_latitude);
    const lng = Number(storeSettings?.store_longitude);
    const maxKm = Number(storeSettings?.max_delivery_distance_km);
    return {
      shopName: storeSettings?.store_name || SHOP_ORIGIN.shopName,
      latitude: Number.isFinite(lat) ? lat : SHOP_ORIGIN.latitude,
      longitude: Number.isFinite(lng) ? lng : SHOP_ORIGIN.longitude,
      maxDeliveryDistanceKm:
        Number.isFinite(maxKm) && maxKm > 0 ? maxKm : SHOP_ORIGIN.maxDeliveryDistanceKm,
    };
  }, [storeSettings]);

  const addressSearchQuery = useMemo(() => {
    return [
      form.deliveryHouseFlat,
      form.deliveryBuildingName,
      form.deliveryStreetRoad,
      form.deliveryAreaLocality,
      form.deliveryCity,
      form.deliveryPostalCode,
      form.deliveryState,
    ]
      .map((s) => (s || '').trim())
      .filter(Boolean)
      .join(', ');
  }, [
    form.deliveryHouseFlat,
    form.deliveryBuildingName,
    form.deliveryStreetRoad,
    form.deliveryAreaLocality,
    form.deliveryCity,
    form.deliveryPostalCode,
    form.deliveryState,
  ]);

  // Fetch authoritative server-side road-distance quote whenever customer coordinates change
  useEffect(() => {
    if (fulfillmentType !== 'delivery' || !selectedCoords) {
      return;
    }

    const requestSeq = ++quoteRequestSeqRef.current;
    setQuoteLoading(true);
    setQuoteError('');

    requestRoadDeliveryQuote({
      latitude: selectedCoords.latitude,
      longitude: selectedCoords.longitude,
      addressLabel: selectedCoords.addressLabel || addressSearchQuery,
      subtotalPaise,
    })
      .then((quoteData) => {
        if (quoteRequestSeqRef.current !== requestSeq) return;
        setDeliveryQuote(quoteData);
        setQuoteLoading(false);
      })
      .catch((err) => {
        if (quoteRequestSeqRef.current !== requestSeq) return;
        setDeliveryQuote(null);
        setQuoteError(
          err?.message ||
            'Unable to verify road driving distance right now. Please try again.'
        );
        setQuoteLoading(false);
      });
  }, [
    fulfillmentType,
    selectedCoords?.latitude,
    selectedCoords?.longitude,
    quoteRetry,
  ]);

  const isAcceptingOrders = storeSettings ? storeSettings.is_accepting_orders !== false : true;

  const matchedZone = useMemo(() => {
    if (!deliveryQuote?.serviceable || deliveryZones.length === 0) return null;
    if (deliveryQuote.deliveryZoneId) {
      const byId = deliveryZones.find((z) => z.id === deliveryQuote.deliveryZoneId);
      if (byId) return byId;
    }
    return deliveryZones.find((z) => z.name === deliveryQuote.bandName) || null;
  }, [deliveryQuote, deliveryZones]);

  const effectiveMinOrderPaise = useMemo(() => {
    const storeMin = storeSettings?.min_order_paise || 0;
    const zoneMin = fulfillmentType === 'delivery' ? matchedZone?.min_order_paise || 0 : 0;
    return Math.max(storeMin, zoneMin);
  }, [storeSettings, matchedZone, fulfillmentType]);

  const activeFreeDeliveryThresholdPaise = DELIVERY_POLICY.freeDeliveryAbovePaise;

  const roadEvaluation = useMemo(() => {
    if (fulfillmentType === 'pickup') {
      return calculateRoadDeliveryFee({ fulfillmentType: 'pickup', subtotalPaise });
    }
    if (!deliveryQuote || typeof deliveryQuote.distanceMeters !== 'number') {
      return {
        serviceable: false,
        deliveryFeePaise: null,
        baseDeliveryFeePaise: null,
        freeDeliveryApplied: false,
        bandName: null,
        reason: null,
      };
    }
    return calculateRoadDeliveryFee({
      fulfillmentType: 'delivery',
      distanceMeters: deliveryQuote.distanceMeters,
      subtotalPaise,
      maxDistanceKm: deliveryQuote.maxDistanceKm || shopOrigin.maxDeliveryDistanceKm,
    });
  }, [fulfillmentType, deliveryQuote, subtotalPaise, shopOrigin.maxDeliveryDistanceKm]);

  const hasVerifiedRoadQuote =
    fulfillmentType === 'delivery' &&
    Boolean(
      deliveryQuote &&
        deliveryQuote.verified &&
        deliveryQuote.serviceable &&
        deliveryQuote.quoteId &&
        roadEvaluation.serviceable &&
        !quoteLoading &&
        !quoteError
    );

  const isDeliveryOutOfRange =
    fulfillmentType === 'delivery' &&
    Boolean(deliveryQuote && (!deliveryQuote.serviceable || !roadEvaluation.serviceable));

  const freeDeliveryStatus = useMemo(
    () => getFreeDeliveryStatus(subtotalPaise, activeFreeDeliveryThresholdPaise),
    [subtotalPaise, activeFreeDeliveryThresholdPaise]
  );

  const estimatedDeliveryFeePaise = useMemo(() => {
    if (fulfillmentType === 'pickup') return 0;
    if (isDeliveryOutOfRange) return null;
    if (hasVerifiedRoadQuote) return roadEvaluation.deliveryFeePaise;
    if (freeDeliveryStatus.qualifies) return 0;
    if (storeSettings?.default_delivery_fee_paise > 0) {
      return storeSettings.default_delivery_fee_paise;
    }
    return 0;
  }, [
    fulfillmentType,
    isDeliveryOutOfRange,
    hasVerifiedRoadQuote,
    roadEvaluation.deliveryFeePaise,
    freeDeliveryStatus.qualifies,
    storeSettings?.default_delivery_fee_paise,
  ]);

  const estimatedTotalPaise =
    estimatedDeliveryFeePaise !== null ? subtotalPaise + estimatedDeliveryFeePaise : subtotalPaise;
  const belowMinOrder = effectiveMinOrderPaise > 0 && subtotalPaise < effectiveMinOrderPaise;

  const provisionalPayment =
    fulfillmentType === 'pickup'
      ? siteConfig.provisionalPaymentMethods.pickup
      : siteConfig.provisionalPaymentMethods.delivery;

  const handleFieldChange = (field) => (e) => {
    const value = e.target.value;
    setForm((prev) => {
      const next = { ...prev, [field]: value };
      // When ordering for self, keep recipient name & phone in sync automatically
      // unless the customer explicitly edits recipient fields separately.
      if (!isForSomeoneElse) {
        if (field === 'customerName' && prev.recipientName === prev.customerName) {
          next.recipientName = value;
        }
        if (field === 'customerPhone' && prev.recipientPhone === prev.customerPhone) {
          next.recipientPhone = value;
        }
      }
      return next;
    });
    setFieldErrors((prev) => {
      const clearRecipientName = !isForSomeoneElse && field === 'customerName' && prev.recipientName;
      const clearRecipientPhone = !isForSomeoneElse && field === 'customerPhone' && prev.recipientPhone;
      if (!prev[field] && !clearRecipientName && !clearRecipientPhone) return prev;
      const next = { ...prev };
      delete next[field];
      if (clearRecipientName) delete next.recipientName;
      if (clearRecipientPhone) delete next.recipientPhone;
      return next;
    });
    if (submitError) setSubmitError('');
    if (testValidationPassed) setTestValidationPassed(false);
  };

  const handleToggleForSomeoneElse = (checked) => {
    setIsForSomeoneElse(checked);
    setSubmitError('');
    if (checked) {
      // Clear recipient details and any GPS-based pin so the delivery belongs
      // strictly to the recipient rather than the customer's own location.
      setForm((prev) => ({
        ...prev,
        recipientName: '',
        recipientPhone: '',
      }));
      if (selectedCoords?.source === 'gps') {
        setSelectedCoords(null);
        setDeliveryQuote(null);
        setQuoteError('');
      }
    } else {
      setForm((prev) => ({
        ...prev,
        recipientName: prev.customerName,
        recipientPhone: prev.customerPhone,
      }));
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next.recipientName;
        delete next.recipientPhone;
        return next;
      });
    }
  };

  const FIELD_INPUT_IDS = {
    deliveryLocation: 'checkout-delivery-location',
    customerName: 'checkout-name',
    customerPhone: 'checkout-phone',
    customerEmail: 'checkout-email',
    recipientName: 'checkout-recipient-name',
    recipientPhone: 'checkout-recipient-phone',
    deliveryHouseFlat: 'checkout-house-flat',
    deliveryBuildingName: 'checkout-building-name',
    deliveryStreetRoad: 'checkout-street-road',
    deliveryAreaLocality: 'checkout-area-locality',
    deliveryCity: 'checkout-city',
    deliveryState: 'checkout-state',
    deliveryPostalCode: 'checkout-postal',
    specialInstructions: 'checkout-instructions',
  };

  const validateForm = () => {
    const errors = {};
    const name = form.customerName.trim();
    const phoneDigits = form.customerPhone.replace(/\D/g, '');
    const email = form.customerEmail.trim();

    if (fulfillmentType === 'delivery' && isDeliveryOutOfRange) {
      errors.deliveryLocation =
        deliveryQuote?.reason ||
        `Delivery is unavailable beyond ${shopOrigin.maxDeliveryDistanceKm} km. Please select Store Pickup or a closer address.`;
    }

    if (name.length < 2) {
      errors.customerName = 'Please enter your full name.';
    }
    if (!/^(?:91)?[6-9]\d{9}$/.test(phoneDigits) && (phoneDigits.length !== 10 || !/^\d{10}$/.test(phoneDigits))) {
      errors.customerPhone = 'Please enter a valid 10-digit mobile number.';
    }
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      errors.customerEmail = 'Please enter a valid email address.';
    }

    if (fulfillmentType === 'delivery') {
      const effectiveRecipientName = (form.recipientName || (!isForSomeoneElse ? form.customerName : '')).trim();
      const effectiveRecipientPhoneDigits = (
        form.recipientPhone || (!isForSomeoneElse ? form.customerPhone : '')
      ).replace(/\D/g, '');

      if (effectiveRecipientName.length < 2) {
        errors.recipientName = "Please enter the recipient's full name.";
      }
      if (
        !/^(?:91)?[6-9]\d{9}$/.test(effectiveRecipientPhoneDigits) &&
        (effectiveRecipientPhoneDigits.length !== 10 || !/^\d{10}$/.test(effectiveRecipientPhoneDigits))
      ) {
        errors.recipientPhone = "Please enter a valid 10-digit recipient mobile number.";
      }
      if (!form.deliveryHouseFlat.trim()) {
        errors.deliveryHouseFlat = 'Please enter the House / Flat number.';
      }
      if (form.deliveryStreetRoad.trim().length < 2) {
        errors.deliveryStreetRoad = 'Please enter the Street / Road name.';
      }
      if (form.deliveryAreaLocality.trim().length < 2) {
        errors.deliveryAreaLocality = 'Please enter the Area / Sector / Locality.';
      }
      if (form.deliveryCity.trim().length < 2) {
        errors.deliveryCity = 'Please enter the City.';
      }
      if (form.deliveryState.trim().length < 2) {
        errors.deliveryState = 'Please enter the State.';
      }
      const pin = form.deliveryPostalCode.trim();
      if (!/^\d{6}$/.test(pin)) {
        errors.deliveryPostalCode = 'Please enter a valid 6-digit PIN code.';
      }
    }

    if (form.specialInstructions.trim().length > 500) {
      errors.specialInstructions = 'Delivery instructions must be 500 characters or fewer.';
    }

    setFieldErrors(errors);

    const errorKeys = Object.keys(errors);
    if (errorKeys.length > 0) {
      const firstKey = errorKeys[0];
      const firstErrorText = errors[firstKey];
      setSubmitError(
        errorKeys.length === 1
          ? firstErrorText
          : `${firstErrorText} (${errorKeys.length} fields need attention above.)`
      );
      const targetId = FIELD_INPUT_IDS[firstKey];
      if (targetId && typeof document !== 'undefined') {
        window.requestAnimationFrame(() => {
          const el = document.getElementById(targetId);
          if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            el.focus({ preventScroll: true });
          }
        });
      }
      return false;
    }

    return true;
  };

  const handleTestValidateForm = () => {
    setSubmitError('');
    setTestValidationPassed(false);
    if (validateForm()) {
      setTestValidationPassed(true);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (inFlightRef.current || submitting) return;

    setSubmitError('');
    setTestValidationPassed(false);

    if (hasProvisionalTestItems) {
      setSubmitError(
        'Order submission is locked while TEST PRICES — NOT FINAL are in your cart. Replace TEST variants with owner-approved prices to enable live orders.'
      );
      return;
    }

    if (items.length === 0) {
      setSubmitError('Your cart is empty. Please add sweets before placing an order.');
      return;
    }

    if (catalogLoading || configLoading) {
      setSubmitError('Please wait while live prices and store settings finish loading.');
      return;
    }

    if (catalogError || hasUnverifiedItems) {
      setSubmitError(
        'Current catalogue prices could not be verified. Please retry loading the catalogue before placing your order.'
      );
      return;
    }

    if (configError) {
      setSubmitError(
        'Delivery zones and store ordering settings could not be loaded. Please click Retry above before placing your order.'
      );
      return;
    }

    if (hasUnavailableItems) {
      setSubmitError('Please remove unavailable items or adjust quantities in your cart first.');
      return;
    }

    if (!isAcceptingOrders) {
      setSubmitError(
        'Online ordering is temporarily paused. Please contact us on WhatsApp or visit our stall.'
      );
      return;
    }

    if (belowMinOrder) {
      setSubmitError(
        `Minimum order value is ${formatPricePaise(effectiveMinOrderPaise)}. Please add more items to continue.`
      );
      return;
    }

    if (!validateForm()) return;

    inFlightRef.current = true;
    setSubmitting(true);

    try {
      const effectiveRecipientName =
        fulfillmentType === 'delivery'
          ? (form.recipientName || (!isForSomeoneElse ? form.customerName : '')).trim()
          : '';
      const effectiveRecipientPhone =
        fulfillmentType === 'delivery'
          ? (form.recipientPhone || (!isForSomeoneElse ? form.customerPhone : '')).trim()
          : '';

      const composedLine1 = [
        form.deliveryHouseFlat.trim(),
        form.deliveryBuildingName.trim(),
        form.deliveryStreetRoad.trim(),
      ]
        .filter(Boolean)
        .join(', ');

      const serverConfirmation = await placeCustomerOrder({
        idempotencyKey: idempotencyKeyRef.current,
        fulfillmentType,
        deliveryZoneId:
          fulfillmentType === 'delivery'
            ? deliveryQuote?.deliveryZoneId || matchedZone?.id || null
            : null,
        deliveryQuoteId:
          fulfillmentType === 'delivery' && hasVerifiedRoadQuote
            ? deliveryQuote?.quoteId || null
            : null,
        customerName: form.customerName,
        customerPhone: form.customerPhone,
        customerEmail: form.customerEmail,
        isForSomeoneElse: fulfillmentType === 'delivery' ? isForSomeoneElse : false,
        recipientName: effectiveRecipientName,
        recipientPhone: effectiveRecipientPhone,
        deliveryHouseFlat: form.deliveryHouseFlat,
        deliveryBuildingName: form.deliveryBuildingName,
        deliveryStreetRoad: form.deliveryStreetRoad,
        deliveryAreaLocality: form.deliveryAreaLocality,
        deliveryAddressLine1: composedLine1,
        deliveryAddressLine2: form.deliveryAreaLocality,
        deliveryLandmark: form.deliveryLandmark,
        deliveryCity: form.deliveryCity,
        deliveryState: form.deliveryState,
        deliveryPostalCode: form.deliveryPostalCode,
        occasionType: form.occasionType,
        specialInstructions: form.specialInstructions,
        paymentMethodPreference: provisionalPayment.code,
        items,
      });

      const confirmationPayload = {
        ...serverConfirmation,
        customer_name: form.customerName.trim(),
        customer_phone: form.customerPhone.trim(),
        customer_email: form.customerEmail.trim() || null,
        is_for_someone_else: fulfillmentType === 'delivery' ? isForSomeoneElse : false,
        recipient_name: fulfillmentType === 'delivery' ? effectiveRecipientName : null,
        recipient_phone: fulfillmentType === 'delivery' ? effectiveRecipientPhone : null,
        delivery_address_summary:
          fulfillmentType === 'delivery'
            ? [
                composedLine1,
                form.deliveryAreaLocality.trim(),
                [form.deliveryCity.trim(), form.deliveryState.trim(), form.deliveryPostalCode.trim()]
                  .filter(Boolean)
                  .join(', '),
              ]
                .filter(Boolean)
                .join('\n')
            : null,
        special_instructions: form.specialInstructions.trim() || null,
        pickup_address: storeSettings?.address_text || siteConfig.contact.address,
        pickup_hours: storeSettings?.opening_hours_text || siteConfig.contact.openingHours,
        store_whatsapp_number: storeSettings?.whatsapp_number || null,
      };

      clearCart();
      idempotencyKeyRef.current = generateIdempotencyKey();
      refetchCatalog();
      onOrderConfirmed(confirmationPayload);
    } catch (err) {
      if (/stock|out of stock/i.test(err?.message || '')) {
        refetchCatalog();
      }
      setSubmitError(
        err?.message || 'We could not place your order right now. Please verify your details and try again.'
      );
    } finally {
      inFlightRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <section className="py-12 sm:py-16 lg:py-20 heritage-pattern-ivory min-h-[75vh]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <a
            href="/cart"
            onClick={(e) => {
              e.preventDefault();
              onNavigatePath('/cart');
            }}
            className="inline-flex items-center gap-2 text-sm font-medium text-umber-dark hover:text-maroon transition-colors"
          >
            <ArrowLeft className="w-4 h-4 text-gold-dark" aria-hidden="true" />
            <span>Back to Cart</span>
          </a>
        </div>

        <div className="text-center max-w-2xl mx-auto mb-12">
          <p className="text-xs uppercase tracking-[0.26em] text-gold-dark font-semibold mb-2">
            Checkout
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-burgundy">
            Complete Your Sweet Order
          </h1>
          <SectionDivider className="my-4" />
          <p className="text-sm sm:text-base text-umber">
            Choose home delivery or store pickup and review your order details before placing your
            order.
          </p>
        </div>

        {/* Empty Cart Guard */}
        {items.length === 0 ? (
          <div className="max-w-xl mx-auto bg-white border border-gold/35 shadow-heritage p-8 sm:p-12 text-center gold-double-frame">
            <div className="w-14 h-14 mx-auto flex items-center justify-center border border-gold/45 bg-ivory text-maroon mb-5">
              <ShoppingBag className="w-6 h-6" aria-hidden="true" />
            </div>
            <h2 className="font-display text-2xl font-semibold text-burgundy">
              No Items to Check Out
            </h2>
            <p className="mt-3 text-sm sm:text-base text-umber leading-relaxed">
              Your cart is empty. Add your favourite freshly prepared sweets before proceeding to
              checkout.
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
                <span>Browse Our Sweets</span>
              </a>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate>
            {/* Config & Catalogue Verification Banners */}
            {hasProvisionalTestItems && (
              <div
                role="status"
                data-testid="checkout-test-prices-banner"
                className="mb-6 flex items-start gap-3 p-4 bg-ivory border border-maroon/45 text-sm text-burgundy shadow-sm"
              >
                <AlertCircle className="w-5 h-5 text-maroon shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="text-xs sm:text-sm font-semibold uppercase tracking-[0.15em] text-maroon">
                    TEST PRICES — NOT FINAL (ORDER SUBMISSION LOCKED)
                  </p>
                  <p className="mt-1 text-xs sm:text-sm text-umber">
                    Your cart includes provisional test variants. You can test delivery/pickup
                    selection and checkout form validation below, but actual order submission is
                    disabled until final shop prices are approved and loaded.
                  </p>
                </div>
              </div>
            )}

            {catalogError && (
              <div
                role="alert"
                className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 bg-white border border-maroon/40 text-sm text-burgundy shadow-sm"
              >
                <div className="flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-maroon shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <p className="font-semibold">Unable to verify current catalogue prices</p>
                    <p className="text-xs text-umber mt-0.5">{catalogError}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={refetchCatalog}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-ivory hover:bg-ivory-dark border border-gold/45 text-xs font-medium text-burgundy shrink-0 self-start sm:self-center"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Retry</span>
                </button>
              </div>
            )}

            {configError && (
              <div
                role="alert"
                className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 bg-white border border-maroon/40 text-sm text-burgundy shadow-sm"
              >
                <div className="flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-maroon shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <p className="font-semibold">Unable to load live delivery zones or store settings</p>
                    <p className="text-xs text-umber mt-0.5">{configError}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setConfigRetry((c) => c + 1)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-ivory hover:bg-ivory-dark border border-gold/45 text-xs font-medium text-burgundy shrink-0 self-start sm:self-center"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Retry</span>
                </button>
              </div>
            )}

            {!configLoading && !isAcceptingOrders && (
              <div
                role="alert"
                className="mb-6 flex items-start gap-3 p-4 bg-maroon text-ivory border border-gold/50 text-sm shadow-sm"
              >
                <AlertCircle className="w-5 h-5 text-gold-pale shrink-0 mt-0.5" aria-hidden="true" />
                <p>
                  Online ordering is currently paused at Veeralakshmi Sweet Stall. Please check
                  back soon or contact us via WhatsApp.
                </p>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Left Column: Fulfillment, Customer Info, Address, Payment Policy */}
              <div className="lg:col-span-7 space-y-6">
                {/* 1. Delivery or Pickup */}
                <div className="bg-white border border-gold/35 shadow-sm p-6 sm:p-8">
                  <h2 className="font-display text-xl sm:text-2xl font-semibold text-burgundy">
                    1. Delivery or Store Pickup
                  </h2>
                  <p className="text-xs sm:text-sm text-umber mt-1">
                    Choose how you would like to receive your freshly prepared sweets.
                  </p>

                  <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4" role="radiogroup" aria-label="Fulfillment option">
                    <button
                      type="button"
                      role="radio"
                      aria-checked={fulfillmentType === 'delivery'}
                      onClick={() => setFulfillmentType('delivery')}
                      className={`p-4 text-left border rounded-[2px] transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-gold ${
                        fulfillmentType === 'delivery'
                          ? 'bg-maroon text-ivory border-gold shadow-sm'
                          : 'bg-ivory-light text-burgundy border-gold/35 hover:border-maroon'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <Truck
                          className={`w-5 h-5 ${
                            fulfillmentType === 'delivery' ? 'text-gold-pale' : 'text-maroon'
                          }`}
                          aria-hidden="true"
                        />
                        <span className="font-display text-lg font-semibold">Home Delivery</span>
                      </div>
                      <p
                        className={`mt-1.5 text-xs leading-relaxed ${
                          fulfillmentType === 'delivery' ? 'text-ivory/85' : 'text-umber'
                        }`}
                      >
                        Delivered to your doorstep within our serviceable zones.
                      </p>
                    </button>

                    <button
                      type="button"
                      role="radio"
                      aria-checked={fulfillmentType === 'pickup'}
                      onClick={() => setFulfillmentType('pickup')}
                      className={`p-4 text-left border rounded-[2px] transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-gold ${
                        fulfillmentType === 'pickup'
                          ? 'bg-maroon text-ivory border-gold shadow-sm'
                          : 'bg-ivory-light text-burgundy border-gold/35 hover:border-maroon'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <Store
                          className={`w-5 h-5 ${
                            fulfillmentType === 'pickup' ? 'text-gold-pale' : 'text-maroon'
                          }`}
                          aria-hidden="true"
                        />
                        <span className="font-display text-lg font-semibold">Store Pickup</span>
                      </div>
                      <p
                        className={`mt-1.5 text-xs leading-relaxed ${
                          fulfillmentType === 'pickup' ? 'text-ivory/85' : 'text-umber'
                        }`}
                      >
                        Collect directly from Veeralakshmi Sweet Stall — zero delivery fee.
                      </p>
                    </button>
                  </div>

                  {/* Delivery Policy Summary & Optional Map Picker when Home Delivery is chosen */}
                  {fulfillmentType === 'delivery' && (
                    <>
                      <DeliveryPolicyCard
                        variant="compact"
                        subtotalPaise={subtotalPaise}
                        thresholdPaise={activeFreeDeliveryThresholdPaise}
                        maxDistanceKm={shopOrigin.maxDeliveryDistanceKm}
                        className="mt-5"
                      />

                      <div className="mt-4">
                        <button
                          type="button"
                          onClick={() => setShowOptionalMap((v) => !v)}
                          aria-expanded={showOptionalMap}
                          className="inline-flex items-center gap-2 text-xs font-semibold text-maroon hover:text-burgundy underline underline-offset-4"
                        >
                          <MapPin className="w-3.5 h-3.5 text-gold-dark" aria-hidden="true" />
                          <span>
                            {showOptionalMap
                              ? 'Hide Optional Map / Current Location Picker'
                              : 'Optional: Use Map Pin or Current Location to Check Road Distance'}
                          </span>
                        </button>
                      </div>

                      {showOptionalMap && (
                        <DeliveryLocationPicker
                          shopOrigin={shopOrigin}
                          addressQuery={addressSearchQuery}
                          isForSomeoneElse={isForSomeoneElse}
                          selectedCoords={selectedCoords}
                          onSelectCoords={(coords) => {
                            setSelectedCoords(coords);
                            setSubmitError('');
                            if (fieldErrors.deliveryLocation) {
                              setFieldErrors((prev) => {
                                const next = { ...prev };
                                delete next.deliveryLocation;
                                return next;
                              });
                            }
                          }}
                          onAddressDetected={(rev) => {
                            // Convenience pre-fill for empty fields only; every field stays editable
                            setForm((prev) => ({
                              ...prev,
                              deliveryHouseFlat: prev.deliveryHouseFlat || rev.houseNumber || '',
                              deliveryStreetRoad: prev.deliveryStreetRoad || rev.road || '',
                              deliveryAreaLocality:
                                prev.deliveryAreaLocality || rev.areaLocality || '',
                              deliveryCity: prev.deliveryCity || rev.city || '',
                              deliveryState: prev.deliveryState || rev.state || 'Tamil Nadu',
                              deliveryPostalCode: prev.deliveryPostalCode || rev.postalCode || '',
                            }));
                          }}
                          quote={deliveryQuote}
                          quoteLoading={quoteLoading}
                          quoteError={quoteError}
                          onRetryQuote={() => setQuoteRetry((r) => r + 1)}
                          onSwitchToPickup={() => {
                            setFulfillmentType('pickup');
                            setSubmitError('');
                          }}
                          subtotalPaise={subtotalPaise}
                        />
                      )}

                      {fieldErrors.deliveryLocation && (
                        <p className="mt-2 text-xs text-maroon">{fieldErrors.deliveryLocation}</p>
                      )}
                    </>
                  )}

                  {/* Pickup Info when Pickup is chosen */}
                  {fulfillmentType === 'pickup' && (
                    <div className="mt-5 pt-5 border-t border-gold/20 flex items-start gap-3 text-xs sm:text-sm text-umber">
                      <MapPin className="w-4 h-4 text-maroon shrink-0 mt-0.5" aria-hidden="true" />
                      <div>
                        <p className="font-semibold text-burgundy">
                          {storeSettings?.store_name || siteConfig.brandName}
                        </p>
                        <p className="mt-0.5">
                          {storeSettings?.address_text || siteConfig.contact.address}
                        </p>
                        <p className="mt-0.5 text-xs text-umber-light">
                          Hours: {storeSettings?.opening_hours_text || siteConfig.contact.openingHours}
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {/* 2. Customer Details & Delivery Address */}
                <div className="bg-white border border-gold/35 shadow-sm p-6 sm:p-8">
                  <h2 className="font-display text-xl sm:text-2xl font-semibold text-burgundy">
                    2. Your Contact &amp; {fulfillmentType === 'delivery' ? 'Delivery ' : 'Order '}
                    Details
                  </h2>

                  <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="sm:col-span-2">
                      <label
                        htmlFor="checkout-name"
                        className="block text-xs uppercase tracking-[0.16em] text-umber-dark font-semibold mb-1.5"
                      >
                        Full Name *
                      </label>
                      <input
                        id="checkout-name"
                        type="text"
                        autoComplete="name"
                        required
                        value={form.customerName}
                        onChange={handleFieldChange('customerName')}
                        placeholder="Enter your full name"
                        className="w-full px-4 py-2.5 bg-ivory-light border border-gold/40 text-burgundy text-sm rounded-[2px] focus:outline-none focus:ring-2 focus:ring-gold"
                      />
                      {fieldErrors.customerName && (
                        <p className="mt-1 text-xs text-maroon">{fieldErrors.customerName}</p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="checkout-phone"
                        className="block text-xs uppercase tracking-[0.16em] text-umber-dark font-semibold mb-1.5"
                      >
                        Phone Number *
                      </label>
                      <input
                        id="checkout-phone"
                        type="tel"
                        autoComplete="tel"
                        required
                        value={form.customerPhone}
                        onChange={handleFieldChange('customerPhone')}
                        placeholder="10-digit mobile number"
                        className="w-full px-4 py-2.5 bg-ivory-light border border-gold/40 text-burgundy text-sm rounded-[2px] focus:outline-none focus:ring-2 focus:ring-gold"
                      />
                      {fieldErrors.customerPhone && (
                        <p className="mt-1 text-xs text-maroon">{fieldErrors.customerPhone}</p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="checkout-email"
                        className="block text-xs uppercase tracking-[0.16em] text-umber-dark font-semibold mb-1.5"
                      >
                        Email (Optional)
                      </label>
                      <input
                        id="checkout-email"
                        type="email"
                        autoComplete="email"
                        value={form.customerEmail}
                        onChange={handleFieldChange('customerEmail')}
                        placeholder="you@example.com"
                        className="w-full px-4 py-2.5 bg-ivory-light border border-gold/40 text-burgundy text-sm rounded-[2px] focus:outline-none focus:ring-2 focus:ring-gold"
                      />
                      {fieldErrors.customerEmail && (
                        <p className="mt-1 text-xs text-maroon">{fieldErrors.customerEmail}</p>
                      )}
                    </div>

                    {fulfillmentType === 'delivery' && (
                      <>
                        {/* Ordering for someone else toggle */}
                        <div className="sm:col-span-2 pt-3 mt-1 border-t border-gold/25">
                          <label
                            htmlFor="checkout-for-someone-else"
                            className="flex items-start gap-3 p-3.5 bg-ivory-light border border-gold/40 cursor-pointer rounded-[2px] hover:border-maroon transition-colors"
                          >
                            <input
                              id="checkout-for-someone-else"
                              type="checkbox"
                              checked={isForSomeoneElse}
                              onChange={(e) => handleToggleForSomeoneElse(e.target.checked)}
                              className="mt-0.5 h-4 w-4 accent-maroon rounded-[2px]"
                            />
                            <div>
                              <span className="block text-sm font-semibold text-burgundy">
                                I&apos;m ordering for someone else
                              </span>
                              <span className="block text-xs text-umber mt-0.5">
                                Enter the recipient&apos;s name, mobile number, and full delivery
                                address below. Your contact details above stay saved as the person
                                placing the order.
                              </span>
                            </div>
                          </label>
                        </div>

                        <div className="sm:col-span-2 pt-1">
                          <h3 className="font-display text-lg font-semibold text-burgundy">
                            {isForSomeoneElse
                              ? 'Recipient & Delivery Address'
                              : 'Delivery Address Details'}
                          </h3>
                          <p className="text-xs text-umber mt-0.5">
                            Type all delivery details manually below. Location sharing is never
                            required.
                          </p>
                        </div>

                        <div>
                          <label
                            htmlFor="checkout-recipient-name"
                            className="block text-xs uppercase tracking-[0.16em] text-umber-dark font-semibold mb-1.5"
                          >
                            Recipient&apos;s Full Name *
                          </label>
                          <input
                            id="checkout-recipient-name"
                            type="text"
                            required
                            value={form.recipientName}
                            onChange={handleFieldChange('recipientName')}
                            placeholder={
                              isForSomeoneElse
                                ? "Enter recipient's full name"
                                : 'Full name of person receiving delivery'
                            }
                            className="w-full px-4 py-2.5 bg-ivory-light border border-gold/40 text-burgundy text-sm rounded-[2px] focus:outline-none focus:ring-2 focus:ring-gold"
                          />
                          {fieldErrors.recipientName && (
                            <p className="mt-1 text-xs text-maroon">{fieldErrors.recipientName}</p>
                          )}
                        </div>

                        <div>
                          <label
                            htmlFor="checkout-recipient-phone"
                            className="block text-xs uppercase tracking-[0.16em] text-umber-dark font-semibold mb-1.5"
                          >
                            Recipient&apos;s Mobile Number *
                          </label>
                          <input
                            id="checkout-recipient-phone"
                            type="tel"
                            required
                            value={form.recipientPhone}
                            onChange={handleFieldChange('recipientPhone')}
                            placeholder="10-digit recipient mobile number"
                            className="w-full px-4 py-2.5 bg-ivory-light border border-gold/40 text-burgundy text-sm rounded-[2px] focus:outline-none focus:ring-2 focus:ring-gold"
                          />
                          {fieldErrors.recipientPhone && (
                            <p className="mt-1 text-xs text-maroon">{fieldErrors.recipientPhone}</p>
                          )}
                        </div>

                        <div>
                          <label
                            htmlFor="checkout-house-flat"
                            className="block text-xs uppercase tracking-[0.16em] text-umber-dark font-semibold mb-1.5"
                          >
                            House / Flat Number *
                          </label>
                          <input
                            id="checkout-house-flat"
                            type="text"
                            required
                            value={form.deliveryHouseFlat}
                            onChange={handleFieldChange('deliveryHouseFlat')}
                            placeholder="e.g. No. 14 / Flat 3B"
                            className="w-full px-4 py-2.5 bg-ivory-light border border-gold/40 text-burgundy text-sm rounded-[2px] focus:outline-none focus:ring-2 focus:ring-gold"
                          />
                          {fieldErrors.deliveryHouseFlat && (
                            <p className="mt-1 text-xs text-maroon">
                              {fieldErrors.deliveryHouseFlat}
                            </p>
                          )}
                        </div>

                        <div>
                          <label
                            htmlFor="checkout-building-name"
                            className="block text-xs uppercase tracking-[0.16em] text-umber-dark font-semibold mb-1.5"
                          >
                            Building / Apartment Name
                          </label>
                          <input
                            id="checkout-building-name"
                            type="text"
                            value={form.deliveryBuildingName}
                            onChange={handleFieldChange('deliveryBuildingName')}
                            placeholder="Apartment, complex, or house name"
                            className="w-full px-4 py-2.5 bg-ivory-light border border-gold/40 text-burgundy text-sm rounded-[2px] focus:outline-none focus:ring-2 focus:ring-gold"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label
                            htmlFor="checkout-street-road"
                            className="block text-xs uppercase tracking-[0.16em] text-umber-dark font-semibold mb-1.5"
                          >
                            Street / Road *
                          </label>
                          <input
                            id="checkout-street-road"
                            type="text"
                            autoComplete="address-line1"
                            required
                            value={form.deliveryStreetRoad}
                            onChange={handleFieldChange('deliveryStreetRoad')}
                            placeholder="Street name or main road"
                            className="w-full px-4 py-2.5 bg-ivory-light border border-gold/40 text-burgundy text-sm rounded-[2px] focus:outline-none focus:ring-2 focus:ring-gold"
                          />
                          {fieldErrors.deliveryStreetRoad && (
                            <p className="mt-1 text-xs text-maroon">
                              {fieldErrors.deliveryStreetRoad}
                            </p>
                          )}
                        </div>

                        <div className="sm:col-span-2">
                          <label
                            htmlFor="checkout-area-locality"
                            className="block text-xs uppercase tracking-[0.16em] text-umber-dark font-semibold mb-1.5"
                          >
                            Area / Sector / Locality *
                          </label>
                          <input
                            id="checkout-area-locality"
                            type="text"
                            autoComplete="address-line2"
                            required
                            value={form.deliveryAreaLocality}
                            onChange={handleFieldChange('deliveryAreaLocality')}
                            placeholder="Area, colony, sector, or locality"
                            className="w-full px-4 py-2.5 bg-ivory-light border border-gold/40 text-burgundy text-sm rounded-[2px] focus:outline-none focus:ring-2 focus:ring-gold"
                          />
                          {fieldErrors.deliveryAreaLocality && (
                            <p className="mt-1 text-xs text-maroon">
                              {fieldErrors.deliveryAreaLocality}
                            </p>
                          )}
                        </div>

                        <div>
                          <label
                            htmlFor="checkout-city"
                            className="block text-xs uppercase tracking-[0.16em] text-umber-dark font-semibold mb-1.5"
                          >
                            City *
                          </label>
                          <input
                            id="checkout-city"
                            type="text"
                            autoComplete="address-level2"
                            required
                            value={form.deliveryCity}
                            onChange={handleFieldChange('deliveryCity')}
                            placeholder="City or town"
                            className="w-full px-4 py-2.5 bg-ivory-light border border-gold/40 text-burgundy text-sm rounded-[2px] focus:outline-none focus:ring-2 focus:ring-gold"
                          />
                          {fieldErrors.deliveryCity && (
                            <p className="mt-1 text-xs text-maroon">{fieldErrors.deliveryCity}</p>
                          )}
                        </div>

                        <div>
                          <label
                            htmlFor="checkout-state"
                            className="block text-xs uppercase tracking-[0.16em] text-umber-dark font-semibold mb-1.5"
                          >
                            State *
                          </label>
                          <input
                            id="checkout-state"
                            type="text"
                            autoComplete="address-level1"
                            required
                            value={form.deliveryState}
                            onChange={handleFieldChange('deliveryState')}
                            placeholder="State"
                            className="w-full px-4 py-2.5 bg-ivory-light border border-gold/40 text-burgundy text-sm rounded-[2px] focus:outline-none focus:ring-2 focus:ring-gold"
                          />
                          {fieldErrors.deliveryState && (
                            <p className="mt-1 text-xs text-maroon">{fieldErrors.deliveryState}</p>
                          )}
                        </div>

                        <div className="sm:col-span-2">
                          <label
                            htmlFor="checkout-postal"
                            className="block text-xs uppercase tracking-[0.16em] text-umber-dark font-semibold mb-1.5"
                          >
                            PIN Code *
                          </label>
                          <input
                            id="checkout-postal"
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            autoComplete="postal-code"
                            required
                            value={form.deliveryPostalCode}
                            onChange={handleFieldChange('deliveryPostalCode')}
                            placeholder="6-digit PIN code (e.g. 626101)"
                            className="w-full px-4 py-2.5 bg-ivory-light border border-gold/40 text-burgundy text-sm rounded-[2px] focus:outline-none focus:ring-2 focus:ring-gold"
                          />
                          {fieldErrors.deliveryPostalCode && (
                            <p className="mt-1 text-xs text-maroon">
                              {fieldErrors.deliveryPostalCode}
                            </p>
                          )}
                        </div>
                      </>
                    )}

                    <div className="sm:col-span-2">
                      <label
                        htmlFor="checkout-occasion"
                        className="block text-xs uppercase tracking-[0.16em] text-umber-dark font-semibold mb-1.5"
                      >
                        Occasion (Optional)
                      </label>
                      <select
                        id="checkout-occasion"
                        value={form.occasionType}
                        onChange={handleFieldChange('occasionType')}
                        className="w-full px-4 py-2.5 bg-ivory-light border border-gold/40 text-burgundy text-sm rounded-[2px] focus:outline-none focus:ring-2 focus:ring-gold"
                      >
                        {OCCASION_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-2">
                      <label
                        htmlFor="checkout-instructions"
                        className="block text-xs uppercase tracking-[0.16em] text-umber-dark font-semibold mb-1.5"
                      >
                        {fulfillmentType === 'delivery'
                          ? 'Delivery Instructions (Optional)'
                          : 'Order Instructions (Optional)'}
                      </label>
                      <textarea
                        id="checkout-instructions"
                        rows={3}
                        maxLength={500}
                        value={form.specialInstructions}
                        onChange={handleFieldChange('specialInstructions')}
                        placeholder="Gift packing requests, preferred delivery time window, or special notes…"
                        className="w-full px-4 py-2.5 bg-ivory-light border border-gold/40 text-burgundy text-sm rounded-[2px] focus:outline-none focus:ring-2 focus:ring-gold"
                      />
                      {fieldErrors.specialInstructions && (
                        <p className="mt-1 text-xs text-maroon">
                          {fieldErrors.specialInstructions}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {/* 3. Payment Method Selection */}
                <div className="bg-white border border-gold/35 shadow-sm p-6 sm:p-8">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-display text-xl sm:text-2xl font-semibold text-burgundy">
                      3. Payment Method
                    </h2>
                    <span className="px-2.5 py-1 bg-ivory border border-gold/45 text-[10px] uppercase tracking-[0.16em] text-gold-dark font-semibold">
                      {provisionalPayment.badge}
                    </span>
                  </div>

                  <div
                    className="mt-4 space-y-3"
                    role="radiogroup"
                    aria-label="Available payment methods"
                  >
                    <label className="flex items-start gap-3 p-4 bg-ivory-light border-2 border-maroon cursor-pointer rounded-[2px]">
                      <input
                        type="radio"
                        name="paymentMethod"
                        value={provisionalPayment.code}
                        checked
                        readOnly
                        className="mt-1 accent-maroon"
                      />
                      <div className="flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-display text-lg font-semibold text-burgundy">
                            {provisionalPayment.label}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-maroon">
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Available</span>
                          </span>
                        </div>
                        <p className="mt-1 text-xs sm:text-sm text-umber leading-relaxed">
                          {provisionalPayment.description}
                        </p>
                        <p className="mt-2 text-[11px] text-umber-light">
                          Your order is saved securely in our system as{' '}
                          <strong className="text-burgundy">Unpaid</strong> and settled upon{' '}
                          {fulfillmentType === 'pickup' ? 'collection at the counter' : 'delivery'}.
                        </p>
                      </div>
                    </label>

                    <div
                      aria-disabled="true"
                      className="flex items-start gap-3 p-4 bg-ivory/40 border border-gold/25 opacity-65 rounded-[2px]"
                    >
                      <input
                        type="radio"
                        name="paymentMethod"
                        value="online"
                        disabled
                        className="mt-1"
                      />
                      <div className="flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-display text-base font-semibold text-umber-dark">
                            Online UPI / Card Payment
                          </span>
                          <span className="text-[10px] uppercase tracking-[0.14em] text-umber-light font-semibold">
                            Coming Soon
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-umber-light">
                          Instant online gateway payments will be enabled once payment gateway
                          verification is activated by the store.
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Column: Order Summary & Submit */}
              <aside className="lg:col-span-5 lg:sticky lg:top-28">
                <div className="relative bg-white border border-gold/40 shadow-heritage p-6 sm:p-8">
                  <CornerFlourish
                    position="tl"
                    className="absolute top-2 left-2 text-gold/55 pointer-events-none"
                  />
                  <CornerFlourish
                    position="br"
                    className="absolute bottom-2 right-2 text-gold/55 pointer-events-none"
                  />

                  <h2 className="font-display text-2xl font-semibold text-burgundy">
                    Order Summary
                  </h2>
                  <div className="w-10 h-px bg-gold/60 my-4" aria-hidden="true" />

                  <ul className="divide-y divide-gold/15 max-h-72 overflow-y-auto pr-1">
                    {items.map((item) => (
                      <li
                        key={item.variantId}
                        className="py-3 flex items-start justify-between gap-3 text-sm"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-burgundy leading-snug">
                            {item.productName}
                          </p>
                          <p className="text-xs text-umber-light mt-0.5">
                            {item.variantLabel} × {item.quantity}
                          </p>
                        </div>
                        <span className="font-medium text-maroon shrink-0">
                          {formatPricePaise(item.lineTotalPaise)}
                        </span>
                      </li>
                    ))}
                  </ul>

                  <dl className="mt-4 pt-4 border-t border-gold/25 space-y-2.5 text-sm">
                    <div className="flex items-center justify-between text-umber-dark">
                      <dt>Subtotal ({totalItems} {totalItems === 1 ? 'item' : 'items'})</dt>
                      <dd className="font-medium text-burgundy">
                        {formatPricePaise(subtotalPaise)}
                      </dd>
                    </div>

                    <div className="flex items-start justify-between gap-3 text-umber-dark">
                      <dt>
                        <span>
                          {fulfillmentType === 'pickup' ? 'Store Pickup' : 'Delivery Charges'}
                        </span>
                        {fulfillmentType === 'delivery' &&
                          deliveryQuote &&
                          typeof deliveryQuote.distanceKm === 'number' && (
                            <span className="block text-[11px] text-umber-light">
                              Road distance: {Number(deliveryQuote.distanceKm).toFixed(1)} km
                              {roadEvaluation.serviceable && roadEvaluation.bandName
                                ? ` · ${roadEvaluation.bandName}`
                                : ''}
                            </span>
                          )}
                      </dt>
                      <dd className="text-right font-medium text-burgundy">
                        {fulfillmentType === 'pickup' ? (
                          <span className="text-maroon font-semibold">FREE</span>
                        ) : quoteLoading ? (
                          <span className="text-xs text-umber-light">Calculating…</span>
                        ) : isDeliveryOutOfRange ? (
                          <span className="text-xs font-semibold text-maroon">
                            Unavailable (&gt; {shopOrigin.maxDeliveryDistanceKm} km)
                          </span>
                        ) : freeDeliveryStatus.qualifies ? (
                          <span className="text-maroon font-semibold">
                            FREE
                            <span className="block text-[10px] font-normal text-umber-light">
                              Order above{' '}
                              {formatPricePaise(activeFreeDeliveryThresholdPaise) || '₹1,000'}
                            </span>
                          </span>
                        ) : hasVerifiedRoadQuote ? (
                          formatPricePaise(estimatedDeliveryFeePaise)
                        ) : estimatedDeliveryFeePaise > 0 ? (
                          formatPricePaise(estimatedDeliveryFeePaise)
                        ) : (
                          <span className="text-xs text-umber-light">₹20 – ₹50 (by distance)</span>
                        )}
                      </dd>
                    </div>

                    <div className="pt-3 border-t border-gold/30 flex items-baseline justify-between">
                      <dt className="font-display text-lg font-semibold text-burgundy">
                        Total Payable
                      </dt>
                      <dd className="font-display text-2xl font-semibold text-maroon">
                        {formatPricePaise(estimatedTotalPaise)}
                      </dd>
                    </div>
                  </dl>

                  {belowMinOrder && (
                    <div
                      role="alert"
                      className="mt-4 p-3 bg-ivory border border-maroon/35 text-xs text-maroon"
                    >
                      Minimum order value is{' '}
                      <strong>{formatPricePaise(effectiveMinOrderPaise)}</strong>. Add{' '}
                      {formatPricePaise(effectiveMinOrderPaise - subtotalPaise)} more to place your
                      order.
                    </div>
                  )}

                  {submitError && (
                    <div
                      role="alert"
                      className="mt-4 p-3.5 bg-maroon/5 border border-maroon/40 text-xs sm:text-sm text-maroon flex items-start gap-2.5"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{submitError}</span>
                    </div>
                  )}

                  {testValidationPassed && hasProvisionalTestItems && (
                    <div
                      role="status"
                      data-testid="checkout-test-validation-ok"
                      className="mt-4 p-3.5 bg-ivory border border-gold/55 text-xs sm:text-sm text-burgundy flex items-start gap-2.5"
                    >
                      <CheckCircle2 className="w-4 h-4 text-maroon shrink-0 mt-0.5" aria-hidden="true" />
                      <span>
                        Checkout form validation passed. Actual order submission remains disabled
                        while TEST PRICES — NOT FINAL are active.
                      </span>
                    </div>
                  )}

                  {hasProvisionalTestItems && (
                    <button
                      type="button"
                      onClick={handleTestValidateForm}
                      className="mt-6 w-full inline-flex items-center justify-center gap-2 px-5 py-3 bg-ivory-light hover:bg-ivory text-burgundy text-xs sm:text-sm font-semibold tracking-wide border border-gold/50 rounded-[2px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                    >
                      <span>Validate Checkout Form (Test Mode)</span>
                    </button>
                  )}

                  <button
                    type="submit"
                    disabled={
                      submitting ||
                      hasProvisionalTestItems ||
                      configLoading ||
                      Boolean(configError) ||
                      catalogLoading ||
                      Boolean(catalogError) ||
                      hasUnavailableItems ||
                      hasUnverifiedItems ||
                      !isAcceptingOrders ||
                      belowMinOrder ||
                      quoteLoading ||
                      isDeliveryOutOfRange
                    }
                    className={`${
                      hasProvisionalTestItems ? 'mt-3' : 'mt-6'
                    } w-full inline-flex items-center justify-center gap-2.5 px-6 py-3.5 bg-maroon hover:bg-burgundy disabled:bg-umber-light/40 disabled:cursor-not-allowed text-ivory text-sm font-semibold tracking-wide border border-gold/50 rounded-[2px] transition-all shadow-sm hover:shadow-gold focus:outline-none focus-visible:ring-2 focus-visible:ring-gold`}
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin text-gold-pale" aria-hidden="true" />
                        <span>Placing Your Order…</span>
                      </>
                    ) : hasProvisionalTestItems ? (
                      <span>Order Submission Locked — TEST PRICES</span>
                    ) : configLoading || catalogLoading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin text-gold-pale" aria-hidden="true" />
                        <span>Verifying Store &amp; Prices…</span>
                      </>
                    ) : quoteLoading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin text-gold-pale" aria-hidden="true" />
                        <span>Calculating Road Distance…</span>
                      </>
                    ) : isDeliveryOutOfRange ? (
                      <span>Delivery Unavailable Beyond {shopOrigin.maxDeliveryDistanceKm} km</span>
                    ) : (
                      <span>Place Order — {formatPricePaise(estimatedTotalPaise)}</span>
                    )}
                  </button>

                  <p className="mt-3.5 flex items-start gap-2 text-[11px] text-umber-light leading-relaxed">
                    <ShieldCheck className="w-3.5 h-3.5 text-gold-dark shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      Prices, stock availability, and delivery charges are verified directly on our
                      server when your order is placed.
                    </span>
                  </p>
                </div>
              </aside>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}

