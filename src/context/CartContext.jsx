import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useCatalog } from './CatalogContext';
import { isProvisionalTestVariant } from '../lib/catalogService';
import {
  formatKgFromGrams,
  getAvailableStockGrams,
  getVariantMaxOrderablePacks,
} from '../lib/inventoryUtils';

const CART_STORAGE_KEY = 'vlss_shopping_cart_v1';
const MAX_ITEM_QTY = 100;

const CartContext = createContext(null);

function loadStoredCart() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (entry) =>
          entry &&
          typeof entry.variantId === 'string' &&
          entry.variantId.length > 0 &&
          Number.isInteger(entry.quantity) &&
          entry.quantity >= 1
      )
      .map((entry) => ({
        variantId: entry.variantId,
        variantSku: typeof entry.variantSku === 'string' ? entry.variantSku : null,
        productId: entry.productId || null,
        productSlug: entry.productSlug || '',
        productName: entry.productName || 'Sweet',
        variantLabel: entry.variantLabel || '',
        weightGrams: Number.isFinite(entry.weightGrams) ? entry.weightGrams : null,
        unitPricePaise: Number.isFinite(entry.unitPricePaise) ? entry.unitPricePaise : null,
        imageUrl: entry.imageUrl || null,
        imageAlt: entry.imageAlt || entry.productName || 'Sweet',
        quantity: Math.min(MAX_ITEM_QTY, Math.max(1, entry.quantity)),
      }));
  } catch {
    return [];
  }
}

