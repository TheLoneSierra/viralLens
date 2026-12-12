'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import type { PublicUser } from '@/lib/types';

type AuthStatus = 'checking' | 'authenticated' | 'anonymous' | 'error';
type AuthContextValue = {
  user: PublicUser | null;
  status: AuthStatus;
  refresh: () => Promise<void>;
  login: (input: { email: string; password: string }) => Promise<PublicUser>;
  register: (input: { name: string; email: string; password: string }) => Promise<PublicUser>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>('checking');

  const refresh = useCallback(async () => {
    setStatus('checking');
    try {
      const response = await api.me();
      setUser(response.user);
      setStatus('authenticated');
    } catch (error) {
      setUser(null);
      setStatus(error instanceof ApiError && error.status === 401 ? 'anonymous' : 'error');
    }
  }, []);

  useEffect(() => {
    const task = window.setTimeout(() => { void refresh(); }, 0);
    return () => window.clearTimeout(task);
  }, [refresh]);

  const login = useCallback(async (input: { email: string; password: string }) => {
    const response = await api.login(input);
    setUser(response.user);
    setStatus('authenticated');
    return response.user;
  }, []);

  const register = useCallback(async (input: { name: string; email: string; password: string }) => {
    const response = await api.register(input);
    setUser(response.user);
    setStatus('authenticated');
    return response.user;
  }, []);

  const logout = useCallback(async () => {
    try { await api.logout(); } finally {
      setUser(null);
      setStatus('anonymous');
    }
  }, []);

  const value = useMemo(() => ({ user, status, refresh, login, register, logout }), [user, status, refresh, login, register, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
