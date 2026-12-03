import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Boxes,
  Check,
  History,
  Loader2,
  Plus,
  RefreshCw,
  Scale,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { getLocalProductImage } from '../lib/catalogService';
import {
  MOVEMENT_TYPE_META,
  formatKgFromGrams,
  getAvailableStockGrams,
  getProductStockStatus,
  gramsToKg,
  kgToGrams,
} from '../lib/inventoryUtils';
import ProductImagePlaceholder from '../components/ProductImagePlaceholder';
import { useAdminAuth } from './AdminAuthContext';
import {
  addProductStockKg,
  adjustProductStockKg,
  fetchAdminInventory,
  fetchInventoryMovements,
  updateProductLowStockThresholdKg,
} from './adminService';

const STATUS_FILTERS = [
  { id: 'all', label: 'All Sweets' },
  { id: 'available', label: 'Available' },
  { id: 'low_stock', label: 'Low Stock' },
  { id: 'out_of_stock', label: 'Out of Stock' },
  { id: 'untracked', label: 'Not Tracked' },
];

const MOVEMENT_FILTERS = [
  { id: 'all', label: 'All Movements' },
  { id: 'stock_added', label: 'Stock Added' },
  { id: 'order_deducted', label: 'Completed Orders' },
  { id: 'manual_adjustment', label: 'Manual Adjustments' },
  { id: 'order_cancelled_release', label: 'Cancelled Releases' },
  { id: 'order_allocated', label: 'Pending Allocations' },
];

function formatIst(iso) {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Kolkata',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function getStatusBadgeClasses(code) {
  switch (code) {
    case 'available':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'low_stock':
      return 'bg-amber-50 text-amber-900 border-amber-300';
    case 'out_of_stock':
      return 'bg-maroon text-ivory border-maroon';
    default:
      return 'bg-ivory text-umber border-gold/40';
  }
}

function resolveProductThumb(product) {
  const dbImg = product.product_images?.[0];
  if (dbImg?.image_url) return dbImg.image_url;
  const local = getLocalProductImage(product.slug);
  return local?.image_url || null;
}

