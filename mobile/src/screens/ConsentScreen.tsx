import React, { useCallback, useState } from 'react';
import { FlatList, ListRenderItem, Text, View } from 'react-native';
import { explain } from '@shared/errors';
import type { Key, Translate } from '@shared/i18n';
import type { ConsentLedgerEntry, LedgerCheck } from '@shared/types';
import { api } from '../api/client';
import { Card, EmptyState, ErrorText, LoadMore, LoaderHeader, SecondaryButton, refreshControl, ui } from '../components/ui';
import { usePages } from '../hooks/usePages';
import { useWithdraw } from '../hooks/useWithdraw';
import { useT } from '../i18n';
import { colors, space } from '../theme';

const FACTS: [Key, Key][] = [['ethAsk', 'ethAskText'], ['ethCode', 'ethCodeText'], ['ethDelete', 'ethDeleteText']];

const idOf = (entry: ConsentLedgerEntry) => entry.narrative_id;
const load = (offset: number) => api.ethicsLedger(offset);

const day = (t: Translate, time: string | null) => time?.slice(0, 16).replace('T', ' ') ?? t('ethNoDate');

/** Whether the signatures still fit the records. */
function CheckLog() {
  const { t } = useT();
  const [state, setState] = useState<{ busy?: boolean; status?: LedgerCheck; error?: unknown }>({});
  const check = async () => {
    setState({ busy: true });
    setState(await api.checkLedger().catch((error: unknown) => ({ error })));
  };
  return (
    <Card>
      <SecondaryButton label={t(state.busy ? 'ethChecking' : 'ethCheck')} disabled={state.busy} onPress={() => void check()} />
      {state.status ? (
        <Text style={[ui.text, state.status === 'altered' && { color: colors.destructive }]} accessibilityLiveRegion="polite">
          {t(`check_${state.status}`)}
        </Text>
      ) : null}
      <ErrorText>{state.error ? `${t('ethNotChecked')} ${explain(t, state.error)}` : ''}</ErrorText>
    </Card>
  );
}

function Entry({ entry, onWithdraw }: { entry: ConsentLedgerEntry; onWithdraw: (id: string, code: string) => void }) {
  const { t } = useT();
  const code = entry.pseudonymised_token;
  const gone = entry.status === 'withdrawn';
  const signature = entry.signature ? t('ethSigned', { code: entry.signature.slice(0, 16) }) : t('ethUnsigned');
  return (
    <Card>
      <View style={ui.head}>
        <Text style={ui.label}>{code}</Text>
        <Text style={ui.text}>{gone ? t('ethGone') : `${t('consent')}: ${t(`consent_${entry.status}`)}`}</Text>
        <Text style={ui.hint}>
          {[day(t, gone ? entry.withdrawn_at : entry.consent_timestamp), !gone && entry.custodian_cbo, signature].filter(Boolean).join(' · ')}
        </Text>
      </View>
      {gone ? null : <SecondaryButton destructive label={t('withdraw')} onPress={() => onWithdraw(entry.narrative_id, code)} />}
    </Card>
  );
}

export default function ConsentScreen() {
  const { t } = useT();
  const { rows, loaded, loading, error, reload, ...list } = usePages(load, idOf);
  const withdraw = useWithdraw(reload);
  const renderItem = useCallback<ListRenderItem<ConsentLedgerEntry>>(
    ({ item }) => <Entry entry={item} onWithdraw={withdraw} />, [withdraw],
  );
  return (
    <FlatList
      style={ui.screen}
      contentContainerStyle={ui.container}
      data={rows}
      keyExtractor={idOf}
      renderItem={renderItem}
      refreshControl={refreshControl(list.refreshing, list.refresh)}
      ListFooterComponent={list.hasMore ? <LoadMore error={list.moreError} busy={list.loadingMore} onPress={list.loadMore} /> : undefined}
      ListHeaderComponent={
        <View style={{ gap: space.lg }}>
          <LoaderHeader title={t('ethTitle')} loading={loading} empty={!loaded} error={error} onReload={reload} />
          <Text style={ui.hint}>{t('ethDesc')}</Text>
          <Card>
            {FACTS.map(([title, text]) => (
              <View key={title} style={ui.head}>
                <Text style={ui.label}>{t(title)}</Text>
                <Text style={ui.text}>{t(text)}</Text>
              </View>
            ))}
          </Card>
          <CheckLog />
          {loaded && !loading && !error && !rows.length ? <EmptyState glyph="☰">{t('ethEmpty')}</EmptyState> : null}
        </View>
      }
    />
  );
}
