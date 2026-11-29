import { supabase } from './supabase';

/**
 * Formats an integer paise amount into Indian Rupees (INR).
 * Returns null if the value is not a finite non-negative number.
 */
export function formatPricePaise(pricePaise) {
  if (typeof pricePaise !== 'number' || !Number.isFinite(pricePaise) || pricePaise < 0) {
    return null;
  }

  const rupees = pricePaise / 100;
  const hasFraction = pricePaise % 100 !== 0;

  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: hasFraction ? 2 : 0,
  }).format(rupees);
}

/**
 * Returns true when a variant (or SKU string) is marked as a provisional
 * TEST variant (SKU prefix "TEST-"), used to display test-price notices
 * and lock live order submission until final shop prices are loaded.
 */
export function isProvisionalTestVariant(variantOrSku) {
  const sku = typeof variantOrSku === 'string' ? variantOrSku : variantOrSku?.sku;
  return typeof sku === 'string' && /^TEST-/i.test(sku.trim());
}

/**
 * Returns true if any variant on a normalized product uses a provisional TEST- SKU.
 */
export function productHasProvisionalTestVariants(product) {
  return (
    Array.isArray(product?.allVariants) &&
    product.allVariants.some((v) => isProvisionalTestVariant(v))
  );
}

/**
 * Formats weight in grams into a readable label (e.g., 250g, 1 kg).
 */
export function formatWeightGrams(weightGrams) {
  if (typeof weightGrams !== 'number' || !Number.isFinite(weightGrams) || weightGrams <= 0) {
    return '';
  }
  if (weightGrams >= 1000 && weightGrams % 1000 === 0) {
    return `${weightGrams / 1000} kg`;
  }
  return `${weightGrams}g`;
}

/**
 * Verified local product photographs bundled under public/images/ for all
 * active and legacy catalogue items. Supabase public.product_images rows always
 * take priority when present (including photos uploaded by the admin); this map
 * provides crisp default photos whenever product_images has no custom uploads.
 */
const LOCAL_PRODUCT_IMAGES = {
  laddu: {
    image_url: '/images/laddu.jpg',
    alt_text:
      'Golden South Indian Boondi Laddus garnished with roasted cashews and raisins in a brass bowl',
  },
  'special-laddu': {
    image_url: '/images/special-laddu.jpg',
    alt_text:
      'Rich golden-saffron Special Laddus made with fine boondi pearls studded with cashews, pistachios, and melon seeds',
  },
  'malai-khaja': {
    image_url: '/images/malai-khaja.jpg',
    alt_text:
      'Syrup-glazed golden layered South Indian Malai Khaja pastries filled with creamy khoya',
  },
  'mysore-pak': {
    image_url: '/images/mysore-pak.jpg',
    alt_text:
      'Freshly cut golden Mysore Pak pieces served on a banana leaf and antique brass plate',
  },
  'ghee-mysore-pak': {
    image_url: '/images/ghee-mysore-pak.jpg',
    alt_text:
      'Soft, dense, golden-yellow pure Ghee Mysore Pak bars with a rich velvety ghee sheen',
  },
  'horlicks-mysore-pak': {
    image_url: '/images/horlicks-mysore-pak.jpg',
    alt_text:
      'Velvety pale malted-beige Horlicks Mysore Pak bars with a smooth fudge-like crumb',
  },
  'otta-mysore-pak': {
    image_url: '/images/otta-mysore-pak.jpg',
    alt_text:
      'Traditional crisp porous Otta Mysore Pak blocks with airy honeycomb texture and caramelized golden center',
  },
  dabbi: {
    image_url: '/images/dabbi.jpg',
    alt_text:
      'Smooth pale creamy-ivory South Indian Dabbi square fudge blocks with a delicate melt-in-the-mouth texture',
  },
  'milk-sweet': {
    image_url: '/images/milk-sweet.jpg',
    alt_text:
      'Thick slow-reduced pale-caramel South Indian Milk Sweet squares with fine grainy condensed-milk texture',
  },
  'kaju-katli': {
    image_url: '/images/kaju-katli.jpg',
    alt_text:
      'Diamond-cut smooth ivory Kaju Katli garnished with edible silver leaf on a brass-rimmed platter',
  },
  badusha: {
    image_url: '/images/badusha.jpg',
    alt_text: 'Flaky golden South Indian Badusha pastries topped with pistachios',
  },
  jalebi: {
    image_url: '/images/jalebi.jpg',
    alt_text:
      'Large crisp golden-saffron concentric Jalebi spiral coils glistening with sugar syrup',
  },
  'mini-jalebi': {
    image_url: '/images/mini-jalebi.jpg',
    alt_text:
      'Delicate bite-sized miniature crisp golden-amber Mini Jalebi spirals glazed in sugar syrup',
  },
  mixture: {
    image_url: '/images/mixture.jpg',
    alt_text:
      'Traditional South Indian Madras Mixture with sev, peanuts, and curry leaves in an antique brass bowl',
  },
  murukku: {
    image_url: '/images/murukku.jpg',
    alt_text:
      'Hand-twisted golden crispy Tamil Nadu Murukku spirals seasoned with sesame and cumin',
  },
  // Legacy inactive catalogue items preserved for historical order references
  jangiri: {
    image_url: '/images/jangiri.jpg',
    alt_text: 'Glossy saffron-orange South Indian Jangiri coils stacked on a hammered brass dish',
  },
  adhirasam: {
    image_url: '/images/adhirasam.jpg',
    alt_text: 'Traditional dark caramel Tamil Nadu Adhirasam discs arranged on a traditional plate',
  },
  halwa: {
    image_url: '/images/halwa.jpg',
    alt_text:
      'Glossy dark amber South Indian wheat Halwa studded with roasted cashews on a fresh banana leaf',
  },
  'gulab-jamun': {
    image_url: '/images/gulab-jamun.jpg',
    alt_text:
      'Soft mahogany-brown Gulab Jamuns glistening in saffron-cardamom syrup inside a hammered brass bowl',
  },
};

