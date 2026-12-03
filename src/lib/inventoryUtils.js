/**
 * Pure weight-based inventory calculation utilities shared between the
 * Veeralakshmi Sweet Stall storefront, cart, and admin inventory dashboard.
 *
 * All weights are stored in integer grams (1000 g = 1 kg) to eliminate
 * floating-point drift across mixed pack sizes (250g, 500g, 1kg, etc.).
 */

export const MAX_PACK_QTY_PER_ORDER = 100;

/**
 * Converts a kilogram input (number or string) to integer grams.
 * Returns NaN if the input is not a valid finite number.
 */
export function kgToGrams(kgInput) {
  if (kgInput === '' || kgInput === null || kgInput === undefined) return NaN;
  const num = Number(kgInput);
  if (!Number.isFinite(num)) return NaN;
  return Math.round(num * 1000);
}

/**
 * Converts integer grams to kilograms as a JS number.
 */
export function gramsToKg(grams) {
  const num = Number(grams);
  if (!Number.isFinite(num)) return 0;
  return num / 1000;
}

/**
 * Formats integer grams into a clean kilogram string (e.g. "0 kg", "0.5 kg", "1.25 kg", "12 kg").
 */
export function formatKgFromGrams(grams, { showSign = false } = {}) {
  const num = Number(grams);
  if (!Number.isFinite(num)) return '0 kg';
  const absKg = Math.abs(num) / 1000;
  const formatted = Number(absKg.toFixed(3)).toString();
  if (num < 0) return `-${formatted} kg`;
  if (showSign && num > 0) return `+${formatted} kg`;
  return `${formatted} kg`;
}

/**
 * Computes total ordered weight in grams for an order line item.
 * Examples:
 *   2 x 250g = 500g (0.5 kg)
 *   3 x 500g = 1500g (1.5 kg)
 *   2 x 1000g = 2000g (2 kg)
 */
export function calculateOrderItemWeightGrams(weightGrams, quantity) {
  const w = Math.floor(Number(weightGrams) || 0);
  const q = Math.floor(Number(quantity) || 0);
  if (w <= 0 || q <= 0) return 0;
  return w * q;
}

/**
 * Aggregates total weight in grams per product_id across an array of items
 * (supports both cart items and database order_items snapshots).
 */
export function aggregateWeightGramsByProduct(items = []) {
  const totals = new Map();
  for (const item of items) {
    if (!item) continue;
    const productId = item.productId || item.product_id;
    const weightGrams = item.weightGrams ?? item.weight_grams_snapshot ?? item.weight_grams ?? 0;
    const quantity = item.quantity ?? 0;
    if (!productId) continue;
    const grams = calculateOrderItemWeightGrams(weightGrams, quantity);
    if (grams <= 0) continue;
    totals.set(productId, (totals.get(productId) || 0) + grams);
  }
  return totals;
}

/**
 * Computes available stock in grams cleanly from physical & allocated grams.
 */
export function getAvailableStockGrams(product) {
  if (!product) return 0;
  if (typeof product.availableStockGrams === 'number' && Number.isFinite(product.availableStockGrams)) {
    return Math.max(0, product.availableStockGrams);
  }
  if (typeof product.available_stock_grams === 'number' && Number.isFinite(product.available_stock_grams)) {
    return Math.max(0, product.available_stock_grams);
  }
  const physical = Number(product.physicalStockGrams ?? product.physical_stock_grams ?? 0);
  const allocated = Number(product.allocatedStockGrams ?? product.allocated_stock_grams ?? 0);
  return Math.max(0, physical - allocated);
}

/**
 * Returns the smallest active pack weight in grams for a product (defaults to 1g if none).
 */
export function getSmallestActivePackGrams(product) {
  const variants = product?.allVariants || product?.product_variants || product?.variants || [];
  const weights = variants
    .filter((v) => v && v.is_available !== false && Number(v.weight_grams) > 0)
    .map((v) => Number(v.weight_grams));
  return weights.length > 0 ? Math.min(...weights) : 1;
}

/**
 * Computes the maximum number of packs a customer can order for a specific
 * product variant, respecting both product-level weight inventory and any
 * legacy per-variant stock_quantity cap.
 */
export function getVariantMaxOrderablePacks(product, variant, otherCartGramsForProduct = 0) {
  if (!product || !variant) return 0;
  const isActive = product.isActive ?? product.is_active ?? true;
  const isAvailable = product.isAvailable ?? product.is_available ?? true;
  if (!isActive || !variant.is_available) return 0;

  let cap = MAX_PACK_QTY_PER_ORDER;

  const isTracked = Boolean(product.inventoryTracked ?? product.inventory_tracked);
  if (isTracked) {
    const availableGrams = getAvailableStockGrams(product);
    const remainingGrams = Math.max(0, availableGrams - Math.max(0, Number(otherCartGramsForProduct) || 0));
    const packWeight = Number(variant.weight_grams) || 0;
    if (packWeight <= 0) return 0;
    cap = Math.min(cap, Math.floor(remainingGrams / packWeight));
  } else if (!isAvailable) {
    return 0;
  }

  if (variant.stock_quantity !== null && variant.stock_quantity !== undefined) {
    const varCap = Math.max(0, Math.floor(Number(variant.stock_quantity) || 0));
    cap = Math.min(cap, varCap);
  }

  return Math.max(0, cap);
}

/**
 * Returns normalized stock status metadata for Admin Inventory and Storefront.
 * Codes: 'available' | 'low_stock' | 'out_of_stock' | 'untracked'
 */
export function getProductStockStatus(product) {
  if (!product) {
    return { code: 'out_of_stock', label: 'Out of Stock' };
  }

  const isTracked = Boolean(product.inventoryTracked ?? product.inventory_tracked);
  const isAvailable = product.isAvailable ?? product.is_available ?? true;

  if (!isTracked) {
    if (!isAvailable) {
      return { code: 'out_of_stock', label: 'Out of Stock' };
    }
    return { code: 'untracked', label: 'Not Tracked' };
  }

  const availableGrams = getAvailableStockGrams(product);
  const minPackGrams = getSmallestActivePackGrams(product);
  const thresholdGrams = Number(
    product.lowStockThresholdGrams ?? product.low_stock_threshold_grams ?? 2000
  );

  if (availableGrams <= 0 || availableGrams < minPackGrams) {
    return { code: 'out_of_stock', label: 'Out of Stock' };
  }

  if (availableGrams <= thresholdGrams) {
    return { code: 'low_stock', label: 'Low Stock' };
  }

  return { code: 'available', label: 'Available' };
}

/**
 * Human-readable labels for inventory_movements.movement_type values.
 */
export const MOVEMENT_TYPE_META = {
  stock_added: {
    label: 'Stock Added',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  order_deducted: {
    label: 'Order Completed',
    badgeClass: 'bg-maroon/10 text-maroon border-maroon/30',
  },
  manual_adjustment: {
    label: 'Manual Adjustment',
    badgeClass: 'bg-amber-50 text-amber-900 border-amber-300',
  },
  order_cancelled_release: {
    label: 'Cancellation Release',
    badgeClass: 'bg-sky-50 text-sky-900 border-sky-200',
  },
  order_allocated: {
    label: 'Order Allocated',
    badgeClass: 'bg-ivory text-burgundy border-gold/45',
  },
};

