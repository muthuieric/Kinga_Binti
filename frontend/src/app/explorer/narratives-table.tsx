import { memo } from "react";
import { CatBadge } from "@/components/CatBadge";
import { StoryText } from "@/components/StoryText";
import { optionLabel, useT, type Key } from "@/lib/i18n";
import { kenyanDay, pseudonym, toCategory } from "@/shared/domain";
import type { NarrativeRecord } from "@/shared/types";

const COLUMNS: Key[] = ["record", "narrative", "language", "subCounty", "groundTruth"];
const ANALYSIS_COLUMNS: Key[] = ["reviewStatus", "prediction"];

function MessageRow({ children }: { children: React.ReactNode }) {
  return (
    <tr className="block md:table-row">
      <td
        colSpan={COLUMNS.length + ANALYSIS_COLUMNS.length + 1}
        className="block px-4 py-12 text-center text-muted-foreground md:table-cell"
      >
        {children}
      </td>
    </tr>
  );
}

/** On a phone, each cell is a line of a card and says what it is. */
function Cell({ name, children }: { name?: string; children: React.ReactNode }) {
  return (
    <td className="block py-1.5 md:table-cell md:px-4 md:py-3 md:align-top">
      {name && <span className="mr-2 text-sm text-muted-foreground md:hidden">{name}:</span>}
      {children}
    </td>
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
  const columns = [...COLUMNS, ...(showAnalysis ? ANALYSIS_COLUMNS : [])];
  return (
    <div className="md:card-soft md:overflow-x-auto">
      <table className="block w-full text-sm md:table">
        <thead className="hidden bg-muted text-left text-muted-foreground md:table-header-group">
          <tr>
            {columns.map((h) => (
              <th key={h} className="px-4 py-3 font-semibold">
                {t(h)}
              </th>
            ))}
            <td />
          </tr>
        </thead>
        <tbody className="block space-y-3 md:table-row-group md:divide-y">
          {loading && <MessageRow>{t("loading")}</MessageRow>}
          {error && (
            <MessageRow>
              {t("couldNotLoad", { what: t("what_narratives") })} {error.message}
            </MessageRow>
          )}
          {!loading && !error && !rows.length && <MessageRow>{t("noMatches")}</MessageRow>}
          {rows.map((r) => (
            <tr key={r.narrative_id} className="card-soft block p-4 md:table-row">
              <Cell>
                <span className="font-mono font-semibold whitespace-nowrap">
                  {pseudonym(r.narrative_id)}
                </span>
                <span className="ml-3 text-muted-foreground md:ml-0 md:block">
                  {kenyanDay(r.date_collected)}
                </span>
              </Cell>
              <td className="block max-w-md py-1.5 md:table-cell md:px-4 md:py-3 md:align-top">
                <StoryText text={r.narrative} code={pseudonym(r.narrative_id)} />
              </td>
              <Cell name={t("language")}>{optionLabel(t, r.language)}</Cell>
              <Cell name={t("subCounty")}>{r.sub_county}</Cell>
              <Cell name={t("groundTruth")}>{optionLabel(t, r.review_label ?? r.label)}</Cell>
              {showAnalysis && (
                <>
                  <Cell name={t("reviewStatus")}>{t(`state_${r.review_status ?? "waiting"}`)}</Cell>
                  <Cell name={t("prediction")}>
                    <CatBadge c={toCategory(r.prediction_label)} />
                  </Cell>
                </>
              )}
              <Cell>
                <button
                  onClick={() => onInspect(r)}
                  className="min-h-12 w-full rounded-full border bg-card px-4 text-sm md:w-auto"
                >
                  {t("inspect")}
                  <span className="sr-only"> {pseudonym(r.narrative_id)}</span>
                </button>
              </Cell>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
});
