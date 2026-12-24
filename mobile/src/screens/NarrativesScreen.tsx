import React, { memo, useCallback } from 'react';
import { View, Text, StyleSheet, FlatList, ListRenderItem, Platform, Alert } from 'react-native';
import { can } from '@shared/auth';
import { pseudonym, toPercent } from '@shared/domain';
import { errorMessage } from '@shared/http';
import type { NarrativeRecord } from '@shared/types';
import { api } from '../api/client';
import { useAuth } from '../auth';
import { Card, LoaderHeader, refreshControl, ui } from '../components/ui';
import { useFocusLoader } from '../hooks/useFocusLoader';
import { colors } from '../theme';

const catTone: Record<string, string> = { FGM: colors.risk4, 'Child marriage': colors.risk3, Other: colors.risk2, None: colors.mutedForeground };

const loadNarratives = () => api.narratives();
const keyExtractor = (r: NarrativeRecord, i: number) => r.narrative_id || String(i);

const Badge = ({ label }: { label: string }) => (
  <View style={styles.badge}><Text style={styles.badgeText}>{label || '—'}</Text></View>
);

const NarrativeCard = memo(function NarrativeCard({ r, onWithdraw }: {
  r: NarrativeRecord; onWithdraw?: (r: NarrativeRecord) => void;
}) {
  return (
    <Card style={styles.card}>
      <View style={styles.metaRow}>
        <Badge label={r.language} />
        <Badge label={r.sub_county} />
        <View style={[styles.pred, { backgroundColor: catTone[r.prediction_label] || colors.muted }]}>
          <Text style={styles.predText}>{r.prediction_label || '—'}</Text>
        </View>
      </View>
      <Text style={styles.body} numberOfLines={4}>{r.narrative || ''}</Text>
      <Text style={styles.note}>{(r.discourse_stance || '') + (r.prediction_score ? ` • ${toPercent(r.prediction_score)}%` : '')}</Text>
      {onWithdraw ? <Text style={styles.withdraw} onPress={() => onWithdraw(r)} accessibilityRole="button">Withdraw consent</Text> : null}
    </Card>
  );
});

export default function NarrativesScreen() {
  const { data, error, loading, refreshing, reload, refresh } = useFocusLoader(loadNarratives, 'Failed to load narratives');
  const mayWithdraw = can(useAuth().user?.role, 'withdrawConsent');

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
    ({ item }) => <NarrativeCard r={item} onWithdraw={mayWithdraw ? withdraw : undefined} />,
    [mayWithdraw, withdraw],
  );
  return (
    <FlatList
      style={ui.screen}
      contentContainerStyle={ui.container}
      data={data ?? undefined}
      keyExtractor={keyExtractor}
      renderItem={renderItem}
      initialNumToRender={8}
      maxToRenderPerBatch={8}
      windowSize={7}
      removeClippedSubviews={Platform.OS === 'android'}
      refreshControl={refreshControl(refreshing, refresh)}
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
