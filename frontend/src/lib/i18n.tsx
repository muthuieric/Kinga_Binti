"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { en, type Key } from "@/lib/messages/en";
import { maa } from "@/lib/messages/maa";
import { sw } from "@/lib/messages/sw";

export type { Key };
export type UiLang = "en" | "sw" | "maa";
export type Translate = (key: Key, values?: Record<string, string | number>) => string;

const DICT: Record<UiLang, Partial<Record<Key, string>>> = { en, sw, maa };
const STORAGE_KEY = "kb-language";

/** Most Maa speakers in Kenya also read Kiswahili, so that replaces missing Maa texts. */
export const translate = (lang: UiLang, ...[key, values = {}]: Parameters<Translate>) =>
  Object.entries(values).reduce<string>(
    (text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
    DICT[lang][key] ?? sw[key],
  );

const Ctx = createContext<{ lang: UiLang; setLang: (l: UiLang) => void; t: Translate }>({
  lang: "en",
  setLang: () => {},
  t: (...args) => translate("en", ...args),
});

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<UiLang>("en");

  useEffect(() => {
    // After the first render, which has to match the server's. Fails where storage is blocked.
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved && saved in DICT) setLang(saved as UiLang);
    } catch {
      // Stays English.
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang === "maa" ? "mas" : lang;
  }, [lang]);

  const choose = useCallback((next: UiLang) => {
    setLang(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Lasts until the page is reloaded.
    }
  }, []);

  const t = useCallback<Translate>((...args) => translate(lang, ...args), [lang]);
  const value = useMemo(() => ({ lang, setLang: choose, t }), [lang, choose, t]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export const useT = () => useContext(Ctx);

/** A text for pages that are rendered on the server. */
export function T({ k }: { k: Key }) {
  return useT().t(k);
}

const OPTION: Record<string, Key> = {
  "Under 18": "opt_under18",
  Female: "opt_female",
  Male: "opt_male",
  Other: "opt_other",
  "Prefer not to say": "opt_preferNot",
  None: "opt_none",
  "Not sure": "opt_notSure",
  FGM: "cat_fgm",
  "Child marriage": "opt_childMarriage",
  Swahili: "opt_swahili",
};

/** What to show for a value that the server knows in English only. Names stay as they are. */
export const optionLabel = (t: Translate, value: string) =>
  OPTION[value] ? t(OPTION[value]) : value;
