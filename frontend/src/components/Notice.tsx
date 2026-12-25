import { Info, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";

const TONE = {
  /** Something went wrong. */
  error: "border-destructive/30 bg-destructive-soft text-sm text-destructive",
  /** Must be read before going on. */
  danger: "border-destructive bg-card",
  warning: "border-warning bg-card",
  info: "border-transparent bg-muted text-sm",
};

/** A message in a box of its own. The icon says the same as the text, so screen readers skip it. */
export function Notice({
  tone,
  role,
  className = "",
  children,
}: {
  tone: keyof typeof TONE;
  role?: "alert" | "note" | "status";
  className?: string;
  children: ReactNode;
}) {
  const Icon = tone === "info" ? Info : TriangleAlert;
  return (
    <div
      role={role}
      className={`flex items-start gap-3 rounded-xl border px-4 py-3 ${TONE[tone]} ${className}`}
    >
      <Icon
        aria-hidden
        className={`mt-0.5 h-5 w-5 shrink-0 ${tone === "danger" ? "text-destructive" : tone === "warning" ? "text-warning" : ""}`}
      />
      <div className="min-w-0 flex-1 break-words">{children}</div>
    </div>
  );
}
