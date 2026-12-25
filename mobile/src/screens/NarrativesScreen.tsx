import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, FlatList, ListRenderItem, Platform, Alert } from 'react-native';
import { PAGE_SIZE } from '@shared/api';
import { can } from '@shared/auth';
import { pseudonym, toPercent } from '@shared/domain';
import { errorMessage } from '@shared/http';
import type { NarrativeRecord } from '@shared/types';
import { api } from '../api/client';
import { useAuth } from '../auth';
import { Card, ErrorText, LoaderHeader, PrimaryButton, refreshControl, ui } from '../components/ui';
import { useFocusLoader } from '../hooks/useFocusLoader';
import { colors } from '../theme';

const catTone: Record<string, string> = { FGM: colors.risk4, 'Child marriage': colors.risk3, Other: colors.risk2, None: colors.mutedForeground };

const loadNarratives = () => api.narratives({ limit: PAGE_SIZE });
const keyExtractor = (r: NarrativeRecord, i: number) => r.narrative_id || String(i);

const Badge = ({ label }: { label: string }) => (
  <View style={styles.badge}><Text style={styles.badgeText}>{label || '—'}</Text></View>
);

const NarrativeCard = memo(function NarrativeCard({ r, showAnalysis, onWithdraw }: {
  r: NarrativeRecord; showAnalysis: boolean; onWithdraw?: (r: NarrativeRecord) => void;
}) {
  return (
    <Card style={styles.card}>
      <View style={styles.metaRow}>
        <Badge label={r.language} />
        <Badge label={r.sub_county} />
        {showAnalysis ? (
          <View style={[styles.pred, { backgroundColor: catTone[r.prediction_label ?? ''] || colors.muted }]}>
            <Text style={styles.predText}>{r.prediction_label || '—'}</Text>
          </View>
        ) : null}
      </View>
      <Text style={styles.body} numberOfLines={4}>{r.narrative || ''}</Text>
      <Text style={styles.note}>{pseudonym(r.narrative_id)}</Text>
      {showAnalysis ? <Text style={styles.note}>{(r.discourse_stance || '') + (r.prediction_score ? ` • ${toPercent(r.prediction_score)}%` : '')}</Text> : null}
      {onWithdraw ? <Text style={styles.withdraw} onPress={() => onWithdraw(r)} accessibilityRole="button">Withdraw consent</Text> : null}
    </Card>
  );
});

/** The pages after the first one. Starts again whenever the first page is reloaded. */
function useOlderNarratives(first: NarrativeRecord[] | null) {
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
      if (current.current === first) setMoreError(errorMessage(e, 'Failed to load more'));
    } finally {
      if (current.current === first) setLoadingMore(false);
    }
  };

  const older = useMemo(() => pages.flat(), [pages]);
  const last = pages.length ? pages[pages.length - 1] : first;
  return { older, hasMore: last?.length === PAGE_SIZE, loadingMore, moreError, loadMore };
}

export default function NarrativesScreen() {
  const { data, error, loading, refreshing, reload, refresh } = useFocusLoader(loadNarratives, 'Failed to load narratives');
  const { older, hasMore, loadingMore, moreError, loadMore } = useOlderNarratives(data);
  const rows = useMemo(() => data ? [...new Map([...data, ...older].map((r) => [r.narrative_id, r])).values()] : [], [data, older]);
  const role = useAuth().user?.role;
  const mayWithdraw = can(role, 'withdrawConsent');
  const maySeeAnalysis = can(role, 'seeAnalysis');

  const withdraw = useCallback((r: NarrativeRecord) => {
    const run = async () => {
      try {
        const { status } = await api.withdrawConsent(r.narrative_id);
        if (status !== 'revoked') throw new Error('The server did not confirm it.');
      } catch (e) {
        Alert.alert('Withdrawal not completed', errorMessage(e, 'Please try again.'));
      }
      reload();
    };
    Alert.alert('Withdraw consent?', `This permanently deletes ${pseudonym(r.narrative_id)}.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: run },
    ]);
  }, [reload]);

  const renderItem = useCallback<ListRenderItem<NarrativeRecord>>(
    ({ item }) => <NarrativeCard r={item} showAnalysis={maySeeAnalysis} onWithdraw={mayWithdraw ? withdraw : undefined} />,
    [maySeeAnalysis, mayWithdraw, withdraw],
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
          <PrimaryButton label="Load more" busy={loadingMore} onPress={loadMore} />
        </View>
      ) : undefined}
      ListHeaderComponent={
        <View style={styles.header}>
          <LoaderHeader eyebrow="Archive" title="Narratives" loading={loading} error={error} onReload={reload} />
          {!loading && !error && !data?.length ? <Card style={styles.card}><Text style={styles.note}>No narratives yet. Capture one to get started.</Text></Card> : null}
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  header: { gap: 8 },
  card: { padding: 14, gap: 8 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
  badge: { backgroundColor: colors.muted, paddingVertical: 3, paddingHorizontal: 9, borderRadius: 999 },
  badgeText: { fontSize: 12, color: colors.foreground, fontWeight: '600' },
  pred: { marginLeft: 'auto', paddingVertical: 3, paddingHorizontal: 10, borderRadius: 999 },
  predText: { fontSize: 12, fontWeight: '700', color: '#fff' },
  body: { color: colors.foreground, fontSize: 14, lineHeight: 20 },
  note: { color: colors.mutedForeground, fontSize: 13 },
  withdraw: { alignSelf: 'flex-start', color: colors.destructive, fontSize: 13, fontWeight: '600', paddingVertical: 4 },
});
