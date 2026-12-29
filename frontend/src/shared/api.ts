import { HttpError, NetworkError, type RequestFn } from "./http";
import type {
  ConsentLedgerEntry,
  LedgerCheck,
  HealthResponse,
  Job,
  NarrativeFilters,
  NarrativeRecord,
  NarrativeSubmission,
  NewUser,
  OnlineCollected,
  OnlineEvery,
  OnlineItem,
  OnlineSource,
  OnlineSummary,
  OnlineTopic,
  ReviewQueue,
  ReviewResult,
  ReviewSubmission,
  SessionResponse,
  Stance,
  StatsResponse,
  SubmitResponse,
  TranscribeResponse,
  TranslateResponse,
  TranslateStatus,
  UserChanges,
  UserProfile,
  ValidationReport,
} from "./types";

/** Entries of a list loaded at a time. A shorter page is the last one. */
export const PAGE_SIZE = 50;

const STATUS_TIMEOUT_MS = 8_000;
// How long to wait for a job. The first one loads a multi-GB model on CPU.
const TRANSLATE_LIMIT_MS = 10 * 60_000;
// A 10-minute recording takes minutes on a CPU, and the first one downloads the model.
const TRANSCRIBE_LIMIT_MS = 15 * 60_000;
const UPLOAD_TIMEOUT_MS = 5 * 60_000;
// Asks often at first, so that a result is shown soon after it is ready.
const POLL_FIRST_MS = 300;
const POLL_GROWTH = 1.2;
const POLL_MAX_MS = 2_000;
const EXPORT_TIMEOUT_MS = 120_000;

