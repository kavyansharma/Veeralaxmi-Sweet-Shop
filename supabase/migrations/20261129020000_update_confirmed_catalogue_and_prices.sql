-- ============================================================================
-- Veeralakshmi Sweet Stall — Confirmed Product Catalogue & Real Prices Update
-- ============================================================================
-- Migration: 20261129020000_update_confirmed_catalogue_and_prices.sql
-- Target:    Supabase Dashboard -> SQL Editor (manual review & execution)
--
-- Scope (Idempotent, Non-Destructive & Self-Verifying):
--   0. Pre-flight check: raises an exception and rolls back immediately if any
--      of the 4 required active category slugs is missing.
--   1. Safely deactivates 4 unlisted legacy items (Jangiri, Adhirasam, Halwa,
--      Gulab Jamun) with is_active = false WITHOUT deleting them or altering
--      their existing TEST- variants (preserves all IDs & historical orders).
--   2. Upserts all 15 confirmed active products (13 sweets + 2 savouries),
--      preserving existing product UUIDs and adding the 9 new products cleanly
--      (photos left empty until actual photographs are provided).
--   3. Clears any non-500g default flag on the 15 confirmed products before
--      variant upsert (prevents idx_product_variants_one_default conflicts).
--   4. Upserts 250g, 500g (default), and 1 kg variants (45 rows total) with
--      confirmed INR paise prices and real VLSS-* SKUs, preserving existing
--      product_variants UUIDs and any owner-set stock_quantity values.
--   5. Post-migration assertions (inside the same transaction): raises an
--      exception and rolls back the ENTIRE migration if any invariant fails.
--
-- Pricing Summary (INR / kg -> 250g / 500g / 1 kg):
--   - Regular Sweets (11 items): ₹360/kg   -> ₹90  / ₹180 / ₹360
--   - Milk Sweet (1 item):       ₹500/kg   -> ₹125 / ₹250 / ₹500
--   - Kaju Katli (1 item):       ₹1,000/kg -> ₹250 / ₹500 / ₹1,000
--   - Savouries (2 items):       ₹300/kg   -> ₹75  / ₹150 / ₹300
--
-- Security Guarantee:
--   - Zero DELETE statements.
--   - Zero changes to RLS policies, grants, auth, or checkout RPC.
-- ============================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

-- ----------------------------------------------------------------------------
-- 0. Pre-flight validation: verify all 4 required categories exist and are active
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_missing_categories text;
BEGIN
  SELECT string_agg(req.slug, ', ' ORDER BY req.slug)
  INTO v_missing_categories
  FROM (
    VALUES
      ('traditional-sweets'),
      ('milk-sweets'),
      ('festive-specials'),
      ('savoury-snacks')
  ) AS req(slug)
  LEFT JOIN public.categories c
    ON c.slug = req.slug
   AND c.is_active = true
  WHERE c.id IS NULL;

  IF v_missing_categories IS NOT NULL THEN
    RAISE EXCEPTION
      'Migration aborted: missing or inactive required category slug(s): %',
      v_missing_categories;
  END IF;
END;
$$;

-- ----------------------------------------------------------------------------
-- 1. Safely deactivate unlisted products (preserve rows, IDs & TEST- SKUs)
-- ----------------------------------------------------------------------------
UPDATE public.products
SET is_active = false
WHERE slug IN ('jangiri', 'adhirasam', 'halwa', 'gulab-jamun')
  AND is_active = true;

-- ----------------------------------------------------------------------------
-- 2. Upsert all 15 confirmed active products (4 existing sweets + 9 new + 2 savouries)
-- ----------------------------------------------------------------------------
WITH confirmed_products (
  category_slug,
  name,
  slug,
  display_order
) AS (
  VALUES
    -- Traditional Sweets (Regular sweets — ₹360/kg)
    ('traditional-sweets', 'Laddu',                               'laddu',               10),
    ('traditional-sweets', 'Special Laddu',                       'special-laddu',       20),
    ('traditional-sweets', 'Malai Khaja',                         'malai-khaja',         30),
    ('traditional-sweets', 'Mysore Pak',                          'mysore-pak',          40),
    ('traditional-sweets', 'Ghee Mysore Pak',                     'ghee-mysore-pak',     50),
    ('traditional-sweets', 'Horlicks Mysore Pak',                 'horlicks-mysore-pak', 60),
    ('traditional-sweets', 'Otta Mysore Pak (Porous Mysore Pak)', 'otta-mysore-pak',     70),
    ('traditional-sweets', 'Dabbi',                               'dabbi',               80),
    ('traditional-sweets', 'Badusha',                             'badusha',             90),
    ('traditional-sweets', 'Jalebi',                              'jalebi',             100),
    ('traditional-sweets', 'Mini Jalebi',                         'mini-jalebi',        110),

    -- Milk Sweets (₹500/kg)
    ('milk-sweets',        'Milk Sweet',                          'milk-sweet',         120),

    -- Festive Specials (₹1,000/kg)
    ('festive-specials',   'Kaju Katli',                          'kaju-katli',         130),

    -- Savoury Snacks (₹300/kg)
    ('savoury-snacks',     'Mixture',                             'mixture',            140),
    ('savoury-snacks',     'Murukku',                             'murukku',            150)
)
INSERT INTO public.products (
  category_id,
  name,
  slug,
  short_description,
  description,
  ingredients,
  allergens,
  shelf_life_days,
  is_vegetarian,
  is_featured,
  is_available,
  is_active,
  display_order
)
SELECT
  c.id,
  cp.name,
  cp.slug,
  NULL,
  NULL,
  NULL,
  '{}'::text[],
  NULL,
  true,
  false,
  true,
  true,
  cp.display_order
