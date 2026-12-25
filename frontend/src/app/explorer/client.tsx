"use client";

import { useState } from "react";
import { PageHead } from "@/components/PageHead";
import { FormError } from "@/components/form-fields";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useNarratives } from "@/hooks/use-queries";
import { api } from "@/lib/api";
import { useCan } from "@/lib/auth";
import { downloadFile, toCsv } from "@/lib/csv";
import { optionLabel, useT } from "@/lib/i18n";
import { SUB_COUNTIES } from "@/lib/kingabinti";
import { BACKEND_LABEL, languageCode, type Category } from "@/shared/domain";
import { errorMessage } from "@/shared/http";
import type { NarrativeRecord } from "@/shared/types";
import { NarrativesTable } from "./narratives-table";
import { RecordDialog } from "./record-dialog";

const sel = "rounded-full border bg-card px-4 py-2 text-sm";
const NO_ROWS: NarrativeRecord[] = [];

const CSV_HEADER = [
  "id",
  "lang",
  "sub_county",
  "ground_truth",
  "predicted_category",
  "confidence",
  "date",
];

const csvRow = (r: NarrativeRecord) => [
  r.narrative_id,
  languageCode(r.language),
  r.sub_county,
  r.label,
  r.prediction_label ?? "",
  r.prediction_score ?? "",
  (r.date_collected || "").slice(0, 10),
];

export default function ExplorerClient() {
  const { t } = useT();
  const [q, setQ] = useState("");
  const [language, setLanguage] = useState("");
  const [subCounty, setSubCounty] = useState("");
  const [category, setCategory] = useState<Category | "">("");
  const [inspect, setInspect] = useState<NarrativeRecord | null>(null);
  const [exportError, setExportError] = useState("");
  const mayExport = useCan("exportNarratives");
  const maySeeAnalysis = useCan("seeAnalysis");
  const search = useDebouncedValue(q, 300);

  const {
    data: rows = NO_ROWS,
    isPending,
    error,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  } = useNarratives({
    language,
    sub_county: subCounty,
    category: category && BACKEND_LABEL[category],
    search,
  });

  const exportAs = async (format: "csv" | "json") => {
    setExportError("");
    try {
      // Always from the server, so that every export is logged.
      const all = await api.exportNarratives();
      if (format === "json") {
        downloadFile("narratives.json", JSON.stringify(all, null, 2), "application/json");
      } else {
        const lines = all.map((r) => csvRow(r));
        downloadFile("narratives.csv", toCsv(CSV_HEADER, lines), "text/csv");
      }
    } catch (e) {
      setExportError(`${t("nothingExported")} ${errorMessage(e, "")}`);
    }
  };

  return (
    <>
      <PageHead
        eyebrow={t("archive")}
        title={t("explorerTitle")}
        desc={maySeeAnalysis ? t("explorerDesc") : t("explorerDescOwn")}
        right={
          mayExport && (
            <div className="flex gap-2">
              <button
                onClick={() => exportAs("csv")}
                className="rounded-full border px-4 py-2 text-sm"
              >
                {t("exportCsv")}
              </button>
              <button
                onClick={() => exportAs("json")}
                className="rounded-full bg-ink px-4 py-2 text-sm text-ink-foreground"
              >
                {t("exportJson")}
              </button>
            </div>
          )
        }
      />
      <FormError>{exportError}</FormError>
      <div className="mb-5 flex flex-wrap gap-2">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label={t("searchPlaceholder")}
          placeholder={t("searchPlaceholder")}
          className={`${sel} min-w-64 flex-1`}
        />
        <select
          aria-label={t("language")}
          value={language}
          onChange={(e) => setLanguage(e.target.value)}
          className={sel}
        >
          <option value="">{t("allLanguages")}</option>
          <option value="English">English</option>
          <option value="Swahili">Kiswahili</option>
          <option value="Maa">Maa</option>
        </select>
        <select
          aria-label={t("subCounty")}
          value={subCounty}
          onChange={(e) => setSubCounty(e.target.value)}
          className={sel}
        >
          <option value="">{t("allSubCounties")}</option>
          {SUB_COUNTIES.map((s) => (
            <option key={s.id}>{s.name}</option>
          ))}
        </select>
        {maySeeAnalysis && (
          <select
            aria-label={t("prediction")}
            value={category}
            onChange={(e) => setCategory(e.target.value as Category | "")}
            className={sel}
          >
            <option value="">{t("allCategories")}</option>
            {Object.entries(BACKEND_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {optionLabel(t, label)}
              </option>
            ))}
          </select>
        )}
      </div>
      <NarrativesTable
        showAnalysis={maySeeAnalysis}
        rows={rows}
        loading={isPending}
        error={error}
        onInspect={setInspect}
      />
      {hasNextPage && (
        <div className="mt-4 text-center">
          <button
            onClick={() => fetchNextPage()}
            disabled={isFetchingNextPage}
            className="rounded-full border px-5 py-2 text-sm disabled:opacity-50"
          >
            {isFetchingNextPage ? t("loading") : t("loadMore")}
          </button>
        </div>
      )}
      {inspect && (
        <RecordDialog
          record={inspect}
          onClose={() => setInspect(null)}
          onWithdrawn={() => setInspect(null)}
        />
      )}
    </>
  );
}
