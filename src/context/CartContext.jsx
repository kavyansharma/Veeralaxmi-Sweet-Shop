import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useCatalog } from './CatalogContext';
import { isProvisionalTestVariant } from '../lib/catalogService';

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

  // Reconcile stored cart items with live Supabase catalog pricing & availability
  const items = useMemo(() => {
    const variantLookup = new Map();
    for (const product of products) {
      for (const variant of product.allVariants || []) {
        variantLookup.set(variant.id, { product, variant });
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
      const inStock =
        hasValidPrice &&
        variant.is_available &&
        product.isActive &&
        product.isAvailable &&
        (variant.stock_quantity === null || variant.stock_quantity > 0);
      const maxQuantity =
        variant.stock_quantity !== null
          ? Math.min(MAX_ITEM_QTY, Math.max(0, variant.stock_quantity))
          : MAX_ITEM_QTY;
      const exceedsStock = variant.stock_quantity !== null && entry.quantity > variant.stock_quantity;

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
        isProvisionalTest: isProvisionalTestVariant(variant),
        isVerified: hasValidPrice,
        isAvailable: inStock && !exceedsStock,
        unavailableReason: !hasValidPrice
          ? 'Current price for this item could not be verified.'
          : !inStock
            ? 'Currently out of stock.'
            : exceedsStock
              ? `Only ${variant.stock_quantity} available in stock.`
              : null,
        maxQuantity,
      };
    });
  }, [rawItems, products, catalogLoading, catalogError]);

  const addItem = useCallback((product, variant, quantity = 1) => {
    if (!product || !variant?.id) return false;
    const safeQty = Math.min(MAX_ITEM_QTY, Math.max(1, Math.floor(Number(quantity) || 1)));
    const stockCap =
      variant.stock_quantity !== null && Number.isFinite(variant.stock_quantity)
        ? Math.min(MAX_ITEM_QTY, Math.max(0, variant.stock_quantity))
        : MAX_ITEM_QTY;

    if (!variant.is_available || stockCap <= 0) return false;

    setRawItems((prev) => {
      const existingIndex = prev.findIndex((item) => item.variantId === variant.id);
      if (existingIndex >= 0) {
        const updated = [...prev];
        const nextQty = Math.min(stockCap, updated[existingIndex].quantity + safeQty);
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

    return true;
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

