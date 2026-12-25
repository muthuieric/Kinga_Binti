import { expect, it, vi } from "vitest";
import { api } from "./api";
import { toAnalysis } from "./analysis";
import { SUB_COUNTY_NAMES, kenyanDay } from "@/shared/domain";
import { glossaryWords } from "./glossary";
import { SUB_COUNTIES } from "./kingabinti";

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
  expect(a.scores).toEqual({ fgm: 0.2, child_marriage: 0.7, other: 0, none: 0 });
  expect(a.markers.map((m) => [m.term, m.cat, m.index, m.weight])).toEqual([
    ["Ukeketaji", "fgm", 0, 0.5],
    ["mahari", "child_marriage", 13, 0.55],
  ]);
  expect(a.stance).toBe("stance_opposition");
});

it("finds words of the word list, longest phrases first, and never joins them to a text", () => {
  const expected = [
    ["child marriage", "enkiyieu e nkera"],
    ["stop", "aitoki"],
  ];
  expect(glossaryWords("Stop child marriage")).toEqual(expected);
  expect(glossaryWords("Stop child marriage")).toEqual(expected);
  expect(glossaryWords("Nothing known here")).toEqual([]);
});

it("counts days as the server does, in Kenyan time", () => {
  expect(kenyanDay("2026-03-01T20:59:00+00:00")).toBe("2026-03-01");
  expect(kenyanDay("2026-03-01T21:00:00+00:00")).toBe("2026-03-02");
  expect(kenyanDay("")).toBe("");
});

it("lists every backend sub-county", () => {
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
