import type { Role } from "@/shared/types";
import { canOpen, WORK_PAGES } from "./pages";

/** Has the service worker keep the user's pages, so that they open offline without an earlier visit. */
export async function keepPages(role: Role) {
  // While developing, this would compile every page.
  if (process.env.NODE_ENV === "development" || !("serviceWorker" in navigator)) return;
  const { active } = await navigator.serviceWorker.ready;
  active?.postMessage({ type: "KEEP_PAGES", pages: WORK_PAGES.filter((p) => canOpen(role, p)) });
}
