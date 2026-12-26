import React, { useCallback, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LABELS, REVIEW_NOTES_MAX_CHARS, STANCES, kenyanDay, pseudonym } from '@shared/domain';
import { explain } from '@shared/errors';
import { HttpError } from '@shared/http';
import { optionLabel } from '@shared/i18n';
import type { QueueItem, ReviewResult, ReviewState, Stance } from '@shared/types';
import { api } from '../api/client';
import { StoryText } from '../components/StoryText';
import { Card, ChipGroup, EmptyState, ErrorText, Field, Group, LoaderHeader, PrimaryButton, Row, SecondaryButton, ui } from '../components/ui';
import { useFocusLoader } from '../hooks/useFocusLoader';
import { useT } from '../i18n';
import { colors, radius, space } from '../theme';

/** Shown only after the reviewer has answered. */
function Outcome({ result, onChange, onNext }: { result: ReviewResult; onChange: () => void; onNext: () => void }) {
  const { t } = useT();
  const { agrees, colleague_agrees: colleague } = result;
  return (
    <Card>
      <View style={ui.group} accessibilityLiveRegion="polite">
        <Text style={ui.h2} accessibilityRole="header">{t('reviewSaved')}</Text>
        <Text style={ui.text}>{t(agrees === null ? 'reviewUnsure' : agrees ? 'reviewAgreed' : 'reviewDiffered')}</Text>
      </View>
      {colleague === null ? null : (
        <Text style={colleague ? [ui.panel, ui.text] : ui.notice}>{t(colleague ? 'reviewColleagueSame' : 'reviewColleagueDiffers')}</Text>
      )}
      <View style={ui.rows}>
        <Row first name={t('reviewYours')} value={optionLabel(t, result.label)} />
        <Row name={t('reviewGuess')} value={optionLabel(t, result.model_guess_snapshot.label)} />
        <Row name={t('reviewRecorded')} value={optionLabel(t, result.recorded_label)} />
      </View>
      <PrimaryButton label={t('reviewNext')} busy={false} onPress={onNext} />
      {colleague === false ? null : <SecondaryButton label={t('reviewChange')} onPress={onChange} />}
    </Card>
  );
}

