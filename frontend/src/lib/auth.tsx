"use client";

import { useQueryClient } from "@tanstack/react-query";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { api, setSignedOutHandler } from "@/lib/api";
import {
  changeKeyPassword,
  forgetUser,
  lock,
  prepareKeys,
  rememberUser,
  rememberedUser,
} from "@/lib/outbox-store";
import { keepPages } from "@/lib/offline";
import { isPublic, loginPath } from "@/lib/pages";
import { can, type Action } from "@/shared/auth";
import { HttpError, errorMessage, isUnreachable } from "@/shared/http";
import type { UserProfile } from "@/shared/types";

export interface Auth {
  /** Undefined while loading, null when logged out. */
  user: UserProfile | null | undefined;
  /** Why it is unknown whether the user is logged in, e.g. the server is unreachable. */
  error: string;
  /** The server could not be reached, so `user` is whoever was logged in last in this browser. */
  offline: boolean;
  retry: () => void;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  changePassword: (current: string, next: string) => Promise<void>;
}

/** Offline use must never get in the way of a login, e.g. in browsers without IndexedDB. */
const optional = <T,>(work: Promise<T>) => work.catch(() => undefined);

const fail = () => Promise.reject(new Error("AuthProvider is missing"));
export const AuthContext = createContext<Auth>({
  user: undefined,
  error: "",
  offline: false,
  retry: () => {},
  login: fail,
  logout: fail,
  changePassword: fail,
});

export const useAuth = () => useContext(AuthContext);
export const useCan = (action: Action) => can(useAuth().user?.role, action);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>();
  const [error, setError] = useState("");
  const [offline, setOffline] = useState(false);
  const queryClient = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();

  const load = useCallback(async () => {
    setError("");
    try {
      const current = await api.me();
      setUser(current);
      setOffline(false);
      await optional(rememberUser(current));
      void optional(keepPages(current.role));
    } catch (e) {
      if (e instanceof HttpError && e.status === 401) return;
      const known = isUnreachable(e) ? await optional(rememberedUser()) : undefined;
      if (known) {
        setUser(known);
        setOffline(true);
      } else setError(errorMessage(e, "The server cannot be reached."));
    }
  }, []);

  useEffect(() => {
    setSignedOutHandler(() => {
      // Narratives must not stay in memory for whoever logs in next.
      queryClient.clear();
      lock();
      void optional(forgetUser());
      setUser(null);
    });
    // Loading the user is what this effect synchronises with the server.
    void load();
  }, [load, queryClient]);

  useEffect(() => {
    if (user === null && !isPublic(pathname)) router.replace(loginPath(pathname));
  }, [user, pathname, router]);

  const value = useMemo<Auth>(
    () => ({
      user,
      error,
      offline,
      retry: load,
      login: async (email, password) => {
        const session = await api.login(email, password);
        queryClient.clear();
        setError("");
        setOffline(false);
        // Before anyone sees the login as done, because the page is loaded again after it.
        await optional(prepareKeys(session.user.id, password));
        await optional(rememberUser(session.user));
        setUser(session.user);
      },
      logout: async () => {
        await api.logout();
        queryClient.clear();
        lock();
        await optional(forgetUser());
        setUser(null);
      },
      changePassword: async (current, next) => {
        const session = await api.changePassword(current, next);
        await optional(changeKeyPassword(session.user.id, current, next));
        setUser(session.user);
      },
    }),
    [user, error, offline, load, queryClient],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
