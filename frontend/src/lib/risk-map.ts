import { SUB_COUNTIES, type SubCounty } from "@/lib/kingabinti";
import { isOpposingStance, toCategory } from "@/shared/domain";
import type { NarrativeRecord } from "@/shared/types";

export type MapMetric = "risk" | "fgm" | "cm" | "adv";

export interface CountyData extends SubCounty {
  fgm: number;
  cm: number;
  advocacy: number;
  total: number;
}

/** Counts per sub-county, taken only from the given narratives. */
export function buildCountyData(narratives: NarrativeRecord[]): CountyData[] {
  const data = SUB_COUNTIES.map((s) => ({ ...s, fgm: 0, cm: 0, advocacy: 0, total: 0 }));
  const byName = new Map<string, CountyData>(data.map((c) => [c.name, c]));
  for (const r of narratives) {
    const c = byName.get(r.sub_county);
    if (!c) continue;
    c.total++;
    const category = toCategory(r.prediction_label);
    if (category === "fgm") c.fgm++;
    if (category === "child_marriage") c.cm++;
    if (isOpposingStance(r.discourse_stance)) c.advocacy++;
  }
  return data;
}

const SCORE: Record<MapMetric, (x: CountyData) => number> = {
  risk: (x) => (x.fgm + x.cm) / 16,
  fgm: (x) => x.fgm / 16,
  cm: (x) => x.cm / 10,
  adv: (x) => x.advocacy / 4,
};

/** Level 1–4 of a sub-county for the chosen map metric, or 0 when it has no narratives. */
export function riskLevel(x: CountyData, metric: MapMetric): number {
  return x.total && Math.min(4, Math.max(1, Math.ceil(SCORE[metric](x))));
}
