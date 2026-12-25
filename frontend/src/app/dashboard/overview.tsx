"use client";

import { MapPin } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/EmptyState";
import { Guess } from "@/components/Guess";
import { StoryText } from "@/components/StoryText";
import { QueryNotice } from "@/components/QueryNotice";
import { useLatestNarratives, useStats, useValidationReport } from "@/hooks/use-queries";
import { useCan } from "@/lib/auth";
import { optionLabel, useT } from "@/lib/i18n";
import { SMALL_SAMPLE, kenyanDay, pseudonym } from "@/shared/domain";

/** The figures of a row stand on one line, however long the labels are. */
function StatCard({ label, value, sub }: { label: string; value: string | number; sub: string }) {
  return (
    <div className="card-soft flex flex-col p-4 last:odd:col-span-2 sm:p-5 lg:last:odd:col-span-1">
      <p className="mb-3 leading-snug font-semibold">{label}</p>
      <p className="type-figure mt-auto">{value}</p>
      <p className="type-meta mt-1.5 lg:min-h-[3em]">{sub}</p>
    </div>
  );
}

function Stats() {
  const { t } = useT();
  const stats = useStats();
  const mayReadReports = useCan("readReports");
  const report = useValidationReport(mayReadReports);
  const places = Object.values(stats.data?.signals_by_sub_county ?? {});
  const sum = (key: "harm" | "advocacy") => places.reduce((total, p) => total + p[key], 0);
  const compared = report.data?.total_evaluated ?? 0;

  return (
    <div className="mb-10 space-y-4">
      <QueryNotice query={stats} what={t("what_statistics")} shape="cards" />
      {mayReadReports && !report.isPending && (
        <QueryNotice query={report} what={t("what_accuracy")} />
      )}
      <div className="grid grid-cols-2 gap-3 empty:hidden sm:gap-4 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none">
        {stats.data && (
          <>
            <StatCard
              label={t("narrativesStored")}
              value={stats.data.total_narratives}
              sub={t("nSubCounties", { n: Object.keys(stats.data.by_sub_county).length })}
            />
            {mayReadReports && (
              <>
                <StatCard
                  label={t("waitingCard")}
                  value={stats.data.by_review.waiting ?? 0}
                  sub={t("waitingSub")}
                />
                <StatCard label={t("sigHarm")} value={sum("harm")} sub={t("reviewedOnly")} />
                <StatCard
                  label={t("sigAdvocacy")}
                  value={sum("advocacy")}
                  sub={t("reviewedOnly")}
                />
              </>
            )}
          </>
        )}
        {report.data && (
          <StatCard
            label={t("accCard")}
            value={
              compared
                ? t("accCardValue", {
                    k: Math.round(report.data.accuracy * compared),
                    n: compared,
                  })
                : "—"
            }
            sub={t(compared < SMALL_SAMPLE ? "accCardSmall" : "accCardOk")}
          />
        )}
      </div>
    </div>
  );
}

/** The sub-counties with the most stories. Plain counts: a long list is not a dangerous place. */
function Places() {
  const { t } = useT();
  const places = Object.entries(useStats().data?.signals_by_sub_county ?? {})
    .sort(([, a], [, b]) => b.total - a.total)
    .slice(0, 5);
  return (
    <div className="card-soft h-fit p-5 sm:p-6 lg:col-span-2">
      <h2 className="type-section flex min-h-12 items-center">{t("map")}</h2>
      {places.length ? (
        <ul className="mt-3 divide-y">
          {places.map(([name, s]) => (
            <li key={name} className="py-3.5">
              <p className="flex justify-between gap-3">
                <span className="font-medium">{name}</span>
                <span className="type-meta tabular-nums">{t("nStories", { n: s.total })}</span>
              </p>
              <p className="type-meta mt-0.5">
                {s.enough
                  ? `${t("sigHarm")}: ${s.harm} · ${t("sigAdvocacy")}: ${s.advocacy}`
                  : t("sigFew")}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={MapPin}>{t("noNarratives")}</EmptyState>
      )}
      <Link
        href="/map"
        className="mt-2 inline-flex min-h-12 items-center font-semibold text-primary underline underline-offset-4"
      >
        {t("seeAll")}
      </Link>
    </div>
  );
}

function Activity() {
  const { t } = useT();
  const maySeeAnalysis = useCan("seeAnalysis");
  const narratives = useLatestNarratives(5);
  const rows = narratives.data;

  return (
    <div className="space-y-4">
      <QueryNotice query={narratives} what={t("what_narratives")} />
      {rows && (
        <div className="grid gap-6 lg:grid-cols-5">
          <div
            className={`card-soft min-w-0 p-5 sm:p-6 ${maySeeAnalysis ? "lg:col-span-3" : "lg:col-span-5"}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-x-4">
              <h2 className="type-section">{t("recentNarratives")}</h2>
              <Link
                href="/explorer"
                className="inline-flex min-h-12 items-center font-semibold text-primary underline underline-offset-4"
              >
                {t("seeAll")}
              </Link>
            </div>
            {rows.length ? (
              <ul className="mt-1 divide-y">
                {rows.map((n) => (
                  <li key={n.narrative_id} className="space-y-3 py-4 last:pb-0">
                    <div>
                      <p className="font-medium">
                        {n.sub_county} · {optionLabel(t, n.language)}
                      </p>
                      <p className="type-meta">
                        <span className="whitespace-nowrap">{pseudonym(n.narrative_id)}</span> ·{" "}
                        <span className="whitespace-nowrap">{kenyanDay(n.date_collected)}</span>
                      </p>
                    </div>
                    <StoryText text={n.narrative} code={pseudonym(n.narrative_id)} />
                    {maySeeAnalysis && (
                      <p className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="text-muted-foreground">{t("prediction")}:</span>
                        <Guess of={n} />
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState>{t("noNarratives")}</EmptyState>
            )}
          </div>
          {maySeeAnalysis && <Places />}
        </div>
      )}
    </div>
  );
}

/** The live part of the dashboard: headline figures, latest stories and places. */
export function Overview() {
  return (
    <>
      <Stats />
      <Activity />
    </>
  );
}
