import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Pressable, View, Text, StyleSheet, ScrollView, type ScrollViewInstance } from 'react-native';
import { randomUUID } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { can } from '@shared/auth';
import {
  CAPTURE_STEPS, CONSENT_SCRIPT, FIELD_LABEL, STEP_NAME, UNDER_18,
  newAnswers, parseRemembered, rememberedKey, toRemembered, unanswered, type CaptureAnswers, type CaptureStep,
} from '@shared/capture';
import {
  AGE_BANDS, GENDERS, LABELS, NARRATIVE_LANGUAGES, NARRATIVE_MAX_CHARS, NARRATIVE_MIN_CHARS, SOURCE_ORG_MAX_CHARS,
  SUB_COUNTY_NAMES, pseudonym, toCategory, toPercent,
} from '@shared/domain';
import type { Draft } from '@shared/draft';
import { errorMessage } from '@shared/http';
import { optionLabel, translate } from '@shared/i18n';
import type { BackendAnalysis } from '@shared/types';
import { useAuth } from '../auth';
import { OutboxCard } from '../components/OutboxCard';
import { RevealButton } from '../components/StoryText';
import { useT } from '../i18n';
import { useOnHide, useReveal } from '../lock';
import { drafts, outbox, useDraftStatus } from '../outbox';
import { useStopOnHide, useVoice } from '../useVoice';
import { Card, ChipGroup, ErrorText, Field, PrimaryButton, SecondaryButton, ui } from '../components/ui';
import { colors } from '../theme';

