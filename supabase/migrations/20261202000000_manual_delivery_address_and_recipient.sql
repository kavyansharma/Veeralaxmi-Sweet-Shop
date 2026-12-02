-- ============================================================================
-- Veeralakshmi Sweet Stall — Manual Delivery Address & Recipient Snapshot
-- ============================================================================
-- Migration: 20261202000000_manual_delivery_address_and_recipient.sql
-- Target:    Supabase (PostgreSQL 15+)
--
-- Scope (Additive, Idempotent, Non-Destructive):
--   1. Reuses existing public.orders delivery columns (delivery_address_line1,
--      delivery_address_line2, delivery_landmark, delivery_city, delivery_state,
--      delivery_postal_code, special_instructions) and adds dedicated snapshot
--      columns for recipient details & structured manual address fields:
--        - is_for_someone_else boolean NOT NULL DEFAULT false
--        - recipient_name text
--        - recipient_phone text
--        - delivery_house_flat text
--        - delivery_building_name text
--        - delivery_street_road text
--        - delivery_area_locality text
--   2. Updates public.place_customer_order(...) to:
--        - Validate & persist complete manual delivery address + recipient
--          snapshot directly on public.orders (immutable order snapshot).
--        - Allow manual typed delivery addresses WITHOUT requiring GPS or
--          browser location permission (p_delivery_quote_id is optional: when
--          provided, enforces verified road distance <= 30 km; when omitted,
--          uses active delivery zone / store_settings fee + free delivery > ₹1,000).
--        - Validate 6-digit PIN code & 10-digit recipient phone for delivery.
--        - Keep Store Pickup orders free of delivery address requirements.
--   3. Preserves all RLS policies, stock reservation, idempotency, prices,
--      and existing historical orders.
-- ============================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

-- ----------------------------------------------------------------------------
-- 1. Additive recipient & structured delivery address snapshot columns
-- ----------------------------------------------------------------------------
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS is_for_someone_else boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS recipient_name text,
  ADD COLUMN IF NOT EXISTS recipient_phone text,
  ADD COLUMN IF NOT EXISTS delivery_house_flat text,
  ADD COLUMN IF NOT EXISTS delivery_building_name text,
  ADD COLUMN IF NOT EXISTS delivery_street_road text,
  ADD COLUMN IF NOT EXISTS delivery_area_locality text;

-- ----------------------------------------------------------------------------
-- 2. Replace place_customer_order(...) with structured manual address support
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.place_customer_order(
  uuid, text, uuid, text, text, text, text, text, text, text, text, text, text, text, text, jsonb
);

