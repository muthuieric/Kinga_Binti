import type { Analysis, Lang } from "@/lib/kingabinti";
import { isOpposingStance, toCategory, type Category } from "@/shared/domain";
import type { BackendAnalysis } from "@/shared/types";

const DEFAULT_SCORES: Record<Category, number> = {
  fgm: 0.05,
  child_marriage: 0.05,
  other: 0.08,
  none: 0.35,
};

function toStance(stance: string): Analysis["stance"] {
  if (isOpposingStance(stance)) return "opposition";
  return stance?.toLowerCase().includes("review") ? "needs review" : "descriptive";
}

function toMarkerCategory(category: string): Category {
  if (category === "FGM") return "fgm";
  return category === "Child marriage" ? "child_marriage" : "other";
}

/** Converts a backend analysis of `text` into the shape the result panel renders. */
export function toAnalysis(a: BackendAnalysis, text: string, lang: Lang): Analysis {
  const scores = { ...DEFAULT_SCORES };
  for (const [label, score] of Object.entries(a.confidence_breakdown || {})) {
    scores[toCategory(label)] = score;
  }
  const lower = text.toLowerCase();
  return {
    category: toCategory(a.prediction_label),
    confidence: a.prediction_score,
    scores,
    markers: (a.detected_markers || [])
      .map((m) => ({
        term: m.term,
        cat: toMarkerCategory(m.category),
        weight: m.weight || 0.5,
        en: m.meaning || "",
        lang,
        index: m.start_pos ?? lower.indexOf(m.term.toLowerCase()),
      }))
      .sort((x, y) => x.index - y.index),
    stance: toStance(a.discourse_stance),
  };
}
