import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, View, Text, StyleSheet, ScrollView, Switch, type ScrollViewInstance } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { can } from '@shared/auth';
import { newAnswers, parseRemembered, rememberedKey, toRemembered, unanswered, type CaptureAnswers } from '@shared/capture';
import { AGE_BANDS, CATEGORY_LABEL, GENDERS, LABELS, NARRATIVE_LANGUAGES, NARRATIVE_MAX_CHARS, pseudonym, SOURCE_ORG_MAX_CHARS, SUB_COUNTY_NAMES, SubCountyName, toCategory, toPercent } from '@shared/domain';
import { errorMessage } from '@shared/http';
import type { BackendAnalysis } from '@shared/types';
import { useAuth } from '../auth';
import { OutboxCard } from '../components/OutboxCard';
import { outbox } from '../outbox';
import { Card, ChipGroup, ErrorText, Field, PrimaryButton, ui } from '../components/ui';
import { colors } from '../theme';

type Result = { id: string; analysis: BackendAnalysis };

/** Memoised so typing in the form does not re-render the analysis. */
const ResultCard = memo(function ResultCard({ result }: { result: Result }) {
  const { analysis } = result;
  const breakdown = useMemo(
    () => Object.entries(analysis.confidence_breakdown || {}).sort((a, b) => b[1] - a[1]),
    [analysis],
  );
  return (
    <Card>
      <Text style={styles.cardEyebrow}>Classification result</Text>
      <Text style={styles.resultTitle}>{CATEGORY_LABEL[toCategory(analysis.prediction_label)]}</Text>
      <Text style={styles.score}>{toPercent(analysis.prediction_score)}% confidence</Text>
      <Text style={styles.meta}>ID: {pseudonym(result.id)} · Stance: {analysis.discourse_stance || '—'}</Text>
      {breakdown.length ? (
        <View style={{ marginTop: 6, gap: 6 }}>
          <Text style={styles.label}>Confidence breakdown</Text>
          {breakdown.map(([k, v]) => (
            <View key={k} style={styles.barRow}>
              <Text style={styles.barLabel}>{k}</Text>
              <View style={styles.barTrack}><View style={[styles.barFill, { width: `${toPercent(v)}%` }]} /></View>
              <Text style={styles.barVal}>{toPercent(v)}%</Text>
            </View>
          ))}
        </View>
      ) : null}
      {analysis.cultural_context_notes ? <Text style={styles.note}>{analysis.cultural_context_notes}</Text> : null}
      {analysis.detected_markers?.length ? (
        <View style={{ marginTop: 10 }}>
          <Text style={styles.label}>Detected markers</Text>
          <View style={ui.rowWrap}>
            {analysis.detected_markers.slice(0, 12).map((m, i) => (
              <View key={i} style={styles.marker}><Text style={styles.markerText}>{m.term}{m.meaning ? ` · ${m.meaning}` : ''}</Text></View>
            ))}
          </View>
        </View>
      ) : null}
    </Card>
  );
});

type Saved = { id: string; queued: boolean; analysis: BackendAnalysis | null };

/** Shown instead of the form. Never says what the keywords suggest: the narrator may be watching. */
function SavedCard({ saved, onRecordAnother }: { saved: Saved; onRecordAnother: () => void }) {
  return (
    <Card>
      <Text style={styles.resultTitle} accessibilityRole="header" accessibilityLiveRegion="polite">
        {saved.queued ? 'Saved on this phone' : 'Saved'}
      </Text>
      <Text style={styles.text}>
        {saved.queued
          ? 'The server cannot be reached. The narrative is encrypted here and will be sent when you are online again.'
          : 'The narrative is stored, and the form is empty again.'}
      </Text>
      <Text style={ui.hint}>Reference</Text>
      <Text style={styles.reference} selectable>{pseudonym(saved.id)}</Text>
      <Text style={styles.label}>Next steps</Text>
      {[
        'If the narrator wants it, write the reference down for them. Ask first whether it is safe for them to keep it.',
        'Remind them that they can withdraw consent at any time, through you or your organisation. The reference helps to find the narrative.',
        saved.queued
          ? 'Reviewers in your organisation can read it once it has been sent.'
          : 'Reviewers in your organisation can read it now.',
      ].map((step) => <Text key={step} style={styles.text}>• {step}</Text>)}
      <PrimaryButton label="Record another" busy={false} onPress={onRecordAnother} />
    </Card>
  );
}

