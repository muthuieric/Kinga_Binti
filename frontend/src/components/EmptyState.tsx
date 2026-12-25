import { Inbox, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/** In place of a list or figures that have nothing to show yet. */
export function EmptyState({
  icon: Icon = Inbox,
  action,
  children,
}: {
  icon?: LucideIcon;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-4 px-6 py-12 text-center">
      <span aria-hidden className="grid h-14 w-14 place-items-center rounded-full bg-muted">
        <Icon className="h-6 w-6 text-muted-foreground" />
      </span>
      <p role="status" className="max-w-md text-muted-foreground">
        {children}
      </p>
      {action}
    </div>
  );
}
