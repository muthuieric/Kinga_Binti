import type { UseQueryResult } from "@tanstack/react-query";
import { Notice } from "@/components/Notice";
import { Skeleton } from "@/components/ui/skeleton";
import { useT } from "@/lib/i18n";
import { explain } from "@/shared/errors";

interface QueryNoticeProps {
  query: Pick<UseQueryResult, "isPending" | "isFetching" | "error" | "data" | "refetch">;
  /** What is being loaded, e.g. "narratives". */
  what: string;
  /** The shape of what comes: lines of a list, or cards next to each other. */
  shape?: "lines" | "cards";
}

/** Loading and error states of a query. Renders nothing once data has loaded without problems. */
export function QueryNotice({ query, what, shape = "lines" }: QueryNoticeProps) {
  const { t } = useT();
  if (query.error) {
    return (
      <Notice tone="error" role="alert">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="min-w-0 flex-1 basis-56">
            <b>{t("couldNotLoad", { what })}</b> {explain(t, query.error)}
            {query.data !== undefined && ` ${t("showingEarlier")}`}
          </span>
          <button
            type="button"
            onClick={() => query.refetch()}
            disabled={query.isFetching}
            className="btn btn-danger"
          >
            {query.isFetching ? t("loading") : t("tryAgain")}
          </button>
        </div>
      </Notice>
    );
  }
  if (query.isPending) {
    return (
      <div role="status" className="space-y-4">
        <p className="type-meta">{t("loadingWhat", { what })}</p>
        {shape === "cards" ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-32 rounded-2xl" />
            ))}
          </div>
        ) : (
          <div className="space-y-3">
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-5 w-full" />
            <Skeleton className="h-5 w-1/2" />
          </div>
        )}
      </div>
    );
  }
  return null;
}