const FIELD_LABEL: Record<keyof CaptureAnswers, string> = {
  language: 'Narrative language',
  age_band: 'Age band',
  gender: 'Gender',
  sub_county: 'Sub-county',
  source_org: 'Source organisation',
  label: 'Ground-truth label',
};

const loadRemembered = async (userId: string) =>
  parseRemembered(await SecureStore.getItemAsync(rememberedKey(userId)).catch(() => null));

export default function CaptureScreen() {
  const { user } = useAuth();
  const maySeeAnalysis = can(user?.role, 'seeAnalysis');
  const userId = user?.id ?? '';
  const [consent, setConsent] = useState(false);
  const [narrative, setNarrative] = useState('');
  const [answers, setAnswers] = useState(() => newAnswers(parseRemembered(null)));
  const [missing, setMissing] = useState<(keyof CaptureAnswers)[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState<Saved | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);

  useEffect(() => {
    void loadRemembered(userId).then((last) =>
      // Whatever was chosen in the meantime stays.
      setAnswers((a) => ({ ...a, language: a.language || last.language, sub_county: a.sub_county || last.sub_county })));
  }, [userId]);

  // Stable, so that typing does not re-render every chip.
  const choose = useMemo(() => {
    const setter = <K extends keyof CaptureAnswers>(name: K) => (value: CaptureAnswers[K]) => {
      setAnswers((a) => ({ ...a, [name]: value }));
      setMissing((m) => m.filter((x) => x !== name));
    };
    return {
      language: setter('language'), age_band: setter('age_band'), gender: setter('gender'),
      sub_county: setter('sub_county'), source_org: setter('source_org'), label: setter('label'),
    };
  }, []);

  const changeConsent = (given: boolean) => {
    if (!given) Keyboard.dismiss();
    setConsent(given);
  };

  const submit = async () => {
    setError('');
    if (!consent) return setError('Consent required — nothing is stored without informed consent.');
    if (narrative.trim().length < 5) return setError('Please enter a longer narrative.');
    const open = unanswered(answers);
    setMissing(open);
    if (open.length) return setError(`Still missing: ${open.map((x) => FIELD_LABEL[x]).join(', ')}.`);
    setBusy(true);
    try {
      const outcome = await outbox.submit({ ...answers, narrative, consent_given: true });
      // Failing only means choosing them again next time.
      await SecureStore.setItemAsync(rememberedKey(userId), toRemembered(answers)).catch(() => {});
      setSaved(outcome.status === 'queued'
        ? { id: outcome.id, queued: true, analysis: null }
        : { id: outcome.response.narrative_id, queued: false, analysis: outcome.response.analysis });
      // Nothing about this narrator is left for the next one, and it cannot be saved twice.
      setNarrative('');
      setConsent(false);
      setAnswers(newAnswers(parseRemembered(toRemembered(answers))));
      scroll.current?.scrollTo({ y: 0, animated: false });
    } catch (e) {
      setError(errorMessage(e, 'Submission failed'));
    } finally {
      setBusy(false);
    }
  };

  const label = (name: keyof CaptureAnswers) => (
    <Text style={[styles.label, missing.includes(name) && styles.labelMissing]}>
      {FIELD_LABEL[name]}{missing.includes(name) ? ' — please choose' : ''}
    </Text>
  );
  const locked = !consent || busy;

  return (
    <ScrollView ref={scroll} style={ui.screen} contentContainerStyle={ui.container} keyboardShouldPersistTaps="handled">
      <Text style={ui.eyebrow}>Capture</Text>
      <Text style={ui.h1}>Record a community narrative</Text>
      {saved ? (
        <>
          <SavedCard saved={saved} onRecordAnother={() => setSaved(null)} />
          {maySeeAnalysis && saved.analysis ? <ResultCard result={{ id: saved.id, analysis: saved.analysis }} /> : null}
        </>
      ) : (
        <>
          <Card>
            <Text style={styles.step} accessibilityRole="header">1. Consent</Text>
            <View style={styles.consentBox}>
              <Switch
                value={consent}
                onValueChange={changeConsent}
                disabled={busy}
                accessibilityLabel="Informed consent given"
                trackColor={{ true: colors.primary, false: colors.mutedForeground }}
                thumbColor="#fff"
              />
              <Text style={styles.consentText}><Text style={{ fontWeight: '700' }}>Informed consent given.</Text> The narrator understands how this is used and can withdraw at any time.</Text>
            </View>
            {consent ? null : <Text style={ui.hint}>Typing is locked until consent is switched on.</Text>}
          </Card>

          <Card>
            <View
              style={[styles.form, locked && styles.locked]}
              pointerEvents={locked ? 'none' : 'auto'}
              accessibilityElementsHidden={locked}
              importantForAccessibility={locked ? 'no-hide-descendants' : 'auto'}
            >
              <Text style={styles.step} accessibilityRole="header">2. The narrative</Text>
              {label('language')}
              <View style={ui.rowWrap}><ChipGroup options={NARRATIVE_LANGUAGES} value={answers.language} onChange={choose.language} /></View>

              <Text style={styles.label}>Narrative</Text>
              <Field
                accessibilityLabel="Narrative"
                style={[ui.multiline, { minHeight: 130 }]}
                multiline
                editable={!locked}
                maxLength={NARRATIVE_MAX_CHARS}
                placeholder="Type the narrative here…"
                value={narrative}
                onChangeText={setNarrative}
              />

              {label('sub_county')}
              <View style={ui.rowWrap}><ChipGroup options={SUB_COUNTY_NAMES} value={answers.sub_county as SubCountyName | ''} onChange={choose.sub_county} /></View>

              {label('age_band')}
              <View style={ui.rowWrap}><ChipGroup options={AGE_BANDS} value={answers.age_band as (typeof AGE_BANDS)[number] | ''} onChange={choose.age_band} /></View>

              {label('gender')}
              <View style={ui.rowWrap}><ChipGroup options={GENDERS} value={answers.gender as (typeof GENDERS)[number] | ''} onChange={choose.gender} /></View>

              {label('label')}
              <View style={ui.rowWrap}><ChipGroup options={LABELS} value={answers.label} onChange={choose.label} /></View>

              {label('source_org')}
              <Field accessibilityLabel={FIELD_LABEL.source_org} editable={!locked} maxLength={SOURCE_ORG_MAX_CHARS} value={answers.source_org} onChangeText={choose.source_org} />

              <ErrorText>{error}</ErrorText>
              <PrimaryButton label="Save narrative" busy={busy} disabled={locked} onPress={submit} />
            </View>
          </Card>
        </>
      )}
      <OutboxCard />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  form: { gap: 10 },
  locked: { opacity: 0.5 },
  step: { fontSize: 18, fontWeight: '700', color: colors.foreground },
  text: { fontSize: 15, lineHeight: 22, color: colors.foreground },
  reference: { fontSize: 22, fontWeight: '700', color: colors.foreground },
  labelMissing: { color: colors.destructive },
  label: { fontSize: 13, fontWeight: '700', color: colors.foreground, marginTop: 2 },
  consentBox: { flexDirection: 'row', gap: 10, alignItems: 'center', borderWidth: 2, borderStyle: 'dashed', borderColor: 'rgba(160,70,42,0.35)', borderRadius: 14, padding: 12, marginTop: 4 },
  consentText: { flex: 1, color: colors.foreground, fontSize: 13, lineHeight: 18 },
  cardEyebrow: { color: colors.mutedForeground, fontSize: 11, letterSpacing: 1.5, textTransform: 'uppercase', fontWeight: '700' },
  resultTitle: { fontSize: 26, fontWeight: '700', color: colors.foreground },
  score: { fontSize: 22, fontWeight: '700', color: colors.primary },
  meta: { color: colors.mutedForeground, fontSize: 13 },
  note: { color: colors.foreground, fontSize: 14, lineHeight: 20, backgroundColor: colors.muted, padding: 10, borderRadius: 12, marginTop: 4 },
  marker: { borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingVertical: 4, paddingHorizontal: 10, backgroundColor: colors.secondary },
  markerText: { fontSize: 12, color: colors.foreground },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  barLabel: { width: 90, fontSize: 12, color: colors.foreground },
  barTrack: { flex: 1, height: 8, borderRadius: 999, backgroundColor: colors.muted, overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 999, backgroundColor: colors.primary },
  barVal: { width: 36, fontSize: 12, color: colors.mutedForeground, textAlign: 'right' },
});
