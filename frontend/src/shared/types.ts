/** Request and response shapes of the FastAPI backend. Used by the web and mobile apps. */

import type { REVIEW_STATES, STANCES } from "./domain";

export type Stance = (typeof STANCES)[number];
export type ReviewState = (typeof REVIEW_STATES)[number];

export interface DetectedMarker {
  term: string;
  category: string;
  meaning?: string;
  weight?: number;
  start_pos?: number;
}

export interface BackendAnalysis {
  prediction_label: string;
  prediction_score: number;
  confidence_breakdown: Record<string, number>;
  detected_markers: DetectedMarker[];
  discourse_stance: string;
  cultural_context_notes: string;
}

export interface NarrativeSubmission {
  narrative: string;
  language: string;
  age_band: string;
  gender: string;
  sub_county: string;
  source_org: string;
  label: string;
  consent_given: boolean;
  /** Random ID. The server stores a narrative once, however often it is sent. */
  narrative_id?: string;
  /** When consent was given, if the narrative is sent later. */
  recorded_at?: string;
}

export interface SubmitResponse {
  message: string;
  narrative_id: string;
  /** "existing": an earlier attempt had already arrived. */
  status: "created" | "existing";
  /** Null for field workers. */
  analysis: BackendAnalysis | null;
}

/**
 * What the consent log says about a narrative:
 * - granted: recorded when the narrative was submitted
 * - legacy_import: stated in the files used before PostgreSQL, not verified
 * - synthetic: generated or test data, without a narrator
 * - withdrawn: the narrative was deleted
 * - no_record: the log has no event for it
 */
export type ConsentStatus = "granted" | "legacy_import" | "synthetic" | "withdrawn" | "no_record";

export interface NarrativeRecord {
  narrative_id: string;
  narrative: string;
  language: string;
  /** Chosen when it was recorded. Null for reviewers until the story has a review. */
  label: string | null;
  sub_county: string;
  age_band: string;
  gender: string;
  source_org: string;
  consent_given: boolean;
  consent_status: ConsentStatus;
  date_collected: string;
  // The analysis is null for field workers, and for reviewers until the story has a review.
  prediction_label: string | null;
  prediction_score: number | null;
  discourse_stance: string | null;
  detected_markers: DetectedMarker[] | null;
  cultural_context_notes: string | null;
  /** Null for field workers too. The label and stance are null until someone has reviewed it. */
  review_status: ReviewState | null;
  review_label: string | null;
  review_stance: Stance | null;
  origin: "field" | "unverified" | "generated_sample" | "automated_test";
  is_synthetic: boolean;
}

export interface NarrativeFilters {
  language?: string;
  sub_county?: string;
  /** What the app guessed. */
  category?: string;
  /** What a person chose. */
  label?: string;
  review_status?: ReviewState | "";
  /** Days such as 2026-12-31, both included. */
  date_from?: string;
  date_to?: string;
  search?: string;
  /** At most 200; the server sends 50 if left out. */
  limit?: number;
  /** Narratives to skip. */
  offset?: number;
}

/** A story in the review queue, without anything that could lead the reviewer. */
export interface QueueItem {
  narrative_id: string;
  narrative: string;
  language: string;
  sub_county: string;
  date_collected: string;
  is_synthetic: boolean;
  /** Left by whoever set it aside. */
  notes: string | null;
  /** To send back with the review. */
  version: number;
}

export interface ReviewQueue {
  total: number;
  /** Recorded by this user, so someone else has to review them. Not in `total`. */
  own: number;
  items: QueueItem[];
}

export interface ReviewSubmission {
  label: string;
  stance: Stance;
  notes?: string;
  version: number;
}

export interface ReviewResult extends ReviewSubmission {
  narrative_id: string;
  status: ReviewState;
  model_guess_snapshot: { label: string; score: number; stance: string };
  recorded_label: string;
  /** Whether a colleague had answered the same before; null if this was the first answer. */
  colleague_agrees: boolean | null;
  /** Null if the reviewer was not sure. */
  agrees: boolean | null;
}

/**
 * What reviewers found in the stories of one sub-county. Each story is in one of harm, support,
 * advocacy, neutral and needs_review; the last includes those that nobody has reviewed.
 */
export interface SubCountySignals {
  total: number;
  harm: number;
  /** Speaking for the practice, without a report that it happened */
  support: number;
  advocacy: number;
  neutral: number;
  needs_review: number;
  /** All but `needs_review` */
  reviewed: number;
  /** Of `harm` */
  harm_fgm: number;
  harm_child_marriage: number;
  /** Whether enough stories were reviewed to describe the place. */
  enough: boolean;
}

/** Categories, signals and stances are empty for field workers. */
export interface StatsResponse {
  total_narratives: number;
  by_language: Record<string, number>;
  by_category: Record<string, number>;
  by_sub_county: Record<string, number>;
  signals_by_sub_county: Record<string, SubCountySignals>;
  by_stance: Record<string, number>;
  by_review: Partial<Record<ReviewState, number>>;
  by_consent: Partial<Record<ConsentStatus, number>>;
}

