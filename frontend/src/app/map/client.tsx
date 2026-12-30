"use client";

import { MapPin } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { PageHead } from "@/components/PageHead";
import { QueryNotice } from "@/components/QueryNotice";
import { useStats } from "@/hooks/use-queries";
import { useT } from "@/lib/i18n";
import { SUB_COUNTIES } from "@/lib/kingabinti";
import type { SubCountySignals } from "@/shared/types";
import { PlaceFacts } from "./place-facts";
import { SignalMap } from "./signal-map";

const COUNTIES = ["Narok", "Kajiado"];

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
          return s?.total ? (
            <li key={name} className="card-soft p-5 sm:p-6">
              <PlaceFacts name={name} signals={s} />
            </li>
          ) : null;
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
  const query = useStats({ live: true });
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
            <SignalMap signals={query.data.signals_by_sub_county} />
          )}
          {COUNTIES.map((county) => (
            <section key={county}>
              <h2 className="type-section mb-4">{t("countyName", { name: county })}</h2>
              <Places county={county} signals={query.data.signals_by_sub_county} />
            </section>
          ))}
          <p className="type-meta">
            {t("countedAt", { time })} {t("mapRefresh")}
          </p>
        </div>
      )}
    </>
  );
}
