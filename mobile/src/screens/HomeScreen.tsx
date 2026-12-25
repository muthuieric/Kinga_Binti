import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { Key } from '@shared/i18n';
import { useAuth } from '../auth';
import { OutboxCard } from '../components/OutboxCard';
import { Card, PrimaryButton, SecondaryButton, ui } from '../components/ui';
import { useT } from '../i18n';
import type { TabParamList } from '../navigation/types';
import { colors } from '../theme';

const HOW: [Key, Key][] = [['homeAsk', 'homeAskText'], ['homeTell', 'homeTellText'], ['homeRead', 'homeReadText']];

export default function HomeScreen({ navigation }: BottomTabScreenProps<TabParamList, 'Home'>) {
  const { user, offline } = useAuth();
  const { t } = useT();
  return (
    <ScrollView style={ui.screen} contentContainerStyle={ui.container}>
      <Text style={ui.h1} accessibilityRole="header">{t('homeTitle')}</Text>
      {user ? <Text style={ui.hint}>{t('loggedInAs', { name: user.full_name, role: t(`role_${user.role}`) })}</Text> : null}
      {offline ? <Text style={ui.notice}>{t('offlineHint')}</Text> : null}
      <PrimaryButton label={t('capture')} busy={false} onPress={() => navigation.navigate('Capture')} />
      <SecondaryButton label={t('explorer')} onPress={() => navigation.navigate('Narratives')} />
      <OutboxCard />
      {user && user.role !== 'field_worker' ? <Text style={ui.text}>{t('webOnly')}</Text> : null}
      <Card>
        <Text style={ui.h2} accessibilityRole="header">{t('homeHow')}</Text>
        {HOW.map(([title, text], i) => (
          <View key={title} style={styles.step}>
            <Text style={styles.number}>{i + 1}</Text>
            <View style={{ flex: 1 }}>
              <Text style={ui.label}>{t(title)}</Text>
              <Text style={ui.text}>{t(text)}</Text>
            </View>
          </View>
        ))}
      </Card>
      <Card>
        <Text style={ui.h2} accessibilityRole="header">{t('homeConsent')}</Text>
        <Text style={ui.label}>{t('homeKept')}</Text>
        <Text style={ui.text}>{t('homeKeptText')}</Text>
        <Text style={ui.label}>{t('homeWho')}</Text>
        <Text style={ui.text}>{t('homeWhoText')}</Text>
        <Text style={ui.label}>{t('homeWithdraw')}</Text>
        <Text style={ui.text}>{t('homeWithdrawText')}</Text>
        <Text style={ui.text}>{t('homeWithdrawEffect')}</Text>
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  step: { flexDirection: 'row', gap: 12 },
  number: { fontSize: 28, fontWeight: '700', color: colors.primary, width: 26 },
});
