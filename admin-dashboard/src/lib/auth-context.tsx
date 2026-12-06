'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { ApiError, apiRequest } from './api';
import { getSupabaseBrowserClient } from './supabase';

export type AdminRoleCode =
  | 'SUPER_ADMIN'
  | 'QUESTION_ADMIN'
  | 'SCORING_ADMIN'
  | 'MODERATOR'
  | 'PAYMENT_ADMIN';

export interface AdminSessionProfile {
  id: string;
  supabaseAuthId: string;
  email: string | null;
  displayName: string;
  role: AdminRoleCode;
  permissions: string[];
  isActive: boolean;
}

interface AuthContextValue {
  admin: AdminSessionProfile | null;
  loading: boolean;
  error: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  hasPermission: (permission: string) => boolean;
  hasRole: (...roles: AdminRoleCode[]) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [admin, setAdmin] = useState<AdminSessionProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refreshProfile = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const supabase = getSupabaseBrowserClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session) {
        setAdmin(null);
        return;
      }

      const data = await apiRequest<{ admin: AdminSessionProfile }>('/api/v1/auth/me');
      setAdmin(data.admin);
    } catch (err) {
      setAdmin(null);
      if (err instanceof ApiError && (err.statusCode === 401 || err.statusCode === 403)) {
        setError(err.message);
      } else if (err instanceof Error) {
        setError(err.message);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshProfile();
    try {
      const supabase = getSupabaseBrowserClient();
      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange(() => {
        void refreshProfile();
      });
      return () => subscription.unsubscribe();
    } catch {
      setLoading(false);
      return undefined;
    }
  }, [refreshProfile]);

  const signIn = async (email: string, password: string) => {
    setError(null);
    const supabase = getSupabaseBrowserClient();
    const { error: signInErr } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (signInErr) {
      throw new Error(signInErr.message);
    }
    await refreshProfile();
  };

  const signOut = async () => {
    const supabase = getSupabaseBrowserClient();
    await supabase.auth.signOut();
    setAdmin(null);
  };

  const hasPermission = (permission: string) => {
    if (!admin) return false;
    return admin.role === 'SUPER_ADMIN' || admin.permissions.includes(permission);
  };

  const hasRole = (...roles: AdminRoleCode[]) => {
    if (!admin) return false;
    return roles.includes(admin.role);
  };

  return (
    <AuthContext.Provider
      value={{
        admin,
        loading,
        error,
        signIn,
        signOut,
        refreshProfile,
        hasPermission,
        hasRole,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAdminAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAdminAuth must be used within AuthProvider');
  }
  return ctx;
}
