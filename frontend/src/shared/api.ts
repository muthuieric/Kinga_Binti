import type { RequestFn } from "./http";
import type {
  ConsentLedgerEntry,
  HealthResponse,
  NarrativeFilters,
  NarrativeRecord,
  NarrativeSubmission,
  StatsResponse,
  SubmitResponse,
  TranslateResponse,
  TranslateStatus,
  ValidationReport,
} from "./types";

const STATUS_TIMEOUT_MS = 8_000;
// The first translation loads a multi-GB model on CPU.
const TRANSLATE_TIMEOUT_MS = 180_000;

const post = (body?: unknown): RequestInit => ({
  method: "POST",
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

function toQuery(params: NarrativeFilters): string {
  const qs = Object.entries(params)
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
    .join("&");
  return qs && `?${qs}`;
}

/** Backend endpoints shared by both apps; each app supplies its own `request`. */
export function createApi(request: RequestFn) {
  return {
    health: () => request<HealthResponse>("/api/health", undefined, STATUS_TIMEOUT_MS),
    submit: (body: NarrativeSubmission) =>
      request<SubmitResponse>("/api/narratives/submit", post(body)),
    narratives: (filters: NarrativeFilters = {}) =>
      request<NarrativeRecord[]>(`/api/narratives${toQuery(filters)}`),
    stats: () => request<StatsResponse>("/api/stats"),
    validationReport: () => request<ValidationReport>("/api/narratives/validation-report"),
    ethicsLedger: async () => {
      const payload = await request<{ audit_ledger?: ConsentLedgerEntry[] } | ConsentLedgerEntry[]>(
        "/api/ethics/audit-ledger",
      );
      // Backend returns { audit_ledger: [...] }; accept a bare array too for safety.
      return Array.isArray(payload) ? payload : (payload.audit_ledger ?? []);
    },
    withdrawConsent: (id: string) =>
      request<{ status: string }>(`/api/ethics/withdraw-consent/${id}`, post()),
    translate: (text: string, target_language = "maa", source_language = "english") =>
      request<TranslateResponse>(
        "/api/translate",
        post({ text, target_language, source_language }),
        TRANSLATE_TIMEOUT_MS,
      ),
    translateStatus: () =>
      request<TranslateStatus>("/api/translate/status", undefined, STATUS_TIMEOUT_MS),
  };
}
