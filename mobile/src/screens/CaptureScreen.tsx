import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, Pressable, View, Text, StyleSheet, ScrollView, type ScrollViewInstance } from 'react-native';
import { randomUUID } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { can } from '@shared/auth';
import {
  CAPTURE_STEPS, CONSENT_SCRIPT, FIELD_LABEL, STEP_NAME,
  isRefusedAge, newAnswers, parseRemembered, rememberedKey, toRemembered, unanswered, type CaptureAnswers, type CaptureStep,
} from '@shared/capture';
import {
  AGE_BANDS, GENDERS, LABELS, NARRATIVE_LANGUAGES, NARRATIVE_MAX_CHARS, NARRATIVE_MIN_CHARS, SOURCE_ORG_MAX_CHARS,
  SUB_COUNTY_NAMES, UNDER_18_CONFIRMED, canRecordVoice, pseudonym, stanceKey, toCategory, toPercent,
} from '@shared/domain';
import type { Draft } from '@shared/draft';
import { explain } from '@shared/errors';
import { optionLabel, translate } from '@shared/i18n';
import type { BackendAnalysis } from '@shared/types';
import { useAuth } from '../auth';
import { OutboxCard } from '../components/OutboxCard';
import { RevealButton } from '../components/StoryText';
import { useT } from '../i18n';
import { useOnHide, useReveal } from '../lock';
import { drafts, outbox, useDraftStatus } from '../outbox';
import { useStopOnHide, useVoice } from '../useVoice';
import { Card, ChipGroup, Collapsible, ErrorText, Field, Group, PrimaryButton, SecondaryButton, ui } from '../components/ui';
import { colors, radius, space, type } from '../theme';

/** Closed at first: whoever told the story may still be looking at the screen. */
function ResultCard({ analysis: a }: { analysis: BackendAnalysis }) {
  const { t } = useT();
  const markers = a.detected_markers ?? [];
  return (
    <Card>
      <Collapsible title={t('noticed')}>
        <Text style={ui.text}>{t('prediction')}: {t(`cat_${toCategory(a.prediction_label)}`)}</Text>
        <Text style={ui.text}>{t('stance')}: {t(stanceKey(a.discourse_stance))}</Text>
        <Text style={ui.label}>{t('detectedMarkers')}</Text>
        {markers.length ? (
          <View style={ui.rowWrap}>
            {markers.map((m, i) => <Text key={i} style={styles.marker}>{m.term}{m.meaning ? ` · ${m.meaning}` : ''}</Text>)}
          </View>
        ) : <Text style={ui.text}>{t('noMarkers')}</Text>}
        <Collapsible title={t('technical')}>
          <Text style={ui.label}>{t('scoreBreakdown')}</Text>
          {Object.entries(a.confidence_breakdown ?? {}).sort((x, y) => y[1] - x[1]).map(([name, score]) => (
            <Text key={name} style={ui.text}>{t(`cat_${toCategory(name)}`)}: {toPercent(score)}%</Text>
          ))}
          {a.cultural_context_notes ? <Text style={ui.text}>{a.cultural_context_notes}</Text> : null}
        </Collapsible>
      </Collapsible>
      <Text style={ui.hint}>{t('noticedHint')}</Text>
    </Card>
  );
}

/** How far the recording is, as in the web app. The text "Step 1 of 4" says the same to a screen reader. */
function Stepper({ at }: { at: number }) {
  return (
    <View style={styles.stepper} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {CAPTURE_STEPS.map((name, i) => (
        <React.Fragment key={name}>
          {i ? <View style={[styles.line, i <= at && styles.lineDone]} /> : null}
          <View style={[styles.dot, i <= at && styles.dotDone]}>
            <Text allowFontScaling={false} style={[styles.digit, i <= at && styles.digitDone]}>{i < at ? '✓' : i + 1}</Text>
          </View>
        </React.Fragment>
      ))}
    </View>
  );
}

