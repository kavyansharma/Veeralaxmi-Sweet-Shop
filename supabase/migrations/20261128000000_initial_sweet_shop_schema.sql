-- ============================================================================
-- Veeralakshmi Sweet Stall — Phase 2 Hardened Database Schema Migration
-- ============================================================================
-- Migration: 20261128000000_initial_sweet_shop_schema.sql
-- Target:    Supabase (PostgreSQL 15+)
--
-- Tables (12):
--   1. categories
--   2. products
--   3. product_variants
--   4. product_images
--   5. delivery_zones
--   6. customers
--   7. admin_profiles
--   8. orders
--   9. order_items
--  10. payments
--  11. order_events
--  12. store_settings
--
-- Hardening Highlights:
--   - UUID primary keys and automatic updated_at triggers on all 12 tables.
--   - All monetary values stored as integer paise (INR: 100 paise = ₹1).
--   - Tiered RBAC RLS (anon, customer, staff, manager, owner) with FORCE RLS.
--   - Order immutability, automatic total recalculation, status state-machine,
--     and append-only order_events audit log.
--   - Payment integrity: online gateway captures require server-side
--     verification (service_role Edge Function); orders.payment_status is
--     auto-derived from payments and cannot be hand-forged from browsers.
--   - Concurrency-safe stock reservation/release using FOR UPDATE row locking.
--   - Concurrency-safe IST order numbers (VLSS-YYYYMMDD-000001) without lpad
--     overflow truncation or midnight-boundary race conditions.
--   - Safe singleton store_settings row and owner bootstrap helper.
--   - No fake customer, order, or payment records are seeded.
-- ============================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- 0. CORE UTILITY FUNCTIONS & ORDER NUMBER SEQUENCE
-- ============================================================================

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- Lock-free monotonic sequence guarantees uniqueness even across concurrent
-- inserts straddling IST midnight (23:59:59.999 -> 00:00:00.000).
CREATE SEQUENCE IF NOT EXISTS public.order_number_seq
  AS bigint
  START WITH 1
  INCREMENT BY 1
  NO MINVALUE
  NO MAXVALUE
  CACHE 1;

CREATE OR REPLACE FUNCTION public.assign_order_number()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  seq_val bigint;
  ist_date_str text;
  seq_str text;
BEGIN
  -- Anchor placed_at using live wall-clock time so order_number date always
  -- matches placed_at in India Standard Time (Asia/Kolkata).
  NEW.placed_at := COALESCE(NEW.placed_at, clock_timestamp());

  IF NEW.order_number IS NULL OR btrim(NEW.order_number) = '' THEN
    seq_val := nextval('public.order_number_seq');
    ist_date_str := to_char(timezone('Asia/Kolkata', NEW.placed_at), 'YYYYMMDD');
    -- Avoid PostgreSQL lpad() truncation if sequence exceeds 6 digits
    seq_str := CASE
      WHEN seq_val < 1000000 THEN lpad(seq_val::text, 6, '0')
      ELSE seq_val::text
    END;
    NEW.order_number := 'VLSS-' || ist_date_str || '-' || seq_str;
  END IF;

  RETURN NEW;
END;
$$;

-- ============================================================================
-- 1. CATEGORIES
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  description text,
  display_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT categories_name_not_blank CHECK (btrim(name) <> ''),
  CONSTRAINT categories_slug_format CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$')
);

CREATE INDEX IF NOT EXISTS idx_categories_active_order
  ON public.categories (is_active, display_order, name);

DROP TRIGGER IF EXISTS trg_categories_set_updated_at ON public.categories;
CREATE TRIGGER trg_categories_set_updated_at
  BEFORE UPDATE ON public.categories
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 2. PRODUCTS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  short_description text,
  description text,
  ingredients text,
  allergens text[] NOT NULL DEFAULT '{}',
  shelf_life_days integer CHECK (shelf_life_days IS NULL OR shelf_life_days > 0),
  is_vegetarian boolean NOT NULL DEFAULT true,
  is_featured boolean NOT NULL DEFAULT false,
  is_available boolean NOT NULL DEFAULT true,
  is_active boolean NOT NULL DEFAULT true,
  display_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT products_name_not_blank CHECK (btrim(name) <> ''),
  CONSTRAINT products_slug_format CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$')
);

CREATE INDEX IF NOT EXISTS idx_products_category_active
  ON public.products (category_id, is_active, is_available, display_order);

CREATE INDEX IF NOT EXISTS idx_products_featured
  ON public.products (is_featured, display_order)
  WHERE is_active = true AND is_available = true;

DROP TRIGGER IF EXISTS trg_products_set_updated_at ON public.products;
CREATE TRIGGER trg_products_set_updated_at
  BEFORE UPDATE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 3. PRODUCT VARIANTS (Weights, Prices in Integer Paise & Optional Stock)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.product_variants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  sku text UNIQUE,
  label text NOT NULL,
  weight_grams integer NOT NULL CHECK (weight_grams > 0),
  price_paise integer NOT NULL CHECK (price_paise >= 0),
  compare_at_price_paise integer CHECK (
    compare_at_price_paise IS NULL OR compare_at_price_paise >= price_paise
  ),
  -- NULL = made fresh to order (untracked); non-NULL = strictly tracked inventory
  stock_quantity integer CHECK (stock_quantity IS NULL OR stock_quantity >= 0),
  is_default boolean NOT NULL DEFAULT false,
  is_available boolean NOT NULL DEFAULT true,
  display_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT product_variants_label_not_blank CHECK (btrim(label) <> ''),
  CONSTRAINT product_variants_unique_product_label UNIQUE (product_id, label)
);

CREATE INDEX IF NOT EXISTS idx_product_variants_product_order
  ON public.product_variants (product_id, is_available, display_order);

CREATE UNIQUE INDEX IF NOT EXISTS idx_product_variants_one_default
  ON public.product_variants (product_id)
  WHERE is_default = true;

DROP TRIGGER IF EXISTS trg_product_variants_set_updated_at ON public.product_variants;
CREATE TRIGGER trg_product_variants_set_updated_at
  BEFORE UPDATE ON public.product_variants
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 4. PRODUCT IMAGES
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.product_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  image_url text NOT NULL,
  storage_path text,
  alt_text text NOT NULL,
  is_primary boolean NOT NULL DEFAULT false,
  display_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT product_images_url_not_blank CHECK (btrim(image_url) <> ''),
  CONSTRAINT product_images_alt_not_blank CHECK (btrim(alt_text) <> '')
);

CREATE INDEX IF NOT EXISTS idx_product_images_product_order
  ON public.product_images (product_id, display_order);

CREATE UNIQUE INDEX IF NOT EXISTS idx_product_images_one_primary
  ON public.product_images (product_id)
  WHERE is_primary = true;

DROP TRIGGER IF EXISTS trg_product_images_set_updated_at ON public.product_images;
CREATE TRIGGER trg_product_images_set_updated_at
  BEFORE UPDATE ON public.product_images
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 5. DELIVERY ZONES
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.delivery_zones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  postal_codes text[] NOT NULL DEFAULT '{}',
  delivery_fee_paise integer NOT NULL DEFAULT 0 CHECK (delivery_fee_paise >= 0),
  min_order_paise integer NOT NULL DEFAULT 0 CHECK (min_order_paise >= 0),
  free_delivery_threshold_paise integer CHECK (
    free_delivery_threshold_paise IS NULL OR free_delivery_threshold_paise >= 0
  ),
  estimated_delivery_text text,
  is_active boolean NOT NULL DEFAULT true,
  display_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT delivery_zones_name_not_blank CHECK (btrim(name) <> '')
);

