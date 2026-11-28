-- ============================================================================
-- Veeralakshmi Sweet Stall — Product Variants SQL Template (DO NOT RUN AS-IS)
-- ============================================================================
-- File:   supabase/seed_product_variants_template.sql
-- Target: Supabase Dashboard -> SQL Editor (runs as postgres role)
--
-- SAFETY NOTICE:
--   This template contains intentional <REPLACE_...> placeholders and will
--   REFUSE to execute until EVERY required placeholder is replaced with real,
--   client-confirmed business values.
--
--   Do NOT invent weights, selling prices, stock counts, or SKUs.
--   Remove (or comment out) any product row whose real prices are not yet ready.
--
-- Schema Rules (from public.product_variants):
--   - product_slug           : Must match an existing slug in public.products.
--   - sku                    : Optional (NULL) or globally UNIQUE text.
--   - label                  : Required, non-blank, unique per product
--                              (e.g., real pack name shown on storefront).
--   - weight_grams           : Required, integer > 0 (net weight in grams).
--   - price_rupees           : Required, positive INR amount (e.g., 250 or 250.50).
--                              Automatically converted to integer price_paise
--                              via round(price_rupees * 100)::integer.
--   - compare_at_price_rupees: Optional (NULL) or >= price_rupees.
--                              Automatically converted to compare_at_price_paise.
--   - stock_quantity         : Optional (NULL = made fresh / untracked stock),
--                              or integer >= 0 (strictly decremented on checkout).
--   - is_default             : boolean. AT MOST ONE row per product_slug may be
--                              true (enforced by idx_product_variants_one_default).
--                              If adding multiple pack sizes for one product,
--                              set true on the default pack and false on others.
--   - is_available           : boolean (true = purchasable on storefront).
--   - display_order          : integer controlling pack sort order (10, 20, 30...).
--
-- Duplicate Safety:
--   Wrapped in BEGIN / COMMIT and uses ON CONFLICT (product_id, label) DO NOTHING.
-- ============================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

