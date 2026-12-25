import React from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { can } from '@shared/auth';
import { api } from '../api/client';
import { useAuth } from '../auth';
import { Card, LoaderHeader, refreshControl, ui } from '../components/ui';
import { useFocusLoader } from '../hooks/useFocusLoader';
import { colors } from '../theme';

function Section({ title, data }: { title: string; data?: Record<string, number> }) {
  const entries = Object.entries(data ?? {});
  return (
    <Card style={styles.card}>
      <Text style={styles.cardTitle}>{title}</Text>
      {entries.length ? entries.map(([k, v]) => (
        <View key={k} style={styles.row}><Text style={styles.k}>{k}</Text><View style={styles.valPill}><Text style={styles.v}>{v}</Text></View></View>
      )) : <Text style={styles.note}>No data</Text>}
    </Card>
  );
}

function Metric({ label, value, color }: { label: string; value: string | number; color: string }) {
  return (
    <View style={[styles.metric, { backgroundColor: color }]}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={styles.metricValue}>{value}</Text>
    </View>
  );
}

export default function StatsScreen() {
  const maySeeAnalysis = can(useAuth().user?.role, 'seeAnalysis');
  const { data: stats, error, loading, refreshing, reload, refresh } = useFocusLoader(api.stats, 'Failed to load stats');
  return (
    <ScrollView style={ui.screen} contentContainerStyle={ui.container} refreshControl={refreshControl(refreshing, refresh)}>
      <LoaderHeader eyebrow="Overview" title="Corpus stats" loading={loading} error={error} onReload={reload} />
      {stats && (
        <>
          <View style={styles.heroRow}>
            <Metric label="Total narratives" value={stats.total_narratives} color={colors.ink} />
            <Metric label="Consent recorded at submission" value={stats.by_consent.granted ?? 0} color={colors.primary} />
          </View>
          <Section title="By language" data={stats.by_language} />
          {maySeeAnalysis ? <Section title="By category" data={stats.by_category} /> : null}
          <Section title="By sub-county" data={stats.by_sub_county} />
          {maySeeAnalysis ? <Section title="By stance" data={stats.by_stance} /> : null}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  heroRow: { flexDirection: 'row', gap: 10 },
  metric: { flex: 1, borderRadius: 18, padding: 14 },
  metricLabel: { color: 'rgba(255,255,255,0.8)', fontSize: 12 },
  metricValue: { color: '#fff', fontSize: 30, fontWeight: '700', marginTop: 4 },
  card: { padding: 14, gap: 0 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: colors.primary, marginBottom: 8 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: colors.muted },
  k: { color: colors.foreground, flex: 1, fontSize: 14 },
  valPill: { backgroundColor: colors.secondary, borderRadius: 999, paddingVertical: 2, paddingHorizontal: 10 },
  v: { color: colors.foreground, fontWeight: '700' },
  note: { color: colors.mutedForeground },
});
