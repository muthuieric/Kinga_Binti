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
import {
  isUiLang,
  optionLabel,
  translate,
  type Key,
  type Translate,
  type UiLang,
} from "@/shared/i18n";

export { optionLabel, translate };
export type { Key, Translate, UiLang };

const STORAGE_KEY = "kb-language";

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
      if (isUiLang(saved)) setLang(saved);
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