CREATE INDEX IF NOT EXISTS idx_delivery_zones_active_order
  ON public.delivery_zones (is_active, display_order);

CREATE INDEX IF NOT EXISTS idx_delivery_zones_postal_codes_gin
  ON public.delivery_zones USING gin (postal_codes);

DROP TRIGGER IF EXISTS trg_delivery_zones_set_updated_at ON public.delivery_zones;
CREATE TRIGGER trg_delivery_zones_set_updated_at
  BEFORE UPDATE ON public.delivery_zones
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 6. CUSTOMERS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id uuid UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  full_name text NOT NULL,
  phone text NOT NULL,
  whatsapp_phone text,
  email text,
  default_address_line1 text,
  default_address_line2 text,
  default_landmark text,
  default_city text,
  default_state text DEFAULT 'Tamil Nadu',
  default_postal_code text,
  delivery_preferences text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT customers_full_name_not_blank CHECK (btrim(full_name) <> ''),
  CONSTRAINT customers_phone_not_blank CHECK (btrim(phone) <> '')
);

CREATE INDEX IF NOT EXISTS idx_customers_phone ON public.customers (phone);
CREATE INDEX IF NOT EXISTS idx_customers_email ON public.customers (lower(email)) WHERE email IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_customers_auth_user_id ON public.customers (auth_user_id) WHERE auth_user_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_customers_set_updated_at ON public.customers;
CREATE TRIGGER trg_customers_set_updated_at
  BEFORE UPDATE ON public.customers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 7. ADMIN PROFILES
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.admin_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  role text NOT NULL DEFAULT 'staff' CHECK (role IN ('owner', 'manager', 'staff')),
  phone text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT admin_profiles_full_name_not_blank CHECK (btrim(full_name) <> '')
);

CREATE INDEX IF NOT EXISTS idx_admin_profiles_active_role
  ON public.admin_profiles (is_active, role);

DROP TRIGGER IF EXISTS trg_admin_profiles_set_updated_at ON public.admin_profiles;
CREATE TRIGGER trg_admin_profiles_set_updated_at
  BEFORE UPDATE ON public.admin_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 8. ORDERS
-- ============================================================================
-- Internal staff notes are stored in order_events (is_customer_visible = false)
-- rather than on orders, preventing staff-note leakage to customer queries.

CREATE TABLE IF NOT EXISTS public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number text NOT NULL UNIQUE,
  customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL,
  delivery_zone_id uuid REFERENCES public.delivery_zones(id) ON DELETE SET NULL,

  channel text NOT NULL DEFAULT 'web' CHECK (channel IN ('web', 'whatsapp', 'phone', 'in_store')),
  fulfillment_type text NOT NULL DEFAULT 'delivery' CHECK (fulfillment_type IN ('delivery', 'pickup')),
  status text NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'confirmed', 'preparing', 'ready', 'out_for_delivery', 'completed', 'cancelled')
  ),
  payment_status text NOT NULL DEFAULT 'unpaid' CHECK (
    payment_status IN ('unpaid', 'pending', 'partially_paid', 'paid', 'failed', 'refunded')
  ),
  stock_reserved boolean NOT NULL DEFAULT false,

  -- Customer & delivery address snapshot preserved at order time
  customer_name text NOT NULL,
  customer_phone text NOT NULL,
  customer_email text,
  delivery_address_line1 text,
  delivery_address_line2 text,
  delivery_landmark text,
  delivery_city text,
  delivery_state text,
  delivery_postal_code text,

  -- Occasion & scheduling metadata
  occasion_type text CHECK (
    occasion_type IS NULL OR
    occasion_type IN ('everyday', 'wedding', 'festival', 'family_celebration', 'birthday', 'corporate_gifting')
  ),
  scheduled_for timestamptz,
  special_instructions text,

  -- Monetary totals (all integer paise)
  currency text NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  subtotal_paise integer NOT NULL DEFAULT 0 CHECK (subtotal_paise >= 0),
  discount_paise integer NOT NULL DEFAULT 0 CHECK (discount_paise >= 0),
  delivery_fee_paise integer NOT NULL DEFAULT 0 CHECK (delivery_fee_paise >= 0),
  tax_paise integer NOT NULL DEFAULT 0 CHECK (tax_paise >= 0),
  total_paise integer NOT NULL DEFAULT 0 CHECK (total_paise >= 0),

  -- Lifecycle timestamps
  placed_at timestamptz NOT NULL DEFAULT now(),
  confirmed_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  cancellation_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT orders_customer_name_not_blank CHECK (btrim(customer_name) <> ''),
  CONSTRAINT orders_customer_phone_not_blank CHECK (btrim(customer_phone) <> ''),
  CONSTRAINT orders_pickup_cannot_be_out_for_delivery CHECK (
    fulfillment_type <> 'pickup' OR status <> 'out_for_delivery'
  ),
  CONSTRAINT orders_delivery_requires_address CHECK (
    fulfillment_type = 'pickup' OR (delivery_address_line1 IS NOT NULL AND btrim(delivery_address_line1) <> '')
  ),
  CONSTRAINT orders_discount_not_exceed_subtotal CHECK (
    discount_paise <= subtotal_paise
  ),
  CONSTRAINT orders_total_math_check CHECK (
    total_paise = subtotal_paise - discount_paise + delivery_fee_paise + tax_paise
  )
);

CREATE INDEX IF NOT EXISTS idx_orders_customer_placed
  ON public.orders (customer_id, placed_at DESC)
  WHERE customer_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_orders_delivery_zone_id
  ON public.orders (delivery_zone_id)
  WHERE delivery_zone_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_orders_status_placed
  ON public.orders (status, placed_at DESC);

CREATE INDEX IF NOT EXISTS idx_orders_payment_status
  ON public.orders (payment_status, placed_at DESC);

CREATE INDEX IF NOT EXISTS idx_orders_scheduled_for
  ON public.orders (scheduled_for)
  WHERE scheduled_for IS NOT NULL;

DROP TRIGGER IF EXISTS trg_orders_assign_order_number ON public.orders;
CREATE TRIGGER trg_orders_assign_order_number
  BEFORE INSERT ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.assign_order_number();

DROP TRIGGER IF EXISTS trg_orders_set_updated_at ON public.orders;
CREATE TRIGGER trg_orders_set_updated_at
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 9. ORDER ITEMS (Immutable Historical Snapshots)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  product_variant_id uuid REFERENCES public.product_variants(id) ON DELETE SET NULL,

  -- Historical snapshots preserved even if catalog prices/names change later
  product_name_snapshot text NOT NULL,
  variant_label_snapshot text NOT NULL,
  weight_grams_snapshot integer NOT NULL CHECK (weight_grams_snapshot > 0),
  unit_price_paise_snapshot integer NOT NULL CHECK (unit_price_paise_snapshot >= 0),

  quantity integer NOT NULL CHECK (quantity > 0),
  line_total_paise integer GENERATED ALWAYS AS (unit_price_paise_snapshot * quantity) STORED,
  item_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT order_items_product_name_not_blank CHECK (btrim(product_name_snapshot) <> ''),
  CONSTRAINT order_items_variant_label_not_blank CHECK (btrim(variant_label_snapshot) <> '')
);

CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON public.order_items (order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_product_id ON public.order_items (product_id) WHERE product_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_order_items_product_variant_id ON public.order_items (product_variant_id) WHERE product_variant_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_order_items_set_updated_at ON public.order_items;
CREATE TRIGGER trg_order_items_set_updated_at
  BEFORE UPDATE ON public.order_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 10. PAYMENTS (Server-Verified Online Gateways + Audited Offline Payments)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  amount_paise integer NOT NULL CHECK (amount_paise > 0),
  currency text NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  method text NOT NULL CHECK (
    method IN ('upi', 'card', 'netbanking', 'cash_on_delivery', 'cash_in_store', 'bank_transfer')
  ),
  provider text,
  provider_order_id text,
  provider_payment_id text,
  status text NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'authorized', 'captured', 'failed', 'refunded', 'partially_refunded')
  ),
  verification_source text NOT NULL DEFAULT 'pending' CHECK (
    verification_source IN ('pending', 'gateway_webhook', 'server_verification', 'admin_manual')
  ),
  signature_verified boolean NOT NULL DEFAULT false,
  verified_at timestamptz,
  verified_by_admin_id uuid REFERENCES public.admin_profiles(id) ON DELETE SET NULL,
  paid_at timestamptz,
  refunded_amount_paise integer NOT NULL DEFAULT 0 CHECK (
    refunded_amount_paise >= 0 AND refunded_amount_paise <= amount_paise
  ),
  failure_reason text,
  -- Store only non-secret summary fields; never store raw webhook secrets or card tokens
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  -- Online gateway captures/authorizations MUST be server-verified (never client-asserted)
  CONSTRAINT payments_online_capture_requires_server_verification CHECK (
    method IN ('cash_on_delivery', 'cash_in_store', 'bank_transfer')
    OR status IN ('pending', 'failed')
    OR (
      verification_source IN ('gateway_webhook', 'server_verification')
      AND signature_verified = true
      AND provider IS NOT NULL
      AND btrim(provider) <> ''
      AND provider_payment_id IS NOT NULL
      AND btrim(provider_payment_id) <> ''
      AND verified_at IS NOT NULL
    )
  ),
  -- Refunded amounts must be > 0 when status reflects a refund
  CONSTRAINT payments_refund_amount_consistency CHECK (
    (status = 'refunded' AND refunded_amount_paise = amount_paise)
    OR (status = 'partially_refunded' AND refunded_amount_paise > 0 AND refunded_amount_paise < amount_paise)
    OR (status NOT IN ('refunded', 'partially_refunded') AND refunded_amount_paise = 0)
  )
);

