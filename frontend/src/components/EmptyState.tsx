import { Inbox, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { IconTile } from "./IconTile";

/** In place of a list or figures that have nothing to show yet. */
export function EmptyState({
  icon = Inbox,
  action,
  children,
}: {
  icon?: LucideIcon;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-4 px-6 py-12 text-center">
      <IconTile icon={icon} size="lg" />
      <p role="status" className="max-w-md text-muted-foreground">
        {children}
      </p>
      {action}
    </div>
  );
}
