-- ============================================================================
-- Veeralakshmi Sweet Stall — Initial Catalogue Seed (Zero Invented Data)
-- ============================================================================
-- File:   supabase/seed_initial_catalogue.sql
-- Target: Supabase Dashboard -> SQL Editor (runs as postgres role)
--
-- What this file seeds:
--   - 4 active categories in public.categories
--   - 10 active, available products in public.products
--
-- What this file intentionally does NOT invent:
--   - No prices or pack weights (public.product_variants requires NOT NULL
--     weight_grams > 0 and NOT NULL price_paise >= 0; see the commented
--     template at the bottom once the client confirms real weights & prices).
--   - No image URLs (public.product_images requires NOT NULL non-blank
--     image_url and alt_text; see the commented template at the bottom).
--   - No descriptions, ingredients, allergens, stock quantities, shelf life,
--     or featured/product claims (left NULL or schema defaults).
--
-- Safely rerunnable: uses ON CONFLICT (slug) DO NOTHING.
-- ============================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

-- ----------------------------------------------------------------------------
-- 1. SEED INITIAL CATEGORIES (4)
-- ----------------------------------------------------------------------------
-- Required columns: name (non-blank), slug (lowercase kebab-case, unique)
-- Optional columns left NULL: description

INSERT INTO public.categories (
  name,
  slug,
  description,
  display_order,
  is_active
)
VALUES
  ('Traditional Sweets', 'traditional-sweets', NULL, 10, true),
  ('Milk Sweets',        'milk-sweets',        NULL, 20, true),
  ('Festive Specials',   'festive-specials',   NULL, 30, true),
  ('Savoury Snacks',     'savoury-snacks',     NULL, 40, true)
ON CONFLICT (slug) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 2. SEED INITIAL PRODUCTS (10)
-- ----------------------------------------------------------------------------
-- Required columns: category_id (FK -> categories.id), name, slug
-- Optional columns left NULL / empty: short_description, description,
--   ingredients, allergens ('{}'), shelf_life_days
-- Note: Category assignments below can be updated anytime in Supabase.

WITH product_seed (
  category_slug,
  name,
  slug,
  display_order
) AS (
  VALUES
    ('traditional-sweets', 'Mysore Pak',  'mysore-pak',  10),
    ('traditional-sweets', 'Jangiri',     'jangiri',     20),
    ('traditional-sweets', 'Laddu',       'laddu',       30),
    ('traditional-sweets', 'Adhirasam',   'adhirasam',   40),
    ('traditional-sweets', 'Badusha',     'badusha',     50),
    ('traditional-sweets', 'Halwa',       'halwa',       60),
    ('milk-sweets',        'Gulab Jamun', 'gulab-jamun', 70),
    ('festive-specials',   'Kaju Katli',  'kaju-katli',  80),
    ('savoury-snacks',     'Mixture',     'mixture',     90),
    ('savoury-snacks',     'Murukku',     'murukku',    100)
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
  s.name,
  s.slug,
  NULL,        -- short_description (optional; add verified copy later)
  NULL,        -- description (optional; add verified copy later)
  NULL,        -- ingredients (optional; do not invent)
  '{}'::text[],-- allergens (empty until confirmed by kitchen)
  NULL,        -- shelf_life_days (optional; must be > 0 when set)
  true,        -- is_vegetarian (schema default)
  false,       -- is_featured (schema default)
  true,        -- is_available
  true,        -- is_active
  s.display_order
FROM product_seed s
JOIN public.categories c
  ON c.slug = s.category_slug
ON CONFLICT (slug) DO NOTHING;

COMMIT;

-- ============================================================================
-- VERIFICATION QUERY (Optional — run separately to confirm row counts)
-- ============================================================================
-- SELECT
--   (SELECT count(*) FROM public.categories)       AS categories_count,
--   (SELECT count(*) FROM public.products)         AS products_count,
--   (SELECT count(*) FROM public.product_variants) AS product_variants_count,
--   (SELECT count(*) FROM public.product_images)   AS product_images_count;

-- ============================================================================
-- TEMPLATE A: ADD VERIFIED PRODUCT VARIANTS (Weights & Prices)
-- ============================================================================
-- Required by schema:
--   - label:        non-blank text, unique per product (e.g. '250g', '500g', '1 kg')
--   - weight_grams: integer > 0 (cannot be NULL or 0)
--   - price_paise:  integer >= 0 (INR paise: ₹1 = 100 paise; e.g. ₹200 = 20000)
--   - is_default:   at most ONE true row per product (enforced by unique index)
--   - stock_quantity: leave NULL for made-fresh / untracked stock, or >= 0
--
-- Uncomment and replace <PLACEHOLDER> values with client-confirmed data only:
--
-- INSERT INTO public.product_variants (
--   product_id,
--   sku,
--   label,
--   weight_grams,
--   price_paise,
--   compare_at_price_paise,
--   stock_quantity,
--   is_default,
--   is_available,
--   display_order
-- )
-- SELECT
--   p.id,
--   NULL,                        -- optional unique SKU
--   v.label,
--   v.weight_grams,
--   v.price_paise,
--   NULL,                        -- optional compare_at_price_paise (>= price_paise)
--   NULL,                        -- NULL = untracked / made fresh to order
--   v.is_default,
--   true,
--   v.display_order
-- FROM (
--   VALUES
--     -- (product_slug, label, weight_grams, price_paise, is_default, display_order)
--     ('mysore-pak', '<REPLACE_LABEL>', <REPLACE_WEIGHT_GRAMS>, <REPLACE_PRICE_PAISE>, true, 10)
-- ) AS v(product_slug, label, weight_grams, price_paise, is_default, display_order)
-- JOIN public.products p
--   ON p.slug = v.product_slug
-- ON CONFLICT (product_id, label) DO NOTHING;

-- ============================================================================
-- TEMPLATE B: ADD VERIFIED PRODUCT IMAGES (After Uploading to Storage)
-- ============================================================================
-- Required by schema:
--   - image_url:  non-blank text
--   - alt_text:   non-blank text
--   - is_primary: at most ONE true row per product (enforced by unique index)
--
-- Uncomment and replace <PLACEHOLDER> values with real uploaded image URLs:
--
-- INSERT INTO public.product_images (
--   product_id,
--   image_url,
--   storage_path,
--   alt_text,
--   is_primary,
--   display_order
-- )
-- SELECT
--   p.id,
--   '<REPLACE_REAL_IMAGE_URL>',
--   NULL,                        -- optional Supabase Storage object path
--   p.name,
--   true,
--   10
-- FROM public.products p
-- WHERE p.slug = '<REPLACE_PRODUCT_SLUG>';

