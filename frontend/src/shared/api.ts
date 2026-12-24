import type { RequestFn } from "./http";
import type {
  ConsentLedgerEntry,
  HealthResponse,
  NarrativeFilters,
  NarrativeRecord,
  NarrativeSubmission,
  NewUser,
  SessionResponse,
  StatsResponse,
  SubmitResponse,
  TranslateResponse,
  TranslateStatus,
  UserChanges,
  UserProfile,
  ValidationReport,
} from "./types";

/** Narratives loaded at a time. A shorter page is the last one. */
export const PAGE_SIZE = 50;

const STATUS_TIMEOUT_MS = 8_000;
// The first translation loads a multi-GB model on CPU.
const TRANSLATE_TIMEOUT_MS = 180_000;
const EXPORT_TIMEOUT_MS = 120_000;

const send = (method: "POST" | "PATCH", body?: unknown): RequestInit => ({
  method,
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

const post = (body?: unknown) => send("POST", body);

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
    login: (email: string, password: string) =>
      request<SessionResponse>("/api/auth/login", post({ email, password })),
    /** Without a token, the server uses the one in the cookie. */
    refresh: (refresh_token?: string) =>
      request<SessionResponse>("/api/auth/refresh", post(refresh_token ? { refresh_token } : {})),
    logout: (refresh_token?: string) =>
      request<void>("/api/auth/logout", post(refresh_token ? { refresh_token } : {})),
    me: () => request<UserProfile>("/api/auth/me"),
    changePassword: (current_password: string, new_password: string) =>
      request<SessionResponse>(
        "/api/auth/change-password",
        post({ current_password, new_password }),
      ),
    users: () => request<UserProfile[]>("/api/auth/users"),
    createUser: (user: NewUser) => request<UserProfile>("/api/auth/users", post(user)),
    updateUser: (id: string, changes: UserChanges) =>
      request<UserProfile>(`/api/auth/users/${id}`, send("PATCH", changes)),
    submit: (body: NarrativeSubmission) =>
      request<SubmitResponse>("/api/narratives/submit", post(body)),
    /** One page, newest first. */
    narratives: (filters: NarrativeFilters = {}) =>
      request<NarrativeRecord[]>(`/api/narratives${toQuery(filters)}`),
    exportNarratives: () =>
      request<NarrativeRecord[]>("/api/export?format=json", undefined, EXPORT_TIMEOUT_MS),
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
