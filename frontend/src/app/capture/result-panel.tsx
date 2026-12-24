import { memo, useState } from "react";
import { optionLabel, useT, type Key } from "@/lib/i18n";
import type { Analysis } from "@/lib/kingabinti";
import { toPercent, type Category } from "@/shared/domain";

export interface CaptureResult {
  a: Analysis;
  id: string;
  text: string;
  notes: string;
}

const VIEWS = [
  ["overview", "viewOverview"],
  ["xai", "viewExplain"],
] as const;

const STANCE: Record<Analysis["stance"], Key> = {
  opposition: "stance_opposition",
  "needs review": "stance_review",
  descriptive: "stance_descriptive",
};

function markerTone(cat: Category) {
  if (cat === "fgm") return "bg-risk-4 text-primary-foreground";
  if (cat === "child_marriage") return "bg-risk-3 text-primary-foreground";
  return "bg-risk-2";
}

function Highlight({ text, a }: { text: string; a: Analysis }) {
  const parts: React.ReactNode[] = [];
  let pos = 0;
  a.markers.forEach((m, i) => {
    if (m.index < pos) return;
    parts.push(text.slice(pos, m.index));
    parts.push(
      <span key={i} className={`group relative rounded px-1 ${markerTone(m.cat)}`}>
        {text.slice(m.index, m.index + m.term.length)}
        <span className="pointer-events-none absolute bottom-full left-0 z-10 mb-1 hidden whitespace-nowrap rounded-lg bg-ink px-2 py-1 text-xs text-ink-foreground group-hover:block">
          “{m.en}” · w {m.weight.toFixed(2)}
        </span>
      </span>,
    );
    pos = m.index + m.term.length;
  });
  parts.push(text.slice(pos));
  return <p className="text-lg leading-loose">{parts}</p>;
}

function Overview({ result, groundTruth }: { result: CaptureResult; groundTruth: string }) {
  const { t } = useT();
  const { a, id, notes } = result;
  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs uppercase tracking-widest text-muted-foreground">
            {t("predictedPattern")}
          </p>
          <p className="mt-1 font-display text-3xl">{t(`cat_${a.category}`)}</p>
          <p className="text-sm text-muted-foreground">
            {t("stance")}: <b className="text-foreground">{t(STANCE[a.stance])}</b>
          </p>
          <p className="text-sm text-muted-foreground">
            {t("groundTruth")}: <b>{optionLabel(t, groundTruth)}</b>
          </p>
        </div>
        <div className="text-right">
          <p className="font-display text-4xl text-primary">{toPercent(a.confidence)}%</p>
          <p className="text-xs text-muted-foreground">{t("confidence")}</p>
        </div>
      </div>
      <div>
        <p className="mb-2 text-sm font-medium">{t("scoreBreakdown")}</p>
        <div className="space-y-2">
          {(Object.keys(a.scores) as Category[]).map((c) => (
            <div key={c} className="flex items-center gap-3 text-sm">
              <span className="w-32">{t(`cat_${c}`)}</span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                <div className="h-full bg-primary" style={{ width: `${a.scores[c] * 100}%` }} />
              </div>
              <span className="w-10 text-right text-muted-foreground">
                {toPercent(a.scores[c])}
              </span>
            </div>
          ))}
        </div>
      </div>
      <div className="rounded-xl border border-success/40 bg-success/10 p-4 text-sm">
        <p className="font-semibold">{t("consentNotes")}</p>
        <p className="mt-1 text-muted-foreground">{notes || t("consentRecorded", { id })}</p>
      </div>
    </div>
  );
}

function Explanation({ result }: { result: CaptureResult }) {
  const { t } = useT();
  const { a, text } = result;
  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-muted p-4">
        <Highlight text={text} a={a} />
      </div>
      <p className="text-sm font-medium">{t("markersFound")}</p>
      {a.markers.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {a.markers.map((m, i) => (
            <span
              key={i}
              className={`rounded-full border px-3 py-1 text-xs ${m.lang === "maa" ? "border-accent text-accent" : "border-primary text-primary"}`}
            >
              <b>{m.term}</b> · {m.en} · w {m.weight.toFixed(2)}
            </span>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{t("noMarkers")}</p>
      )}
    </div>
  );
}

/** Memoised so typing in the capture form does not re-render the analysis. */
export const ResultPanel = memo(function ResultPanel({
  result,
  groundTruth,
}: {
  result: CaptureResult;
  groundTruth: string;
}) {
  const { t } = useT();
  const [view, setView] = useState<(typeof VIEWS)[number][0]>("overview");
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex gap-2">
          {VIEWS.map(([key, label]) => (
            <button
              key={key}
              onClick={() => setView(key)}
              className={`rounded-full px-4 py-1.5 text-sm ${view === key ? "bg-ink text-ink-foreground" : "border"}`}
            >
              {t(label)}
            </button>
          ))}
        </div>
        <p className="font-mono text-xs text-muted-foreground">{result.id}</p>
      </div>
      {view === "overview" ? (
        <Overview result={result} groundTruth={groundTruth} />
      ) : (
        <Explanation result={result} />
      )}
    </div>
  );
});
