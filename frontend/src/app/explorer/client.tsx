"use client";

import { useState } from "react";
import { PageHead } from "@/components/PageHead";
import { useNarratives } from "@/hooks/use-queries";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useCan } from "@/lib/auth";
import { useT } from "@/lib/i18n";
import type { NarrativeRecord } from "@/shared/types";
import { ExportDialog } from "./export-dialog";
import { Filters, type StoryFilters } from "./filters";
import { NarrativesTable } from "./narratives-table";
import { RecordDialog } from "./record-dialog";

const NO_ROWS: NarrativeRecord[] = [];

export default function StoriesClient() {
  const { t } = useT();
  const [filters, setFilters] = useState<StoryFilters>({});
  const [inspect, setInspect] = useState<NarrativeRecord | null>(null);
  const [exporting, setExporting] = useState(false);
  const mayExport = useCan("exportNarratives");
  const maySeeAnalysis = useCan("seeAnalysis");
  const search = useDebouncedValue(filters.search ?? "", 300);
  const {
    data: rows = NO_ROWS,
    isPending,
    error,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  } = useNarratives({ ...filters, search });

  return (
    <>
      <PageHead
        eyebrow={t("archive")}
        title={t("explorer")}
        desc={maySeeAnalysis ? t("explorerDesc") : t("explorerDescOwn")}
        right={
          mayExport && (
            <button
              type="button"
              onClick={() => setExporting(true)}
              className="min-h-12 rounded-full border bg-card px-5 text-sm font-medium"
            >
              {t("download")}
            </button>
          )
        }
      />
      <Filters value={filters} onChange={setFilters} />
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
            className="min-h-12 rounded-full border bg-card px-6 text-sm disabled:opacity-50"
          >
            {isFetchingNextPage ? t("loading") : t("loadMore")}
          </button>
        </div>
      )}
      {exporting && <ExportDialog filters={filters} onClose={() => setExporting(false)} />}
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
