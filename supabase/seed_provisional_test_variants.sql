-- ============================================================================
-- Veeralakshmi Sweet Stall — Provisional TEST Product Variants Seed
-- ============================================================================
-- File:   supabase/seed_provisional_test_variants.sql
-- Target: Supabase Dashboard -> SQL Editor (runs as postgres role)
--
-- IMPORTANT — PROVISIONAL TEST DATA ONLY (NOT FINAL SHOP PRICES):
--   - Inserts 30 clearly marked TEST variants (250g, 500g [default], 1 kg)
--     across all 10 existing products so Add to Cart, Cart, and Checkout
--     validation can be tested end-to-end.
--   - Every row uses a SKU starting with 'TEST-' so the storefront
--     automatically displays "TEST PRICES — NOT FINAL" and keeps live order
--     submission locked until real shop prices replace these rows.
--   - stock_quantity is left NULL (made fresh / untracked — no invented stock).
--
-- Safety & Idempotency:
--   - Wrapped in BEGIN / COMMIT.
--   - Skips any product that already has real (non-'TEST-') variants so real
--     shop data is NEVER overwritten or duplicated.
--   - Uses ON CONFLICT (product_id, label) DO NOTHING for safe reruns.
--   - Does NOT modify RLS policies, checkout RPC, auth, or security settings.
--
-- Easy Cleanup When Real Prices Are Ready:
--   DELETE FROM public.product_variants WHERE sku LIKE 'TEST-%';
-- ============================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

WITH provisional_test_variants (
  product_slug,
  sku,
  label,
  weight_grams,
  price_paise,
  is_default,
  display_order
) AS (
  VALUES
    -- 1. Mysore Pak (PROVISIONAL TEST PRICES — NOT FINAL)
    ('mysore-pak',  'TEST-MP-250G', '250g',  250,  20000, false, 10),
    ('mysore-pak',  'TEST-MP-500G', '500g',  500,  39000, true,  20),
    ('mysore-pak',  'TEST-MP-1KG',  '1 kg', 1000,  76000, false, 30),

    -- 2. Jangiri (PROVISIONAL TEST PRICES — NOT FINAL)
    ('jangiri',     'TEST-JG-250G', '250g',  250,  15000, false, 10),
    ('jangiri',     'TEST-JG-500G', '500g',  500,  29000, true,  20),
    ('jangiri',     'TEST-JG-1KG',  '1 kg', 1000,  56000, false, 30),

    -- 3. Laddu (PROVISIONAL TEST PRICES — NOT FINAL)
    ('laddu',       'TEST-LD-250G', '250g',  250,  16000, false, 10),
    ('laddu',       'TEST-LD-500G', '500g',  500,  31000, true,  20),
    ('laddu',       'TEST-LD-1KG',  '1 kg', 1000,  60000, false, 30),

    -- 4. Adhirasam (PROVISIONAL TEST PRICES — NOT FINAL)
    ('adhirasam',   'TEST-AD-250G', '250g',  250,  17000, false, 10),
    ('adhirasam',   'TEST-AD-500G', '500g',  500,  33000, true,  20),
    ('adhirasam',   'TEST-AD-1KG',  '1 kg', 1000,  64000, false, 30),

    -- 5. Badusha (PROVISIONAL TEST PRICES — NOT FINAL)
    ('badusha',     'TEST-BD-250G', '250g',  250,  16000, false, 10),
    ('badusha',     'TEST-BD-500G', '500g',  500,  31000, true,  20),
    ('badusha',     'TEST-BD-1KG',  '1 kg', 1000,  60000, false, 30),

    -- 6. Halwa (PROVISIONAL TEST PRICES — NOT FINAL)
    ('halwa',       'TEST-HW-250G', '250g',  250,  19000, false, 10),
    ('halwa',       'TEST-HW-500G', '500g',  500,  37000, true,  20),
    ('halwa',       'TEST-HW-1KG',  '1 kg', 1000,  72000, false, 30),

    -- 7. Gulab Jamun (PROVISIONAL TEST PRICES — NOT FINAL)
    ('gulab-jamun', 'TEST-GJ-250G', '250g',  250,  18000, false, 10),
    ('gulab-jamun', 'TEST-GJ-500G', '500g',  500,  35000, true,  20),
    ('gulab-jamun', 'TEST-GJ-1KG',  '1 kg', 1000,  68000, false, 30),

    -- 8. Kaju Katli (PROVISIONAL TEST PRICES — NOT FINAL)
    ('kaju-katli',  'TEST-KK-250G', '250g',  250,  32000, false, 10),
    ('kaju-katli',  'TEST-KK-500G', '500g',  500,  62000, true,  20),
    ('kaju-katli',  'TEST-KK-1KG',  '1 kg', 1000, 120000, false, 30),

    -- 9. Mixture (PROVISIONAL TEST PRICES — NOT FINAL)
    ('mixture',     'TEST-MX-250G', '250g',  250,  12000, false, 10),
    ('mixture',     'TEST-MX-500G', '500g',  500,  23000, true,  20),
    ('mixture',     'TEST-MX-1KG',  '1 kg', 1000,  44000, false, 30),

    -- 10. Murukku (PROVISIONAL TEST PRICES — NOT FINAL)
    ('murukku',     'TEST-MK-250G', '250g',  250,  13000, false, 10),
    ('murukku',     'TEST-MK-500G', '500g',  500,  25000, true,  20),
    ('murukku',     'TEST-MK-1KG',  '1 kg', 1000,  48000, false, 30)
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
  v.sku,
  v.label,
  v.weight_grams,
  v.price_paise,
  NULL, -- compare_at_price_paise
  NULL, -- stock_quantity (NULL = made fresh / untracked)
  v.is_default,
  true, -- is_available
  v.display_order
FROM provisional_test_variants v
JOIN public.products p
  ON p.slug = v.product_slug
WHERE NOT EXISTS (
  -- Never overwrite or mix with existing real (non-TEST) variants for a product
  SELECT 1
  FROM public.product_variants existing
  WHERE existing.product_id = p.id
    AND COALESCE(existing.sku, '') NOT LIKE 'TEST-%'
)
ON CONFLICT (product_id, label) DO NOTHING;

COMMIT;

-- ============================================================================
-- OPTIONAL VERIFICATION QUERY (Run separately after COMMIT)
-- ============================================================================
-- SELECT
--   p.name AS product_name,
--   pv.sku,
--   pv.label,
--   pv.weight_grams,
--   pv.price_paise,
--   to_char(pv.price_paise / 100.0, 'FM999999990.00') AS test_price_inr,
--   pv.is_default,
--   pv.is_available
-- FROM public.products p
-- JOIN public.product_variants pv ON pv.product_id = p.id
-- ORDER BY p.display_order ASC, pv.display_order ASC;

-- ============================================================================
-- REMOVE ALL PROVISIONAL TEST VARIANTS BEFORE LOADING FINAL SHOP PRICES
-- ============================================================================
-- DELETE FROM public.product_variants WHERE sku LIKE 'TEST-%';

