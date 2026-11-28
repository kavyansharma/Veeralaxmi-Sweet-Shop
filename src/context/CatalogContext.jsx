import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  fetchPublicStoreSettings,
  fetchStoreCatalog,
  productHasProvisionalTestVariants,
} from '../lib/catalogService';

const CatalogContext = createContext(null);

export function CatalogProvider({ children }) {
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [storeSettings, setStoreSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setError(null);

    const [catalogResult, settingsResult] = await Promise.allSettled([
      fetchStoreCatalog(),
      fetchPublicStoreSettings(),
    ]);

    if (settingsResult.status === 'fulfilled') {
      setStoreSettings(settingsResult.value);
    }

    if (catalogResult.status === 'fulfilled') {
      setCategories(catalogResult.value.categories);
      setProducts(catalogResult.value.products);
    } else {
      setError(
        catalogResult.reason?.message ||
          'Unable to load our sweet collection right now. Please try again.'
      );
    }

    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;

    (async () => {
      setLoading(true);
      setError(null);

      const [catalogResult, settingsResult] = await Promise.allSettled([
        fetchStoreCatalog(),
        fetchPublicStoreSettings(),
      ]);

      if (!active) return;

      if (settingsResult.status === 'fulfilled') {
        setStoreSettings(settingsResult.value);
      }

      if (catalogResult.status === 'fulfilled') {
        setCategories(catalogResult.value.categories);
        setProducts(catalogResult.value.products);
      } else {
        setError(
          catalogResult.reason?.message ||
            'Unable to load our sweet collection right now. Please try again.'
        );
      }

      setLoading(false);
    })();

    return () => {
      active = false;
    };
  }, []);

  const hasProvisionalTestPrices = useMemo(
    () => products.some((product) => productHasProvisionalTestVariants(product)),
    [products]
  );

  return (
    <CatalogContext.Provider
      value={{
        categories,
        products,
        storeSettings,
        hasProvisionalTestPrices,
        loading,
        error,
        refetch: loadCatalog,
      }}
    >
      {children}
    </CatalogContext.Provider>
  );
}

export function useCatalog() {
  const ctx = useContext(CatalogContext);
  if (!ctx) {
    throw new Error('useCatalog must be used within a CatalogProvider');
  }
  return ctx;
}

