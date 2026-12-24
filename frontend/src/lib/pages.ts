import { can, type Action } from "@/shared/auth";
import type { Role } from "@/shared/types";

export const LOGIN_PAGE = "/login";

/** Pages that not every role may open. */
const PAGE_ACTION: Record<string, Action> = {
  "/map": "readReports",
  "/validation": "readReports",
  "/ethics": "readConsentLedger",
  "/admin": "manageUsers",
};

export function canOpen(role: Role | undefined, path: string): boolean {
  const page = Object.keys(PAGE_ACTION).find((p) => path === p || path.startsWith(`${p}/`));
  return role !== undefined && (!page || can(role, PAGE_ACTION[page]!));
}

export const loginPath = (from: string) =>
  from === "/" || from.startsWith(LOGIN_PAGE)
    ? LOGIN_PAGE
    : `${LOGIN_PAGE}?next=${encodeURIComponent(from)}`;

/** Where to go after the login. Only pages of this app, never another site. */
export function nextPage(search: string): string {
  const next = new URLSearchParams(search).get("next") ?? "/";
  const here = "http://here";
  const url = URL.canParse(next, here) ? new URL(next, here) : undefined;
  if (!next.startsWith("/") || url?.origin !== here || url.pathname.startsWith(LOGIN_PAGE))
    return "/";
  return url.pathname + url.search;
}

/**
 * Loads a page from scratch. After a login, the router still remembers that pages redirected here,
 * and would keep doing so for minutes.
 */
export const openPage = (path: string) => window.location.replace(path);
