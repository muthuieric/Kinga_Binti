import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { can } from '@shared/auth';
import type { Key } from '@shared/i18n';
import { useAuth } from '../auth';
import { OutboxCard } from '../components/OutboxCard';
import { Card, PrimaryButton, SecondaryButton, ui } from '../components/ui';
import { useT } from '../i18n';
import type { TabParamList } from '../navigation/types';
import { colors, space, type } from '../theme';

const HOW: [Key, Key][] = [['homeAsk', 'homeAskText'], ['homeTell', 'homeTellText'], ['homeRead', 'homeReadText']];
const CONSENT: [Key, ...Key[]][] = [
  ['homeKept', 'homeKeptText'], ['homeWho', 'homeWhoText'], ['homeWithdraw', 'homeWithdrawText', 'homeWithdrawEffect'],
];

export default function HomeScreen({ navigation }: BottomTabScreenProps<TabParamList, 'Home'>) {
  const { user, offline } = useAuth();
  const { t } = useT();
  return (
    <ScrollView style={ui.screen} contentContainerStyle={ui.container}>
      <View style={ui.head}>
        <Text style={ui.h1} accessibilityRole="header">{t('homeTitle')}</Text>
        {user ? <Text style={ui.hint}>{t('loggedInAs', { name: user.full_name, role: t(`role_${user.role}`) })}</Text> : null}
      </View>
      {offline ? <Text style={ui.notice}>{t('offlineHint')}</Text> : null}
      <View style={styles.actions}>
        <PrimaryButton label={t('capture')} busy={false} onPress={() => navigation.navigate('Capture')} />
        {can(user?.role, 'reviewStories') ? <SecondaryButton label={t('review')} onPress={() => navigation.navigate('Review')} /> : null}
        <SecondaryButton label={t('explorer')} onPress={() => navigation.navigate('Narratives')} />
      </View>
      <OutboxCard />
      {can(user?.role, 'exportNarratives') ? <Text style={ui.text}>{t('webOnly')}</Text> : null}
      <Card>
        <Text style={ui.h2} accessibilityRole="header">{t('homeHow')}</Text>
        {HOW.map(([title, text], i) => (
          <View key={title} style={styles.step}>
            <View style={styles.number}><Text allowFontScaling={false} style={styles.digit}>{i + 1}</Text></View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={ui.label}>{t(title)}</Text>
              <Text style={ui.text}>{t(text)}</Text>
            </View>
          </View>
        ))}
      </Card>
      <Card>
        <Text style={ui.h2} accessibilityRole="header">{t('homeConsent')}</Text>
        {CONSENT.map(([title, ...texts], i) => (
          <View key={title} style={[ui.group, i > 0 && styles.part]}>
            <Text style={ui.label}>{t(title)}</Text>
            {texts.map((text) => <Text key={text} style={ui.text}>{t(text)}</Text>)}
          </View>
        ))}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  actions: { gap: space.md },
  step: { flexDirection: 'row', gap: 14 },
  number: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary },
  digit: { ...type.label, color: colors.primaryForeground },
  part: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: space.lg },
});
