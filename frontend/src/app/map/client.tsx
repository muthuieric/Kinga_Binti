"use client";

import { useMemo, useState } from "react";
import { PageHead } from "@/components/PageHead";
import { QueryNotice } from "@/components/QueryNotice";
import { useStats } from "@/hooks/use-queries";
import { buildCountyData, riskLevel, type MapMetric } from "@/lib/risk-map";

const TONE = [
  "bg-muted",
  "bg-risk-1",
  "bg-risk-2",
  "bg-risk-3 text-primary-foreground",
  "bg-risk-4 text-primary-foreground",
];
const LEVEL = ["No data", "Low", "Moderate", "High", "Critical"];

const MAP_METRICS: [MapMetric, string][] = [
  ["risk", "Risk index"],
  ["fgm", "FGM"],
  ["cm", "Child marriage"],
  ["adv", "Advocacy"],
];

const COUNTIES = ["Narok", "Kajiado"];

export default function MapClient() {
  const [metric, setMetric] = useState<MapMetric>("risk");
  const [sel, setSel] = useState("narok-west");
  const query = useStats();
  const signals = query.data?.signals_by_sub_county;
  const data = useMemo(() => buildCountyData(signals ?? {}), [signals]);
  const s = data.find((x) => x.id === sel) ?? data[0]!;
  const selectedRisk = riskLevel(s, "risk");
  const tiles: [string, number][] = [
    ["FGM signals", s.fgm],
    ["Child marriage", s.cm],
    ["Advocacy / resistance", s.advocacy],
    ["Total narratives", s.total],
  ];

  return (
    <>
      <PageHead
        eyebrow="GIS analytics"
        title="Spatial risk map"
        right={
          <div className="flex rounded-full border p-1 text-sm">
            {MAP_METRICS.map(([k, l]) => (
              <button
                key={k}
                onClick={() => setMetric(k)}
                className={`rounded-full px-4 py-1.5 ${metric === k ? "bg-ink text-ink-foreground" : "text-muted-foreground"}`}
              >
                {l}
              </button>
            ))}
          </div>
        }
      />
      <QueryNotice query={query} what="narratives" />
      {signals && (
        <div className="mt-4 grid gap-6 lg:grid-cols-3">
          <div className="card-soft space-y-8 p-6 lg:col-span-2">
            {COUNTIES.map((county) => (
              <div key={county}>
                <p className="mb-3 font-display text-xl">{county} County</p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {data
                    .filter((x) => x.county === county)
                    .map((x) => {
                      const level = riskLevel(x, metric);
                      return (
                        <button
                          key={x.id}
                          onClick={() => setSel(x.id)}
                          className={`h-28 rounded-2xl p-4 text-left transition hover:-translate-y-0.5 ${TONE[level]} ${sel === x.id ? "ring-4 ring-ink" : ""}`}
                        >
                          <p className="font-semibold">{x.name}</p>
                          <p className="text-xs opacity-80">{LEVEL[level]}</p>
                        </button>
                      );
                    })}
                </div>
              </div>
            ))}
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              Low{" "}
              {[1, 2, 3, 4].map((i) => (
                <span key={i} className={`h-3 w-8 rounded ${TONE[i]}`} />
              ))}{" "}
              Critical
            </div>
          </div>
          <div className="card-soft h-fit p-6">
            <p className="text-xs uppercase tracking-widest text-muted-foreground">
              {s.county} County
            </p>
            <p className="mt-1 font-display text-3xl">{s.name}</p>
            <span
              className={`mt-3 inline-block rounded-full px-3 py-1 text-xs font-semibold ${TONE[selectedRisk]}`}
            >
              {selectedRisk ? `${LEVEL[selectedRisk]} risk` : "No narratives yet"}
            </span>
            <dl className="mt-6 grid grid-cols-2 gap-4">
              {tiles.map(([label, value]) => (
                <div key={label} className="rounded-xl bg-muted p-4">
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="font-display text-3xl">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-sm font-semibold">
              {selectedRisk
                ? `Risk score: ${selectedRisk * 25}/100 · ${LEVEL[selectedRisk]}`
                : "Risk is not rated until narratives are recorded here."}
            </p>
            <p className="mt-5 text-sm text-muted-foreground">
              Counts are classifier signals from consented narratives. Treat as prompts for field
              follow-up, not confirmed cases.
            </p>
          </div>
        </div>
      )}
    </>
  );
}
