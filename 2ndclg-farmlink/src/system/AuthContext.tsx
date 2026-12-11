import React, { createContext, useContext, useState, useEffect, type ReactNode } from 'react';
import {
  login as apiLogin,
  register as apiRegister,
  logout as apiLogout,
  getCurrentUser,
  requestOtp as apiRequestOtp,
  verifyOtp as apiVerifyOtp,
  type AuthUser,
  type OtpRequestResult,
} from './api-client';

interface AuthContextType {
  user: AuthUser | null;
  loading: boolean;
  login: (email: string, password: string, role?: string, remember?: boolean) => Promise<AuthUser>;
  requestOtp: (phone: string) => Promise<OtpRequestResult>;
  loginWithOtp: (phone: string, code: string, remember?: boolean) => Promise<AuthUser>;
  register: (name: string, email: string, password: string, role: string, phone?: string) => Promise<void>;
  logout: () => void;
}

// Keep ONE context object across Vite HMR reloads. Editing api-client (or any
// module in this import chain) makes Vite re-evaluate AuthContext with a fresh
// createContext(), while App.tsx can still hold the old AuthProvider. The new
// useAuth then reads a different context and throws "must be used within
// AuthProvider" even though the provider is mounted. Anchoring it on
// globalThis makes every module version share the same provider/context pair.
const globalForAuth = globalThis as typeof globalThis & {
  __KISANNEXUS_AUTH_CONTEXT__?: React.Context<AuthContextType | null>;
};
const AuthContext: React.Context<AuthContextType | null> =
  globalForAuth.__KISANNEXUS_AUTH_CONTEXT__ ??
  (globalForAuth.__KISANNEXUS_AUTH_CONTEXT__ = createContext<AuthContextType | null>(null));

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const stored = getCurrentUser();
    if (stored) setUser(stored);
    setLoading(false);
  }, []);

  // Returns the authenticated user so callers can route on the role the SERVER
  // reports, rather than on local form state. `role` is only sent when a caller
  // explicitly asks for one — sending a default would let the backend rewrite
  // an existing account's role.
  const login = async (email: string, password: string, role?: string, remember = true): Promise<AuthUser> => {
    const { user: u } = await apiLogin(email, password, role, remember);
    setUser(u);
    return u;
  };

  const requestOtp = async (phone: string): Promise<OtpRequestResult> => apiRequestOtp(phone);

  const loginWithOtp = async (phone: string, code: string, remember = true): Promise<AuthUser> => {
    const { user: u } = await apiVerifyOtp(phone, code, remember);
    setUser(u);
    return u;
  };

  const register = async (name: string, email: string, password: string, role: string, phone?: string) => {
    const { user: u } = await apiRegister(name, email, password, role, phone);
    setUser(u);
  };

  const logout = () => {
    apiLogout();
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, requestOtp, loginWithOtp, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
