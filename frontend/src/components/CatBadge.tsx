"use client";

import { useT } from "@/lib/i18n";
import type { Category } from "@/shared/domain";

const TONE: Record<Category, string> = {
  fgm: "bg-risk-4 text-primary-foreground",
  child_marriage: "bg-risk-3 text-primary-foreground",
  other: "bg-risk-2 text-foreground",
  none: "bg-muted text-muted-foreground",
};

export function CatBadge({ c }: { c: Category }) {
  const { t } = useT();
  return (
    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONE[c]}`}>
      {t(`cat_${c}`)}
    </span>
  );
}