export interface ValidationReport {
  total_evaluated: number;
  accuracy: number;
  macro_f1: number;
  cohens_kappa: number;
  kappa_interpretation?: string;
  /** How many of `total_evaluated` were labelled by a reviewer. */
  reviewed: number;
  /** All stories, by review. */
  reviews: Record<ReviewState, number>;
  /** Between two reviewers who answered without knowing of each other. Kappa is null if undefined. */
  agreement: {
    stories: number;
    same_label: number;
    same_stance: number;
    label_kappa: number | null;
    stance_kappa: number | null;
  };
  /** How many of the guesses came from keywords, and from a trained model. */
  engines: Partial<Record<"keywords" | "model", number>>;
  /** Keyed by backend label. */
  per_class: Record<
    string,
    { precision: number; recall: number; f1_score: number; support: number }
  >;
  /** Keyed by the English name of the language. Missing from a server that is older than the page. */
  by_language?: Record<string, { stories: number; accuracy: number; macro_f1: number }>;
  /** Annotated label → predicted label → count. */
  confusion_matrix: Record<string, Record<string, number>>;
}

export interface ConsentLedgerEntry {
  narrative_id: string;
  pseudonymised_token: string;
  status: ConsentStatus;
  consent_timestamp: string | null;
  withdrawn_at: string | null;
  /** Empty for withdrawn narratives, because their details are deleted. */
  custodian_cbo: string | null;
  source: string | null;
  /** Made when the event was recorded. Empty for events from before signing was added. */
  signature: string | null;
}

/** See backend/app/consent_log.py. */
export type LedgerCheck = "intact" | "altered" | "other_key" | "unsigned";

/** Public posts and news. See backend/app/routers/online.py. */
export type OnlineSource = "sample" | "news" | "gdelt" | "youtube" | "bluesky" | "mastodon";
export type OnlineOrigin = OnlineSource | "manual";
export type OnlineTopic = "fgm" | "child_marriage" | "gbv";
/** Automatic searches: every day, every week, or none. */
export type OnlineEvery = 24 | 168 | null;

export interface OnlineSummary {
  keep_days: number;
  /** Whether real sources may be asked at all. */
  live: boolean;
  sources: {
    source: OnlineSource;
    ready: boolean;
    searched_at: string | null;
    problems: string[];
  }[];
  total: number;
  reviewed: number;
  by_source: Partial<Record<OnlineOrigin, number>>;
  by_county: Record<string, number>;
  by_label: Record<string, number>;
  by_stance: Partial<Record<Stance, number>>;
  /** News of the last 12 months. Empty for reviewers, because the app guesses the topics. */
  by_month: { month: string; topics: Partial<Record<OnlineTopic, number>> }[];
  every_hours: OnlineEvery;
  next_run_at: string | null;
}

export interface OnlineCollected {
  found: number;
  saved: number;
  known: number;
  off_topic: number;
  too_short: number;
  maybe_child: number;
  too_old: number;
  problems: string[];
}

export interface OnlineItem {
  id: string;
  source: OnlineOrigin;
  kind: "article" | "comment" | "post";
  found_in: string;
  url: string | null;
  text: string;
  language: string;
  /** Named in an article. Not proof that something happened there. */
  counties: string[];
  published_on: string | null;
  collected_at: string;
  expires_at: string;
  /** Null for reviewers until they have answered. */
  guess: string | null;
  markers: string[] | null;
  label: string | null;
  stance: Stance | null;
}

export type Role = "field_worker" | "reviewer" | "coordinator" | "admin";

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  is_active: boolean;
  must_change_password: boolean;
  created_at: string;
  last_login_at: string | null;
  org_id: string;
  org_name: string;
  org_slug: string;
}

export interface SessionResponse {
  access_token: string;
  /** Null when the server took the old one from a cookie. */
  refresh_token: string | null;
  expires_in: number;
  user: UserProfile;
}

export interface NewUser {
  email: string;
  full_name: string;
  role: Role;
  /** Temporary: the user has to replace it. */
  password: string;
}

export type UserChanges = Partial<
  Pick<UserProfile, "full_name" | "role" | "is_active"> & { password: string }
>;

export interface TranslateStatus {
  available: boolean;
  reason?: string | null;
}

export interface HealthResponse {
  status: string;
  service?: string;
  version: string;
  translation?: TranslateStatus;
}

export interface TranslateResponse {
  translated_text?: string;
  translation?: string;
}

/** Long-running work on the server. */
export interface Job<T> {
  id: string;
  status: "queued" | "running" | "completed" | "failed";
  attempts: number;
  error_message: string | null;
  result: T | null;
}

export interface TranscribeResponse {
  transcript: string;
  language: string;
  model: string;
}