/** One screen of the recording: how far it is, its name, and its content. */
function StepCard({ step, title, children }: { step: CaptureStep; title?: string; children: React.ReactNode }) {
  const { t } = useT();
  const at = CAPTURE_STEPS.indexOf(step);
  return (
    <>
      <Stepper at={at} />
      <Card>
        <View style={ui.head}>
          <Text style={ui.hint}>{t('stepOf', { n: at + 1, total: CAPTURE_STEPS.length })}</Text>
          <Text style={ui.h2} accessibilityRole="header" accessibilityLiveRegion="polite">{title ?? t(STEP_NAME[step])}</Text>
        </View>
        {children}
      </Card>
    </>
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
      setError(t('draftUnreadable', { reason: explain(t, e) }));
      setBusy(false);
    }
  };
  return (
    <Card style={{ borderWidth: 1.5, borderColor: colors.warning }}>
      <Text style={ui.h2} accessibilityRole="header">{t('draftTitle')}</Text>
      <Text style={ui.text}>{t('draftFrom', { time: new Date(savedAt).toLocaleString() })}</Text>
      <ErrorText>{error}</ErrorText>
      {deleting ? (
        <>
          <Text style={ui.text}>{t('draftDeleteSure')}</Text>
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
        <Text style={ui.text}>{t('consentRefusedText')}</Text>
        <PrimaryButton label={t('askAgain')} busy={false} onPress={() => setState('asking')} />
      </StepCard>
    );
  }
  const refuse = () => { onNo(); setState('refused'); };
  return (
    <StepCard step="consent">
      {UNDER_18_CONFIRMED ? null : <View style={styles.notice}><Text style={ui.text}>{t('adultsOnly')}</Text></View>}
      <View style={ui.row} accessibilityLabel={t('scriptLanguage')}>
        {([['en', 'English'], ['sw', 'Kiswahili']] as const).map(([value, name]) => (
          <Pressable
            key={value}
            onPress={() => setScript(value)}
            style={[ui.chip, ui.half, styles.langChip, script === value && ui.chipActive]}
            accessibilityRole="radio"
            accessibilityState={{ checked: script === value }}
          >
            <Text style={[ui.chipText, script === value && ui.chipTextActive]}>{name}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={ui.label}>{t('readAloud')}</Text>
      {script === 'sw' ? <View style={styles.notice}><Text style={ui.text}>{t('scriptUnchecked')}</Text></View> : null}
      <View style={styles.script}>
        <Text style={type.script}>{translate(script, 'scriptIntro')}</Text>
        {CONSENT_SCRIPT.map(([title, text]) => (
          <View key={title} style={styles.part}>
            <Text style={ui.label} accessibilityRole="header">{translate(script, title)}</Text>
            <Text style={type.script}>{translate(script, text)}</Text>
          </View>
        ))}
        <View style={styles.part}><Text style={[type.script, styles.bold]}>{translate(script, 'scriptAsk')}</Text></View>
      </View>
      {state === 'stopping' ? (
        <>
          <Text style={[ui.text, styles.bold]} accessibilityLiveRegion="polite">{t('consentStop')}</Text>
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
      <Text style={ui.text}>{t(saved.queued ? 'savedHint' : 'savedOnServer')}</Text>
      <View style={ui.panel}>
        <Text style={ui.hint}>{t('withdrawalCode')}</Text>
        <Text style={styles.reference} selectable>{saved.code}</Text>
      </View>
      <Group>
        <Text style={ui.label}>{t('codeOptional')}</Text>
        <Text style={ui.text}>{t('codeWarning')}</Text>
      </Group>
      <PrimaryButton label={t('recordAnother')} busy={false} onPress={onRecordAnother} />
    </StepCard>
  );
}

const loadRemembered = async (userId: string) =>
  parseRemembered(await SecureStore.getItemAsync(rememberedKey(userId)).catch(() => null));

export default function CaptureScreen() {
  const { user } = useAuth();
  const { t } = useT();
  // Nobody has reviewed a story that was just recorded.
  const maySeeGuess = can(user?.role, 'seeUnreviewedGuess');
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
    void voice.discard();
  };

  const deleteStory = () => {
    clearForm(answers);
    void drafts.clear(userId).catch(() => {});
  };

  const toDetails = () => {
    if (!answers.language) return setError(t('pleaseAnswer', { fields: t('narrativeLanguage') }));
    if (text.trim().length < NARRATIVE_MIN_CHARS) return setError(t('narrativeRequired', { n: NARRATIVE_MIN_CHARS }));
    setError('');
    setStep('details');
  };

  const mayRecord = canRecordVoice(answers.language);
  const toggleRecording = () => {
    if (voice.state === 'recording') return void voice.stop(answers.language);
    if (!answers.language) return setError(t('languageFirst'));
    setError('');
    void voice.start();
  };

  const askToDelete = () => {
    const take = voice.state === 'recording';
    Alert.alert(t(take ? 'deleteTake' : 'startAgain'), t(take ? 'deleteTakeSure' : 'startAgainSure'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('withdrawYes'),
        style: 'destructive',
        onPress: () => {
          void voice.discard();
          if (!take) setText('');
          setShown(true);
          setError('');
        },
      },
    ]);
  };

  const refused = isRefusedAge(answers.age_band);
  const askToDeleteStory = () => Alert.alert(t('under18Delete'), t('consentStop'), [
    { text: t('cancel'), style: 'cancel' },
    { text: t('withdrawYes'), style: 'destructive', onPress: () => { deleteStory(); setStep('consent'); } },
  ]);

  const submit = async () => {
    // State changes too late to stop a second tap.
    if (sending.current || !consent || refused) return;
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
      setError(explain(t, e, t('submissionFailed')));
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  const label = (name: keyof CaptureAnswers) => (
    <Text style={[ui.label, missing.includes(name) && styles.labelMissing]}>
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
          {maySeeGuess && saved.analysis ? <ResultCard analysis={saved.analysis} /> : null}
        </>
      );
    }
    if (step === 'story' && consent) {
      return (
        <StepCard step="story">
          <Group>
            {label('language')}
            <View style={ui.rowWrap} pointerEvents={voice.active ? 'none' : 'auto'}>
              <ChipGroup options={NARRATIVE_LANGUAGES} value={answers.language} onChange={choose.language} format={format} />
            </View>
          </Group>
          <Group>
            <Text style={ui.label}>{t('narrative')}</Text>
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
            ) : <View style={styles.covered}><Text style={ui.text}>{t('storyHidden')}</Text></View>}
            {text ? <RevealButton shown={shown} onChange={setShown} /> : null}
          </Group>
          <Group>
            <SecondaryButton
              destructive={voice.state === 'recording'}
              label={t(voice.state === 'recording' ? 'stopRecording' : 'oralCapture')}
              disabled={!mayRecord || voice.state === 'starting' || voice.transcript === 'busy'}
              hint={mayRecord ? undefined : t('maaTypeStory')}
              onPress={toggleRecording}
            />
            <Text style={mayRecord ? ui.hint : ui.text} accessibilityLiveRegion="polite">
              {!mayRecord ? t('maaTypeStory') : voice.transcript === 'busy' ? t('transcribing') : voice.transcript === 'done' ? t('transcribed') : voice.transcript === 'empty' ? t('noSpeech') : t('recordingPrivacy')}
            </Text>
          </Group>
          <ErrorText>{mayRecord ? voice.error : ''}</ErrorText>
          {mayRecord && voice.retry ? <SecondaryButton label={t('transcribeAgain')} disabled={voice.active} onPress={voice.retry} /> : null}
          {voice.state === 'recording' || (!voice.active && (text || voice.retry)) ? (
            <SecondaryButton label={t(voice.state === 'recording' ? 'deleteTake' : 'startAgain')} onPress={askToDelete} />
          ) : null}
          <ErrorText>{error}</ErrorText>
          <View style={ui.row}>
            <View style={ui.half}><SecondaryButton label={t('back')} disabled={voice.active} onPress={() => setStep('consent')} /></View>
            <View style={ui.half}><PrimaryButton label={t('next')} busy={false} disabled={voice.active} onPress={toDetails} /></View>
          </View>
          <DraftNote />
        </StepCard>
      );
    }
    if (step === 'details' && consent) {
      return (
        <StepCard step="details">
          <Group>
            {label('age_band')}
            <View style={ui.rowWrap}><ChipGroup options={AGE_BANDS} value={answers.age_band as (typeof AGE_BANDS)[number] | ''} onChange={choose.age_band} format={format} /></View>
          </Group>
          {refused ? (
            <View style={[styles.notice, styles.alert]} accessibilityLiveRegion="assertive">
              <Text style={[ui.text, styles.bold]}>{t('under18Title')}</Text>
              <Text style={ui.text}>{t('under18Text')}</Text>
              <SecondaryButton destructive label={t('under18Delete')} onPress={askToDeleteStory} />
            </View>
          ) : null}
          <Group>
            {label('gender')}
            <View style={ui.rowWrap}><ChipGroup options={GENDERS} value={answers.gender as (typeof GENDERS)[number] | ''} onChange={choose.gender} format={format} /></View>
          </Group>
          <Group>
            {label('sub_county')}
            <View style={ui.rowWrap}><ChipGroup options={SUB_COUNTY_NAMES} value={answers.sub_county as (typeof SUB_COUNTY_NAMES)[number] | ''} onChange={choose.sub_county} /></View>
          </Group>
          <Group>
            {label('source_org')}
            <Field accessibilityLabel={t('sourceOrg')} editable={!busy} maxLength={SOURCE_ORG_MAX_CHARS} value={answers.source_org} onChangeText={choose.source_org} />
          </Group>
          <Group>
            {label('label')}
            <View style={ui.rowWrap}><ChipGroup options={LABELS} value={answers.label} onChange={choose.label} format={format} /></View>
          </Group>
          <ErrorText>{error}</ErrorText>
          <View style={ui.row}>
            <View style={ui.half}><SecondaryButton label={t('back')} disabled={busy} onPress={() => setStep('story')} /></View>
            <View style={ui.half}><PrimaryButton label={t('saveNarrative')} busy={busy} disabled={busy || refused} onPress={submit} /></View>
          </View>
          <DraftNote />
        </StepCard>
      );
    }
    return (
      <ConsentStep
        hasStory={!!text.trim()}
        onYes={() => { setConsent((c) => c ?? { id: randomUUID(), at: new Date().toISOString() }); setStep('story'); }}
        onNo={deleteStory}
      />
    );
  };

  return (
    <ScrollView ref={scroll} style={ui.screen} contentContainerStyle={ui.container} keyboardShouldPersistTaps="handled">
      <Text style={ui.h1} accessibilityRole="header">{t('captureTitle')}</Text>
      {draftFrom === undefined ? null : screen()}
      <OutboxCard />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.sm },
  dot: { width: 32, height: 32, borderRadius: 16, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  dotDone: { borderColor: colors.primary, backgroundColor: colors.primary },
  digit: { fontSize: 15, fontWeight: '700', color: colors.mutedForeground },
  digitDone: { color: colors.primaryForeground },
  line: { flex: 1, height: 2, borderRadius: 1, backgroundColor: colors.border },
  lineDone: { backgroundColor: colors.primary },
  langChip: { alignItems: 'center' },
  script: { gap: space.lg, borderRadius: radius.field, padding: space.lg, backgroundColor: colors.muted },
  part: { gap: space.xs, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: space.lg },
  bold: { fontWeight: '700' },
  notice: { borderWidth: 1.5, borderColor: colors.warning, borderRadius: radius.field, paddingVertical: space.md, paddingHorizontal: 14, gap: space.xs },
  alert: { borderWidth: 2, borderColor: colors.destructive },
  covered: { minHeight: 160, borderRadius: radius.field, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', padding: space.lg, backgroundColor: colors.muted },
  reference: { ...type.section, fontFamily: undefined, fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: 0.5 },
  labelMissing: { color: colors.destructive },
  marker: { ...type.meta, color: colors.foreground, backgroundColor: colors.highlight, borderRadius: 10, overflow: 'hidden', paddingVertical: 6, paddingHorizontal: space.md },
});