FROM confirmed_products cp
JOIN public.categories c
  ON c.slug = cp.category_slug
ON CONFLICT (slug) DO UPDATE
SET
  category_id   = EXCLUDED.category_id,
  name          = EXCLUDED.name,
  is_active     = true,
  is_available  = true,
  display_order = EXCLUDED.display_order;

-- ----------------------------------------------------------------------------
-- 3. Clear any non-500g default flag on these 15 products before upserting
--    (prevents partial unique index conflict on idx_product_variants_one_default)
-- ----------------------------------------------------------------------------
UPDATE public.product_variants pv
SET is_default = false
FROM public.products p
WHERE pv.product_id = p.id
  AND p.slug IN (
    'laddu', 'special-laddu', 'malai-khaja', 'mysore-pak',
    'ghee-mysore-pak', 'horlicks-mysore-pak', 'otta-mysore-pak',
    'dabbi', 'milk-sweet', 'kaju-katli', 'badusha',
    'jalebi', 'mini-jalebi', 'mixture', 'murukku'
  )
  AND pv.is_default = true
  AND pv.label <> '500g';

-- ----------------------------------------------------------------------------
-- 4. Upsert 250g, 500g (default), and 1 kg variants for all 15 confirmed products
--    - Preserves existing product_variants.id UUIDs and stock_quantity.
--    - Replaces provisional TEST-* SKUs with confirmed VLSS-* SKUs.
-- ----------------------------------------------------------------------------
WITH product_kg_rates (
  product_slug,
  sku_code,
  price_per_kg_paise
) AS (
  VALUES
    -- Regular Sweets: ₹360/kg (36000 paise)
    ('laddu',               'LD',  36000),
    ('special-laddu',       'SLD', 36000),
    ('malai-khaja',         'MKH', 36000),
    ('mysore-pak',          'MP',  36000),
    ('ghee-mysore-pak',     'GMP', 36000),
    ('horlicks-mysore-pak', 'HMP', 36000),
    ('otta-mysore-pak',     'OMP', 36000),
    ('dabbi',               'DB',  36000),
    ('badusha',             'BD',  36000),
    ('jalebi',              'JL',  36000),
    ('mini-jalebi',         'MJL', 36000),

    -- Milk Sweet: ₹500/kg (50000 paise)
    ('milk-sweet',          'MS',  50000),

    -- Kaju Katli: ₹1,000/kg (100000 paise)
    ('kaju-katli',          'KK', 100000),

    -- Savoury Snacks: ₹300/kg (30000 paise)
    ('mixture',             'MX',  30000),
    ('murukku',             'MK',  30000)
),
pack_sizes (
  label,
  sku_suffix,
  weight_grams,
  divisor,
  is_default,
  display_order
) AS (
  VALUES
    ('250g', '250G',  250, 4, false, 10),
    ('500g', '500G',  500, 2, true,  20),
    ('1 kg', '1KG',  1000, 1, false, 30)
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
  'VLSS-' || r.sku_code || '-' || ps.sku_suffix,
  ps.label,
  ps.weight_grams,
  (r.price_per_kg_paise / ps.divisor)::integer,
  NULL,
  NULL,
  ps.is_default,
  true,
  ps.display_order
FROM product_kg_rates r
JOIN public.products p
  ON p.slug = r.product_slug
CROSS JOIN pack_sizes ps
ON CONFLICT (product_id, label) DO UPDATE
SET
  sku           = EXCLUDED.sku,
  weight_grams  = EXCLUDED.weight_grams,
  price_paise   = EXCLUDED.price_paise,
  is_default    = EXCLUDED.is_default,
  is_available  = true,
  display_order = EXCLUDED.display_order;

-- ----------------------------------------------------------------------------
-- 5. Post-migration assertions (any failure raises EXCEPTION & rolls back ALL)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_confirmed_slugs constant text[] := ARRAY[
    'laddu', 'special-laddu', 'malai-khaja', 'mysore-pak',
    'ghee-mysore-pak', 'horlicks-mysore-pak', 'otta-mysore-pak',
    'dabbi', 'milk-sweet', 'kaju-katli', 'badusha',
    'jalebi', 'mini-jalebi', 'mixture', 'murukku'
  ];
  v_legacy_slugs constant text[] := ARRAY[
    'jangiri', 'adhirasam', 'halwa', 'gulab-jamun'
  ];

  v_confirmed_active_count integer;
  v_total_active_count integer;
  v_variant_total_count integer;
  v_products_with_all_3_packs integer;
  v_default_500g_count integer;
  v_non_500g_default_count integer;
  v_unique_non_null_skus integer;
  v_test_sku_count integer;
  v_legacy_inactive_count integer;
  v_legacy_active_count integer;
  v_exact_price_matches integer;
  v_price_mismatch_details text;
BEGIN
  -- Assertion A: Exactly 15 confirmed products are active (and no other active products exist)
  SELECT
    count(*) FILTER (WHERE p.slug = ANY(v_confirmed_slugs) AND p.is_active = true AND p.is_available = true),
    count(*) FILTER (WHERE p.is_active = true)
  INTO v_confirmed_active_count, v_total_active_count
  FROM public.products p;

  IF v_confirmed_active_count <> 15 OR v_total_active_count <> 15 THEN
    RAISE EXCEPTION
      'Assertion failed: expected exactly 15 active confirmed products (found confirmed_active=%, total_active=%)',
      v_confirmed_active_count, v_total_active_count;
  END IF;

  -- Assertion B: Exactly 45 variants exist across the 15 confirmed products
  SELECT count(*)
  INTO v_variant_total_count
  FROM public.product_variants pv
  JOIN public.products p ON p.id = pv.product_id
  WHERE p.slug = ANY(v_confirmed_slugs);

  IF v_variant_total_count <> 45 THEN
    RAISE EXCEPTION
      'Assertion failed: expected exactly 45 variants for the 15 confirmed products (found %)',
      v_variant_total_count;
  END IF;

  -- Assertion C: Every confirmed product has 250g, 500g, and 1 kg variants
  SELECT count(*)
  INTO v_products_with_all_3_packs
  FROM (
    SELECT pv.product_id
    FROM public.product_variants pv
    JOIN public.products p ON p.id = pv.product_id
    WHERE p.slug = ANY(v_confirmed_slugs)
      AND pv.is_available = true
      AND (
        (pv.label = '250g' AND pv.weight_grams = 250) OR
        (pv.label = '500g' AND pv.weight_grams = 500) OR
        (pv.label = '1 kg' AND pv.weight_grams = 1000)
      )
    GROUP BY pv.product_id
    HAVING count(DISTINCT pv.label) = 3
  ) complete_products;

  IF v_products_with_all_3_packs <> 15 THEN
    RAISE EXCEPTION
      'Assertion failed: every confirmed product must have available 250g, 500g, and 1 kg variants (matched % of 15)',
      v_products_with_all_3_packs;
  END IF;

  -- Assertion D: Every 500g variant is the sole default for its product
  SELECT
    count(*) FILTER (WHERE pv.label = '500g' AND pv.is_default = true),
    count(*) FILTER (WHERE pv.label <> '500g' AND pv.is_default = true)
  INTO v_default_500g_count, v_non_500g_default_count
  FROM public.product_variants pv
  JOIN public.products p ON p.id = pv.product_id
  WHERE p.slug = ANY(v_confirmed_slugs);

  IF v_default_500g_count <> 15 OR v_non_500g_default_count <> 0 THEN
    RAISE EXCEPTION
      'Assertion failed: every 500g variant must be default and no other pack may be default (default_500g=%, other_defaults=%)',
      v_default_500g_count, v_non_500g_default_count;
  END IF;

  -- Assertion E: All 45 SKUs are non-null, unique, and none starts with TEST-
  SELECT
    count(DISTINCT pv.sku) FILTER (WHERE pv.sku IS NOT NULL AND btrim(pv.sku) <> ''),
    count(*) FILTER (WHERE COALESCE(pv.sku, '') ~* '^TEST-')
  INTO v_unique_non_null_skus, v_test_sku_count
  FROM public.product_variants pv
  JOIN public.products p ON p.id = pv.product_id
  WHERE p.slug = ANY(v_confirmed_slugs);

  IF v_unique_non_null_skus <> 45 OR v_test_sku_count <> 0 THEN
    RAISE EXCEPTION
      'Assertion failed: expected 45 unique non-TEST SKUs on confirmed products (unique_skus=%, test_skus=%)',
      v_unique_non_null_skus, v_test_sku_count;
  END IF;

  -- Assertion F: All 4 legacy products exist and are inactive
  SELECT
    count(*) FILTER (WHERE p.is_active = false),
    count(*) FILTER (WHERE p.is_active = true)
  INTO v_legacy_inactive_count, v_legacy_active_count
  FROM public.products p
  WHERE p.slug = ANY(v_legacy_slugs);

  IF v_legacy_inactive_count <> 4 OR v_legacy_active_count <> 0 THEN
    RAISE EXCEPTION
      'Assertion failed: expected all 4 legacy products to exist and be inactive (inactive=%, active=%)',
      v_legacy_inactive_count, v_legacy_active_count;
  END IF;

  -- Assertion G: All 45 variant prices match the exact approved mapping
  WITH expected_rates (product_slug, category_slug, price_per_kg_paise) AS (
    VALUES
      ('laddu',               'traditional-sweets',  36000),
      ('special-laddu',       'traditional-sweets',  36000),
      ('malai-khaja',         'traditional-sweets',  36000),
      ('mysore-pak',          'traditional-sweets',  36000),
      ('ghee-mysore-pak',     'traditional-sweets',  36000),
      ('horlicks-mysore-pak', 'traditional-sweets',  36000),
      ('otta-mysore-pak',     'traditional-sweets',  36000),
      ('dabbi',               'traditional-sweets',  36000),
      ('badusha',             'traditional-sweets',  36000),
      ('jalebi',              'traditional-sweets',  36000),
      ('mini-jalebi',         'traditional-sweets',  36000),
      ('milk-sweet',          'milk-sweets',         50000),
      ('kaju-katli',          'festive-specials',   100000),
      ('mixture',             'savoury-snacks',      30000),
      ('murukku',             'savoury-snacks',      30000)
  ),
  expected_variants AS (
    SELECT
      er.product_slug,
      er.category_slug,
      pk.label,
      pk.weight_grams,
      (er.price_per_kg_paise / pk.divisor)::integer AS expected_price_paise
    FROM expected_rates er
    CROSS JOIN (
      VALUES
        ('250g',  250, 4),
        ('500g',  500, 2),
        ('1 kg', 1000, 1)
    ) AS pk(label, weight_grams, divisor)
  )
  SELECT
    count(*) FILTER (
      WHERE pv.id IS NOT NULL
        AND c.slug = ev.category_slug
        AND pv.weight_grams = ev.weight_grams
        AND pv.price_paise = ev.expected_price_paise
    ),
    string_agg(
      ev.product_slug || ' [' || ev.label || ']: expected ' || ev.expected_price_paise ||
      ' paise (' || ev.category_slug || '), got ' ||
      COALESCE(pv.price_paise::text, 'MISSING') || ' (' || COALESCE(c.slug, 'MISSING') || ')',
      '; '
    ) FILTER (
      WHERE pv.id IS NULL
         OR c.slug IS DISTINCT FROM ev.category_slug
         OR pv.weight_grams IS DISTINCT FROM ev.weight_grams
         OR pv.price_paise IS DISTINCT FROM ev.expected_price_paise
    )
  INTO v_exact_price_matches, v_price_mismatch_details
  FROM expected_variants ev
  LEFT JOIN public.products p ON p.slug = ev.product_slug
  LEFT JOIN public.categories c ON c.id = p.category_id
  LEFT JOIN public.product_variants pv
    ON pv.product_id = p.id
   AND pv.label = ev.label;

  IF v_exact_price_matches <> 45 OR v_price_mismatch_details IS NOT NULL THEN
    RAISE EXCEPTION
      'Assertion failed: price/category verification matched % of 45 variants. Mismatches: %',
      v_exact_price_matches, COALESCE(v_price_mismatch_details, 'unknown');
  END IF;
END;
$$;

COMMIT;

-- ============================================================================
-- OPTIONAL READ-ONLY VERIFICATION QUERY (Run separately after COMMIT)
-- ============================================================================
-- SELECT
--   c.name AS category_name,
--   p.name AS product_name,
--   p.slug,
--   p.is_active,
--   pv.sku,
--   pv.label,
--   pv.weight_grams,
--   to_char(pv.price_paise / 100.0, 'FM999999990.00') AS price_inr,
--   pv.is_default,
--   pv.is_available
-- FROM public.products p
-- JOIN public.categories c ON c.id = p.category_id
-- LEFT JOIN public.product_variants pv ON pv.product_id = p.id
-- ORDER BY p.is_active DESC, p.display_order ASC, pv.display_order ASC;
