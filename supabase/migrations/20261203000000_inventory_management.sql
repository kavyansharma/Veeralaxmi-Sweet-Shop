-- ============================================================================
-- Veeralakshmi Sweet Stall — Weight-Based Inventory Management System
-- ============================================================================
-- Migration: 20261203000000_inventory_management.sql
-- Target:    Supabase (PostgreSQL 15+)
--
-- IMPORTANT:
--   - Additive, idempotent, non-destructive migration.
--   - Preserves all existing tables, product prices, delivery quotes, manual
--     delivery addresses, payment flow, and existing RLS policies.
--   - Stores all product stock weights in integer grams (1000 g = 1 kg) to
--     eliminate floating-point drift and align directly with
--     product_variants.weight_grams and order_items.weight_grams_snapshot.
--
-- Architecture Summary:
--   1. Adds product-level weight inventory columns on public.products:
--        - inventory_tracked boolean NOT NULL DEFAULT false
--        - physical_stock_grams integer NOT NULL DEFAULT 0 (>= 0)
--        - allocated_stock_grams integer NOT NULL DEFAULT 0 (>= 0, <= physical)
--        - low_stock_threshold_grams integer NOT NULL DEFAULT 2000 (>= 0)
--        - available_stock_grams integer GENERATED ALWAYS AS
--            (GREATEST(physical_stock_grams - allocated_stock_grams, 0)) STORED
--   2. Adds order-level inventory lifecycle tracking on public.orders:
--        - inventory_status ('none' | 'allocated' | 'deducted' | 'released')
--        - inventory_deducted_at timestamptz
--        - inventory_released_at timestamptz
--      Protected inside guard_order_integrity() against direct client tampering.
--   3. Creates append-only public.inventory_movements audit ledger with:
--        - FORCE ROW LEVEL SECURITY (admin read-only; writes strictly via
--          SECURITY DEFINER RPCs/triggers).
--        - Partial UNIQUE indexes preventing duplicate order deductions or
--          duplicate cancellation releases for the same (order_id, product_id).
--        - Immutability trigger blocking UPDATE/DELETE on audit rows.
--   4. Atomic, concurrency-safe (ORDER BY product_id ASC FOR UPDATE) functions:
--        - sync_product_availability_from_inventory(p_product_id)
--        - allocate_order_inventory(p_order_id)       -- on order placement
--        - deduct_order_inventory_on_complete(p_id)   -- once on Completed
--        - release_order_inventory_on_cancel(p_id)    -- on Cancel pre-complete
--        - trg_orders_sync_inventory_on_status_change -- automatic status hook
--        - Updated place_customer_order (24-arg) calling allocate_order_inventory
--   5. RBAC-gated admin RPCs (owner/manager for stock writes; active admin for
--      idempotent order status updates):
--        - admin_add_product_stock(p_product_id, p_added_grams, p_note)
--        - admin_adjust_product_stock(p_product_id, p_new_physical_grams, p_reason)
--        - admin_update_low_stock_threshold(p_product_id, p_threshold_grams, p_enable_tracking)
--        - admin_update_order_status(p_order_id, p_next_status, p_cancellation_reason)
-- ============================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

-- ============================================================================
-- 1. PRODUCT-LEVEL WEIGHT INVENTORY COLUMNS ON public.products
-- ============================================================================

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS inventory_tracked boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS physical_stock_grams integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS allocated_stock_grams integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS low_stock_threshold_grams integer NOT NULL DEFAULT 2000;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'products'
      AND column_name = 'available_stock_grams'
  ) THEN
    ALTER TABLE public.products
      ADD COLUMN available_stock_grams integer
      GENERATED ALWAYS AS (GREATEST(physical_stock_grams - allocated_stock_grams, 0)) STORED;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'products_physical_stock_non_negative'
      AND conrelid = 'public.products'::regclass
  ) THEN
    ALTER TABLE public.products
      ADD CONSTRAINT products_physical_stock_non_negative
      CHECK (physical_stock_grams >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'products_allocated_stock_non_negative'
      AND conrelid = 'public.products'::regclass
  ) THEN
    ALTER TABLE public.products
      ADD CONSTRAINT products_allocated_stock_non_negative
      CHECK (allocated_stock_grams >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'products_low_stock_threshold_non_negative'
      AND conrelid = 'public.products'::regclass
  ) THEN
    ALTER TABLE public.products
      ADD CONSTRAINT products_low_stock_threshold_non_negative
      CHECK (low_stock_threshold_grams >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'products_allocated_not_exceed_physical'
      AND conrelid = 'public.products'::regclass
  ) THEN
    ALTER TABLE public.products
      ADD CONSTRAINT products_allocated_not_exceed_physical
      CHECK (allocated_stock_grams <= physical_stock_grams);
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_products_inventory_status
  ON public.products (is_active, inventory_tracked, available_stock_grams);

