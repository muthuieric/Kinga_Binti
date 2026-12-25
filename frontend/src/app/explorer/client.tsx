"use client";

import { useState } from "react";
import { LoadMore } from "@/components/LoadMore";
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
  const stories = useNarratives({ ...filters, search });
  const { data: rows = NO_ROWS, isPending, error } = stories;

  return (
    <>
      <PageHead
        eyebrow={t("archive")}
        title={t("explorer")}
        desc={maySeeAnalysis ? t("explorerDesc") : t("explorerDescOwn")}
        right={
          mayExport && (
            <button type="button" onClick={() => setExporting(true)} className="btn btn-secondary">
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
      <LoadMore query={stories} />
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