CREATE INDEX IF NOT EXISTS idx_payments_order_id ON public.payments (order_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_status ON public.payments (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_verified_by_admin ON public.payments (verified_by_admin_id) WHERE verified_by_admin_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_provider_payment_id_unique
  ON public.payments (provider, provider_payment_id)
  WHERE provider_payment_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_payments_set_updated_at ON public.payments;
CREATE TRIGGER trg_payments_set_updated_at
  BEFORE UPDATE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 11. ORDER EVENTS (Append-Only Audit Log)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.order_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  event_type text NOT NULL CHECK (
    event_type IN ('created', 'status_changed', 'payment_updated', 'note_added', 'cancelled', 'refunded')
  ),
  from_status text,
  to_status text,
  actor_type text NOT NULL DEFAULT 'system' CHECK (
    actor_type IN ('system', 'customer', 'admin', 'payment_gateway')
  ),
  actor_admin_id uuid REFERENCES public.admin_profiles(id) ON DELETE SET NULL,
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  is_customer_visible boolean NOT NULL DEFAULT true,
  description text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_order_events_order_created
  ON public.order_events (order_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_order_events_actor_admin
  ON public.order_events (actor_admin_id)
  WHERE actor_admin_id IS NOT NULL;

-- ============================================================================
-- 12. STORE SETTINGS (Singleton Storefront Configuration)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.store_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  singleton_key boolean NOT NULL DEFAULT true UNIQUE CHECK (singleton_key = true),
  store_name text NOT NULL DEFAULT 'Veeralakshmi Sweet Stall',
  tagline text NOT NULL DEFAULT '45 Years of Sweet Tradition',
  contact_phone text,
  whatsapp_number text,
  contact_email text,
  address_text text,
  opening_hours_text text,
  google_maps_embed_url text,
  google_maps_directions_url text,
  instagram_url text,
  facebook_url text,
  is_accepting_orders boolean NOT NULL DEFAULT true,
  min_order_paise integer NOT NULL DEFAULT 0 CHECK (min_order_paise >= 0),
  default_delivery_fee_paise integer NOT NULL DEFAULT 0 CHECK (default_delivery_fee_paise >= 0),
  currency text NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  updated_by uuid REFERENCES public.admin_profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT store_settings_name_not_blank CHECK (btrim(store_name) <> '')
);

DROP TRIGGER IF EXISTS trg_store_settings_set_updated_at ON public.store_settings;
CREATE TRIGGER trg_store_settings_set_updated_at
  BEFORE UPDATE ON public.store_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- ROLE-BASED ACCESS HELPER FUNCTIONS (Non-Recursive SECURITY DEFINER)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.current_admin_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT ap.role
  FROM public.admin_profiles ap
  WHERE auth.uid() IS NOT NULL
    AND ap.auth_user_id = auth.uid()
    AND ap.is_active = true
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.current_admin_profile_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT ap.id
  FROM public.admin_profiles ap
  WHERE auth.uid() IS NOT NULL
    AND ap.auth_user_id = auth.uid()
    AND ap.is_active = true
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_active_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.current_admin_role() IN ('owner', 'manager', 'staff');
$$;

CREATE OR REPLACE FUNCTION public.is_manager_or_owner()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.current_admin_role() IN ('owner', 'manager');
$$;

CREATE OR REPLACE FUNCTION public.is_owner_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.current_admin_role() = 'owner';
$$;

REVOKE ALL ON FUNCTION public.current_admin_role() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.current_admin_profile_id() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_active_admin() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_manager_or_owner() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_owner_admin() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.current_admin_role() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.current_admin_profile_id() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_active_admin() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_manager_or_owner() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_owner_admin() TO authenticated, service_role;

-- ============================================================================
-- INTEGRITY, IMMUTABILITY, PAYMENT SYNC & AUDIT TRIGGERS
-- ============================================================================

-- 1. Auto-stamp store_settings.updated_by from the authenticated admin profile
CREATE OR REPLACE FUNCTION public.stamp_store_settings_updated_by()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_admin_id uuid;
BEGIN
  v_admin_id := public.current_admin_profile_id();
  IF v_admin_id IS NOT NULL THEN
    NEW.updated_by := v_admin_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_store_settings_updated_by ON public.store_settings;
CREATE TRIGGER trg_store_settings_updated_by
  BEFORE INSERT OR UPDATE ON public.store_settings
  FOR EACH ROW EXECUTE FUNCTION public.stamp_store_settings_updated_by();

-- 2. Protect customer immutable columns on client updates
CREATE OR REPLACE FUNCTION public.guard_customer_immutable_fields()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.id <> OLD.id THEN
    RAISE EXCEPTION 'Cannot change customer primary key id';
  END IF;
  IF NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION 'Cannot modify customer created_at timestamp';
  END IF;
  -- Non-admins cannot detach or reassign auth_user_id
  IF NEW.auth_user_id IS DISTINCT FROM OLD.auth_user_id
     AND COALESCE(current_setting('request.jwt.claim.role', true), '') <> 'service_role'
     AND current_user NOT IN ('postgres', 'supabase_admin')
     AND NOT public.is_manager_or_owner() THEN
    RAISE EXCEPTION 'Unauthorized modification of customer auth_user_id';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_customers_guard_immutable ON public.customers;
CREATE TRIGGER trg_customers_guard_immutable
  BEFORE UPDATE ON public.customers
  FOR EACH ROW EXECUTE FUNCTION public.guard_customer_immutable_fields();

-- 3. Protect order_items snapshots and lock items once an order progresses
CREATE OR REPLACE FUNCTION public.guard_order_items_immutability()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order_status text;
  v_payment_status text;
  v_order_id uuid;
BEGIN
  v_order_id := COALESCE(NEW.order_id, OLD.order_id);

  SELECT o.status, o.payment_status
  INTO v_order_status, v_payment_status
  FROM public.orders o
  WHERE o.id = v_order_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Parent order % does not exist', v_order_id;
  END IF;

  -- Lock line items once order is beyond initial pending state or already paid
  IF v_order_status <> 'pending' OR v_payment_status IN ('paid', 'partially_paid', 'refunded') THEN
    RAISE EXCEPTION 'Order items are locked once order status is "%" or payment status is "%"',
      v_order_status, v_payment_status;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.order_id <> OLD.order_id THEN
      RAISE EXCEPTION 'Cannot move an order_item to a different order';
    END IF;
    IF NEW.product_name_snapshot <> OLD.product_name_snapshot
       OR NEW.variant_label_snapshot <> OLD.variant_label_snapshot
       OR NEW.weight_grams_snapshot <> OLD.weight_grams_snapshot
       OR NEW.unit_price_paise_snapshot <> OLD.unit_price_paise_snapshot THEN
      RAISE EXCEPTION 'Historical product, variant, and price snapshots in order_items are immutable';
    END IF;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_order_items_guard_immutability ON public.order_items;
CREATE TRIGGER trg_order_items_guard_immutability
  BEFORE INSERT OR UPDATE OR DELETE ON public.order_items
  FOR EACH ROW EXECUTE FUNCTION public.guard_order_items_immutability();

-- 4. Keep orders.subtotal_paise and orders.total_paise mathematically synced with order_items
CREATE OR REPLACE FUNCTION public.recalculate_order_totals()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order_id uuid;
  v_subtotal integer;
BEGIN
  v_order_id := COALESCE(NEW.order_id, OLD.order_id);

  SELECT COALESCE(SUM(oi.line_total_paise), 0)::integer
  INTO v_subtotal
  FROM public.order_items oi
  WHERE oi.order_id = v_order_id;

  PERFORM set_config('app.internal_total_recalc', 'on', true);

  UPDATE public.orders o
  SET
    subtotal_paise = v_subtotal,
    discount_paise = LEAST(o.discount_paise, v_subtotal),
    total_paise = v_subtotal - LEAST(o.discount_paise, v_subtotal) + o.delivery_fee_paise + o.tax_paise
  WHERE o.id = v_order_id;

  PERFORM set_config('app.internal_total_recalc', 'off', true);

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_order_items_recalc_totals ON public.order_items;
CREATE TRIGGER trg_order_items_recalc_totals
  AFTER INSERT OR UPDATE OR DELETE ON public.order_items
  FOR EACH ROW EXECUTE FUNCTION public.recalculate_order_totals();

-- 5. Guard order immutability, status state machine, and payment_status authority
CREATE OR REPLACE FUNCTION public.guard_order_integrity()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_jwt_role text := COALESCE(current_setting('request.jwt.claim.role', true), '');
  v_is_internal_recalc boolean := current_setting('app.internal_total_recalc', true) = 'on';
  v_is_internal_pay_sync boolean := current_setting('app.internal_payment_sync', true) = 'on';
  v_is_internal_stock_sync boolean := current_setting('app.internal_stock_sync', true) = 'on';
  v_is_trusted_server boolean := (v_jwt_role = 'service_role' OR current_user IN ('postgres', 'supabase_admin'));
BEGIN
  -- Core identifiers and creation timestamps are permanently immutable
  IF NEW.id <> OLD.id OR NEW.order_number <> OLD.order_number OR NEW.placed_at <> OLD.placed_at OR NEW.created_at <> OLD.created_at OR NEW.currency <> OLD.currency THEN
    RAISE EXCEPTION 'Order identifiers, order_number, placed_at, and currency are immutable';
  END IF;

  -- Finalized (completed or cancelled) orders are immutable except for internal payment/stock sync or trusted server maintenance
  IF OLD.status IN ('completed', 'cancelled')
     AND NOT v_is_internal_pay_sync
     AND NOT v_is_internal_stock_sync
     AND NOT v_is_trusted_server THEN
    RAISE EXCEPTION 'Finalized (%) orders cannot be modified', OLD.status;
  END IF;

  -- payment_status can ONLY be updated via payment sync trigger or trusted server role
  IF NEW.payment_status IS DISTINCT FROM OLD.payment_status
     AND NOT v_is_internal_pay_sync
     AND NOT v_is_trusted_server THEN
    RAISE EXCEPTION 'orders.payment_status is derived from verified payments and cannot be modified directly';
  END IF;

  -- stock_reserved can ONLY be updated via stock reservation/release functions or trusted server role
  IF NEW.stock_reserved IS DISTINCT FROM OLD.stock_reserved
     AND NOT v_is_internal_stock_sync
     AND NOT v_is_trusted_server THEN
    RAISE EXCEPTION 'orders.stock_reserved is managed internally by stock reservation functions';
  END IF;

  -- Prevent tampering with monetary columns once paid, completed, or cancelled;
  -- only managers, owners, or trusted server roles may adjust discount/delivery/tax on pending orders.
  IF (
    NEW.subtotal_paise <> OLD.subtotal_paise
    OR NEW.discount_paise <> OLD.discount_paise
    OR NEW.delivery_fee_paise <> OLD.delivery_fee_paise
    OR NEW.tax_paise <> OLD.tax_paise
    OR NEW.total_paise <> OLD.total_paise
  ) AND NOT v_is_internal_recalc THEN
    IF OLD.status IN ('completed', 'cancelled') OR OLD.payment_status IN ('paid', 'partially_paid', 'refunded') THEN
      RAISE EXCEPTION 'Cannot alter order totals after payment or order finalization';
    END IF;
    IF NOT v_is_trusted_server AND NOT public.is_manager_or_owner() THEN
      RAISE EXCEPTION 'Only managers or owners may adjust order discounts, delivery fees, or taxes';
    END IF;
    -- Direct edits to subtotal_paise must come from order_items recalculation
    IF NEW.subtotal_paise <> OLD.subtotal_paise AND NOT v_is_trusted_server THEN
      RAISE EXCEPTION 'orders.subtotal_paise is managed automatically from order_items';
    END IF;
    -- Recompute total_paise cleanly if discount/delivery/tax changed while pending
    NEW.total_paise := NEW.subtotal_paise - NEW.discount_paise + NEW.delivery_fee_paise + NEW.tax_paise;
  END IF;

  -- Enforce strict order status transition state machine
  IF NEW.status <> OLD.status THEN
    IF OLD.status IN ('completed', 'cancelled') THEN
      RAISE EXCEPTION 'Cannot change status of a finalized (%) order', OLD.status;
    END IF;

    IF NOT (
      (OLD.status = 'pending'          AND NEW.status IN ('confirmed', 'cancelled')) OR
      (OLD.status = 'confirmed'        AND NEW.status IN ('preparing', 'cancelled')) OR
      (OLD.status = 'preparing'        AND NEW.status IN ('ready', 'cancelled')) OR
      (OLD.status = 'ready'            AND NEW.status IN ('out_for_delivery', 'completed', 'cancelled')) OR
      (OLD.status = 'out_for_delivery' AND NEW.status IN ('completed', 'cancelled'))
    ) THEN
      RAISE EXCEPTION 'Invalid order status transition from "%" to "%"', OLD.status, NEW.status;
    END IF;

    -- Auto-stamp milestone timestamps
    IF NEW.status = 'confirmed' AND NEW.confirmed_at IS NULL THEN
      NEW.confirmed_at := now();
    ELSIF NEW.status = 'completed' AND NEW.completed_at IS NULL THEN
      NEW.completed_at := now();
    ELSIF NEW.status = 'cancelled' AND NEW.cancelled_at IS NULL THEN
      NEW.cancelled_at := now();
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_orders_guard_integrity ON public.orders;
CREATE TRIGGER trg_orders_guard_integrity
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.guard_order_integrity();

-- 6. Automatically append immutable audit events when orders are created or change status
CREATE OR REPLACE FUNCTION public.log_order_lifecycle_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_admin_id uuid := public.current_admin_profile_id();
  v_actor_type text;
BEGIN
  v_actor_type := CASE
    WHEN v_admin_id IS NOT NULL THEN 'admin'
    WHEN auth.uid() IS NOT NULL THEN 'customer'
    ELSE 'system'
  END;

  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.order_events (
      order_id, event_type, to_status, actor_type, actor_admin_id, actor_user_id, is_customer_visible, description
    ) VALUES (
      NEW.id, 'created', NEW.status, v_actor_type, v_admin_id, auth.uid(), true,
      'Order ' || NEW.order_number || ' placed via ' || NEW.channel
    );
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      INSERT INTO public.order_events (
        order_id, event_type, from_status, to_status, actor_type, actor_admin_id, actor_user_id, is_customer_visible, description
      ) VALUES (
        NEW.id,
        CASE WHEN NEW.status = 'cancelled' THEN 'cancelled' ELSE 'status_changed' END,
        OLD.status,
        NEW.status,
        v_actor_type,
        v_admin_id,
        auth.uid(),
        true,
        CASE
          WHEN NEW.status = 'cancelled' AND NEW.cancellation_reason IS NOT NULL
            THEN 'Order cancelled: ' || NEW.cancellation_reason
          ELSE 'Order status changed from ' || OLD.status || ' to ' || NEW.status
        END
      );
    END IF;

    IF NEW.payment_status IS DISTINCT FROM OLD.payment_status THEN
      INSERT INTO public.order_events (
        order_id, event_type, from_status, to_status, actor_type, actor_admin_id, actor_user_id, is_customer_visible, description
      ) VALUES (
        NEW.id,
        CASE WHEN NEW.payment_status = 'refunded' THEN 'refunded' ELSE 'payment_updated' END,
        OLD.payment_status,
        NEW.payment_status,
        CASE
          WHEN current_setting('app.internal_payment_sync', true) = 'on' AND v_admin_id IS NULL THEN 'payment_gateway'
          ELSE v_actor_type
        END,
        v_admin_id,
        auth.uid(),
        true,
        'Payment status updated from ' || OLD.payment_status || ' to ' || NEW.payment_status
      );
    END IF;
  END IF;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_orders_log_lifecycle ON public.orders;
CREATE TRIGGER trg_orders_log_lifecycle
  AFTER INSERT OR UPDATE OF status, payment_status ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.log_order_lifecycle_event();

-- 7. Enforce append-only immutability on order_events
CREATE OR REPLACE FUNCTION public.prevent_order_event_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'order_events is an append-only audit log and cannot be modified or deleted';
END;
$$;

DROP TRIGGER IF EXISTS trg_order_events_immutable ON public.order_events;
CREATE TRIGGER trg_order_events_immutable
  BEFORE UPDATE OR DELETE ON public.order_events
  FOR EACH ROW EXECUTE FUNCTION public.prevent_order_event_mutation();

-- 8. Protect payment records from deletion & derive orders.payment_status automatically
CREATE OR REPLACE FUNCTION public.prevent_payment_delete()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'Payment records cannot be deleted; update status to failed or refunded instead';
END;
$$;

DROP TRIGGER IF EXISTS trg_payments_no_delete ON public.payments;
CREATE TRIGGER trg_payments_no_delete
  BEFORE DELETE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.prevent_payment_delete();

CREATE OR REPLACE FUNCTION public.stamp_manual_payment_admin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.id <> OLD.id OR NEW.order_id <> OLD.order_id OR NEW.currency <> OLD.currency THEN
      RAISE EXCEPTION 'Payment id, order_id, and currency are immutable';
    END IF;
    IF OLD.status IN ('captured', 'refunded', 'partially_refunded')
       AND (NEW.amount_paise <> OLD.amount_paise OR NEW.method <> OLD.method OR NEW.provider IS DISTINCT FROM OLD.provider) THEN
      RAISE EXCEPTION 'Cannot change amount, method, or provider on a captured or refunded payment';
    END IF;
  END IF;

  IF NEW.verification_source = 'admin_manual' THEN
    NEW.verified_by_admin_id := COALESCE(NEW.verified_by_admin_id, public.current_admin_profile_id());
    IF NEW.status = 'captured' THEN
      NEW.verified_at := COALESCE(NEW.verified_at, now());
      NEW.paid_at := COALESCE(NEW.paid_at, now());
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_payments_stamp_admin ON public.payments;
CREATE TRIGGER trg_payments_stamp_admin
  BEFORE INSERT OR UPDATE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.stamp_manual_payment_admin();

CREATE OR REPLACE FUNCTION public.sync_order_payment_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order_total integer;
  v_net_paid integer;
  v_total_refunded integer;
  v_has_pending boolean;
  v_has_failed boolean;
  v_new_payment_status text;
BEGIN
  SELECT o.total_paise INTO v_order_total
  FROM public.orders o
  WHERE o.id = NEW.order_id;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT
    COALESCE(SUM(CASE WHEN p.status IN ('captured', 'partially_refunded') THEN p.amount_paise - p.refunded_amount_paise ELSE 0 END), 0)::integer,
    COALESCE(SUM(p.refunded_amount_paise), 0)::integer,
    BOOL_OR(p.status IN ('pending', 'authorized')),
    BOOL_OR(p.status = 'failed')
  INTO v_net_paid, v_total_refunded, v_has_pending, v_has_failed
  FROM public.payments p
  WHERE p.order_id = NEW.order_id;

  IF v_net_paid >= v_order_total AND v_order_total > 0 THEN
    v_new_payment_status := 'paid';
  ELSIF v_net_paid > 0 AND v_net_paid < v_order_total THEN
    v_new_payment_status := 'partially_paid';
  ELSIF v_total_refunded > 0 AND v_net_paid = 0 THEN
    v_new_payment_status := 'refunded';
  ELSIF v_has_pending THEN
    v_new_payment_status := 'pending';
  ELSIF v_has_failed THEN
    v_new_payment_status := 'failed';
  ELSE
    v_new_payment_status := 'unpaid';
  END IF;

  PERFORM set_config('app.internal_payment_sync', 'on', true);

  UPDATE public.orders
  SET payment_status = v_new_payment_status
  WHERE id = NEW.order_id
    AND payment_status IS DISTINCT FROM v_new_payment_status;

  PERFORM set_config('app.internal_payment_sync', 'off', true);

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_payments_sync_order_status ON public.payments;
CREATE TRIGGER trg_payments_sync_order_status
  AFTER INSERT OR UPDATE OF status, amount_paise, refunded_amount_paise ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.sync_order_payment_status();

-- ============================================================================
-- CONCURRENCY-SAFE STOCK RESERVATION & RELEASE FUNCTIONS (Server-Only)
-- ============================================================================
-- Uses deterministic row locking (ORDER BY product_variant_id FOR UPDATE) to
-- prevent both overselling and AB-BA deadlocks under simultaneous checkouts.

CREATE OR REPLACE FUNCTION public.reserve_order_stock(p_order_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_item record;
  v_variant record;
BEGIN
  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order % not found', p_order_id;
  END IF;

  IF v_order.stock_reserved THEN
    RETURN;
  END IF;

  IF v_order.status = 'cancelled' THEN
    RAISE EXCEPTION 'Cannot reserve stock for a cancelled order';
  END IF;

  -- Aggregate quantities per variant and lock in deterministic UUID order
  FOR v_item IN
    SELECT
      oi.product_variant_id,
      SUM(oi.quantity)::integer AS total_qty
    FROM public.order_items oi
    WHERE oi.order_id = p_order_id
      AND oi.product_variant_id IS NOT NULL
    GROUP BY oi.product_variant_id
    ORDER BY oi.product_variant_id ASC
  LOOP
    SELECT
      pv.id,
      pv.label,
      pv.stock_quantity,
      pv.is_available,
      p.name AS product_name,
      p.is_active AS product_active,
      p.is_available AS product_available
    INTO v_variant
    FROM public.product_variants pv
    JOIN public.products p ON p.id = pv.product_id
    WHERE pv.id = v_item.product_variant_id
    FOR UPDATE OF pv;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Product variant % no longer exists', v_item.product_variant_id;
    END IF;

    IF NOT v_variant.product_active OR NOT v_variant.product_available OR NOT v_variant.is_available THEN
      RAISE EXCEPTION '% (%) is currently unavailable', v_variant.product_name, v_variant.label
        USING ERRCODE = 'P0001';
    END IF;

    -- Only decrement if stock_quantity tracking is enabled (non-NULL)
    IF v_variant.stock_quantity IS NOT NULL THEN
      IF v_variant.stock_quantity < v_item.total_qty THEN
        RAISE EXCEPTION 'Insufficient stock for % (%): requested %, available %',
          v_variant.product_name, v_variant.label, v_item.total_qty, v_variant.stock_quantity
          USING ERRCODE = 'P0001';
      END IF;

      UPDATE public.product_variants
      SET
        stock_quantity = stock_quantity - v_item.total_qty,
        is_available = CASE WHEN (stock_quantity - v_item.total_qty) = 0 THEN false ELSE is_available END
      WHERE id = v_variant.id;
    END IF;
  END LOOP;

  PERFORM set_config('app.internal_stock_sync', 'on', true);

  UPDATE public.orders
  SET stock_reserved = true
  WHERE id = p_order_id;

  PERFORM set_config('app.internal_stock_sync', 'off', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.release_order_stock(p_order_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_item record;
BEGIN
  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND OR NOT v_order.stock_reserved THEN
    RETURN;
  END IF;

  FOR v_item IN
    SELECT
      oi.product_variant_id,
      SUM(oi.quantity)::integer AS total_qty
    FROM public.order_items oi
    WHERE oi.order_id = p_order_id
      AND oi.product_variant_id IS NOT NULL
    GROUP BY oi.product_variant_id
    ORDER BY oi.product_variant_id ASC
  LOOP
    UPDATE public.product_variants
    SET
      stock_quantity = stock_quantity + v_item.total_qty,
      is_available = CASE WHEN stock_quantity = 0 AND v_item.total_qty > 0 THEN true ELSE is_available END
    WHERE id = v_item.product_variant_id
      AND stock_quantity IS NOT NULL;
  END LOOP;

  PERFORM set_config('app.internal_stock_sync', 'on', true);

  UPDATE public.orders
  SET stock_reserved = false
  WHERE id = p_order_id;

  PERFORM set_config('app.internal_stock_sync', 'off', true);
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_order_stock(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.release_order_stock(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reserve_order_stock(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_order_stock(uuid) TO service_role;

-- ============================================================================
-- SAFE INITIAL OWNER BOOTSTRAP & SINGLETON STORE SETTINGS SEED
-- ============================================================================
-- Run from Supabase Dashboard SQL Editor (postgres role) ONCE after creating
-- your first Supabase Auth user to register the initial store owner.
-- Refuses to run if any owner already exists.

CREATE OR REPLACE FUNCTION public.bootstrap_initial_owner(
  p_auth_user_id uuid,
  p_full_name text,
  p_phone text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_owner_exists boolean;
  v_profile_id uuid;
BEGIN
  IF p_auth_user_id IS NULL OR p_full_name IS NULL OR btrim(p_full_name) = '' THEN
    RAISE EXCEPTION 'p_auth_user_id and non-blank p_full_name are required';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('veeralakshmi_bootstrap_initial_owner'));

  SELECT EXISTS (
    SELECT 1 FROM public.admin_profiles WHERE role = 'owner'
  ) INTO v_owner_exists;

  IF v_owner_exists THEN
    RAISE EXCEPTION 'An owner admin_profile already exists; manage additional admins via owner permissions';
  END IF;

  INSERT INTO public.admin_profiles (auth_user_id, full_name, role, phone, is_active)
  VALUES (p_auth_user_id, btrim(p_full_name), 'owner', p_phone, true)
  RETURNING id INTO v_profile_id;

  RETURN v_profile_id;
END;
$$;

REVOKE ALL ON FUNCTION public.bootstrap_initial_owner(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bootstrap_initial_owner(uuid, text, text) TO service_role;

-- Ensure the singleton store_settings row exists with truthful brand defaults
-- and NULL contact fields ready for the store owner to populate.
INSERT INTO public.store_settings (singleton_key, store_name, tagline)
VALUES (true, 'Veeralakshmi Sweet Stall', '45 Years of Sweet Tradition')
ON CONFLICT (singleton_key) DO NOTHING;

-- ============================================================================
-- ENABLE & FORCE ROW LEVEL SECURITY ON ALL 12 TABLES
-- ============================================================================

ALTER TABLE public.categories       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_images   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_zones   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_profiles   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_events     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_settings   ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.categories       FORCE ROW LEVEL SECURITY;
ALTER TABLE public.products         FORCE ROW LEVEL SECURITY;
ALTER TABLE public.product_variants FORCE ROW LEVEL SECURITY;
ALTER TABLE public.product_images   FORCE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_zones   FORCE ROW LEVEL SECURITY;
ALTER TABLE public.customers        FORCE ROW LEVEL SECURITY;
ALTER TABLE public.admin_profiles   FORCE ROW LEVEL SECURITY;
ALTER TABLE public.orders           FORCE ROW LEVEL SECURITY;
ALTER TABLE public.order_items      FORCE ROW LEVEL SECURITY;
ALTER TABLE public.payments         FORCE ROW LEVEL SECURITY;
ALTER TABLE public.order_events     FORCE ROW LEVEL SECURITY;
ALTER TABLE public.store_settings   FORCE ROW LEVEL SECURITY;

-- ============================================================================
-- RLS POLICIES — CATALOG & STOREFRONT (Tiered by Role)
-- ============================================================================

-- categories
DROP POLICY IF EXISTS "Public can view active categories" ON public.categories;
DROP POLICY IF EXISTS "Admins can view all categories" ON public.categories;
DROP POLICY IF EXISTS "Managers and owners can insert categories" ON public.categories;
DROP POLICY IF EXISTS "Managers and owners can update categories" ON public.categories;
DROP POLICY IF EXISTS "Owners can delete categories" ON public.categories;

CREATE POLICY "Public can view active categories"
  ON public.categories FOR SELECT
  TO anon, authenticated
  USING (is_active = true);

CREATE POLICY "Admins can view all categories"
  ON public.categories FOR SELECT
  TO authenticated
  USING (public.is_active_admin());

CREATE POLICY "Managers and owners can insert categories"
  ON public.categories FOR INSERT
  TO authenticated
  WITH CHECK (public.is_manager_or_owner());

CREATE POLICY "Managers and owners can update categories"
  ON public.categories FOR UPDATE
  TO authenticated
  USING (public.is_manager_or_owner())
  WITH CHECK (public.is_manager_or_owner());

CREATE POLICY "Owners can delete categories"
  ON public.categories FOR DELETE
  TO authenticated
  USING (public.is_owner_admin());

-- products
DROP POLICY IF EXISTS "Public can view active products" ON public.products;
DROP POLICY IF EXISTS "Admins can view all products" ON public.products;
DROP POLICY IF EXISTS "Managers and owners can insert products" ON public.products;
DROP POLICY IF EXISTS "Managers and owners can update products" ON public.products;
DROP POLICY IF EXISTS "Owners can delete products" ON public.products;

CREATE POLICY "Public can view active products"
  ON public.products FOR SELECT
  TO anon, authenticated
  USING (is_active = true);

CREATE POLICY "Admins can view all products"
  ON public.products FOR SELECT
  TO authenticated
  USING (public.is_active_admin());

CREATE POLICY "Managers and owners can insert products"
  ON public.products FOR INSERT
  TO authenticated
  WITH CHECK (public.is_manager_or_owner());

CREATE POLICY "Managers and owners can update products"
  ON public.products FOR UPDATE
  TO authenticated
  USING (public.is_manager_or_owner())
  WITH CHECK (public.is_manager_or_owner());

CREATE POLICY "Owners can delete products"
  ON public.products FOR DELETE
  TO authenticated
  USING (public.is_owner_admin());

-- product_variants
DROP POLICY IF EXISTS "Public can view variants of active products" ON public.product_variants;
DROP POLICY IF EXISTS "Admins can view all product variants" ON public.product_variants;
DROP POLICY IF EXISTS "Managers and owners can insert product variants" ON public.product_variants;
DROP POLICY IF EXISTS "Managers and owners can update product variants" ON public.product_variants;
DROP POLICY IF EXISTS "Owners can delete product variants" ON public.product_variants;

CREATE POLICY "Public can view variants of active products"
  ON public.product_variants FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.products p
      WHERE p.id = product_variants.product_id
        AND p.is_active = true
    )
  );

CREATE POLICY "Admins can view all product variants"
  ON public.product_variants FOR SELECT
  TO authenticated
  USING (public.is_active_admin());

CREATE POLICY "Managers and owners can insert product variants"
  ON public.product_variants FOR INSERT
  TO authenticated
  WITH CHECK (public.is_manager_or_owner());

CREATE POLICY "Managers and owners can update product variants"
  ON public.product_variants FOR UPDATE
  TO authenticated
  USING (public.is_manager_or_owner())
  WITH CHECK (public.is_manager_or_owner());

CREATE POLICY "Owners can delete product variants"
  ON public.product_variants FOR DELETE
  TO authenticated
  USING (public.is_owner_admin());

-- product_images
DROP POLICY IF EXISTS "Public can view images of active products" ON public.product_images;
DROP POLICY IF EXISTS "Admins can view all product images" ON public.product_images;
DROP POLICY IF EXISTS "Managers and owners can insert product images" ON public.product_images;
DROP POLICY IF EXISTS "Managers and owners can update product images" ON public.product_images;
DROP POLICY IF EXISTS "Managers and owners can delete product images" ON public.product_images;

CREATE POLICY "Public can view images of active products"
  ON public.product_images FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.products p
      WHERE p.id = product_images.product_id
        AND p.is_active = true
    )
  );

CREATE POLICY "Admins can view all product images"
  ON public.product_images FOR SELECT
  TO authenticated
  USING (public.is_active_admin());

CREATE POLICY "Managers and owners can insert product images"
  ON public.product_images FOR INSERT
  TO authenticated
  WITH CHECK (public.is_manager_or_owner());

CREATE POLICY "Managers and owners can update product images"
  ON public.product_images FOR UPDATE
  TO authenticated
  USING (public.is_manager_or_owner())
  WITH CHECK (public.is_manager_or_owner());

CREATE POLICY "Managers and owners can delete product images"
  ON public.product_images FOR DELETE
  TO authenticated
  USING (public.is_manager_or_owner());

-- delivery_zones
DROP POLICY IF EXISTS "Public can view active delivery zones" ON public.delivery_zones;
DROP POLICY IF EXISTS "Admins can view all delivery zones" ON public.delivery_zones;
DROP POLICY IF EXISTS "Managers and owners can insert delivery zones" ON public.delivery_zones;
DROP POLICY IF EXISTS "Managers and owners can update delivery zones" ON public.delivery_zones;
DROP POLICY IF EXISTS "Owners can delete delivery zones" ON public.delivery_zones;

CREATE POLICY "Public can view active delivery zones"
  ON public.delivery_zones FOR SELECT
  TO anon, authenticated
  USING (is_active = true);

CREATE POLICY "Admins can view all delivery zones"
  ON public.delivery_zones FOR SELECT
  TO authenticated
  USING (public.is_active_admin());

CREATE POLICY "Managers and owners can insert delivery zones"
  ON public.delivery_zones FOR INSERT
  TO authenticated
  WITH CHECK (public.is_manager_or_owner());

CREATE POLICY "Managers and owners can update delivery zones"
  ON public.delivery_zones FOR UPDATE
  TO authenticated
  USING (public.is_manager_or_owner())
  WITH CHECK (public.is_manager_or_owner());

CREATE POLICY "Owners can delete delivery zones"
  ON public.delivery_zones FOR DELETE
  TO authenticated
  USING (public.is_owner_admin());

-- store_settings (singleton row; no client DELETE allowed)
DROP POLICY IF EXISTS "Public can view store settings" ON public.store_settings;
DROP POLICY IF EXISTS "Managers and owners can update store settings" ON public.store_settings;
DROP POLICY IF EXISTS "Owners can insert store settings" ON public.store_settings;

CREATE POLICY "Public can view store settings"
  ON public.store_settings FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "Owners can insert store settings"
  ON public.store_settings FOR INSERT
  TO authenticated
  WITH CHECK (public.is_owner_admin());

CREATE POLICY "Managers and owners can update store settings"
  ON public.store_settings FOR UPDATE
  TO authenticated
  USING (public.is_manager_or_owner())
  WITH CHECK (public.is_manager_or_owner());

-- ============================================================================
-- RLS POLICIES — CUSTOMERS, ORDERS, ITEMS, PAYMENTS & EVENTS
-- ============================================================================

-- customers
DROP POLICY IF EXISTS "Customers can view own profile" ON public.customers;
DROP POLICY IF EXISTS "Customers can create own profile" ON public.customers;
DROP POLICY IF EXISTS "Customers can update own profile" ON public.customers;
DROP POLICY IF EXISTS "Admins can view customers" ON public.customers;
DROP POLICY IF EXISTS "Admins can insert customers" ON public.customers;
DROP POLICY IF EXISTS "Admins can update customers" ON public.customers;
DROP POLICY IF EXISTS "Owners can delete customers" ON public.customers;

CREATE POLICY "Customers can view own profile"
  ON public.customers FOR SELECT
  TO authenticated
  USING (auth_user_id = auth.uid());

CREATE POLICY "Customers can create own profile"
  ON public.customers FOR INSERT
  TO authenticated
  WITH CHECK (auth_user_id = auth.uid());

CREATE POLICY "Customers can update own profile"
  ON public.customers FOR UPDATE
  TO authenticated
  USING (auth_user_id = auth.uid())
  WITH CHECK (auth_user_id = auth.uid());

CREATE POLICY "Admins can view customers"
  ON public.customers FOR SELECT
  TO authenticated
  USING (public.is_active_admin());

CREATE POLICY "Admins can insert customers"
  ON public.customers FOR INSERT
  TO authenticated
  WITH CHECK (public.is_active_admin());

CREATE POLICY "Admins can update customers"
  ON public.customers FOR UPDATE
  TO authenticated
  USING (public.is_active_admin())
  WITH CHECK (public.is_active_admin());

CREATE POLICY "Owners can delete customers"
  ON public.customers FOR DELETE
  TO authenticated
  USING (public.is_owner_admin());

-- orders (no direct customer INSERT/UPDATE; no client DELETE for any role)
DROP POLICY IF EXISTS "Customers can view own orders" ON public.orders;
DROP POLICY IF EXISTS "Admins can view all orders" ON public.orders;
DROP POLICY IF EXISTS "Admins can create manual orders" ON public.orders;
DROP POLICY IF EXISTS "Admins can update orders" ON public.orders;

CREATE POLICY "Customers can view own orders"
  ON public.orders FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.customers c
      WHERE c.id = orders.customer_id
        AND c.auth_user_id = auth.uid()
    )
  );

CREATE POLICY "Admins can view all orders"
  ON public.orders FOR SELECT
  TO authenticated
  USING (public.is_active_admin());

-- Staff/managers/owners can enter phone, WhatsApp, or in-store orders;
-- web storefront checkout orders are created server-side via Edge Function.
CREATE POLICY "Admins can create manual orders"
  ON public.orders FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_active_admin()
    AND channel IN ('whatsapp', 'phone', 'in_store')
    AND status = 'pending'
    AND payment_status = 'unpaid'
    AND stock_reserved = false
    AND subtotal_paise = 0
    AND discount_paise = 0
  );

CREATE POLICY "Admins can update orders"
  ON public.orders FOR UPDATE
  TO authenticated
  USING (public.is_active_admin())
  WITH CHECK (public.is_active_admin());

-- order_items (protected further by trg_order_items_guard_immutability)
DROP POLICY IF EXISTS "Customers can view own order items" ON public.order_items;
DROP POLICY IF EXISTS "Admins can view all order items" ON public.order_items;
DROP POLICY IF EXISTS "Admins can insert order items for pending manual orders" ON public.order_items;
DROP POLICY IF EXISTS "Managers and owners can update pending order items" ON public.order_items;
DROP POLICY IF EXISTS "Managers and owners can delete pending order items" ON public.order_items;

CREATE POLICY "Customers can view own order items"
  ON public.order_items FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.orders o
      JOIN public.customers c ON c.id = o.customer_id
      WHERE o.id = order_items.order_id
        AND c.auth_user_id = auth.uid()
    )
  );

