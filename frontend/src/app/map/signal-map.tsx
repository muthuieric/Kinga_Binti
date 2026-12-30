"use client";

import { useState } from "react";
import { useT } from "@/lib/i18n";
import { SUB_COUNTIES } from "@/lib/kingabinti";
import { COUNTY_SHAPES, MAP_SIZE, SHAPES } from "@/lib/sub-county-shapes";
import { MIN_REVIEWED, type SubCountyName } from "@/shared/domain";
import type { SubCountySignals } from "@/shared/types";
import { PlaceFacts } from "./place-facts";

/** From how many reviewed stories on, and the shade. The text stays readable on the darkest one. */
const SHADES = [
  { from: 0, fill: "fill-card", swatch: "bg-card" },
  { from: 1, fill: "fill-primary/15", swatch: "bg-primary/15" },
  { from: MIN_REVIEWED, fill: "fill-primary/35", swatch: "bg-primary/35" },
  { from: 20, fill: "fill-primary/60", swatch: "bg-primary/60" },
];
const shade = (reviewed: number) => SHADES.filter((s) => reviewed >= s.from).at(-1)!.fill;

const COUNTIES = Object.keys(COUNTY_SHAPES);
const MARGIN = 14;

/** Better places for some names. The first two are too small for theirs, so it stands outside. */
const OUTSIDE: Partial<Record<SubCountyName, [number, number]>> = {
  "Kajiado North": [735, 215],
  "Trans Mara East": [110, 80],
};
const MOVED: Partial<Record<SubCountyName, [number, number]>> = {
  "Kajiado West": [512, 385],
  "Kajiado East": [718, 385],
};
const labelAt = (name: SubCountyName) =>
  OUTSIDE[name] ?? MOVED[name] ?? [SHAPES[name].x, SHAPES[name].y];

/** The part to show, always in the proportions of the whole map: x, y, width, height. */
function view(county: string) {
  const [w, h] = MAP_SIZE;
  const [x, y, cw, ch] = COUNTY_SHAPES[county]?.box ?? [0, 0, w, h];
  const scale = Math.max(cw / w, ch / h);
  const [vw, vh] = [w * scale + 2 * MARGIN, h * scale + (2 * MARGIN * h) / w];
  return [x + cw / 2 - vw / 2, y + ch / 2 - vh / 2, vw, vh] as const;
}

/**
 * Drawn from shapes inside the app, so that no map service learns who looks at what. Shaded by how
 * much was reviewed, never by what was found: that would look like a risk map.
 */
export function SignalMap({ signals }: { signals: Record<string, SubCountySignals> }) {
  const { t } = useT();
  const [county, setCounty] = useState("");
  const [chosen, setChosen] = useState<SubCountyName | "">("");
  const [x, y, w, h] = view(county);
  const reviewed = (name: string) => signals[name]?.reviewed ?? 0;
  const places = SUB_COUNTIES.filter((s) => !county || s.county === county);
  return (
    <section className="card-soft space-y-5 p-5 sm:p-6">
      <div>
        <h2 className="type-section">{t("heatTitle")}</h2>
        <p className="mt-1">{t("heatDesc")}</p>
      </div>
      <div role="group" aria-label={t("mapShow")} className="flex flex-wrap gap-2">
        {["", ...COUNTIES].map((name) => (
          <button
            key={name}
            type="button"
            aria-pressed={county === name}
            onClick={() => {
              setCounty(name);
              if (name && SUB_COUNTIES.find((s) => s.name === chosen)?.county !== name)
                setChosen("");
            }}
            className="btn btn-secondary px-4 aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-ink-foreground"
          >
            {name || t("mapBoth")}
          </button>
        ))}
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[3fr_2fr]">
        <div>
          <div className="relative overflow-hidden rounded-2xl bg-muted">
            <svg viewBox={`${x} ${y} ${w} ${h}`} className="block w-full">
              {places.map(({ name }) => (
                <path
                  key={name}
                  d={SHAPES[name].d}
                  role="button"
                  tabIndex={0}
                  aria-label={`${name}: ${t("heatReviewed", { n: reviewed(name) })}`}
                  aria-pressed={chosen === name}
                  onClick={() => setChosen(name)}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter" && e.key !== " ") return;
                    e.preventDefault();
                    setChosen(name);
                  }}
                  vectorEffect="non-scaling-stroke"
                  className={`cursor-pointer stroke-muted-foreground stroke-1 transition-[fill] duration-700 outline-none hover:stroke-ink hover:stroke-2 focus-visible:stroke-ring focus-visible:stroke-4 motion-reduce:transition-none ${shade(reviewed(name))}`}
                />
              ))}
              {/* On top, or else the neighbours would cover half of the line. */}
              <g aria-hidden className="pointer-events-none fill-none stroke-ink">
                {COUNTIES.filter((c) => !county || c === county).map((c) => (
                  <path
                    key={c}
                    d={COUNTY_SHAPES[c]!.d}
                    vectorEffect="non-scaling-stroke"
                    strokeWidth={1.5}
                  />
                ))}
                {places.map(({ name }) => {
                  const at = OUTSIDE[name];
                  return (
                    at && (
                      <path
                        key={name}
                        d={`M${at[0]} ${at[1]}L${SHAPES[name].x} ${SHAPES[name].y}`}
                        vectorEffect="non-scaling-stroke"
                      />
                    )
                  );
                })}
                {chosen && (
                  <path
                    d={SHAPES[chosen].d}
                    vectorEffect="non-scaling-stroke"
                    strokeWidth={3}
                    strokeLinejoin="round"
                  />
                )}
              </g>
            </svg>
            {/* Not part of the drawing, so that they have the same size on every screen. */}
            <div aria-hidden className="pointer-events-none absolute inset-0">
              {places.map(({ name }) => (
                <p
                  key={name}
                  // Easier to hit than the small place itself.
                  onClick={() => setChosen(name)}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 text-center text-xs leading-tight font-semibold ${OUTSIDE[name] ? "pointer-events-auto cursor-pointer rounded-lg bg-muted p-1.5" : ""}`}
                  style={{
                    left: `${((labelAt(name)[0] - x) / w) * 100}%`,
                    top: `${((labelAt(name)[1] - y) / h) * 100}%`,
                  }}
                >
                  <span className={`whitespace-nowrap ${county ? "" : "max-sm:hidden"}`}>
                    {name}
                    <br />
                  </span>
                  <span className="text-sm font-bold tabular-nums">{reviewed(name)}</span>
                </p>
              ))}
            </div>
          </div>
          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
            {SHADES.map((s, i) => {
              const next = SHADES[i + 1]?.from;
              return (
                <li key={s.from} className="flex items-center gap-2 text-sm tabular-nums">
                  <span aria-hidden className={`h-5 w-5 rounded border ${s.swatch}`} />
                  {next === undefined
                    ? `${s.from}+`
                    : next - 1 > s.from
                      ? `${s.from}–${next - 1}`
                      : s.from}
                </li>
              );
            })}
          </ul>
          <p className="type-meta mt-3">{t("mapSource")}</p>
        </div>
        <div role="status" className="rounded-2xl border p-5">
          {chosen ? (
            <PlaceFacts name={chosen} signals={signals[chosen]} />
          ) : (
            <p className="text-muted-foreground">{t("mapChoose")}</p>
          )}
        </div>
      </div>
    </section>
  );
}
