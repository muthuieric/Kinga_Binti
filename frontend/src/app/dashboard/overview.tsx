"use client";

import Link from "next/link";
import { useMemo } from "react";
import { CatBadge } from "@/components/CatBadge";
import { StoryText } from "@/components/StoryText";
import { PageHead } from "@/components/PageHead";
import { QueryNotice } from "@/components/QueryNotice";
import { useLatestNarratives, useStats, useValidationReport } from "@/hooks/use-queries";
import { useCan } from "@/lib/auth";
import { useT } from "@/lib/i18n";
import { buildCountyData } from "@/lib/risk-map";
import {
  BACKEND_LABEL,
  MACRO_F1_TARGET,
  languageCode,
  pseudonym,
  toCategory,
  toPercent,
} from "@/shared/domain";

function StatCard({ label, value, sub }: { label: string; value: string | number; sub: string }) {
  return (
    <div className="card-soft p-5">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-2 font-display text-4xl">{value}</p>
      <p className="mt-1 text-xs text-primary">{sub}</p>
    </div>
  );
}

function Stats() {
  const { t } = useT();
  const stats = useStats();
  const mayReadReports = useCan("readReports");
  const maySeeAnalysis = useCan("seeAnalysis");
  const report = useValidationReport(mayReadReports);
  const total = stats.data?.total_narratives ?? 0;
  const signal = (label: string) => {
    const count = stats.data?.by_category[label] ?? 0;
    return {
      value: count,
      sub: total ? t("pctOfNarratives", { n: toPercent(count / total) }) : "—",
    };
  };
  const evaluated = report.data?.total_evaluated ?? 0;

  return (
    <div className="mb-10 space-y-4">
      <QueryNotice query={stats} what={t("what_statistics")} />
      {mayReadReports && <QueryNotice query={report} what={t("what_accuracy")} />}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.data && (
          <>
            <StatCard
              label={t("narrativesStored")}
              value={total}
              sub={t("nSubCounties", { n: Object.keys(stats.data.by_sub_county).length })}
            />
            {maySeeAnalysis && (
              <>
                <StatCard label={t("fgmSignals")} {...signal(BACKEND_LABEL.fgm)} />
                <StatCard
                  label={t("childMarriageSignals")}
                  {...signal(BACKEND_LABEL.child_marriage)}
                />
              </>
            )}
          </>
        )}
        {report.data && (
          <StatCard
            label="Macro F1"
            value={evaluated ? report.data.macro_f1.toFixed(2) : "—"}
            sub={
              evaluated ? t("f1Target", { target: MACRO_F1_TARGET, n: evaluated }) : t("noVerified")
            }
          />
        )}
      </div>
    </div>
  );
}

function Activity() {
  const { t } = useT();
  const maySeeAnalysis = useCan("seeAnalysis");
  const narratives = useLatestNarratives(5);
  const rows = narratives.data;
  const signals = useStats().data?.signals_by_sub_county;
  const hotspots = useMemo(
    () =>
      buildCountyData(signals ?? {})
        .filter((c) => c.fgm + c.cm > 0)
        .sort((a, b) => b.fgm + b.cm - (a.fgm + a.cm))
        .slice(0, 5),
    [signals],
  );
  const max = hotspots[0] ? hotspots[0].fgm + hotspots[0].cm : 1;

  return (
    <div className="space-y-4">
      <QueryNotice query={narratives} what={t("what_narratives")} />
      {rows && (
        <div className="grid gap-6 lg:grid-cols-5">
          <div className={`card-soft p-6 ${maySeeAnalysis ? "lg:col-span-3" : "lg:col-span-5"}`}>
            <PageHead
              eyebrow={t("latest")}
              title={t("recentNarratives")}
              right={
                <Link href="/explorer" className="text-sm text-primary">
                  {t("seeAll")} →
                </Link>
              }
            />
            {rows.length ? (
              <ul className="-mt-4 divide-y">
                {rows.map((n) => (
                  <li key={n.narrative_id} className="flex items-start gap-4 py-3.5">
                    <span className="mt-0.5 rounded-md bg-muted px-2 py-0.5 text-[11px] font-bold uppercase">
                      {languageCode(n.language)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="mb-2 text-sm text-muted-foreground">
                        {n.sub_county} · {pseudonym(n.narrative_id)} ·{" "}
                        {n.date_collected.slice(0, 10)}
                      </p>
                      <StoryText text={n.narrative} code={pseudonym(n.narrative_id)} />
                    </div>
                    {maySeeAnalysis && <CatBadge c={toCategory(n.prediction_label)} />}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">{t("noNarratives")}</p>
            )}
          </div>
          {maySeeAnalysis && (
            <div className="card-soft p-6 lg:col-span-2">
              <PageHead eyebrow={t("hotspots")} title={t("highestSignal")} />
              {hotspots.length ? (
                <div className="-mt-4 space-y-4">
                  {hotspots.map((s) => (
                    <div key={s.id}>
                      <div className="mb-1 flex justify-between text-sm">
                        <span>{s.name}</span>
                        <span className="text-muted-foreground">{s.fgm + s.cm}</span>
                      </div>
                      <div className="flex h-2.5 overflow-hidden rounded-full bg-muted">
                        <div className="bg-risk-4" style={{ width: `${(s.fgm / max) * 100}%` }} />
                        <div className="bg-risk-2" style={{ width: `${(s.cm / max) * 100}%` }} />
                      </div>
                    </div>
                  ))}
                  <p className="flex gap-4 pt-1 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1.5">
                      <i className="h-2 w-2 rounded-full bg-risk-4" /> {t("cat_fgm")}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <i className="h-2 w-2 rounded-full bg-risk-2" /> {t("cat_child_marriage")}
                    </span>
                  </p>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">{t("noSignals")}</p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** The live part of the dashboard: headline figures, latest narratives and hotspots. */
export function Overview() {
  return (
    <>
      <Stats />
      <Activity />
    </>
  );
}
