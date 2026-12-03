import React, { useEffect } from 'react';
import { Loader2 } from 'lucide-react';
import { AdminAuthProvider, useAdminAuth } from './AdminAuthContext';
import { AdminAccessDenied, AdminLoginPage } from './AdminLoginPage';
import AdminLayout from './AdminLayout';
import AdminOverview from './AdminOverview';
import AdminInventoryPage from './AdminInventoryPage';
import AdminProductsPage from './AdminProductsPage';
import AdminOrdersPage from './AdminOrdersPage';
import AdminSettingsPage from './AdminSettingsPage';

function parseAdminSection(pathname) {
  const clean = (pathname || '/admin').replace(/\/+$/, '') || '/admin';
  if (clean === '/admin/login') return 'login';
  if (clean === '/admin/inventory') return 'inventory';
  if (clean === '/admin/products') return 'products';
  if (clean === '/admin/orders') return 'orders';
  if (clean === '/admin/settings') return 'settings';
  return 'overview';
}

function AdminRouter({ pathname, onNavigatePath }) {
  const { loading, user, isAuthorized } = useAdminAuth();
  const section = parseAdminSection(pathname);

  useEffect(() => {
    if (loading) return;
    if (!user && section !== 'login') {
      onNavigatePath('/admin/login');
    } else if (user && isAuthorized && section === 'login') {
      onNavigatePath('/admin');
    }
  }, [loading, user, isAuthorized, section, onNavigatePath]);

  if (loading) {
    return (
      <div className="min-h-screen heritage-pattern-ivory flex flex-col items-center justify-center p-6 text-center">
        <Loader2 className="w-8 h-8 animate-spin text-maroon mb-3" aria-hidden="true" />
        <p className="text-sm text-umber">Verifying administrator session…</p>
      </div>
    );
  }

  if (!user) {
    return <AdminLoginPage onNavigatePath={onNavigatePath} />;
  }

  if (!isAuthorized) {
    return <AdminAccessDenied onNavigatePath={onNavigatePath} />;
  }

  return (
    <AdminLayout activeSection={section} onNavigatePath={onNavigatePath}>
      {section === 'overview' && <AdminOverview onNavigatePath={onNavigatePath} />}
      {section === 'inventory' && <AdminInventoryPage />}
      {section === 'products' && <AdminProductsPage />}
      {section === 'orders' && <AdminOrdersPage />}
      {section === 'settings' && <AdminSettingsPage />}
    </AdminLayout>
  );
}

export default function AdminApp({ pathname, onNavigatePath }) {
  return (
    <AdminAuthProvider>
      <AdminRouter pathname={pathname} onNavigatePath={onNavigatePath} />
    </AdminAuthProvider>
  );
}

