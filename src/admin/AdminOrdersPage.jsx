import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Clock,
  Loader2,
  MapPin,
  MessageSquarePlus,
  RefreshCw,
  Search,
  Store,
  Truck,
  X,
  XCircle,
} from 'lucide-react';
import { formatPricePaise, formatWeightGrams } from '../lib/catalogService';
import { useAdminAuth } from './AdminAuthContext';
import {
  appendOrderAdminNote,
  fetchAdminOrders,
  getPermittedNextStatuses,
  updateOrderStatus,
} from './adminService';

const STATUS_FILTERS = [
  'all',
  'pending',
  'confirmed',
  'preparing',
  'ready',
  'out_for_delivery',
  'completed',
  'cancelled',
];

const STATUS_LABELS = {
  all: 'All',
  pending: 'Pending',
  confirmed: 'Confirmed',
  preparing: 'Preparing',
  ready: 'Ready',
  out_for_delivery: 'Out for Delivery',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

const ACTION_LABELS = {
  confirmed: 'Confirm Order',
  preparing: 'Mark Preparing',
  ready: 'Mark Ready',
  out_for_delivery: 'Mark Out for Delivery',
  completed: 'Mark Completed',
};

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

function formatPaymentMethod(code, fulfillmentType) {
  if (code === 'pay_on_delivery') return 'Pay on Delivery';
  if (code === 'pay_at_pickup') return 'Pay at Store Pickup';
  if (code === 'online') return 'Online Payment';
  return fulfillmentType === 'pickup' ? 'Pay at Store Pickup' : 'Pay on Delivery';
}

export default function AdminOrdersPage() {
  const { adminProfile, user } = useAdminAuth();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const [statusFilter, setStatusFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedOrderId, setSelectedOrderId] = useState(null);

  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [showCancelForm, setShowCancelForm] = useState(false);

  const [noteText, setNoteText] = useState('');
  const [noteVisibleToCustomer, setNoteVisibleToCustomer] = useState(false);
  const [savingNote, setSavingNote] = useState(false);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchAdminOrders();
      setOrders(data);
    } catch (err) {
      setError(err?.message || 'Unable to load orders.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const filteredOrders = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return orders.filter((order) => {
      if (statusFilter !== 'all' && order.status !== statusFilter) return false;
      if (!q) return true;
      return (
        order.order_number.toLowerCase().includes(q) ||
        order.customer_name.toLowerCase().includes(q) ||
        order.customer_phone.toLowerCase().includes(q)
      );
    });
  }, [orders, statusFilter, searchTerm]);

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) || null,
    [orders, selectedOrderId]
  );

  const handleTransition = async (order, nextStatus, reason = null) => {
    if (updatingStatus) return;
    setUpdatingStatus(true);
    setError('');
    try {
      await updateOrderStatus(order.id, nextStatus, reason);
      setFeedback(
        `Order ${order.order_number} updated to "${STATUS_LABELS[nextStatus] || nextStatus}".`
      );
      setShowCancelForm(false);
      setCancelReason('');
      await loadOrders();
    } catch (err) {
      setError(err?.message || 'Unable to update order status.');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleAddNote = async (e) => {
    e.preventDefault();
    if (!selectedOrder || !noteText.trim() || savingNote) return;
    setSavingNote(true);
    setError('');
    try {
      await appendOrderAdminNote(selectedOrder.id, noteText, noteVisibleToCustomer, {
        adminProfileId: adminProfile?.id,
        userId: user?.id,
      });
      setNoteText('');
      setNoteVisibleToCustomer(false);
      setFeedback(`Added audit note to ${selectedOrder.order_number}.`);
      await loadOrders();
    } catch (err) {
      setError(err?.message || 'Unable to append order note.');
    } finally {
      setSavingNote(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-burgundy">
            Order Management
          </h2>
          <p className="text-sm text-umber mt-1">
            Inspect incoming orders, advance permitted statuses, and review immutable order history.
          </p>
        </div>
        <button
          type="button"
          onClick={loadOrders}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 bg-white hover:bg-ivory-light text-burgundy text-xs sm:text-sm font-medium border border-gold/45 rounded-[2px] self-start sm:self-auto"
        >
          <RefreshCw className={`w-4 h-4 text-maroon ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Refresh Orders</span>
        </button>
      </div>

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

      {/* Filters & Search */}
      <div className="bg-white border border-gold/35 p-4 space-y-3">
        <div className="relative">
          <Search
            className="w-4 h-4 text-umber-light absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by order number, customer name, or phone…"
            className="w-full pl-9 pr-3 py-2 bg-ivory-light border border-gold/40 text-sm text-burgundy rounded-[2px] focus:outline-none focus:ring-2 focus:ring-gold"
          />
        </div>

        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter orders by status">
          {STATUS_FILTERS.map((st) => {
            const count = st === 'all' ? orders.length : orders.filter((o) => o.status === st).length;
            const active = statusFilter === st;
            return (
              <button
                key={st}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-xs font-medium border rounded-[2px] transition-colors ${
                  active
                    ? 'bg-maroon text-ivory border-gold/60'
                    : 'bg-ivory-light text-umber-dark border-gold/35 hover:border-maroon'
                }`}
              >
                {STATUS_LABELS[st]} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Split: Orders Table + Selected Order Detail */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className={`${selectedOrder ? 'xl:col-span-7' : 'xl:col-span-12'} bg-white border border-gold/35 shadow-sm`}>
          {loading && orders.length === 0 ? (
            <div className="p-10 text-center text-sm text-umber">
              <Loader2 className="w-6 h-6 animate-spin text-maroon mx-auto mb-2" />
              Loading orders…
            </div>
          ) : filteredOrders.length === 0 ? (
            <div className="p-10 text-center text-sm text-umber">
              No orders match the current filter.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-ivory-light border-b border-gold/25 text-[11px] uppercase tracking-[0.14em] text-umber-dark">
                    <th className="py-3 px-4 font-semibold">Order</th>
                    <th className="py-3 px-4 font-semibold">Customer</th>
                    <th className="py-3 px-4 font-semibold">Items</th>
                    <th className="py-3 px-4 font-semibold">Fulfillment &amp; Pay</th>
                    <th className="py-3 px-4 font-semibold">Total</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gold/15">
                  {filteredOrders.map((order) => {
                    const isSelected = selectedOrderId === order.id;
                    const itemCount = (order.order_items || []).reduce((s, i) => s + i.quantity, 0);
                    return (
                      <tr
                        key={order.id}
                        onClick={() => {
                          setSelectedOrderId(order.id);
                          setShowCancelForm(false);
                          setCancelReason('');
                        }}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-ivory' : 'hover:bg-ivory-light/60'
                        }`}
                      >
                        <td className="py-3 px-4">
                          <p className="font-mono text-xs font-semibold text-maroon">
                            {order.order_number}
                          </p>
                          <p className="text-[11px] text-umber-light mt-0.5">
                            {formatIst(order.placed_at)}
                          </p>
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-medium text-burgundy">{order.customer_name}</p>
                          <p className="text-xs text-umber-light">{order.customer_phone}</p>
                        </td>
                        <td className="py-3 px-4 text-xs text-umber">
                          {itemCount} {itemCount === 1 ? 'item' : 'items'}
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <p className="capitalize text-burgundy font-medium">
                            {order.fulfillment_type}
                          </p>
                          <p className="text-[11px] text-umber-light capitalize">
                            {formatPaymentMethod(order.payment_method_preference, order.fulfillment_type)} ·{' '}
                            {order.payment_status}
                          </p>
                        </td>
                        <td className="py-3 px-4 font-semibold text-maroon whitespace-nowrap">
                          {formatPricePaise(order.total_paise)}
                        </td>
                        <td className="py-3 px-4">
                          <span className="inline-flex px-2 py-0.5 text-[11px] font-medium capitalize bg-ivory-light border border-gold/45 text-burgundy rounded-[2px]">
                            {STATUS_LABELS[order.status] || order.status}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Selected Order Detail Drawer / Panel */}
        {selectedOrder && (
          <aside className="xl:col-span-5 bg-white border border-gold/45 shadow-heritage p-5 space-y-5">
            <div className="flex items-start justify-between gap-3 border-b border-gold/25 pb-4">
              <div>
                <p className="text-[10px] uppercase tracking-[0.2em] text-gold-dark font-semibold">
                  Order Details
                </p>
                <h3 className="font-mono text-base font-semibold text-maroon mt-0.5">
                  {selectedOrder.order_number}
                </h3>
                <p className="text-xs text-umber-light mt-0.5">
                  Placed {formatIst(selectedOrder.placed_at)} IST · Channel: {selectedOrder.channel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrderId(null)}
                aria-label="Close order details"
                className="p-1 text-umber-light hover:text-maroon"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Customer & Fulfillment */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 bg-ivory-light border border-gold/30 space-y-1">
                <p className="uppercase tracking-[0.14em] text-gold-dark font-semibold">Customer</p>
                <p className="text-sm font-medium text-burgundy">{selectedOrder.customer_name}</p>
                <p className="text-umber">{selectedOrder.customer_phone}</p>
                {selectedOrder.customer_email && (
                  <p className="text-umber-light break-all">{selectedOrder.customer_email}</p>
                )}
              </div>

              <div className="p-3 bg-ivory-light border border-gold/30 space-y-1">
                <p className="uppercase tracking-[0.14em] text-gold-dark font-semibold inline-flex items-center gap-1">
                  {selectedOrder.fulfillment_type === 'pickup' ? (
                    <Store className="w-3.5 h-3.5 text-maroon" />
                  ) : (
                    <Truck className="w-3.5 h-3.5 text-maroon" />
                  )}
                  <span>
                    {selectedOrder.fulfillment_type === 'pickup' ? 'Store Pickup' : 'Home Delivery'}
                  </span>
                </p>
                {selectedOrder.fulfillment_type === 'delivery' ? (
                  <p className="text-umber leading-relaxed">
                    <MapPin className="w-3 h-3 inline mr-1 text-maroon" />
                    {[
                      selectedOrder.delivery_address_line1,
                      selectedOrder.delivery_address_line2,
                      selectedOrder.delivery_landmark,
                      selectedOrder.delivery_city,
                      selectedOrder.delivery_state,
                      selectedOrder.delivery_postal_code,
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </p>
                ) : (
                  <p className="text-umber">Customer collects from shop counter.</p>
                )}
                {selectedOrder.delivery_zones?.name && (
                  <p className="text-[11px] text-umber-light">
                    Zone: {selectedOrder.delivery_zones.name}
                  </p>
                )}
              </div>
            </div>

            {selectedOrder.special_instructions && (
              <div className="p-3 bg-ivory border border-gold/35 text-xs text-burgundy">
                <strong>Customer Instructions:</strong> {selectedOrder.special_instructions}
              </div>
            )}

            {/* Read-only Historical Line Items & Totals */}
            <div className="border border-gold/30">
              <div className="px-3.5 py-2.5 bg-ivory border-b border-gold/25 flex items-center justify-between">
                <span className="text-xs uppercase tracking-[0.14em] text-burgundy font-semibold">
                  Ordered Items (Immutable Snapshot)
                </span>
                <span className="text-[11px] text-umber-light capitalize">
                  {formatPaymentMethod(
                    selectedOrder.payment_method_preference,
                    selectedOrder.fulfillment_type
                  )}{' '}
                  · {selectedOrder.payment_status}
                </span>
              </div>
              <ul className="divide-y divide-gold/15 px-3.5 text-xs">
                {(selectedOrder.order_items || []).map((item) => (
                  <li key={item.id} className="py-2.5 flex items-start justify-between gap-2">
                    <div>
                      <p className="font-medium text-burgundy">{item.product_name_snapshot}</p>
                      <p className="text-umber-light">
                        {item.variant_label_snapshot} ({formatWeightGrams(item.weight_grams_snapshot)})
                        × {item.quantity} @ {formatPricePaise(item.unit_price_paise_snapshot)}
                      </p>
                    </div>
                    <span className="font-medium text-maroon shrink-0">
                      {formatPricePaise(item.line_total_paise)}
                    </span>
                  </li>
                ))}
              </ul>
              <dl className="px-3.5 py-3 bg-ivory-light border-t border-gold/25 space-y-1 text-xs">
                <div className="flex justify-between">
                  <dt className="text-umber">Subtotal</dt>
                  <dd className="font-medium text-burgundy">
                    {formatPricePaise(selectedOrder.subtotal_paise)}
                  </dd>
                </div>
                {selectedOrder.discount_paise > 0 && (
                  <div className="flex justify-between">
                    <dt className="text-umber">Discount</dt>
                    <dd className="font-medium text-burgundy">
                      -{formatPricePaise(selectedOrder.discount_paise)}
                    </dd>
                  </div>
                )}
                <div className="flex justify-between">
                  <dt className="text-umber">Delivery Charge</dt>
                  <dd className="font-medium text-burgundy">
                    {selectedOrder.delivery_fee_paise === 0
                      ? 'Free'
                      : formatPricePaise(selectedOrder.delivery_fee_paise)}
                  </dd>
                </div>
                {selectedOrder.tax_paise > 0 && (
                  <div className="flex justify-between">
                    <dt className="text-umber">Tax</dt>
                    <dd className="font-medium text-burgundy">
                      {formatPricePaise(selectedOrder.tax_paise)}
                    </dd>
                  </div>
                )}
                <div className="pt-2 border-t border-gold/30 flex justify-between text-sm font-semibold">
                  <dt className="text-burgundy">Total</dt>
                  <dd className="text-maroon">{formatPricePaise(selectedOrder.total_paise)}</dd>
                </div>
              </dl>
            </div>

            {/* Permitted Order Status Transitions */}
            <div className="space-y-3 border-t border-gold/25 pt-4">
              <div className="flex items-center justify-between">
                <p className="text-xs uppercase tracking-[0.14em] text-gold-dark font-semibold">
                  Update Status
                </p>
                <span className="px-2 py-0.5 text-xs font-semibold bg-maroon text-ivory rounded-[2px]">
                  {STATUS_LABELS[selectedOrder.status] || selectedOrder.status}
                </span>
              </div>

              {(() => {
                const permitted = getPermittedNextStatuses(
                  selectedOrder.status,
                  selectedOrder.fulfillment_type
                );
                const forwardSteps = permitted.filter((s) => s !== 'cancelled');
                const canCancel = permitted.includes('cancelled');

                if (permitted.length === 0) {
                  return (
                    <p className="text-xs text-umber bg-ivory-light p-3 border border-gold/25">
                      This order is finalized ({STATUS_LABELS[selectedOrder.status]}). Historical
                      finalized orders are immutable.
                      {selectedOrder.cancellation_reason
                        ? ` Reason: ${selectedOrder.cancellation_reason}`
                        : ''}
                    </p>
                  );
                }

                return (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap gap-2">
                      {forwardSteps.map((nextStatus) => (
                        <button
                          key={nextStatus}
                          type="button"
                          disabled={updatingStatus}
                          onClick={() => handleTransition(selectedOrder, nextStatus)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-maroon hover:bg-burgundy disabled:opacity-50 text-ivory text-xs font-semibold border border-gold/50 rounded-[2px]"
                        >
                          {updatingStatus && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                          <span>{ACTION_LABELS[nextStatus] || nextStatus}</span>
                        </button>
                      ))}

                      {canCancel && !showCancelForm && (
                        <button
                          type="button"
                          disabled={updatingStatus}
                          onClick={() => setShowCancelForm(true)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-maroon/5 text-maroon text-xs font-medium border border-maroon/40 rounded-[2px]"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Cancel Order</span>
                        </button>
                      )}
                    </div>

                    {showCancelForm && canCancel && (
                      <div className="p-3 bg-maroon/5 border border-maroon/35 space-y-2">
                        <label className="block text-xs font-medium text-maroon">
                          Cancellation Reason
                        </label>
                        <input
                          type="text"
                          value={cancelReason}
                          onChange={(e) => setCancelReason(e.target.value)}
                          placeholder="e.g. Customer requested cancellation"
                          className="w-full px-3 py-1.5 bg-white border border-maroon/35 text-xs text-burgundy rounded-[2px]"
                        />
                        {selectedOrder.stock_reserved && (
                          <p className="text-[11px] text-umber">
                            Note: Tracked stock restocking is server-managed. Verify variant stock
                            counts if any item used tracked inventory.
                          </p>
                        )}
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={updatingStatus}
                            onClick={() =>
                              handleTransition(selectedOrder, 'cancelled', cancelReason)
                            }
                            className="px-3 py-1.5 bg-maroon text-ivory text-xs font-semibold rounded-[2px]"
                          >
                            Confirm Cancellation
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowCancelForm(false)}
                            className="px-3 py-1.5 bg-white text-umber text-xs border border-gold/40 rounded-[2px]"
                          >
                            Keep Order
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* Order Event Timeline & Append Admin Note */}
            <div className="space-y-3 border-t border-gold/25 pt-4">
              <p className="text-xs uppercase tracking-[0.14em] text-gold-dark font-semibold">
                Order History Timeline ({(selectedOrder.order_events || []).length})
              </p>

              <ul className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {(selectedOrder.order_events || []).map((ev) => (
                  <li
                    key={ev.id}
                    className="p-2.5 bg-ivory-light border border-gold/25 text-xs space-y-0.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-burgundy capitalize">
                        {String(ev.event_type || '').replace(/_/g, ' ')}
                      </span>
                      <span className="text-[10px] text-umber-light inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {formatIst(ev.created_at)}
                      </span>
                    </div>
                    {ev.description && <p className="text-umber">{ev.description}</p>}
                    <p className="text-[10px] text-umber-light uppercase tracking-wider">
                      Actor: {ev.actor_type} · {ev.is_customer_visible ? 'Customer-visible' : 'Internal'}
                    </p>
                  </li>
                ))}
              </ul>

              <form onSubmit={handleAddNote} className="space-y-2 pt-2 border-t border-gold/20">
                <label className="block text-[11px] uppercase tracking-wider text-umber-dark font-semibold">
                  Append Audit Note
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    placeholder="Add internal preparation or delivery note…"
                    className="flex-1 px-3 py-1.5 bg-ivory-light border border-gold/40 text-xs text-burgundy rounded-[2px]"
                  />
                  <button
                    type="submit"
                    disabled={savingNote || !noteText.trim()}
                    className="inline-flex items-center gap-1 px-3 py-1.5 bg-burgundy hover:bg-maroon disabled:opacity-45 text-ivory text-xs font-medium rounded-[2px]"
                  >
                    <MessageSquarePlus className="w-3.5 h-3.5" />
                    <span>Add</span>
                  </button>
                </div>
                <label className="inline-flex items-center gap-1.5 text-[11px] text-umber">
                  <input
                    type="checkbox"
                    checked={noteVisibleToCustomer}
                    onChange={(e) => setNoteVisibleToCustomer(e.target.checked)}
                  />
                  <span>Visible to customer</span>
                </label>
              </form>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
