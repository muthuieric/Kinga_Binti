import React from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { outbox, useOutbox } from '../outbox';
import { colors } from '../theme';
import { Card, ErrorText, PrimaryButton, ui } from './ui';

const confirmRemoval = (id: string) =>
  Alert.alert(
    'Delete this narrative?',
    'It is deleted from this phone and cannot be recovered. If it may have reached the server already, withdraw consent in the Archive too.',
    [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void outbox.discard(id) },
    ],
  );

/** Narratives that wait on this phone. Shows no text, because anyone may be looking. */
export function OutboxCard() {
  const { entries, sending, message } = useOutbox();
  if (!entries.length && !message) return null;
  return (
    <Card>
      <Text style={styles.title} accessibilityLiveRegion="polite">
        {entries.length
          ? `${entries.length} ${entries.length === 1 ? 'narrative is' : 'narratives are'} waiting on this phone`
          : 'Nothing is waiting'}
      </Text>
      {entries.length ? (
        <Text style={ui.hint}>Encrypted, sent automatically when you are online, and then deleted from this phone.</Text>
      ) : null}
      <ErrorText>{message}</ErrorText>
      {entries.map((e) => (
        <View key={e.id} style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.time}>Recorded {new Date(e.queued_at).toLocaleString()}</Text>
            {e.problem ? <Text style={styles.problem}>Not accepted: {e.problem}</Text> : <Text style={ui.hint}>Waiting</Text>}
          </View>
          <Pressable onPress={() => confirmRemoval(e.id)} disabled={sending} accessibilityRole="button" style={ui.refresh}>
            <Text style={ui.refreshText}>Delete</Text>
          </Pressable>
        </View>
      ))}
      {entries.length ? (
        <PrimaryButton label="Send now" busy={sending} onPress={() => void outbox.sync({ retryRefused: true })} />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 17, fontWeight: '700', color: colors.foreground },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10 },
  time: { fontSize: 14, color: colors.foreground },
  problem: { fontSize: 13, color: colors.destructive },
});
