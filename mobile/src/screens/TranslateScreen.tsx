import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable } from 'react-native';
import { TRANSLATE_MAX_CHARS } from '@shared/domain';
import { errorMessage } from '@shared/http';
import { EXAMPLES_EN, TRANSLATION_MODES, TRANSLATION_MODE_KEYS, TranslationMode } from '@shared/translation';
import { api } from '../api/client';
import { Card, ErrorText, Field, PrimaryButton, ui } from '../components/ui';
import { colors } from '../theme';

const EXAMPLES_SWH = [
  'Komesha ukeketaji wa wasichana na ndoa za utotoni.',
  'Wasichana wanastahili kupata elimu na kulindwa dhidi ya madhara.',
  'Wazee wa kimila na akina mama wanakataa mila zenye madhara.',
];

const MODE_STYLE: Record<TranslationMode, { name: string; hint: string; badgeBg: string; badgeText: string }> = {
  en_to_maa: { name: 'EN → Maa', hint: 'NLLB + LoRA', badgeBg: '#FEF3C7', badgeText: '#B45309' },
  en_to_swh: { name: 'EN → SW', hint: 'NLLB Native', badgeBg: '#D1FAE5', badgeText: '#047857' },
  swh_to_en: { name: 'SW → EN', hint: 'NLLB Native', badgeBg: '#DBEAFE', badgeText: '#1D4ED8' },
};

function EngineBadge({ mode, label }: { mode: TranslationMode; label: string }) {
  const { badgeBg, badgeText } = MODE_STYLE[mode];
  return (
    <View style={[styles.badge, { backgroundColor: badgeBg }]}>
      <Text style={[styles.badgeText, { color: badgeText }]}>{label}</Text>
    </View>
  );
}

export default function TranslateScreen() {
  const [text, setText] = useState('');
  const [mode, setMode] = useState<TranslationMode>('en_to_maa');
  const [result, setResult] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const { source, target, sourceLabel, targetLabel, title, engine, placeholder } = TRANSLATION_MODES[mode];
  const examples = source === 'swahili' ? EXAMPLES_SWH : EXAMPLES_EN;

  const go = async () => {
    if (!text.trim()) return;
    setBusy(true);
    setError('');
    setResult('');
    try {
      const r = await api.translate(text, target, source);
      setResult(r.translated_text || r.translation || JSON.stringify(r));
    } catch (e) {
      setError(errorMessage(e, 'Translation failed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={ui.screen} contentContainerStyle={ui.container} keyboardShouldPersistTaps="handled">
      <Text style={ui.eyebrow}>Role 02 · Translator</Text>
      <Text style={ui.h1}>{title}</Text>
      <Text style={ui.hint}>
        {mode === 'swh_to_en'
          ? 'Translate Swahili field notes and community narratives into English.'
          : `Draft an awareness message in ${mode === 'en_to_maa' ? 'Maa (Maasai)' : 'Swahili'}.`}
      </Text>

      <Card>
        <Text style={styles.label}>{sourceLabel}</Text>
        <Field
          style={[ui.multiline, { minHeight: 120 }]}
          multiline
          maxLength={TRANSLATE_MAX_CHARS}
          placeholder={placeholder}
          value={text}
          onChangeText={setText}
        />
        <View style={ui.rowWrap}>
          {examples.map((e) => (
            <Pressable key={e} onPress={() => setText(e)} style={styles.chip}>
              <Text style={styles.chipText}>{e}</Text>
            </Pressable>
          ))}
        </View>

        <Text style={[styles.label, { marginTop: 4 }]}>Translation Mode</Text>
        <View style={ui.row}>
          {TRANSLATION_MODE_KEYS.map((key) => (
            <Pressable
              key={key}
              style={[styles.langOption, mode === key && styles.langOptionActive]}
              onPress={() => {
                setMode(key);
                setResult('');
              }}
            >
              <View style={styles.langTitleRow}>
                <Text style={[styles.langTitle, mode === key && styles.langTitleActive]}>{MODE_STYLE[key].name}</Text>
                <EngineBadge mode={key} label={TRANSLATION_MODES[key].badge} />
              </View>
              <Text style={styles.langSub}>{MODE_STYLE[key].hint}</Text>
            </Pressable>
          ))}
        </View>

        <PrimaryButton label={`Translate to ${targetLabel}`} busy={busy} disabled={busy || !text.trim()} onPress={go} />
      </Card>

      <Card>
        <View style={styles.langTitleRow}>
          <Text style={styles.label}>{targetLabel} (draft)</Text>
          <EngineBadge mode={mode} label={engine} />
        </View>
        {busy ? <Text style={ui.hint}>Translating… this may take a while on CPU. Please wait.</Text> : null}
        <ErrorText>{error}</ErrorText>
        {result ? (
          <Text style={styles.result}>{result}</Text>
        ) : (
          !busy && <Text style={ui.hint}>Your results will appear here.</Text>
        )}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 14, fontWeight: '700', color: colors.foreground },
  chip: { borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingVertical: 6, paddingHorizontal: 10, backgroundColor: colors.secondary },
  chipText: { color: colors.foreground, fontSize: 12 },
  langOption: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 10,
    backgroundColor: '#fff',
  },
  langOptionActive: {
    borderColor: colors.primary,
    backgroundColor: '#FBF5F2',
  },
  langTitleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  langTitle: { fontSize: 13, fontWeight: '600', color: colors.mutedForeground },
  langTitleActive: { color: colors.primary, fontWeight: '700' },
  langSub: { fontSize: 11, color: colors.mutedForeground, marginTop: 2 },
  badge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  badgeText: { fontSize: 10, fontWeight: '700' },
  result: { fontSize: 22, color: colors.foreground, lineHeight: 32, fontWeight: '600' },
});
