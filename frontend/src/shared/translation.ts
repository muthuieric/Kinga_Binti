export type TranslationMode = "en_to_maa" | "en_to_swh" | "swh_to_en";

interface TranslationModeInfo {
  source: "english" | "swahili";
  target: "maa" | "swahili" | "english";
  sourceLabel: string;
  targetLabel: string;
  title: string;
  engine: string;
  /** Short engine tag shown on the mode picker. */
  badge: string;
  placeholder: string;
}

const PLACEHOLDER_EN = "e.g. Protect our girls and send them to school.";
const PLACEHOLDER_SWH = "mfano: Komesha ukeketaji wa wasichana na ndoa za utotoni...";

export const TRANSLATION_MODES: Record<TranslationMode, TranslationModeInfo> = {
  en_to_maa: {
    source: "english",
    target: "maa",
    sourceLabel: "English",
    targetLabel: "Maa",
    title: "English → Maa",
    engine: "NLLB-200 + LoRA",
    badge: "LoRA",
    placeholder: PLACEHOLDER_EN,
  },
  en_to_swh: {
    source: "english",
    target: "swahili",
    sourceLabel: "English",
    targetLabel: "Swahili",
    title: "English → Swahili",
    engine: "NLLB-200 Native",
    badge: "Native",
    placeholder: PLACEHOLDER_EN,
  },
  swh_to_en: {
    source: "swahili",
    target: "english",
    sourceLabel: "Swahili",
    targetLabel: "English",
    title: "Swahili → English",
    engine: "NLLB-200 Native",
    badge: "Native",
    placeholder: PLACEHOLDER_SWH,
  },
};

export const TRANSLATION_MODE_KEYS = Object.keys(TRANSLATION_MODES) as TranslationMode[];

export const EXAMPLES_EN = [
  "Protect our girls and send them to school.",
  "Stop child marriage — every girl deserves a future.",
  "Elders and mothers, thank you for protecting our children.",
];
