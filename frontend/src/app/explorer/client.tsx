"use client";

import { useState } from "react";
import { PageHead } from "@/components/PageHead";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useNarratives } from "@/hooks/use-queries";
import { api } from "@/lib/api";
import { downloadFile, toCsv } from "@/lib/csv";
import { SUB_COUNTIES } from "@/lib/kingabinti";
import { BACKEND_LABEL, languageCode, toCategory, type Category } from "@/shared/domain";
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

const csvRow = (r: NarrativeRecord, predicted: string) => [
  r.narrative_id,
  languageCode(r.language),
  r.sub_county,
  r.label,
  predicted,
  r.prediction_score,
  (r.date_collected || "").slice(0, 10),
];

export default function ExplorerClient() {
  const [q, setQ] = useState("");
  const [language, setLanguage] = useState("");
  const [subCounty, setSubCounty] = useState("");
  const [category, setCategory] = useState<Category | "">("");
  const [inspect, setInspect] = useState<NarrativeRecord | null>(null);
  const search = useDebouncedValue(q, 300);

  const {
    data: rows = NO_ROWS,
    isPending,
    error,
  } = useNarratives({
    language,
    sub_county: subCounty,
    category: category && BACKEND_LABEL[category],
    search,
  });

  const exportCsv = async () => {
    let body: string;
    try {
      const all = await api.narratives();
      body = toCsv(
        CSV_HEADER,
        all.map((r) => csvRow(r, r.prediction_label)),
      );
    } catch {
      // Backend unreachable: export what is on screen.
      body = toCsv(
        CSV_HEADER,
        rows.map((r) => csvRow(r, toCategory(r.prediction_label))),
      );
    }
    downloadFile("narratives.csv", body, "text/csv");
  };

  return (
    <>
      <PageHead
        eyebrow="Archive"
        title="Narrative explorer"
        desc="Pseudonymised records only. Conf. = NLP prediction confidence."
        right={
          <div className="flex gap-2">
            <button onClick={exportCsv} className="rounded-full border px-4 py-2 text-sm">
              Export CSV
            </button>
            <button
              onClick={() => window.open(api.exportUrl("json"), "_blank")}
              className="rounded-full bg-ink px-4 py-2 text-sm text-ink-foreground"
            >
              Export JSON
            </button>
          </div>
        }
      />
      <div className="mb-5 flex flex-wrap gap-2">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search text or KB-NAR id…"
          className={`${sel} min-w-64 flex-1`}
        />
        <select value={language} onChange={(e) => setLanguage(e.target.value)} className={sel}>
          <option value="">All languages</option>
          <option value="English">English</option>
          <option value="Swahili">Kiswahili</option>
          <option value="Maa">Maa</option>
        </select>
        <select value={subCounty} onChange={(e) => setSubCounty(e.target.value)} className={sel}>
          <option value="">All sub-counties</option>
          {SUB_COUNTIES.map((s) => (
            <option key={s.id}>{s.name}</option>
          ))}
        </select>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value as Category | "")}
          className={sel}
        >
          <option value="">All categories</option>
          {Object.entries(BACKEND_LABEL).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <NarrativesTable rows={rows} loading={isPending} error={error} onInspect={setInspect} />
      {inspect && <RecordDialog record={inspect} onClose={() => setInspect(null)} />}
    </>
  );
}
