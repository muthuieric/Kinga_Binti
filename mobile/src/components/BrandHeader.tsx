import React from 'react';
import { Alert, Pressable, View, Text, StyleSheet } from 'react-native';
import { ROLE_LABEL } from '@shared/auth';
import { useAuth } from '../auth';
import { useOutbox } from '../outbox';
import { colors } from '../theme';
import { ShukaStripe } from './ui';

export default function BrandHeader({
  subtitle = 'Community Narrative Monitor',
}: {
  subtitle?: string;
}) {
  const { user, offline, logout } = useAuth();
  const waiting = useOutbox().entries.length;
  const confirmLogout = () =>
    Alert.alert('Log out?', [
      user?.email,
      waiting ? `${waiting} waiting on this phone. They stay here, encrypted, until you log in again.` : '',
    ].filter(Boolean).join('\n\n'), [{ text: 'Cancel', style: 'cancel' }, { text: 'Log out', onPress: logout }]);
  return (
    <View style={styles.wrap}>
      <ShukaStripe height={6} />
      <View style={styles.row}>
        <View style={styles.logo}><Text style={styles.logoText}>N</Text></View>
        <View style={styles.names}>
          <Text style={styles.title}>Kinga Binti</Text>
          <Text style={styles.sub}>{subtitle}</Text>
        </View>
        {offline || waiting ? (
          <Text style={[styles.waiting, offline && styles.offline]}>{[offline && 'Offline', waiting && `${waiting} waiting`].filter(Boolean).join(' · ')}</Text>
        ) : null}
        {user ? (
          <Pressable onPress={confirmLogout} style={styles.account} accessibilityRole="button">
            <Text style={styles.accountRole}>{ROLE_LABEL[user.role]}</Text>
            <Text style={styles.accountOut}>Log out</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: colors.card, borderBottomWidth: 1, borderBottomColor: colors.border },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 10 },
  logo: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  logoText: { color: colors.primaryForeground, fontWeight: '700', fontSize: 18 },
  names: { flex: 1 },
  waiting: { fontSize: 12, fontWeight: '700', color: colors.foreground, backgroundColor: colors.muted, borderRadius: 999, paddingVertical: 4, paddingHorizontal: 10, overflow: 'hidden' },
  // Light on dark, to be readable in the sun.
  offline: { color: colors.inkForeground, backgroundColor: colors.ink },
  account: { alignItems: 'flex-end' },
  accountRole: { fontSize: 11, color: colors.mutedForeground },
  accountOut: { fontSize: 13, fontWeight: '600', color: colors.primary },
  title: { fontSize: 20, fontWeight: '700', color: colors.foreground },
  sub: { fontSize: 11, color: colors.mutedForeground, textTransform: 'uppercase', letterSpacing: 1.2 },
});