WITH variant_seed (
  product_slug,
  sku,
  label,
  weight_grams,
  price_rupees,
  compare_at_price_rupees,
  stock_quantity,
  is_default,
  is_available,
  display_order
) AS (
  VALUES
    -- ------------------------------------------------------------------------
    -- Replace every <REPLACE_...> token with confirmed Veeralakshmi Sweet Stall
    -- values. To add multiple pack sizes for a sweet, duplicate its row,
    -- change label / weight_grams / price_rupees / display_order, and keep
    -- is_default = true on ONLY ONE pack per product_slug.
    -- ------------------------------------------------------------------------
    -- Columns:
    -- (product_slug, sku, label, weight_grams, price_rupees, compare_at_price_rupees, stock_quantity, is_default, is_available, display_order)

    -- 1. Mysore Pak (Traditional Sweets)
    ('mysore-pak',  NULL::text, '<REPLACE_PACK_LABEL>', <REPLACE_WEIGHT_GRAMS>, <REPLACE_PRICE_RUPEES>, NULL::numeric(10,2), NULL::integer, true, true, 10),

    -- 2. Jangiri (Traditional Sweets)
    ('jangiri',     NULL::text, '<REPLACE_PACK_LABEL>', <REPLACE_WEIGHT_GRAMS>, <REPLACE_PRICE_RUPEES>, NULL::numeric(10,2), NULL::integer, true, true, 10),

    -- 3. Laddu (Traditional Sweets)
    ('laddu',       NULL::text, '<REPLACE_PACK_LABEL>', <REPLACE_WEIGHT_GRAMS>, <REPLACE_PRICE_RUPEES>, NULL::numeric(10,2), NULL::integer, true, true, 10),

    -- 4. Adhirasam (Traditional Sweets)
    ('adhirasam',   NULL::text, '<REPLACE_PACK_LABEL>', <REPLACE_WEIGHT_GRAMS>, <REPLACE_PRICE_RUPEES>, NULL::numeric(10,2), NULL::integer, true, true, 10),

    -- 5. Badusha (Traditional Sweets)
    ('badusha',     NULL::text, '<REPLACE_PACK_LABEL>', <REPLACE_WEIGHT_GRAMS>, <REPLACE_PRICE_RUPEES>, NULL::numeric(10,2), NULL::integer, true, true, 10),

    -- 6. Halwa (Traditional Sweets)
    ('halwa',       NULL::text, '<REPLACE_PACK_LABEL>', <REPLACE_WEIGHT_GRAMS>, <REPLACE_PRICE_RUPEES>, NULL::numeric(10,2), NULL::integer, true, true, 10),

    -- 7. Gulab Jamun (Milk Sweets)
    ('gulab-jamun', NULL::text, '<REPLACE_PACK_LABEL>', <REPLACE_WEIGHT_GRAMS>, <REPLACE_PRICE_RUPEES>, NULL::numeric(10,2), NULL::integer, true, true, 10),

    -- 8. Kaju Katli (Festive Specials)
    ('kaju-katli',  NULL::text, '<REPLACE_PACK_LABEL>', <REPLACE_WEIGHT_GRAMS>, <REPLACE_PRICE_RUPEES>, NULL::numeric(10,2), NULL::integer, true, true, 10),

    -- 9. Mixture (Savoury Snacks)
    ('mixture',     NULL::text, '<REPLACE_PACK_LABEL>', <REPLACE_WEIGHT_GRAMS>, <REPLACE_PRICE_RUPEES>, NULL::numeric(10,2), NULL::integer, true, true, 10),

    -- 10. Murukku (Savoury Snacks)
    ('murukku',     NULL::text, '<REPLACE_PACK_LABEL>', <REPLACE_WEIGHT_GRAMS>, <REPLACE_PRICE_RUPEES>, NULL::numeric(10,2), NULL::integer, true, true, 10)
)
INSERT INTO public.product_variants (
  product_id,
  sku,
  label,
  weight_grams,
  price_paise,
  compare_at_price_paise,
  stock_quantity,
  is_default,
  is_available,
  display_order
)
SELECT
  p.id,
  NULLIF(btrim(s.sku), ''),
  btrim(s.label),
  s.weight_grams::integer,
  round((s.price_rupees::numeric) * 100)::integer,
  CASE
    WHEN s.compare_at_price_rupees IS NULL THEN NULL
    ELSE round((s.compare_at_price_rupees::numeric) * 100)::integer
  END,
  s.stock_quantity::integer,
  s.is_default,
  s.is_available,
  s.display_order::integer
FROM variant_seed s
JOIN public.products p
  ON p.slug = s.product_slug
ON CONFLICT (product_id, label) DO NOTHING;

-- Safety guard: roll back the entire transaction if any placeholder string or
-- zero-rupee price slipped into public.product_variants.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.product_variants
    WHERE label ILIKE '%REPLACE_%'
       OR COALESCE(sku, '') ILIKE '%REPLACE_%'
       OR price_paise <= 0
  ) THEN
    RAISE EXCEPTION 'Refusing to commit: unreplaced placeholder or zero/negative price detected in public.product_variants.';
  END IF;
END;
$$;

COMMIT;

-- ============================================================================
-- OPTIONAL READ-ONLY VERIFICATION QUERY (Run separately after COMMIT)
-- ============================================================================
-- SELECT
--   p.name AS product_name,
--   p.slug,
--   pv.label,
--   pv.weight_grams,
--   pv.price_paise,
--   to_char(pv.price_paise / 100.0, 'FM999999990.00') AS price_inr,
--   pv.stock_quantity,
--   pv.sku,
--   pv.is_default,
--   pv.is_available,
--   pv.display_order
-- FROM public.products p
-- LEFT JOIN public.product_variants pv ON pv.product_id = p.id
-- ORDER BY p.display_order ASC, pv.display_order ASC, pv.weight_grams ASC;

