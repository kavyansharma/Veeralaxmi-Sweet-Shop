import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Package,
  PackageX,
  RefreshCw,
  ShoppingBag,
} from 'lucide-react';
import { formatPricePaise } from '../lib/catalogService';
import { fetchAdminOverviewMetrics } from './adminService';

function formatIstShort(iso) {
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

export default function AdminOverview({ onNavigatePath }) {
  const [metrics, setMetrics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadMetrics = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchAdminOverviewMetrics();
      setMetrics(data);
    } catch (err) {
      setError(err?.message || 'Unable to load dashboard metrics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMetrics();
  }, [loadMetrics]);

  const cards = metrics
    ? [
        {
          label: 'Total Orders',
          value: metrics.totalOrders,
          icon: ShoppingBag,
          accent: 'text-maroon',
        },
        {
          label: 'Pending Orders',
          value: metrics.pendingOrders,
          icon: Clock,
          accent: 'text-gold-dark',
        },
        {
          label: 'Confirmed Orders',
          value: metrics.confirmedOrders,
          icon: CheckCircle2,
          accent: 'text-burgundy',
        },
        {
          label: 'Completed Orders',
          value: metrics.completedOrders,
          icon: CheckCircle2,
          accent: 'text-emerald-800',
        },
        {
          label: 'Total Products',
          value: metrics.totalProducts,
          icon: Package,
          accent: 'text-maroon',
        },
        {
          label: 'Products Unavailable',
          value: metrics.unavailableProducts,
          icon: PackageX,
          accent: 'text-umber-dark',
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-burgundy">
            Store Overview
          </h2>
          <p className="text-sm text-umber mt-1">
            Live order activity and catalogue health directly from Supabase.
          </p>
        </div>
        <button
          type="button"
          onClick={loadMetrics}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 bg-white hover:bg-ivory-light text-burgundy text-xs sm:text-sm font-medium border border-gold/45 rounded-[2px] transition-colors self-start sm:self-auto"
        >
          <RefreshCw className={`w-4 h-4 text-maroon ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Refresh Data</span>
        </button>
      </div>

      {/* Error Alert */}
      {error && (
        <div
          role="alert"
          className="p-4 bg-white border border-maroon/45 text-sm text-maroon flex items-start gap-3 shadow-sm"
        >
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Low Stock / Out of Stock Alert */}
      {metrics && (metrics.lowStockProducts > 0 || metrics.outOfStockProducts > 0) && (
        <div
          role="status"
          className="p-4 bg-white border border-gold/55 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-gold-dark shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="text-xs sm:text-sm font-semibold uppercase tracking-[0.14em] text-burgundy">
                Inventory Attention Needed
              </p>
              <p className="text-xs sm:text-sm text-umber mt-0.5">
                {metrics.outOfStockProducts > 0 && (
                  <>
                    <strong className="text-maroon">{metrics.outOfStockProducts}</strong> sweet
                    {metrics.outOfStockProducts === 1 ? '' : 's'} currently Out of Stock
                  </>
                )}
                {metrics.outOfStockProducts > 0 && metrics.lowStockProducts > 0 && ' · '}
                {metrics.lowStockProducts > 0 && (
                  <>
                    <strong className="text-amber-800">{metrics.lowStockProducts}</strong> sweet
                    {metrics.lowStockProducts === 1 ? '' : 's'} running Low Stock
                  </>
                )}
                .
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigatePath('/admin/inventory')}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-maroon hover:bg-burgundy text-ivory text-xs font-medium border border-gold/50 rounded-[2px] shrink-0 self-start sm:self-center"
          >
            <span>Open Inventory</span>
            <ArrowRight className="w-3.5 h-3.5 text-gold-pale" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* TEST Prices Active Warning */}
      {metrics && metrics.testVariantCount > 0 && (
        <div
          role="status"
          className="p-4 bg-white border border-maroon/45 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-maroon shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="text-xs sm:text-sm font-semibold uppercase tracking-[0.14em] text-maroon">
                Provisional TEST Prices Active ({metrics.testVariantCount} variants)
              </p>
              <p className="text-xs sm:text-sm text-umber mt-0.5">
                Customer checkout submission remains locked for any cart containing{' '}
                <code>TEST-</code> SKUs. Replace provisional variants in Products &amp; Pricing once
                real shop prices are confirmed.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigatePath('/admin/products')}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-maroon hover:bg-burgundy text-ivory text-xs font-medium border border-gold/50 rounded-[2px] shrink-0 self-start sm:self-center"
          >
            <span>Manage Prices</span>
            <ArrowRight className="w-3.5 h-3.5 text-gold-pale" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Metric Cards */}
      {loading && !metrics ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 animate-pulse">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="bg-white border border-gold/30 p-5 h-28" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {cards.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.label}
                className="bg-white border border-gold/35 shadow-sm p-5 flex items-start justify-between gap-4"
              >
                <div>
                  <p className="text-xs uppercase tracking-[0.16em] text-umber-light font-semibold">
                    {card.label}
                  </p>
                  <p className="mt-2 font-display text-3xl sm:text-4xl font-semibold text-burgundy">
                    {card.value}
                  </p>
                </div>
                <div className="w-10 h-10 flex items-center justify-center bg-ivory-light border border-gold/35 shrink-0">
                  <Icon className={`w-5 h-5 ${card.accent}`} aria-hidden="true" />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Recent Orders Panel */}
      <div className="bg-white border border-gold/35 shadow-sm">
        <div className="px-5 py-4 border-b border-gold/25 flex items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-xl font-semibold text-burgundy">Recent Orders</h3>
            <p className="text-xs text-umber-light mt-0.5">Latest customer orders recorded in Supabase</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigatePath('/admin/orders')}
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-maroon hover:text-burgundy"
          >
            <span>View All Orders</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {!loading && metrics?.recentOrders?.length === 0 ? (
          <div className="p-8 text-center text-sm text-umber">
            No customer orders have been placed yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-ivory-light border-b border-gold/25 text-[11px] uppercase tracking-[0.14em] text-umber-dark">
                  <th className="py-3 px-4 font-semibold">Order #</th>
                  <th className="py-3 px-4 font-semibold">Customer</th>
                  <th className="py-3 px-4 font-semibold">Placed (IST)</th>
                  <th className="py-3 px-4 font-semibold">Type</th>
                  <th className="py-3 px-4 font-semibold">Total</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gold/15">
                {(metrics?.recentOrders || []).map((order) => (
                  <tr key={order.id} className="hover:bg-ivory-light/50">
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-maroon">
                      {order.order_number}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-burgundy">{order.customer_name}</p>
                      <p className="text-xs text-umber-light">{order.customer_phone}</p>
                    </td>
                    <td className="py-3 px-4 text-xs text-umber">{formatIstShort(order.placed_at)}</td>
                    <td className="py-3 px-4 text-xs capitalize text-umber-dark">
                      {order.fulfillment_type}
                    </td>
                    <td className="py-3 px-4 font-medium text-burgundy">
                      {formatPricePaise(order.total_paise) || '₹0'}
                    </td>
                    <td className="py-3 px-4">
                      <span className="inline-flex px-2 py-0.5 text-[11px] font-medium capitalize bg-ivory border border-gold/40 text-burgundy rounded-[2px]">
                        {String(order.status || '').replace(/_/g, ' ')}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

