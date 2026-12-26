import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { MIN_REVIEWED, SUB_COUNTY_NAMES } from '@shared/domain';
import type { SubCountySignals } from '@shared/types';
import { api } from '../api/client';
import { Card, EmptyState, LoaderHeader, Row, refreshControl, ui } from '../components/ui';
import { useFocusLoader } from '../hooks/useFocusLoader';
import { useT } from '../i18n';
import { colors, radius, space } from '../theme';

type Signals = Record<string, SubCountySignals>;

const COUNTIES = ['Narok', 'Kajiado'].map((name) => ({
  name,
  places: SUB_COUNTY_NAMES.filter((place) => place.startsWith('Kajiado') === (name === 'Kajiado')),
}));

/** From how many reviewed stories on, and the shade. The text stays readable on the darkest one. */
const SHADES = [
  { from: 0, color: colors.card },
  { from: 1, color: `${colors.ink}1A` },
  { from: MIN_REVIEWED, color: `${colors.ink}33` },
  { from: 20, color: `${colors.ink}4D` },
];
const shade = (reviewed: number) => SHADES.filter((s) => reviewed >= s.from).at(-1)!.color;

/** Shaded by how much was reviewed, never by what was found: that would look like a risk map. */
function HeatMap({ signals }: { signals: Signals }) {
  const { t } = useT();
  return (
    <Card>
      <View style={ui.head}>
        <Text style={ui.h2} accessibilityRole="header">{t('heatTitle')}</Text>
        <Text style={ui.text}>{t('heatDesc')}</Text>
      </View>
      {COUNTIES.map(({ name, places }) => (
        <View key={name} style={ui.group}>
          <Text style={ui.hint}>{t('countyName', { name })}</Text>
          <View style={ui.rowWrap}>
            {places.map((place) => {
              const reviewed = signals[place]?.reviewed ?? 0;
              return (
                <View key={place} accessible style={[styles.tile, { backgroundColor: shade(reviewed) }]}>
                  <Text style={ui.label}>{place}</Text>
                  <Text style={styles.small}>{t('heatReviewed', { n: reviewed })}</Text>
                </View>
              );
            })}
          </View>
        </View>
      ))}
      <View style={[ui.rowWrap, { columnGap: space.lg }]}>
        {SHADES.map(({ from, color }, i) => {
          const next = SHADES[i + 1]?.from;
          return (
            <View key={from} style={styles.legend}>
              <View style={[styles.swatch, { backgroundColor: color }]} />
              <Text style={styles.small}>{next === undefined ? `${from}+` : next - 1 > from ? `${from}–${next - 1}` : from}</Text>
            </View>
          );
        })}
      </View>
    </Card>
  );
}

/** Plain numbers. There is no risk level: the stories cannot tell how common a practice is. */
function Place({ name, signals: s }: { name: string; signals: SubCountySignals }) {
  const { t } = useT();
  return (
    <Card>
      <View>
        <Text style={ui.h2} accessibilityRole="header">{name}</Text>
        <Text style={ui.hint}>{t('nStories', { n: s.total })}</Text>
      </View>
      <View style={ui.rows}>
        <Row
          first
          name={t('sigHarm')}
          value={s.harm}
          note={s.harm ? `${t('cat_fgm')}: ${s.harm_fgm} · ${t('cat_child_marriage')}: ${s.harm_child_marriage}` : undefined}
        />
        <Row name={t('sigSupport')} value={s.support} />
        <Row name={t('sigAdvocacy')} value={s.advocacy} />
        <Row name={t('sigNeutral')} value={s.neutral} />
        <Row name={t('sigNeedsReview')} value={s.needs_review} />
      </View>
      {s.enough ? null : <Text style={[ui.panel, ui.text]}>{t('sigFew')}. {t('sigFewHint', { n: MIN_REVIEWED })}</Text>}
    </Card>
  );
}

export default function SignalsScreen() {
  const { t } = useT();
  const { data: stats, error, loading, refreshing, reload, refresh } = useFocusLoader(api.stats);
  const signals: Signals = stats?.signals_by_sub_county ?? {};
  return (
    <ScrollView style={ui.screen} contentContainerStyle={ui.container} refreshControl={refreshControl(refreshing, refresh)}>
      <LoaderHeader title={t('map')} loading={loading} empty={!stats} error={error} onReload={reload} />
      <Text style={ui.hint}>{t('mapDesc')}</Text>
      {stats && !stats.total_narratives ? <EmptyState glyph="◔">{t('noNarratives')}</EmptyState> : null}
      {stats?.total_narratives ? <HeatMap signals={signals} /> : null}
      {stats ? COUNTIES.map(({ name, places }) => {
        const empty = places.filter((place) => !signals[place]?.total);
        return (
          <View key={name} style={{ gap: space.lg }}>
            <Text style={[ui.h2, { marginTop: space.md }]} accessibilityRole="header">{t('countyName', { name })}</Text>
            {places.map((place) => (signals[place]?.total ? <Place key={place} name={place} signals={signals[place]} /> : null))}
            {empty.length ? (
              <Card style={ui.list}>{empty.map((place, i) => <Row key={place} first={!i} name={place} value={t('sigNone')} />)}</Card>
            ) : null}
          </View>
        );
      }) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  tile: { flexGrow: 1, flexBasis: '45%', borderWidth: 1, borderColor: colors.border, borderRadius: radius.field, padding: space.md },
  small: { fontSize: 14, lineHeight: 20, color: colors.foreground, fontVariant: ['tabular-nums'] },
  legend: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  swatch: { width: 20, height: 20, borderRadius: 4, borderWidth: 1, borderColor: colors.border },
});
