import { NARRATIVE_LANGUAGES, SUB_COUNTY_NAMES, type NarrativeLanguage } from "./domain";

/**
 * What the field worker answers about a narrative. "" is not answered yet: a filled-in suggestion
 * would end up in the data whenever someone is in a hurry. Used by the web and mobile forms.
 */
export interface CaptureAnswers {
  language: NarrativeLanguage | "";
  age_band: string;
  gender: string;
  sub_county: string;
  source_org: string;
  label: string;
}

/** The only answers kept for the next narrative: they describe the worker's area, not a narrator. */
export type Remembered = Pick<CaptureAnswers, "language" | "sub_county">;

const oneOf = <T extends string>(options: readonly T[], value: unknown): T | "" =>
  options.find((o) => o === value) ?? "";

/** One per user, because phones and computers are shared. */
export const rememberedKey = (userId: string) => `kinga-binti-capture-${userId}`;

/** Reads what was stored under rememberedKey(). Anything unknown counts as not answered. */
export function parseRemembered(stored: string | null): Remembered {
  let saved: Partial<Record<keyof Remembered, unknown>> | null = null;
  try {
    saved = JSON.parse(stored ?? "null");
  } catch {
    // Treated like nothing.
  }
  return {
    language: oneOf(NARRATIVE_LANGUAGES, saved?.language),
    sub_county: oneOf(SUB_COUNTY_NAMES, saved?.sub_county),
  };
}

export const toRemembered = ({ language, sub_county }: CaptureAnswers) =>
  JSON.stringify({ language, sub_county } satisfies Remembered);

export const newAnswers = ({ language, sub_county }: Remembered): CaptureAnswers => ({
  language,
  age_band: "",
  gender: "",
  sub_county,
  source_org: "",
  label: "",
});

/** What is still missing, in the order of the form. */
export const unanswered = (answers: CaptureAnswers) =>
  (Object.keys(newAnswers({ language: "", sub_county: "" })) as (keyof CaptureAnswers)[]).filter(
    (name) => !answers[name].trim(),
  );