-- ============================================================================
-- 2. ORDER-LEVEL INVENTORY LIFECYCLE COLUMNS ON public.orders
-- ============================================================================

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS inventory_status text NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS inventory_deducted_at timestamptz,
  ADD COLUMN IF NOT EXISTS inventory_released_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'orders_inventory_status_check'
      AND conrelid = 'public.orders'::regclass
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_inventory_status_check
      CHECK (inventory_status IN ('none', 'allocated', 'deducted', 'released'));
  END IF;
END;
$$;

-- ============================================================================
-- 3. APPEND-ONLY INVENTORY MOVEMENTS AUDIT TABLE
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.inventory_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  order_number_snapshot text,
  product_name_snapshot text NOT NULL,
  movement_type text NOT NULL CHECK (
    movement_type IN (
      'stock_added',
      'order_allocated',
      'order_deducted',
      'manual_adjustment',
      'order_cancelled_release'
    )
  ),
  -- Signed weight delta in grams (positive for additions/releases, negative for deductions/allocations)
  quantity_grams integer NOT NULL CHECK (quantity_grams <> 0),
  physical_before_grams integer NOT NULL CHECK (physical_before_grams >= 0),
  physical_after_grams integer NOT NULL CHECK (physical_after_grams >= 0),
  allocated_before_grams integer NOT NULL CHECK (allocated_before_grams >= 0),
  allocated_after_grams integer NOT NULL CHECK (allocated_after_grams >= 0),
  available_after_grams integer GENERATED ALWAYS AS (
    GREATEST(physical_after_grams - allocated_after_grams, 0)
  ) STORED,
  actor_type text NOT NULL DEFAULT 'admin' CHECK (actor_type IN ('system', 'customer', 'admin')),
  actor_admin_id uuid REFERENCES public.admin_profiles(id) ON DELETE SET NULL,
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT inventory_movements_product_name_not_blank CHECK (btrim(product_name_snapshot) <> '')
);

