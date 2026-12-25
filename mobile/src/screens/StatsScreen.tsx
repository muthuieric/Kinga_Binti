import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { can } from '@shared/auth';
import { optionLabel } from '@shared/i18n';
import type { StatsResponse } from '@shared/types';
import { api } from '../api/client';
import { useAuth } from '../auth';
import { Card, LoaderHeader, refreshControl, ui } from '../components/ui';
import { useFocusLoader } from '../hooks/useFocusLoader';
import { useT } from '../i18n';
import { colors } from '../theme';

function Row({ name, value }: { name: string; value: number }) {
  return (
    <View style={styles.row}>
      <Text style={[ui.text, { flex: 1 }]}>{name}</Text>
      <Text style={styles.value}>{value}</Text>
    </View>
  );
}

function Counts({ title, data }: { title: string; data: Record<string, number> }) {
  const { t } = useT();
  const entries = Object.entries(data).sort((a, b) => b[1] - a[1]);
  return (
    <Card>
      <Text style={ui.h2} accessibilityRole="header">{title}</Text>
      {entries.length
        ? entries.map(([name, n]) => <Row key={name} name={optionLabel(t, name)} value={n} />)
        : <Text style={ui.hint}>{t('noNarratives')}</Text>}
    </Card>
  );
}

/** What reviewers found, never what the app guessed. */
function Reviewed({ stats }: { stats: StatsResponse }) {
  const { t } = useT();
  const places = Object.values(stats.signals_by_sub_county);
  const sum = (key: 'harm' | 'advocacy') => places.reduce((total, p) => total + p[key], 0);
  return (
    <Card>
      <Row name={t('waitingCard')} value={stats.by_review.waiting ?? 0} />
      <Row name={t('sigHarm')} value={sum('harm')} />
      <Row name={t('sigAdvocacy')} value={sum('advocacy')} />
      <Text style={ui.hint}>{t('reviewedOnly')}</Text>
    </Card>
  );
}

export default function StatsScreen() {
  const mayReadReports = can(useAuth().user?.role, 'readReports');
  const { t } = useT();
  const { data: stats, error, loading, refreshing, reload, refresh } = useFocusLoader(api.stats);
  return (
    <ScrollView style={ui.screen} contentContainerStyle={ui.container} refreshControl={refreshControl(refreshing, refresh)}>
      <LoaderHeader title={t('dashboard')} loading={loading} error={error} onReload={reload} />
      {stats ? (
        <>
          <Card>
            <Text style={ui.text}>{t('narrativesStored')}</Text>
            <Text style={styles.total}>{stats.total_narratives}</Text>
          </Card>
          {mayReadReports ? <Reviewed stats={stats} /> : null}
          <Counts title={t('bySubCounty')} data={stats.by_sub_county} />
          <Counts title={t('byLanguage')} data={stats.by_language} />
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  total: { fontSize: 36, fontWeight: '700', color: colors.foreground },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
  value: { fontSize: 18, fontWeight: '700', color: colors.foreground },
});
