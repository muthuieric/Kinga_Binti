import React, { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { localize } from '@shared/errors';
import { useAuth } from '../auth';
import { ChangePasswordForm } from '../components/ChangePasswordForm';
import { LanguageChoice } from '../components/LanguageChoice';
import { Card, ErrorText, Field, Group, PrimaryButton, SecondaryButton, ui } from '../components/ui';
import { useSubmit } from '../hooks/useSubmit';
import { useT } from '../i18n';
import { colors, space } from '../theme';

function Page({ title, hint, children }: { title: string; hint: string; children?: React.ReactNode }) {
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView style={ui.screen} contentContainerStyle={[ui.container, styles.page]} keyboardShouldPersistTaps="handled">
        <View style={styles.head}>
          <Text style={[ui.h1, styles.centred]} accessibilityRole="header">{title}</Text>
          <Text style={[ui.hint, styles.centred]}>{hint}</Text>
        </View>
        {children}
        <View style={styles.languages}><LanguageChoice centred /></View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export function LoginScreen() {
  const { login } = useAuth();
  const { t } = useT();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { busy, error, submit } = useSubmit(() => login(email, password), t('loginFailed'));
  return (
    <Page title={t('login')} hint={t('loginHint')}>
      <Card>
        <Group>
          <Text style={ui.label}>{t('email')}</Text>
          <Field accessibilityLabel={t('email')} value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" />
        </Group>
        <Group>
          <Text style={ui.label}>{t('password')}</Text>
          <Field accessibilityLabel={t('password')} value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete="current-password" maxLength={128} />
        </Group>
        <ErrorText>{error}</ErrorText>
        <PrimaryButton label={t('login')} busy={busy} disabled={busy || !email || !password} onPress={submit} />
      </Card>
    </Page>
  );
}

/** For users whose password was chosen by an admin. */
export function ChangePasswordScreen() {
  const { logout } = useAuth();
  const { t } = useT();
  return (
    <Page title={t('choosePassword')} hint={t('choosePasswordHint')}>
      <Card><ChangePasswordForm /></Card>
      <SecondaryButton label={t('logout')} onPress={() => void logout()} />
    </Page>
  );
}

/** While it is unknown whether the user is logged in. */
export function StartScreen() {
  const { error, retry, logout } = useAuth();
  const { t } = useT();
  if (!error) return <ActivityIndicator style={{ flex: 1 }} color={colors.primary} />;
  return (
    <Page title={t('loginUnknown')} hint={t('loginKept')}>
      <ErrorText>{localize(t, error)}</ErrorText>
      <PrimaryButton label={t('tryAgain')} busy={false} onPress={retry} />
      <SecondaryButton label={t('logout')} onPress={() => void logout()} />
    </Page>
  );
}

const styles = StyleSheet.create({
  // In the middle of the screen as long as there is room.
  page: { maxWidth: 480, flexGrow: 1, justifyContent: 'center' },
  head: { gap: space.xs, marginBottom: space.xs },
  centred: { textAlign: 'center' },
  languages: { gap: space.md, marginTop: space.sm },
});
