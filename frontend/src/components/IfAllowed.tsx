"use client";

import { useAuth } from "@/lib/auth";
import { canOpen } from "@/lib/pages";

/** Renders a link only for users who may open its page. */
export function IfAllowed({ page, children }: { page: string; children: React.ReactNode }) {
  return canOpen(useAuth().user?.role, page) ? children : null;
}
