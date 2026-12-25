import React from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { localize } from '@shared/errors';
import { useT } from '../i18n';
import { outbox, useOutbox } from '../outbox';
import { colors, space } from '../theme';
import { Card, ErrorText, PrimaryButton, SecondaryButton, ui } from './ui';

/** Stories that wait on this phone. Shows no text, because anyone may be looking. */
export function OutboxCard() {
  const { entries, sending, message } = useOutbox();
  const { t } = useT();
  if (!entries.length && !message) return null;
  const confirmRemoval = (id: string) =>
    Alert.alert(t('deleteForGood'), t('deleteWarning'), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('delete'), style: 'destructive', onPress: () => void outbox.discard(id) },
    ]);
  return (
    <Card>
      <View style={ui.head}>
        <Text style={ui.h2} accessibilityLiveRegion="polite">{t('outboxTitle')}: {entries.length}</Text>
        {entries.length ? <Text style={ui.hint}>{t('outboxHint')}</Text> : null}
      </View>
      <ErrorText>{localize(t, message)}</ErrorText>
      {entries.map((e) => (
        <View key={e.id} style={styles.row}>
          <Text style={ui.text}>{t('recordedAt')} {new Date(e.queued_at).toLocaleString()}</Text>
          {e.problem ? <ErrorText>{`${t('notAccepted')} ${localize(t, e.problem)}`}</ErrorText> : null}
          <SecondaryButton label={t('delete')} disabled={sending} onPress={() => confirmRemoval(e.id)} />
        </View>
      ))}
      {entries.length ? (
        <PrimaryButton label={t('sendNow')} busy={sending} onPress={() => void outbox.sync({ retryRefused: true })} />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { gap: space.md, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: space.lg },
});
