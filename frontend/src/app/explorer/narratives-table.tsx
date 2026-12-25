import { SearchX } from "lucide-react";
import { memo } from "react";
import { EmptyState } from "@/components/EmptyState";
import { Guess } from "@/components/Guess";
import { Notice } from "@/components/Notice";
import { StoryText } from "@/components/StoryText";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/lib/auth";
import { optionLabel, useT, type Key } from "@/lib/i18n";
import { recordedLabelShown } from "@/shared/auth";
import { kenyanDay, pseudonym } from "@/shared/domain";
import { explain } from "@/shared/errors";
import type { NarrativeRecord } from "@/shared/types";

const COLUMNS: Key[] = ["record", "narrative", "language", "subCounty", "groundTruth"];
const ANALYSIS_COLUMNS: Key[] = ["reviewStatus", "prediction"];

function MessageRow({ children }: { children: React.ReactNode }) {
  return (
    <tr className="block md:table-row">
      <td
        colSpan={COLUMNS.length + ANALYSIS_COLUMNS.length + 1}
        className="card-soft block md:table-cell md:border-0 md:bg-transparent md:shadow-none"
      >
        {children}
      </td>
    </tr>
  );
}

/** On a phone, each cell is a line of a card and says what it is. */
function Cell({ name, children }: { name?: string; children: React.ReactNode }) {
  return (
    <td
      className={`py-1.5 md:table-cell md:px-3 md:py-4 md:align-middle md:first:pl-6 md:last:pr-6 ${name ? "flex items-baseline justify-between gap-4 text-right md:text-left" : "block"}`}
    >
      {name && <span className="type-meta shrink-0 text-left md:hidden">{name}:</span>}
      {name ? <span className="min-w-0 break-words">{children}</span> : children}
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
  const role = useAuth().user?.role;
  const columns = [...COLUMNS, ...(showAnalysis ? ANALYSIS_COLUMNS : [])];
  return (
    <div className="md:card-soft md:overflow-x-auto">
      <table className="block w-full text-sm md:table">
        <thead className="type-meta hidden border-b text-left md:table-header-group">
          <tr>
            {columns.map((h) => (
              <th key={h} className="px-3 py-3.5 font-semibold first:pl-6">
                {t(h)}
              </th>
            ))}
            <td />
          </tr>
        </thead>
        <tbody className="block space-y-4 md:table-row-group md:divide-y">
          {loading && (
            <MessageRow>
              <div role="status" className="space-y-4 p-6">
                <span className="sr-only">{t("loading")}</span>
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-10" />
                ))}
              </div>
            </MessageRow>
          )}
          {error && (
            <MessageRow>
              <div className="p-4">
                <Notice tone="error" role="alert">
                  <b>{t("couldNotLoad", { what: t("what_narratives") })}</b> {explain(t, error)}
                </Notice>
              </div>
            </MessageRow>
          )}
          {!loading && !error && !rows.length && (
            <MessageRow>
              <EmptyState icon={SearchX}>{t("noMatches")}</EmptyState>
            </MessageRow>
          )}
          {rows.map((r) => (
            <tr
              key={r.narrative_id}
              className="card-soft block divide-y p-4 md:table-row md:divide-y-0 md:rounded-none md:border-x-0 md:bg-transparent md:shadow-none md:transition-colors md:hover:bg-muted/40"
            >
              <Cell>
                <span className="font-mono font-semibold whitespace-nowrap">
                  {pseudonym(r.narrative_id)}
                </span>
                <span className="type-meta float-right md:float-none md:block">
                  {kenyanDay(r.date_collected)}
                </span>
              </Cell>
              <td className="block max-w-md py-3 md:table-cell md:px-3 md:py-4 md:align-middle">
                <StoryText text={r.narrative} code={pseudonym(r.narrative_id)} />
              </td>
              <Cell name={t("language")}>{optionLabel(t, r.language)}</Cell>
              <Cell name={t("subCounty")}>{r.sub_county}</Cell>
              <Cell name={t("groundTruth")}>
                {recordedLabelShown(role, r.review_status) ? (
                  optionLabel(t, r.review_label ?? r.label ?? "—")
                ) : (
                  <span className="text-muted-foreground">{t("guessAfterReview")}</span>
                )}
              </Cell>
              {showAnalysis && (
                <>
                  <Cell name={t("reviewStatus")}>{t(`state_${r.review_status ?? "waiting"}`)}</Cell>
                  <Cell name={t("prediction")}>
                    <Guess of={r} />
                  </Cell>
                </>
              )}
              <Cell>
                <button
                  onClick={() => onInspect(r)}
                  className="btn btn-secondary mt-1.5 w-full px-4 md:mt-0 md:w-auto"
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