/**
 * Normalizes a raw Supabase product row with its joined category,
 * sorted variants, and sorted images (with local public/images/ fallback).
 */
function normalizeProduct(row) {
  const rawCategory = Array.isArray(row.categories) ? row.categories[0] : row.categories;

  const variants = (Array.isArray(row.product_variants) ? row.product_variants : [])
    .filter((v) => v && v.is_available === true && (v.stock_quantity === null || v.stock_quantity > 0))
    .sort((a, b) => {
      if (a.display_order !== b.display_order) return a.display_order - b.display_order;
      return a.weight_grams - b.weight_grams;
    });

  const allVariants = (Array.isArray(row.product_variants) ? row.product_variants : []).sort(
    (a, b) => {
      if (a.display_order !== b.display_order) return a.display_order - b.display_order;
      return a.weight_grams - b.weight_grams;
    }
  );

  const defaultVariant =
    variants.find((v) => v.is_default) ||
    variants[0] ||
    allVariants.find((v) => v.is_default) ||
    allVariants[0] ||
    null;

  const dbImages = (Array.isArray(row.product_images) ? row.product_images : []).sort((a, b) => {
    if (a.is_primary !== b.is_primary) return a.is_primary ? -1 : 1;
    return a.display_order - b.display_order;
  });

  const localFallback = row.slug ? LOCAL_PRODUCT_IMAGES[row.slug] : null;
  const images =
    dbImages.length > 0
      ? dbImages
      : localFallback
        ? [
            {
              id: `local-${row.slug}`,
              product_id: row.id,
              image_url: localFallback.image_url,
              storage_path: null,
              alt_text: localFallback.alt_text,
              is_primary: true,
              display_order: 10,
            },
          ]
        : [];

  const primaryImage = images[0] || null;

  return {
    id: row.id,
    categoryId: row.category_id,
    category: rawCategory
      ? {
          id: rawCategory.id,
          name: rawCategory.name,
          slug: rawCategory.slug,
          description: rawCategory.description || null,
          displayOrder: rawCategory.display_order ?? 0,
        }
      : null,
    name: row.name,
    slug: row.slug,
    shortDescription: row.short_description || '',
    description: row.description || '',
    ingredients: row.ingredients || '',
    allergens: Array.isArray(row.allergens) ? row.allergens : [],
    shelfLifeDays: row.shelf_life_days ?? null,
    isVegetarian: row.is_vegetarian !== false,
    isFeatured: Boolean(row.is_featured),
    isAvailable: Boolean(row.is_available),
    isActive: Boolean(row.is_active),
    displayOrder: row.display_order ?? 0,
    variants,
    allVariants,
    defaultVariant,
    images,
    primaryImage,
  };
}

const PRODUCT_SELECT = `
  id,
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
  display_order,
  categories!inner (
    id,
    name,
    slug,
    description,
    display_order,
    is_active
  ),
  product_variants (
    id,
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
  ),
  product_images (
    id,
    product_id,
    image_url,
    storage_path,
    alt_text,
    is_primary,
    display_order
  )
`;

/**
 * Fetches active categories and active, available products with their
 * variants and images from Supabase.
 */
export async function fetchStoreCatalog() {
  const [categoriesResult, productsResult] = await Promise.all([
    supabase
      .from('categories')
      .select('id, name, slug, description, display_order')
      .eq('is_active', true)
      .order('display_order', { ascending: true })
      .order('name', { ascending: true }),
    supabase
      .from('products')
      .select(PRODUCT_SELECT)
      .eq('is_active', true)
      .eq('is_available', true)
      .eq('categories.is_active', true)
      .order('display_order', { ascending: true })
      .order('name', { ascending: true }),
  ]);

  if (categoriesResult.error) {
    throw new Error(`Unable to load categories: ${categoriesResult.error.message}`);
  }

  if (productsResult.error) {
    throw new Error(`Unable to load products: ${productsResult.error.message}`);
  }

  const categories = (categoriesResult.data || []).map((cat) => ({
    id: cat.id,
    name: cat.name,
    slug: cat.slug,
    description: cat.description || '',
    displayOrder: cat.display_order ?? 0,
  }));

  const products = (productsResult.data || []).map(normalizeProduct);

  return { categories, products };
}

/**
 * Fetches a single active & available product by slug from Supabase.
 * Returns null if the product does not exist or is inactive/unavailable.
 */
export async function fetchProductBySlug(slug) {
  if (!slug || typeof slug !== 'string') {
    return null;
  }

  const { data, error } = await supabase
    .from('products')
    .select(PRODUCT_SELECT)
    .eq('slug', slug)
    .eq('is_active', true)
    .eq('is_available', true)
    .eq('categories.is_active', true)
    .maybeSingle();

  if (error) {
    throw new Error(`Unable to load product details: ${error.message}`);
  }

  return data ? normalizeProduct(data) : null;
}

/**
 * Fetches public singleton store metadata (including whatsapp_number) from Supabase.
 */
export async function fetchPublicStoreSettings() {
  const { data, error } = await supabase
    .from('store_settings')
    .select(
      'store_name, tagline, contact_phone, whatsapp_number, address_text, opening_hours_text, is_accepting_orders'
    )
    .eq('singleton_key', true)
    .maybeSingle();

  if (error) {
    throw new Error(`Unable to load store settings: ${error.message}`);
  }

  return data || null;
}

