import { en, type Key } from "./messages/en";
import { maa } from "./messages/maa";
import { sw } from "./messages/sw";

export type { Key };
export type UiLang = "en" | "sw" | "maa";
export type Translate = (key: Key, values?: Record<string, string | number>) => string;

const DICT: Record<UiLang, Partial<Record<Key, string>>> = { en, sw, maa };
export const isUiLang = (value: string | null): value is UiLang => !!value && value in DICT;

/** Most Maa speakers in Kenya also read Kiswahili, so that replaces missing Maa texts. */
export const translate = (lang: UiLang, ...[key, values = {}]: Parameters<Translate>) =>
  Object.entries(values).reduce<string>(
    (text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
    DICT[lang][key] ?? sw[key],
  );

const OPTION: Record<string, Key> = {
  "Under 18": "opt_under18",
  Female: "opt_female",
  Male: "opt_male",
  Other: "opt_other",
  "Prefer not to say": "opt_preferNot",
  None: "opt_none",
  "Not sure": "opt_notSure",
  FGM: "cat_fgm",
  GBV: "cat_gbv",
  "Child marriage": "opt_childMarriage",
  Swahili: "opt_swahili",
  "Radio or TV": "opt_radioTv",
  "Another website": "opt_otherSite",
};

/** What to show for a value that the server knows in English only. Names stay as they are. */
export const optionLabel = (t: Translate, value: string) =>
  OPTION[value] ? t(OPTION[value]) : value;