/** One line each, because every answer needs its explanation. */
function StanceChoice({ value, onChange }: { value: Stance | ''; onChange: (stance: Stance) => void }) {
  const { t } = useT();
  return (
    <View style={ui.group} accessibilityRole="radiogroup">
      {STANCES.map((stance) => {
        const active = stance === value;
        return (
          <Pressable
            key={stance}
            onPress={() => onChange(stance)}
            accessibilityRole="radio"
            accessibilityState={{ checked: active }}
            style={({ pressed }) => [styles.stance, active && ui.chipActive, pressed && ui.pressed]}
          >
            <Text style={[ui.label, active && styles.active]}>{t(`stance_${stance}`)}</Text>
            <Text style={[ui.hint, active && styles.active]}>{t(`stance_${stance}_hint`)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Story({ item, onSkip, onNext }: {
  item: QueueItem; onSkip: () => void; /** With the status that was saved, if any. */ onNext: (status?: ReviewState) => void;
}) {
  const { t } = useT();
  const [label, setLabel] = useState('');
  const [stance, setStance] = useState<Stance | ''>('');
  const [notes, setNotes] = useState(item.notes ?? '');
  const [result, setResult] = useState<ReviewResult | null>(null);
  const [changing, setChanging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Someone else has reviewed it, or consent was withdrawn.
  const [gone, setGone] = useState(false);

  const save = async () => {
    setError('');
    if (!label || !stance) {
      const missing = [!label && t('groundTruthAnnotation'), !stance && t('reviewStance')];
      setError(t('pleaseAnswer', { fields: missing.filter(Boolean).join(' ') }));
      return;
    }
    setBusy(true);
    try {
      const saved = await api.review(item.narrative_id, { label, stance, notes, version: result?.version ?? item.version });
      // A change is no longer the independent answer, so there is nothing to say about the colleague.
      setResult(result ? { ...saved, colleague_agrees: null } : saved);
      setChanging(false);
    } catch (e) {
      setError(`${t('reviewNotSaved')} ${explain(t, e)}`);
      setGone(e instanceof HttpError && [403, 404, 409].includes(e.status));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Card>
        <Text style={ui.hint}>{item.sub_county} · {optionLabel(t, item.language)} · {kenyanDay(item.date_collected)}</Text>
        <StoryText text={item.narrative} code={pseudonym(item.narrative_id)} />
      </Card>
      {result && !changing ? (
        <Outcome result={result} onChange={() => setChanging(true)} onNext={() => onNext(result.status)} />
      ) : (
        <Card style={{ gap: space.xxl }}>
          <Group>
            <Text style={ui.label}>{t('groundTruthAnnotation')}</Text>
            <View style={ui.rowWrap} pointerEvents={busy ? 'none' : 'auto'}>
              <ChipGroup options={LABELS} value={label} onChange={setLabel} format={(o) => optionLabel(t, o)} />
            </View>
          </Group>
          <Group>
            <Text style={ui.label}>{t('reviewStance')}</Text>
            <View pointerEvents={busy ? 'none' : 'auto'}><StanceChoice value={stance} onChange={setStance} /></View>
            {stance === 'harm_reported' ? <Text style={ui.notice} accessibilityLiveRegion="polite">{t('reviewDanger')}</Text> : null}
          </Group>
          <Group>
            <Text style={ui.label}>{t('reviewNotes')}</Text>
            <Text style={ui.hint}>{t('reviewNotesHint')}</Text>
            <Field
              accessibilityLabel={t('reviewNotes')}
              style={[ui.multiline, { minHeight: 80 }]}
              multiline
              editable={!busy}
              maxLength={REVIEW_NOTES_MAX_CHARS}
              value={notes}
              onChangeText={setNotes}
            />
          </Group>
          <View style={{ gap: space.md }}>
            <ErrorText>{error}</ErrorText>
            {gone ? null : <PrimaryButton label={t('reviewSave')} busy={busy} onPress={() => void save()} />}
            <SecondaryButton label={t(gone ? 'reviewNext' : 'reviewSkip')} disabled={busy} onPress={gone ? () => onNext() : onSkip} />
          </View>
        </Card>
      )}
    </>
  );
}

const STATES = ['waiting', 'flagged'] as const;
type QueueState = (typeof STATES)[number];

/** Blind, as in the web app: the server sends neither the app's guess nor what was recorded. */
export default function ReviewScreen() {
  const { t } = useT();
  // `round` loads the queue again after a review, which removed a story from it.
  const [at, setAt] = useState<{ state: QueueState; skipped: number; round: number }>({ state: 'waiting', skipped: 0, round: 0 });
  const load = useCallback(() => api.reviewQueue(at.state, at.skipped), [at]);
  const { data: queue, error, loading, reload } = useFocusLoader(load);
  const item = queue?.items[0];

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {/* Each story starts at the top. */}
      <ScrollView key={`${at.state}-${at.skipped}-${at.round}`} style={ui.screen} contentContainerStyle={ui.container} keyboardShouldPersistTaps="handled">
        <LoaderHeader title={t('review')} loading={loading} empty={!queue} error={error} onReload={reload} />
        <Text style={ui.hint}>{t('reviewDesc')}</Text>
        <View style={ui.rowWrap} accessibilityRole="radiogroup" accessibilityLabel={t('reviewWhich')}>
          <ChipGroup
            options={STATES}
            value={at.state}
            onChange={(state) => setAt((a) => ({ state, skipped: 0, round: a.round + 1 }))}
            format={(state) => t(`state_${state}`)}
          />
        </View>
        {queue?.total ? <Text style={ui.label}>{t('reviewLeft', { n: queue.total })}</Text> : null}
        {queue?.own ? <Text style={[ui.panel, ui.text]}>{t('reviewOwn', { n: queue.own })}</Text> : null}
        {item ? (
          <Story
            key={item.narrative_id}
            item={item}
            onSkip={() => setAt((a) => ({ ...a, skipped: a.skipped + 1 }))}
            onNext={(status) => setAt((a) => ({
              ...a,
              // Still in the queue if it was set aside again.
              skipped: a.skipped + (status === a.state ? 1 : 0),
              round: a.round + 1,
            }))}
          />
        ) : null}
        {queue && !item ? (
          <>
            <EmptyState glyph="✓">{`${t('reviewDone')} ${at.skipped ? t('reviewSkipped', { n: at.skipped }) : ''}`.trim()}</EmptyState>
            {at.skipped ? <SecondaryButton label={t('reviewBackToSkipped')} onPress={() => setAt((a) => ({ ...a, skipped: 0, round: a.round + 1 }))} /> : null}
          </>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  stance: { minHeight: 56, justifyContent: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: radius.field, paddingVertical: space.md, paddingHorizontal: 14, backgroundColor: colors.card },
  active: { color: colors.primaryForeground },
});
