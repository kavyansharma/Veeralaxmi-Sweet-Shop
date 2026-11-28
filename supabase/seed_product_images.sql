-- ============================================================================
-- Veeralakshmi Sweet Stall — Product Photographs Seed (Local Public Assets)
-- ============================================================================
-- File:   supabase/seed_product_images.sql
-- Target: Supabase Dashboard -> SQL Editor (runs as postgres role)
--
-- Scope:
--   - Links all 10 existing products in public.products to their unique,
--     high-resolution product photographs stored locally under public/images/
--     so the storefront never depends on unreliable external image hosts.
--   - Wrapped in BEGIN / COMMIT and idempotent.
--   - Skips any product that already has at least one row in
--     public.product_images so future owner-uploaded Supabase Storage photos
--     are NEVER overwritten.
--   - Does NOT modify RLS policies, checkout RPC, auth, or security settings.
-- ============================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

WITH product_image_seed (
  product_slug,
  image_url,
  alt_text
) AS (
  VALUES
    ('mysore-pak',  '/images/mysore-pak.jpg',  'Freshly cut golden ghee Mysore Pak pieces served on a banana leaf and antique brass plate'),
    ('jangiri',     '/images/jangiri.jpg',     'Glossy saffron-orange South Indian Jangiri coils stacked on a hammered brass dish'),
    ('laddu',       '/images/laddu.jpg',       'Golden South Indian Boondi Laddus garnished with roasted cashews and raisins in a brass bowl'),
    ('adhirasam',   '/images/adhirasam.jpg',   'Traditional dark caramel Tamil Nadu Adhirasam discs arranged on a traditional plate'),
    ('badusha',     '/images/badusha.jpg',     'Flaky golden South Indian Badusha pastries topped with pistachios'),
    ('halwa',       '/images/halwa.jpg',       'Glossy dark amber South Indian wheat Halwa studded with roasted cashews on a fresh banana leaf'),
    ('gulab-jamun', '/images/gulab-jamun.jpg', 'Soft mahogany-brown Gulab Jamuns glistening in saffron-cardamom syrup inside a hammered brass bowl'),
    ('kaju-katli',  '/images/kaju-katli.jpg',  'Diamond-cut smooth ivory Kaju Katli garnished with edible silver leaf on a brass-rimmed platter'),
    ('mixture',     '/images/mixture.jpg',     'Traditional South Indian Madras Mixture with sev, peanuts, and curry leaves in an antique brass bowl'),
    ('murukku',     '/images/murukku.jpg',     'Hand-twisted golden crispy Tamil Nadu Murukku spirals seasoned with sesame and cumin')
)
INSERT INTO public.product_images (
  product_id,
  image_url,
  storage_path,
  alt_text,
  is_primary,
  display_order
)
SELECT
  p.id,
  s.image_url,
  NULL, -- storage_path (local public asset; set when migrating to Supabase Storage)
  s.alt_text,
  true,
  10
FROM product_image_seed s
JOIN public.products p
  ON p.slug = s.product_slug
WHERE NOT EXISTS (
  SELECT 1
  FROM public.product_images existing
  WHERE existing.product_id = p.id
);

COMMIT;

-- ============================================================================
-- OPTIONAL VERIFICATION QUERY (Run separately after COMMIT)
-- ============================================================================
-- SELECT
--   p.name AS product_name,
--   p.slug,
--   pi.image_url,
--   pi.is_primary,
--   pi.display_order
-- FROM public.products p
-- LEFT JOIN public.product_images pi ON pi.product_id = p.id
-- ORDER BY p.display_order ASC, pi.display_order ASC;

