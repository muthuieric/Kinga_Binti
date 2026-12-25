"use client";

import Link from "next/link";
import { CatBadge } from "@/components/CatBadge";
import { StoryText } from "@/components/StoryText";
import { PageHead } from "@/components/PageHead";
import { QueryNotice } from "@/components/QueryNotice";
import { useLatestNarratives, useStats, useValidationReport } from "@/hooks/use-queries";
import { useCan } from "@/lib/auth";
import { optionLabel, useT } from "@/lib/i18n";
import { SMALL_SAMPLE, kenyanDay, pseudonym, toCategory } from "@/shared/domain";

function StatCard({ label, value, sub }: { label: string; value: string | number; sub: string }) {
  return (
    <div className="card-soft p-5">
      <p>{label}</p>
      <p className="mt-2 font-display text-4xl">{value}</p>
      <p className="mt-1 text-sm text-muted-foreground">{sub}</p>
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
      <QueryNotice query={stats} what={t("what_statistics")} />
      {mayReadReports && <QueryNotice query={report} what={t("what_accuracy")} />}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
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
    <div className="card-soft p-6 lg:col-span-2">
      <h2 className="text-2xl">{t("map")}</h2>
      {places.length ? (
        <ul className="mt-3 divide-y">
          {places.map(([name, s]) => (
            <li key={name} className="py-3">
              <p className="flex justify-between gap-3">
                <span className="font-medium">{name}</span>
                <span className="text-muted-foreground">{t("nStories", { n: s.total })}</span>
              </p>
              <p className="text-sm text-muted-foreground">
                {s.enough
                  ? `${t("sigHarm")}: ${s.harm} · ${t("sigAdvocacy")}: ${s.advocacy}`
                  : t("sigFew")}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-muted-foreground">{t("noNarratives")}</p>
      )}
      <Link href="/map" className="mt-3 inline-flex min-h-12 items-center text-primary underline">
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
            className={`card-soft min-w-0 p-4 sm:p-6 ${maySeeAnalysis ? "lg:col-span-3" : "lg:col-span-5"}`}
          >
            <PageHead
              level={2}
              eyebrow={t("latest")}
              title={t("recentNarratives")}
              right={
                <Link
                  href="/explorer"
                  className="inline-flex min-h-12 items-center text-primary underline"
                >
                  {t("seeAll")}
                </Link>
              }
            />
            {rows.length ? (
              <ul className="-mt-4 divide-y">
                {rows.map((n) => (
                  <li key={n.narrative_id} className="py-3.5">
                    <p className="mb-2 text-sm text-muted-foreground">
                      {n.sub_county} · {optionLabel(t, n.language)} · {pseudonym(n.narrative_id)} ·{" "}
                      {kenyanDay(n.date_collected)}
                    </p>
                    <StoryText text={n.narrative} code={pseudonym(n.narrative_id)} />
                    {maySeeAnalysis && (
                      <p className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                        {t("prediction")}: <CatBadge c={toCategory(n.prediction_label)} />
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">{t("noNarratives")}</p>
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
