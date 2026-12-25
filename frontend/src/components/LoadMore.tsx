"use client";

import { useT } from "@/lib/i18n";

/** Below a list that is loaded one page at a time. Gone once everything is there. */
export function LoadMore({
  query,
}: {
  query: {
    hasNextPage: boolean;
    isFetchingNextPage: boolean;
    isFetchNextPageError: boolean;
    fetchNextPage: () => unknown;
  };
}) {
  const { t } = useT();
  if (!query.hasNextPage) return null;
  return (
    <div className="mt-6 text-center">
      <button
        type="button"
        onClick={() => query.fetchNextPage()}
        disabled={query.isFetchingNextPage}
        className="btn btn-secondary px-8"
      >
        {t(
          query.isFetchingNextPage
            ? "loading"
            : query.isFetchNextPageError
              ? "tryAgain"
              : "loadMore",
        )}
      </button>
    </div>
  );
}
