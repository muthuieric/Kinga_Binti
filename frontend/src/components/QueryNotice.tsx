import type { UseQueryResult } from "@tanstack/react-query";
import { errorMessage } from "@/shared/http";

interface QueryNoticeProps {
  query: Pick<UseQueryResult, "isPending" | "isFetching" | "error" | "data" | "refetch">;
  /** What is being loaded, e.g. "narratives". */
  what: string;
}

/** Loading and error states of a query. Renders nothing once data has loaded without problems. */
export function QueryNotice({ query, what }: QueryNoticeProps) {
  if (query.error) {
    return (
      <div
        role="alert"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive"
      >
        <span>
          <b>Could not load {what}.</b> {errorMessage(query.error, "Unknown error")}
          {query.data !== undefined && " Showing what was loaded earlier."}
        </span>
        <button
          type="button"
          onClick={() => query.refetch()}
          disabled={query.isFetching}
          className="rounded-full border border-destructive/40 px-4 py-1.5 disabled:opacity-50"
        >
          {query.isFetching ? "Loading…" : "Try again"}
        </button>
      </div>
    );
  }
  if (query.isPending) {
    return (
      <p role="status" className="p-4 text-sm text-muted-foreground">
        Loading {what}…
      </p>
    );
  }
  return null;
}
