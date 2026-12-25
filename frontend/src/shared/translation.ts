import type { Key } from "./i18n";

export type TranslationMode = "en_to_maa" | "en_to_swh" | "swh_to_en";
type Language = "english" | "swahili" | "maa";

export const LANGUAGE_NAME: Record<Language, Key> = {
  english: "trEnglish",
  swahili: "opt_swahili",
  maa: "trMaa",
};

interface TranslationModeInfo {
  source: "english" | "swahili";
  target: Language;
  /** Shown among the technical details only. */
  engine: string;
  /** A mistake that this translator is known to make. Shown before and after translating. */
  warning?: Key;
}

export const TRANSLATION_MODES: Record<TranslationMode, TranslationModeInfo> = {
  en_to_maa: { source: "english", target: "maa", engine: "NLLB-200 + LoRA" },
  en_to_swh: {
    source: "english",
    target: "swahili",
    engine: "NLLB-200",
    warning: "trCuttingToSwahili",
  },
  swh_to_en: {
    source: "swahili",
    target: "english",
    engine: "NLLB-200",
    warning: "trCutting",
  },
};

export const TRANSLATION_MODE_KEYS = Object.keys(TRANSLATION_MODES) as TranslationMode[];

export const EXAMPLES: Record<"english" | "swahili", readonly string[]> = {
  english: [
    "Protect our girls and send them to school.",
    "Stop child marriage — every girl deserves a future.",
    "Elders and mothers, thank you for protecting our children.",
  ],
  swahili: [
    "Komesha ukeketaji wa wasichana na ndoa za utotoni katika jamii yetu.",
    "Wasichana wanastahili kupata elimu na kulindwa dhidi ya mila zenye madhara.",
    "Wazee na wazazi wanakataa tohara ya wasichana kwa mustakabali mwema.",
  ],
};