export function CartProvider({ children }) {
  const {
    products,
    loading: catalogLoading,
    error: catalogError,
    refetch: refetchCatalog,
  } = useCatalog();
  const [rawItems, setRawItems] = useState(loadStoredCart);

  useEffect(() => {
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(rawItems));
    } catch {
      // Ignore storage quota / private-mode errors gracefully
    }
  }, [rawItems]);

  // Reconcile stored cart items with live Supabase catalog pricing & weight inventory
  const items = useMemo(() => {
    const variantLookup = new Map();
    for (const product of products) {
      for (const variant of product.allVariants || []) {
        variantLookup.set(variant.id, { product, variant });
      }
    }

    // Aggregate total requested weight per product across ALL pack sizes in the cart
    // (e.g. 2 x 250g + 1 x 500g = 1000g for the same sweet)
    const totalRequestedGramsByProduct = new Map();
    for (const entry of rawItems) {
      const live = variantLookup.get(entry.variantId);
      if (!live) continue;
      const pid = live.product.id;
      const w = Number(live.variant.weight_grams) || 0;
      if (w > 0) {
        totalRequestedGramsByProduct.set(
          pid,
          (totalRequestedGramsByProduct.get(pid) || 0) + w * entry.quantity
        );
      }
    }

    return rawItems.map((entry) => {
      if (catalogLoading) {
        return {
          ...entry,
          lineTotalPaise:
            typeof entry.unitPricePaise === 'number'
              ? entry.unitPricePaise * entry.quantity
              : 0,
          stockQuantity: null,
          isProvisionalTest: isProvisionalTestVariant(entry.variantSku),
          isVerified: false,
          isAvailable: true,
          unavailableReason: null,
          maxQuantity: MAX_ITEM_QTY,
        };
      }

      if (catalogError) {
        return {
          ...entry,
          lineTotalPaise:
            typeof entry.unitPricePaise === 'number'
              ? entry.unitPricePaise * entry.quantity
              : 0,
          stockQuantity: null,
          isProvisionalTest: isProvisionalTestVariant(entry.variantSku),
          isVerified: false,
          isAvailable: false,
          unavailableReason:
            'Unable to verify current price and availability. Please refresh the catalogue.',
          maxQuantity: MAX_ITEM_QTY,
        };
      }

      const live = variantLookup.get(entry.variantId);
      if (!live) {
        return {
          ...entry,
          lineTotalPaise:
            typeof entry.unitPricePaise === 'number'
              ? entry.unitPricePaise * entry.quantity
              : 0,
          stockQuantity: null,
          isProvisionalTest: isProvisionalTestVariant(entry.variantSku),
          isVerified: false,
          isAvailable: false,
          unavailableReason: 'This item is no longer available in our active collection.',
          maxQuantity: MAX_ITEM_QTY,
        };
      }

      const { product, variant } = live;
      const hasValidPrice =
        typeof variant.price_paise === 'number' &&
        Number.isFinite(variant.price_paise) &&
        variant.price_paise > 0;

      const thisLineGrams = (Number(variant.weight_grams) || 0) * entry.quantity;
      const totalProductGrams = totalRequestedGramsByProduct.get(product.id) || thisLineGrams;
      const otherCartGramsForProduct = Math.max(0, totalProductGrams - thisLineGrams);
      const maxQuantity = getVariantMaxOrderablePacks(product, variant, otherCartGramsForProduct);

      const availableWeightGrams = product.inventoryTracked
        ? getAvailableStockGrams(product)
        : null;
      const exceedsProductWeightStock =
        product.inventoryTracked && totalProductGrams > availableWeightGrams;
      const exceedsVariantStock =
        variant.stock_quantity !== null && entry.quantity > variant.stock_quantity;

      const productOutOfStock = Boolean(
        product.isOutOfStock ||
          !product.isActive ||
          !product.isAvailable ||
          !variant.is_available ||
          (product.inventoryTracked && availableWeightGrams <= 0) ||
          (variant.stock_quantity !== null && variant.stock_quantity <= 0)
      );

      const inStock = hasValidPrice && !productOutOfStock && maxQuantity > 0;

      let unavailableReason = null;
      if (!hasValidPrice) {
        unavailableReason = 'Current price for this item could not be verified.';
      } else if (productOutOfStock) {
        unavailableReason = 'Currently out of stock.';
      } else if (exceedsProductWeightStock) {
        unavailableReason = `Only ${formatKgFromGrams(availableWeightGrams)} available in stock for ${product.name} (your cart has ${formatKgFromGrams(totalProductGrams)}).`;
      } else if (exceedsVariantStock) {
        unavailableReason = `Only ${variant.stock_quantity} available in stock.`;
      }

      return {
        variantId: variant.id,
        variantSku: variant.sku || null,
        productId: product.id,
        productSlug: product.slug,
        productName: product.name,
        variantLabel: variant.label,
        weightGrams: variant.weight_grams,
        unitPricePaise: variant.price_paise,
        imageUrl: product.primaryImage?.image_url || entry.imageUrl || null,
        imageAlt: product.primaryImage?.alt_text || product.name,
        quantity: entry.quantity,
        lineTotalPaise: hasValidPrice ? variant.price_paise * entry.quantity : 0,
        stockQuantity: variant.stock_quantity,
        availableWeightGrams,
        isProvisionalTest: isProvisionalTestVariant(variant),
        isVerified: hasValidPrice,
        isAvailable: inStock && !exceedsProductWeightStock && !exceedsVariantStock,
        unavailableReason,
        maxQuantity,
      };
    });
  }, [rawItems, products, catalogLoading, catalogError]);

  const addItem = useCallback((product, variant, quantity = 1) => {
    if (!product || !variant?.id) return false;
    const safeQty = Math.min(MAX_ITEM_QTY, Math.max(1, Math.floor(Number(quantity) || 1)));
    const baseCap = getVariantMaxOrderablePacks(product, variant, 0);
    if (baseCap <= 0) return false;

    let added = false;
    setRawItems((prev) => {
      // Calculate weight already in cart for other variants of the same sweet
      const otherProductGrams = prev.reduce((sum, item) => {
        if (item.productId === product.id && item.variantId !== variant.id) {
          return sum + (Number(item.weightGrams) || 0) * item.quantity;
        }
        return sum;
      }, 0);

      const stockCap = getVariantMaxOrderablePacks(product, variant, otherProductGrams);
      if (stockCap <= 0) return prev;

      const existingIndex = prev.findIndex((item) => item.variantId === variant.id);
      if (existingIndex >= 0) {
        const currentQty = prev[existingIndex].quantity;
        const nextQty = Math.min(stockCap, currentQty + safeQty);
        if (nextQty <= currentQty) return prev;
        added = true;
        const updated = [...prev];
        updated[existingIndex] = {
          ...updated[existingIndex],
          variantSku: variant.sku || null,
          productId: product.id,
          productSlug: product.slug,
          productName: product.name,
          variantLabel: variant.label,
          weightGrams: variant.weight_grams,
          unitPricePaise: variant.price_paise,
          imageUrl: product.primaryImage?.image_url || null,
          imageAlt: product.primaryImage?.alt_text || product.name,
          quantity: nextQty,
        };
        return updated;
      }

      added = true;
      return [
        ...prev,
        {
          variantId: variant.id,
          variantSku: variant.sku || null,
          productId: product.id,
          productSlug: product.slug,
          productName: product.name,
          variantLabel: variant.label,
          weightGrams: variant.weight_grams,
          unitPricePaise: variant.price_paise,
          imageUrl: product.primaryImage?.image_url || null,
          imageAlt: product.primaryImage?.alt_text || product.name,
          quantity: Math.min(stockCap, safeQty),
        },
      ];
    });

    return added || baseCap > 0;
  }, []);

  const updateQuantity = useCallback((variantId, nextQuantity) => {
    const qty = Math.floor(Number(nextQuantity));
    if (!Number.isFinite(qty) || qty <= 0) {
      setRawItems((prev) => prev.filter((item) => item.variantId !== variantId));
      return;
    }

    setRawItems((prev) =>
      prev.map((item) =>
        item.variantId === variantId
          ? { ...item, quantity: Math.min(MAX_ITEM_QTY, Math.max(1, qty)) }
          : item
      )
    );
  }, []);

  const removeItem = useCallback((variantId) => {
    setRawItems((prev) => prev.filter((item) => item.variantId !== variantId));
  }, []);

  const clearCart = useCallback(() => {
    setRawItems([]);
  }, []);

  const totalItems = useMemo(
    () => items.reduce((sum, item) => sum + item.quantity, 0),
    [items]
  );

  const subtotalPaise = useMemo(
    () => items.reduce((sum, item) => sum + (item.lineTotalPaise || 0), 0),
    [items]
  );

  const hasUnavailableItems = useMemo(
    () => items.some((item) => !item.isAvailable),
    [items]
  );

  const hasUnverifiedItems = useMemo(
    () => catalogLoading || Boolean(catalogError) || items.some((item) => !item.isVerified),
    [catalogLoading, catalogError, items]
  );

  const hasProvisionalTestItems = useMemo(
    () => items.some((item) => item.isProvisionalTest),
    [items]
  );

  return (
    <CartContext.Provider
      value={{
        items,
        totalItems,
        subtotalPaise,
        hasUnavailableItems,
        hasUnverifiedItems,
        hasProvisionalTestItems,
        catalogLoading,
        catalogError,
        refetchCatalog,
        addItem,
        updateQuantity,
        removeItem,
        clearCart,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return ctx;
}