CREATE POLICY "Admins can view all order items"
  ON public.order_items FOR SELECT
  TO authenticated
  USING (public.is_active_admin());

CREATE POLICY "Admins can insert order items for pending manual orders"
  ON public.order_items FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_active_admin()
    AND EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_items.order_id
        AND o.status = 'pending'
        AND o.channel IN ('whatsapp', 'phone', 'in_store')
    )
  );

CREATE POLICY "Managers and owners can update pending order items"
  ON public.order_items FOR UPDATE
  TO authenticated
  USING (public.is_manager_or_owner())
  WITH CHECK (public.is_manager_or_owner());

CREATE POLICY "Managers and owners can delete pending order items"
  ON public.order_items FOR DELETE
  TO authenticated
  USING (public.is_manager_or_owner());

-- payments (online gateway payments can ONLY be written server-side via service_role)
DROP POLICY IF EXISTS "Customers can view own order payments" ON public.payments;
DROP POLICY IF EXISTS "Admins can view all payments" ON public.payments;
DROP POLICY IF EXISTS "Managers and owners can record manual offline payments" ON public.payments;
DROP POLICY IF EXISTS "Managers and owners can update manual offline payments" ON public.payments;

CREATE POLICY "Customers can view own order payments"
  ON public.payments FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.orders o
      JOIN public.customers c ON c.id = o.customer_id
      WHERE o.id = payments.order_id
        AND c.auth_user_id = auth.uid()
    )
  );