const send = (method: "POST" | "PATCH", body?: unknown): RequestInit => ({
  method,
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

const post = (body?: unknown) => send("POST", body);

function toQuery(params: NarrativeFilters & { format?: "csv" | "json" }): string {
  const qs = Object.entries(params)
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
    .join("&");
  return qs && `?${qs}`;
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Asks for a job until it is done. Short connection problems do not matter: the job goes on. */
async function waitForJob<T>(request: RequestFn, id: string, limitMs: number): Promise<T> {
  const end = Date.now() + limitMs;
  let started = false;
  for (
    let wait = POLL_FIRST_MS;
    Date.now() < end;
    wait = Math.min(wait * POLL_GROWTH, POLL_MAX_MS)
  ) {
    await pause(wait);
    let job: Job<T>;
    try {
      job = await request<Job<T>>(`/api/jobs/${id}`);
    } catch (e) {
      if (e instanceof NetworkError || (e instanceof HttpError && e.status >= 500)) continue;
      throw e;
    }
    if (job.status === "completed" && job.result) return job.result;
    if (job.status === "failed") throw new Error(job.error_message ?? "This could not be done.");
    started ||= job.attempts > 0;
  }
  throw new Error(
    started
      ? "This is taking too long. Please try again later."
      : "The server has not started on this yet. It may be busy, or its worker is not running.",
  );
}

const page = (offset: number) => `?limit=${PAGE_SIZE}&offset=${offset}`;

/**
 * Backend endpoints shared by both apps; each app supplies its own `request`. With `cookies`, the
 * server keeps the refresh token out of its replies, where page scripts could read it.
 */
export function createApi(request: RequestFn, { cookies = false } = {}) {
  const session = cookies ? { cookie_session: true } : {};
  /** Starts a job and returns its result. No request stays open while the server works on it. */
  const runJob = async <T>(
    kind: string,
    init: RequestInit,
    limitMs: number,
    timeoutMs?: number,
  ) => {
    const { id } = await request<{ id: string }>(`/api/jobs/${kind}`, init, timeoutMs);
    return waitForJob<T>(request, id, limitMs);
  };
  return {
    /** `upload` is a form with "audio" and "language". */
    transcribe: (upload: RequestInit) =>
      runJob<TranscribeResponse>("transcribe", upload, TRANSCRIBE_LIMIT_MS, UPLOAD_TIMEOUT_MS),
    health: () => request<HealthResponse>("/api/health", undefined, STATUS_TIMEOUT_MS),
    login: (email: string, password: string) =>
      request<SessionResponse>("/api/auth/login", post({ email, password, ...session })),
    /** Without a token, the server uses the one in the cookie. */
    refresh: (refresh_token?: string) =>
      request<SessionResponse>("/api/auth/refresh", post(refresh_token ? { refresh_token } : {})),
    logout: (refresh_token?: string) =>
      request<void>("/api/auth/logout", post(refresh_token ? { refresh_token } : {})),
    me: () => request<UserProfile>("/api/auth/me"),
    changePassword: (current_password: string, new_password: string) =>
      request<SessionResponse>(
        "/api/auth/change-password",
        post({ current_password, new_password, ...session }),
      ),
    /** One page, by email. */
    users: (offset = 0) => request<UserProfile[]>(`/api/auth/users${page(offset)}`),
    createUser: (user: NewUser) => request<UserProfile>("/api/auth/users", post(user)),
    updateUser: (id: string, changes: UserChanges) =>
      request<UserProfile>(`/api/auth/users/${id}`, send("PATCH", changes)),
    submit: (body: NarrativeSubmission) =>
      request<SubmitResponse>("/api/narratives/submit", post(body)),
    /** One page, newest first. */
    narratives: (filters: NarrativeFilters = {}) =>
      request<NarrativeRecord[]>(`/api/narratives${toQuery(filters)}`),
    /** One story at a time, so that no more of them are in memory than needed. */
    reviewQueue: (state: "waiting" | "flagged", skip: number) =>
      request<ReviewQueue>(`/api/reviews/queue?state=${state}&limit=1&offset=${skip}`),
    review: (id: string, review: ReviewSubmission) =>
      request<ReviewResult>(`/api/reviews/${id}`, post(review)),
    /** How many stories an export with these filters contains. */
    countExport: (filters: NarrativeFilters) =>
      request<{ count: number }>(`/api/export/count${toQuery(filters)}`),
    /** A table without the stories. */
    exportCsv: (filters: NarrativeFilters) =>
      request<string>(
        `/api/export${toQuery({ ...filters, format: "csv" })}`,
        undefined,
        EXPORT_TIMEOUT_MS,
      ),
    /** With the full text of the stories. */
    exportJson: (filters: NarrativeFilters) =>
      request<NarrativeRecord[]>(
        `/api/export${toQuery({ ...filters, format: "json" })}`,
        undefined,
        EXPORT_TIMEOUT_MS,
      ),
    stats: () => request<StatsResponse>("/api/stats"),
    validationReport: () => request<ValidationReport>("/api/narratives/validation-report"),
    /** One page, newest first. */
    ethicsLedger: async (offset = 0) => {
      const payload = await request<{ audit_ledger?: ConsentLedgerEntry[] } | ConsentLedgerEntry[]>(
        `/api/ethics/audit-ledger${page(offset)}`,
      );
      // Backend returns { audit_ledger: [...] }; accept a bare array too for safety.
      return Array.isArray(payload) ? payload : (payload.audit_ledger ?? []);
    },
    checkLedger: () => request<{ status: LedgerCheck }>("/api/ethics/ledger-check"),
    withdrawConsent: (id: string) =>
      request<{ status: string }>(`/api/ethics/withdraw-consent/${id}`, post()),
    translate: (text: string, target_language = "maa", source_language = "english") =>
      runJob<TranslateResponse>(
        "translate",
        post({ text, target_language, source_language }),
        TRANSLATE_LIMIT_MS,
      ),
    onlineSummary: () => request<OnlineSummary>("/api/online/summary"),
    onlineItems: (reviewed: boolean, source: string, county: string, offset = 0) =>
      request<OnlineItem[]>(
        `/api/online${page(offset)}&reviewed=${reviewed}` +
          (source && `&source=${source}`) +
          (county && `&county=${encodeURIComponent(county)}`),
      ),
    /** What a person saw where no program may read for free. */
    onlineAdd: (platform: string, topic: OnlineTopic, text: string) =>
      request<OnlineCollected>("/api/online/add", post({ platform, topic, text })),
    onlineSchedule: (every_hours: OnlineEvery) =>
      request<{ every_hours: OnlineEvery }>("/api/online/schedule", post({ every_hours })),
    /** Asks one source once. Several sites have to answer, so this can take a while. */
    onlineCollect: (source: OnlineSource, topic: OnlineTopic) =>
      request<OnlineCollected>("/api/online/collect", post({ source, topic }), EXPORT_TIMEOUT_MS),
    onlineReview: (id: string, label: string, stance: Stance) =>
      request<OnlineItem>(`/api/online/${id}/review`, post({ label, stance })),
    onlineRemove: (id: string) => request<{ removed: number }>(`/api/online/${id}/remove`, post()),
    onlineRemoveAll: () => request<{ removed: number }>("/api/online/remove-all", post()),
    translateStatus: () =>
      request<TranslateStatus>("/api/translate/status", undefined, STATUS_TIMEOUT_MS),
  };
}
