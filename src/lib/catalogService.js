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
 * Normalizes a raw Supabase product row with its joined category,
 * sorted variants, and sorted images.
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

  const images = (Array.isArray(row.product_images) ? row.product_images : []).sort((a, b) => {
    if (a.is_primary !== b.is_primary) return a.is_primary ? -1 : 1;
    return a.display_order - b.display_order;
  });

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