CREATE POLICY "Admins can view all payments"
  ON public.payments FOR SELECT
  TO authenticated
  USING (public.is_active_admin());

CREATE POLICY "Managers and owners can record manual offline payments"
  ON public.payments FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_manager_or_owner()
    AND method IN ('cash_on_delivery', 'cash_in_store', 'bank_transfer')
    AND verification_source = 'admin_manual'
    AND (provider IS NULL OR provider = 'manual')
  );

CREATE POLICY "Managers and owners can update manual offline payments"
  ON public.payments FOR UPDATE
  TO authenticated
  USING (
    public.is_manager_or_owner()
    AND method IN ('cash_on_delivery', 'cash_in_store', 'bank_transfer')
    AND verification_source = 'admin_manual'
    AND (provider IS NULL OR provider = 'manual')
  )
  WITH CHECK (
    public.is_manager_or_owner()
    AND method IN ('cash_on_delivery', 'cash_in_store', 'bank_transfer')
    AND verification_source = 'admin_manual'
    AND (provider IS NULL OR provider = 'manual')
  );

-- order_events (append-only; customers see only is_customer_visible = true)
DROP POLICY IF EXISTS "Customers can view visible events for own orders" ON public.order_events;
DROP POLICY IF EXISTS "Admins can view all order events" ON public.order_events;
DROP POLICY IF EXISTS "Admins can append order events" ON public.order_events;

