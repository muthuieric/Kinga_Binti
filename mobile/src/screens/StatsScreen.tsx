import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { can } from '@shared/auth';
import { optionLabel } from '@shared/i18n';
import type { StatsResponse } from '@shared/types';
import { api } from '../api/client';
import { useAuth } from '../auth';
import { Card, LoaderHeader, Row, refreshControl, ui } from '../components/ui';
import { useFocusLoader } from '../hooks/useFocusLoader';
import { useT } from '../i18n';
import { space, type } from '../theme';

function Counts({ title, data }: { title: string; data: Record<string, number> }) {
  const { t } = useT();
  const entries = Object.entries(data).sort((a, b) => b[1] - a[1]);
  return (
    <Card>
      <Text style={ui.h2} accessibilityRole="header">{title}</Text>
      {entries.length
        ? <View style={ui.rows}>{entries.map(([name, n], i) => <Row key={name} first={!i} name={optionLabel(t, name)} value={n} />)}</View>
        : <Text style={ui.hint}>{t('noNarratives')}</Text>}
    </Card>
  );
}

/** What reviewers found, never what the app guessed. */
function Reviewed({ stats }: { stats: StatsResponse }) {
  const { t } = useT();
  const places = Object.values(stats.signals_by_sub_county);
  const sum = (key: 'harm' | 'support' | 'advocacy') => places.reduce((total, p) => total + p[key], 0);
  return (
    <Card>
      <View style={ui.rows}>
        <Row first name={t('waitingCard')} value={stats.by_review.waiting ?? 0} />
        <Row name={t('sigHarm')} value={sum('harm')} />
        <Row name={t('sigSupport')} value={sum('support')} />
        <Row name={t('sigAdvocacy')} value={sum('advocacy')} />
      </View>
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
      <LoaderHeader title={t('dashboard')} loading={loading} empty={!stats} error={error} onReload={reload} />
      {stats ? (
        <>
          <Card style={{ gap: space.xs }}>
            <Text style={ui.label}>{t('narrativesStored')}</Text>
            <Text style={type.figure}>{stats.total_narratives}</Text>
          </Card>
          {mayReadReports ? <Reviewed stats={stats} /> : null}
          <Counts title={t('bySubCounty')} data={stats.by_sub_county} />
          <Counts title={t('byLanguage')} data={stats.by_language} />
        </>
      ) : null}
    </ScrollView>
  );
}
