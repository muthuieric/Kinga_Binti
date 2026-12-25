import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, FlatList, ListRenderItem, Platform, Alert } from 'react-native';
import { PAGE_SIZE } from '@shared/api';
import { can, guessShown } from '@shared/auth';
import { kenyanDay, pseudonym, toCategory } from '@shared/domain';
import { explain } from '@shared/errors';
import { optionLabel } from '@shared/i18n';
import type { NarrativeRecord, Role } from '@shared/types';
import { api } from '../api/client';
import { useAuth } from '../auth';
import { Card, EmptyState, ErrorText, LoaderHeader, PrimaryButton, SecondaryButton, refreshControl, ui } from '../components/ui';
import { StoryText } from '../components/StoryText';
import { useFocusLoader } from '../hooks/useFocusLoader';
import { useT } from '../i18n';
import { colors, radius, space } from '../theme';

const loadNarratives = () => api.narratives({ limit: PAGE_SIZE });
const keyExtractor = (r: NarrativeRecord, i: number) => r.narrative_id || String(i);

const Badge = ({ label }: { label: string }) => (
  <View style={styles.badge}><Text style={styles.badgeText}>{label || '—'}</Text></View>
);

const NarrativeCard = memo(function NarrativeCard({ r, role, onWithdraw }: {
  r: NarrativeRecord; role?: Role; onWithdraw?: (r: NarrativeRecord) => void;
}) {
  const { t } = useT();
  const code = pseudonym(r.narrative_id);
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
      <StoryText text={r.narrative} code={code} />
      {can(role, 'seeAnalysis') ? (
        <Text style={ui.hint}>
          {t('prediction')}: {t(guessShown(role, r.review_status) ? `cat_${toCategory(r.prediction_label)}` : 'guessAfterReview')}
        </Text>
      ) : null}
      {onWithdraw ? <SecondaryButton destructive label={t('withdraw')} onPress={() => onWithdraw(r)} /> : null}
    </Card>
  );
});

/** The pages after the first one. Starts again whenever the first page is reloaded. */
function useOlderNarratives(first: NarrativeRecord[] | null) {
  const { t } = useT();
  const [pages, setPages] = useState<NarrativeRecord[][]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState('');
  const current = useRef(first);
  useEffect(() => {
    current.current = first;
    setPages([]);
    setLoadingMore(false);
    setMoreError('');
  }, [first]);

  const loadMore = async () => {
    setLoadingMore(true);
    setMoreError('');
    try {
      const page = await api.narratives({ limit: PAGE_SIZE, offset: (pages.length + 1) * PAGE_SIZE });
      if (current.current === first) setPages((p) => [...p, page]);
    } catch (e) {
      if (current.current === first) setMoreError(explain(t, e));
    } finally {
      if (current.current === first) setLoadingMore(false);
    }
  };

  const older = useMemo(() => pages.flat(), [pages]);
  const last = pages.length ? pages[pages.length - 1] : first;
  return { older, hasMore: last?.length === PAGE_SIZE, loadingMore, moreError, loadMore };
}

export default function NarrativesScreen() {
  const { data, error, loading, refreshing, reload, refresh } = useFocusLoader(loadNarratives);
  const { older, hasMore, loadingMore, moreError, loadMore } = useOlderNarratives(data);
  const rows = useMemo(() => data ? [...new Map([...data, ...older].map((r) => [r.narrative_id, r])).values()] : [], [data, older]);
  const { t } = useT();
  const role = useAuth().user?.role;
  const mayWithdraw = can(role, 'withdrawConsent');

  const withdraw = useCallback((r: NarrativeRecord) => {
    const run = async () => {
      try {
        const { status } = await api.withdrawConsent(r.narrative_id);
        if (status !== 'revoked') throw new Error(t('notConfirmed'));
      } catch (e) {
        Alert.alert(t('withdraw'), `${t('withdrawFailed')} ${explain(t, e)}`);
      }
      reload();
    };
    Alert.alert(t('withdraw'), t('withdrawConfirmRef', { ref: pseudonym(r.narrative_id) }), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('withdrawYes'), style: 'destructive', onPress: run },
    ]);
  }, [reload, t]);

  const renderItem = useCallback<ListRenderItem<NarrativeRecord>>(
    ({ item }) => <NarrativeCard r={item} role={role} onWithdraw={mayWithdraw ? withdraw : undefined} />,
    [role, mayWithdraw, withdraw],
  );
  return (
    <FlatList
      style={ui.screen}
      contentContainerStyle={ui.container}
      data={rows}
      keyExtractor={keyExtractor}
      renderItem={renderItem}
      initialNumToRender={8}
      maxToRenderPerBatch={8}
      windowSize={7}
      removeClippedSubviews={Platform.OS === 'android'}
      refreshControl={refreshControl(refreshing, refresh)}
      ListFooterComponent={hasMore ? (
        <View style={styles.header}>
          <ErrorText>{moreError}</ErrorText>
          <PrimaryButton label={t('loadMore')} busy={loadingMore} onPress={loadMore} />
        </View>
      ) : undefined}
      ListHeaderComponent={
        <View style={styles.header}>
          <LoaderHeader title={t('explorer')} loading={loading} empty={!data} error={error} onReload={reload} />
          {!loading && !error && !data?.length ? <EmptyState glyph="☰">{t('noNarratives')}</EmptyState> : null}
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  header: { gap: space.lg },
  top: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: space.md },
  code: { fontVariant: ['tabular-nums'], letterSpacing: 0.3 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  badge: { backgroundColor: colors.muted, paddingVertical: space.xs, paddingHorizontal: space.md, borderRadius: radius.pill },
  badgeText: { fontSize: 14, lineHeight: 20, color: colors.foreground, fontWeight: '600' },
});
