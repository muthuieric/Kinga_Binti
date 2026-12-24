import { SUB_COUNTIES, type SubCounty } from "@/lib/kingabinti";
import type { SubCountySignals } from "@/shared/types";

export type MapMetric = "risk" | "fgm" | "cm" | "adv";

export interface CountyData extends SubCounty {
  fgm: number;
  cm: number;
  advocacy: number;
  total: number;
}

/** Every sub-county with the server's counts, or zeros where nothing was recorded. */
export function buildCountyData(signals: Record<string, SubCountySignals>): CountyData[] {
  return SUB_COUNTIES.map((s) => {
    const { total = 0, fgm = 0, child_marriage: cm = 0, advocacy = 0 } = signals[s.name] ?? {};
    return { ...s, total, fgm, cm, advocacy };
  });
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
