import { useInfiniteQuery, useQuery, type InfiniteData } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { PAGE_SIZE } from "@/shared/api";
import type { NarrativeFilters } from "@/shared/types";

export const queryKeys = {
  narratives: ["narratives"] as const,
  stats: ["stats"] as const,
  validationReport: ["validation-report"] as const,
  ethicsLedger: ["ethics-ledger"] as const,
  reviewQueue: ["review-queue"] as const,
  users: ["users"] as const,
};

export const STATS_EVERY_MS = 60_000;

/** Changes entries in all pages of a list that is already loaded. */
export const inPages =
  <T>(change: (entry: T) => T) =>
  (data?: InfiniteData<T[], number>) =>
    data && { ...data, pages: data.pages.map((page) => page.map(change)) };

/** A page that is not full is the last one. */
const paged = {
  initialPageParam: 0,
  getNextPageParam: (last: unknown[], pages: unknown[][]) =>
    last.length < PAGE_SIZE ? undefined : pages.length * PAGE_SIZE,
};

/** All narratives that match, one page at a time. */
export const useNarratives = (filters: NarrativeFilters = {}) =>
  useInfiniteQuery({
    queryKey: [...queryKeys.narratives, filters],
    queryFn: ({ pageParam }) => api.narratives({ ...filters, limit: PAGE_SIZE, offset: pageParam }),
    ...paged,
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

/** `live` asks again every minute, but not while the page is in the background. */
export const useStats = ({ live = false } = {}) =>
  useQuery({
    queryKey: queryKeys.stats,
    queryFn: api.stats,
    refetchInterval: live && STATS_EVERY_MS,
  });

export const useValidationReport = (enabled = true) =>
  useQuery({ queryKey: queryKeys.validationReport, queryFn: api.validationReport, enabled });

export const useEthicsLedger = () =>
  useInfiniteQuery({
    queryKey: queryKeys.ethicsLedger,
    queryFn: ({ pageParam }) => api.ethicsLedger(pageParam),
    ...paged,
    select: ({ pages }) => [...new Map(pages.flat().map((r) => [r.narrative_id, r])).values()],
  });

/** Users of the admin's organization, one page at a time. */
export const useUsers = () =>
  useInfiniteQuery({
    queryKey: queryKeys.users,
    queryFn: ({ pageParam }) => api.users(pageParam),
    ...paged,
    select: ({ pages }) => [...new Map(pages.flat().map((u) => [u.id, u])).values()],
  });
