import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { NarrativeFilters } from "@/shared/types";

export const queryKeys = {
  narratives: ["narratives"] as const,
  stats: ["stats"] as const,
  validationReport: ["validation-report"] as const,
  ethicsLedger: ["ethics-ledger"] as const,
};

export const useNarratives = (filters: NarrativeFilters = {}) =>
  useQuery({
    queryKey: [...queryKeys.narratives, filters],
    queryFn: () => api.narratives(filters),
  });

export const useStats = () => useQuery({ queryKey: queryKeys.stats, queryFn: api.stats });

export const useValidationReport = (enabled = true) =>
  useQuery({ queryKey: queryKeys.validationReport, queryFn: api.validationReport, enabled });

export const useEthicsLedger = () =>
  useQuery({ queryKey: queryKeys.ethicsLedger, queryFn: api.ethicsLedger });
