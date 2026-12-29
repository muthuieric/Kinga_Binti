import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/** The small green label above a heading. */
export function Eyebrow({ icon: Icon, children }: { icon?: LucideIcon; children: ReactNode }) {
  return (
    <p className="inline-flex items-center gap-2 rounded-full bg-primary-soft px-4 py-1.5 font-display text-xs font-semibold tracking-wider text-primary uppercase">
      {Icon && <Icon aria-hidden className="h-4 w-4 shrink-0" />}
      {children}
    </p>
  );
}
