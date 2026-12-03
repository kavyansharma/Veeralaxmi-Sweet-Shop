import React, { useState } from 'react';
import {
  Boxes,
  ExternalLink,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Settings,
  ShoppingBag,
  X,
} from 'lucide-react';
import { siteConfig } from '../config/siteConfig';
import { BrandLogo } from '../components/Ornament';
import { useAdminAuth } from './AdminAuthContext';

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', path: '/admin', icon: LayoutDashboard },
  { id: 'orders', label: 'Orders', path: '/admin/orders', icon: ShoppingBag },
  { id: 'inventory', label: 'Inventory', path: '/admin/inventory', icon: Boxes },
  { id: 'products', label: 'Products & Pricing', path: '/admin/products', icon: Package },
  { id: 'settings', label: 'Store & Delivery', path: '/admin/settings', icon: Settings },
];

export default function AdminLayout({ activeSection, onNavigatePath, children }) {
  const { adminProfile, user, signOut } = useAdminAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const handleNav = (e, path) => {
    e.preventDefault();
    setDrawerOpen(false);
    onNavigatePath(path);
  };

  const handleLogout = async () => {
    setDrawerOpen(false);
    await signOut();
    onNavigatePath('/admin/login');
  };

  const SidebarContent = () => (
    <div className="flex flex-col h-full bg-burgundy text-ivory border-r border-gold/35">
      {/* Brand Header */}
      <div className="px-5 py-5 border-b border-gold/25 flex items-start justify-between gap-3">
        <a
          href="/admin"
          onClick={(e) => handleNav(e, '/admin')}
          className="flex flex-col items-start gap-2 min-w-0"
          aria-label="Veeralakshmi Sweet Stall Admin Console"
        >
          <BrandLogo variant="on-dark" imgClassName="h-10" />
          <p className="text-[10px] uppercase tracking-[0.22em] text-gold-pale">
            Admin Console
          </p>
        </a>
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          className="lg:hidden p-1.5 text-ivory/80 hover:text-ivory border border-gold/30 rounded-[2px]"
          aria-label="Close admin menu"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Navigation */}
      <nav aria-label="Admin navigation" className="flex-1 px-3 py-5 space-y-1.5 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <a
              key={item.id}
              href={item.path}
              onClick={(e) => handleNav(e, item.path)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-[2px] border transition-colors ${
                isActive
                  ? 'bg-maroon text-ivory border-gold/60 shadow-sm'
                  : 'text-ivory/80 border-transparent hover:bg-burgundy-deep/60 hover:text-gold-pale'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${isActive ? 'text-gold-pale' : 'text-gold/70'}`}
                aria-hidden="true"
              />
              <span>{item.label}</span>
            </a>
          );
        })}
      </nav>

      {/* Admin Profile & Actions Footer */}
      <div className="p-4 border-t border-gold/25 bg-burgundy-deep/55 space-y-3">
        <div className="px-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium text-ivory truncate">
              {adminProfile?.full_name || 'Administrator'}
            </p>
            <span className="px-2 py-0.5 text-[10px] uppercase tracking-[0.14em] font-semibold bg-maroon text-gold-pale border border-gold/45 rounded-[2px] shrink-0">
              {adminProfile?.role || 'admin'}
            </span>
          </div>
          {user?.email && (
            <p className="text-[11px] text-ivory/65 truncate mt-0.5">{user.email}</p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <a
            href="/"
            onClick={(e) => handleNav(e, '/')}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 bg-burgundy hover:bg-maroon text-ivory/90 text-xs font-medium border border-gold/35 rounded-[2px] transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5 text-gold-pale" aria-hidden="true" />
            <span>Storefront</span>
          </a>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 bg-maroon hover:bg-burgundy-deep text-ivory text-xs font-medium border border-gold/45 rounded-[2px] transition-colors"
          >
            <LogOut className="w-3.5 h-3.5 text-gold-pale" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    </div>
  );

  const currentNav = NAV_ITEMS.find((n) => n.id === activeSection) || NAV_ITEMS[0];

  return (
    <div className="min-h-screen bg-ivory text-burgundy flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        <SidebarContent />
      </aside>

      {/* Mobile / Tablet Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Admin navigation menu"
        >
          <div
            className="fixed inset-0 bg-burgundy-deep/70 backdrop-blur-sm"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-72 max-w-[85vw] h-full shadow-2xl">
            <SidebarContent />
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 bg-ivory/95 backdrop-blur-md border-b border-gold/30 px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="lg:hidden p-2 text-burgundy hover:text-maroon border border-gold/40 bg-ivory-light rounded-[2px] shrink-0"
              aria-label="Open admin menu"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
            <BrandLogo imgClassName="h-7 sm:h-8" className="lg:hidden" />
            <div className="min-w-0">
              <p className="text-[10px] uppercase tracking-[0.22em] text-gold-dark font-semibold truncate">
                Veeralakshmi Sweet Stall
              </p>
              <h1 className="font-display text-lg sm:text-xl font-semibold text-burgundy leading-tight truncate">
                {currentNav.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <span className="hidden sm:inline-flex items-center px-2.5 py-1 bg-ivory-light border border-gold/40 text-xs text-umber-dark">
              Signed in as <strong className="ml-1 text-burgundy">{adminProfile?.full_name}</strong>
            </span>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-maroon hover:bg-burgundy text-ivory text-xs font-medium border border-gold/45 rounded-[2px] transition-colors"
            >
              <LogOut className="w-3.5 h-3.5 text-gold-pale" aria-hidden="true" />
              <span>Logout</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}

