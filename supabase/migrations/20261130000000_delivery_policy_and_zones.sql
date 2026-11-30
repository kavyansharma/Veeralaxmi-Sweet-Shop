-- ============================================================================
-- Veeralakshmi Sweet Stall — Confirmed Delivery Policy & Distance Bands
-- ============================================================================
-- Migration: 20261130000000_delivery_policy_and_zones.sql
-- Target:    Supabase (PostgreSQL 15+)
--
-- Confirmed Policy:
--   - Within 10 km:            ₹20  (2000 paise)
--   - Within 30 km:            ₹50  (5000 paise)
--   - Overall delivery area:   ₹100 (10000 paise)
--   - Orders above ₹1,000:     FREE DELIVERY (strictly subtotal_paise > 100000)
--
-- Scope (Safe, Idempotent, Non-Destructive):
--   1. Upsert the 3 confirmed active distance-band rows in public.delivery_zones
--      (preserving existing UUIDs and any admin-configured postal_codes).
--   2. Set store_settings.default_delivery_fee_paise = 10000 (₹100 fallback).
--   3. Update public.place_customer_order(...) so free delivery triggers
--      strictly when eligible product subtotal > free_delivery_threshold_paise
--      (i.e. subtotal > ₹1,000, before delivery charges).
--   4. Run post-migration assertions; roll back the entire transaction on error.
--   5. Zero changes to product prices, stock, auth, RLS policies, or grants.
-- ============================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

-- ----------------------------------------------------------------------------
-- 1. Upsert the 3 confirmed distance-band delivery zones
-- ----------------------------------------------------------------------------
WITH confirmed_zones (
  name,
  delivery_fee_paise,
  min_order_paise,
  free_delivery_threshold_paise,
  estimated_delivery_text,
  display_order
) AS (
  VALUES
    ('Within 10 km',          2000,  0, 100000, 'Within 10 km of Veeralakshmi Sweet Stall', 10),
    ('Within 30 km',          5000,  0, 100000, 'Between 10 km and 30 km from our stall',   20),
    ('Overall delivery area', 10000, 0, 100000, 'Overall serviceable delivery area',        30)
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
-- 2. Set default fallback delivery fee on store_settings to ₹100 (10000 paise)
-- ----------------------------------------------------------------------------
UPDATE public.store_settings
SET default_delivery_fee_paise = 10000
WHERE singleton_key = true;

-- ----------------------------------------------------------------------------
-- 3. Update place_customer_order(...) for strict "above ₹1,000" free delivery
--    (v_subtotal_paise > v_zone.free_delivery_threshold_paise, based strictly
--     on eligible product subtotal before delivery charges)
-- ----------------------------------------------------------------------------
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
  p_items jsonb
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
  v_has_active_zones boolean := false;
  v_zone_matched boolean := false;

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

  -- Enforce provisional payment preference matching fulfillment type (no online gateway yet)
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
  -- B. Concurrency-safe, privacy-safe idempotency check (no 23505 conflict)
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
  -- D. Validate delivery address & active delivery zone (if delivery)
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

    SELECT EXISTS (
      SELECT 1 FROM public.delivery_zones dz WHERE dz.is_active = true
    ) INTO v_has_active_zones;

    IF v_has_active_zones THEN
      IF p_delivery_zone_id IS NULL THEN
        RAISE EXCEPTION 'Please select a delivery zone for your order.'
          USING ERRCODE = 'P0001';
      END IF;

      SELECT *
      INTO v_zone
      FROM public.delivery_zones dz
      WHERE dz.id = p_delivery_zone_id
        AND dz.is_active = true;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'The selected delivery zone is not available. Please choose an active delivery zone.'
          USING ERRCODE = 'P0001';
      END IF;

      IF cardinality(v_zone.postal_codes) > 0 THEN
        IF v_postal IS NULL OR NOT (v_postal = ANY(v_zone.postal_codes)) THEN
          RAISE EXCEPTION 'PIN code % is outside the selected delivery zone (%).', COALESCE(v_postal, '(missing)'), v_zone.name
            USING ERRCODE = 'P0001';
        END IF;
      END IF;

      v_zone_matched := true;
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
  -- G. Enforce minimum order and compute authoritative delivery fee
  --    Free delivery applies strictly when eligible product subtotal > threshold
  --    (e.g., orders above ₹1,000 -> v_subtotal_paise > 100000).
  -- --------------------------------------------------------------------------
  v_effective_min_order_paise := COALESCE(v_store.min_order_paise, 0);

  IF v_fulfillment = 'delivery' THEN
    IF v_zone_matched THEN
      v_effective_min_order_paise := GREATEST(v_effective_min_order_paise, COALESCE(v_zone.min_order_paise, 0));
      IF v_zone.free_delivery_threshold_paise IS NOT NULL AND v_subtotal_paise > v_zone.free_delivery_threshold_paise THEN
        v_delivery_fee_paise := 0;
      ELSE
        v_delivery_fee_paise := COALESCE(v_zone.delivery_fee_paise, 0);
      END IF;
    ELSE
      IF v_subtotal_paise > 100000 THEN
        v_delivery_fee_paise := 0;
      ELSE
        v_delivery_fee_paise := COALESCE(v_store.default_delivery_fee_paise, 10000);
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
  -- I. Insert order header, authoritative order_items snapshots & reserve stock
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
    'delivery_zone_name', CASE WHEN v_zone_matched THEN v_zone.name ELSE NULL END,
    'estimated_delivery_text', CASE WHEN v_zone_matched THEN v_zone.estimated_delivery_text ELSE NULL END,
    'items', v_confirmation_items
  );
END;
$$;

REVOKE ALL ON FUNCTION public.place_customer_order(
  uuid, text, uuid, text, text, text, text, text, text, text, text, text, text, text, text, jsonb
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.place_customer_order(
  uuid, text, uuid, text, text, text, text, text, text, text, text, text, text, text, text, jsonb
) TO anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. Post-migration verification assertions (rolls back all on any failure)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_matched_zones integer;
  v_default_fee integer;
BEGIN
  SELECT COUNT(*) INTO v_matched_zones
  FROM public.delivery_zones
  WHERE is_active = true
    AND free_delivery_threshold_paise = 100000
    AND (
      (name = 'Within 10 km'          AND delivery_fee_paise = 2000) OR
      (name = 'Within 30 km'          AND delivery_fee_paise = 5000) OR
      (name = 'Overall delivery area' AND delivery_fee_paise = 10000)
    );

  IF v_matched_zones <> 3 THEN
    RAISE EXCEPTION 'Delivery policy assertion failed: expected 3 confirmed active delivery zones, found %.', v_matched_zones;
  END IF;

  SELECT default_delivery_fee_paise INTO v_default_fee
  FROM public.store_settings
  WHERE singleton_key = true;

  IF FOUND AND v_default_fee <> 10000 THEN
    RAISE EXCEPTION 'Delivery policy assertion failed: expected store_settings.default_delivery_fee_paise = 10000, found %.', v_default_fee;
  END IF;
END;
$$;

COMMIT;

