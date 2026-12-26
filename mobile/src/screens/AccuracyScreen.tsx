import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { BACKEND_LABEL, MACRO_F1_TARGET, NARRATIVE_LANGUAGES, REVIEW_STATES, SMALL_SAMPLE, type Category } from '@shared/domain';
import { optionLabel } from '@shared/i18n';
import type { ValidationReport } from '@shared/types';
import { api } from '../api/client';
import { Card, Collapsible, EmptyState, LoaderHeader, Row, refreshControl, ui } from '../components/ui';
import { useFocusLoader } from '../hooks/useFocusLoader';
import { useT } from '../i18n';
import { space } from '../theme';

const CATEGORIES = Object.keys(BACKEND_LABEL) as Category[];
const NO_METRICS = { precision: 0, recall: 0, f1_score: 0, support: 0 };

function Section({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) {
  return (
    <Card>
      <View style={ui.head}>
        <Text style={ui.h2} accessibilityRole="header">{title}</Text>
        {desc ? <Text style={ui.text}>{desc}</Text> : null}
      </View>
      {children}
    </Card>
  );
}

/** Wider than the screen, so it scrolls sideways. */
function Table({ title, head, rows }: { title?: string; head: string[]; rows: (string | number)[][] }) {
  return (
    <View style={ui.group}>
      {title ? <Text style={ui.label}>{title}</Text> : null}
      <ScrollView horizontal>
        <View>
          {[head, ...rows].map((cells, r) => (
            <View key={r} style={[styles.line, r > 0 && ui.divided]}>
              {cells.map((cell, c) => (
                <Text key={c} style={[c ? styles.cell : styles.name, (!r || !c) && { fontWeight: '700' }]}>{cell}</Text>
              ))}
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

function Technical({ report, small }: { report: ValidationReport; small: boolean }) {
  const { t } = useT();
  return (
    <Card style={ui.list}>
      <Collapsible title={t('technical')}>
        <View style={{ gap: space.xl, paddingBottom: space.lg }}>
          <Text style={ui.text}>{t('accTechDesc', { keywords: report.engines.keywords ?? 0, model: report.engines.model ?? 0 })}</Text>
          <View>
            <Row first name="Macro F1" value={report.macro_f1.toFixed(2)} note={t('accTarget', { n: MACRO_F1_TARGET })} />
            <Row name="Cohen's κ" value={report.cohens_kappa.toFixed(2)} note={small ? t('accSmallKappa') : report.kappa_interpretation} />
            <Row name="Accuracy" value={report.accuracy.toFixed(2)} />
          </View>
          <Table
            title={t('accConfusion')}
            head={['', ...CATEGORIES.map((c) => t(`cat_${c}`))]}
            rows={CATEGORIES.map((truth) => [
              t(`cat_${truth}`),
              ...CATEGORIES.map((guess) => report.confusion_matrix[BACKEND_LABEL[truth]]?.[BACKEND_LABEL[guess]] ?? 0),
            ])}
          />
          <Table
            head={[t('accClass'), 'Precision', 'Recall', 'F1', t('accSupport')]}
            rows={CATEGORIES.map((c) => {
              const m = report.per_class[BACKEND_LABEL[c]] ?? NO_METRICS;
              return [t(`cat_${c}`), m.precision.toFixed(2), m.recall.toFixed(2), m.f1_score.toFixed(2), m.support];
            })}
          />
        </View>
      </Collapsible>
    </Card>
  );
}

/** One figure for all languages could hide that the app does badly in one of them. */
function Languages({ scores }: { scores: NonNullable<ValidationReport['by_language']> }) {
  const { t } = useT();
  const names = [...new Set<string>([...NARRATIVE_LANGUAGES, ...Object.keys(scores)])];
  return (
    <Section title={t('accLanguages')}>
      <View style={ui.rows}>
        {names.map((name, i) => {
          const s = scores[name];
          return (
            <Row
              key={name}
              first={!i}
              name={optionLabel(t, name)}
              value={s ? t('accOf', { k: Math.round(s.accuracy * s.stories), n: s.stories }) : t('accNoTopic')}
              note={s && (s.stories < SMALL_SAMPLE ? t('accLanguageSmall') : `Macro F1: ${s.macro_f1.toFixed(2)}`)}
            />
          );
        })}
      </View>
    </Section>
  );
}

function Figures({ report }: { report: ValidationReport }) {
  const { t } = useT();
  const n = report.total_evaluated;
  const small = n < SMALL_SAMPLE;
  return (
    <>
      <Card>
        <Text style={ui.h2}>{t('accMatch', { k: Math.round(report.accuracy * n), n })}</Text>
        {small ? <Text style={ui.notice}>{t('accSmall', { n })}</Text> : null}
        <Text style={ui.text}>{t('accWho', { n: report.reviewed })}</Text>
        <Text style={ui.hint}>{t('accLeftOut')}</Text>
      </Card>
      <Section title={t('accTopics')}>
        <View style={ui.rows}>
          {CATEGORIES.map((c, i) => {
            const row = report.confusion_matrix[BACKEND_LABEL[c]] ?? {};
            const total = Object.values(row).reduce((a, b) => a + b, 0);
            return (
              <Row
                key={c}
                first={!i}
                name={t(`cat_${c}`)}
                value={total ? t('accFound', { k: row[BACKEND_LABEL[c]] ?? 0, n: total }) : t('accNoTopic')}
              />
            );
          })}
        </View>
      </Section>
      {report.by_language ? <Languages scores={report.by_language} /> : null}
    </>
  );
}

/** People against people. Without this, nobody knows how well an app could do at all. */
function Agreement({ of: a }: { of: ValidationReport['agreement'] }) {
  const { t } = useT();
  const kappa = (value: number | null) =>
    `Cohen's κ: ${a.stories < SMALL_SAMPLE || value === null ? t('accSmallKappa') : value.toFixed(2)}`;
  return (
    <Section title={t('accPeople')} desc={t('accPeopleDesc')}>
      {a.stories ? (
        <View style={ui.rows}>
          <Row first name={t('accSameLabel')} value={t('accOf', { k: a.same_label, n: a.stories })} note={kappa(a.label_kappa)} />
          <Row name={t('accSameStance')} value={t('accOf', { k: a.same_stance, n: a.stories })} note={kappa(a.stance_kappa)} />
        </View>
      ) : <Text style={ui.hint}>{t('accPeopleNone')}</Text>}
    </Section>
  );
}

export default function AccuracyScreen() {
  const { t } = useT();
  const { data: report, error, loading, refreshing, reload, refresh } = useFocusLoader(api.validationReport);
  return (
    <ScrollView style={ui.screen} contentContainerStyle={ui.container} refreshControl={refreshControl(refreshing, refresh)}>
      <LoaderHeader title={t('accTitle')} loading={loading} empty={!report} error={error} onReload={reload} />
      <Text style={ui.hint}>{t('accDesc')}</Text>
      {report ? (
        <>
          {report.total_evaluated ? <Figures report={report} /> : <EmptyState glyph="◎">{t('accNothing')}</EmptyState>}
          <Section title={t('accReviews')}>
            <View style={ui.rows}>
              {REVIEW_STATES.map((state, i) => <Row key={state} first={!i} name={t(`state_${state}`)} value={report.reviews[state]} />)}
            </View>
          </Section>
          <Agreement of={report.agreement} />
          {report.total_evaluated ? <Technical report={report} small={report.total_evaluated < SMALL_SAMPLE} /> : null}
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md },
  name: { ...ui.hint, width: 120 },
  cell: { ...ui.hint, width: 96, fontVariant: ['tabular-nums'] },
});
