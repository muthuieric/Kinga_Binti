import React, { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, Text } from 'react-native';
import { localize } from '@shared/errors';
import { useAuth } from '../auth';
import { ChangePasswordForm } from '../components/ChangePasswordForm';
import { LanguageChoice } from '../components/LanguageChoice';
import { Card, ErrorText, Field, PrimaryButton, SecondaryButton, ui } from '../components/ui';
import { useSubmit } from '../hooks/useSubmit';
import { useT } from '../i18n';
import { colors } from '../theme';

function Page({ title, hint, children }: { title: string; hint: string; children?: React.ReactNode }) {
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView style={ui.screen} contentContainerStyle={ui.container} keyboardShouldPersistTaps="handled">
        <Text style={ui.h1} accessibilityRole="header">{title}</Text>
        <Text style={ui.hint}>{hint}</Text>
        {children}
        <LanguageChoice />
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
        <Text style={ui.label}>{t('email')}</Text>
        <Field accessibilityLabel={t('email')} value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" />
        <Text style={ui.label}>{t('password')}</Text>
        <Field accessibilityLabel={t('password')} value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete="current-password" maxLength={128} />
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
