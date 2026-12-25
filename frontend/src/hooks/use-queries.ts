import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { PAGE_SIZE } from "@/shared/api";
import type { NarrativeFilters } from "@/shared/types";

export const queryKeys = {
  narratives: ["narratives"] as const,
  stats: ["stats"] as const,
  validationReport: ["validation-report"] as const,
  ethicsLedger: ["ethics-ledger"] as const,
  reviewQueue: ["review-queue"] as const,
};

/** All narratives that match, one page at a time. */
export const useNarratives = (filters: NarrativeFilters = {}) =>
  useInfiniteQuery({
    queryKey: [...queryKeys.narratives, filters],
    queryFn: ({ pageParam }) => api.narratives({ ...filters, limit: PAGE_SIZE, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (last, pages) =>
      last.length < PAGE_SIZE ? undefined : pages.length * PAGE_SIZE,
    // A narrative recorded in the meantime moves the others, so one can be on two pages.
    select: ({ pages }) => [...new Map(pages.flat().map((r) => [r.narrative_id, r])).values()],
  });

export const useLatestNarratives = (limit: number) =>
  useQuery({
    queryKey: [...queryKeys.narratives, "latest", limit],
    queryFn: () => api.narratives({ limit }),
  });

/**
 * The next story to review after the ones that were skipped. `round` asks again after a review.
 * It is not asked for again in between, because the story must not change while someone reads it.
 */
export const useReviewQueue = (state: "waiting" | "flagged", skip: number, round: number) =>
  useQuery({
    queryKey: [...queryKeys.reviewQueue, state, skip, round],
    queryFn: () => api.reviewQueue(state, skip),
    staleTime: Infinity,
    gcTime: 0,
  });

export const useStats = () => useQuery({ queryKey: queryKeys.stats, queryFn: api.stats });

export const useValidationReport = (enabled = true) =>
  useQuery({ queryKey: queryKeys.validationReport, queryFn: api.validationReport, enabled });

export const useEthicsLedger = () =>
  useQuery({ queryKey: queryKeys.ethicsLedger, queryFn: api.ethicsLedger });
