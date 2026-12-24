import { expect, it, vi } from "vitest";
import { api } from "./api";
import { toAnalysis } from "./analysis";
import { SUB_COUNTY_NAMES } from "@/shared/domain";
import { toCsv } from "./csv";
import { ruleBasedGlossary } from "./glossary";
import { SUB_COUNTIES } from "./kingabinti";
import { buildCountyData, riskLevel } from "./risk-map";

it("converts a backend analysis for the result panel", () => {
  const a = toAnalysis(
    {
      prediction_label: "Child marriage",
      prediction_score: 0.7,
      confidence_breakdown: { FGM: 0.2, "Child marriage": 0.7 },
      detected_markers: [
        { term: "mahari", category: "Child marriage", weight: 0.55 },
        { term: "Ukeketaji", category: "FGM", start_pos: 0 },
      ],
      discourse_stance: "Challenging / Resisting",
      cultural_context_notes: "",
    },
    "ukeketaji na mahari",
    "sw",
  );
  expect(a.category).toBe("child_marriage");
  expect(a.scores).toEqual({ fgm: 0.2, child_marriage: 0.7, other: 0.08, none: 0.35 });
  expect(a.markers.map((m) => [m.term, m.cat, m.index, m.weight])).toEqual([
    ["Ukeketaji", "fgm", 0, 0.5],
    ["mahari", "child_marriage", 13, 0.55],
  ]);
  expect(a.stance).toBe("opposition");
});

it("drafts from the glossary, longest phrases first, repeatably", () => {
  const expected = {
    out: "Aitoki enkiyieu e nkera",
    used: [
      ["child marriage", "enkiyieu e nkera"],
      ["stop", "aitoki"],
    ],
  };
  expect(ruleBasedGlossary("Stop child marriage")).toEqual(expected);
  expect(ruleBasedGlossary("Stop child marriage")).toEqual(expected);
});

it("counts only real narratives on the risk map", () => {
  const empty = buildCountyData({});
  expect(empty).toHaveLength(11);
  for (const c of empty) {
    expect(c).toMatchObject({ fgm: 0, cm: 0, total: 0, advocacy: 0 });
    expect(riskLevel(c, "risk")).toBe(0);
  }
  const live = buildCountyData({
    "Narok North": { total: 2, fgm: 1, child_marriage: 0, advocacy: 1 },
    Elsewhere: { total: 9, fgm: 9, child_marriage: 0, advocacy: 0 },
  }).find((c) => c.name === "Narok North")!;
  expect(live).toMatchObject({ fgm: 1, cm: 0, total: 2, advocacy: 1 });
  expect(riskLevel(live, "adv")).toBe(1);
  expect(riskLevel(live, "risk")).toBe(1);
  expect(riskLevel({ ...live, fgm: 41, cm: 22 }, "risk")).toBe(4);
});

it("puts each CSV record on its own line", () => {
  expect(
    toCsv(
      ["id", "n"],
      [
        ["a", 1],
        ["b", 2],
      ],
    ),
  ).toBe("id,n\na,1\nb,2");
});

it("quotes CSV cells and never exports a formula", () => {
  const rows = [
    ["a,b", 'say "x"', "two\nlines"],
    ["=1+1", "+254", "-x"],
    ["@a", '\t=HYPERLINK("x")', -5],
  ];
  expect(toCsv(["h,1", "b", "c"], rows)).toBe(
    [
      '"h,1",b,c',
      '"a,b","say ""x""","two\nlines"',
      "'=1+1,'+254,'-x",
      `'@a,"'\t=HYPERLINK(""x"")",-5`,
    ].join("\n"),
  );
});

it("has a risk-map entry for every backend sub-county", () => {
  expect(SUB_COUNTIES.map((s) => s.name).sort()).toEqual([...SUB_COUNTY_NAMES].sort());
});

it("gives up on a server that never answers, but leaves time for a long recording", async () => {
  vi.useFakeTimers();
  try {
    vi.stubGlobal("fetch", (_: string, init: RequestInit) => {
      return new Promise((_resolve, reject) =>
        init.signal!.addEventListener("abort", () =>
          reject(new DOMException("aborted", "AbortError")),
        ),
      );
    });
    const outcome = (request: Promise<unknown>) => {
      const seen = { message: "" };
      request.catch((e: Error) => (seen.message = e.message));
      return seen;
    };
    const stats = outcome(api.stats());
    const audio = outcome(api.transcribeAudio(new Blob(["x"])));
    await vi.advanceTimersByTimeAsync(31_000);
    expect(stats.message).toMatch(/did not answer in time/);
    expect(audio.message).toBe(""); // a large upload may take longer
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(audio.message).toMatch(/did not answer in time/);
  } finally {
    vi.useRealTimers();
  }
});
