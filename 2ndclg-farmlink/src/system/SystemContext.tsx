import React, { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import { subscribe, setAuthToken as setStoreToken } from './api';
import { DEMO_USERS } from './store';
import { getAuthToken } from './http';
import type { Role, User } from './types';

interface SystemCtx {
  version: number;
  user: (role: Exclude<Role, 'ADMIN'>) => User;
  currentUser: User | null;
  isAuthenticated: boolean;
  logout: () => void;
}

const Ctx = createContext<SystemCtx>({
  version: 0,
  user: (r) => DEMO_USERS[r],
  currentUser: null,
  isAuthenticated: false,
  logout: () => {},
});

export const SystemProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [version, setVersion] = useState(0);
  const [currentUser, setCurrentUser] = useState<User | null>(null);

  useEffect(() => {
    const unsub = subscribe(() => setVersion((v) => v + 1));
    return () => { unsub; };
  }, []);

  // Load authenticated user from localStorage on mount
  useEffect(() => {
    const stored = localStorage.getItem('kn_user');
    if (stored) {
      try {
        const user = JSON.parse(stored) as User;
        setCurrentUser(user);
        setStoreToken(getAuthToken());
      } catch {
        // ignore parse errors
      }
    }
  }, []);

  const logout = () => {
    localStorage.removeItem('kn_user');
    localStorage.removeItem('kn_role');
    localStorage.removeItem('kn_token');
    localStorage.removeItem('kisanexus_token');
    localStorage.removeItem('kisanexus_user');
    setStoreToken(null);
    setCurrentUser(null);
    setVersion((v) => v + 1);
  };

  const value: SystemCtx = {
    version,
    user: (r) => currentUser || (DEMO_USERS as any)[r],
    currentUser,
    isAuthenticated: !!currentUser || !!localStorage.getItem('kn_token'),
    logout,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
};

export function useSystem() {
  return useContext(Ctx);
}

// Generic external-store subscription for components that need to re-render
// whenever the mock backend changes (simulated real-time updates).
export function useLive<T>(selector: () => T): T {
  return useSyncExternalStore(
    (cb) => subscribe(cb),
    selector,
    selector
  );
}
