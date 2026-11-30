-- ============================================================================
-- Veeralakshmi Sweet Stall — Road-Distance Delivery Policy & Server Verification
-- ============================================================================
-- Migration: 20261130010000_road_distance_delivery_policy.sql
-- Target:    Supabase (PostgreSQL 15+)
--
-- Final Confirmed Delivery Policy:
--   - Shop Origin: VeeraLakshmi Tea and Sweet Stall
--       Latitude:  9.5114384
--       Longitude: 78.0939178
--   - Road distance <= 10 km:                ₹20  (2000 paise)
--   - Road distance > 10 km and <= 30 km:    ₹50  (5000 paise)
--   - Road distance > 30 km:                 DELIVERY UNAVAILABLE (rejected)
--   - Product subtotal strictly > ₹1,000:    FREE DELIVERY (ONLY within 30 km)
--   - Previous ₹100 "Overall delivery area" option removed completely.
--
-- Security & Architecture:
--   1. Adds configurable store_latitude, store_longitude, max_delivery_distance_km
--      to public.store_settings.
--   2. Deactivates any legacy "Overall delivery area" (₹100) delivery_zones row
--      without deleting referenced rows, and upserts the 2 active distance bands
--      (Within 10 km: ₹20, Within 30 km: ₹50).
--   3. Creates public.delivery_quotes (RLS enabled, ZERO write access for anon
--      or authenticated — writable ONLY by server-side service_role after real
--      road-routing calculation).
--   4. Adds delivery_latitude, delivery_longitude, delivery_distance_km, and
--      delivery_quote_id to public.orders.
--   5. Adds pure deterministic public.calculate_road_delivery_fee_paise(...)
--      and updates public.place_customer_order(...) so delivery orders REQUIRE
--      a valid, unexpired, serviceable server-verified delivery_quote_id and
--      never trust browser-supplied distances or fees.
--   6. Preserves all product prices, stock, catalogue images, payment flow,
--      admin authentication, and existing RLS policies.
-- ============================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

-- ----------------------------------------------------------------------------
-- 1. Configurable shop origin & maximum delivery distance on store_settings
-- ----------------------------------------------------------------------------
ALTER TABLE public.store_settings
  ADD COLUMN IF NOT EXISTS store_latitude double precision NOT NULL DEFAULT 9.5114384,
  ADD COLUMN IF NOT EXISTS store_longitude double precision NOT NULL DEFAULT 78.0939178,
  ADD COLUMN IF NOT EXISTS max_delivery_distance_km numeric(6,2) NOT NULL DEFAULT 30.00;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'store_settings_latitude_check'
      AND conrelid = 'public.store_settings'::regclass
  ) THEN
    ALTER TABLE public.store_settings
      ADD CONSTRAINT store_settings_latitude_check
      CHECK (store_latitude >= -90 AND store_latitude <= 90);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'store_settings_longitude_check'
      AND conrelid = 'public.store_settings'::regclass
  ) THEN
    ALTER TABLE public.store_settings
      ADD CONSTRAINT store_settings_longitude_check
      CHECK (store_longitude >= -180 AND store_longitude <= 180);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'store_settings_max_distance_check'
      AND conrelid = 'public.store_settings'::regclass
  ) THEN
    ALTER TABLE public.store_settings
      ADD CONSTRAINT store_settings_max_distance_check
      CHECK (max_delivery_distance_km > 0 AND max_delivery_distance_km <= 200);
  END IF;
END;
$$;

UPDATE public.store_settings
SET
  store_latitude             = 9.5114384,
  store_longitude            = 78.0939178,
  max_delivery_distance_km   = 30.00,
  default_delivery_fee_paise = 5000
WHERE singleton_key = true;

-- ----------------------------------------------------------------------------
-- 2. Remove ₹100 "Overall delivery area" zone & keep only 2 active bands
-- ----------------------------------------------------------------------------
UPDATE public.delivery_zones
SET is_active = false
WHERE lower(btrim(name)) IN ('overall delivery area', 'overall delivery')
   OR delivery_fee_paise = 10000;

WITH confirmed_zones (
  name,
  delivery_fee_paise,
  min_order_paise,
  free_delivery_threshold_paise,
  estimated_delivery_text,
  display_order
) AS (
  VALUES
    ('Within 10 km', 2000, 0, 100000, 'Road distance up to 10 km from Veeralakshmi Sweet Stall', 10),
    ('Within 30 km', 5000, 0, 100000, 'Road distance above 10 km and up to 30 km from our stall',  20)
)
INSERT INTO public.delivery_zones (
  name,
  postal_codes,
  delivery_fee_paise,
  min_order_paise,
  free_delivery_threshold_paise,
  estimated_delivery_text,
  is_active,
  display_order
)
SELECT
  cz.name,
  '{}'::text[],
  cz.delivery_fee_paise,
  cz.min_order_paise,
  cz.free_delivery_threshold_paise,
  cz.estimated_delivery_text,
  true,
  cz.display_order
