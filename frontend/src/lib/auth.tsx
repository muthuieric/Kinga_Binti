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
import { LOGIN_PAGE, loginPath } from "@/lib/pages";
import { can, type Action } from "@/shared/auth";
import { HttpError, errorMessage } from "@/shared/http";
import type { UserProfile } from "@/shared/types";

export interface Auth {
  /** Undefined while loading, null when logged out. */
  user: UserProfile | null | undefined;
  /** Why it is unknown whether the user is logged in, e.g. the server is unreachable. */
  error: string;
  retry: () => void;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  changePassword: (current: string, next: string) => Promise<void>;
}

const fail = () => Promise.reject(new Error("AuthProvider is missing"));
export const AuthContext = createContext<Auth>({
  user: undefined,
  error: "",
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
  const queryClient = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();

  const load = useCallback(async () => {
    setError("");
    try {
      setUser(await api.me());
    } catch (e) {
      if (!(e instanceof HttpError && e.status === 401)) {
        setError(errorMessage(e, "The server cannot be reached."));
      }
    }
  }, []);

  useEffect(() => {
    setSignedOutHandler(() => {
      // Narratives must not stay in memory for whoever logs in next.
      queryClient.clear();
      setUser(null);
    });
    // Loading the user is what this effect synchronises with the server.
    void load();
  }, [load, queryClient]);

  useEffect(() => {
    if (user === null && pathname !== LOGIN_PAGE) router.replace(loginPath(pathname));
  }, [user, pathname, router]);

  const value = useMemo<Auth>(
    () => ({
      user,
      error,
      retry: load,
      login: async (email, password) => {
        const session = await api.login(email, password);
        queryClient.clear();
        setError("");
        setUser(session.user);
      },
      logout: async () => {
        await api.logout();
        queryClient.clear();
        setUser(null);
      },
      changePassword: async (current, next) => {
        setUser((await api.changePassword(current, next)).user);
      },
    }),
    [user, error, load, queryClient],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
