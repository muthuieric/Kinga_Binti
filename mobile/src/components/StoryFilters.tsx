import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { can } from '@shared/auth';
import { BACKEND_LABEL, LABELS, NARRATIVE_LANGUAGES, REVIEW_STATES, SUB_COUNTY_NAMES } from '@shared/domain';
import { FILTER_NAME, isDay, typedDay, type StoryFilters as Values } from '@shared/filters';
import { optionLabel, type Key } from '@shared/i18n';
import type { ReviewState } from '@shared/types';
import { useAuth } from '../auth';
import { useT } from '../i18n';
import { colors } from '../theme';
import { Card, ChipGroup, Collapsible, ErrorText, Field, Group, SecondaryButton, ui } from './ui';

/** Typed, because a calendar would need another native module. Only a whole day is used. */
function Day({ name, value, onChange }: { name: string; value: string; onChange: (day: string) => void }) {
  const { t } = useT();
  const [text, setText] = useState(value);
  const write = (next: string) => {
    const day = typedDay(next);
    setText(day);
    const use = isDay(day) ? day : '';
    if (use !== value) onChange(use);
  };
  return (
    <Group>
      <Text style={ui.label}>{name}</Text>
      <Field accessibilityLabel={name} value={text} onChangeText={write} placeholder="2026-12-31" keyboardType="number-pad" maxLength={10} />
      <ErrorText>{text.length === 10 && !isDay(text) ? t('dateWrong') : ''}</ErrorText>
    </Group>
  );
}

export function StoryFilters({ value, onChange, search, onSearch }: {
  value: Values; onChange: (filters: Values) => void; search: string; onSearch: (text: string) => void;
}) {
  const { t } = useT();
  const role = useAuth().user?.role;
  // The server refuses these for field workers, because they would give the app's guess away.
  const maySeeAnalysis = can(role, 'seeAnalysis');
  const maySeeUnreviewed = can(role, 'seeUnreviewedGuess');
  // Clearing also empties the days that are being typed.
  const [cleared, setCleared] = useState(0);
  const active = Object.values(value).filter(Boolean).length;

  const choice = (key: keyof Values, all: Key, options: readonly string[], reviewedOnly = false) => (
    <Collapsible
      key={key}
      title={`${t(FILTER_NAME[key])}: ${value[key] ? show(key, String(value[key])) : t(all)}`}
    >
      <View style={ui.rowWrap}>
        <ChipGroup
          options={['', ...options]}
          value={String(value[key] ?? '')}
          onChange={(option) => onChange({ ...value, [key]: option })}
          format={(option) => (option ? show(key, option) : t(all))}
        />
      </View>
      {reviewedOnly && !maySeeUnreviewed ? <Text style={ui.hint}>{t('guessFilterReviewed')}</Text> : null}
    </Collapsible>
  );
  const show = (key: keyof Values, option: string) =>
    key === 'review_status' ? t(`state_${option as ReviewState}`) : optionLabel(t, option);

  return (
    <Card>
      <View>
        <Field
          accessibilityLabel={t('searchPlaceholder')}
          placeholder={t('searchPlaceholder')}
          value={search}
          onChangeText={onSearch}
          maxLength={200}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
          style={search ? { paddingRight: 52 } : null}
        />
        {search ? (
          <Pressable
            onPress={() => onSearch('')}
            style={{ position: 'absolute', right: 0, top: 0, width: 48, height: 52, alignItems: 'center', justifyContent: 'center' }}
            accessibilityRole="button"
            accessibilityLabel={`${t('delete')}: ${t('search')}`}
          >
            <Text allowFontScaling={false} style={{ fontSize: 22, color: colors.mutedForeground }}>×</Text>
          </Pressable>
        ) : null}
      </View>
      <Collapsible title={active ? t('filtersActive', { n: active }) : t('filters')}>
        {(['date_from', 'date_to'] as const).map((key) => (
          <Day key={`${key}-${cleared}`} name={t(FILTER_NAME[key])} value={value[key] ?? ''} onChange={(day) => onChange({ ...value, [key]: day })} />
        ))}
        {choice('sub_county', 'allSubCounties', SUB_COUNTY_NAMES)}
        {choice('language', 'allLanguages', NARRATIVE_LANGUAGES)}
        {maySeeAnalysis ? choice('label', 'allLabels', LABELS, true) : null}
        {maySeeAnalysis ? choice('review_status', 'allReviews', REVIEW_STATES) : null}
        {maySeeAnalysis ? choice('category', 'allCategories', Object.values(BACKEND_LABEL), true) : null}
      </Collapsible>
      {active ? <SecondaryButton label={t('clearFilters')} onPress={() => { setCleared((n) => n + 1); onChange({}); }} /> : null}
    </Card>
  );
}