FROM confirmed_zones cz
ON CONFLICT (name) DO UPDATE
SET
  delivery_fee_paise            = EXCLUDED.delivery_fee_paise,
  min_order_paise               = EXCLUDED.min_order_paise,
  free_delivery_threshold_paise = EXCLUDED.free_delivery_threshold_paise,
  estimated_delivery_text       = EXCLUDED.estimated_delivery_text,
  is_active                     = true,
  display_order                 = EXCLUDED.display_order;

-- ----------------------------------------------------------------------------
-- 3. Server-verified road-distance quotes table (service_role write-only)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.delivery_quotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  origin_latitude double precision NOT NULL CHECK (origin_latitude >= -90 AND origin_latitude <= 90),
  origin_longitude double precision NOT NULL CHECK (origin_longitude >= -180 AND origin_longitude <= 180),
  destination_latitude double precision NOT NULL CHECK (destination_latitude >= -90 AND destination_latitude <= 90),
  destination_longitude double precision NOT NULL CHECK (destination_longitude >= -180 AND destination_longitude <= 180),
  destination_label text,
  road_distance_meters integer NOT NULL CHECK (road_distance_meters >= 0),
  road_distance_km numeric(8,3) GENERATED ALWAYS AS (round((road_distance_meters / 1000.0)::numeric, 3)) STORED,
  road_duration_seconds integer CHECK (road_duration_seconds IS NULL OR road_duration_seconds >= 0),
  routing_provider text NOT NULL CHECK (routing_provider IN ('google_routes', 'openrouteservice', 'osrm')),
  max_distance_km numeric(6,2) NOT NULL DEFAULT 30.00 CHECK (max_distance_km > 0),
  is_serviceable boolean NOT NULL,
  delivery_zone_id uuid REFERENCES public.delivery_zones(id) ON DELETE SET NULL,
  base_delivery_fee_paise integer CHECK (base_delivery_fee_paise IS NULL OR base_delivery_fee_paise >= 0),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '30 minutes'),
  used_at timestamptz,
  used_order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_delivery_quotes_expires_at
  ON public.delivery_quotes (expires_at DESC);

ALTER TABLE public.delivery_quotes ENABLE ROW LEVEL SECURITY;

-- Explicitly revoke all direct browser access so anon/authenticated cannot
-- fabricate or tamper with road-distance quotes. Only service_role & SECURITY
-- DEFINER RPCs access this table.
REVOKE ALL ON TABLE public.delivery_quotes FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.delivery_quotes TO service_role;

-- ----------------------------------------------------------------------------
-- 4. Additive road-distance & coordinate snapshot columns on public.orders
-- ----------------------------------------------------------------------------
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS delivery_latitude double precision,
  ADD COLUMN IF NOT EXISTS delivery_longitude double precision,
  ADD COLUMN IF NOT EXISTS delivery_distance_km numeric(8,3),
  ADD COLUMN IF NOT EXISTS delivery_quote_id uuid REFERENCES public.delivery_quotes(id) ON DELETE SET NULL;

-- ----------------------------------------------------------------------------
-- 5. Authoritative road-distance fee calculator function
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.calculate_road_delivery_fee_paise(
  p_distance_meters integer,
  p_subtotal_paise integer,
  p_max_distance_km numeric DEFAULT 30.00
)
RETURNS integer
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_max_meters integer;
BEGIN
  IF p_distance_meters IS NULL OR p_distance_meters < 0 THEN
    RAISE EXCEPTION 'Unable to verify road delivery distance. Please select your delivery location on the map.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_subtotal_paise IS NULL OR p_subtotal_paise < 0 THEN
    RAISE EXCEPTION 'Invalid product subtotal.'
      USING ERRCODE = 'P0001';
  END IF;

  v_max_meters := round(COALESCE(p_max_distance_km, 30.00) * 1000.0)::integer;

  -- Reject any location beyond the maximum service radius (30 km),
  -- EVEN IF the order subtotal exceeds ₹1,000.
  IF p_distance_meters > v_max_meters THEN
    RAISE EXCEPTION 'Delivery is unavailable beyond % km from Veeralakshmi Sweet Stall (calculated road distance: % km). Please choose Store Pickup or an address within % km.',
      to_char(COALESCE(p_max_distance_km, 30.00), 'FM999990.##'),
      to_char(round((p_distance_meters / 1000.0)::numeric, 1), 'FM999990.0'),
      to_char(COALESCE(p_max_distance_km, 30.00), 'FM999990.##')
      USING ERRCODE = 'P0001';
  END IF;

  -- Free delivery applies ONLY within the 30 km service area and strictly when
  -- eligible product subtotal is above ₹1,000 (> 100000 paise).
  IF p_subtotal_paise > 100000 THEN
    RETURN 0;
  END IF;

  -- Up to and including 10 km -> ₹20
  IF p_distance_meters <= 10000 THEN
    RETURN 2000;
  END IF;

  -- Above 10 km and up to and including 30 km -> ₹50
  RETURN 5000;
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. Drop old 16-arg overload if needed & create authoritative 17-arg RPC
--    with p_delivery_quote_id uuid DEFAULT NULL
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.place_customer_order(
  uuid, text, uuid, text, text, text, text, text, text, text, text, text, text, text, text, jsonb
);

