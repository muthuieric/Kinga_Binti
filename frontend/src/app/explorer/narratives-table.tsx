import { memo } from "react";
import { CatBadge } from "@/components/CatBadge";
import { StoryText } from "@/components/StoryText";
import { optionLabel, useT, type Key } from "@/lib/i18n";
import { languageCode, pseudonym, toCategory, toPercent } from "@/shared/domain";
import type { NarrativeRecord } from "@/shared/types";

const COLUMNS: Key[] = [
  "record",
  "narrative",
  "lang",
  "subCounty",
  "groundTruth",
  "prediction",
  "conf",
  "inspect",
];

const ANALYSIS_COLUMNS: Key[] = ["prediction", "conf"];

function MessageRow({ children }: { children: React.ReactNode }) {
  return (
    <tr>
      <td colSpan={COLUMNS.length} className="px-4 py-12 text-center text-muted-foreground">
        {children}
      </td>
    </tr>
  );
}

interface NarrativesTableProps {
  showAnalysis: boolean;
  rows: NarrativeRecord[];
  loading: boolean;
  error: Error | null;
  /** Must be stable, or memoisation is lost. */
  onInspect: (row: NarrativeRecord) => void;
}

/** Memoised so typing in the search box does not re-render every row. */
export const NarrativesTable = memo(function NarrativesTable({
  showAnalysis,
  rows,
  loading,
  error,
  onInspect,
}: NarrativesTableProps) {
  const { t } = useT();
  return (
    <div className="card-soft overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-muted text-left text-xs uppercase tracking-wider text-muted-foreground">
          <tr>
            {COLUMNS.filter((c) => showAnalysis || !ANALYSIS_COLUMNS.includes(c)).map((h) => (
              <th key={h} className="px-4 py-3 font-semibold">
                {t(h)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">
          {loading && <MessageRow>{t("loading")}</MessageRow>}
          {error && (
            <MessageRow>
              {t("couldNotLoad", { what: t("what_narratives") })} {error.message}
            </MessageRow>
          )}
          {!loading && !error && !rows.length && <MessageRow>{t("noMatches")}</MessageRow>}
          {rows.map((r) => (
            <tr key={r.narrative_id} className="hover:bg-muted/50">
              <td className="px-4 py-3 font-mono text-xs">
                {r.narrative_id}
                <p className="text-muted-foreground">{(r.date_collected || "").slice(0, 10)}</p>
              </td>
              <td className="max-w-md px-4 py-3">
                <StoryText text={r.narrative} code={pseudonym(r.narrative_id)} />
              </td>
              <td className="px-4 py-3 uppercase text-xs font-bold">{languageCode(r.language)}</td>
              <td className="px-4 py-3">{r.sub_county}</td>
              <td className="px-4 py-3">{optionLabel(t, r.label)}</td>
              {showAnalysis && (
                <>
                  <td className="px-4 py-3">
                    <CatBadge c={toCategory(r.prediction_label)} />
                  </td>
                  <td className="px-4 py-3">{toPercent(r.prediction_score)}%</td>
                </>
              )}
              <td className="px-4 py-3">
                <button
                  onClick={() => onInspect(r)}
                  className="rounded-full border px-3 py-1 text-xs"
                >
                  {t("inspect")}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
});
