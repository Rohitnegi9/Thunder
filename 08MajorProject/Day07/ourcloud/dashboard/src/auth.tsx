import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { api, loadSession, saveSession, setUnauthorizedHandler } from './api';
import type { Session } from './api';

type AuthValue = {
  session: Session | null;
  login: (email: string, password: string) => Promise<void>;
  signup: (email: string, password: string, cloudName: string) => Promise<void>;
  logout: () => void;
  logoutEverywhere: () => Promise<void>;
};

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(loadSession);

  const start = (next: Session) => {
    saveSession(next);
    setSession(next);
  };

  const logout = useCallback(() => {
    saveSession(null);
    setSession(null);
  }, []);

  // Any 401 from the Gateway → log out (the guard then shows the login page)
  useEffect(() => setUnauthorizedHandler(logout), [logout]);

  // Log out by ourselves exactly when the 8 hours are over
  useEffect(() => {
    if (!session) return;
    const msLeft = new Date(session.expiresAt).getTime() - Date.now();
    const timer = setTimeout(logout, Math.max(0, msLeft));
    return () => clearTimeout(timer);
  }, [session, logout]);

  const value: AuthValue = {
    session,
    login: async (email, password) => {
      start(await api<Session>('/accounts/login', { method: 'POST', body: { email, password } }));
    },
    signup: async (email, password, cloudName) => {
      start(await api<Session>('/accounts/signup', { method: 'POST', body: { email, password, cloudName } }));
    },
    logout,
    logoutEverywhere: async () => {
      await api('/accounts/logout-all', { method: 'POST' });
      logout();
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>');
  return value;
}