CREATE OR REPLACE FUNCTION public.place_customer_order(
  p_idempotency_key uuid,
  p_fulfillment_type text,
  p_delivery_zone_id uuid,
  p_customer_name text,
  p_customer_phone text,
  p_customer_email text,
  p_delivery_address_line1 text,
  p_delivery_address_line2 text,
  p_delivery_landmark text,
  p_delivery_city text,
  p_delivery_state text,
  p_delivery_postal_code text,
  p_occasion_type text,
  p_special_instructions text,
  p_payment_method_preference text,
  p_items jsonb,
  p_delivery_quote_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_auth_uid uuid := auth.uid();
  v_store public.store_settings%ROWTYPE;
  v_zone public.delivery_zones%ROWTYPE;
  v_quote public.delivery_quotes%ROWTYPE;
  v_zone_matched boolean := false;
  v_max_distance_km numeric(6,2) := 30.00;

  v_name text;
  v_phone text;
  v_phone_digits text;
  v_email text;
  v_fulfillment text;
  v_payment_pref text;
  v_occasion text;
  v_instructions text;
  v_addr1 text;
  v_addr2 text;
  v_landmark text;
  v_city text;
  v_state text;
  v_postal text;

  v_existing public.orders%ROWTYPE;
  v_existing_customer_auth_uid uuid;
  v_existing_zone_name text;
  v_existing_zone_eta text;
  v_existing_items jsonb;

  v_customer_id uuid := NULL;
  v_order_id uuid;
  v_order public.orders%ROWTYPE;

  v_item_count integer := 0;
  v_rec record;
  v_variant record;
  v_subtotal_paise integer := 0;
  v_delivery_fee_paise integer := 0;
  v_effective_min_order_paise integer := 0;
  v_total_paise integer := 0;
  v_confirmation_items jsonb := '[]'::jsonb;
BEGIN
  -- --------------------------------------------------------------------------
  -- A. Validate idempotency key & basic customer inputs
  -- --------------------------------------------------------------------------
  IF p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'Missing order submission key. Please refresh and try again.'
      USING ERRCODE = 'P0001';
  END IF;

  v_name := NULLIF(btrim(COALESCE(p_customer_name, '')), '');
  v_phone := NULLIF(btrim(COALESCE(p_customer_phone, '')), '');
  v_phone_digits := regexp_replace(COALESCE(v_phone, ''), '\D', '', 'g');
  v_email := NULLIF(btrim(COALESCE(p_customer_email, '')), '');
  v_fulfillment := lower(btrim(COALESCE(p_fulfillment_type, '')));
  v_occasion := NULLIF(lower(btrim(COALESCE(p_occasion_type, ''))), '');
  v_instructions := NULLIF(btrim(COALESCE(p_special_instructions, '')), '');

  IF v_name IS NULL OR char_length(v_name) < 2 OR char_length(v_name) > 120 THEN
    RAISE EXCEPTION 'Please enter a valid full name (2 to 120 characters).'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_phone IS NULL OR char_length(v_phone_digits) < 10 OR char_length(v_phone_digits) > 15 THEN
    RAISE EXCEPTION 'Please enter a valid 10-digit phone number.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_email IS NOT NULL AND (char_length(v_email) > 254 OR v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') THEN
    RAISE EXCEPTION 'Please enter a valid email address.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_fulfillment NOT IN ('delivery', 'pickup') THEN
    RAISE EXCEPTION 'Fulfillment type must be either "delivery" or "pickup".'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_occasion IS NOT NULL AND v_occasion NOT IN (
    'everyday', 'wedding', 'festival', 'family_celebration', 'birthday', 'corporate_gifting'
  ) THEN
    RAISE EXCEPTION 'Invalid occasion selection.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_instructions IS NOT NULL AND char_length(v_instructions) > 500 THEN
    RAISE EXCEPTION 'Order instructions cannot exceed 500 characters.'
      USING ERRCODE = 'P0001';
  END IF;

  v_payment_pref := lower(btrim(COALESCE(p_payment_method_preference, '')));
  IF v_fulfillment = 'delivery' THEN
    IF v_payment_pref = '' THEN
      v_payment_pref := 'pay_on_delivery';
    ELSIF v_payment_pref <> 'pay_on_delivery' THEN
      RAISE EXCEPTION 'Only Pay on Delivery is currently available for delivery orders.'
        USING ERRCODE = 'P0001';
    END IF;
  ELSE
    IF v_payment_pref = '' THEN
      v_payment_pref := 'pay_at_pickup';
    ELSIF v_payment_pref <> 'pay_at_pickup' THEN
      RAISE EXCEPTION 'Only Pay at Store Pickup is currently available for pickup orders.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  -- --------------------------------------------------------------------------
  -- B. Concurrency-safe, privacy-safe idempotency check
  -- --------------------------------------------------------------------------
  PERFORM pg_advisory_xact_lock(hashtext('vlss_order_idem:' || p_idempotency_key::text));

  SELECT o.*
  INTO v_existing
  FROM public.orders o
  WHERE o.idempotency_key = p_idempotency_key;

  IF FOUND THEN
    IF v_existing.customer_id IS NOT NULL THEN
      SELECT c.auth_user_id INTO v_existing_customer_auth_uid
      FROM public.customers c
      WHERE c.id = v_existing.customer_id;

      IF v_existing_customer_auth_uid IS NOT NULL AND v_existing_customer_auth_uid IS DISTINCT FROM v_auth_uid THEN
        RAISE EXCEPTION 'This order submission key has already been used. Please refresh and submit a new order.'
          USING ERRCODE = 'P0001';
      END IF;
    END IF;

    IF v_existing.placed_at >= (clock_timestamp() - interval '15 minutes')
       AND regexp_replace(v_existing.customer_phone, '\D', '', 'g') = v_phone_digits THEN
      SELECT dz.name, dz.estimated_delivery_text
      INTO v_existing_zone_name, v_existing_zone_eta
      FROM public.delivery_zones dz
      WHERE dz.id = v_existing.delivery_zone_id;

      SELECT COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'product_name', oi.product_name_snapshot,
            'variant_label', oi.variant_label_snapshot,
            'weight_grams', oi.weight_grams_snapshot,
            'unit_price_paise', oi.unit_price_paise_snapshot,
            'quantity', oi.quantity,
            'line_total_paise', oi.line_total_paise
          )
          ORDER BY oi.created_at ASC, oi.id ASC
        ),
        '[]'::jsonb
      )
      INTO v_existing_items
      FROM public.order_items oi
      WHERE oi.order_id = v_existing.id;

      RETURN jsonb_build_object(
        'idempotent_replay', true,
        'order_id', v_existing.id,
        'order_number', v_existing.order_number,
        'status', v_existing.status,
        'payment_status', v_existing.payment_status,
        'payment_method_preference', v_existing.payment_method_preference,
        'fulfillment_type', v_existing.fulfillment_type,
        'placed_at', v_existing.placed_at,
        'currency', v_existing.currency,
        'subtotal_paise', v_existing.subtotal_paise,
        'discount_paise', v_existing.discount_paise,
        'delivery_fee_paise', v_existing.delivery_fee_paise,
        'tax_paise', v_existing.tax_paise,
        'total_paise', v_existing.total_paise,
        'delivery_distance_km', v_existing.delivery_distance_km,
        'delivery_zone_name', v_existing_zone_name,
        'estimated_delivery_text', v_existing_zone_eta,
        'items', v_existing_items
      );
    END IF;

    RAISE EXCEPTION 'This order submission has already been processed. Please start a new checkout to place another order.'
      USING ERRCODE = 'P0001';
  END IF;

  -- --------------------------------------------------------------------------
  -- C. Check store_settings availability & load max delivery distance
  -- --------------------------------------------------------------------------
  SELECT *
  INTO v_store
  FROM public.store_settings
  WHERE singleton_key = true
  LIMIT 1;

  IF FOUND THEN
    IF NOT v_store.is_accepting_orders THEN
      RAISE EXCEPTION 'Veeralakshmi Sweet Stall is temporarily not accepting online orders. Please contact us on WhatsApp or visit the shop.'
        USING ERRCODE = 'P0001';
    END IF;
    v_max_distance_km := COALESCE(v_store.max_delivery_distance_km, 30.00);
  END IF;

  -- --------------------------------------------------------------------------
  -- D. Validate delivery address & server-verified road-distance quote
  -- --------------------------------------------------------------------------
  IF v_fulfillment = 'delivery' THEN
    v_addr1 := NULLIF(btrim(COALESCE(p_delivery_address_line1, '')), '');
    v_addr2 := NULLIF(btrim(COALESCE(p_delivery_address_line2, '')), '');
    v_landmark := NULLIF(btrim(COALESCE(p_delivery_landmark, '')), '');
    v_city := NULLIF(btrim(COALESCE(p_delivery_city, '')), '');
    v_state := COALESCE(NULLIF(btrim(COALESCE(p_delivery_state, '')), ''), 'Tamil Nadu');
    v_postal := NULLIF(btrim(COALESCE(p_delivery_postal_code, '')), '');

    IF v_addr1 IS NULL OR char_length(v_addr1) < 5 OR char_length(v_addr1) > 240 THEN
      RAISE EXCEPTION 'Please provide a complete delivery street address.'
        USING ERRCODE = 'P0001';
    END IF;

    IF v_city IS NULL OR char_length(v_city) > 100 THEN
      RAISE EXCEPTION 'Please provide your delivery city.'
        USING ERRCODE = 'P0001';
    END IF;

    IF v_postal IS NOT NULL AND v_postal !~ '^[0-9]{6}$' THEN
      RAISE EXCEPTION 'Please enter a valid 6-digit PIN code.'
        USING ERRCODE = 'P0001';
    END IF;

    -- Require a server-created, unexpired, unused, serviceable road-distance quote
    IF p_delivery_quote_id IS NULL THEN
      RAISE EXCEPTION 'Please verify your delivery location to calculate the road distance before placing your order.'
        USING ERRCODE = 'P0001';
    END IF;

    SELECT *
    INTO v_quote
    FROM public.delivery_quotes dq
    WHERE dq.id = p_delivery_quote_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Delivery distance verification was not found. Please recalculate your delivery distance.'
        USING ERRCODE = 'P0001';
    END IF;

    IF v_quote.used_at IS NOT NULL THEN
      RAISE EXCEPTION 'This delivery distance quote has already been used. Please recalculate your delivery distance.'
        USING ERRCODE = 'P0001';
    END IF;

    IF v_quote.expires_at <= now() THEN
      RAISE EXCEPTION 'Your delivery distance quote has expired. Please recalculate your delivery distance and try again.'
        USING ERRCODE = 'P0001';
    END IF;

    IF NOT v_quote.is_serviceable
       OR v_quote.road_distance_meters > round(v_max_distance_km * 1000.0)::integer THEN
      RAISE EXCEPTION 'Delivery is unavailable beyond % km from Veeralakshmi Sweet Stall (calculated road distance: % km). Please choose Store Pickup or an address within % km.',
        to_char(v_max_distance_km, 'FM999990.##'),
        to_char(round((v_quote.road_distance_meters / 1000.0)::numeric, 1), 'FM999990.0'),
        to_char(v_max_distance_km, 'FM999990.##')
        USING ERRCODE = 'P0001';
    END IF;

    -- Match the authoritative distance-band delivery_zones row
    IF v_quote.delivery_zone_id IS NOT NULL THEN
      SELECT * INTO v_zone
      FROM public.delivery_zones dz
      WHERE dz.id = v_quote.delivery_zone_id
        AND dz.is_active = true;
      v_zone_matched := FOUND;
    END IF;

    IF NOT v_zone_matched THEN
      SELECT * INTO v_zone
      FROM public.delivery_zones dz
      WHERE dz.is_active = true
        AND dz.name = CASE
          WHEN v_quote.road_distance_meters <= 10000 THEN 'Within 10 km'
          ELSE 'Within 30 km'
        END
      LIMIT 1;
      v_zone_matched := FOUND;
    END IF;
  ELSE
    v_addr1 := NULL;
    v_addr2 := NULL;
    v_landmark := NULL;
    v_city := NULL;
    v_state := NULL;
    v_postal := NULL;
  END IF;

  -- --------------------------------------------------------------------------
  -- E. Validate cart items JSON payload (ONLY variant UUID + integer quantity)
  -- --------------------------------------------------------------------------
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Your cart is empty. Please add at least one sweet before placing an order.'
      USING ERRCODE = 'P0001';
  END IF;

  IF jsonb_array_length(p_items) > 50 THEN
    RAISE EXCEPTION 'A single online order can contain at most 50 line items.'
      USING ERRCODE = 'P0001';
  END IF;

  FOR v_rec IN
    SELECT
      jsonb_typeof(elem) AS elem_type,
      CASE WHEN jsonb_typeof(elem) = 'object' THEN elem->>'product_variant_id' ELSE NULL END AS raw_variant_id,
      CASE WHEN jsonb_typeof(elem) = 'object' THEN elem->>'quantity' ELSE NULL END AS raw_qty
    FROM jsonb_array_elements(p_items) AS elem
  LOOP
    IF v_rec.elem_type <> 'object'
       OR v_rec.raw_variant_id IS NULL
       OR v_rec.raw_variant_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      RAISE EXCEPTION 'One or more items in your cart are invalid. Please refresh your cart.'
        USING ERRCODE = 'P0001';
    END IF;

    IF v_rec.raw_qty IS NULL
       OR v_rec.raw_qty !~ '^[0-9]+$'
       OR char_length(v_rec.raw_qty) > 3
       OR v_rec.raw_qty::integer < 1
       OR v_rec.raw_qty::integer > 100 THEN
      RAISE EXCEPTION 'Item quantity must be a whole number between 1 and 100.'
        USING ERRCODE = 'P0001';
    END IF;
  END LOOP;

  -- --------------------------------------------------------------------------
  -- F. Lock & validate variants in deterministic UUID order; compute subtotal
  -- --------------------------------------------------------------------------
  FOR v_rec IN
    SELECT
      (elem->>'product_variant_id')::uuid AS variant_id,
      SUM((elem->>'quantity')::integer)::integer AS total_qty
    FROM jsonb_array_elements(p_items) AS elem
    GROUP BY (elem->>'product_variant_id')::uuid
    ORDER BY (elem->>'product_variant_id')::uuid ASC
  LOOP
    IF v_rec.total_qty > 100 THEN
      RAISE EXCEPTION 'Maximum quantity per sweet variant is 100 per order.'
        USING ERRCODE = 'P0001';
    END IF;

    SELECT
      pv.id AS variant_id,
      pv.product_id,
      pv.label AS variant_label,
      pv.weight_grams,
      pv.price_paise,
      pv.stock_quantity,
      pv.is_available AS variant_available,
      p.name AS product_name,
      p.is_active AS product_active,
      p.is_available AS product_available,
      c.is_active AS category_active
    INTO v_variant
    FROM public.product_variants pv
    JOIN public.products p ON p.id = pv.product_id
    JOIN public.categories c ON c.id = p.category_id
    WHERE pv.id = v_rec.variant_id
    FOR UPDATE OF pv;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'One of the sweets in your cart is no longer available. Please refresh your cart.'
        USING ERRCODE = 'P0001';
    END IF;

    IF NOT v_variant.category_active OR NOT v_variant.product_active OR NOT v_variant.product_available OR NOT v_variant.variant_available THEN
      RAISE EXCEPTION '% (%) is currently unavailable. Please remove it from your cart to continue.',
        v_variant.product_name, v_variant.variant_label
        USING ERRCODE = 'P0001';
    END IF;

    IF v_variant.stock_quantity IS NOT NULL AND v_variant.stock_quantity < v_rec.total_qty THEN
      RAISE EXCEPTION 'Insufficient stock for % (%): requested %, available %.',
        v_variant.product_name, v_variant.variant_label, v_rec.total_qty, v_variant.stock_quantity
        USING ERRCODE = 'P0001';
    END IF;

    v_subtotal_paise := v_subtotal_paise + (v_variant.price_paise * v_rec.total_qty);
    v_item_count := v_item_count + 1;
  END LOOP;

  IF v_item_count = 0 THEN
    RAISE EXCEPTION 'Your cart is empty. Please add at least one sweet before placing an order.'
      USING ERRCODE = 'P0001';
  END IF;

  -- --------------------------------------------------------------------------
  -- G. Enforce minimum order & compute server-authoritative road delivery fee
  -- --------------------------------------------------------------------------
  v_effective_min_order_paise := COALESCE(v_store.min_order_paise, 0);

  IF v_fulfillment = 'delivery' THEN
    IF v_zone_matched THEN
      v_effective_min_order_paise := GREATEST(v_effective_min_order_paise, COALESCE(v_zone.min_order_paise, 0));
    END IF;

    v_delivery_fee_paise := public.calculate_road_delivery_fee_paise(
      v_quote.road_distance_meters,
      v_subtotal_paise,
      v_max_distance_km
    );
  ELSE
    v_delivery_fee_paise := 0;
  END IF;

  IF v_effective_min_order_paise > 0 AND v_subtotal_paise < v_effective_min_order_paise THEN
    RAISE EXCEPTION 'Minimum order amount is ₹%. Please add more items to proceed.',
      to_char(v_effective_min_order_paise / 100.0, 'FM999999990.00')
      USING ERRCODE = 'P0001';
  END IF;

  v_total_paise := v_subtotal_paise + v_delivery_fee_paise;

  -- --------------------------------------------------------------------------
  -- H. Link signed-in customer profile (guests remain customer_id = NULL)
  -- --------------------------------------------------------------------------
  IF v_auth_uid IS NOT NULL THEN
    SELECT c.id INTO v_customer_id
    FROM public.customers c
    WHERE c.auth_user_id = v_auth_uid
    LIMIT 1;

    IF v_customer_id IS NULL THEN
      INSERT INTO public.customers (
        auth_user_id, full_name, phone, email,
        default_address_line1, default_address_line2, default_landmark,
        default_city, default_state, default_postal_code
      ) VALUES (
        v_auth_uid, v_name, v_phone, v_email,
        v_addr1, v_addr2, v_landmark,
        v_city, COALESCE(v_state, 'Tamil Nadu'), v_postal
      )
      ON CONFLICT (auth_user_id) DO NOTHING
      RETURNING id INTO v_customer_id;

      IF v_customer_id IS NULL THEN
        SELECT c.id INTO v_customer_id
        FROM public.customers c
        WHERE c.auth_user_id = v_auth_uid
        LIMIT 1;
      END IF;
    END IF;
  END IF;

  -- --------------------------------------------------------------------------
  -- I. Insert order header, order_items snapshots, mark quote used, reserve stock
  -- --------------------------------------------------------------------------
  INSERT INTO public.orders (
    idempotency_key,
    customer_id,
    delivery_zone_id,
    delivery_quote_id,
    delivery_latitude,
    delivery_longitude,
    delivery_distance_km,
    channel,
    fulfillment_type,
    status,
    payment_status,
    payment_method_preference,
    stock_reserved,
    customer_name,
    customer_phone,
    customer_email,
    delivery_address_line1,
    delivery_address_line2,
    delivery_landmark,
    delivery_city,
    delivery_state,
    delivery_postal_code,
    occasion_type,
    special_instructions,
    currency,
    subtotal_paise,
    discount_paise,
    delivery_fee_paise,
    tax_paise,
    total_paise
  ) VALUES (
    p_idempotency_key,
    v_customer_id,
    CASE WHEN v_zone_matched THEN v_zone.id ELSE NULL END,
    CASE WHEN v_fulfillment = 'delivery' THEN v_quote.id ELSE NULL END,
    CASE WHEN v_fulfillment = 'delivery' THEN v_quote.destination_latitude ELSE NULL END,
    CASE WHEN v_fulfillment = 'delivery' THEN v_quote.destination_longitude ELSE NULL END,
    CASE WHEN v_fulfillment = 'delivery' THEN v_quote.road_distance_km ELSE NULL END,
    'web',
    v_fulfillment,
    'pending',
    'unpaid',
    v_payment_pref,
    false,
    v_name,
    v_phone,
    v_email,
    v_addr1,
    v_addr2,
    v_landmark,
    v_city,
    v_state,
    v_postal,
    v_occasion,
    v_instructions,
    'INR',
    0,
    0,
    v_delivery_fee_paise,
    0,
    v_delivery_fee_paise
  )
  RETURNING id INTO v_order_id;

  IF v_fulfillment = 'delivery' THEN
    UPDATE public.delivery_quotes
    SET used_at = now(), used_order_id = v_order_id
    WHERE id = v_quote.id;
  END IF;

  FOR v_rec IN
    SELECT
      (elem->>'product_variant_id')::uuid AS variant_id,
      SUM((elem->>'quantity')::integer)::integer AS total_qty
    FROM jsonb_array_elements(p_items) AS elem
    GROUP BY (elem->>'product_variant_id')::uuid
    ORDER BY (elem->>'product_variant_id')::uuid ASC
  LOOP
    SELECT
      pv.id AS variant_id,
      pv.product_id,
      pv.label AS variant_label,
      pv.weight_grams,
      pv.price_paise,
      p.name AS product_name
    INTO v_variant
    FROM public.product_variants pv
    JOIN public.products p ON p.id = pv.product_id
    WHERE pv.id = v_rec.variant_id;

    INSERT INTO public.order_items (
      order_id,
      product_id,
      product_variant_id,
      product_name_snapshot,
      variant_label_snapshot,
      weight_grams_snapshot,
      unit_price_paise_snapshot,
      quantity
    ) VALUES (
      v_order_id,
      v_variant.product_id,
      v_variant.variant_id,
      v_variant.product_name,
      v_variant.variant_label,
      v_variant.weight_grams,
      v_variant.price_paise,
      v_rec.total_qty
    );

    v_confirmation_items := v_confirmation_items || jsonb_build_array(
      jsonb_build_object(
        'product_name', v_variant.product_name,
        'variant_label', v_variant.variant_label,
        'weight_grams', v_variant.weight_grams,
        'unit_price_paise', v_variant.price_paise,
        'quantity', v_rec.total_qty,
        'line_total_paise', v_variant.price_paise * v_rec.total_qty
      )
    );
  END LOOP;

  PERFORM public.reserve_order_stock(v_order_id);

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = v_order_id;

  IF v_order.total_paise <> v_total_paise THEN
    RAISE EXCEPTION 'Order total verification failed. Please retry.'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN jsonb_build_object(
    'idempotent_replay', false,
    'order_id', v_order.id,
    'order_number', v_order.order_number,
    'status', v_order.status,
    'payment_status', v_order.payment_status,
    'payment_method_preference', v_order.payment_method_preference,
    'fulfillment_type', v_order.fulfillment_type,
    'placed_at', v_order.placed_at,
    'currency', v_order.currency,
    'subtotal_paise', v_order.subtotal_paise,
    'discount_paise', v_order.discount_paise,
    'delivery_fee_paise', v_order.delivery_fee_paise,
    'tax_paise', v_order.tax_paise,
    'total_paise', v_order.total_paise,
    'delivery_distance_km', v_order.delivery_distance_km,
    'delivery_zone_name', CASE WHEN v_zone_matched THEN v_zone.name ELSE NULL END,
    'estimated_delivery_text', CASE WHEN v_zone_matched THEN v_zone.estimated_delivery_text ELSE NULL END,
    'items', v_confirmation_items
  );
