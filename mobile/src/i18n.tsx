import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import * as SecureStore from 'expo-secure-store';
import { isUiLang, translate, type Translate, type UiLang } from '@shared/i18n';

const STORAGE_KEY = 'kinga-binti-language';

const Context = createContext<{ lang: UiLang; setLang: (lang: UiLang) => void; t: Translate }>({
  lang: 'en', setLang: () => {}, t: (...args) => translate('en', ...args),
});
export const useT = () => useContext(Context);

/** The same texts as in the web app: ../../frontend/src/shared/messages. */
export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLang] = useState<UiLang>('en');
  useEffect(() => {
    void SecureStore.getItemAsync(STORAGE_KEY).then((saved) => { if (isUiLang(saved)) setLang(saved); }, () => {});
  }, []);
  const choose = useCallback((next: UiLang) => {
    setLang(next);
    void SecureStore.setItemAsync(STORAGE_KEY, next).catch(() => {});
  }, []);
  const t = useCallback<Translate>((...args) => translate(lang, ...args), [lang]);
  const value = useMemo(() => ({ lang, setLang: choose, t }), [lang, choose, t]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
