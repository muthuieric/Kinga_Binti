import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, FlatList, ListRenderItem, Platform } from 'react-native';
import { PAGE_SIZE } from '@shared/api';
import { can, guessShown, recordedLabelShown } from '@shared/auth';
import { kenyanDay, pseudonym, stanceKey, toPercent } from '@shared/domain';
import type { StoryFilters as Filters } from '@shared/filters';
import { optionLabel } from '@shared/i18n';
import type { NarrativeRecord, Role } from '@shared/types';
import { api } from '../api/client';
import { useAuth } from '../auth';
import { StoryFilters } from '../components/StoryFilters';
import { StoryText } from '../components/StoryText';
import { Card, Collapsible, EmptyState, LoadMore, LoaderHeader, Row, SecondaryButton, refreshControl, ui } from '../components/ui';
import { usePages } from '../hooks/usePages';
import { isWithdrawn, useWithdraw } from '../hooks/useWithdraw';
import { useT } from '../i18n';
import { colors, radius, space } from '../theme';

const idOf = (r: NarrativeRecord) => r.narrative_id;

const Badge = ({ label }: { label: string }) => (
  <View style={styles.badge}><Text style={styles.badgeText}>{label || '—'}</Text></View>
);

/** The same details as in the web app, with the same ones hidden from each role. */
function Details({ r, role }: { r: NarrativeRecord; role?: Role }) {
  const { t } = useT();
  const guess = guessShown(role, r.review_status);
  const rows: [string, string][] = [
    [t('ageBand'), optionLabel(t, r.age_band)],
    [t('gender'), optionLabel(t, r.gender)],
    [t('sourceOrg'), r.source_org],
    [t('origin'), t(`origin_${r.origin}`)],
    [t('consent'), t(`consent_${r.consent_status}`)],
    [
      t(r.review_label ? 'reviewRecorded' : 'groundTruth'),
      recordedLabelShown(role, r.review_status) ? optionLabel(t, r.label ?? '—') : t('guessAfterReview'),
    ],
  ];
  if (can(role, 'seeAnalysis') && r.review_label && r.review_stance)
    rows.push(
      [t('reviewAnswer'), optionLabel(t, r.review_label)],
      [t('reviewStance'), t(`stance_${r.review_stance}`)],
    );
  return (
    <View>
      {rows.map(([name, value], i) => <Row key={name} first={!i} name={name} value={value || '—'} />)}
      <Collapsible title={t('technical')}>
        <Text style={ui.hint}>{t('fullId')}</Text>
        <Text style={ui.text} selectable>{r.narrative_id}</Text>
        {guess ? (
          <>
            <Row first name={t('guessScore')} value={`${toPercent(r.prediction_score)}%`} />
            <Row name={t('stance')} value={r.discourse_stance ? t(stanceKey(r.discourse_stance)) : '—'} />
          </>
        ) : null}
      </Collapsible>
    </View>
  );
}

const NarrativeCard = memo(function NarrativeCard({ r, role, onWithdraw }: {
  r: NarrativeRecord; role?: Role; onWithdraw?: (id: string, code: string) => void;
}) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const code = pseudonym(r.narrative_id);
  const guess = guessShown(role, r.review_status);
  return (
    <Card>
      <View style={styles.top}>
        <Text style={[ui.label, styles.code]}>{code}</Text>
        <Text style={ui.hint}>{kenyanDay(r.date_collected)}</Text>
      </View>
      <View style={styles.badges}>
        <Badge label={optionLabel(t, r.language)} />
        <Badge label={r.sub_county} />
      </View>
      <StoryText text={r.narrative} code={code}>
        {guess && r.detected_markers?.length ? (
          <View style={ui.group}>
            <Text style={ui.hint}>{t('detectedMarkers')}</Text>
            <View style={styles.badges}>
              {r.detected_markers.map((m, i) => <Badge key={i} label={[m.term, m.meaning].filter(Boolean).join(' · ')} />)}
            </View>
          </View>
        ) : null}
        {guess && r.cultural_context_notes ? (
          <View style={ui.panel}>
            <Text style={ui.hint}>{t('contextNotes')}</Text>
            <Text style={ui.text}>{r.cultural_context_notes}</Text>
          </View>
        ) : null}
      </StoryText>
      {can(role, 'seeAnalysis') ? (
        <View>
          <Text style={ui.hint}>{t('reviewStatus')}: {t(`state_${r.review_status ?? 'waiting'}`)}</Text>
          <Text style={ui.hint}>
            {t('prediction')}: {guess ? optionLabel(t, r.prediction_label ?? '—') : t('guessAfterReview')}
          </Text>
        </View>
      ) : null}
      {open ? <Details r={r} role={role} /> : null}
      <SecondaryButton label={t(open ? 'close' : 'inspect')} onPress={() => setOpen(!open)} />
      {onWithdraw ? <SecondaryButton destructive label={t('withdraw')} onPress={() => onWithdraw(r.narrative_id, code)} /> : null}
    </Card>
  );
});

export default function NarrativesScreen() {
  const { t } = useT();
  const role = useAuth().user?.role;
  const [filters, setFilters] = useState<Filters>({});
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed.trim()), 400);
    return () => clearTimeout(timer);
  }, [typed]);

  const load = useCallback(
    (offset: number) => api.narratives({ ...filters, search, limit: PAGE_SIZE, offset }),
    [filters, search],
  );
  const list = usePages(load, idOf);
  const { loading, error, loaded, reload } = list;
  const rows = useMemo(() => list.rows.filter((r) => !isWithdrawn(r.narrative_id)), [list.rows, loading]);
  const filtered = !!search || Object.values(filters).some(Boolean);
  const mayWithdraw = can(role, 'withdrawConsent');
  const withdraw = useWithdraw(reload);

  const renderItem = useCallback<ListRenderItem<NarrativeRecord>>(
    ({ item }) => <NarrativeCard r={item} role={role} onWithdraw={mayWithdraw ? withdraw : undefined} />,
    [role, mayWithdraw, withdraw],
  );
  return (
    <FlatList
      style={ui.screen}
      contentContainerStyle={ui.container}
      data={rows}
      keyExtractor={idOf}
      renderItem={renderItem}
      initialNumToRender={8}
      maxToRenderPerBatch={8}
      windowSize={7}
      removeClippedSubviews={Platform.OS === 'android'}
      keyboardShouldPersistTaps="handled"
      refreshControl={refreshControl(list.refreshing, list.refresh)}
      ListFooterComponent={list.hasMore ? <LoadMore error={list.moreError} busy={list.loadingMore} onPress={list.loadMore} /> : undefined}
      ListHeaderComponent={
        <View style={{ gap: space.lg }}>
          <StoryFilters value={filters} onChange={setFilters} search={typed} onSearch={setTyped} />
          <LoaderHeader title={t('explorer')} loading={loading} empty={!loaded} error={error} onReload={reload} />
          {!loading && !error && !rows.length ? <EmptyState glyph="☰">{t(filtered ? 'noMatches' : 'noNarratives')}</EmptyState> : null}
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: space.md },
  code: { fontVariant: ['tabular-nums'], letterSpacing: 0.3 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  badge: { backgroundColor: colors.muted, paddingVertical: space.xs, paddingHorizontal: space.md, borderRadius: radius.pill },
  badgeText: { fontSize: 14, lineHeight: 20, color: colors.foreground, fontWeight: '600' },
});
