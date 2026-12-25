import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { UNREACHABLE } from '@shared/errors';
import { HttpError, errorMessage, isUnreachable } from '@shared/http';
import type { UserProfile } from '@shared/types';
import {
  api, changePassword, loadProfile, login, logout, restoreTokens, saveProfile, setSignedOutHandler,
} from './api/client';
import { hasScreenLock, open } from './lock';

interface Auth {
  /** Undefined while loading, null when logged out. */
  user: UserProfile | null | undefined;
  /** Why it is unknown whether the user is logged in, e.g. the server is unreachable. */
  error: string;
  /** The server could not be reached, so `user` is whoever was logged in last on this phone. */
  offline: boolean;
  retry: () => void;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  changePassword: (current: string, next: string) => Promise<void>;
}

// The password has just been entered, so there is no need to unlock. A phone without a screen lock
// stays covered, and says there what to do.
const entered = async (session: Promise<UserProfile>) => {
  const user = await session;
  if (await hasScreenLock()) open();
  return user;
};

const Context = createContext<Auth | null>(null);

export function useAuth(): Auth {
  const auth = useContext(Context);
  if (!auth) throw new Error('AuthProvider is missing');
  return auth;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>();
  const [error, setError] = useState('');
  const [offline, setOffline] = useState(false);

  const enter = useCallback(async (current: UserProfile) => {
    setUser(current);
    setOffline(false);
    setError('');
    // Not being able to start offline is no reason to refuse the login.
    await saveProfile(current).catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setError('');
    try {
      if (await restoreTokens()) await enter(await api.me());
      else setUser(null);
    } catch (e) {
      // A 401 has already called the signed-out handler.
      if (e instanceof HttpError && e.status === 401) return;
      const known = isUnreachable(e) ? await loadProfile().catch(() => null) : null;
      if (known) {
        setUser(known);
        setOffline(true);
      } else setError(errorMessage(e, UNREACHABLE));
    }
  }, [enter]);

  useEffect(() => {
    setSignedOutHandler(() => setUser(null));
    load();
  }, [load]);

  const value = useMemo<Auth>(() => ({
    user,
    error,
    offline,
    retry: load,
    login: async (email, password) => enter(await entered(login(email, password))),
    logout: async () => { await logout(); setUser(null); setError(''); },
    changePassword: async (current, next) => enter(await entered(changePassword(current, next))),
  }), [user, error, offline, load, enter]);

  return <Context.Provider value={value}>{children}</Context.Provider>;
}
