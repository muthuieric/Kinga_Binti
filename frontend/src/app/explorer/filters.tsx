"use client";

import { Search, SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { fieldClass, labelClass } from "@/components/form-fields";
import { useCan } from "@/lib/auth";
import { optionLabel, useT, type Key } from "@/lib/i18n";
import type { Translate } from "@/shared/i18n";
import {
  BACKEND_LABEL,
  LABELS,
  NARRATIVE_LANGUAGES,
  REVIEW_STATES,
  SUB_COUNTY_NAMES,
} from "@/shared/domain";
import type { NarrativeFilters, ReviewState } from "@/shared/types";

/** The filters of this page. The download gets exactly the same ones. */
export type StoryFilters = Omit<NarrativeFilters, "limit" | "offset">;

const NAME: Record<keyof StoryFilters, Key> = {
  search: "search",
  date_from: "dateFrom",
  date_to: "dateTo",
  sub_county: "subCounty",
  language: "language",
  label: "groundTruth",
  review_status: "reviewStatus",
  category: "prediction",
};

/** What is set, in words. */
export const describeFilters = (t: Translate, filters: StoryFilters) =>
  (Object.keys(NAME) as (keyof StoryFilters)[]).flatMap((key) => {
    const value = filters[key];
    if (!value) return [];
    const shown =
      key === "review_status"
        ? t(`state_${value as ReviewState}`)
        : key === "search"
          ? `“${value}”`
          : optionLabel(t, value);
    return [{ key, name: t(NAME[key]), value: shown }];
  });

export function Filters({
  value,
  onChange,
}: {
  value: StoryFilters;
  onChange: (filters: StoryFilters) => void;
}) {
  const { t } = useT();
  // The server refuses these for field workers, because they would give the app's guess away.
  const maySeeAnalysis = useCan("seeAnalysis");
  const maySeeUnreviewed = useCan("seeUnreviewedGuess");
  const [open, setOpen] = useState(false);
  const active = describeFilters(t, { ...value, search: "" }).length;

  const select = (key: keyof StoryFilters, all: Key, options: readonly string[]) => (
    <label key={key}>
      <span className={labelClass}>{t(NAME[key])}</span>
      <select
        value={value[key] ?? ""}
        onChange={(e) => onChange({ ...value, [key]: e.target.value })}
        className={fieldClass}
      >
        <option value="">{t(all)}</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {key === "review_status" ? t(`state_${option as ReviewState}`) : optionLabel(t, option)}
          </option>
        ))}
      </select>
    </label>
  );
  const day = (key: "date_from" | "date_to") => (
    <label key={key}>
      <span className={labelClass}>{t(NAME[key])}</span>
      <input
        type="date"
        value={value[key] ?? ""}
        onChange={(e) => onChange({ ...value, [key]: e.target.value })}
        className={fieldClass}
      />
    </label>
  );

  return (
    <div className="card-soft mb-6 p-3 sm:p-4">
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Search
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-4 h-5 w-5 -translate-y-1/2 text-muted-foreground"
          />
          <input
            type="search"
            value={value.search ?? ""}
            maxLength={200}
            onChange={(e) => onChange({ ...value, search: e.target.value })}
            aria-label={t("searchPlaceholder")}
            placeholder={t("searchPlaceholder")}
            className={`${fieldClass} pl-12`}
          />
        </div>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="btn btn-secondary shrink-0 px-4 aria-expanded:bg-muted sm:px-5"
        >
          <SlidersHorizontal aria-hidden className="h-4 w-4" />
          {active ? t("filtersActive", { n: active }) : t("filters")}
        </button>
      </div>
      {open && (
        <div className="mt-3 grid gap-4 border-t pt-4 sm:mt-4 sm:grid-cols-2 lg:grid-cols-4">
          {day("date_from")}
          {day("date_to")}
          {select("sub_county", "allSubCounties", SUB_COUNTY_NAMES)}
          {select("language", "allLanguages", NARRATIVE_LANGUAGES)}
          {maySeeAnalysis && (
            <div>
              {select("label", "allLabels", LABELS)}
              {!maySeeUnreviewed && <p className="type-meta mt-1.5">{t("guessFilterReviewed")}</p>}
            </div>
          )}
          {maySeeAnalysis && select("review_status", "allReviews", REVIEW_STATES)}
          {maySeeAnalysis && (
            <div>
              {select("category", "allCategories", Object.values(BACKEND_LABEL))}
              {!maySeeUnreviewed && <p className="type-meta mt-1.5">{t("guessFilterReviewed")}</p>}
            </div>
          )}
        </div>
      )}
      {active > 0 && (
        <button
          type="button"
          onClick={() => onChange({ search: value.search ?? "" })}
          className="btn btn-secondary mt-3"
        >
          {t("clearFilters")}
        </button>
      )}
    </div>
  );
}