DROP FUNCTION IF EXISTS public.place_customer_order(
  uuid, text, uuid, text, text, text, text, text, text, text, text, text, text, text, text, jsonb, uuid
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
  p_delivery_quote_id uuid DEFAULT NULL,
  p_is_for_someone_else boolean DEFAULT false,
  p_recipient_name text DEFAULT NULL,
  p_recipient_phone text DEFAULT NULL,
  p_delivery_house_flat text DEFAULT NULL,
  p_delivery_building_name text DEFAULT NULL,
  p_delivery_street_road text DEFAULT NULL,
  p_delivery_area_locality text DEFAULT NULL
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
  v_quote_found boolean := false;
  v_quote_id uuid := NULL;
  v_quote_lat double precision := NULL;
  v_quote_lng double precision := NULL;
  v_quote_distance_meters integer := NULL;
  v_quote_distance_km numeric(8,3) := NULL;
  v_quote_zone_id uuid := NULL;
  v_zone_matched boolean := false;
  v_max_distance_km numeric(6,2) := 30.00;
  v_has_delivery_quotes_table boolean := false;

  v_name text;
  v_phone text;
  v_phone_digits text;
  v_email text;
  v_fulfillment text;
  v_payment_pref text;
  v_occasion text;
  v_instructions text;

  v_for_someone_else boolean := COALESCE(p_is_for_someone_else, false);
  v_recipient_name text;
  v_recipient_phone text;
  v_recipient_phone_digits text;

  v_house_flat text;
  v_building_name text;
  v_street_road text;
  v_area_locality text;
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
    RAISE EXCEPTION 'Delivery instructions cannot exceed 500 characters.'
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
        'is_for_someone_else', v_existing.is_for_someone_else,
        'recipient_name', v_existing.recipient_name,
        'recipient_phone', v_existing.recipient_phone,
        'placed_at', v_existing.placed_at,
        'currency', v_existing.currency,
        'subtotal_paise', v_existing.subtotal_paise,
        'discount_paise', v_existing.discount_paise,
        'delivery_fee_paise', v_existing.delivery_fee_paise,
        'tax_paise', v_existing.tax_paise,
        'total_paise', v_existing.total_paise,
        'delivery_zone_name', v_existing_zone_name,
        'estimated_delivery_text', v_existing_zone_eta,
        'items', v_existing_items
      );
    END IF;

    RAISE EXCEPTION 'This order submission has already been processed. Please start a new checkout to place another order.'
      USING ERRCODE = 'P0001';
  END IF;

  -- --------------------------------------------------------------------------
  -- C. Check store_settings availability
  -- --------------------------------------------------------------------------
  SELECT *
  INTO v_store
  FROM public.store_settings
  WHERE singleton_key = true
  LIMIT 1;

  IF FOUND AND NOT v_store.is_accepting_orders THEN
    RAISE EXCEPTION 'Veeralakshmi Sweet Stall is temporarily not accepting online orders. Please contact us on WhatsApp or visit the shop.'
      USING ERRCODE = 'P0001';
  END IF;

  -- --------------------------------------------------------------------------
  -- D. Validate recipient & complete manual delivery address (if delivery)
  --    Store Pickup hides and skips all delivery address validation.
  -- --------------------------------------------------------------------------
  IF v_fulfillment = 'delivery' THEN
    v_recipient_name := COALESCE(NULLIF(btrim(COALESCE(p_recipient_name, '')), ''), v_name);
    v_recipient_phone := COALESCE(NULLIF(btrim(COALESCE(p_recipient_phone, '')), ''), v_phone);
    v_recipient_phone_digits := regexp_replace(COALESCE(v_recipient_phone, ''), '\D', '', 'g');

    IF v_recipient_name IS NULL OR char_length(v_recipient_name) < 2 OR char_length(v_recipient_name) > 120 THEN
      RAISE EXCEPTION 'Please enter a valid recipient full name (2 to 120 characters).'
        USING ERRCODE = 'P0001';
    END IF;

    IF v_recipient_phone IS NULL OR char_length(v_recipient_phone_digits) < 10 OR char_length(v_recipient_phone_digits) > 15 THEN
      RAISE EXCEPTION 'Please enter a valid 10-digit recipient mobile number.'
        USING ERRCODE = 'P0001';
    END IF;

    v_house_flat := NULLIF(btrim(COALESCE(p_delivery_house_flat, '')), '');
    v_building_name := NULLIF(btrim(COALESCE(p_delivery_building_name, '')), '');
    v_street_road := NULLIF(btrim(COALESCE(p_delivery_street_road, '')), '');
    v_area_locality := NULLIF(btrim(COALESCE(p_delivery_area_locality, '')), '');
    v_landmark := NULLIF(btrim(COALESCE(p_delivery_landmark, '')), '');
    v_city := NULLIF(btrim(COALESCE(p_delivery_city, '')), '');
    v_state := NULLIF(btrim(COALESCE(p_delivery_state, '')), '');
    v_postal := NULLIF(btrim(COALESCE(p_delivery_postal_code, '')), '');

    -- Compose canonical delivery_address_line1 & line2 while preserving structured fields
    v_addr1 := NULLIF(btrim(COALESCE(p_delivery_address_line1, '')), '');
    IF v_addr1 IS NULL THEN
      v_addr1 := NULLIF(
        concat_ws(', ', v_house_flat, v_building_name, v_street_road),
        ''
      );
    END IF;

    v_addr2 := NULLIF(btrim(COALESCE(p_delivery_address_line2, '')), '');
    IF v_addr2 IS NULL THEN
      v_addr2 := v_area_locality;
    END IF;

    IF v_addr1 IS NULL OR char_length(v_addr1) < 3 OR char_length(v_addr1) > 240 THEN
      RAISE EXCEPTION 'Please enter the House / Flat number and Street / Road for delivery.'
        USING ERRCODE = 'P0001';
    END IF;

    IF v_city IS NULL OR char_length(v_city) > 100 THEN
      RAISE EXCEPTION 'Please enter the delivery city.'
        USING ERRCODE = 'P0001';
    END IF;

    IF v_state IS NULL OR char_length(v_state) > 100 THEN
      RAISE EXCEPTION 'Please enter the delivery state.'
        USING ERRCODE = 'P0001';
    END IF;

    IF v_postal IS NULL OR v_postal !~ '^[0-9]{6}$' THEN
      RAISE EXCEPTION 'Please enter a valid 6-digit PIN code.'
        USING ERRCODE = 'P0001';
    END IF;

    -- Optional server-verified road-distance quote (when customer pinned location)
    v_has_delivery_quotes_table := to_regclass('public.delivery_quotes') IS NOT NULL;
    IF p_delivery_quote_id IS NOT NULL AND v_has_delivery_quotes_table THEN
      EXECUTE $q$
        SELECT id, destination_latitude, destination_longitude, road_distance_meters, road_distance_km, delivery_zone_id
        FROM public.delivery_quotes
        WHERE id = $1
          AND used_at IS NULL
          AND expires_at > now()
          AND is_serviceable = true
        FOR UPDATE
      $q$
      INTO v_quote_id, v_quote_lat, v_quote_lng, v_quote_distance_meters, v_quote_distance_km, v_quote_zone_id
      USING p_delivery_quote_id;

      IF v_quote_id IS NULL THEN
        RAISE EXCEPTION 'Your verified delivery distance quote has expired or is outside the 30 km service area. Please verify your location again or submit your typed address.'
          USING ERRCODE = 'P0001';
      END IF;

      IF v_quote_distance_meters > round(v_max_distance_km * 1000.0)::integer THEN
        RAISE EXCEPTION 'Delivery is unavailable beyond % km from Veeralakshmi Sweet Stall.',
          to_char(v_max_distance_km, 'FM999990.##')
          USING ERRCODE = 'P0001';
      END IF;

      v_quote_found := true;
    END IF;

    IF v_quote_zone_id IS NOT NULL THEN
      SELECT * INTO v_zone FROM public.delivery_zones dz WHERE dz.id = v_quote_zone_id AND dz.is_active = true;
      v_zone_matched := FOUND;
    ELSIF p_delivery_zone_id IS NOT NULL THEN
      SELECT * INTO v_zone FROM public.delivery_zones dz WHERE dz.id = p_delivery_zone_id AND dz.is_active = true;
      v_zone_matched := FOUND;
    END IF;
  ELSE
    v_for_someone_else := false;
    v_recipient_name := NULL;
    v_recipient_phone := NULL;
    v_house_flat := NULL;
    v_building_name := NULL;
    v_street_road := NULL;
    v_area_locality := NULL;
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
  -- F. Lock & validate variants; compute authoritative subtotal from DB prices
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
  -- G. Compute authoritative server-side delivery fee
  -- --------------------------------------------------------------------------
  v_effective_min_order_paise := COALESCE(v_store.min_order_paise, 0);

  IF v_fulfillment = 'delivery' THEN
    IF v_zone_matched THEN
      v_effective_min_order_paise := GREATEST(v_effective_min_order_paise, COALESCE(v_zone.min_order_paise, 0));
    END IF;

    IF v_quote_found THEN
      IF v_subtotal_paise > 100000 THEN
        v_delivery_fee_paise := 0;
      ELSIF v_quote_distance_meters <= 10000 THEN
        v_delivery_fee_paise := 2000;
      ELSE
        v_delivery_fee_paise := 5000;
      END IF;
    ELSIF v_zone_matched THEN
      IF v_zone.free_delivery_threshold_paise IS NOT NULL AND v_subtotal_paise > v_zone.free_delivery_threshold_paise THEN
        v_delivery_fee_paise := 0;
      ELSE
        v_delivery_fee_paise := COALESCE(v_zone.delivery_fee_paise, 0);
      END IF;
    ELSE
      IF v_subtotal_paise > 100000 THEN
        v_delivery_fee_paise := 0;
      ELSE
        v_delivery_fee_paise := COALESCE(v_store.default_delivery_fee_paise, 2000);
      END IF;
    END IF;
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
  --    Never overwrite customer's default address when ordering for someone else!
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
        CASE WHEN v_for_someone_else THEN NULL ELSE v_addr1 END,
        CASE WHEN v_for_someone_else THEN NULL ELSE v_addr2 END,
        CASE WHEN v_for_someone_else THEN NULL ELSE v_landmark END,
        CASE WHEN v_for_someone_else THEN NULL ELSE v_city END,
        CASE WHEN v_for_someone_else THEN 'Tamil Nadu' ELSE COALESCE(v_state, 'Tamil Nadu') END,
        CASE WHEN v_for_someone_else THEN NULL ELSE v_postal END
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
  -- I. Insert order header snapshot, order_items snapshots & reserve stock
  -- --------------------------------------------------------------------------
  INSERT INTO public.orders (
    idempotency_key,
    customer_id,
    delivery_zone_id,
    channel,
    fulfillment_type,
    status,
    payment_status,
    payment_method_preference,
    stock_reserved,
    customer_name,
    customer_phone,
    customer_email,
    is_for_someone_else,
    recipient_name,
    recipient_phone,
    delivery_house_flat,
    delivery_building_name,
    delivery_street_road,
    delivery_area_locality,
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
    'web',
    v_fulfillment,
    'pending',
    'unpaid',
    v_payment_pref,
    false,
    v_name,
    v_phone,
    v_email,
    v_for_someone_else,
    v_recipient_name,
    v_recipient_phone,
    v_house_flat,
    v_building_name,
    v_street_road,
    v_area_locality,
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

  -- Persist quote linkage if delivery_quotes table & columns exist
  IF v_quote_found AND v_has_delivery_quotes_table THEN
    EXECUTE $u$
      UPDATE public.orders
      SET delivery_quote_id = $1,
          delivery_latitude = $2,
          delivery_longitude = $3,
          delivery_distance_km = $4
      WHERE id = $5
    $u$
    USING v_quote_id, v_quote_lat, v_quote_lng, v_quote_distance_km, v_order_id;

    EXECUTE $q2$
      UPDATE public.delivery_quotes
      SET used_at = now(), used_order_id = $1
      WHERE id = $2
    $q2$
    USING v_order_id, v_quote_id;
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
    'is_for_someone_else', v_order.is_for_someone_else,
    'recipient_name', v_order.recipient_name,
    'recipient_phone', v_order.recipient_phone,
    'placed_at', v_order.placed_at,
    'currency', v_order.currency,
    'subtotal_paise', v_order.subtotal_paise,
    'discount_paise', v_order.discount_paise,
    'delivery_fee_paise', v_order.delivery_fee_paise,
    'tax_paise', v_order.tax_paise,
    'total_paise', v_order.total_paise,
    'delivery_distance_km', v_quote_distance_km,
    'delivery_zone_name', CASE WHEN v_zone_matched THEN v_zone.name ELSE NULL END,
    'estimated_delivery_text', CASE WHEN v_zone_matched THEN v_zone.estimated_delivery_text ELSE NULL END,
    'items', v_confirmation_items
  );
END;
$$;

REVOKE ALL ON FUNCTION public.place_customer_order(
  uuid, text, uuid, text, text, text, text, text, text, text, text, text, text, text, text, jsonb, uuid, boolean, text, text, text, text, text, text
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.place_customer_order(
  uuid, text, uuid, text, text, text, text, text, text, text, text, text, text, text, text, jsonb, uuid, boolean, text, text, text, text, text, text
) TO anon, authenticated, service_role;

COMMIT;

