import type { Key } from "./messages/en";

export type Category = "fgm" | "child_marriage" | "other" | "none";

/** Category names as the backend spells them in `label` and `prediction_label`. */
export const BACKEND_LABEL: Record<Category, string> = {
  fgm: "FGM",
  child_marriage: "Child marriage",
  other: "Other",
  none: "None",
};

/** What a reviewer says a story does. Speaking against a practice is never counted as harm. */
export const STANCES = [
  "harm_reported",
  "supports_practice",
  "opposition_or_advocacy",
  "neutral_or_context",
  "needs_review",
] as const;
/** Verified and corrected: the reviewer chose the same label as the app, or another one. */
export const REVIEW_STATES = ["waiting", "verified", "corrected", "flagged"] as const;
export const REVIEW_NOTES_MAX_CHARS = 500;
/** A sub-county with fewer reviewed stories is not described. The server decides. */
export const MIN_REVIEWED = 5;

/** With fewer compared stories, accuracy figures are shown with a warning. A rule of thumb. */
export const SMALL_SAMPLE = 30;

/** The day in Kenya (UTC+3), as the server's date filters count it: 2026-12-31. */
export const kenyanDay = (iso: string) => {
  const time = Date.parse(iso);
  return Number.isNaN(time) ? "" : new Date(time + 3 * 3_600_000).toISOString().slice(0, 10);
};

/** For a field worker who cannot tell. Such narratives are left out of the accuracy figures. */
const LABEL_NOT_SURE = "Not sure";
export const LABELS = [...Object.values(BACKEND_LABEL), LABEL_NOT_SURE];
/** For public posts and news, see backend/app/routers/online.py. */
export const ONLINE_LABELS = ["FGM", "Child marriage", "GBV", "Other", "None", LABEL_NOT_SURE];
export const ONLINE_TOPICS = ["fgm", "child_marriage", "gbv"] as const;
export const ONLINE_PLATFORMS = [
  "Facebook",
  "Instagram",
  "TikTok",
  "X",
  "Radio or TV",
  "Another website",
] as const;

/** Maps any backend label or breakdown key to a category; unknown values become "none". */
export function toCategory(label: string | null | undefined): Category {
  const l = (label ?? "").toLowerCase();
  if (l.includes("fgm")) return "fgm";
  if (l.includes("child")) return "child_marriage";
  if (l.includes("other")) return "other";
  return "none";
}

/** How to name the stance that the backend describes in English. */
export function stanceKey(stance: string | undefined): Key {
  const s = (stance ?? "").toLowerCase();
  if (s.includes("challeng") || s.includes("resist")) return "stance_opposition";
  return s.includes("review") ? "stance_review" : "stance_descriptive";
}

// The API rejects anything outside these lists and limits; keep them equal to
// backend/app/schemas.py (backend/tests/test_validation.py compares the two).
export const NARRATIVE_MIN_CHARS = 10;
export const NARRATIVE_MAX_CHARS = 10_000;
export const SOURCE_ORG_MAX_CHARS = 100;
export const TRANSLATE_MAX_CHARS = 2_000;
export const AGE_BANDS = ["Under 18", "18–25", "26–35", "36–50", "50+"] as const;
/**
 * Whether the partner organisation and the ethics committee have confirmed the rules for narrators
 * under 18. Until then both apps and the server refuse their stories.
 */
export const UNDER_18_CONFIRMED: boolean = false;
/** Macro F1 the project aims for before the classifier is relied on. */
export const MACRO_F1_TARGET = 0.75;
export const GENDERS = ["Female", "Male", "Other", "Prefer not to say"] as const;
export const NARRATIVE_LANGUAGES = ["English", "Swahili", "Maa"] as const;
export type NarrativeLanguage = (typeof NARRATIVE_LANGUAGES)[number];
/** The speech models do not know Maa and would make words up, so the server refuses it. */
export const canRecordVoice = (language: NarrativeLanguage | "") => language !== "Maa";
/** Exact names the backend stores and aggregates by; other spellings drop out of its heatmap. */
export const SUB_COUNTY_NAMES = [
  "Narok North",
  "Narok South",
  "Narok East",
  "Narok West",
  "Trans Mara West",
  "Trans Mara East",
  "Kajiado Central",
  "Kajiado North",
  "Kajiado South",
  "Kajiado East",
  "Kajiado West",
] as const;
export type SubCountyName = (typeof SUB_COUNTY_NAMES)[number];

const LANGUAGE_CODE: Record<string, string> = { english: "en", swahili: "sw", maa: "maa" };

/** Short code for a backend language name; unknown languages are shown as they are. */
export const languageCode = (language: string | undefined) =>
  LANGUAGE_CODE[(language ?? "").toLowerCase()] ?? (language || "—");

/**
 * The withdrawal code: what a narrator can give to find the narrative again. It is made from the ID
 * that the device chose, so it is known offline and is the same in the consent records.
 */
export const pseudonym = (narrativeId: string) => `KB-NAR-${narrativeId.slice(0, 8).toUpperCase()}`;

/** 0.873 → 87 */
export const toPercent = (ratio: number | null | undefined) => Math.round((ratio || 0) * 100);
