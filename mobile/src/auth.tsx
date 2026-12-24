import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { HttpError, errorMessage } from '@shared/http';
import type { UserProfile } from '@shared/types';
import { api, changePassword, login, logout, restoreTokens, setSignedOutHandler } from './api/client';

interface Auth {
  /** Undefined while loading, null when logged out. */
  user: UserProfile | null | undefined;
  /** Why it is unknown whether the user is logged in, e.g. the server is unreachable. */
  error: string;
  retry: () => void;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  changePassword: (current: string, next: string) => Promise<void>;
}

const Context = createContext<Auth | null>(null);

export function useAuth(): Auth {
  const auth = useContext(Context);
  if (!auth) throw new Error('AuthProvider is missing');
  return auth;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>();
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      setUser((await restoreTokens()) ? await api.me() : null);
    } catch (e) {
      // A 401 has already called the signed-out handler.
      if (!(e instanceof HttpError && e.status === 401)) setError(errorMessage(e, 'Cannot reach the server'));
    }
  }, []);

  useEffect(() => {
    setSignedOutHandler(() => setUser(null));
    load();
  }, [load]);

  const value = useMemo<Auth>(() => ({
    user,
    error,
    retry: load,
    login: async (email, password) => { setUser(await login(email, password)); setError(''); },
    logout: async () => { await logout(); setUser(null); setError(''); },
    changePassword: async (current, next) => setUser(await changePassword(current, next)),
  }), [user, error, load]);

  return <Context.Provider value={value}>{children}</Context.Provider>;
}