export default function AdminInventoryPage() {
  const { canManageCatalog } = useAdminAuth();

  const [activeTab, setActiveTab] = useState('stock'); // 'stock' | 'history'
  const [products, setProducts] = useState([]);
  const [schemaReady, setSchemaReady] = useState(true);
  const [movements, setMovements] = useState([]);
  const [historyReady, setHistoryReady] = useState(true);

  const [loading, setLoading] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  // Stock table filters
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [showInactive, setShowInactive] = useState(false);
  const [failedImages, setFailedImages] = useState({});

  // Movement history filters
  const [historyProductId, setHistoryProductId] = useState('all');
  const [historyType, setHistoryType] = useState('all');

  // Action modal state: { type: 'add' | 'adjust' | 'threshold', product }
  const [modal, setModal] = useState(null);
  const [kgInput, setKgInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [trackingToggle, setTrackingToggle] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState('');

  const loadInventory = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { products: loaded, schemaReady: ready } = await fetchAdminInventory();
      setProducts(loaded);
      setSchemaReady(ready);
    } catch (err) {
      setError(err?.message || 'Unable to load inventory data.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const { movements: rows, tableReady } = await fetchInventoryMovements({
        productId: historyProductId,
        movementType: historyType,
      });
      setMovements(rows);
      setHistoryReady(tableReady);
    } catch (err) {
      setError(err?.message || 'Unable to load stock movement history.');
    } finally {
      setHistoryLoading(false);
    }
  }, [historyProductId, historyType]);

  useEffect(() => {
    loadInventory();
  }, [loadInventory]);

  useEffect(() => {
    if (activeTab === 'history') {
      loadHistory();
    }
  }, [activeTab, loadHistory]);

  const activeCatalogProducts = useMemo(
    () => products.filter((p) => (showInactive ? true : p.is_active)),
    [products, showInactive]
  );

  const summary = useMemo(() => {
    const active = products.filter((p) => p.is_active);
    let available = 0;
    let lowStock = 0;
    let outOfStock = 0;
    let untracked = 0;
    let totalPhysicalGrams = 0;
    let totalAllocatedGrams = 0;

    for (const p of active) {
      const st = getProductStockStatus(p);
      if (st.code === 'available') available += 1;
      else if (st.code === 'low_stock') lowStock += 1;
      else if (st.code === 'out_of_stock') outOfStock += 1;
      else untracked += 1;

      if (p.inventory_tracked) {
        totalPhysicalGrams += Number(p.physical_stock_grams || 0);
        totalAllocatedGrams += Number(p.allocated_stock_grams || 0);
      }
    }

    return {
      totalSweets: active.length,
      available,
      lowStock,
      outOfStock,
      untracked,
      totalPhysicalGrams,
      totalAllocatedGrams,
      totalAvailableGrams: Math.max(0, totalPhysicalGrams - totalAllocatedGrams),
    };
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return activeCatalogProducts.filter((product) => {
      const status = getProductStockStatus(product);
      if (statusFilter !== 'all' && status.code !== statusFilter) return false;
      if (!q) return true;
      return (
        product.name.toLowerCase().includes(q) ||
        (product.categories?.name || '').toLowerCase().includes(q)
      );
    });
  }, [activeCatalogProducts, searchTerm, statusFilter]);

  const openModal = (type, product) => {
    setModalError('');
    setModal({ type, product });
    if (type === 'add') {
      setKgInput('');
      setNoteInput('');
    } else if (type === 'adjust') {
      setKgInput(String(gramsToKg(product.physical_stock_grams || 0)));
      setNoteInput('');
    } else if (type === 'threshold') {
      setKgInput(String(gramsToKg(product.low_stock_threshold_grams ?? 2000)));
      setTrackingToggle(Boolean(product.inventory_tracked));
      setNoteInput('');
    }
  };

  const closeModal = () => {
    if (submitting) return;
    setModal(null);
    setModalError('');
  };

  const handleModalSubmit = async (e) => {
    e.preventDefault();
    if (!modal || !canManageCatalog || submitting) return;
    setModalError('');
    setError('');
    setSubmitting(true);

    const { type, product } = modal;
    try {
      if (type === 'add') {
        const addedGrams = kgToGrams(kgInput);
        if (!Number.isFinite(addedGrams) || addedGrams <= 0) {
          throw new Error('Enter a valid quantity greater than 0 kg (e.g. 5 or 2.5).');
        }
        const res = await addProductStockKg(product.id, kgInput, noteInput);
        setFeedback(
          `Added ${formatKgFromGrams(addedGrams)} to ${product.name}. Available stock is now ${formatKgFromGrams(
            res?.available_stock_grams ?? 0
          )}.`
        );
      } else if (type === 'adjust') {
        const nextGrams = kgToGrams(kgInput);
        const allocatedGrams = Number(product.allocated_stock_grams || 0);
        if (!Number.isFinite(nextGrams) || nextGrams < 0) {
          throw new Error('Physical stock count cannot be negative.');
        }
        if (nextGrams < allocatedGrams) {
          throw new Error(
            `Physical stock cannot be lower than the ${formatKgFromGrams(
              allocatedGrams
            )} allocated to pending orders.`
          );
        }
        const res = await adjustProductStockKg(product.id, kgInput, noteInput);
        setFeedback(
          `Adjusted ${product.name} physical stock to ${formatKgFromGrams(
            res?.physical_stock_grams ?? nextGrams
          )} (Available: ${formatKgFromGrams(res?.available_stock_grams ?? 0)}).`
        );
      } else if (type === 'threshold') {
        const thresholdGrams = kgToGrams(kgInput);
        if (!Number.isFinite(thresholdGrams) || thresholdGrams < 0) {
          throw new Error('Low-stock threshold must be 0 kg or greater.');
        }
        await updateProductLowStockThresholdKg(product.id, kgInput, trackingToggle);
        setFeedback(
          `Updated ${product.name} low-stock warning threshold to ${formatKgFromGrams(
            thresholdGrams
          )}.`
        );
      }

      setModal(null);
      await loadInventory();
      if (activeTab === 'history') {
        await loadHistory();
      }
    } catch (err) {
      setModalError(err?.message || 'Unable to update inventory.');
    } finally {
      setSubmitting(false);
    }
  };

  const openProductHistory = (productId) => {
    setHistoryProductId(productId);
    setHistoryType('all');
    setActiveTab('history');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-burgundy">
            Inventory Management
          </h2>
          <p className="text-sm text-umber mt-1">
            Track physical stock in kilograms, pending order allocations, low-stock thresholds, and
            full stock movement history across all sweets.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => {
              loadInventory();
              if (activeTab === 'history') loadHistory();
            }}
            disabled={loading || historyLoading}
            className="inline-flex items-center gap-2 px-4 py-2 bg-white hover:bg-ivory-light text-burgundy text-xs sm:text-sm font-medium border border-gold/45 rounded-[2px]"
          >
            <RefreshCw
              className={`w-4 h-4 text-maroon ${loading || historyLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Staff read-only notice */}
      {!canManageCatalog && (
        <div className="p-3.5 bg-ivory-light border border-gold/45 text-xs sm:text-sm text-umber-dark">
          You are signed in as <strong>Staff</strong> (read-only inventory view). Only{' '}
          <strong>Manager</strong> or <strong>Owner</strong> accounts can add stock, adjust counts,
          or change low-stock thresholds.
        </div>
      )}

      {/* Migration pending warning if DB migration hasn't been executed yet */}
      {!loading && !schemaReady && (
        <div
          role="alert"
          className="p-4 bg-white border border-maroon/45 text-sm text-burgundy shadow-sm flex items-start gap-3"
        >
          <AlertTriangle className="w-5 h-5 text-maroon shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-semibold text-maroon">Inventory Migration Not Yet Executed</p>
            <p className="mt-1 text-xs sm:text-sm text-umber">
              Run{' '}
              <code className="px-1 py-0.5 bg-ivory border border-gold/30 text-[11px]">
                supabase/migrations/20261203000000_inventory_management.sql
              </code>{' '}
              in Supabase SQL Editor to activate weight-based physical stock, automatic order
              deductions, overselling protection, and stock movement history.
            </p>
          </div>
        </div>
      )}

      {/* Untracked sweets info banner */}
      {!loading && schemaReady && summary.untracked > 0 && (
        <div
          role="status"
          className="p-3.5 bg-ivory-light border border-gold/50 text-xs sm:text-sm text-burgundy flex items-start gap-2.5"
        >
          <Scale className="w-4 h-4 text-maroon shrink-0 mt-0.5" aria-hidden="true" />
          <p>
            <strong>{summary.untracked}</strong> active{' '}
            {summary.untracked === 1 ? 'sweet is' : 'sweets are'} not yet tracking stock. Click{' '}
            <strong>Add Stock</strong> or <strong>Adjust</strong> on any sweet to set its opening
            stock in kilograms and enable automatic storefront availability.
          </p>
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
            <Check className="w-4 h-4 text-maroon shrink-0" aria-hidden="true" />
            <span>{feedback}</span>
          </span>
          <button type="button" onClick={() => setFeedback('')} aria-label="Dismiss notification">
            <X className="w-4 h-4 text-umber-light" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white border border-gold/35 p-4 shadow-sm">
          <p className="text-[10px] uppercase tracking-[0.14em] text-umber-light font-semibold">
            Physical Stock
          </p>
          <p className="mt-1.5 font-display text-2xl font-semibold text-burgundy">
            {formatKgFromGrams(summary.totalPhysicalGrams)}
          </p>
        </div>
        <div className="bg-white border border-gold/35 p-4 shadow-sm">
          <p className="text-[10px] uppercase tracking-[0.14em] text-umber-light font-semibold">
            Pending Allocated
          </p>
          <p className="mt-1.5 font-display text-2xl font-semibold text-gold-dark">
            {formatKgFromGrams(summary.totalAllocatedGrams)}
          </p>
        </div>
        <div className="bg-white border border-gold/35 p-4 shadow-sm">
          <p className="text-[10px] uppercase tracking-[0.14em] text-umber-light font-semibold">
            Net Available
          </p>
          <p className="mt-1.5 font-display text-2xl font-semibold text-emerald-800">
            {formatKgFromGrams(summary.totalAvailableGrams)}
          </p>
        </div>
        <div className="bg-white border border-gold/35 p-4 shadow-sm">
          <p className="text-[10px] uppercase tracking-[0.14em] text-umber-light font-semibold">
            Available Sweets
          </p>
          <p className="mt-1.5 font-display text-2xl font-semibold text-emerald-800">
            {summary.available}
          </p>
        </div>
        <div className="bg-white border border-gold/35 p-4 shadow-sm">
          <p className="text-[10px] uppercase tracking-[0.14em] text-umber-light font-semibold">
            Low Stock
          </p>
          <p className="mt-1.5 font-display text-2xl font-semibold text-amber-800">
            {summary.lowStock}
          </p>
        </div>
        <div className="bg-white border border-gold/35 p-4 shadow-sm">
          <p className="text-[10px] uppercase tracking-[0.14em] text-umber-light font-semibold">
            Out of Stock
          </p>
          <p className="mt-1.5 font-display text-2xl font-semibold text-maroon">
            {summary.outOfStock}
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="border-b border-gold/35 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('stock')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold border-b-2 transition-colors ${
            activeTab === 'stock'
              ? 'border-maroon text-maroon bg-white'
              : 'border-transparent text-umber hover:text-burgundy'
          }`}
        >
          <Boxes className="w-4 h-4" aria-hidden="true" />
          <span>Sweet Stock Levels ({activeCatalogProducts.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold border-b-2 transition-colors ${
            activeTab === 'history'
              ? 'border-maroon text-maroon bg-white'
              : 'border-transparent text-umber hover:text-burgundy'
          }`}
        >
          <History className="w-4 h-4" aria-hidden="true" />
          <span>Stock Movement History</span>
        </button>
      </div>

      {/* TAB 1: STOCK LEVELS */}
      {activeTab === 'stock' && (
        <div className="space-y-4">
          {/* Search & Status Filters */}
          <div className="bg-white border border-gold/35 p-4 shadow-sm space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search
                  className="w-4 h-4 text-umber-light absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search sweet name or category…"
                  className="w-full pl-9 pr-3 py-2 bg-ivory-light border border-gold/40 text-sm text-burgundy rounded-[2px] focus:outline-none focus:border-maroon"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-umber-dark cursor-pointer">
                <input
                  type="checkbox"
                  checked={showInactive}
                  onChange={(e) => setShowInactive(e.target.checked)}
                />
                <span>Include archived / inactive sweets</span>
              </label>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {STATUS_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  className={`px-3 py-1.5 text-xs font-medium border rounded-[2px] transition-colors ${
                    statusFilter === f.id
                      ? 'bg-maroon text-ivory border-gold/60'
                      : 'bg-ivory-light text-umber-dark border-gold/35 hover:border-maroon'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* Inventory Table */}
          <div className="bg-white border border-gold/35 shadow-sm overflow-hidden">
            {loading ? (
              <div className="p-10 flex items-center justify-center gap-2 text-sm text-umber">
                <Loader2 className="w-5 h-5 animate-spin text-maroon" aria-hidden="true" />
                <span>Loading sweet inventory…</span>
              </div>
            ) : filteredProducts.length === 0 ? (
              <div className="p-10 text-center text-sm text-umber">
                No sweets match the selected filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-ivory-light border-b border-gold/30 text-[11px] uppercase tracking-[0.12em] text-umber-dark">
                      <th className="py-3 px-4 font-semibold">Sweet</th>
                      <th className="py-3 px-4 font-semibold text-right">Physical Stock</th>
                      <th className="py-3 px-4 font-semibold text-right">Allocated (Pending)</th>
                      <th className="py-3 px-4 font-semibold text-right">Available Stock</th>
                      <th className="py-3 px-4 font-semibold text-right">Low Threshold</th>
                      <th className="py-3 px-4 font-semibold">Status</th>
                      <th className="py-3 px-4 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gold/15">
                    {filteredProducts.map((product) => {
                      const status = getProductStockStatus(product);
                      const isTracked = Boolean(product.inventory_tracked);
                      const physicalGrams = Number(product.physical_stock_grams || 0);
                      const allocatedGrams = Number(product.allocated_stock_grams || 0);
                      const availableGrams = getAvailableStockGrams(product);
                      const thresholdGrams = Number(product.low_stock_threshold_grams ?? 2000);
                      const thumbUrl = resolveProductThumb(product);
                      const showImg = Boolean(thumbUrl && !failedImages[product.id]);

                      return (
                        <tr key={product.id} className="hover:bg-ivory-light/55 align-middle">
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-3 min-w-[210px]">
                              <div className="w-12 h-12 shrink-0 overflow-hidden border border-gold/35 bg-ivory-dark/40">
                                {showImg ? (
                                  <img
                                    src={thumbUrl}
                                    alt={product.name}
                                    loading="lazy"
                                    onError={() =>
                                      setFailedImages((prev) => ({ ...prev, [product.id]: true }))
                                    }
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <ProductImagePlaceholder productName={product.name} size="thumb" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="font-medium text-burgundy truncate">
                                  {product.name}
                                  {!product.is_active && (
                                    <span className="ml-1.5 text-[10px] uppercase tracking-wider text-umber-light">
                                      (Inactive)
                                    </span>
                                  )}
                                </p>
                                <p className="text-xs text-umber-light truncate">
                                  {product.categories?.name || 'Collection'}
                                  {product.product_variants?.length > 0 && (
                                    <>
                                      {' · '}
                                      {product.product_variants.map((v) => v.label).join(', ')}
                                    </>
                                  )}
                                </p>
                              </div>
                            </div>
                          </td>

                          <td className="py-3 px-4 text-right font-mono text-xs sm:text-sm font-medium text-burgundy whitespace-nowrap">
                            {isTracked ? formatKgFromGrams(physicalGrams) : '—'}
                          </td>

                          <td className="py-3 px-4 text-right font-mono text-xs sm:text-sm whitespace-nowrap">
                            {isTracked ? (
                              <span
                                className={
                                  allocatedGrams > 0
                                    ? 'text-gold-dark font-semibold'
                                    : 'text-umber-light'
                                }
                              >
                                {formatKgFromGrams(allocatedGrams)}
                              </span>
                            ) : (
                              <span className="text-umber-light">—</span>
                            )}
                          </td>

                          <td className="py-3 px-4 text-right font-mono text-xs sm:text-sm font-semibold whitespace-nowrap">
                            {isTracked ? (
                              <span
                                className={
                                  status.code === 'out_of_stock'
                                    ? 'text-maroon'
                                    : status.code === 'low_stock'
                                      ? 'text-amber-800'
                                      : 'text-emerald-800'
                                }
                              >
                                {formatKgFromGrams(availableGrams)}
                              </span>
                            ) : (
                              <span className="text-umber-light">Untracked</span>
                            )}
                          </td>

                          <td className="py-3 px-4 text-right font-mono text-xs text-umber whitespace-nowrap">
                            {formatKgFromGrams(thresholdGrams)}
                          </td>

                          <td className="py-3 px-4 whitespace-nowrap">
                            <span
                              className={`inline-flex px-2 py-0.5 text-[11px] font-semibold border rounded-[2px] ${getStatusBadgeClasses(
                                status.code
                              )}`}
                            >
                              {status.label}
                            </span>
                          </td>

                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {canManageCatalog && (
                                <>
                                  <button
                                    type="button"
                                    disabled={!schemaReady}
                                    onClick={() => openModal('add', product)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-maroon hover:bg-burgundy disabled:opacity-45 text-ivory text-xs font-medium border border-gold/50 rounded-[2px]"
                                  >
                                    <Plus className="w-3.5 h-3.5 text-gold-pale" aria-hidden="true" />
                                    <span>Add Stock</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={!schemaReady}
                                    onClick={() => openModal('adjust', product)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white hover:bg-ivory-light disabled:opacity-45 text-burgundy text-xs font-medium border border-gold/45 rounded-[2px]"
                                  >
                                    <Scale className="w-3.5 h-3.5 text-maroon" aria-hidden="true" />
                                    <span>Adjust</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={!schemaReady}
                                    onClick={() => openModal('threshold', product)}
                                    title="Set low-stock warning threshold"
                                    className="inline-flex items-center gap-1 px-2 py-1.5 bg-white hover:bg-ivory-light disabled:opacity-45 text-umber-dark text-xs font-medium border border-gold/35 rounded-[2px]"
                                  >
                                    <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span className="hidden xl:inline">Threshold</span>
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                onClick={() => openProductHistory(product.id)}
                                title={`View movement history for ${product.name}`}
                                className="inline-flex items-center gap-1 px-2 py-1.5 bg-ivory-light hover:bg-ivory text-umber-dark text-xs font-medium border border-gold/35 rounded-[2px]"
                              >
                                <History className="w-3.5 h-3.5 text-gold-dark" aria-hidden="true" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: STOCK MOVEMENT HISTORY */}
      {activeTab === 'history' && (
        <div className="space-y-4">
          <div className="bg-white border border-gold/35 p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {MOVEMENT_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setHistoryType(f.id)}
                  className={`px-3 py-1.5 text-xs font-medium border rounded-[2px] transition-colors ${
                    historyType === f.id
                      ? 'bg-maroon text-ivory border-gold/60'
                      : 'bg-ivory-light text-umber-dark border-gold/35 hover:border-maroon'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="inv-history-product" className="text-xs text-umber-dark font-medium">
                Sweet:
              </label>
              <select
                id="inv-history-product"
                value={historyProductId}
                onChange={(e) => setHistoryProductId(e.target.value)}
                className="px-3 py-1.5 bg-ivory-light border border-gold/40 text-xs sm:text-sm text-burgundy rounded-[2px]"
              >
                <option value="all">All Sweets</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="bg-white border border-gold/35 shadow-sm overflow-hidden">
            {!historyReady ? (
              <div className="p-8 text-center text-sm text-umber">
                The <code>public.inventory_movements</code> table will populate automatically once{' '}
                <code>20261203000000_inventory_management.sql</code> is applied in Supabase SQL
                Editor.
              </div>
            ) : historyLoading ? (
              <div className="p-10 flex items-center justify-center gap-2 text-sm text-umber">
                <Loader2 className="w-5 h-5 animate-spin text-maroon" aria-hidden="true" />
                <span>Loading stock movement history…</span>
              </div>
            ) : movements.length === 0 ? (
              <div className="p-10 text-center text-sm text-umber">
                No stock movements recorded yet for the selected filters.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-ivory-light border-b border-gold/30 text-[11px] uppercase tracking-[0.12em] text-umber-dark">
                      <th className="py-3 px-4 font-semibold">Date &amp; Time (IST)</th>
                      <th className="py-3 px-4 font-semibold">Sweet</th>
                      <th className="py-3 px-4 font-semibold">Movement Type</th>
                      <th className="py-3 px-4 font-semibold text-right">Quantity</th>
                      <th className="py-3 px-4 font-semibold text-right">Physical (Before → After)</th>
                      <th className="py-3 px-4 font-semibold text-right">Available After</th>
                      <th className="py-3 px-4 font-semibold">Related Order / Note</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gold/15">
                    {movements.map((mv) => {
                      const meta = MOVEMENT_TYPE_META[mv.movement_type] || {
                        label: mv.movement_type,
                        badgeClass: 'bg-ivory text-burgundy border-gold/40',
                      };
                      const isPositive = mv.quantity_grams > 0;
                      return (
                        <tr key={mv.id} className="hover:bg-ivory-light/50">
                          <td className="py-3 px-4 text-xs text-umber whitespace-nowrap">
                            {formatIst(mv.created_at)}
                          </td>
                          <td className="py-3 px-4 font-medium text-burgundy">
                            {mv.product_name_snapshot}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span
                              className={`inline-flex px-2 py-0.5 text-[11px] font-semibold border rounded-[2px] ${meta.badgeClass}`}
                            >
                              {meta.label}
                            </span>
                          </td>
                          <td
                            className={`py-3 px-4 text-right font-mono font-semibold whitespace-nowrap ${
                              isPositive ? 'text-emerald-800' : 'text-maroon'
                            }`}
                          >
                            {formatKgFromGrams(mv.quantity_grams, { showSign: true })}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs text-umber whitespace-nowrap">
                            {formatKgFromGrams(mv.physical_before_grams)} →{' '}
                            <strong className="text-burgundy">
                              {formatKgFromGrams(mv.physical_after_grams)}
                            </strong>
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs font-medium text-burgundy whitespace-nowrap">
                            {formatKgFromGrams(mv.available_after_grams)}
                          </td>
                          <td className="py-3 px-4 text-xs text-umber max-w-xs">
                            {mv.order_number_snapshot && (
                              <span className="inline-block mr-1.5 px-1.5 py-0.5 font-mono text-[11px] bg-ivory border border-gold/40 text-maroon font-semibold">
                                {mv.order_number_snapshot}
                              </span>
                            )}
                            {mv.note && <span>{mv.note}</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ACTION MODAL: Add Stock / Adjust Stock / Low-Stock Threshold */}
      {modal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-burgundy-deep/65 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="inventory-modal-title"
        >
          <div className="bg-white border border-gold/50 shadow-2xl w-full max-w-md p-6 space-y-5">
            <div className="flex items-start justify-between gap-3 border-b border-gold/25 pb-3">
              <div>
                <p className="text-[10px] uppercase tracking-[0.2em] text-gold-dark font-semibold">
                  {modal.type === 'add'
                    ? 'Add Fresh Batch Stock'
                    : modal.type === 'adjust'
                      ? 'Manual Inventory Count Correction'
                      : 'Low-Stock Warning Threshold'}
                </p>
                <h3
                  id="inventory-modal-title"
                  className="font-display text-xl font-semibold text-burgundy mt-0.5"
                >
                  {modal.product.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Close modal"
                className="p-1 text-umber-light hover:text-maroon"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            {/* Live Stock Context */}
            <div className="grid grid-cols-3 gap-2 p-3 bg-ivory-light border border-gold/30 text-center text-xs">
              <div>
                <p className="text-[10px] uppercase tracking-wider text-umber-light">Physical</p>
                <p className="font-mono font-semibold text-burgundy mt-0.5">
                  {formatKgFromGrams(modal.product.physical_stock_grams || 0)}
                </p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wider text-umber-light">Allocated</p>
                <p className="font-mono font-semibold text-gold-dark mt-0.5">
                  {formatKgFromGrams(modal.product.allocated_stock_grams || 0)}
                </p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wider text-umber-light">Available</p>
                <p className="font-mono font-semibold text-emerald-800 mt-0.5">
                  {formatKgFromGrams(getAvailableStockGrams(modal.product))}
                </p>
              </div>
            </div>

            {modalError && (
              <div
                role="alert"
                className="p-3 bg-maroon/5 border border-maroon/40 text-xs text-maroon flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleModalSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="inv-modal-kg"
                  className="block text-xs uppercase tracking-wider text-umber-dark font-semibold mb-1.5"
                >
                  {modal.type === 'add'
                    ? 'Quantity to Add (kg) *'
                    : modal.type === 'adjust'
                      ? 'New Total Physical Stock (kg) *'
                      : 'Low-Stock Warning Threshold (kg) *'}
                </label>
                <input
                  id="inv-modal-kg"
                  type="number"
                  inputMode="decimal"
                  required
                  min={modal.type === 'add' ? '0.05' : '0'}
                  max="10000"
                  step="0.05"
                  value={kgInput}
                  onChange={(e) => setKgInput(e.target.value)}
                  placeholder={modal.type === 'add' ? 'e.g. 5 or 2.5' : 'e.g. 10'}
                  className="w-full px-3.5 py-2.5 bg-ivory-light border border-gold/45 text-sm text-burgundy font-mono rounded-[2px] focus:outline-none focus:border-maroon"
                />
                {modal.type === 'adjust' && Number(modal.product.allocated_stock_grams || 0) > 0 && (
                  <p className="mt-1 text-[11px] text-umber">
                    Minimum allowed is{' '}
                    <strong>{formatKgFromGrams(modal.product.allocated_stock_grams)}</strong>{' '}
                    (currently allocated to active pending orders).
                  </p>
                )}
                {modal.type === 'add' && (
                  <p className="mt-1 text-[11px] text-umber-light">
                    Supports decimal kilograms (e.g., <code>0.5</code> = 500g, <code>2.25</code> =
                    2.25 kg). Automatically restores storefront availability if currently Out of
                    Stock.
                  </p>
                )}
              </div>

              {modal.type === 'threshold' ? (
                <label className="flex items-start gap-2.5 p-3 bg-ivory-light border border-gold/35 text-xs text-burgundy cursor-pointer">
                  <input
                    type="checkbox"
                    checked={trackingToggle}
                    onChange={(e) => setTrackingToggle(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    <strong>Enable weight-based inventory tracking</strong> for this sweet
                    (automatically blocks overselling and marks Out of Stock at 0 kg).
                  </span>
                </label>
              ) : (
                <div>
                  <label
                    htmlFor="inv-modal-note"
                    className="block text-xs uppercase tracking-wider text-umber-dark font-semibold mb-1.5"
                  >
                    {modal.type === 'adjust'
                      ? 'Adjustment Reason (Required) *'
                      : 'Batch / Preparation Note (Optional)'}
                  </label>
                  <input
                    id="inv-modal-note"
                    type="text"
                    required={modal.type === 'adjust'}
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    placeholder={
                      modal.type === 'adjust'
                        ? 'e.g. Evening physical tray recount / damaged batch removed'
                        : 'e.g. Morning fresh batch prepared'
                    }
                    className="w-full px-3.5 py-2.5 bg-ivory-light border border-gold/45 text-sm text-burgundy rounded-[2px] focus:outline-none focus:border-maroon"
                  />
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-gold/25">
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={submitting}
                  className="px-4 py-2 bg-white hover:bg-ivory-light text-umber-dark text-xs sm:text-sm font-medium border border-gold/40 rounded-[2px]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-5 py-2 bg-maroon hover:bg-burgundy disabled:opacity-50 text-ivory text-xs sm:text-sm font-semibold border border-gold/50 rounded-[2px]"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                  <span>
                    {modal.type === 'add'
                      ? 'Add Stock'
                      : modal.type === 'adjust'
                        ? 'Save Adjustment'
                        : 'Save Threshold'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