/** Memoised so typing in the form does not re-render the analysis. */
const ResultCard = memo(function ResultCard({ analysis }: { analysis: BackendAnalysis }) {
  const { t } = useT();
  const breakdown = useMemo(
    () => Object.entries(analysis.confidence_breakdown || {}).sort((a, b) => b[1] - a[1]),
    [analysis],
  );
  return (
    <Card>
      <Text style={styles.cardEyebrow}>{t('predictedPattern')}</Text>
      <Text style={styles.resultTitle}>{t(`cat_${toCategory(analysis.prediction_label)}`)}</Text>
      <Text style={styles.score}>{toPercent(analysis.prediction_score)}% {t('confidence')}</Text>
      <Text style={styles.meta}>{t('stance')}: {analysis.discourse_stance || '—'}</Text>
      {breakdown.length ? (
        <View style={{ marginTop: 6, gap: 6 }}>
          <Text style={styles.label}>{t('scoreBreakdown')}</Text>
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
          <Text style={styles.label}>{t('detectedMarkers')}</Text>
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

/** One screen of the recording: how far it is, its name, and its content. */
function StepCard({ step, title, children }: { step: CaptureStep; title?: string; children: React.ReactNode }) {
  const { t } = useT();
  const at = CAPTURE_STEPS.indexOf(step);
  return (
    <Card>
      <Text style={ui.hint}>{t('stepOf', { n: at + 1, total: CAPTURE_STEPS.length })}</Text>
      <View style={styles.progress} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {CAPTURE_STEPS.map((name, i) => <View key={name} style={[styles.bar, i <= at && styles.barDone]} />)}
      </View>
      <Text style={styles.step} accessibilityRole="header" accessibilityLiveRegion="polite">{title ?? t(STEP_NAME[step])}</Text>
      {children}
    </Card>
  );
}

/** Shows no text of the draft, because anyone may be looking. */
function DraftPrompt({ userId, savedAt, onResume, onDelete }: {
  userId: string; savedAt: string; onResume: (draft: Draft) => void; onDelete: () => Promise<void>;
}) {
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const attempt = async (work: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (e) {
      setError(t('draftUnreadable', { reason: errorMessage(e, '') }));
      setBusy(false);
    }
  };
  return (
    <Card style={{ borderWidth: 2, borderColor: colors.warning }}>
      <Text style={styles.step} accessibilityRole="header">{t('draftTitle')}</Text>
      <Text style={styles.text}>{t('draftFrom', { time: new Date(savedAt).toLocaleString() })}</Text>
      <ErrorText>{error}</ErrorText>
      {deleting ? (
        <>
          <Text style={styles.text}>{t('draftDeleteSure')}</Text>
          <SecondaryButton destructive label={t('withdrawYes')} disabled={busy} onPress={() => void attempt(onDelete)} />
          <SecondaryButton label={t('cancel')} onPress={() => setDeleting(false)} />
        </>
      ) : (
        <>
          <PrimaryButton label={t('draftResume')} busy={busy} onPress={() => void attempt(async () => onResume(await drafts.read(userId)))} />
          <SecondaryButton label={t('draftDelete')} disabled={busy} onPress={() => setDeleting(true)} />
        </>
      )}
    </Card>
  );
}

/** Nothing can be written or recorded before the narrator has said yes. */
function ConsentStep({ hasStory, onYes, onNo }: { /** Whether a no deletes something. */ hasStory: boolean; onYes: () => void; onNo: () => void }) {
  const { t, lang } = useT();
  const [script, setScript] = useState<'en' | 'sw'>(lang === 'en' ? 'en' : 'sw');
  const [state, setState] = useState<'asking' | 'stopping' | 'refused'>('asking');
  if (state === 'refused') {
    return (
      <StepCard step="consent" title={t('consentRefused')}>
        <Text style={styles.text}>{t('consentRefusedText')}</Text>
        <PrimaryButton label={t('askAgain')} busy={false} onPress={() => setState('asking')} />
      </StepCard>
    );
  }
  const refuse = () => { onNo(); setState('refused'); };
  return (
    <StepCard step="consent">
      <View style={ui.row} accessibilityLabel={t('scriptLanguage')}>
        {([['en', 'English'], ['sw', 'Kiswahili']] as const).map(([value, name]) => (
          <Pressable
            key={value}
            onPress={() => setScript(value)}
            style={[ui.chip, styles.langChip, script === value && ui.chipActive]}
            accessibilityRole="radio"
            accessibilityState={{ checked: script === value }}
          >
            <Text style={[ui.chipText, script === value && ui.chipTextActive]}>{name}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.label}>{t('readAloud')}</Text>
      {script === 'sw' ? <View style={styles.notice}><Text style={styles.text}>{t('scriptUnchecked')}</Text></View> : null}
      <View style={styles.script}>
        <Text style={styles.scriptText}>{translate(script, 'scriptIntro')}</Text>
        {CONSENT_SCRIPT.map(([title, text]) => (
          <View key={title}>
            <Text style={styles.label} accessibilityRole="header">{translate(script, title)}</Text>
            <Text style={styles.scriptText}>{translate(script, text)}</Text>
          </View>
        ))}
        <Text style={[styles.scriptText, styles.bold]}>{translate(script, 'scriptAsk')}</Text>
      </View>
      {state === 'stopping' ? (
        <>
          <Text style={[styles.text, styles.bold]} accessibilityLiveRegion="polite">{t('consentStop')}</Text>
          <SecondaryButton destructive label={t('withdrawYes')} onPress={refuse} />
          <SecondaryButton label={t('cancel')} onPress={() => setState('asking')} />
        </>
      ) : (
        <>
          <PrimaryButton label={translate(script, 'consentYes')} busy={false} onPress={onYes} />
          <SecondaryButton label={translate(script, 'consentNo')} onPress={() => (hasStory ? setState('stopping') : refuse())} />
        </>
      )}
    </StepCard>
  );
}

function DraftNote() {
  const { t } = useT();
  const status = useDraftStatus();
  if (status === 'none') return null;
  return <Text style={[ui.hint, status === 'failed' && { color: colors.destructive }]}>{t(status === 'failed' ? 'draftFailed' : 'draftSaved')}</Text>;
}

type Saved = { code: string; queued: boolean; analysis: BackendAnalysis | null };

/** Never says what the keywords suggest: the narrator may be watching. */
function SavedStep({ saved, onRecordAnother }: { saved: Saved; onRecordAnother: () => void }) {
  const { t } = useT();
  return (
    <StepCard step="saved" title={t(saved.queued ? 'savedTitle' : 'saved')}>
      <Text style={styles.text}>{t(saved.queued ? 'savedHint' : 'savedOnServer')}</Text>
      <View style={styles.code}>
        <Text style={ui.hint}>{t('withdrawalCode')}</Text>
        <Text style={styles.reference} selectable>{saved.code}</Text>
      </View>
      <Text style={styles.label}>{t('codeOptional')}</Text>
      <Text style={styles.text}>{t('codeWarning')}</Text>
      <PrimaryButton label={t('recordAnother')} busy={false} onPress={onRecordAnother} />
    </StepCard>
  );
}

const loadRemembered = async (userId: string) =>
  parseRemembered(await SecureStore.getItemAsync(rememberedKey(userId)).catch(() => null));

export default function CaptureScreen() {
  const { user } = useAuth();
  const { t } = useT();
  const maySeeAnalysis = can(user?.role, 'seeAnalysis');
  const userId = user?.id ?? '';
  /** Undefined until it is known whether there is a draft. */
  const [draftFrom, setDraftFrom] = useState<string | null>();
  const [step, setStep] = useState<CaptureStep>('consent');
  /** The ID of the story and when the narrator said yes. Nothing can be entered without it. */
  const [consent, setConsent] = useState<{ id: string; at: string } | null>(null);
  const [text, setText] = useState('');
  const [answers, setAnswers] = useState(() => newAnswers(parseRemembered(null)));
  const [missing, setMissing] = useState<(keyof CaptureAnswers)[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState<Saved | null>(null);
  // Whoever is writing sees the text; after the app was covered it stays covered.
  const [shown, setShown] = useReveal(true);
  const sending = useRef(false);
  const scroll = useRef<ScrollViewInstance>(null);
  const voice = useVoice((spoken) => setText((prev) => (prev ? `${prev} ${spoken}` : spoken)));
  useStopOnHide(voice, answers.language);

  useEffect(() => {
    let current = true;
    void drafts.find(userId).catch(() => null).then((at) => { if (current) setDraftFrom(at); });
    void loadRemembered(userId).then((last) =>
      // Whatever was chosen in the meantime stays.
      setAnswers((a) => ({ ...a, language: a.language || last.language, sub_county: a.sub_county || last.sub_county })));
    return () => { current = false; };
  }, [userId]);

  useEffect(() => {
    if (!consent || step === 'saved') return;
    drafts.save(userId, { id: consent.id, consent_at: consent.at, step: step === 'details' ? 'details' : 'story', text, answers });
  }, [userId, consent, step, text, answers]);

  // The system may end an app in the background without another word.
  useEffect(() => {
    const change = AppState.addEventListener('change', (next) => { if (next !== 'active') void drafts.flush(); });
    return () => { change.remove(); void drafts.flush(); };
  }, []);
  useOnHide(() => void drafts.flush());

  useEffect(() => scroll.current?.scrollTo({ y: 0, animated: false }), [step]);

  // Stable, so that typing does not re-render every chip.
  const choose = useMemo(() => {
    const setter = <K extends keyof CaptureAnswers>(name: K) => (value: CaptureAnswers[K]) => {
      setAnswers((a) => ({ ...a, [name]: value }));
      setMissing((m) => m.filter((x) => x !== name));
      setError('');
    };
    return {
      language: setter('language'), age_band: setter('age_band'), gender: setter('gender'),
      sub_county: setter('sub_county'), source_org: setter('source_org'), label: setter('label'),
    };
  }, []);
  const format = useCallback((option: string) => optionLabel(t, option), [t]);

  /** Nothing about this narrator may be left for the next one. */
  const clearForm = (last: CaptureAnswers) => {
    setConsent(null);
    setText('');
    setAnswers(newAnswers(last));
    setMissing([]);
    setError('');
  };

  const toDetails = () => {
    if (!answers.language) return setError(t('pleaseAnswer', { fields: t('narrativeLanguage') }));
    if (text.trim().length < NARRATIVE_MIN_CHARS) return setError(t('narrativeRequired', { n: NARRATIVE_MIN_CHARS }));
    setError('');
    setStep('details');
  };

  const toggleRecording = () => {
    if (voice.state === 'recording') return void voice.stop(answers.language);
    if (!answers.language) return setError(t('languageFirst'));
    setError('');
    void voice.start();
  };

  const submit = async () => {
    // State changes too late to stop a second tap.
    if (sending.current || !consent) return;
    setError('');
    const open = unanswered(answers);
    setMissing(open);
    if (open.length) return setError(t('pleaseAnswer', { fields: open.map((x) => t(FIELD_LABEL[x])).join(', ') }));
    sending.current = true;
    setBusy(true);
    try {
      const outcome = await outbox.submit({
        ...answers, narrative: text.trim(), consent_given: true, narrative_id: consent.id, recorded_at: consent.at,
      });
      // Failing only means choosing them again next time.
      await SecureStore.setItemAsync(rememberedKey(userId), toRemembered(answers)).catch(() => {});
      setSaved({
        code: pseudonym(consent.id),
        queued: outcome.status === 'queued',
        analysis: outcome.status === 'sent' ? outcome.response.analysis : null,
      });
      setStep('saved');
      clearForm(answers);
      await drafts.clear(userId).catch(() => {});
    } catch (e) {
      setError(errorMessage(e, t('submissionFailed')));
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  const label = (name: keyof CaptureAnswers) => (
    <Text style={[styles.label, missing.includes(name) && styles.labelMissing]}>
      {t(FIELD_LABEL[name])}{missing.includes(name) ? ` — ${t('choose')}` : ''}
    </Text>
  );

  const screen = () => {
    if (draftFrom) {
      return (
        <DraftPrompt
          userId={userId}
          savedAt={draftFrom}
          onResume={(draft) => {
            setConsent({ id: draft.id, at: draft.consent_at });
            setText(draft.text);
            setAnswers(draft.answers);
            setStep(draft.step);
            setDraftFrom(null);
          }}
          onDelete={async () => { await drafts.clear(userId); setDraftFrom(null); }}
        />
      );
    }
    if (step === 'saved' && saved) {
      return (
        <>
          <SavedStep saved={saved} onRecordAnother={() => { setSaved(null); setStep('consent'); }} />
          {maySeeAnalysis && saved.analysis ? <ResultCard analysis={saved.analysis} /> : null}
        </>
      );
    }
    if (step === 'story' && consent) {
      return (
        <StepCard step="story">
          {label('language')}
          <View style={ui.rowWrap} pointerEvents={voice.active ? 'none' : 'auto'}>
            <ChipGroup options={NARRATIVE_LANGUAGES} value={answers.language} onChange={choose.language} format={format} />
          </View>
          <Text style={styles.label}>{t('narrative')}</Text>
          {shown || !text ? (
            <Field
              accessibilityLabel={t('narrative')}
              style={[ui.multiline, { minHeight: 160 }]}
              multiline
              maxLength={NARRATIVE_MAX_CHARS}
              placeholder={t('narrativePlaceholder')}
              value={text}
              onChangeText={(next) => { setError(''); setShown(true); setText(next); }}
              autoComplete="off"
              importantForAutofill="no"
              spellCheck={false}
            />
          ) : <View style={styles.covered}><Text style={styles.text}>{t('storyHidden')}</Text></View>}
          {text ? <RevealButton shown={shown} onChange={setShown} /> : null}
          <SecondaryButton
            destructive={voice.state === 'recording'}
            label={t(voice.state === 'recording' ? 'stopRecording' : 'oralCapture')}
            disabled={voice.state === 'starting' || voice.transcript === 'busy'}
            onPress={toggleRecording}
          />
          <Text style={ui.hint} accessibilityLiveRegion="polite">
            {voice.transcript === 'busy' ? t('transcribing') : voice.transcript === 'done' ? t('transcribed') : voice.transcript === 'empty' ? t('noSpeech') : t('recordingPrivacy')}
          </Text>
          <ErrorText>{voice.error}</ErrorText>
          {voice.retry ? <SecondaryButton label={t('transcribeAgain')} disabled={voice.active} onPress={voice.retry} /> : null}
          <ErrorText>{error}</ErrorText>
          <View style={ui.row}>
            <View style={styles.half}><SecondaryButton label={t('back')} disabled={voice.active} onPress={() => setStep('consent')} /></View>
            <View style={styles.half}><PrimaryButton label={t('next')} busy={false} disabled={voice.active} onPress={toDetails} /></View>
          </View>
          <DraftNote />
        </StepCard>
      );
    }
    if (step === 'details' && consent) {
      return (
        <StepCard step="details">
          {label('age_band')}
          <View style={ui.rowWrap}><ChipGroup options={AGE_BANDS} value={answers.age_band as (typeof AGE_BANDS)[number] | ''} onChange={choose.age_band} format={format} /></View>
          {answers.age_band === UNDER_18 ? (
            <View style={[styles.notice, styles.alert]} accessibilityLiveRegion="assertive">
              <Text style={[styles.text, styles.bold]}>{t('under18Title')}</Text>
              <Text style={styles.text}>{t('under18Text')}</Text>
            </View>
          ) : null}
          {label('gender')}
          <View style={ui.rowWrap}><ChipGroup options={GENDERS} value={answers.gender as (typeof GENDERS)[number] | ''} onChange={choose.gender} format={format} /></View>
          {label('sub_county')}
          <View style={ui.rowWrap}><ChipGroup options={SUB_COUNTY_NAMES} value={answers.sub_county as (typeof SUB_COUNTY_NAMES)[number] | ''} onChange={choose.sub_county} /></View>
          {label('source_org')}
          <Field accessibilityLabel={t('sourceOrg')} editable={!busy} maxLength={SOURCE_ORG_MAX_CHARS} value={answers.source_org} onChangeText={choose.source_org} />
          {label('label')}
          <View style={ui.rowWrap}><ChipGroup options={LABELS} value={answers.label} onChange={choose.label} format={format} /></View>
          <ErrorText>{error}</ErrorText>
          <View style={ui.row}>
            <View style={styles.half}><SecondaryButton label={t('back')} disabled={busy} onPress={() => setStep('story')} /></View>
            <View style={styles.half}><PrimaryButton label={t('saveNarrative')} busy={busy} onPress={submit} /></View>
          </View>
          <DraftNote />
        </StepCard>
      );
    }
    return (
      <ConsentStep
        hasStory={!!text.trim()}
        onYes={() => { setConsent((c) => c ?? { id: randomUUID(), at: new Date().toISOString() }); setStep('story'); }}
        onNo={() => { clearForm(answers); void drafts.clear(userId).catch(() => {}); }}
      />
    );
  };

  return (
    <ScrollView ref={scroll} style={ui.screen} contentContainerStyle={ui.container} keyboardShouldPersistTaps="handled">
      <Text style={ui.h2} accessibilityRole="header">{t('captureTitle')}</Text>
      {draftFrom === undefined ? null : screen()}
      <OutboxCard />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  progress: { flexDirection: 'row', gap: 6 },
  bar: { flex: 1, height: 8, borderRadius: 999, backgroundColor: 'rgba(53, 37, 28, 0.2)' },
  barDone: { backgroundColor: colors.primary },
  half: { flex: 1 },
  langChip: { flex: 1, alignItems: 'center' },
  script: { gap: 12, borderRadius: 14, padding: 14, backgroundColor: colors.muted },
  scriptText: { fontSize: 18, lineHeight: 27, color: colors.foreground },
  bold: { fontWeight: '700' },
  notice: { borderWidth: 2, borderColor: colors.warning, borderRadius: 14, padding: 12, gap: 4 },
  alert: { borderColor: colors.destructive },
  code: { gap: 4, borderRadius: 14, padding: 14, backgroundColor: colors.muted },
  covered: { minHeight: 160, borderRadius: 14, borderWidth: 1, borderColor: colors.input, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.muted },
  step: { fontSize: 24, fontWeight: '700', color: colors.foreground },
  text: { fontSize: 16, lineHeight: 24, color: colors.foreground },
  reference: { fontSize: 22, fontWeight: '700', color: colors.foreground },
  labelMissing: { color: colors.destructive },
  label: { fontSize: 16, fontWeight: '700', color: colors.foreground, marginTop: 2 },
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
