-- ============================================================================
-- Veeralakshmi Sweet Stall — Additive Least-Privilege Admin Dashboard Grants
-- ============================================================================
-- Migration: 20261129010000_admin_dashboard_grants.sql
-- Target:    Supabase Dashboard -> SQL Editor (manual review & execution)
--
-- Security Architecture:
--   - Does NOT create, drop, alter, or weaken any of the 53 existing RLS
--     policies or FORCE ROW LEVEL SECURITY settings on any table.
--   - Grants ZERO new privileges to the anonymous (`anon`) role.
--   - Grants ONLY the narrowest table-level privileges to `authenticated`
--     required for the private /admin dashboard to function.
--   - Every row operation remains strictly enforced server-side by PostgreSQL
--     RLS helper functions:
--       * public.is_active_admin()    -> owner, manager, staff
--       * public.is_manager_or_owner() -> owner, manager
--       * public.is_owner_admin()     -> owner only
--       * auth_user_id = auth.uid()   -> self-check on admin_profiles / customers
--   - Historical order integrity is preserved:
--       * NO DELETE on products, orders, order_items, payments, order_events,
--         customers, store_settings, or admin_profiles.
--       * NO INSERT/UPDATE on order_items or payments from this migration.
--       * orders.UPDATE is strictly constrained by trg_orders_guard_integrity
--         (state-machine transitions only; immutable totals & payment_status).
-- ============================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

-- Ensure authenticated role can resolve objects in public schema (idempotent)
GRANT USAGE ON SCHEMA public TO authenticated;

-- ----------------------------------------------------------------------------
-- 1. Admin Identity Verification (Read-Only)
-- ----------------------------------------------------------------------------
-- Required so signed-in users can check their own active admin_profiles row
-- (RLS: auth_user_id = auth.uid() or owner). Zero write privileges granted.
GRANT SELECT ON TABLE public.admin_profiles TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. Catalogue Management (Categories, Products, Variants, Images)
-- ----------------------------------------------------------------------------
-- categories: SELECT (all admins), INSERT/UPDATE (manager/owner via RLS).
-- No DELETE granted (products.category_id uses ON DELETE RESTRICT).
GRANT SELECT, INSERT, UPDATE ON TABLE public.categories TO authenticated;

-- products: SELECT (all admins), INSERT/UPDATE (manager/owner via RLS).
-- No DELETE granted — use safe deactivation (is_active = false) to protect
-- historical order references.
GRANT SELECT, INSERT, UPDATE ON TABLE public.products TO authenticated;

-- product_variants: SELECT (all admins), INSERT/UPDATE (manager/owner via RLS),
-- DELETE (owner only via RLS, for removing unreferenced / TEST- variants).
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.product_variants TO authenticated;

-- product_images: SELECT (all admins), INSERT/UPDATE/DELETE (manager/owner via RLS)
-- for uploading, replacing, reordering, and removing product images.
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.product_images TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. Order Operations & Immutable Audit History
-- ----------------------------------------------------------------------------
-- orders: SELECT (active admins via RLS; customers see only own orders),
-- UPDATE (active admins via RLS; trg_orders_guard_integrity enforces valid
-- status transitions and protects totals, payment_status, and finalized rows).
-- No INSERT or DELETE granted here (web checkout uses place_customer_order RPC).
GRANT SELECT, UPDATE ON TABLE public.orders TO authenticated;

-- order_items: Read-only SELECT so admins can inspect itemized order snapshots.
-- Zero write privileges prevent altering historical prices or line items.
GRANT SELECT ON TABLE public.order_items TO authenticated;

-- payments: Read-only SELECT so admins can inspect verified payment status.
-- Zero write privileges preserve server-side payment verification security.
GRANT SELECT ON TABLE public.payments TO authenticated;

-- order_events: SELECT (active admins via RLS) and INSERT (active admins via RLS,
-- strictly limited to event_type = 'note_added' & actor_type = 'admin').
-- Append-only trigger prevents UPDATE/DELETE on all rows.
GRANT SELECT, INSERT ON TABLE public.order_events TO authenticated;

-- customers: Read-only SELECT (active admins via RLS; customers see only self).
GRANT SELECT ON TABLE public.customers TO authenticated;

-- ----------------------------------------------------------------------------
-- 4. Store Settings & Delivery Zones
-- ----------------------------------------------------------------------------
-- store_settings: SELECT (public/admin) and UPDATE (manager/owner via RLS).
-- Singleton row already exists; no INSERT or DELETE granted.
GRANT SELECT, UPDATE ON TABLE public.store_settings TO authenticated;

-- delivery_zones: SELECT (all admins), INSERT/UPDATE (manager/owner via RLS),
-- DELETE (owner only via RLS).
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.delivery_zones TO authenticated;

COMMIT;

