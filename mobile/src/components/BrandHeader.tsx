import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors } from '../theme';
import { ShukaStripe } from './ui';

export default function BrandHeader({
  subtitle = 'Community Narrative Monitor',
}: {
  subtitle?: string;
}) {
  return (
    <View style={styles.wrap}>
      <ShukaStripe height={6} />
      <View style={styles.row}>
        <View style={styles.logo}><Text style={styles.logoText}>N</Text></View>
        <View>
          <Text style={styles.title}>Kinga Binti</Text>
          <Text style={styles.sub}>{subtitle}</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: colors.card, borderBottomWidth: 1, borderBottomColor: colors.border },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 10 },
  logo: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  logoText: { color: colors.primaryForeground, fontWeight: '700', fontSize: 18 },
  title: { fontSize: 20, fontWeight: '700', color: colors.foreground },
  sub: { fontSize: 11, color: colors.mutedForeground, textTransform: 'uppercase', letterSpacing: 1.2 },
});
