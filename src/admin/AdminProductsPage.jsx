import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  Edit3,
  Image as ImageIcon,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  formatPricePaise,
  formatWeightGrams,
  isProvisionalTestVariant,
} from '../lib/catalogService';
import { useAdminAuth } from './AdminAuthContext';
import {
  createProduct,
  deleteProductVariant,
  fetchAdminCatalogData,
  paiseToRupeesInput,
  removeProductImage,
  reorderProductImages,
  rupeesToPaise,
  saveProductVariant,
  setDefaultVariant,
  setPrimaryProductImage,
  slugifyText,
  updateProduct,
  uploadProductImage,
  validateImageFile,
} from './adminService';

const EMPTY_PRODUCT_FORM = {
  name: '',
  slug: '',
  category_id: '',
  short_description: '',
  description: '',
  ingredients: '',
  allergens: '',
  shelf_life_days: '',
  display_order: 10,
  is_vegetarian: true,
  is_featured: false,
  is_available: true,
  is_active: true,
};

const EMPTY_VARIANT_FORM = {
  label: '',
  weight_grams: '',
  price_rupees: '',
  compare_at_rupees: '',
  sku: '',
  stock_quantity: '',
  is_default: false,
  is_available: true,
  display_order: 10,
};

export default function AdminProductsPage() {
  const { canManageCatalog, isOwner } = useAdminAuth();

  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');

  // Product modal state
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [productForm, setProductForm] = useState(EMPTY_PRODUCT_FORM);
  const [slugTouched, setSlugTouched] = useState(false);
  const [savingProduct, setSavingProduct] = useState(false);

  // Expanded panel per product: { productId, tab: 'variants' | 'images' }
  const [activePanel, setActivePanel] = useState(null);

  // Variant form state
  const [editingVariantId, setEditingVariantId] = useState(null);
  const [variantForm, setVariantForm] = useState(EMPTY_VARIANT_FORM);
  const [savingVariant, setSavingVariant] = useState(false);

  // Image upload state
  const [imageAlt, setImageAlt] = useState('');
  const [imagePrimary, setImagePrimary] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const uploadInputRef = useRef(null);
  const replaceInputRef = useRef(null);
  const [replacingImage, setReplacingImage] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchAdminCatalogData();
      setCategories(data.categories);
      setProducts(data.products);
    } catch (err) {
      setError(err?.message || 'Unable to load products.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredProducts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'all' && p.category_id !== categoryFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.slug.toLowerCase().includes(q) ||
        (p.categories?.name || '').toLowerCase().includes(q)
      );
    });
  }, [products, searchTerm, categoryFilter]);

  const flashSuccess = (msg) => {
    setFeedback(msg);
    setError('');
  };

  // ---- Product CRUD ----
  const openCreateProduct = () => {
    setEditingProduct(null);
    setProductForm({
      ...EMPTY_PRODUCT_FORM,
      category_id: categories[0]?.id || '',
      display_order: (products.length + 1) * 10,
    });
    setSlugTouched(false);
    setProductModalOpen(true);
  };

  const openEditProduct = (product) => {
    setEditingProduct(product);
    setProductForm({
      name: product.name || '',
      slug: product.slug || '',
      category_id: product.category_id || '',
      short_description: product.short_description || '',
      description: product.description || '',
      ingredients: product.ingredients || '',
      allergens: Array.isArray(product.allergens) ? product.allergens.join(', ') : '',
      shelf_life_days: product.shelf_life_days ?? '',
      display_order: product.display_order ?? 0,
      is_vegetarian: product.is_vegetarian !== false,
      is_featured: Boolean(product.is_featured),
      is_available: Boolean(product.is_available),
      is_active: Boolean(product.is_active),
    });
    setSlugTouched(true);
    setProductModalOpen(true);
  };

  const handleSaveProduct = async (e) => {
    e.preventDefault();
    if (!canManageCatalog || savingProduct) return;
    setError('');

    const cleanName = productForm.name.trim();
    const cleanSlug = slugifyText(productForm.slug || cleanName);
    if (!cleanName) {
      setError('Product name is required.');
      return;
    }
    if (!cleanSlug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(cleanSlug)) {
      setError('Slug must use lowercase letters, numbers, and hyphens only.');
      return;
    }
    if (!productForm.category_id) {
      setError('Please select a category.');
      return;
    }

    const shelfLife =
      productForm.shelf_life_days === '' ? null : Number(productForm.shelf_life_days);
    if (shelfLife !== null && (!Number.isInteger(shelfLife) || shelfLife <= 0)) {
      setError('Shelf life days must be a positive whole number or left blank.');
      return;
    }

    const allergens = productForm.allergens
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    setSavingProduct(true);
    try {
      const payload = {
        category_id: productForm.category_id,
        name: cleanName,
        slug: cleanSlug,
        short_description: productForm.short_description.trim() || null,
        description: productForm.description.trim() || null,
        ingredients: productForm.ingredients.trim() || null,
        allergens,
        shelf_life_days: shelfLife,
        display_order: Number(productForm.display_order) || 0,
        is_vegetarian: Boolean(productForm.is_vegetarian),
        is_featured: Boolean(productForm.is_featured),
        is_available: Boolean(productForm.is_available),
        is_active: Boolean(productForm.is_active),
      };

      if (editingProduct) {
        await updateProduct(editingProduct.id, payload);
        flashSuccess(`Updated product "${cleanName}".`);
      } else {
        await createProduct(payload);
        flashSuccess(`Created product "${cleanName}".`);
      }

      setProductModalOpen(false);
      await loadData();
    } catch (err) {
      setError(err?.message || 'Unable to save product.');
    } finally {
      setSavingProduct(false);
    }
  };

  const handleToggleProductFlag = async (product, field) => {
    if (!canManageCatalog) return;
    setError('');
    try {
      const nextValue = !product[field];
      await updateProduct(product.id, { [field]: nextValue });
      flashSuccess(
        field === 'is_active'
          ? `${product.name} ${nextValue ? 'activated' : 'deactivated safely'}.`
          : `${product.name} marked ${nextValue ? 'available' : 'unavailable'}.`
      );
      await loadData();
    } catch (err) {
      setError(err?.message || 'Unable to update product status.');
    }
  };

  // ---- Variants CRUD ----
  const togglePanel = (productId, tab) => {
    if (activePanel?.productId === productId && activePanel?.tab === tab) {
      setActivePanel(null);
      return;
    }
    setActivePanel({ productId, tab });
    setEditingVariantId(null);
    setVariantForm(EMPTY_VARIANT_FORM);
    const prod = products.find((p) => p.id === productId);
    setImageAlt(prod?.name || '');
    setImagePrimary((prod?.product_images || []).length === 0);
  };

  const startEditVariant = (variant) => {
    setEditingVariantId(variant.id);
    setVariantForm({
      label: variant.label || '',
      weight_grams: String(variant.weight_grams ?? ''),
      price_rupees: paiseToRupeesInput(variant.price_paise),
      compare_at_rupees: paiseToRupeesInput(variant.compare_at_price_paise),
      sku: variant.sku || '',
      stock_quantity: variant.stock_quantity === null ? '' : String(variant.stock_quantity),
      is_default: Boolean(variant.is_default),
      is_available: Boolean(variant.is_available),
      display_order: variant.display_order ?? 10,
    });
  };

  const handleSaveVariant = async (e, product) => {
    e.preventDefault();
    if (!canManageCatalog || savingVariant) return;
    setError('');

    const label = variantForm.label.trim();
    const weightGrams = Number(variantForm.weight_grams);
    const pricePaise = rupeesToPaise(variantForm.price_rupees);
    const compareAtPaise =
      variantForm.compare_at_rupees === '' ? null : rupeesToPaise(variantForm.compare_at_rupees);
    const stockQty = variantForm.stock_quantity === '' ? null : Number(variantForm.stock_quantity);

    if (!label) return setError('Pack label is required (e.g., 250g, 500g, 1 kg).');
    if (!Number.isInteger(weightGrams) || weightGrams <= 0) {
      return setError('Weight in grams must be a positive whole number.');
    }
    if (!Number.isFinite(pricePaise) || pricePaise <= 0) {
      return setError('Selling price in ₹ must be greater than 0.');
    }
    if (compareAtPaise !== null && (!Number.isFinite(compareAtPaise) || compareAtPaise < pricePaise)) {
      return setError('Compare-at MRP must be greater than or equal to the selling price.');
    }
    if (stockQty !== null && (!Number.isInteger(stockQty) || stockQty < 0)) {
      return setError('Stock quantity must be a whole number >= 0, or left blank for untracked.');
    }

    setSavingVariant(true);
    try {
      await saveProductVariant(
        product.id,
        {
          label,
          weight_grams: weightGrams,
          price_paise: pricePaise,
          compare_at_price_paise: compareAtPaise,
          sku: variantForm.sku.trim() || null,
          stock_quantity: stockQty,
          is_default: Boolean(variantForm.is_default),
          is_available: Boolean(variantForm.is_available),
          display_order: Number(variantForm.display_order) || 0,
        },
        editingVariantId
      );
      flashSuccess(
        editingVariantId
          ? `Updated variant "${label}" on ${product.name}.`
          : `Added variant "${label}" to ${product.name}.`
      );
      setEditingVariantId(null);
      setVariantForm(EMPTY_VARIANT_FORM);
      await loadData();
    } catch (err) {
      setError(err?.message || 'Unable to save variant.');
    } finally {
      setSavingVariant(false);
    }
  };

  const handleSetDefaultVariant = async (product, variant) => {
    if (!canManageCatalog) return;
    setError('');
    try {
      await setDefaultVariant(product.id, variant.id);
      flashSuccess(`Set "${variant.label}" as default pack for ${product.name}.`);
      await loadData();
    } catch (err) {
      setError(err?.message || 'Unable to set default variant.');
    }
  };

  const handleDeleteVariant = async (product, variant) => {
    if (!isOwner) return;
    if (!window.confirm(`Delete pack "${variant.label}" from ${product.name}?`)) return;
    setError('');
    try {
      await deleteProductVariant(variant.id);
      flashSuccess(`Deleted variant "${variant.label}" from ${product.name}.`);
      await loadData();
    } catch (err) {
      setError(err?.message || 'Unable to delete variant.');
    }
  };

  // ---- Product Images CRUD ----
  const handleUploadImage = async (product, file, replaceTarget = null) => {
    if (!canManageCatalog || !file) return;
    const validationErr = validateImageFile(file);
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setUploadingImage(true);
    setError('');
    try {
      const existingCount = (product.product_images || []).length;
      await uploadProductImage({
        productId: product.id,
        productSlug: product.slug,
        file,
        altText: imageAlt.trim() || product.name,
        isPrimary: replaceTarget ? replaceTarget.is_primary : imagePrimary || existingCount === 0,
        displayOrder: (existingCount + 1) * 10,
        replaceImage: replaceTarget,
      });
      flashSuccess(
        replaceTarget
          ? `Replaced photograph for ${product.name}.`
          : `Uploaded photograph for ${product.name}.`
      );
      if (uploadInputRef.current) uploadInputRef.current.value = '';
      if (replaceInputRef.current) replaceInputRef.current.value = '';
      setReplacingImage(null);
      await loadData();
    } catch (err) {
      setError(err?.message || 'Image upload failed.');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleMoveImage = async (product, index, direction) => {
    if (!canManageCatalog) return;
    const list = [...(product.product_images || [])];
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= list.length) return;
    [list[index], list[targetIdx]] = [list[targetIdx], list[index]];
    setError('');
    try {
      await reorderProductImages(list);
      flashSuccess(`Reordered photographs for ${product.name}.`);
      await loadData();
    } catch (err) {
      setError(err?.message || 'Unable to reorder images.');
    }
  };

  const handleSetPrimaryImage = async (product, img) => {
    if (!canManageCatalog) return;
    setError('');
    try {
      await setPrimaryProductImage(product.id, img.id);
      flashSuccess(`Updated primary photograph for ${product.name}.`);
      await loadData();
    } catch (err) {
      setError(err?.message || 'Unable to set primary image.');
    }
  };

  const handleRemoveImage = async (product, img) => {
    if (!canManageCatalog) return;
    if (!window.confirm(`Remove this photograph from ${product.name}?`)) return;
    setError('');
    try {
      await removeProductImage(img);
      flashSuccess(`Removed photograph from ${product.name}.`);
      await loadData();
    } catch (err) {
      setError(err?.message || 'Unable to remove photograph.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-burgundy">
            Products, Variants &amp; Photos
          </h2>
          <p className="text-sm text-umber mt-1">
            Manage catalogue items, pack weights, selling prices, stock, and product photographs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-ivory-light text-burgundy text-xs sm:text-sm font-medium border border-gold/45 rounded-[2px]"
          >
            <RefreshCw className={`w-4 h-4 text-maroon ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Refresh</span>
          </button>
          {canManageCatalog && (
            <button
              type="button"
              onClick={openCreateProduct}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-maroon hover:bg-burgundy text-ivory text-xs sm:text-sm font-medium border border-gold/50 rounded-[2px] shadow-sm"
            >
              <Plus className="w-4 h-4 text-gold-pale" aria-hidden="true" />
              <span>Add Product</span>
            </button>
          )}
        </div>
      </div>

      {!canManageCatalog && (
        <div className="p-3.5 bg-ivory-light border border-gold/45 text-xs sm:text-sm text-umber-dark">
          You are signed in with the <strong>Staff</strong> role (read-only catalogue view). Only{' '}
          <strong>Manager</strong> or <strong>Owner</strong> accounts can edit products, variants,
          or images.
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="p-4 bg-white border border-maroon/45 text-sm text-maroon flex items-start gap-2.5 shadow-sm"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className="p-3.5 bg-white border border-gold/60 text-sm text-burgundy flex items-center justify-between gap-2 shadow-sm"
        >
          <span className="inline-flex items-center gap-2">
            <Check className="w-4 h-4 text-maroon" aria-hidden="true" />
            {feedback}
          </span>
          <button type="button" onClick={() => setFeedback('')} aria-label="Dismiss message">
            <X className="w-4 h-4 text-umber-light" />
          </button>
        </div>
      )}

      {/* Search & Category Filter */}
      <div className="bg-white border border-gold/35 p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search
            className="w-4 h-4 text-umber-light absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search products by name, slug, or category…"
            className="w-full pl-9 pr-3 py-2 bg-ivory-light border border-gold/40 text-sm text-burgundy rounded-[2px] focus:outline-none focus:ring-2 focus:ring-gold"
          />
        </div>
        <select
          aria-label="Filter products by category"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-3.5 py-2 bg-ivory-light border border-gold/40 text-sm text-burgundy rounded-[2px] focus:outline-none focus:ring-2 focus:ring-gold sm:w-56"
        >
          <option value="all">All Categories ({products.length})</option>
          {categories.map((cat) => (
            <option key={cat.id} value={cat.id}>
              {cat.name}
            </option>
          ))}
        </select>
      </div>

      {/* Product List */}
      {loading && products.length === 0 ? (
        <div className="bg-white border border-gold/30 p-10 text-center text-sm text-umber">
          <Loader2 className="w-6 h-6 animate-spin text-maroon mx-auto mb-2" aria-hidden="true" />
          Loading products…
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="bg-white border border-gold/35 p-10 text-center text-sm text-umber">
          No matching products found.
        </div>
      ) : (
        <div className="space-y-4">
          {filteredProducts.map((product) => {
            const variants = product.product_variants || [];
            const images = product.product_images || [];
            const primaryImg = images[0] || null;
            const hasTestSku = variants.some((v) => isProvisionalTestVariant(v));
            const isVariantsOpen =
              activePanel?.productId === product.id && activePanel?.tab === 'variants';
            const isImagesOpen =
              activePanel?.productId === product.id && activePanel?.tab === 'images';

            return (
              <article key={product.id} className="bg-white border border-gold/35 shadow-sm">
                <div className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  {/* Product Summary */}
                  <div className="flex items-start gap-4 min-w-0">
                    <div className="w-16 h-16 shrink-0 border border-gold/35 bg-ivory-light overflow-hidden flex items-center justify-center">
                      {primaryImg?.image_url ? (
                        <img
                          src={primaryImg.image_url}
                          alt={primaryImg.alt_text || product.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <ImageIcon className="w-5 h-5 text-gold/70" aria-hidden="true" />
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-lg font-semibold text-burgundy">
                          {product.name}
                        </h3>
                        <span className="text-[11px] font-mono text-umber-light">/{product.slug}</span>
                        {!product.is_active && (
                          <span className="px-2 py-0.5 text-[10px] uppercase tracking-wider font-semibold bg-umber-dark text-ivory rounded-[2px]">
                            Inactive
                          </span>
                        )}
                        {product.is_active && !product.is_available && (
                          <span className="px-2 py-0.5 text-[10px] uppercase tracking-wider font-semibold bg-ivory-dark text-maroon border border-maroon/30 rounded-[2px]">
                            Unavailable
                          </span>
                        )}
                        {product.is_active && product.is_available && (
                          <span className="px-2 py-0.5 text-[10px] uppercase tracking-wider font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-[2px]">
                            Live
                          </span>
                        )}
                        {hasTestSku && (
                          <span className="px-2 py-0.5 text-[10px] uppercase tracking-wider font-semibold bg-ivory text-maroon border border-maroon/40 rounded-[2px]">
                            TEST PRICES
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-umber mt-1">
                        Category: <strong>{product.categories?.name || 'Unassigned'}</strong> ·{' '}
                        {variants.length} {variants.length === 1 ? 'variant' : 'variants'} ·{' '}
                        {images.length} DB {images.length === 1 ? 'photo' : 'photos'}
                      </p>
                      {product.short_description && (
                        <p className="text-xs text-umber-light mt-1 line-clamp-1">
                          {product.short_description}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Action Controls */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => togglePanel(product.id, 'variants')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border rounded-[2px] transition-colors ${
                        isVariantsOpen
                          ? 'bg-maroon text-ivory border-gold/60'
                          : 'bg-ivory-light hover:bg-ivory text-burgundy border-gold/40'
                      }`}
                    >
                      <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Variants ({variants.length})</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => togglePanel(product.id, 'images')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border rounded-[2px] transition-colors ${
                        isImagesOpen
                          ? 'bg-maroon text-ivory border-gold/60'
                          : 'bg-ivory-light hover:bg-ivory text-burgundy border-gold/40'
                      }`}
                    >
                      <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Photos ({images.length})</span>
                    </button>

                    {canManageCatalog && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditProduct(product)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white hover:bg-ivory-light text-burgundy border border-gold/40 rounded-[2px]"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-maroon" aria-hidden="true" />
                          <span>Edit</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleToggleProductFlag(product, 'is_available')}
                          className="px-2.5 py-1.5 text-xs font-medium bg-white hover:bg-ivory-light text-umber-dark border border-gold/35 rounded-[2px]"
                        >
                          {product.is_available ? 'Mark Unavailable' : 'Mark Available'}
                        </button>

                        <button
                          type="button"
                          onClick={() => handleToggleProductFlag(product, 'is_active')}
                          className={`px-2.5 py-1.5 text-xs font-medium border rounded-[2px] ${
                            product.is_active
                              ? 'bg-white hover:bg-maroon/5 text-maroon border-maroon/35'
                              : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border-emerald-300'
                          }`}
                        >
                          {product.is_active ? 'Deactivate' : 'Activate'}
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Expanded Variants Panel */}
                {isVariantsOpen && (
                  <div className="border-t border-gold/25 bg-ivory-light/55 p-4 sm:p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-display text-base font-semibold text-burgundy">
                        Pack Sizes &amp; Pricing — {product.name}
                      </h4>
                      {hasTestSku && (
                        <span className="inline-flex items-center gap-1.5 text-xs text-maroon font-medium">
                          <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                          SKUs prefixed with <code>TEST-</code> keep customer checkout locked.
                        </span>
                      )}
                    </div>

                    {variants.length > 0 ? (
                      <div className="overflow-x-auto bg-white border border-gold/30">
                        <table className="w-full text-left border-collapse text-xs sm:text-sm">
                          <thead>
                            <tr className="bg-ivory border-b border-gold/25 text-[11px] uppercase tracking-[0.12em] text-umber-dark">
                              <th className="py-2.5 px-3">Pack</th>
                              <th className="py-2.5 px-3">Weight</th>
                              <th className="py-2.5 px-3">Price</th>
                              <th className="py-2.5 px-3">SKU</th>
                              <th className="py-2.5 px-3">Stock</th>
                              <th className="py-2.5 px-3">Status</th>
                              {canManageCatalog && <th className="py-2.5 px-3 text-right">Actions</th>}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gold/15">
                            {variants.map((v) => {
                              const isTest = isProvisionalTestVariant(v);
                              return (
                                <tr key={v.id}>
                                  <td className="py-2.5 px-3 font-medium text-burgundy">
                                    {v.label}
                                    {v.is_default && (
                                      <span className="ml-1.5 px-1.5 py-0.5 text-[10px] bg-maroon text-ivory rounded-[2px]">
                                        Default
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-3 text-umber">
                                    {formatWeightGrams(v.weight_grams)}
                                  </td>
                                  <td className="py-2.5 px-3 font-medium text-maroon">
                                    {formatPricePaise(v.price_paise)}
                                    {v.compare_at_price_paise &&
                                      v.compare_at_price_paise > v.price_paise && (
                                        <span className="ml-1.5 text-xs text-umber-light line-through">
                                          {formatPricePaise(v.compare_at_price_paise)}
                                        </span>
                                      )}
                                  </td>
                                  <td className="py-2.5 px-3 font-mono text-xs text-umber-dark">
                                    {v.sku || '—'}
                                    {isTest && (
                                      <span className="ml-1.5 px-1.5 py-0.5 text-[9px] font-sans font-semibold bg-ivory border border-maroon/40 text-maroon">
                                        TEST
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-3 text-xs text-umber">
                                    {v.stock_quantity === null
                                      ? 'Untracked (Fresh)'
                                      : `${v.stock_quantity} left`}
                                  </td>
                                  <td className="py-2.5 px-3 text-xs">
                                    {v.is_available ? 'Available' : 'Unavailable'}
                                  </td>
                                  {canManageCatalog && (
                                    <td className="py-2.5 px-3 text-right space-x-2 whitespace-nowrap">
                                      {!v.is_default && (
                                        <button
                                          type="button"
                                          onClick={() => handleSetDefaultVariant(product, v)}
                                          className="text-xs text-gold-dark hover:text-maroon font-medium"
                                        >
                                          Set Default
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => startEditVariant(v)}
                                        className="text-xs text-burgundy hover:text-maroon font-medium"
                                      >
                                        Edit
                                      </button>
                                      {isOwner && (
                                        <button
                                          type="button"
                                          onClick={() => handleDeleteVariant(product, v)}
                                          className="text-xs text-maroon hover:underline font-medium"
                                        >
                                          Delete
                                        </button>
                                      )}
                                    </td>
                                  )}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <p className="text-xs text-umber bg-white border border-gold/25 p-3">
                        No pack variants configured yet. Add real pack weights and prices below.
                      </p>
                    )}

                    {/* Add / Edit Variant Form */}
                    {canManageCatalog && (
                      <form
                        onSubmit={(e) => handleSaveVariant(e, product)}
                        className="bg-white border border-gold/35 p-4 space-y-3"
                      >
                        <div className="flex items-center justify-between">
                          <p className="text-xs uppercase tracking-[0.16em] text-gold-dark font-semibold">
                            {editingVariantId ? 'Edit Pack Variant' : 'Add New Pack Variant'}
                          </p>
                          {editingVariantId && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingVariantId(null);
                                setVariantForm(EMPTY_VARIANT_FORM);
                              }}
                              className="text-xs text-umber hover:text-maroon"
                            >
                              Cancel Edit
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                          <div>
                            <label className="block text-[11px] uppercase tracking-wider text-umber-dark font-medium mb-1">
                              Pack Label *
                            </label>
                            <input
                              type="text"
                              required
                              placeholder="e.g. 250g, 500g, 1 kg"
                              value={variantForm.label}
                              onChange={(e) =>
                                setVariantForm((prev) => ({ ...prev, label: e.target.value }))
                              }
                              className="w-full px-3 py-2 bg-ivory-light border border-gold/40 text-sm text-burgundy rounded-[2px]"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] uppercase tracking-wider text-umber-dark font-medium mb-1">
                              Weight (grams) *
                            </label>
                            <input
                              type="number"
                              min={1}
                              step={1}
                              required
                              placeholder="e.g. 500"
                              value={variantForm.weight_grams}
                              onChange={(e) =>
                                setVariantForm((prev) => ({
                                  ...prev,
                                  weight_grams: e.target.value,
                                }))
                              }
                              className="w-full px-3 py-2 bg-ivory-light border border-gold/40 text-sm text-burgundy rounded-[2px]"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] uppercase tracking-wider text-umber-dark font-medium mb-1">
                              Selling Price (₹) *
                            </label>
                            <input
                              type="number"
                              min={0.01}
                              step={0.01}
                              required
                              placeholder="e.g. 390"
                              value={variantForm.price_rupees}
                              onChange={(e) =>
                                setVariantForm((prev) => ({
                                  ...prev,
                                  price_rupees: e.target.value,
                                }))
                              }
                              className="w-full px-3 py-2 bg-ivory-light border border-gold/40 text-sm text-burgundy rounded-[2px]"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] uppercase tracking-wider text-umber-dark font-medium mb-1">
                              Compare-at MRP (₹)
                            </label>
                            <input
                              type="number"
                              min={0}
                              step={0.01}
                              placeholder="Optional"
                              value={variantForm.compare_at_rupees}
                              onChange={(e) =>
                                setVariantForm((prev) => ({
                                  ...prev,
                                  compare_at_rupees: e.target.value,
                                }))
                              }
                              className="w-full px-3 py-2 bg-ivory-light border border-gold/40 text-sm text-burgundy rounded-[2px]"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] uppercase tracking-wider text-umber-dark font-medium mb-1">
                              SKU (Optional)
                            </label>
                            <input
                              type="text"
                              placeholder="Unique code (avoid TEST- for real)"
                              value={variantForm.sku}
                              onChange={(e) =>
                                setVariantForm((prev) => ({ ...prev, sku: e.target.value }))
                              }
                              className="w-full px-3 py-2 bg-ivory-light border border-gold/40 text-sm text-burgundy rounded-[2px]"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] uppercase tracking-wider text-umber-dark font-medium mb-1">
                              Stock Qty (Blank = Fresh)
                            </label>
                            <input
                              type="number"
                              min={0}
                              step={1}
                              placeholder="Leave blank if untracked"
                              value={variantForm.stock_quantity}
                              onChange={(e) =>
                                setVariantForm((prev) => ({
                                  ...prev,
                                  stock_quantity: e.target.value,
                                }))
                              }
                              className="w-full px-3 py-2 bg-ivory-light border border-gold/40 text-sm text-burgundy rounded-[2px]"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] uppercase tracking-wider text-umber-dark font-medium mb-1">
                              Display Order
                            </label>
                            <input
                              type="number"
                              step={1}
                              value={variantForm.display_order}
                              onChange={(e) =>
                                setVariantForm((prev) => ({
                                  ...prev,
                                  display_order: e.target.value,
                                }))
                              }
                              className="w-full px-3 py-2 bg-ivory-light border border-gold/40 text-sm text-burgundy rounded-[2px]"
                            />
                          </div>

                          <div className="flex items-end gap-4 pb-1.5">
                            <label className="inline-flex items-center gap-1.5 text-xs text-burgundy">
                              <input
                                type="checkbox"
                                checked={variantForm.is_default}
                                onChange={(e) =>
                                  setVariantForm((prev) => ({
                                    ...prev,
                                    is_default: e.target.checked,
                                  }))
                                }
                              />
                              <span>Default</span>
                            </label>
                            <label className="inline-flex items-center gap-1.5 text-xs text-burgundy">
                              <input
                                type="checkbox"
                                checked={variantForm.is_available}
                                onChange={(e) =>
                                  setVariantForm((prev) => ({
                                    ...prev,
                                    is_available: e.target.checked,
                                  }))
                                }
                              />
                              <span>Available</span>
                            </label>
                          </div>
                        </div>

                        <div className="pt-1 flex justify-end">
                          <button
                            type="submit"
                            disabled={savingVariant}
                            className="inline-flex items-center gap-2 px-4 py-2 bg-maroon hover:bg-burgundy disabled:opacity-50 text-ivory text-xs font-semibold border border-gold/50 rounded-[2px]"
                          >
                            {savingVariant && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                            <span>{editingVariantId ? 'Save Variant Changes' : 'Add Variant'}</span>
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                )}

                {/* Expanded Images Panel */}
                {isImagesOpen && (
                  <div className="border-t border-gold/25 bg-ivory-light/55 p-4 sm:p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-display text-base font-semibold text-burgundy">
                        Product Photographs — {product.name}
                      </h4>
                      <span className="text-[11px] text-umber-light">
                        Accepted: JPEG, PNG, WebP · Max 5 MB · Stored in Supabase Storage bucket{' '}
                        <code>product-images</code>
                      </span>
                    </div>

                    {images.length > 0 ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {images.map((img, idx) => (
                          <div
                            key={img.id}
                            className="bg-white border border-gold/35 overflow-hidden flex flex-col"
                          >
                            <div className="relative aspect-[4/3] bg-ivory-dark/40">
                              <img
                                src={img.image_url}
                                alt={img.alt_text}
                                className="w-full h-full object-cover"
                              />
                              {img.is_primary && (
                                <span className="absolute top-2 left-2 px-2 py-0.5 bg-maroon text-gold-pale text-[10px] uppercase tracking-wider font-semibold border border-gold/50">
                                  Primary
                                </span>
                              )}
                            </div>
                            <div className="p-3 space-y-2 text-xs">
                              <p className="text-umber line-clamp-2">{img.alt_text}</p>
                              {canManageCatalog && (
                                <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-gold/20">
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={idx === 0}
                                      onClick={() => handleMoveImage(product, idx, -1)}
                                      aria-label="Move image earlier"
                                      className="p-1 border border-gold/35 disabled:opacity-35 hover:border-maroon"
                                    >
                                      <ArrowUp className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={idx === images.length - 1}
                                      onClick={() => handleMoveImage(product, idx, 1)}
                                      aria-label="Move image later"
                                      className="p-1 border border-gold/35 disabled:opacity-35 hover:border-maroon"
                                    >
                                      <ArrowDown className="w-3.5 h-3.5" />
                                    </button>
                                    {!img.is_primary && (
                                      <button
                                        type="button"
                                        onClick={() => handleSetPrimaryImage(product, img)}
                                        className="inline-flex items-center gap-1 px-2 py-1 border border-gold/35 hover:border-maroon text-burgundy"
                                      >
                                        <Star className="w-3 h-3 text-gold-dark" />
                                        <span>Primary</span>
                                      </button>
                                    )}
                                  </div>
                                  <div className="inline-flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setReplacingImage({ product, image: img });
                                        replaceInputRef.current?.click();
                                      }}
                                      className="text-burgundy hover:text-maroon font-medium"
                                    >
                                      Replace
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveImage(product, img)}
                                      aria-label="Remove image"
                                      className="text-maroon hover:underline inline-flex items-center gap-0.5"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-umber bg-white border border-gold/25 p-3">
                        No records in <code>product_images</code> yet (the storefront uses the
                        bundled local photograph for seeded sweets until photos are uploaded).
                      </p>
                    )}

                    {/* Hidden input for replacing an existing photo */}
                    <input
                      ref={replaceInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file && replacingImage) {
                          handleUploadImage(replacingImage.product, file, replacingImage.image);
                        }
                      }}
                    />

                    {/* Upload New Photograph Controls */}
                    {canManageCatalog && (
                      <div className="bg-white border border-gold/35 p-4 flex flex-col sm:flex-row items-stretch sm:items-end gap-3">
                        <div className="flex-1">
                          <label className="block text-[11px] uppercase tracking-wider text-umber-dark font-medium mb-1">
                            Photo Alt Text *
                          </label>
                          <input
                            type="text"
                            value={imageAlt}
                            onChange={(e) => setImageAlt(e.target.value)}
                            placeholder={`Describe ${product.name} photograph`}
                            className="w-full px-3 py-2 bg-ivory-light border border-gold/40 text-sm text-burgundy rounded-[2px]"
                          />
                        </div>

                        <label className="inline-flex items-center gap-1.5 text-xs text-burgundy pb-2">
                          <input
                            type="checkbox"
                            checked={imagePrimary}
                            onChange={(e) => setImagePrimary(e.target.checked)}
                          />
                          <span>Set as Primary</span>
                        </label>

                        <div>
                          <input
                            ref={uploadInputRef}
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) handleUploadImage(product, file, null);
                            }}
                          />
                          <button
                            type="button"
                            disabled={uploadingImage}
                            onClick={() => uploadInputRef.current?.click()}
                            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 bg-maroon hover:bg-burgundy disabled:opacity-50 text-ivory text-xs font-semibold border border-gold/50 rounded-[2px]"
                          >
                            {uploadingImage ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Upload className="w-3.5 h-3.5 text-gold-pale" />
                            )}
                            <span>{uploadingImage ? 'Uploading…' : 'Upload Image'}</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Create / Edit Product Modal */}
      {productModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-burgundy-deep/70 backdrop-blur-sm overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label={editingProduct ? 'Edit product' : 'Add product'}
        >
          <div className="bg-white border border-gold/50 shadow-heritage-lg w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 bg-burgundy text-ivory border-b border-gold/40 flex items-center justify-between">
              <h3 className="font-display text-xl font-semibold">
                {editingProduct ? `Edit Product — ${editingProduct.name}` : 'Add New Product'}
              </h3>
              <button
                type="button"
                onClick={() => setProductModalOpen(false)}
                aria-label="Close modal"
                className="p-1 text-ivory/80 hover:text-ivory"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs uppercase tracking-wider text-umber-dark font-semibold mb-1">
                    Product Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={productForm.name}
                    onChange={(e) => {
                      const val = e.target.value;
                      setProductForm((prev) => ({
                        ...prev,
                        name: val,
                        slug: slugTouched ? prev.slug : slugifyText(val),
                      }));
                    }}
                    className="w-full px-3.5 py-2 bg-ivory-light border border-gold/40 text-sm text-burgundy rounded-[2px]"
                  />
                </div>

                <div>
                  <label className="block text-xs uppercase tracking-wider text-umber-dark font-semibold mb-1">
                    URL Slug *
                  </label>
                  <input
                    type="text"
                    required
                    value={productForm.slug}
                    onChange={(e) => {
                      setSlugTouched(true);
                      setProductForm((prev) => ({ ...prev, slug: e.target.value }));
                    }}
                    className="w-full px-3.5 py-2 bg-ivory-light border border-gold/40 text-sm font-mono text-burgundy rounded-[2px]"
                  />
                </div>

                <div>
                  <label className="block text-xs uppercase tracking-wider text-umber-dark font-semibold mb-1">
                    Category *
                  </label>
                  <select
                    required
                    value={productForm.category_id}
                    onChange={(e) =>
                      setProductForm((prev) => ({ ...prev, category_id: e.target.value }))
                    }
                    className="w-full px-3.5 py-2 bg-ivory-light border border-gold/40 text-sm text-burgundy rounded-[2px]"
                  >
                    <option value="">Select category…</option>
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs uppercase tracking-wider text-umber-dark font-semibold mb-1">
                      Shelf Life (Days)
                    </label>
                    <input
                      type="number"
                      min={1}
                      placeholder="Optional"
                      value={productForm.shelf_life_days}
                      onChange={(e) =>
                        setProductForm((prev) => ({ ...prev, shelf_life_days: e.target.value }))
                      }
                      className="w-full px-3 py-2 bg-ivory-light border border-gold/40 text-sm text-burgundy rounded-[2px]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs uppercase tracking-wider text-umber-dark font-semibold mb-1">
                      Sort Order
                    </label>
                    <input
                      type="number"
                      value={productForm.display_order}
                      onChange={(e) =>
                        setProductForm((prev) => ({ ...prev, display_order: e.target.value }))
                      }
                      className="w-full px-3 py-2 bg-ivory-light border border-gold/40 text-sm text-burgundy rounded-[2px]"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs uppercase tracking-wider text-umber-dark font-semibold mb-1">
                  Short Description
                </label>
                <input
                  type="text"
                  value={productForm.short_description}
                  onChange={(e) =>
                    setProductForm((prev) => ({ ...prev, short_description: e.target.value }))
                  }
                  placeholder="Optional concise summary for product cards"
                  className="w-full px-3.5 py-2 bg-ivory-light border border-gold/40 text-sm text-burgundy rounded-[2px]"
                />
              </div>

              <div>
                <label className="block text-xs uppercase tracking-wider text-umber-dark font-semibold mb-1">
                  Full Description
                </label>
                <textarea
                  rows={3}
                  value={productForm.description}
                  onChange={(e) =>
                    setProductForm((prev) => ({ ...prev, description: e.target.value }))
                  }
                  placeholder="Optional verified description for product detail page"
                  className="w-full px-3.5 py-2 bg-ivory-light border border-gold/40 text-sm text-burgundy rounded-[2px]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs uppercase tracking-wider text-umber-dark font-semibold mb-1">
                    Ingredients (Optional)
                  </label>
                  <input
                    type="text"
                    value={productForm.ingredients}
                    onChange={(e) =>
                      setProductForm((prev) => ({ ...prev, ingredients: e.target.value }))
                    }
                    className="w-full px-3.5 py-2 bg-ivory-light border border-gold/40 text-sm text-burgundy rounded-[2px]"
                  />
                </div>
                <div>
                  <label className="block text-xs uppercase tracking-wider text-umber-dark font-semibold mb-1">
                    Allergens (Comma-separated)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Milk, Cashews"
                    value={productForm.allergens}
                    onChange={(e) =>
                      setProductForm((prev) => ({ ...prev, allergens: e.target.value }))
                    }
                    className="w-full px-3.5 py-2 bg-ivory-light border border-gold/40 text-sm text-burgundy rounded-[2px]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-5 pt-1 text-xs text-burgundy">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={productForm.is_active}
                    onChange={(e) =>
                      setProductForm((prev) => ({ ...prev, is_active: e.target.checked }))
                    }
                  />
                  <span>Active in catalogue</span>
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={productForm.is_available}
                    onChange={(e) =>
                      setProductForm((prev) => ({ ...prev, is_available: e.target.checked }))
                    }
                  />
                  <span>Available for ordering</span>
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={productForm.is_vegetarian}
                    onChange={(e) =>
                      setProductForm((prev) => ({ ...prev, is_vegetarian: e.target.checked }))
                    }
                  />
                  <span>Pure Vegetarian</span>
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={productForm.is_featured}
                    onChange={(e) =>
                      setProductForm((prev) => ({ ...prev, is_featured: e.target.checked }))
                    }
                  />
                  <span>Featured</span>
                </label>
              </div>

              <div className="pt-4 border-t border-gold/25 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setProductModalOpen(false)}
                  className="px-4 py-2 bg-ivory-light hover:bg-ivory text-burgundy text-sm font-medium border border-gold/40 rounded-[2px]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingProduct}
                  className="inline-flex items-center gap-2 px-5 py-2 bg-maroon hover:bg-burgundy disabled:opacity-50 text-ivory text-sm font-semibold border border-gold/50 rounded-[2px]"
                >
                  {savingProduct && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{editingProduct ? 'Save Changes' : 'Create Product'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

