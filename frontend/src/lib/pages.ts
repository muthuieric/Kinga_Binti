import { can, type Action } from "@/shared/auth";
import type { Role } from "@/shared/types";

export const HOME_PAGE = "/";
export const LOGIN_PAGE = "/login";

/** Open to everyone. They must never show narratives, counts or areas. All other pages need a login. */
export const isPublic = (path: string) => path === HOME_PAGE || path === LOGIN_PAGE;

/** Every page that needs a login. */
export const WORK_PAGES = [
  "/capture",
  "/review",
  "/explorer",
  "/dashboard",
  "/map",
  "/validation",
  "/online",
  "/admin/users",
  "/ethics",
  "/translate",
];

/** Pages that not every role may open. */
const PAGE_ACTION: Record<string, Action> = {
  "/review": "reviewStories",
  "/map": "readReports",
  "/validation": "readReports",
  "/online": "readReports",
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

/** Where a role starts working. */
export const startPage = (role: Role) =>
  role === "field_worker" ? "/capture" : role === "reviewer" ? "/review" : "/dashboard";

/** Where to go after the login. Only pages of this app, never another site. */
export function nextPage(search: string, role: Role): string {
  const next = new URLSearchParams(search).get("next") ?? "";
  const here = "http://here";
  const url = URL.canParse(next, here) ? new URL(next, here) : undefined;
  if (!next.startsWith("/") || url?.origin !== here || url.pathname.startsWith(LOGIN_PAGE))
    return startPage(role);
  return url.pathname + url.search;
}

/**
 * Loads a page from scratch. After a login, the router still remembers that pages redirected here,
 * and would keep doing so for minutes.
 */
export const openPage = (path: string) => window.location.replace(path);
