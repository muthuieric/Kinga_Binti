import React from 'react';
import { Text, View } from 'react-native';
import type { UiLang } from '@shared/i18n';
import { useT } from '../i18n';
import { ChipGroup, ui } from './ui';

const NAMES: Record<UiLang, string> = { en: 'English', sw: 'Kiswahili', maa: 'Maa' };
const LANGS = Object.keys(NAMES) as UiLang[];
const name = (lang: UiLang) => NAMES[lang];

export function LanguageChoice({ centred = false }: { centred?: boolean }) {
  const { lang, setLang, t } = useT();
  return (
    <>
      <View style={[ui.rowWrap, centred && { justifyContent: 'center' }]} accessibilityLabel={t('uiLanguage')}>
        <ChipGroup options={LANGS} value={lang} onChange={setLang} format={name} />
      </View>
      {/* Unchecked translations must not look like checked ones. */}
      {lang === 'maa' ? <Text style={ui.notice}>{t('maaNotice')}</Text> : null}
    </>
  );
}
