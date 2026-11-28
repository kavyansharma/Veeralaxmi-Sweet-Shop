import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { fetchOwnAdminProfile } from './adminService';

const AdminAuthContext = createContext(null);

export function AdminAuthProvider({ children }) {
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState(null);
  const [adminProfile, setAdminProfile] = useState(null);
  const [authError, setAuthError] = useState(null);

  const verifySessionUser = useCallback(async (sessionUser) => {
    if (!sessionUser) {
      setUser(null);
      setAdminProfile(null);
      setAuthError(null);
      setLoading(false);
      return;
    }

    setUser(sessionUser);
    setAuthError(null);

    try {
      const profile = await fetchOwnAdminProfile(sessionUser.id);
      if (profile && profile.is_active && ['owner', 'manager', 'staff'].includes(profile.role)) {
        setAdminProfile(profile);
      } else {
        setAdminProfile(null);
      }
    } catch (err) {
      setAdminProfile(null);
      setAuthError(err?.message || 'Unable to verify administrator privileges.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setAuthError(error.message);
          setLoading(false);
          return;
        }
        verifySessionUser(data?.session?.user || null);
      })
      .catch((err) => {
        if (!active) return;
        setAuthError(err?.message || 'Unable to inspect authentication session.');
        setLoading(false);
      });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setLoading(true);
      verifySessionUser(session?.user || null);
    });

    return () => {
      active = false;
      listener?.subscription?.unsubscribe();
    };
  }, [verifySessionUser]);

  const signIn = useCallback(async (email, password) => {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) {
      throw new Error(error.message || 'Invalid email or password.');
    }
    return data;
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setUser(null);
    setAdminProfile(null);
    setAuthError(null);
  }, []);

  const role = adminProfile?.role || null;
  const isAuthorized = Boolean(user && adminProfile && adminProfile.is_active);
  const canManageCatalog = role === 'owner' || role === 'manager';
  const isOwner = role === 'owner';

  return (
    <AdminAuthContext.Provider
      value={{
        loading,
        user,
        adminProfile,
        role,
        isAuthorized,
        canManageCatalog,
        isOwner,
        authError,
        signIn,
        signOut,
        recheckAuth: () => verifySessionUser(user),
      }}
    >
      {children}
    </AdminAuthContext.Provider>
  );
}

export function useAdminAuth() {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) {
    throw new Error('useAdminAuth must be used within AdminAuthProvider');
  }
  return ctx;
}

