import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { TRANSLATE_MAX_CHARS } from '@shared/domain';
import { explain } from '@shared/errors';
import { EXAMPLES, LANGUAGE_NAME, TRANSLATION_MODES, TRANSLATION_MODE_KEYS, type TranslationMode } from '@shared/translation';
import { api } from '../api/client';
import { Card, ChipGroup, Collapsible, ErrorText, Field, Group, PrimaryButton, ui } from '../components/ui';
import { useT } from '../i18n';
import { colors, radius, type } from '../theme';

export default function TranslateScreen() {
  const { t } = useT();
  const [text, setText] = useState('');
  const [mode, setMode] = useState<TranslationMode>('en_to_maa');
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { source, target, engine, warning } = TRANSLATION_MODES[mode];
  const pair = (key: TranslationMode) =>
    `${t(LANGUAGE_NAME[TRANSLATION_MODES[key].source])} → ${t(LANGUAGE_NAME[TRANSLATION_MODES[key].target])}`;

  // A draft next to another message would look like its translation.
  const write = (next: string) => { setText(next); setDraft(''); };
  const choose = (next: TranslationMode) => { setMode(next); setDraft(''); setError(''); };

  const translate = async () => {
    setBusy(true);
    setError('');
    setDraft('');
    try {
      const reply = await api.translate(text, target, source);
      const translated = (reply.translated_text || reply.translation || '').trim();
      if (translated) setDraft(translated);
      else setError(`${t('trFailed')} ${t('trEmpty')}`);
    } catch (e) {
      setError(`${t('trFailed')} ${explain(t, e)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={ui.screen} contentContainerStyle={ui.container} keyboardShouldPersistTaps="handled">
      <View style={ui.head}>
        <Text style={ui.h1} accessibilityRole="header">{t('translate')}</Text>
        <Text style={ui.hint}>{t('trDesc')}</Text>
      </View>
      <Card>
        <Group>
          <Text style={ui.label}>{t('trPair')}</Text>
          <View style={ui.rowWrap} pointerEvents={busy ? 'none' : 'auto'}>
            <ChipGroup options={TRANSLATION_MODE_KEYS} value={mode} onChange={choose} format={pair} />
          </View>
        </Group>
        <Group>
          <Text style={ui.label}>{t('trMessage', { language: t(LANGUAGE_NAME[source]) })}</Text>
          <Field
            accessibilityLabel={t('trMessage', { language: t(LANGUAGE_NAME[source]) })}
            style={[ui.multiline, { minHeight: 120 }]}
            multiline
            editable={!busy}
            maxLength={TRANSLATE_MAX_CHARS}
            value={text}
            onChangeText={write}
          />
          <Text style={ui.hint}>{t('trChars', { n: text.length, max: TRANSLATE_MAX_CHARS })}</Text>
        </Group>
        <Collapsible title={t('trExamples')}>
          {EXAMPLES[source].map((example) => (
            <Pressable key={example} disabled={busy} onPress={() => write(example)} style={styles.example} accessibilityRole="button">
              <Text style={ui.text}>{example}</Text>
            </Pressable>
          ))}
        </Collapsible>
        <PrimaryButton label={t('trGo')} busy={busy} disabled={busy || !text.trim()} onPress={() => void translate()} />
      </Card>
      <Card>
        <Text style={ui.h2} accessibilityRole="header">{t('trResult', { language: t(LANGUAGE_NAME[target]) })}</Text>
        {warning ? <Text style={ui.notice}>{t(warning)}</Text> : null}
        <ErrorText>{error}</ErrorText>
        {draft ? (
          <>
            <Text style={[ui.notice, { fontWeight: '700' }]}>{t(target === 'maa' ? 'trMaaDraft' : 'trDraft')}</Text>
            <Text style={styles.draft}>{draft}</Text>
            <Collapsible title={t('technical')}><Text style={ui.text}>{t('trEngine', { engine })}</Text></Collapsible>
          </>
        ) : error ? null : <Text style={ui.text} accessibilityLiveRegion="polite">{t(busy ? 'trBusy' : 'trNothing')}</Text>}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  example: { minHeight: 48, justifyContent: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: radius.field, paddingVertical: 10, paddingHorizontal: 14 },
  draft: { ...type.script, fontSize: 20, lineHeight: 31, backgroundColor: colors.muted, borderRadius: radius.field, padding: 16, overflow: 'hidden' },
});
