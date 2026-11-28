import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { fetchStoreCatalog } from '../lib/catalogService';

const CatalogContext = createContext(null);

export function CatalogProvider({ children }) {
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const data = await fetchStoreCatalog();
      setCategories(data.categories);
      setProducts(data.products);
    } catch (err) {
      setError(err?.message || 'Unable to load our sweet collection right now. Please try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    (async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await fetchStoreCatalog();
        if (!active) return;
        setCategories(data.categories);
        setProducts(data.products);
      } catch (err) {
        if (!active) return;
        setError(
          err?.message || 'Unable to load our sweet collection right now. Please try again.'
        );
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  return (
    <CatalogContext.Provider
      value={{
        categories,
        products,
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

