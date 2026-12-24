"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

import { en, type Key } from "@/lib/messages/en";
import { maa } from "@/lib/messages/maa";
import { sw } from "@/lib/messages/sw";

export type { Key };
export type UiLang = "en" | "sw" | "maa";
const DICT: Record<UiLang, Partial<Record<Key, string>>> = { en, sw, maa };

const translate = (lang: UiLang, key: Key) => DICT[lang][key] ?? sw[key];

const Ctx = createContext<{ lang: UiLang; setLang: (l: UiLang) => void; t: (k: Key) => string }>({
  lang: "en",
  setLang: () => {},
  t: (k) => en[k],
});

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<UiLang>("en");
  const t = useCallback((k: Key) => translate(lang, k), [lang]);
  const value = useMemo(() => ({ lang, setLang, t }), [lang, t]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export const useT = () => useContext(Ctx);
