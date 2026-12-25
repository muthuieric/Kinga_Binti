"use client";

import { MapPin } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { PageHead } from "@/components/PageHead";
import { QueryNotice } from "@/components/QueryNotice";
import { useStats } from "@/hooks/use-queries";
import { useT } from "@/lib/i18n";
import { SUB_COUNTIES } from "@/lib/kingabinti";
import { MIN_REVIEWED } from "@/shared/domain";
import type { SubCountySignals } from "@/shared/types";

const COUNTIES = ["Narok", "Kajiado"];

/** Plain numbers. There is no risk level: the stories cannot tell how common a practice is. */
function Place({ name, signals: s }: { name: string; signals: SubCountySignals }) {
  const { t } = useT();
  return (
    <li className="card-soft p-5 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="type-card">{name}</h3>
        <p className="type-meta tabular-nums">{t("nStories", { n: s.total })}</p>
      </div>
      <dl className="mt-3 divide-y">
        {(
          [
            ["sigHarm", s.harm],
            ["sigSupport", s.support],
            ["sigAdvocacy", s.advocacy],
            ["sigNeutral", s.neutral],
            ["sigNeedsReview", s.needs_review],
          ] as const
        ).map(([key, count]) => (
          <div key={key} className="py-2.5">
            <div className="flex items-baseline justify-between gap-3">
              <dt>{t(key)}</dt>
              <dd className="text-lg font-bold tabular-nums">{count}</dd>
            </div>
            {key === "sigHarm" && count > 0 && (
              <dd className="type-meta">
                {t("cat_fgm")}: {s.harm_fgm} · {t("cat_child_marriage")}: {s.harm_child_marriage}
              </dd>
            )}
          </div>
        ))}
      </dl>
      {!s.enough && (
        <p className="mt-3 rounded-xl bg-muted px-4 py-3 text-sm">
          <b>{t("sigFew")}.</b> {t("sigFewHint", { n: MIN_REVIEWED })}
        </p>
      )}
    </li>
  );
}

/** From how many reviewed stories on, and the shade. The text stays readable on the darkest one. */
const SHADES = [
  { from: 0, className: "bg-card" },
  { from: 1, className: "bg-ink/10" },
  { from: MIN_REVIEWED, className: "bg-ink/20" },
  { from: 20, className: "bg-ink/30" },
];
const shade = (reviewed: number) => SHADES.filter((s) => reviewed >= s.from).at(-1)!.className;

/** Shaded by how much was reviewed, never by what was found: that would look like a risk map. */
function HeatMap({ signals }: { signals: Record<string, SubCountySignals> }) {
  const { t } = useT();
  return (
    <section className="card-soft space-y-5 p-5 sm:p-6">
      <div>
        <h2 className="type-section">{t("heatTitle")}</h2>
        <p className="mt-1">{t("heatDesc")}</p>
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        {COUNTIES.map((county) => (
          <div key={county}>
            <h3 className="type-meta mb-2 font-semibold">{t("countyName", { name: county })}</h3>
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {SUB_COUNTIES.filter((s) => s.county === county).map(({ name }) => {
                const reviewed = signals[name]?.reviewed ?? 0;
                return (
                  <li key={name} className={`rounded-xl border p-3 ${shade(reviewed)}`}>
                    <p className="leading-snug font-semibold">{name}</p>
                    <p className="text-sm tabular-nums">{t("heatReviewed", { n: reviewed })}</p>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-2">
        {SHADES.map((s, i) => {
          const next = SHADES[i + 1]?.from;
          return (
            <li key={s.from} className="flex items-center gap-2 text-sm tabular-nums">
              <span aria-hidden className={`h-5 w-5 rounded border ${s.className}`} />
              {next === undefined
                ? `${s.from}+`
                : next - 1 > s.from
                  ? `${s.from}–${next - 1}`
                  : s.from}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Places without stories stand together below the others, so that they do not tear holes. */
function Places({
  county,
  signals,
}: {
  county: string;
  signals: Record<string, SubCountySignals>;
}) {
  const { t } = useT();
  const names = SUB_COUNTIES.filter((s) => s.county === county).map((s) => s.name);
  const empty = names.filter((name) => !signals[name]?.total);
  return (
    <div className="space-y-4">
      <ul className="grid gap-4 empty:hidden sm:grid-cols-2 lg:grid-cols-3">
        {names.map((name) => {
          const s = signals[name];
          return s?.total ? <Place key={name} name={name} signals={s} /> : null;
        })}
      </ul>
      {empty.length > 0 && (
        <ul className="grid gap-x-10 rounded-2xl border px-5 py-2 sm:grid-cols-2 sm:px-6 lg:grid-cols-3">
          {empty.map((name) => (
            <li key={name} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2.5">
              <h3 className="font-sans text-base font-semibold tracking-normal">{name}</h3>
              <p className="type-meta">{t("sigNone")}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function SignalsClient() {
  const { t, lang } = useT();
  const query = useStats();
  const time = new Date(query.dataUpdatedAt).toLocaleTimeString(lang === "en" ? "en-GB" : "sw-KE", {
    hour: "2-digit",
    minute: "2-digit",
  });
  return (
    <>
      <PageHead eyebrow="Narok · Kajiado" title={t("map")} desc={t("mapDesc")} />
      <QueryNotice query={query} what={t("what_statistics")} shape="cards" />
      {query.data && (
        <div className="space-y-10">
          {!query.data.total_narratives && (
            <div className="card-soft">
              <EmptyState icon={MapPin}>{t("noNarratives")}</EmptyState>
            </div>
          )}
          {query.data.total_narratives > 0 && (
            <HeatMap signals={query.data.signals_by_sub_county} />
          )}
          {COUNTIES.map((county) => (
            <section key={county}>
              <h2 className="type-section mb-4">{t("countyName", { name: county })}</h2>
              <Places county={county} signals={query.data.signals_by_sub_county} />
            </section>
          ))}
          <p className="type-meta">{t("countedAt", { time })}</p>
        </div>
      )}
    </>
  );
}
