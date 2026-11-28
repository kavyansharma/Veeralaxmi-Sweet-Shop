import React, { useState } from 'react';
import { AlertCircle, ArrowLeft, Loader2, Lock, LogOut, ShieldAlert } from 'lucide-react';
import { siteConfig } from '../config/siteConfig';
import { BrandLogo, CornerFlourish, SectionDivider } from '../components/Ornament';
import { useAdminAuth } from './AdminAuthContext';

export function AdminLoginPage({ onNavigatePath }) {
  const { signIn } = useAdminAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setError('');

    if (!email.trim() || !password) {
      setError('Please enter both your administrator email and password.');
      return;
    }

    setSubmitting(true);
    try {
      await signIn(email, password);
      onNavigatePath('/admin');
    } catch (err) {
      setError(err?.message || 'Sign-in failed. Please verify your credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen heritage-pattern-ivory flex flex-col justify-center py-12 px-4 sm:px-6">
      <div className="max-w-md w-full mx-auto">
        <div className="mb-6">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              onNavigatePath('/');
            }}
            className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-umber-dark hover:text-maroon transition-colors"
          >
            <ArrowLeft className="w-4 h-4 text-gold-dark" aria-hidden="true" />
            <span>Back to Storefront</span>
          </a>
        </div>

        <div className="relative bg-white border border-gold/45 shadow-heritage-lg p-7 sm:p-10">
          <CornerFlourish
            position="tl"
            className="absolute top-2.5 left-2.5 text-gold/60 pointer-events-none"
          />
          <CornerFlourish
            position="br"
            className="absolute bottom-2.5 right-2.5 text-gold/60 pointer-events-none"
          />

          <div className="text-center">
            <BrandLogo variant="plain" imgClassName="h-16 sm:h-20" className="mx-auto mb-4" />
            <p className="text-[11px] uppercase tracking-[0.24em] text-gold-dark font-semibold">
              Private Administration
            </p>
            <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-semibold text-burgundy">
              {siteConfig.brandName}
            </h1>
            <SectionDivider className="my-4" />
            <p className="text-xs sm:text-sm text-umber">
              Authorized staff sign-in only. Access is verified against approved administrator
              profiles.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mt-5 p-3.5 bg-maroon/5 border border-maroon/40 text-xs sm:text-sm text-maroon flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
            <div>
              <label
                htmlFor="admin-email"
                className="block text-xs uppercase tracking-[0.16em] text-umber-dark font-semibold mb-1.5"
              >
                Admin Email
              </label>
              <input
                id="admin-email"
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="owner@example.com"
                className="w-full px-4 py-2.5 bg-ivory-light border border-gold/40 text-burgundy text-sm rounded-[2px] focus:outline-none focus:ring-2 focus:ring-gold"
              />
            </div>

            <div>
              <label
                htmlFor="admin-password"
                className="block text-xs uppercase tracking-[0.16em] text-umber-dark font-semibold mb-1.5"
              >
                Password
              </label>
              <input
                id="admin-password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full px-4 py-2.5 bg-ivory-light border border-gold/40 text-burgundy text-sm rounded-[2px] focus:outline-none focus:ring-2 focus:ring-gold"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 bg-maroon hover:bg-burgundy disabled:bg-umber-light/40 text-ivory text-sm font-semibold tracking-wide border border-gold/50 rounded-[2px] transition-all shadow-sm hover:shadow-gold focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-gold-pale" aria-hidden="true" />
                  <span>Verifying Credentials…</span>
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4 text-gold-pale" aria-hidden="true" />
                  <span>Sign In to Admin Dashboard</span>
                </>
              )}
            </button>
          </form>

          <p className="mt-6 text-center text-[11px] text-umber-light leading-relaxed">
            Public registration is disabled. New administrator accounts can only be provisioned by
            the store owner.
          </p>
        </div>
      </div>
    </div>
  );
}

export function AdminAccessDenied({ onNavigatePath }) {
  const { user, authError, signOut, recheckAuth } = useAdminAuth();

  return (
    <div className="min-h-screen heritage-pattern-ivory flex flex-col justify-center py-12 px-4 sm:px-6">
      <div className="max-w-lg w-full mx-auto bg-white border border-maroon/40 shadow-heritage-lg p-8 sm:p-10 text-center gold-double-frame">
        <div className="w-14 h-14 mx-auto flex items-center justify-center bg-maroon text-gold-pale border border-gold/50 mb-5">
          <ShieldAlert className="w-7 h-7" aria-hidden="true" />
        </div>
        <p className="text-xs uppercase tracking-[0.24em] text-gold-dark font-semibold">
          Access Denied
        </p>
        <h1 className="mt-2 font-display text-2xl sm:text-3xl font-semibold text-burgundy">
          Administrator Authorization Required
        </h1>
        <SectionDivider className="my-4" />
        <p className="text-sm text-umber leading-relaxed">
          Signed-in account <strong className="text-burgundy">{user?.email || 'Unknown'}</strong>{' '}
          does not have an active approved record in <code className="text-xs">admin_profiles</code>.
        </p>

        {authError && (
          <div
            role="alert"
            className="mt-4 p-3.5 bg-maroon/5 border border-maroon/35 text-xs text-maroon text-left"
          >
            {authError}
          </div>
        )}

        <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            type="button"
            onClick={signOut}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-maroon hover:bg-burgundy text-ivory text-sm font-medium border border-gold/50 rounded-[2px] transition-colors"
          >
            <LogOut className="w-4 h-4 text-gold-pale" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
          <button
            type="button"
            onClick={recheckAuth}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-ivory-light hover:bg-ivory text-burgundy text-sm font-medium border border-gold/45 rounded-[2px] transition-colors"
          >
            <span>Re-check Access</span>
          </button>
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              onNavigatePath('/');
            }}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-umber-dark hover:text-maroon transition-colors"
          >
            <span>Storefront</span>
          </a>
        </div>
      </div>
    </div>
  );
}

