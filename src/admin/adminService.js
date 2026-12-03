import { supabase } from '../lib/supabase';
import { kgToGrams } from '../lib/inventoryUtils';

export const PRODUCT_IMAGES_BUCKET = 'product-images';
export const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

/**
 * Valid order status transitions matching public.guard_order_integrity()
 * and orders_pickup_cannot_be_out_for_delivery constraint.
 */
export function getPermittedNextStatuses(currentStatus, fulfillmentType) {
  switch (currentStatus) {
    case 'pending':
      return ['confirmed', 'cancelled'];
    case 'confirmed':
      return ['preparing', 'cancelled'];
    case 'preparing':
      return ['ready', 'cancelled'];
    case 'ready':
      return fulfillmentType === 'pickup'
        ? ['completed', 'cancelled']
        : ['out_for_delivery', 'completed', 'cancelled'];
    case 'out_for_delivery':
      return ['completed', 'cancelled'];
    default:
      return [];
  }
}

export function slugifyText(input) {
  return String(input || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function rupeesToPaise(rupeesInput) {
  if (rupeesInput === '' || rupeesInput === null || rupeesInput === undefined) return null;
  const num = Number(rupeesInput);
  if (!Number.isFinite(num) || num < 0) return NaN;
  return Math.round(num * 100);
}

export function paiseToRupeesInput(paise) {
  if (paise === null || paise === undefined || !Number.isFinite(Number(paise))) return '';
  const rupees = Number(paise) / 100;
  return Number.isInteger(rupees) ? String(rupees) : rupees.toFixed(2);
}

function mapSupabaseError(error, fallback) {
  if (!error) return fallback;
  const msg = error.message || fallback;
  if (/permission denied/i.test(msg)) {
    return `${msg} — Please ensure the additive admin GRANT migration (20261129010000_admin_dashboard_grants.sql) has been applied in Supabase SQL Editor.`;
  }
  if (/row-level security/i.test(msg)) {
    return `Access denied by database security policy: your admin role does not have permission for this action.`;
  }
  return msg;
}

// ============================================================================
// ADMIN IDENTITY & OVERVIEW
// ============================================================================

export async function fetchOwnAdminProfile(authUserId) {
  if (!authUserId) return null;
  const { data, error } = await supabase
    .from('admin_profiles')
    .select('id, auth_user_id, full_name, role, phone, is_active, created_at')
    .eq('auth_user_id', authUserId)
    .maybeSingle();

  if (error) {
    throw new Error(mapSupabaseError(error, 'Unable to verify admin profile.'));
  }

  return data || null;
}

export async function fetchAdminOverviewMetrics() {
  const [ordersRes, productsRes, variantsRes] = await Promise.all([
    supabase
      .from('orders')
      .select('id, order_number, customer_name, customer_phone, status, payment_status, fulfillment_type, total_paise, placed_at')
      .order('placed_at', { ascending: false }),
    supabase.from('products').select('*'),
    supabase.from('product_variants').select('id, sku'),
  ]);

  if (ordersRes.error) throw new Error(mapSupabaseError(ordersRes.error, 'Failed to load orders.'));
  if (productsRes.error) {
    throw new Error(mapSupabaseError(productsRes.error, 'Failed to load products.'));
  }
  if (variantsRes.error) {
    throw new Error(mapSupabaseError(variantsRes.error, 'Failed to load product variants.'));
  }

  const orders = ordersRes.data || [];
  const products = productsRes.data || [];
  const variants = variantsRes.data || [];

  const testVariantCount = variants.filter(
    (v) => typeof v.sku === 'string' && /^TEST-/i.test(v.sku.trim())
  ).length;

  const activeProducts = products.filter((p) => p.is_active);
  const lowStockProducts = activeProducts.filter(
    (p) =>
      p.inventory_tracked &&
      Number(p.available_stock_grams ?? 0) > 0 &&
      Number(p.available_stock_grams ?? 0) <= Number(p.low_stock_threshold_grams ?? 2000)
  ).length;
  const outOfStockProducts = activeProducts.filter(
    (p) => (p.inventory_tracked && Number(p.available_stock_grams ?? 0) <= 0) || !p.is_available
  ).length;

  return {
    totalOrders: orders.length,
    pendingOrders: orders.filter((o) => o.status === 'pending').length,
    confirmedOrders: orders.filter((o) => o.status === 'confirmed').length,
    completedOrders: orders.filter((o) => o.status === 'completed').length,
    totalProducts: products.length,
    unavailableProducts: products.filter((p) => !p.is_active || !p.is_available).length,
    lowStockProducts,
    outOfStockProducts,
    testVariantCount,
    recentOrders: orders.slice(0, 6),
  };
}

// ============================================================================
// CATEGORIES & PRODUCTS
// ============================================================================

export async function fetchAdminCatalogData() {
  const [catRes, prodRes] = await Promise.all([
    supabase
      .from('categories')
      .select('id, name, slug, description, display_order, is_active')
      .order('display_order', { ascending: true })
      .order('name', { ascending: true }),
    supabase
      .from('products')
      .select(
        `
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
        created_at,
        updated_at,
        categories ( id, name, slug, is_active ),
        product_variants (
          id, product_id, sku, label, weight_grams, price_paise,
          compare_at_price_paise, stock_quantity, is_default, is_available, display_order
        ),
        product_images (
          id, product_id, image_url, storage_path, alt_text, is_primary, display_order
        )
      `
      )
      .order('display_order', { ascending: true })
      .order('name', { ascending: true }),
  ]);

  if (catRes.error) throw new Error(mapSupabaseError(catRes.error, 'Failed to load categories.'));
  if (prodRes.error) throw new Error(mapSupabaseError(prodRes.error, 'Failed to load products.'));

  const products = (prodRes.data || []).map((row) => ({
    ...row,
    product_variants: [...(row.product_variants || [])].sort(
      (a, b) => a.display_order - b.display_order || a.weight_grams - b.weight_grams
    ),
    product_images: [...(row.product_images || [])].sort(
      (a, b) => Number(b.is_primary) - Number(a.is_primary) || a.display_order - b.display_order
    ),
  }));

  return {
    categories: catRes.data || [],
    products,
  };
}

export async function createProduct(payload) {
  const { data, error } = await supabase
    .from('products')
    .insert({
      category_id: payload.category_id,
      name: payload.name.trim(),
      slug: payload.slug.trim(),
      short_description: payload.short_description?.trim() || null,
      description: payload.description?.trim() || null,
      ingredients: payload.ingredients?.trim() || null,
      allergens: payload.allergens || [],
      shelf_life_days: payload.shelf_life_days ? Number(payload.shelf_life_days) : null,
      is_vegetarian: payload.is_vegetarian !== false,
      is_featured: Boolean(payload.is_featured),
      is_available: payload.is_available !== false,
      is_active: payload.is_active !== false,
      display_order: Number(payload.display_order) || 0,
    })
    .select()
    .single();

  if (error) throw new Error(mapSupabaseError(error, 'Failed to create product.'));
  return data;
}

export async function updateProduct(productId, payload) {
  const { data, error } = await supabase
    .from('products')
    .update(payload)
    .eq('id', productId)
    .select()
    .single();

  if (error) throw new Error(mapSupabaseError(error, 'Failed to update product.'));
  return data;
}

// ============================================================================
// PRODUCT VARIANTS (Weights, Prices, SKUs, Stock, Default)
// ============================================================================

export async function saveProductVariant(productId, variantPayload, variantId = null) {
  const row = {
    product_id: productId,
    sku: variantPayload.sku?.trim() || null,
    label: variantPayload.label.trim(),
    weight_grams: Number(variantPayload.weight_grams),
    price_paise: Number(variantPayload.price_paise),
    compare_at_price_paise:
      variantPayload.compare_at_price_paise !== null &&
      variantPayload.compare_at_price_paise !== undefined
        ? Number(variantPayload.compare_at_price_paise)
        : null,
    stock_quantity:
      variantPayload.stock_quantity === '' ||
      variantPayload.stock_quantity === null ||
      variantPayload.stock_quantity === undefined
        ? null
        : Number(variantPayload.stock_quantity),
    is_default: Boolean(variantPayload.is_default),
    is_available: variantPayload.is_available !== false,
    display_order: Number(variantPayload.display_order) || 0,
  };

  // Respect partial unique index idx_product_variants_one_default before setting a new default
  if (row.is_default) {
    const clearQuery = supabase
      .from('product_variants')
      .update({ is_default: false })
      .eq('product_id', productId)
      .eq('is_default', true);
    if (variantId) clearQuery.neq('id', variantId);
    const { error: clearErr } = await clearQuery;
    if (clearErr) {
      throw new Error(mapSupabaseError(clearErr, 'Failed to update default variant flag.'));
    }
  }

  if (variantId) {
    const { data, error } = await supabase
      .from('product_variants')
      .update(row)
      .eq('id', variantId)
      .select()
      .single();
    if (error) throw new Error(mapSupabaseError(error, 'Failed to update variant.'));
    return data;
  }

  const { data, error } = await supabase
    .from('product_variants')
    .insert(row)
    .select()
    .single();
  if (error) throw new Error(mapSupabaseError(error, 'Failed to add variant.'));
  return data;
}

export async function setDefaultVariant(productId, variantId) {
  const { error: clearErr } = await supabase
    .from('product_variants')
    .update({ is_default: false })
    .eq('product_id', productId)
    .eq('is_default', true);
  if (clearErr) throw new Error(mapSupabaseError(clearErr, 'Failed to clear previous default.'));

  const { error } = await supabase
    .from('product_variants')
    .update({ is_default: true })
    .eq('id', variantId);
  if (error) throw new Error(mapSupabaseError(error, 'Failed to set default variant.'));
}

export async function deleteProductVariant(variantId) {
  // Check historical order_items references first to protect order traceability
  const { count, error: refErr } = await supabase
    .from('order_items')
    .select('id', { count: 'exact', head: true })
    .eq('product_variant_id', variantId);

  if (refErr) {
    throw new Error(mapSupabaseError(refErr, 'Unable to verify historical order references.'));
  }

  if ((count || 0) > 0) {
    throw new Error(
      `This variant is referenced by ${count} historical order item(s) and cannot be deleted. Mark it as Unavailable instead.`
    );
  }

  const { error } = await supabase.from('product_variants').delete().eq('id', variantId);
  if (error) throw new Error(mapSupabaseError(error, 'Failed to delete variant.'));
}

// ============================================================================
// PRODUCT IMAGES (Validated Upload to Supabase Storage + Replace/Reorder/Remove)
// ============================================================================

export function validateImageFile(file) {
  if (!file) return 'Please choose an image file.';
  if (!ALLOWED_IMAGE_MIME_TYPES.includes(file.type)) {
    return 'Only JPEG, PNG, and WebP images are permitted.';
  }
  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    return 'Image file size must be 5 MB or smaller.';
  }
  return null;
}

function sanitizeFilename(name) {
  const parts = String(name || 'image.jpg').split('.');
  const ext = (parts.pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  const base = parts
    .join('-')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `${base || 'sweet'}-${Date.now()}.${ext}`;
}

export async function uploadProductImage({
  productId,
  productSlug,
  file,
  altText,
  isPrimary,
  displayOrder,
  replaceImage = null,
}) {
  const fileError = validateImageFile(file);
  if (fileError) throw new Error(fileError);

  const safeFile = sanitizeFilename(file.name);
  const storagePath = `products/${productSlug || productId}/${safeFile}`;

  const { error: uploadErr } = await supabase.storage
    .from(PRODUCT_IMAGES_BUCKET)
    .upload(storagePath, file, {
      cacheControl: '3600',
      upsert: false,
      contentType: file.type,
    });

  if (uploadErr) {
    const msg = uploadErr.message || 'Image upload failed.';
    if (/bucket not found/i.test(msg)) {
      throw new Error(
        `Supabase Storage bucket "${PRODUCT_IMAGES_BUCKET}" was not found. Create it in Supabase Storage with public read and manager/owner write policies first.`
      );
    }
    throw new Error(mapSupabaseError(uploadErr, 'Failed to upload image to Supabase Storage.'));
  }

  const { data: pubData } = supabase.storage.from(PRODUCT_IMAGES_BUCKET).getPublicUrl(storagePath);
  const imageUrl = pubData?.publicUrl;
  if (!imageUrl) {
    throw new Error('Could not resolve public URL for uploaded image.');
  }

  if (replaceImage) {
    const { data, error } = await supabase
      .from('product_images')
      .update({
        image_url: imageUrl,
        storage_path: storagePath,
        alt_text: altText?.trim() || replaceImage.alt_text,
      })
      .eq('id', replaceImage.id)
      .select()
      .single();

    if (error) {
      await supabase.storage.from(PRODUCT_IMAGES_BUCKET).remove([storagePath]).catch(() => {});
      throw new Error(mapSupabaseError(error, 'Failed to update product image record.'));
    }

    if (replaceImage.storage_path) {
      await supabase.storage
        .from(PRODUCT_IMAGES_BUCKET)
        .remove([replaceImage.storage_path])
        .catch(() => {});
    }
    return data;
  }

  if (isPrimary) {
    await supabase
      .from('product_images')
      .update({ is_primary: false })
      .eq('product_id', productId)
      .eq('is_primary', true);
  }

  const { data, error } = await supabase
    .from('product_images')
    .insert({
      product_id: productId,
      image_url: imageUrl,
      storage_path: storagePath,
      alt_text: altText?.trim() || productSlug || 'Product image',
      is_primary: Boolean(isPrimary),
      display_order: Number(displayOrder) || 10,
    })
    .select()
    .single();

  if (error) {
    await supabase.storage.from(PRODUCT_IMAGES_BUCKET).remove([storagePath]).catch(() => {});
    throw new Error(mapSupabaseError(error, 'Failed to save product image record.'));
  }

  return data;
}

export async function setPrimaryProductImage(productId, imageId) {
  const { error: clearErr } = await supabase
    .from('product_images')
    .update({ is_primary: false })
    .eq('product_id', productId)
    .eq('is_primary', true);
  if (clearErr) throw new Error(mapSupabaseError(clearErr, 'Failed to update primary image.'));

  const { error } = await supabase
    .from('product_images')
    .update({ is_primary: true })
    .eq('id', imageId);
  if (error) throw new Error(mapSupabaseError(error, 'Failed to set primary image.'));
}

export async function reorderProductImages(orderedImages) {
  const updates = orderedImages.map((img, idx) =>
    supabase
      .from('product_images')
      .update({ display_order: (idx + 1) * 10 })
      .eq('id', img.id)
  );
  const results = await Promise.all(updates);
  const failed = results.find((r) => r.error);
  if (failed?.error) {
    throw new Error(mapSupabaseError(failed.error, 'Failed to reorder product images.'));
  }
}

export async function removeProductImage(image) {
  const { error } = await supabase.from('product_images').delete().eq('id', image.id);
  if (error) throw new Error(mapSupabaseError(error, 'Failed to remove product image.'));

  if (image.storage_path) {
    await supabase.storage
      .from(PRODUCT_IMAGES_BUCKET)
      .remove([image.storage_path])
      .catch(() => {});
  }
}

// ============================================================================
// ORDERS, ITEMS, PAYMENTS & AUDIT EVENTS
// ============================================================================

export async function fetchAdminOrders() {
  const { data, error } = await supabase
    .from('orders')
    .select(
      `
      *,
      delivery_zones ( id, name, estimated_delivery_text ),
      order_items (
        id, product_id, product_variant_id,
        product_name_snapshot, variant_label_snapshot,
        weight_grams_snapshot, unit_price_paise_snapshot,
        quantity, line_total_paise, item_notes, created_at
      ),
      payments (
        id, amount_paise, currency, method, provider, status,
        verification_source, paid_at, refunded_amount_paise, created_at
      ),
      order_events (
        id, event_type, from_status, to_status, actor_type,
        is_customer_visible, description, created_at
      )
    `
    )
    .order('placed_at', { ascending: false });

  if (error) throw new Error(mapSupabaseError(error, 'Failed to load orders.'));

  return (data || []).map((order) => ({
    ...order,
    order_items: [...(order.order_items || [])].sort(
      (a, b) => new Date(a.created_at) - new Date(b.created_at)
    ),
    order_events: [...(order.order_events || [])].sort(
      (a, b) => new Date(b.created_at) - new Date(a.created_at)
    ),
  }));
}

export async function updateOrderStatus(orderId, nextStatus, cancellationReason = null) {
  // Prefer the atomic, idempotent RPC (20261203000000_inventory_management.sql)
  // which prevents duplicate stock deductions on repeated Completed clicks.
  const rpcRes = await supabase.rpc('admin_update_order_status', {
    p_order_id: orderId,
    p_next_status: nextStatus,
    p_cancellation_reason: cancellationReason?.trim() || null,
  });

  if (!rpcRes.error && rpcRes.data) {
    return rpcRes.data;
  }

  // Graceful backward compatibility if the inventory migration has not yet been
  // applied in Supabase SQL Editor.
  if (rpcRes.error && rpcRes.error.code !== 'PGRST202') {
    throw new Error(mapSupabaseError(rpcRes.error, 'Failed to update order status.'));
  }

  const payload = { status: nextStatus };
  if (nextStatus === 'cancelled' && cancellationReason?.trim()) {
    payload.cancellation_reason = cancellationReason.trim();
  }

  const { data, error } = await supabase
    .from('orders')
    .update(payload)
    .eq('id', orderId)
    .select('id, status, confirmed_at, completed_at, cancelled_at, cancellation_reason')
    .single();

  if (error) throw new Error(mapSupabaseError(error, 'Failed to update order status.'));
  return data;
}

export async function appendOrderAdminNote(
  orderId,
  description,
  isCustomerVisible = false,
  actor = {}
) {
  const text = description?.trim();
  if (!text) throw new Error('Note text cannot be empty.');

  const { data, error } = await supabase
    .from('order_events')
    .insert({
      order_id: orderId,
      event_type: 'note_added',
      actor_type: 'admin',
      actor_admin_id: actor.adminProfileId || null,
      actor_user_id: actor.userId || null,
      is_customer_visible: Boolean(isCustomerVisible),
      description: text,
    })
    .select()
    .single();

  if (error) throw new Error(mapSupabaseError(error, 'Failed to add order note.'));
  return data;
}

// ============================================================================
// STORE SETTINGS & DELIVERY ZONES
// ============================================================================

export async function fetchAdminSettingsAndZones() {
  const [settingsRes, zonesRes] = await Promise.all([
    supabase
      .from('store_settings')
      .select('*')
      .eq('singleton_key', true)
      .maybeSingle(),
    supabase
      .from('delivery_zones')
      .select(
        `
        id, name, postal_codes, delivery_fee_paise, min_order_paise,
        free_delivery_threshold_paise, estimated_delivery_text,
        is_active, display_order, updated_at
      `
      )
      .order('display_order', { ascending: true })
      .order('name', { ascending: true }),
  ]);

  if (settingsRes.error) {
    throw new Error(mapSupabaseError(settingsRes.error, 'Failed to load store settings.'));
  }
  if (zonesRes.error) {
    throw new Error(mapSupabaseError(zonesRes.error, 'Failed to load delivery zones.'));
  }

  return {
    settings: settingsRes.data || null,
    zones: zonesRes.data || [],
  };
}

export async function updateStoreSettings(settingsId, payload) {
  const updateBody = {
    store_name: payload.store_name.trim(),
    tagline: payload.tagline.trim(),
    contact_phone: payload.contact_phone?.trim() || null,
    whatsapp_number: payload.whatsapp_number?.trim() || null,
    contact_email: payload.contact_email?.trim() || null,
    address_text: payload.address_text?.trim() || null,
    opening_hours_text: payload.opening_hours_text?.trim() || null,
    google_maps_embed_url: payload.google_maps_embed_url?.trim() || null,
    google_maps_directions_url: payload.google_maps_directions_url?.trim() || null,
    instagram_url: payload.instagram_url?.trim() || null,
    facebook_url: payload.facebook_url?.trim() || null,
    is_accepting_orders: Boolean(payload.is_accepting_orders),
    min_order_paise: Number(payload.min_order_paise) || 0,
    default_delivery_fee_paise: Number(payload.default_delivery_fee_paise) || 0,
  };

  if (
    payload.includeRoadDeliveryFields &&
    Number.isFinite(Number(payload.store_latitude)) &&
    Number.isFinite(Number(payload.store_longitude)) &&
    Number.isFinite(Number(payload.max_delivery_distance_km))
  ) {
    updateBody.store_latitude = Number(payload.store_latitude);
    updateBody.store_longitude = Number(payload.store_longitude);
    updateBody.max_delivery_distance_km = Number(payload.max_delivery_distance_km);
  }

  const { data, error } = await supabase
    .from('store_settings')
    .update(updateBody)
    .eq('id', settingsId)
    .select()
    .single();

  if (error) throw new Error(mapSupabaseError(error, 'Failed to save store settings.'));
  return data;
}

export async function saveDeliveryZone(payload, zoneId = null) {
  const row = {
    name: payload.name.trim(),
    postal_codes: payload.postal_codes || [],
    delivery_fee_paise: Number(payload.delivery_fee_paise) || 0,
    min_order_paise: Number(payload.min_order_paise) || 0,
    free_delivery_threshold_paise:
      payload.free_delivery_threshold_paise === null ||
      payload.free_delivery_threshold_paise === undefined
        ? null
        : Number(payload.free_delivery_threshold_paise),
    estimated_delivery_text: payload.estimated_delivery_text?.trim() || null,
    is_active: payload.is_active !== false,
    display_order: Number(payload.display_order) || 0,
  };

  if (zoneId) {
    const { data, error } = await supabase
      .from('delivery_zones')
      .update(row)
      .eq('id', zoneId)
      .select()
      .single();
    if (error) throw new Error(mapSupabaseError(error, 'Failed to update delivery zone.'));
    return data;
  }

  const { data, error } = await supabase
    .from('delivery_zones')
    .insert(row)
    .select()
    .single();
  if (error) throw new Error(mapSupabaseError(error, 'Failed to create delivery zone.'));
  return data;
}

export async function deleteDeliveryZone(zoneId) {
  const { error } = await supabase.from('delivery_zones').delete().eq('id', zoneId);
  if (error) throw new Error(mapSupabaseError(error, 'Failed to delete delivery zone.'));
}

// ============================================================================
// INVENTORY MANAGEMENT (Weight-Based Stock & Movement History)
// ============================================================================

export async function fetchAdminInventory() {
  const { data, error } = await supabase
    .from('products')
    .select(
      `
      *,
      categories ( id, name, slug, is_active ),
      product_variants (
        id, product_id, sku, label, weight_grams, price_paise,
        stock_quantity, is_default, is_available, display_order
      ),
      product_images (
        id, product_id, image_url, storage_path, alt_text, is_primary, display_order
      )
    `
    )
    .order('is_active', { ascending: false })
    .order('display_order', { ascending: true })
    .order('name', { ascending: true });

  if (error) throw new Error(mapSupabaseError(error, 'Failed to load inventory.'));

  const rows = data || [];
  const schemaReady =
    rows.length === 0 ? true : 'inventory_tracked' in rows[0] && 'physical_stock_grams' in rows[0];

  const products = rows.map((row) => ({
    ...row,
    product_variants: [...(row.product_variants || [])].sort(
      (a, b) => a.display_order - b.display_order || a.weight_grams - b.weight_grams
    ),
    product_images: [...(row.product_images || [])].sort(
      (a, b) => Number(b.is_primary) - Number(a.is_primary) || a.display_order - b.display_order
    ),
  }));

  return { products, schemaReady };
}

export async function fetchInventoryMovements({ productId = 'all', movementType = 'all', limit = 150 } = {}) {
  let query = supabase
    .from('inventory_movements')
    .select(
      `
      id,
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
      available_after_grams,
      actor_type,
      note,
      created_at
    `
    )
    .order('created_at', { ascending: false })
    .limit(limit);

  if (productId && productId !== 'all') {
    query = query.eq('product_id', productId);
  }
  if (movementType && movementType !== 'all') {
    query = query.eq('movement_type', movementType);
  }

  const { data, error } = await query;

  if (error) {
    // Gracefully indicate table not yet migrated rather than crashing UI
    if (error.code === '42P01' || /inventory_movements/i.test(error.message || '')) {
      return { movements: [], tableReady: false };
    }
    throw new Error(mapSupabaseError(error, 'Failed to load inventory movement history.'));
  }

  return { movements: data || [], tableReady: true };
}

export async function addProductStockKg(productId, addedKg, note = '') {
  const addedGrams = kgToGrams(addedKg);
  if (!Number.isFinite(addedGrams) || addedGrams <= 0) {
    throw new Error('Please enter a valid stock quantity greater than 0 kg.');
  }

  const { data, error } = await supabase.rpc('admin_add_product_stock', {
    p_product_id: productId,
    p_added_grams: addedGrams,
    p_note: note?.trim() || null,
  });

  if (error) {
    if (error.code === 'PGRST202') {
      throw new Error(
        'Inventory RPC not found in database yet. Please execute supabase/migrations/20261203000000_inventory_management.sql in Supabase SQL Editor.'
      );
    }
    throw new Error(mapSupabaseError(error, 'Failed to add stock.'));
  }
  return data;
}

export async function adjustProductStockKg(productId, newPhysicalKg, reason) {
  const newPhysicalGrams = kgToGrams(newPhysicalKg);
  if (!Number.isFinite(newPhysicalGrams) || newPhysicalGrams < 0) {
    throw new Error('Physical stock count must be 0 kg or greater.');
  }
  const cleanReason = reason?.trim() || '';
  if (cleanReason.length < 3) {
    throw new Error('Please provide a brief reason for this stock adjustment.');
  }

  const { data, error } = await supabase.rpc('admin_adjust_product_stock', {
    p_product_id: productId,
    p_new_physical_grams: newPhysicalGrams,
    p_reason: cleanReason,
  });

  if (error) {
    if (error.code === 'PGRST202') {
      throw new Error(
        'Inventory RPC not found in database yet. Please execute supabase/migrations/20261203000000_inventory_management.sql in Supabase SQL Editor.'
      );
    }
    throw new Error(mapSupabaseError(error, 'Failed to adjust stock.'));
  }
  return data;
}

export async function updateProductLowStockThresholdKg(productId, thresholdKg, enableTracking = null) {
  const thresholdGrams = kgToGrams(thresholdKg);
  if (!Number.isFinite(thresholdGrams) || thresholdGrams < 0) {
    throw new Error('Low-stock threshold must be 0 kg or greater.');
  }

  const { data, error } = await supabase.rpc('admin_update_low_stock_threshold', {
    p_product_id: productId,
    p_low_stock_threshold_grams: thresholdGrams,
    p_enable_tracking: enableTracking,
  });

  if (error) {
    if (error.code === 'PGRST202') {
      throw new Error(
        'Inventory RPC not found in database yet. Please execute supabase/migrations/20261203000000_inventory_management.sql in Supabase SQL Editor.'
      );
    }
    throw new Error(mapSupabaseError(error, 'Failed to update low-stock threshold.'));
  }
  return data;
}
