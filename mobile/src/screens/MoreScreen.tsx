import React, { useCallback, useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { can } from '@shared/auth';
import { explain } from '@shared/errors';
import type { HealthResponse } from '@shared/types';
import { api, API_BASE } from '../api/client';
import { useAuth } from '../auth';
import { ChangePasswordForm } from '../components/ChangePasswordForm';
import { LanguageChoice } from '../components/LanguageChoice';
import { Card, Collapsible, LinkRow, SecondaryButton, ui } from '../components/ui';
import { useT } from '../i18n';
import { PAGES } from '../navigation/pages';
import type { TabParamList } from '../navigation/types';
import { space } from '../theme';
import { useOutbox } from '../outbox';

/** Asks the server only when someone opens this part. */
function ServerStatus() {
  const { t } = useT();
  const [health, setHealth] = useState<HealthResponse | 'checking' | { error: unknown }>('checking');
  const check = useCallback(async () => {
    setHealth('checking');
    setHealth(await api.health().catch((error: unknown) => ({ error })));
  }, []);
  useEffect(() => { void check(); }, [check]);

  const failed = typeof health === 'object' && 'error' in health;
  const translation = typeof health === 'object' && !failed ? (health as HealthResponse).translation : undefined;
  return (
    <View style={{ gap: space.md, paddingBottom: space.lg }}>
      <Text style={ui.text} accessibilityLiveRegion="polite">
        {t('techServer')}: {t(health === 'checking' ? 'techChecking' : failed ? 'techUnreachable' : 'techReachable')}
      </Text>
      {failed ? <Text style={ui.text}>{explain(t, health.error)}</Text> : null}
      <Text style={ui.text} selectable>{t('techAddress')}: {API_BASE}</Text>
      {translation ? (
        <Text style={ui.text}>
          {t('techTranslation')}: {t(translation.available ? 'techAvailable' : 'techUnavailable')}
          {translation.reason ? ` (${translation.reason})` : ''}
        </Text>
      ) : null}
      {__DEV__ ? <Text style={ui.hint}>EXPO_PUBLIC_API_BASE_URL in mobile/.env sets the address. Restart Expo with -c after a change.</Text> : null}
      <SecondaryButton label={t('tryAgain')} disabled={health === 'checking'} onPress={() => void check()} />
    </View>
  );
}

export default function MoreScreen({ navigation }: BottomTabScreenProps<TabParamList, 'More'>) {
  const { user, logout } = useAuth();
  const { t } = useT();
  const waiting = useOutbox().entries.length;
  const [password, setPassword] = useState<'closed' | 'open' | 'changed'>('closed');

  const confirmLogout = () =>
    Alert.alert(t('logoutSure'), waiting ? t('logoutWaiting', { n: waiting }) : undefined, [
      { text: t('cancel'), style: 'cancel' },
      { text: t('logout'), onPress: () => void logout() },
    ]);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView style={ui.screen} contentContainerStyle={ui.container} keyboardShouldPersistTaps="handled">
        <Text style={ui.h1} accessibilityRole="header">{t('more')}</Text>
        <Card style={ui.list}>
          {PAGES.filter(({ action }) => !action || can(user?.role, action)).map(({ screen, label }, i) => (
            <View key={screen} style={i > 0 && ui.divided}><LinkRow label={t(label)} onPress={() => navigation.navigate(screen)} /></View>
          ))}
        </Card>
        <Card>
          <Text style={ui.h2} accessibilityRole="header">{t('uiLanguage')}</Text>
          <LanguageChoice />
        </Card>
        <Card>
          {user ? <Text style={ui.text}>{t('loggedInAs', { name: user.full_name, role: t(`role_${user.role}`) })}</Text> : null}
          {password === 'open' ? (
            <View style={{ gap: space.lg }}>
              <ChangePasswordForm onDone={() => setPassword('changed')} />
              <SecondaryButton label={t('cancel')} onPress={() => setPassword('closed')} />
            </View>
          ) : (
            <View style={{ gap: space.md }}>
              {password === 'changed' ? <Text style={ui.text} accessibilityLiveRegion="polite">{t('passwordChanged')}</Text> : null}
              <SecondaryButton label={t('changePassword')} onPress={() => setPassword('open')} />
              <SecondaryButton label={t('logout')} onPress={confirmLogout} />
            </View>
          )}
        </Card>
        <Card style={ui.list}><Collapsible title={t('technical')}><ServerStatus /></Collapsible></Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