END;
$$;

REVOKE ALL ON FUNCTION public.calculate_road_delivery_fee_paise(integer, integer, numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.calculate_road_delivery_fee_paise(integer, integer, numeric) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.place_customer_order(
  uuid, text, uuid, text, text, text, text, text, text, text, text, text, text, text, text, jsonb, uuid
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.place_customer_order(
  uuid, text, uuid, text, text, text, text, text, text, text, text, text, text, text, text, jsonb, uuid
) TO anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 7. Post-migration verification assertions (rolls back entire migration on error)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_active_100 integer;
  v_active_bands integer;
  v_rejected_35 boolean := false;
BEGIN
  SELECT COUNT(*) INTO v_active_100
  FROM public.delivery_zones
  WHERE is_active = true
    AND (delivery_fee_paise = 10000 OR lower(btrim(name)) LIKE '%overall%');

  IF v_active_100 > 0 THEN
    RAISE EXCEPTION 'Assertion failed: ₹100 / overall delivery zone is still active.';
  END IF;

  SELECT COUNT(*) INTO v_active_bands
  FROM public.delivery_zones
  WHERE is_active = true
    AND free_delivery_threshold_paise = 100000
    AND (
      (name = 'Within 10 km' AND delivery_fee_paise = 2000) OR
      (name = 'Within 30 km' AND delivery_fee_paise = 5000)
    );

  IF v_active_bands <> 2 THEN
    RAISE EXCEPTION 'Assertion failed: expected 2 active distance bands (₹20 / ₹50), found %.', v_active_bands;
  END IF;

  -- Verify exact fee matrix in PostgreSQL
  IF public.calculate_road_delivery_fee_paise(5000,  36000,  30.00) <> 2000 THEN RAISE EXCEPTION '5 km fee mismatch'; END IF;
  IF public.calculate_road_delivery_fee_paise(10000, 36000,  30.00) <> 2000 THEN RAISE EXCEPTION '10 km fee mismatch'; END IF;
  IF public.calculate_road_delivery_fee_paise(15000, 36000,  30.00) <> 5000 THEN RAISE EXCEPTION '15 km fee mismatch'; END IF;
  IF public.calculate_road_delivery_fee_paise(30000, 36000,  30.00) <> 5000 THEN RAISE EXCEPTION '30 km fee mismatch'; END IF;
  IF public.calculate_road_delivery_fee_paise(10000, 100000, 30.00) <> 2000 THEN RAISE EXCEPTION 'Exact ₹1,000 @ 10 km must pay ₹20'; END IF;
  IF public.calculate_road_delivery_fee_paise(15000, 100000, 30.00) <> 5000 THEN RAISE EXCEPTION 'Exact ₹1,000 @ 15 km must pay ₹50'; END IF;
  IF public.calculate_road_delivery_fee_paise(10000, 100100, 30.00) <> 0    THEN RAISE EXCEPTION '₹1,001 @ 10 km must be free'; END IF;
  IF public.calculate_road_delivery_fee_paise(30000, 100100, 30.00) <> 0    THEN RAISE EXCEPTION '₹1,001 @ 30 km must be free'; END IF;

  -- Verify 35 km is rejected even when subtotal > ₹1,000
  BEGIN
    PERFORM public.calculate_road_delivery_fee_paise(35000, 100100, 30.00);
  EXCEPTION WHEN SQLSTATE 'P0001' THEN
    v_rejected_35 := true;
  END;

  IF NOT v_rejected_35 THEN
    RAISE EXCEPTION 'Assertion failed: 35 km with ₹1,001 subtotal must be rejected.';
  END IF;
END;
$$;

COMMIT;

