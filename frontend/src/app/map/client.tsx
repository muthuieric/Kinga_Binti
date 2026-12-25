"use client";

import { PageHead } from "@/components/PageHead";
import { QueryNotice } from "@/components/QueryNotice";
import { useStats } from "@/hooks/use-queries";
import { useT } from "@/lib/i18n";
import { SUB_COUNTIES } from "@/lib/kingabinti";
import { MIN_REVIEWED } from "@/shared/domain";
import type { SubCountySignals } from "@/shared/types";

const COUNTIES = ["Narok", "Kajiado"];

/** Plain numbers. There is no risk level: the stories cannot tell how common a practice is. */
function Place({ name, signals: s }: { name: string; signals: SubCountySignals | undefined }) {
  const { t } = useT();
  return (
    <li className="card-soft p-5">
      <h3 className="text-xl">{name}</h3>
      {s?.total ? (
        <>
          <p className="text-sm text-muted-foreground">{t("nStories", { n: s.total })}</p>
          <dl className="mt-3 divide-y">
            {(
              [
                ["sigHarm", s.harm],
                ["sigAdvocacy", s.advocacy],
                ["sigNeutral", s.neutral],
                ["sigNeedsReview", s.needs_review],
              ] as const
            ).map(([key, count]) => (
              <div key={key} className="py-2">
                <div className="flex items-baseline justify-between gap-3">
                  <dt>{t(key)}</dt>
                  <dd className="font-semibold tabular-nums">{count}</dd>
                </div>
                {key === "sigHarm" && count > 0 && (
                  <dd className="text-sm text-muted-foreground">
                    {t("cat_fgm")}: {s.harm_fgm} · {t("cat_child_marriage")}:{" "}
                    {s.harm_child_marriage}
                  </dd>
                )}
              </div>
            ))}
          </dl>
          {!s.enough && (
            <p className="mt-3 rounded-xl bg-muted px-3 py-2 text-sm">
              <b>{t("sigFew")}.</b> {t("sigFewHint", { n: MIN_REVIEWED })}
            </p>
          )}
        </>
      ) : (
        <p className="mt-1 text-sm text-muted-foreground">{t("sigNone")}</p>
      )}
    </li>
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
      <QueryNotice query={query} what={t("what_statistics")} />
      {query.data && (
        <div className="mt-4 space-y-8">
          {!query.data.total_narratives && (
            <p role="status" className="card-soft p-5">
              {t("noNarratives")}
            </p>
          )}
          {COUNTIES.map((county) => (
            <section key={county}>
              <h2 className="mb-3 text-2xl">{t("countyName", { name: county })}</h2>
              <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {SUB_COUNTIES.filter((s) => s.county === county).map((s) => (
                  <Place
                    key={s.id}
                    name={s.name}
                    signals={query.data.signals_by_sub_county[s.name]}
                  />
                ))}
              </ul>
            </section>
          ))}
          <p className="text-sm text-muted-foreground">{t("countedAt", { time })}</p>
        </div>
      )}
    </>
  );
}
