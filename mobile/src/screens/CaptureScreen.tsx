import React, { memo, useCallback, useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, Switch } from 'react-native';
import { AGE_BANDS, CATEGORY_LABEL, DEFAULT_SOURCE_ORG, GENDERS, LABELS, NARRATIVE_LANGUAGES, NARRATIVE_MAX_CHARS, NarrativeLanguage, pseudonym, SOURCE_ORG_MAX_CHARS, SUB_COUNTY_NAMES, toCategory, toPercent } from '@shared/domain';
import { errorMessage } from '@shared/http';
import type { BackendAnalysis } from '@shared/types';
import { OutboxCard } from '../components/OutboxCard';
import { outbox } from '../outbox';
import { Card, ChipGroup, ErrorText, Field, PrimaryButton, ui } from '../components/ui';
import { colors } from '../theme';

type Result = { id: string; analysis: BackendAnalysis };

/** Memoised so typing in the form does not re-render the analysis. */
const ResultCard = memo(function ResultCard({ result, onNewEntry }: { result: Result; onNewEntry: () => void }) {
  const { analysis } = result;
  const breakdown = useMemo(
    () => Object.entries(analysis.confidence_breakdown || {}).sort((a, b) => b[1] - a[1]),
    [analysis],
  );
  return (
    <Card>
      <View style={styles.resultHeader}>
        <Text style={styles.cardEyebrow}>Classification result</Text>
        <Pressable onPress={onNewEntry} style={styles.smallBtn}><Text style={styles.smallBtnText}>New entry</Text></Pressable>
      </View>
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

export default function CaptureScreen() {
  const [narrative, setNarrative] = useState('');
  const [language, setLanguage] = useState<NarrativeLanguage>('English');
  const [ageBand, setAgeBand] = useState<string>(AGE_BANDS[1]);
  const [gender, setGender] = useState<string>(GENDERS[0]);
  const [subCounty, setSubCounty] = useState<string>(SUB_COUNTY_NAMES[0]);
  const [sourceOrg, setSourceOrg] = useState(DEFAULT_SOURCE_ORG);
  const [label, setLabel] = useState(LABELS[0]);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [queued, setQueued] = useState(false);

  const resetForNext = useCallback(() => {
    setNarrative('');
    setConsent(false);
    setError('');
    setResult(null);
    setQueued(false);
  }, []);

  const submit = async () => {
    setError('');
    if (!consent) return setError('Consent required — nothing is stored without informed consent.');
    if (narrative.trim().length < 5) return setError('Please enter a longer narrative.');
    setBusy(true);
    setQueued(false);
    try {
      const outcome = await outbox.submit({
        narrative,
        language,
        age_band: ageBand,
        gender,
        sub_county: subCounty,
        source_org: sourceOrg,
        label,
        consent_given: true,
      });
      if (outcome.status === 'queued') {
        // Safe in the outbox. An empty form keeps it from being submitted twice.
        resetForNext();
        setQueued(true);
      } else {
        const { narrative_id: id, analysis } = outcome.response;
        setResult({ id, analysis });
      }
    } catch (e) {
      setError(errorMessage(e, 'Submission failed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={ui.screen} contentContainerStyle={ui.container} keyboardShouldPersistTaps="handled">
      <Text style={ui.eyebrow}>Step 1 · Capture</Text>
      <Text style={ui.h1}>Record a community narrative</Text>
      <Text style={ui.hint}>Type a Swahili or Maa narrative. Consent is mandatory before analysis and storage.</Text>

      <Card>
        <Text style={styles.label}>Narrative language</Text>
        <View style={ui.row}>
          <ChipGroup options={NARRATIVE_LANGUAGES} value={language} onChange={setLanguage} />
        </View>

        <Text style={styles.label}>Narrative</Text>
        <Field
          style={[ui.multiline, { minHeight: 130 }]}
          multiline
          maxLength={NARRATIVE_MAX_CHARS}
          placeholder="e.g. Wazee wanasema ukeketaji ni desturi..."
          value={narrative}
          onChangeText={setNarrative}
        />

        <Text style={styles.label}>Sub-county</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}><View style={ui.row}>
          <ChipGroup options={SUB_COUNTY_NAMES} value={subCounty} onChange={setSubCounty} />
        </View></ScrollView>

        <Text style={styles.label}>Age band</Text>
        <View style={ui.rowWrap}><ChipGroup options={AGE_BANDS} value={ageBand} onChange={setAgeBand} /></View>

        <Text style={styles.label}>Gender</Text>
        <View style={ui.rowWrap}><ChipGroup options={GENDERS} value={gender} onChange={setGender} /></View>

        <Text style={styles.label}>Ground-truth label</Text>
        <View style={ui.rowWrap}><ChipGroup options={LABELS} value={label} onChange={setLabel} /></View>

        <Text style={styles.label}>Source organisation</Text>
        <Field maxLength={SOURCE_ORG_MAX_CHARS} value={sourceOrg} onChangeText={setSourceOrg} placeholder="Source organisation" />

        <View style={styles.consentBox}>
          <Switch value={consent} onValueChange={setConsent} trackColor={{ true: colors.primary, false: colors.border }} thumbColor="#fff" />
          <Text style={styles.consentText}><Text style={{ fontWeight: '700' }}>Informed consent given.</Text> The narrator understands how this is used and can withdraw at any time.</Text>
        </View>

        <ErrorText>{error}</ErrorText>

        <PrimaryButton label="Analyse & submit" busy={busy} onPress={submit} />
      </Card>

      <OutboxCard />

      {result ? (
        <ResultCard result={result} onNewEntry={resetForNext} />
      ) : (
        <Card style={styles.empty}>
          <Text style={styles.resultTitle}>{queued ? 'Saved on this phone' : 'Awaiting narrative'}</Text>
          <Text style={ui.hint}>
            {queued
              ? 'The server cannot be reached. The narrative is encrypted here and will be sent and analysed when you are online again.'
              : 'Results, markers and confidence appear here.'}
          </Text>
        </Card>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  empty: { alignItems: 'center', paddingVertical: 28 },
  label: { fontSize: 13, fontWeight: '700', color: colors.foreground, marginTop: 2 },
  consentBox: { flexDirection: 'row', gap: 10, alignItems: 'center', borderWidth: 2, borderStyle: 'dashed', borderColor: 'rgba(160,70,42,0.35)', borderRadius: 14, padding: 12, marginTop: 4 },
  consentText: { flex: 1, color: colors.foreground, fontSize: 13, lineHeight: 18 },
  cardEyebrow: { color: colors.mutedForeground, fontSize: 11, letterSpacing: 1.5, textTransform: 'uppercase', fontWeight: '700' },
  resultHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  smallBtn: { borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingVertical: 5, paddingHorizontal: 10, backgroundColor: colors.secondary },
  smallBtnText: { color: colors.foreground, fontSize: 12, fontWeight: '700' },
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
