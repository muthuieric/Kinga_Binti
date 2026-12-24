import type { Category } from "@/shared/domain";

const BADGE: Record<Category, { label: string; tone: string }> = {
  fgm: { label: "FGM", tone: "bg-risk-4 text-primary-foreground" },
  child_marriage: { label: "Child marriage", tone: "bg-risk-3 text-primary-foreground" },
  other: { label: "Other norm", tone: "bg-risk-2 text-foreground" },
  none: { label: "No signal", tone: "bg-muted text-muted-foreground" },
};

export function CatBadge({ c }: { c: Category }) {
  const { label, tone } = BADGE[c];
  return (
    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${tone}`}>
      {label}
    </span>
  );
}
