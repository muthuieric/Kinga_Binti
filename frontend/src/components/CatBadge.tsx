"use client";

import { useT } from "@/lib/i18n";
import type { Category } from "@/shared/domain";

/** One colour for all topics: a story against a practice must not look like an alarm. */
export function CatBadge({ c }: { c: Category }) {
  const { t } = useT();
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs leading-none font-semibold ${c === "none" ? "bg-muted" : "bg-highlight"}`}
    >
      {t(`cat_${c}`)}
    </span>
  );
}
