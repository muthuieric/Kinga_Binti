"use client";

import { SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { fieldClass } from "@/components/form-fields";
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
      <span className="mb-1 block text-sm text-muted-foreground">{t(NAME[key])}</span>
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
      <span className="mb-1 block text-sm text-muted-foreground">{t(NAME[key])}</span>
      <input
        type="date"
        value={value[key] ?? ""}
        onChange={(e) => onChange({ ...value, [key]: e.target.value })}
        className={fieldClass}
      />
    </label>
  );

  return (
    <div className="mb-5 space-y-3">
      <div className="flex flex-wrap gap-2">
        <input
          type="search"
          value={value.search ?? ""}
          maxLength={200}
          onChange={(e) => onChange({ ...value, search: e.target.value })}
          aria-label={t("searchPlaceholder")}
          placeholder={t("searchPlaceholder")}
          className={`${fieldClass} min-w-0 flex-1 basis-60`}
        />
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="inline-flex min-h-12 items-center gap-2 rounded-full border bg-card px-5 text-sm font-medium"
        >
          <SlidersHorizontal aria-hidden className="h-4 w-4" />
          {active ? t("filtersActive", { n: active }) : t("filters")}
        </button>
      </div>
      {open && (
        <div className="card-soft grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
          {day("date_from")}
          {day("date_to")}
          {select("sub_county", "allSubCounties", SUB_COUNTY_NAMES)}
          {select("language", "allLanguages", NARRATIVE_LANGUAGES)}
          {maySeeAnalysis && select("label", "allLabels", LABELS)}
          {maySeeAnalysis && select("review_status", "allReviews", REVIEW_STATES)}
          {maySeeAnalysis && (
            <div>
              {select("category", "allCategories", Object.values(BACKEND_LABEL))}
              {!maySeeUnreviewed && (
                <p className="mt-1 text-sm text-muted-foreground">{t("guessFilterReviewed")}</p>
              )}
            </div>
          )}
        </div>
      )}
      {active > 0 && (
        <button
          type="button"
          onClick={() => onChange({ search: value.search ?? "" })}
          className="min-h-12 rounded-full border px-5 text-sm"
        >
          {t("clearFilters")}
        </button>
      )}
    </div>
  );
}
