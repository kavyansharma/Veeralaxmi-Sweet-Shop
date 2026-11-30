import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Edit3,
  Loader2,
  MapPin,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { formatPricePaise } from '../lib/catalogService';
import { SHOP_ORIGIN } from '../config/siteConfig';
import { useAdminAuth } from './AdminAuthContext';
import {
  deleteDeliveryZone,
  fetchAdminSettingsAndZones,
  paiseToRupeesInput,
  rupeesToPaise,
  saveDeliveryZone,
  updateStoreSettings,
} from './adminService';

const EMPTY_ZONE_FORM = {
  name: '',
  postal_codes: '',
  delivery_fee_rupees: '0',
  min_order_rupees: '0',
  free_delivery_threshold_rupees: '',
  estimated_delivery_text: '',
  display_order: 10,
  is_active: true,
};

export default function AdminSettingsPage() {
  const { canManageCatalog, isOwner } = useAdminAuth();

  const [settingsId, setSettingsId] = useState(null);
  const [hasRoadDeliveryColumns, setHasRoadDeliveryColumns] = useState(false);
  const [settingsForm, setSettingsForm] = useState({
    store_name: '',
    tagline: '',
    contact_phone: '',
    whatsapp_number: '',
    contact_email: '',
    address_text: '',
    opening_hours_text: '',
    google_maps_embed_url: '',
    google_maps_directions_url: '',
    instagram_url: '',
    facebook_url: '',
    is_accepting_orders: true,
    min_order_rupees: '0',
    default_delivery_fee_rupees: '0',
    store_latitude: String(SHOP_ORIGIN.latitude),
    store_longitude: String(SHOP_ORIGIN.longitude),
    max_delivery_distance_km: String(SHOP_ORIGIN.maxDeliveryDistanceKm),
    currency: 'INR',
  });

  const [zones, setZones] = useState([]);
  const [editingZoneId, setEditingZoneId] = useState(null);
  const [zoneForm, setZoneForm] = useState(EMPTY_ZONE_FORM);

  const [loading, setLoading] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [savingZone, setSavingZone] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { settings, zones: loadedZones } = await fetchAdminSettingsAndZones();
      if (settings) {
        setSettingsId(settings.id);
        const supportsRoadCols =
          'store_latitude' in settings &&
          'store_longitude' in settings &&
          'max_delivery_distance_km' in settings;
        setHasRoadDeliveryColumns(supportsRoadCols);
        setSettingsForm({
          store_name: settings.store_name || '',
          tagline: settings.tagline || '',
          contact_phone: settings.contact_phone || '',
          whatsapp_number: settings.whatsapp_number || '',
          contact_email: settings.contact_email || '',
          address_text: settings.address_text || '',
          opening_hours_text: settings.opening_hours_text || '',
          google_maps_embed_url: settings.google_maps_embed_url || '',
          google_maps_directions_url: settings.google_maps_directions_url || '',
          instagram_url: settings.instagram_url || '',
          facebook_url: settings.facebook_url || '',
          is_accepting_orders: settings.is_accepting_orders !== false,
          min_order_rupees: paiseToRupeesInput(settings.min_order_paise),
          default_delivery_fee_rupees: paiseToRupeesInput(settings.default_delivery_fee_paise),
          store_latitude:
            settings.store_latitude !== null && settings.store_latitude !== undefined
              ? String(settings.store_latitude)
              : String(SHOP_ORIGIN.latitude),
          store_longitude:
            settings.store_longitude !== null && settings.store_longitude !== undefined
              ? String(settings.store_longitude)
              : String(SHOP_ORIGIN.longitude),
          max_delivery_distance_km:
            settings.max_delivery_distance_km !== null &&
            settings.max_delivery_distance_km !== undefined
              ? String(settings.max_delivery_distance_km)
              : String(SHOP_ORIGIN.maxDeliveryDistanceKm),
          currency: settings.currency || 'INR',
        });
      }
      setZones(loadedZones);
    } catch (err) {
      setError(err?.message || 'Unable to load store settings and delivery zones.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    if (!canManageCatalog || !settingsId || savingSettings) return;
    setError('');

    if (!settingsForm.store_name.trim()) {
      return setError('Store name cannot be blank.');
    }
    const minOrderPaise = rupeesToPaise(settingsForm.min_order_rupees || 0);
    const defaultFeePaise = rupeesToPaise(settingsForm.default_delivery_fee_rupees || 0);
    if (!Number.isFinite(minOrderPaise) || minOrderPaise < 0) {
      return setError('Minimum order value must be 0 or greater.');
    }
    if (!Number.isFinite(defaultFeePaise) || defaultFeePaise < 0) {
      return setError('Default delivery charge must be 0 or greater.');
    }

    const storeLat = Number(settingsForm.store_latitude);
    const storeLng = Number(settingsForm.store_longitude);
    const maxDistanceKm = Number(settingsForm.max_delivery_distance_km);
    if (hasRoadDeliveryColumns) {
      if (!Number.isFinite(storeLat) || storeLat < -90 || storeLat > 90) {
        return setError('Shop origin latitude must be between -90 and 90.');
      }
      if (!Number.isFinite(storeLng) || storeLng < -180 || storeLng > 180) {
        return setError('Shop origin longitude must be between -180 and 180.');
      }
      if (!Number.isFinite(maxDistanceKm) || maxDistanceKm <= 0 || maxDistanceKm > 200) {
        return setError('Maximum delivery distance must be between 1 and 200 km.');
      }
    }

    setSavingSettings(true);
    try {
      await updateStoreSettings(settingsId, {
        ...settingsForm,
        min_order_paise: minOrderPaise,
        default_delivery_fee_paise: defaultFeePaise,
        store_latitude: storeLat,
        store_longitude: storeLng,
        max_delivery_distance_km: maxDistanceKm,
        includeRoadDeliveryFields: hasRoadDeliveryColumns,
      });
      setFeedback('Store settings saved to Supabase.');
      await loadAll();
    } catch (err) {
      setError(err?.message || 'Failed to save store settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const startEditZone = (zone) => {
    setEditingZoneId(zone.id);
    setZoneForm({
      name: zone.name || '',
      postal_codes: Array.isArray(zone.postal_codes) ? zone.postal_codes.join(', ') : '',
      delivery_fee_rupees: paiseToRupeesInput(zone.delivery_fee_paise),
      min_order_rupees: paiseToRupeesInput(zone.min_order_paise),
      free_delivery_threshold_rupees: paiseToRupeesInput(zone.free_delivery_threshold_paise),
      estimated_delivery_text: zone.estimated_delivery_text || '',
      display_order: zone.display_order ?? 10,
      is_active: Boolean(zone.is_active),
    });
  };

  const handleSaveZone = async (e) => {
    e.preventDefault();
    if (!canManageCatalog || savingZone) return;
    setError('');

    if (!zoneForm.name.trim()) return setError('Delivery zone name is required.');
    const feePaise = rupeesToPaise(zoneForm.delivery_fee_rupees || 0);
    const minOrderPaise = rupeesToPaise(zoneForm.min_order_rupees || 0);
    const freeThresholdPaise =
      zoneForm.free_delivery_threshold_rupees === ''
        ? null
        : rupeesToPaise(zoneForm.free_delivery_threshold_rupees);

    if (!Number.isFinite(feePaise) || feePaise < 0) {
      return setError('Zone delivery charge must be 0 or greater.');
    }
    if (!Number.isFinite(minOrderPaise) || minOrderPaise < 0) {
      return setError('Zone minimum order must be 0 or greater.');
    }
    if (freeThresholdPaise !== null && (!Number.isFinite(freeThresholdPaise) || freeThresholdPaise < 0)) {
      return setError('Free delivery threshold must be 0 or greater, or left blank.');
    }

    const postalCodes = zoneForm.postal_codes
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const invalidPin = postalCodes.find((p) => !/^\d{6}$/.test(p));
    if (invalidPin) {
      return setError(`Invalid PIN code "${invalidPin}". Use comma-separated 6-digit PIN codes.`);
    }

    setSavingZone(true);
    try {
      await saveDeliveryZone(
        {
          name: zoneForm.name.trim(),
          postal_codes: postalCodes,
          delivery_fee_paise: feePaise,
          min_order_paise: minOrderPaise,
          free_delivery_threshold_paise: freeThresholdPaise,
          estimated_delivery_text: zoneForm.estimated_delivery_text.trim() || null,
          display_order: Number(zoneForm.display_order) || 0,
          is_active: Boolean(zoneForm.is_active),
        },
        editingZoneId
      );
      setFeedback(
        editingZoneId
          ? `Updated delivery zone "${zoneForm.name.trim()}".`
          : `Created delivery zone "${zoneForm.name.trim()}".`
      );
      setEditingZoneId(null);
      setZoneForm(EMPTY_ZONE_FORM);
      await loadAll();
    } catch (err) {
      setError(err?.message || 'Failed to save delivery zone.');
    } finally {
      setSavingZone(false);
    }
  };

  const handleToggleZoneActive = async (zone) => {
    if (!canManageCatalog) return;
    setError('');
    try {
      await saveDeliveryZone({ ...zone, is_active: !zone.is_active }, zone.id);
      setFeedback(`Zone "${zone.name}" ${!zone.is_active ? 'activated' : 'deactivated'}.`);
      await loadAll();
    } catch (err) {
      setError(err?.message || 'Failed to update delivery zone.');
    }
  };

  const handleDeleteZone = async (zone) => {
    if (!isOwner) return;
    if (!window.confirm(`Delete delivery zone "${zone.name}"?`)) return;
    setError('');
    try {
      await deleteDeliveryZone(zone.id);
      setFeedback(`Deleted delivery zone "${zone.name}".`);
      await loadAll();
    } catch (err) {
      setError(err?.message || 'Failed to delete delivery zone.');
    }
  };

  const activeZonesCount = zones.filter((z) => z.is_active).length;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-burgundy">
            Store Settings &amp; Delivery Zones
          </h2>
          <p className="text-sm text-umber mt-1">
            Configure live shop contact details, WhatsApp ordering number, ordering availability,
            and serviceable delivery zones.
          </p>
        </div>
        <button
          type="button"
          onClick={loadAll}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 bg-white hover:bg-ivory-light text-burgundy text-xs sm:text-sm font-medium border border-gold/45 rounded-[2px] self-start sm:self-auto"
        >
          <RefreshCw className={`w-4 h-4 text-maroon ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Refresh</span>
        </button>
      </div>

      {!canManageCatalog && (
        <div className="p-3.5 bg-ivory-light border border-gold/45 text-xs sm:text-sm text-umber-dark">
          You are signed in as <strong>Staff</strong> (read-only settings view). Only{' '}
          <strong>Manager</strong> or <strong>Owner</strong> accounts can update store settings or
          delivery zones.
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

      {/* 1. Store Settings Form */}
      <form
        onSubmit={handleSaveSettings}
        className="bg-white border border-gold/35 shadow-sm p-5 sm:p-7 space-y-5"
      >
        <div className="border-b border-gold/25 pb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-xl font-semibold text-burgundy">
              Store Profile &amp; Ordering Controls
            </h3>
            <p className="text-xs text-umber-light mt-0.5">
              Backed directly by <code>public.store_settings</code> (Currency: {settingsForm.currency})
            </p>
          </div>

          <label className="inline-flex items-center gap-2 px-3 py-1.5 bg-ivory-light border border-gold/40 text-xs font-semibold text-burgundy">
            <input
              type="checkbox"
              disabled={!canManageCatalog}
              checked={settingsForm.is_accepting_orders}
              onChange={(e) =>
                setSettingsForm((prev) => ({ ...prev, is_accepting_orders: e.target.checked }))
              }
            />
            <span>Accepting Online Orders (Delivery &amp; Store Pickup)</span>
          </label>
        </div>

        {/* Truthful Delivery & Pickup Availability Summary */}
        <div className="p-3.5 bg-ivory-light border border-gold/30 text-xs text-umber flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <span>
            <strong>Store Pickup:</strong>{' '}
            {settingsForm.is_accepting_orders ? 'Enabled (₹0 fee)' : 'Paused'} ·{' '}
            <strong>Home Delivery:</strong>{' '}
            {!settingsForm.is_accepting_orders
              ? 'Paused'
              : activeZonesCount > 0
                ? `Enabled (${activeZonesCount} active delivery ${activeZonesCount === 1 ? 'zone' : 'zones'})`
                : `Enabled (fallback default fee: ${formatPricePaise(
                    rupeesToPaise(settingsForm.default_delivery_fee_rupees || 0) || 0
                  )})`}
          </span>
          <span className="text-[11px] text-umber-light">
            Controlled by <code>is_accepting_orders</code> &amp; <code>delivery_zones</code>
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs uppercase tracking-wider text-umber-dark font-semibold mb-1">
              Store Name *
            </label>
            <input
              type="text"
              required
              disabled={!canManageCatalog}
              value={settingsForm.store_name}
              onChange={(e) =>
                setSettingsForm((prev) => ({ ...prev, store_name: e.target.value }))
              }
              className="w-full px-3.5 py-2 bg-ivory-light border border-gold/40 text-sm text-burgundy rounded-[2px] disabled:opacity-60"
            />
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wider text-umber-dark font-semibold mb-1">
              Tagline
            </label>
            <input
              type="text"
              disabled={!canManageCatalog}
              value={settingsForm.tagline}
              onChange={(e) => setSettingsForm((prev) => ({ ...prev, tagline: e.target.value }))}
              className="w-full px-3.5 py-2 bg-ivory-light border border-gold/40 text-sm text-burgundy rounded-[2px] disabled:opacity-60"
            />
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wider text-umber-dark font-semibold mb-1">
              Contact Phone
            </label>
            <input
              type="text"
              disabled={!canManageCatalog}
              placeholder="e.g. +91 98XXXXXXXX"
              value={settingsForm.contact_phone}
              onChange={(e) =>
                setSettingsForm((prev) => ({ ...prev, contact_phone: e.target.value }))
              }
              className="w-full px-3.5 py-2 bg-ivory-light border border-gold/40 text-sm text-burgundy rounded-[2px] disabled:opacity-60"
            />
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wider text-umber-dark font-semibold mb-1">
              WhatsApp Number (With Country Code)
            </label>
            <input
              type="text"
              disabled={!canManageCatalog}
              placeholder="e.g. 9198XXXXXXXX (activates storefront WhatsApp buttons)"
              value={settingsForm.whatsapp_number}
              onChange={(e) =>
                setSettingsForm((prev) => ({ ...prev, whatsapp_number: e.target.value }))
              }
              className="w-full px-3.5 py-2 bg-ivory-light border border-gold/40 text-sm text-burgundy rounded-[2px] disabled:opacity-60"
            />
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wider text-umber-dark font-semibold mb-1">
              Contact Email
            </label>
            <input
              type="email"
              disabled={!canManageCatalog}
              value={settingsForm.contact_email}
              onChange={(e) =>
                setSettingsForm((prev) => ({ ...prev, contact_email: e.target.value }))
              }
              className="w-full px-3.5 py-2 bg-ivory-light border border-gold/40 text-sm text-burgundy rounded-[2px] disabled:opacity-60"
            />
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wider text-umber-dark font-semibold mb-1">
              Opening Hours
            </label>
            <input
              type="text"
              disabled={!canManageCatalog}
              placeholder="e.g. Daily, 8:00 AM – 9:30 PM"
              value={settingsForm.opening_hours_text}
              onChange={(e) =>
                setSettingsForm((prev) => ({ ...prev, opening_hours_text: e.target.value }))
              }
              className="w-full px-3.5 py-2 bg-ivory-light border border-gold/40 text-sm text-burgundy rounded-[2px] disabled:opacity-60"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs uppercase tracking-wider text-umber-dark font-semibold mb-1">
              Shop Address
            </label>
            <textarea
              rows={2}
              disabled={!canManageCatalog}
              placeholder="Complete street address shown for Store Pickup & Contact"
              value={settingsForm.address_text}
              onChange={(e) =>
                setSettingsForm((prev) => ({ ...prev, address_text: e.target.value }))
              }
              className="w-full px-3.5 py-2 bg-ivory-light border border-gold/40 text-sm text-burgundy rounded-[2px] disabled:opacity-60"
            />
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wider text-umber-dark font-semibold mb-1">
              Minimum Order Value (₹)
            </label>
            <input
              type="number"
              min={0}
              step={0.01}
              disabled={!canManageCatalog}
              value={settingsForm.min_order_rupees}
              onChange={(e) =>
                setSettingsForm((prev) => ({ ...prev, min_order_rupees: e.target.value }))
              }
              className="w-full px-3.5 py-2 bg-ivory-light border border-gold/40 text-sm text-burgundy rounded-[2px] disabled:opacity-60"
            />
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wider text-umber-dark font-semibold mb-1">
              Default Delivery Charge (₹)
            </label>
            <input
              type="number"
              min={0}
              step={0.01}
              disabled={!canManageCatalog}
              value={settingsForm.default_delivery_fee_rupees}
              onChange={(e) =>
                setSettingsForm((prev) => ({
                  ...prev,
                  default_delivery_fee_rupees: e.target.value,
                }))
              }
              className="w-full px-3.5 py-2 bg-ivory-light border border-gold/40 text-sm text-burgundy rounded-[2px] disabled:opacity-60"
            />
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wider text-umber-dark font-semibold mb-1">
              Shop Origin Latitude
            </label>
            <input
              type="number"
              step="any"
              disabled={!canManageCatalog || !hasRoadDeliveryColumns}
              value={settingsForm.store_latitude}
              onChange={(e) =>
                setSettingsForm((prev) => ({ ...prev, store_latitude: e.target.value }))
              }
              className="w-full px-3.5 py-2 bg-ivory-light border border-gold/40 text-sm text-burgundy rounded-[2px] disabled:opacity-60"
            />
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wider text-umber-dark font-semibold mb-1">
              Shop Origin Longitude
            </label>
            <input
              type="number"
              step="any"
              disabled={!canManageCatalog || !hasRoadDeliveryColumns}
              value={settingsForm.store_longitude}
              onChange={(e) =>
                setSettingsForm((prev) => ({ ...prev, store_longitude: e.target.value }))
              }
              className="w-full px-3.5 py-2 bg-ivory-light border border-gold/40 text-sm text-burgundy rounded-[2px] disabled:opacity-60"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs uppercase tracking-wider text-umber-dark font-semibold mb-1">
              Maximum Road Delivery Distance (km)
            </label>
            <input
              type="number"
              min={1}
              max={200}
              step={0.5}
              disabled={!canManageCatalog || !hasRoadDeliveryColumns}
              value={settingsForm.max_delivery_distance_km}
              onChange={(e) =>
                setSettingsForm((prev) => ({
                  ...prev,
                  max_delivery_distance_km: e.target.value,
                }))
              }
              className="w-full px-3.5 py-2 bg-ivory-light border border-gold/40 text-sm text-burgundy rounded-[2px] disabled:opacity-60"
            />
            <p className="mt-1 text-[11px] text-umber-light">
              Active policy: ≤ 10 km ₹20 · 10–30 km ₹50 · &gt; {settingsForm.max_delivery_distance_km || 30} km Delivery unavailable · Free delivery strictly above ₹1,000 within {settingsForm.max_delivery_distance_km || 30} km.
            </p>
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wider text-umber-dark font-semibold mb-1">
              Google Maps Embed URL
            </label>
            <input
              type="url"
              disabled={!canManageCatalog}
              placeholder="https://www.google.com/maps/embed?..."
              value={settingsForm.google_maps_embed_url}
              onChange={(e) =>
                setSettingsForm((prev) => ({ ...prev, google_maps_embed_url: e.target.value }))
              }
              className="w-full px-3.5 py-2 bg-ivory-light border border-gold/40 text-sm text-burgundy rounded-[2px] disabled:opacity-60"
            />
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wider text-umber-dark font-semibold mb-1">
              Google Maps Directions URL
            </label>
            <input
              type="url"
              disabled={!canManageCatalog}
              placeholder="https://maps.google.com/..."
              value={settingsForm.google_maps_directions_url}
              onChange={(e) =>
                setSettingsForm((prev) => ({
                  ...prev,
                  google_maps_directions_url: e.target.value,
                }))
              }
              className="w-full px-3.5 py-2 bg-ivory-light border border-gold/40 text-sm text-burgundy rounded-[2px] disabled:opacity-60"
            />
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wider text-umber-dark font-semibold mb-1">
              Instagram URL
            </label>
            <input
              type="url"
              disabled={!canManageCatalog}
              value={settingsForm.instagram_url}
              onChange={(e) =>
                setSettingsForm((prev) => ({ ...prev, instagram_url: e.target.value }))
              }
              className="w-full px-3.5 py-2 bg-ivory-light border border-gold/40 text-sm text-burgundy rounded-[2px] disabled:opacity-60"
            />
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wider text-umber-dark font-semibold mb-1">
              Facebook URL
            </label>
            <input
              type="url"
              disabled={!canManageCatalog}
              value={settingsForm.facebook_url}
              onChange={(e) =>
                setSettingsForm((prev) => ({ ...prev, facebook_url: e.target.value }))
              }
              className="w-full px-3.5 py-2 bg-ivory-light border border-gold/40 text-sm text-burgundy rounded-[2px] disabled:opacity-60"
            />
          </div>
        </div>

        {canManageCatalog && (
          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              disabled={savingSettings || !settingsId}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-maroon hover:bg-burgundy disabled:opacity-50 text-ivory text-sm font-semibold border border-gold/50 rounded-[2px] shadow-sm"
            >
              {savingSettings ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4 text-gold-pale" />
              )}
              <span>Save Store Settings</span>
            </button>
          </div>
        )}
      </form>

      {/* 2. Delivery Zones Management */}
      <div className="bg-white border border-gold/35 shadow-sm p-5 sm:p-7 space-y-5">
        <div className="border-b border-gold/25 pb-3">
          <h3 className="font-display text-xl font-semibold text-burgundy">
            Delivery Zones &amp; Charges
          </h3>
          <p className="text-xs text-umber-light mt-0.5">
            Backed by <code>public.delivery_zones</code>. When one or more zones are active,
            customers choose their zone during Delivery checkout.
          </p>
        </div>

        {zones.length === 0 ? (
          <p className="text-xs sm:text-sm text-umber bg-ivory-light border border-gold/25 p-4">
            No delivery zones created yet. Add serviceable local zones below or rely on the default
            store delivery fee above.
          </p>
        ) : (
          <div className="overflow-x-auto border border-gold/30">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-ivory-light border-b border-gold/25 text-[11px] uppercase tracking-[0.12em] text-umber-dark">
                  <th className="py-2.5 px-3">Zone</th>
                  <th className="py-2.5 px-3">PIN Codes</th>
                  <th className="py-2.5 px-3">Fee / Min / Free Over</th>
                  <th className="py-2.5 px-3">ETA</th>
                  <th className="py-2.5 px-3">Status</th>
                  {canManageCatalog && <th className="py-2.5 px-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-gold/15">
                {zones.map((z) => (
                  <tr key={z.id}>
                    <td className="py-2.5 px-3 font-medium text-burgundy">
                      <MapPin className="w-3.5 h-3.5 inline mr-1 text-maroon" />
                      {z.name}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-umber">
                      {Array.isArray(z.postal_codes) && z.postal_codes.length > 0
                        ? z.postal_codes.join(', ')
                        : 'Any PIN'}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-umber-dark">
                      {formatPricePaise(z.delivery_fee_paise)} · Min{' '}
                      {formatPricePaise(z.min_order_paise)}
                      {z.free_delivery_threshold_paise !== null
                        ? ` · Free > ${formatPricePaise(z.free_delivery_threshold_paise)}`
                        : ''}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-umber">
                      {z.estimated_delivery_text || '—'}
                    </td>
                    <td className="py-2.5 px-3 text-xs">
                      {z.is_active ? 'Active' : 'Inactive'}
                    </td>
                    {canManageCatalog && (
                      <td className="py-2.5 px-3 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => startEditZone(z)}
                          className="text-xs text-burgundy hover:text-maroon font-medium inline-flex items-center gap-0.5"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleZoneActive(z)}
                          className="text-xs text-umber-dark hover:text-maroon font-medium"
                        >
                          {z.is_active ? 'Disable' : 'Enable'}
                        </button>
                        {isOwner && (
                          <button
                            type="button"
                            onClick={() => handleDeleteZone(z)}
                            className="text-xs text-maroon hover:underline inline-flex items-center gap-0.5"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Delete</span>
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {canManageCatalog && (
          <form onSubmit={handleSaveZone} className="bg-ivory-light border border-gold/35 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs uppercase tracking-[0.16em] text-gold-dark font-semibold">
                {editingZoneId ? 'Edit Delivery Zone' : 'Add New Delivery Zone'}
              </p>
              {editingZoneId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingZoneId(null);
                    setZoneForm(EMPTY_ZONE_FORM);
                  }}
                  className="text-xs text-umber hover:text-maroon"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] uppercase tracking-wider text-umber-dark font-medium mb-1">
                  Zone Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Local Town Delivery"
                  value={zoneForm.name}
                  onChange={(e) => setZoneForm((prev) => ({ ...prev, name: e.target.value }))}
                  className="w-full px-3 py-2 bg-white border border-gold/40 text-sm text-burgundy rounded-[2px]"
                />
              </div>

              <div>
                <label className="block text-[11px] uppercase tracking-wider text-umber-dark font-medium mb-1">
                  6-Digit PIN Codes (Comma-separated)
                </label>
                <input
                  type="text"
                  placeholder="Optional: e.g. 600001, 600002"
                  value={zoneForm.postal_codes}
                  onChange={(e) =>
                    setZoneForm((prev) => ({ ...prev, postal_codes: e.target.value }))
                  }
                  className="w-full px-3 py-2 bg-white border border-gold/40 text-sm text-burgundy rounded-[2px]"
                />
              </div>

              <div>
                <label className="block text-[11px] uppercase tracking-wider text-umber-dark font-medium mb-1">
                  Estimated Delivery Time
                </label>
                <input
                  type="text"
                  placeholder="e.g. Same day, 2–4 hours"
                  value={zoneForm.estimated_delivery_text}
                  onChange={(e) =>
                    setZoneForm((prev) => ({ ...prev, estimated_delivery_text: e.target.value }))
                  }
                  className="w-full px-3 py-2 bg-white border border-gold/40 text-sm text-burgundy rounded-[2px]"
                />
              </div>

              <div>
                <label className="block text-[11px] uppercase tracking-wider text-umber-dark font-medium mb-1">
                  Delivery Fee (₹) *
                </label>
                <input
                  type="number"
                  min={0}
                  step={0.01}
                  required
                  value={zoneForm.delivery_fee_rupees}
                  onChange={(e) =>
                    setZoneForm((prev) => ({ ...prev, delivery_fee_rupees: e.target.value }))
                  }
                  className="w-full px-3 py-2 bg-white border border-gold/40 text-sm text-burgundy rounded-[2px]"
                />
              </div>

              <div>
                <label className="block text-[11px] uppercase tracking-wider text-umber-dark font-medium mb-1">
                  Minimum Order (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  step={0.01}
                  value={zoneForm.min_order_rupees}
                  onChange={(e) =>
                    setZoneForm((prev) => ({ ...prev, min_order_rupees: e.target.value }))
                  }
                  className="w-full px-3 py-2 bg-white border border-gold/40 text-sm text-burgundy rounded-[2px]"
                />
              </div>

              <div>
                <label className="block text-[11px] uppercase tracking-wider text-umber-dark font-medium mb-1">
                  Free Delivery Threshold (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  step={0.01}
                  placeholder="Optional"
                  value={zoneForm.free_delivery_threshold_rupees}
                  onChange={(e) =>
                    setZoneForm((prev) => ({
                      ...prev,
                      free_delivery_threshold_rupees: e.target.value,
                    }))
                  }
                  className="w-full px-3 py-2 bg-white border border-gold/40 text-sm text-burgundy rounded-[2px]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-burgundy">
                <input
                  type="checkbox"
                  checked={zoneForm.is_active}
                  onChange={(e) =>
                    setZoneForm((prev) => ({ ...prev, is_active: e.target.checked }))
                  }
                />
                <span>Active delivery zone</span>
              </label>

              <button
                type="submit"
                disabled={savingZone}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-maroon hover:bg-burgundy disabled:opacity-50 text-ivory text-xs font-semibold border border-gold/50 rounded-[2px]"
              >
                {savingZone ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Plus className="w-3.5 h-3.5 text-gold-pale" />
                )}
                <span>{editingZoneId ? 'Save Zone Changes' : 'Add Delivery Zone'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