CREATE POLICY "Customers can view visible events for own orders"
  ON public.order_events FOR SELECT
  TO authenticated
  USING (
    is_customer_visible = true
    AND EXISTS (
      SELECT 1
      FROM public.orders o
      JOIN public.customers c ON c.id = o.customer_id
      WHERE o.id = order_events.order_id
        AND c.auth_user_id = auth.uid()
    )
  );

CREATE POLICY "Admins can view all order events"
  ON public.order_events FOR SELECT
  TO authenticated
  USING (public.is_active_admin());

CREATE POLICY "Admins can append order events"
  ON public.order_events FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_active_admin()
    AND actor_type = 'admin'
    AND event_type = 'note_added'
    AND (actor_admin_id IS NULL OR actor_admin_id = public.current_admin_profile_id())
    AND (actor_user_id IS NULL OR actor_user_id = auth.uid())
  );

-- ============================================================================
-- RLS POLICIES — ADMIN PROFILES
-- ============================================================================

DROP POLICY IF EXISTS "Admins can view own admin profile" ON public.admin_profiles;
DROP POLICY IF EXISTS "Owners can manage all admin profiles" ON public.admin_profiles;

CREATE POLICY "Admins can view own admin profile"
  ON public.admin_profiles FOR SELECT
  TO authenticated
  USING (auth_user_id = auth.uid());

CREATE POLICY "Owners can manage all admin profiles"
  ON public.admin_profiles FOR ALL
  TO authenticated
  USING (public.is_owner_admin())
  WITH CHECK (public.is_owner_admin());

COMMIT;
