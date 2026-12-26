import type { Key } from "./i18n";
import type { NarrativeFilters } from "./types";

/** What people can choose in the list of stories. The download gets exactly the same ones. */
export type StoryFilters = Omit<NarrativeFilters, "limit" | "offset">;

export const FILTER_NAME: Record<keyof StoryFilters, Key> = {
  search: "search",
  date_from: "dateFrom",
  date_to: "dateTo",
  sub_county: "subCounty",
  language: "language",
  label: "groundTruth",
  review_status: "reviewStatus",
  category: "prediction",
};

/** Typed digits as a day: 20261231 becomes 2026-12-31. */
export const typedDay = (text: string) => {
  const digits = text.replace(/\D/g, "").slice(0, 8);
  return [digits.slice(0, 4), digits.slice(4, 6), digits.slice(6)].filter(Boolean).join("-");
};

/** Whether the calendar has this day. */
export const isDay = (text: string) => {
  const time = /^\d{4}-\d{2}-\d{2}$/.test(text) ? Date.parse(text) : NaN;
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === text;
};
