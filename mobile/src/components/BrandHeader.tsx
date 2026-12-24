import React from 'react';
import { Alert, Pressable, View, Text, StyleSheet } from 'react-native';
import { ROLE_LABEL } from '@shared/auth';
import { useAuth } from '../auth';
import { colors } from '../theme';
import { ShukaStripe } from './ui';

export default function BrandHeader({
  subtitle = 'Community Narrative Monitor',
}: {
  subtitle?: string;
}) {
  const { user, logout } = useAuth();
  const confirmLogout = () =>
    Alert.alert('Log out?', user?.email, [{ text: 'Cancel', style: 'cancel' }, { text: 'Log out', onPress: logout }]);
  return (
    <View style={styles.wrap}>
      <ShukaStripe height={6} />
      <View style={styles.row}>
        <View style={styles.logo}><Text style={styles.logoText}>N</Text></View>
        <View style={styles.names}>
          <Text style={styles.title}>Kinga Binti</Text>
          <Text style={styles.sub}>{subtitle}</Text>
        </View>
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
  account: { alignItems: 'flex-end' },
  accountRole: { fontSize: 11, color: colors.mutedForeground },
  accountOut: { fontSize: 13, fontWeight: '600', color: colors.primary },
  title: { fontSize: 20, fontWeight: '700', color: colors.foreground },
  sub: { fontSize: 11, color: colors.mutedForeground, textTransform: 'uppercase', letterSpacing: 1.2 },
});