CREATE INDEX IF NOT EXISTS idx_inventory_movements_created
  ON public.inventory_movements (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_inventory_movements_product_created
  ON public.inventory_movements (product_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_inventory_movements_order_id
  ON public.inventory_movements (order_id)
  WHERE order_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_inventory_movements_type_created
  ON public.inventory_movements (movement_type, created_at DESC);

-- Database-level idempotency guarantees: an order can NEVER deduct or release
-- inventory twice for the same product, even under retries or concurrent calls.
CREATE UNIQUE INDEX IF NOT EXISTS idx_inventory_movements_order_deducted_unique
  ON public.inventory_movements (order_id, product_id)
  WHERE movement_type = 'order_deducted' AND order_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_inventory_movements_order_released_unique
  ON public.inventory_movements (order_id, product_id)
  WHERE movement_type = 'order_cancelled_release' AND order_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_inventory_movements_order_allocated_unique
  ON public.inventory_movements (order_id, product_id)
  WHERE movement_type = 'order_allocated' AND order_id IS NOT NULL;

-- Append-only immutability trigger on inventory_movements
CREATE OR REPLACE FUNCTION public.prevent_inventory_movement_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'inventory_movements is an append-only audit log and cannot be modified or deleted';
END;
$$;

DROP TRIGGER IF EXISTS trg_inventory_movements_immutable ON public.inventory_movements;
CREATE TRIGGER trg_inventory_movements_immutable
  BEFORE UPDATE OR DELETE ON public.inventory_movements
  FOR EACH ROW EXECUTE FUNCTION public.prevent_inventory_movement_mutation();

-- RLS + least-privilege grants on inventory_movements
ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_movements FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can view inventory movements" ON public.inventory_movements;
CREATE POLICY "Admins can view inventory movements"
  ON public.inventory_movements FOR SELECT
  TO authenticated
  USING (public.is_active_admin());

REVOKE ALL ON TABLE public.inventory_movements FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.inventory_movements TO authenticated;
GRANT ALL ON TABLE public.inventory_movements TO service_role;

-- ============================================================================
-- 4. EXTEND guard_order_integrity() TO PROTECT INVENTORY COLUMNS
-- ============================================================================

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

  -- stock_reserved and inventory_status columns can ONLY be updated via internal stock functions or trusted server role
  IF (
    NEW.stock_reserved IS DISTINCT FROM OLD.stock_reserved
    OR NEW.inventory_status IS DISTINCT FROM OLD.inventory_status
    OR NEW.inventory_deducted_at IS DISTINCT FROM OLD.inventory_deducted_at
    OR NEW.inventory_released_at IS DISTINCT FROM OLD.inventory_released_at
  )
     AND NOT v_is_internal_stock_sync
     AND NOT v_is_trusted_server THEN
    RAISE EXCEPTION 'Order inventory status fields are managed internally by atomic inventory functions';
  END IF;

  -- Prevent tampering with monetary columns once paid, completed, or cancelled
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
    IF NEW.subtotal_paise <> OLD.subtotal_paise AND NOT v_is_trusted_server THEN
      RAISE EXCEPTION 'orders.subtotal_paise is managed automatically from order_items';
    END IF;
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

-- ============================================================================
-- 5. ATOMIC PRODUCT AVAILABILITY & ORDER INVENTORY LIFECYCLE FUNCTIONS
-- ============================================================================

-- Helper: synchronize products.is_available from tracked available stock
CREATE OR REPLACE FUNCTION public.sync_product_availability_from_inventory(p_product_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_prod record;
  v_min_pack_grams integer;
  v_available_grams integer;
  v_should_be_available boolean;
BEGIN
  SELECT
    p.id,
    p.inventory_tracked,
    p.physical_stock_grams,
    p.allocated_stock_grams,
    p.is_available
  INTO v_prod
  FROM public.products p
  WHERE p.id = p_product_id;

  IF NOT FOUND OR NOT v_prod.inventory_tracked THEN
    RETURN COALESCE(v_prod.is_available, false);
  END IF;

  SELECT COALESCE(MIN(pv.weight_grams), 1)::integer
  INTO v_min_pack_grams
  FROM public.product_variants pv
  WHERE pv.product_id = p_product_id
    AND pv.is_available = true;

  v_available_grams := GREATEST(v_prod.physical_stock_grams - v_prod.allocated_stock_grams, 0);
  v_should_be_available := (v_available_grams >= v_min_pack_grams);

  IF v_prod.is_available IS DISTINCT FROM v_should_be_available THEN
    UPDATE public.products
    SET is_available = v_should_be_available
    WHERE id = p_product_id;
  END IF;

  RETURN v_should_be_available;
END;
$$;

-- A. Allocate weight-based inventory when a customer places an order
CREATE OR REPLACE FUNCTION public.allocate_order_inventory(p_order_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_item record;
  v_prod record;
  v_available_grams integer;
  v_allocated_any boolean := false;
BEGIN
  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order % not found', p_order_id;
  END IF;

  -- Idempotent guard
  IF v_order.inventory_status <> 'none' THEN
    RETURN;
  END IF;

  IF v_order.status IN ('cancelled', 'completed') THEN
    RETURN;
  END IF;

  -- Aggregate total ordered weight (grams) per product across ALL pack sizes
  -- (e.g., 2 x 250g + 1 x 500g = 1000g) and lock products in deterministic
  -- UUID order to eliminate deadlocks under concurrent customer checkouts.
  FOR v_item IN
    SELECT
      COALESCE(oi.product_id, pv.product_id) AS product_id,
      SUM(oi.weight_grams_snapshot * oi.quantity)::integer AS total_grams
    FROM public.order_items oi
    LEFT JOIN public.product_variants pv ON pv.id = oi.product_variant_id
    WHERE oi.order_id = p_order_id
      AND COALESCE(oi.product_id, pv.product_id) IS NOT NULL
    GROUP BY COALESCE(oi.product_id, pv.product_id)
    ORDER BY COALESCE(oi.product_id, pv.product_id) ASC
  LOOP
    SELECT
      p.id,
      p.name,
      p.is_active,
      p.inventory_tracked,
      p.physical_stock_grams,
      p.allocated_stock_grams
    INTO v_prod
    FROM public.products p
    WHERE p.id = v_item.product_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Product % no longer exists.', v_item.product_id
        USING ERRCODE = 'P0001';
    END IF;

    IF NOT v_prod.inventory_tracked THEN
      CONTINUE;
    END IF;

    v_available_grams := GREATEST(v_prod.physical_stock_grams - v_prod.allocated_stock_grams, 0);

    IF v_available_grams < v_item.total_grams THEN
      RAISE EXCEPTION 'Insufficient available stock for %: requested % kg, only % kg available.',
        v_prod.name,
        to_char(round((v_item.total_grams / 1000.0)::numeric, 3), 'FM999990.###'),
        to_char(round((v_available_grams / 1000.0)::numeric, 3), 'FM999990.###')
        USING ERRCODE = 'P0001';
    END IF;

    UPDATE public.products
    SET allocated_stock_grams = allocated_stock_grams + v_item.total_grams
    WHERE id = v_prod.id;

    PERFORM public.sync_product_availability_from_inventory(v_prod.id);

    INSERT INTO public.inventory_movements (
      product_id,
      order_id,
      order_number_snapshot,
      product_name_snapshot,
      movement_type,
      quantity_grams,
      physical_before_grams,
      physical_after_grams,
      allocated_before_grams,
      allocated_after_grams,
      actor_type,
      actor_user_id,
      note
    ) VALUES (
      v_prod.id,
      v_order.id,
      v_order.order_number,
      v_prod.name,
      'order_allocated',
      -v_item.total_grams,
      v_prod.physical_stock_grams,
      v_prod.physical_stock_grams,
      v_prod.allocated_stock_grams,
      v_prod.allocated_stock_grams + v_item.total_grams,
      CASE WHEN auth.uid() IS NOT NULL THEN 'customer' ELSE 'system' END,
      auth.uid(),
      'Allocated for order ' || v_order.order_number
    );

    v_allocated_any := true;
  END LOOP;

  IF v_allocated_any THEN
    PERFORM set_config('app.internal_stock_sync', 'on', true);
    UPDATE public.orders
    SET inventory_status = 'allocated'
    WHERE id = v_order.id;
    PERFORM set_config('app.internal_stock_sync', 'off', true);
  END IF;
END;
$$;

-- B. Deduct physical stock ONCE when an order transitions to Completed
CREATE OR REPLACE FUNCTION public.deduct_order_inventory_on_complete(p_order_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_item record;
  v_prod record;
  v_was_allocated boolean;
  v_new_physical integer;
  v_new_allocated integer;
  v_admin_id uuid := public.current_admin_profile_id();
  v_deducted_any boolean := false;
BEGIN
  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order % not found', p_order_id;
  END IF;

  -- Idempotent guard #1: never deduct twice for the same order
  IF v_order.inventory_status = 'deducted' THEN
    RETURN;
  END IF;

  -- Never deduct stock for cancelled orders
  IF v_order.status = 'cancelled' THEN
    RETURN;
  END IF;

  v_was_allocated := (v_order.inventory_status = 'allocated');

  FOR v_item IN
    SELECT
      COALESCE(oi.product_id, pv.product_id) AS product_id,
      SUM(oi.weight_grams_snapshot * oi.quantity)::integer AS total_grams
    FROM public.order_items oi
    LEFT JOIN public.product_variants pv ON pv.id = oi.product_variant_id
    WHERE oi.order_id = p_order_id
      AND COALESCE(oi.product_id, pv.product_id) IS NOT NULL
    GROUP BY COALESCE(oi.product_id, pv.product_id)
    ORDER BY COALESCE(oi.product_id, pv.product_id) ASC
  LOOP
    -- Idempotent guard #2: skip if an order_deducted audit row already exists
    IF EXISTS (
      SELECT 1 FROM public.inventory_movements im
      WHERE im.order_id = v_order.id
        AND im.product_id = v_item.product_id
        AND im.movement_type = 'order_deducted'
    ) THEN
      CONTINUE;
    END IF;

    SELECT
      p.id,
      p.name,
      p.inventory_tracked,
      p.physical_stock_grams,
      p.allocated_stock_grams
    INTO v_prod
    FROM public.products p
    WHERE p.id = v_item.product_id
    FOR UPDATE;

    IF NOT FOUND OR NOT v_prod.inventory_tracked THEN
      CONTINUE;
    END IF;

    IF v_was_allocated THEN
      -- This order's weight is already reserved inside allocated_stock_grams.
      -- Release allocation and deduct physical stock atomically.
      IF v_prod.physical_stock_grams < v_item.total_grams THEN
        RAISE EXCEPTION 'Cannot complete order %: physical stock for % (% kg) is lower than ordered weight (% kg). Please add or adjust stock first.',
          v_order.order_number,
          v_prod.name,
          to_char(round((v_prod.physical_stock_grams / 1000.0)::numeric, 3), 'FM999990.###'),
          to_char(round((v_item.total_grams / 1000.0)::numeric, 3), 'FM999990.###')
          USING ERRCODE = 'P0001';
      END IF;

      v_new_allocated := GREATEST(v_prod.allocated_stock_grams - v_item.total_grams, 0);
      v_new_physical := v_prod.physical_stock_grams - v_item.total_grams;
    ELSE
      -- Unallocated (e.g., pre-migration legacy) order being completed after
      -- inventory tracking was enabled: ensure deduction neither goes negative
      -- nor encroaches on stock allocated to newer pending orders.
      IF (v_prod.physical_stock_grams - v_prod.allocated_stock_grams) < v_item.total_grams THEN
        RAISE EXCEPTION 'Cannot complete order %: available stock for % (% kg) is less than ordered weight (% kg). Please add stock in Inventory first.',
          v_order.order_number,
          v_prod.name,
          to_char(round(((v_prod.physical_stock_grams - v_prod.allocated_stock_grams) / 1000.0)::numeric, 3), 'FM999990.###'),
          to_char(round((v_item.total_grams / 1000.0)::numeric, 3), 'FM999990.###')
          USING ERRCODE = 'P0001';
      END IF;

      v_new_allocated := v_prod.allocated_stock_grams;
      v_new_physical := v_prod.physical_stock_grams - v_item.total_grams;
    END IF;

    UPDATE public.products
    SET
      physical_stock_grams = v_new_physical,
      allocated_stock_grams = v_new_allocated
    WHERE id = v_prod.id;

    PERFORM public.sync_product_availability_from_inventory(v_prod.id);

    INSERT INTO public.inventory_movements (
      product_id,
      order_id,
      order_number_snapshot,
      product_name_snapshot,
      movement_type,
      quantity_grams,
      physical_before_grams,
      physical_after_grams,
      allocated_before_grams,
      allocated_after_grams,
      actor_type,
      actor_admin_id,
      actor_user_id,
      note
    ) VALUES (
      v_prod.id,
      v_order.id,
      v_order.order_number,
      v_prod.name,
      'order_deducted',
      -v_item.total_grams,
      v_prod.physical_stock_grams,
      v_new_physical,
      v_prod.allocated_stock_grams,
      v_new_allocated,
      CASE WHEN v_admin_id IS NOT NULL THEN 'admin' ELSE 'system' END,
      v_admin_id,
      auth.uid(),
      'Deducted on completion of order ' || v_order.order_number
    );

    v_deducted_any := true;
  END LOOP;

  -- Always stamp inventory_status = 'deducted' on completion so a retry or
  -- later maintenance action can NEVER trigger a second deduction.
  PERFORM set_config('app.internal_stock_sync', 'on', true);
  UPDATE public.orders
  SET
    inventory_status = 'deducted',
    inventory_deducted_at = COALESCE(inventory_deducted_at, now()),
    stock_reserved = false
  WHERE id = v_order.id;
  PERFORM set_config('app.internal_stock_sync', 'off', true);
END;
$$;

-- C. Release allocated inventory when an order is cancelled BEFORE completion
CREATE OR REPLACE FUNCTION public.release_order_inventory_on_cancel(p_order_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_item record;
  v_prod record;
  v_release_grams integer;
  v_new_allocated integer;
  v_admin_id uuid := public.current_admin_profile_id();
BEGIN
  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  -- Never touch stock if already deducted (completed) or already released
  IF v_order.inventory_status IN ('deducted', 'released') THEN
    RETURN;
  END IF;

  IF v_order.inventory_status = 'allocated' THEN
    FOR v_item IN
      SELECT
        COALESCE(oi.product_id, pv.product_id) AS product_id,
        SUM(oi.weight_grams_snapshot * oi.quantity)::integer AS total_grams
      FROM public.order_items oi
      LEFT JOIN public.product_variants pv ON pv.id = oi.product_variant_id
      WHERE oi.order_id = p_order_id
        AND COALESCE(oi.product_id, pv.product_id) IS NOT NULL
      GROUP BY COALESCE(oi.product_id, pv.product_id)
      ORDER BY COALESCE(oi.product_id, pv.product_id) ASC
    LOOP
      IF EXISTS (
        SELECT 1 FROM public.inventory_movements im
        WHERE im.order_id = v_order.id
          AND im.product_id = v_item.product_id
          AND im.movement_type = 'order_cancelled_release'
      ) THEN
        CONTINUE;
      END IF;

      SELECT
        p.id,
        p.name,
        p.inventory_tracked,
        p.physical_stock_grams,
        p.allocated_stock_grams
      INTO v_prod
      FROM public.products p
      WHERE p.id = v_item.product_id
      FOR UPDATE;

      IF NOT FOUND OR v_prod.allocated_stock_grams <= 0 THEN
        CONTINUE;
      END IF;

      v_release_grams := LEAST(v_prod.allocated_stock_grams, v_item.total_grams);
      IF v_release_grams <= 0 THEN
        CONTINUE;
      END IF;

      v_new_allocated := v_prod.allocated_stock_grams - v_release_grams;

      UPDATE public.products
      SET allocated_stock_grams = v_new_allocated
      WHERE id = v_prod.id;

      PERFORM public.sync_product_availability_from_inventory(v_prod.id);

      INSERT INTO public.inventory_movements (
        product_id,
        order_id,
        order_number_snapshot,
        product_name_snapshot,
        movement_type,
        quantity_grams,
        physical_before_grams,
        physical_after_grams,
        allocated_before_grams,
        allocated_after_grams,
        actor_type,
        actor_admin_id,
        actor_user_id,
        note
      ) VALUES (
        v_prod.id,
        v_order.id,
        v_order.order_number,
        v_prod.name,
        'order_cancelled_release',
        v_release_grams,
        v_prod.physical_stock_grams,
        v_prod.physical_stock_grams,
        v_prod.allocated_stock_grams,
        v_new_allocated,
        CASE WHEN v_admin_id IS NOT NULL THEN 'admin' ELSE 'system' END,
        v_admin_id,
        auth.uid(),
        CASE
          WHEN v_order.cancellation_reason IS NOT NULL AND btrim(v_order.cancellation_reason) <> ''
            THEN 'Released on cancellation of ' || v_order.order_number || ': ' || v_order.cancellation_reason
          ELSE 'Released on cancellation of order ' || v_order.order_number
        END
      );
    END LOOP;

    PERFORM set_config('app.internal_stock_sync', 'on', true);
    UPDATE public.orders
    SET
      inventory_status = 'released',
      inventory_released_at = COALESCE(inventory_released_at, now())
    WHERE id = v_order.id;
    PERFORM set_config('app.internal_stock_sync', 'off', true);
  END IF;

  -- Also release any legacy variant-level stock reservation if present
  IF v_order.stock_reserved THEN
    PERFORM public.release_order_stock(v_order.id);
  END IF;
END;
$$;

-- Trigger hooking order status updates directly into atomic inventory sync
CREATE OR REPLACE FUNCTION public.sync_order_inventory_on_status_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NULL;
  END IF;

  -- If an already completed order is ever altered (e.g. via trusted server
  -- maintenance), NEVER silently restore or re-deduct stock. Stock corrections
  -- after completion must be performed explicitly via admin_adjust_product_stock.
  IF OLD.status = 'completed' THEN
    RETURN NULL;
  END IF;

  IF NEW.status = 'completed' THEN
    PERFORM public.deduct_order_inventory_on_complete(NEW.id);
  ELSIF NEW.status = 'cancelled' AND OLD.status <> 'cancelled' THEN
    PERFORM public.release_order_inventory_on_cancel(NEW.id);
  END IF;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_orders_sync_inventory_on_status_change ON public.orders;
CREATE TRIGGER trg_orders_sync_inventory_on_status_change
  AFTER UPDATE OF status ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.sync_order_inventory_on_status_change();

REVOKE ALL ON FUNCTION public.sync_product_availability_from_inventory(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.allocate_order_inventory(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.deduct_order_inventory_on_complete(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.release_order_inventory_on_cancel(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sync_product_availability_from_inventory(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.allocate_order_inventory(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.deduct_order_inventory_on_complete(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_order_inventory_on_cancel(uuid) TO service_role;

-- ============================================================================
-- 6. ADMIN INVENTORY & ORDER STATUS MANAGEMENT RPCs (RBAC-GATED)
-- ============================================================================

-- 6a. Add newly prepared stock (in grams)
CREATE OR REPLACE FUNCTION public.admin_add_product_stock(
  p_product_id uuid,
  p_added_grams integer,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_admin_id uuid;
  v_prod public.products%ROWTYPE;
  v_new_physical integer;
  v_is_available boolean;
  v_clean_note text := NULLIF(btrim(COALESCE(p_note, '')), '');
BEGIN
  IF NOT public.is_manager_or_owner() THEN
    RAISE EXCEPTION 'Only store managers or owners can add inventory stock.'
      USING ERRCODE = '42501';
  END IF;

  IF p_product_id IS NULL THEN
    RAISE EXCEPTION 'Product ID is required.' USING ERRCODE = 'P0001';
  END IF;

  IF p_added_grams IS NULL OR p_added_grams <= 0 THEN
    RAISE EXCEPTION 'Added stock must be greater than 0 kg.' USING ERRCODE = 'P0001';
  END IF;

  IF p_added_grams > 10000000 THEN
    RAISE EXCEPTION 'Single stock addition cannot exceed 10,000 kg.' USING ERRCODE = 'P0001';
  END IF;

  v_admin_id := public.current_admin_profile_id();

  SELECT * INTO v_prod
  FROM public.products
  WHERE id = p_product_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product not found.' USING ERRCODE = 'P0001';
  END IF;

  v_new_physical := v_prod.physical_stock_grams + p_added_grams;

  UPDATE public.products
  SET
    inventory_tracked = true,
    physical_stock_grams = v_new_physical
  WHERE id = v_prod.id;

  v_is_available := public.sync_product_availability_from_inventory(v_prod.id);

  INSERT INTO public.inventory_movements (
    product_id,
    product_name_snapshot,
    movement_type,
    quantity_grams,
    physical_before_grams,
    physical_after_grams,
    allocated_before_grams,
    allocated_after_grams,
    actor_type,
    actor_admin_id,
    actor_user_id,
    note
  ) VALUES (
    v_prod.id,
    v_prod.name,
    'stock_added',
    p_added_grams,
    v_prod.physical_stock_grams,
    v_new_physical,
    v_prod.allocated_stock_grams,
    v_prod.allocated_stock_grams,
    'admin',
    v_admin_id,
    auth.uid(),
    COALESCE(v_clean_note, 'Added freshly prepared stock')
  );

  RETURN jsonb_build_object(
    'product_id', v_prod.id,
    'inventory_tracked', true,
    'physical_stock_grams', v_new_physical,
    'allocated_stock_grams', v_prod.allocated_stock_grams,
    'available_stock_grams', GREATEST(v_new_physical - v_prod.allocated_stock_grams, 0),
    'low_stock_threshold_grams', v_prod.low_stock_threshold_grams,
    'is_available', v_is_available
  );
END;
$$;

-- 6b. Adjust physical stock count explicitly (with mandatory audit reason)
CREATE OR REPLACE FUNCTION public.admin_adjust_product_stock(
  p_product_id uuid,
  p_new_physical_grams integer,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_admin_id uuid;
  v_prod public.products%ROWTYPE;
  v_delta integer;
  v_is_available boolean;
  v_clean_reason text := NULLIF(btrim(COALESCE(p_reason, '')), '');
BEGIN
  IF NOT public.is_manager_or_owner() THEN
    RAISE EXCEPTION 'Only store managers or owners can adjust inventory stock.'
      USING ERRCODE = '42501';
  END IF;

  IF p_product_id IS NULL THEN
    RAISE EXCEPTION 'Product ID is required.' USING ERRCODE = 'P0001';
  END IF;

  IF p_new_physical_grams IS NULL OR p_new_physical_grams < 0 THEN
    RAISE EXCEPTION 'Physical stock cannot be negative.' USING ERRCODE = 'P0001';
  END IF;

  IF p_new_physical_grams > 10000000 THEN
    RAISE EXCEPTION 'Physical stock cannot exceed 10,000 kg.' USING ERRCODE = 'P0001';
  END IF;

  IF v_clean_reason IS NULL OR char_length(v_clean_reason) < 3 THEN
    RAISE EXCEPTION 'Please enter a brief reason for this stock adjustment.' USING ERRCODE = 'P0001';
  END IF;

  v_admin_id := public.current_admin_profile_id();

  SELECT * INTO v_prod
  FROM public.products
  WHERE id = p_product_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product not found.' USING ERRCODE = 'P0001';
  END IF;

  IF p_new_physical_grams < v_prod.allocated_stock_grams THEN
    RAISE EXCEPTION 'Physical stock cannot be set below the % kg currently allocated to pending orders. Complete or cancel pending orders first.',
      to_char(round((v_prod.allocated_stock_grams / 1000.0)::numeric, 3), 'FM999990.###')
      USING ERRCODE = 'P0001';
  END IF;

  v_delta := p_new_physical_grams - v_prod.physical_stock_grams;

  UPDATE public.products
  SET
    inventory_tracked = true,
    physical_stock_grams = p_new_physical_grams
  WHERE id = v_prod.id;

  v_is_available := public.sync_product_availability_from_inventory(v_prod.id);

  IF v_delta <> 0 THEN
    INSERT INTO public.inventory_movements (
      product_id,
      product_name_snapshot,
      movement_type,
      quantity_grams,
      physical_before_grams,
      physical_after_grams,
      allocated_before_grams,
      allocated_after_grams,
      actor_type,
      actor_admin_id,
      actor_user_id,
      note
    ) VALUES (
      v_prod.id,
      v_prod.name,
      'manual_adjustment',
      v_delta,
      v_prod.physical_stock_grams,
      p_new_physical_grams,
      v_prod.allocated_stock_grams,
      v_prod.allocated_stock_grams,
      'admin',
      v_admin_id,
      auth.uid(),
      v_clean_reason
    );
  END IF;

  RETURN jsonb_build_object(
    'product_id', v_prod.id,
    'inventory_tracked', true,
    'physical_stock_grams', p_new_physical_grams,
    'allocated_stock_grams', v_prod.allocated_stock_grams,
    'available_stock_grams', GREATEST(p_new_physical_grams - v_prod.allocated_stock_grams, 0),
    'low_stock_threshold_grams', v_prod.low_stock_threshold_grams,
    'is_available', v_is_available
  );
END;
$$;

-- 6c. Update low-stock warning threshold (and optionally toggle tracking)
CREATE OR REPLACE FUNCTION public.admin_update_low_stock_threshold(
  p_product_id uuid,
  p_low_stock_threshold_grams integer,
  p_enable_tracking boolean DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_prod public.products%ROWTYPE;
  v_next_tracked boolean;
  v_is_available boolean;
BEGIN
  IF NOT public.is_manager_or_owner() THEN
    RAISE EXCEPTION 'Only store managers or owners can update inventory thresholds.'
      USING ERRCODE = '42501';
  END IF;

  IF p_product_id IS NULL THEN
    RAISE EXCEPTION 'Product ID is required.' USING ERRCODE = 'P0001';
  END IF;

  IF p_low_stock_threshold_grams IS NULL OR p_low_stock_threshold_grams < 0 THEN
    RAISE EXCEPTION 'Low-stock warning threshold must be 0 kg or greater.' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_prod
  FROM public.products
  WHERE id = p_product_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product not found.' USING ERRCODE = 'P0001';
  END IF;

  v_next_tracked := COALESCE(p_enable_tracking, v_prod.inventory_tracked);

  IF NOT v_next_tracked AND v_prod.allocated_stock_grams > 0 THEN
    RAISE EXCEPTION 'Cannot disable inventory tracking while % kg is allocated to active orders.',
      to_char(round((v_prod.allocated_stock_grams / 1000.0)::numeric, 3), 'FM999990.###')
      USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.products
  SET
    low_stock_threshold_grams = p_low_stock_threshold_grams,
    inventory_tracked = v_next_tracked
  WHERE id = v_prod.id;

  IF v_next_tracked THEN
    v_is_available := public.sync_product_availability_from_inventory(v_prod.id);
  ELSE
    v_is_available := v_prod.is_available;
  END IF;

  RETURN jsonb_build_object(
    'product_id', v_prod.id,
    'inventory_tracked', v_next_tracked,
    'physical_stock_grams', v_prod.physical_stock_grams,
    'allocated_stock_grams', v_prod.allocated_stock_grams,
    'available_stock_grams', GREATEST(v_prod.physical_stock_grams - v_prod.allocated_stock_grams, 0),
    'low_stock_threshold_grams', p_low_stock_threshold_grams,
    'is_available', v_is_available
  );
END;
$$;

-- 6d. Atomic, idempotent admin order status transition RPC
CREATE OR REPLACE FUNCTION public.admin_update_order_status(
  p_order_id uuid,
  p_next_status text,
  p_cancellation_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_updated public.orders%ROWTYPE;
  v_clean_status text := lower(btrim(COALESCE(p_next_status, '')));
  v_clean_reason text := NULLIF(btrim(COALESCE(p_cancellation_reason, '')), '');
BEGIN
  IF NOT public.is_active_admin() THEN
    RAISE EXCEPTION 'Only active store administrators can update order status.'
      USING ERRCODE = '42501';
  END IF;

  IF p_order_id IS NULL OR v_clean_status = '' THEN
    RAISE EXCEPTION 'Order ID and target status are required.' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found.' USING ERRCODE = 'P0001';
  END IF;

  -- Idempotent retry guard: if Completed (or any target status) is clicked
  -- again or retried, return safely without deducting or releasing stock twice.
  IF v_order.status = v_clean_status THEN
    RETURN jsonb_build_object(
      'already_in_status', true,
      'id', v_order.id,
      'order_number', v_order.order_number,
      'status', v_order.status,
      'inventory_status', v_order.inventory_status,
      'inventory_deducted_at', v_order.inventory_deducted_at,
      'inventory_released_at', v_order.inventory_released_at,
      'confirmed_at', v_order.confirmed_at,
      'completed_at', v_order.completed_at,
      'cancelled_at', v_order.cancelled_at,
      'cancellation_reason', v_order.cancellation_reason
    );
  END IF;

  -- Guarded by trg_orders_guard_integrity (valid transitions & immutability of
  -- finalized orders) and trg_orders_sync_inventory_on_status_change (atomic
  -- deduction on Completed / allocation release on Cancel).
  UPDATE public.orders
  SET
    status = v_clean_status,
    cancellation_reason = CASE
      WHEN v_clean_status = 'cancelled' AND v_clean_reason IS NOT NULL THEN v_clean_reason
      ELSE cancellation_reason
    END
  WHERE id = v_order.id;

  SELECT * INTO v_updated
  FROM public.orders
  WHERE id = v_order.id;

  RETURN jsonb_build_object(
    'already_in_status', false,
    'id', v_updated.id,
    'order_number', v_updated.order_number,
    'status', v_updated.status,
    'inventory_status', v_updated.inventory_status,
    'inventory_deducted_at', v_updated.inventory_deducted_at,
    'inventory_released_at', v_updated.inventory_released_at,
    'confirmed_at', v_updated.confirmed_at,
    'completed_at', v_updated.completed_at,
    'cancelled_at', v_updated.cancelled_at,
    'cancellation_reason', v_updated.cancellation_reason
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_add_product_stock(uuid, integer, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_adjust_product_stock(uuid, integer, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_update_low_stock_threshold(uuid, integer, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_update_order_status(uuid, text, text) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.admin_add_product_stock(uuid, integer, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_adjust_product_stock(uuid, integer, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_update_low_stock_threshold(uuid, integer, boolean) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_update_order_status(uuid, text, text) TO authenticated, service_role;

-- ============================================================================
-- 7. UPDATE place_customer_order(...) TO ALLOCATE PRODUCT WEIGHT INVENTORY
--    (Preserves exact 24-argument signature & all manual address/delivery logic)
-- ============================================================================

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
  -- A. Validate idempotency key & basic customer inputs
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

  -- B. Concurrency-safe, privacy-safe idempotency check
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

  -- C. Check store_settings availability
  SELECT *
  INTO v_store
  FROM public.store_settings
  WHERE singleton_key = true
  LIMIT 1;

  IF FOUND AND NOT v_store.is_accepting_orders THEN
    RAISE EXCEPTION 'Veeralakshmi Sweet Stall is temporarily not accepting online orders. Please contact us on WhatsApp or visit the shop.'
      USING ERRCODE = 'P0001';
  END IF;

  IF FOUND AND v_store.max_delivery_distance_km IS NOT NULL AND v_store.max_delivery_distance_km > 0 THEN
    v_max_distance_km := v_store.max_delivery_distance_km;
  END IF;

  -- D. Validate recipient & complete manual delivery address (if delivery)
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

  -- E. Validate cart items JSON payload (ONLY variant UUID + integer quantity)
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

  -- F. Lock & validate variants; compute authoritative subtotal from DB prices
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
      p.inventory_tracked,
      p.physical_stock_grams,
      p.allocated_stock_grams,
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

    IF NOT v_variant.category_active OR NOT v_variant.product_active OR NOT v_variant.variant_available THEN
      RAISE EXCEPTION '% (%) is currently unavailable. Please remove it from your cart to continue.',
        v_variant.product_name, v_variant.variant_label
        USING ERRCODE = 'P0001';
    END IF;

    IF NOT v_variant.product_available THEN
      RAISE EXCEPTION '% is currently out of stock. Please remove it from your cart to continue.',
        v_variant.product_name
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

  -- G. Compute authoritative server-side delivery fee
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

  -- H. Link signed-in customer profile (guests remain customer_id = NULL)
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

  -- I. Insert order header snapshot, order_items snapshots & reserve/allocate stock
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

  -- Reserve legacy variant-level counts (when non-NULL) AND atomically allocate
  -- product-level weight inventory (prevents overselling across 250g/500g/1kg
  -- packs and under simultaneous customer checkouts).
  PERFORM public.reserve_order_stock(v_order_id);
  PERFORM public.allocate_order_inventory(v_order_id);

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
    'inventory_status', v_order.inventory_status,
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

