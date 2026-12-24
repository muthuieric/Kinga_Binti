import React, { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, Text } from 'react-native';
import { PASSWORD_MIN_CHARS } from '@shared/auth';
import { errorMessage } from '@shared/http';
import { useAuth } from '../auth';
import { Card, ErrorText, Field, PrimaryButton, ui } from '../components/ui';
import { colors } from '../theme';

function Page({ title, hint, children }: { title: string; hint: string; children?: React.ReactNode }) {
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView style={ui.screen} contentContainerStyle={ui.container} keyboardShouldPersistTaps="handled">
        <Text style={ui.h1}>{title}</Text>
        <Text style={ui.hint}>{hint}</Text>
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** Runs a submit handler while tracking its progress and error. */
function useSubmit(action: () => Promise<void>, fallbackError: string) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async () => {
    setError('');
    setBusy(true);
    try {
      await action();
    } catch (e) {
      setError(errorMessage(e, fallbackError));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, submit };
}

export function LoginScreen() {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { busy, error, submit } = useSubmit(() => login(email, password), 'Login failed');
  return (
    <Page title="Log in" hint="Accounts are created by your organisation's admin.">
      <Card>
        <Field accessibilityLabel="Email" placeholder="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" />
        <Field accessibilityLabel="Password" placeholder="Password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete="current-password" maxLength={128} />
        <ErrorText>{error}</ErrorText>
        <PrimaryButton label="Log in" busy={busy} disabled={busy || !email || !password} onPress={submit} />
      </Card>
    </Page>
  );
}

/** For users whose password was chosen by an admin. */
export function ChangePasswordScreen() {
  const { changePassword, logout } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const { busy, error, submit } = useSubmit(async () => {
    if (next.length < PASSWORD_MIN_CHARS) throw new Error(`Use at least ${PASSWORD_MIN_CHARS} characters.`);
    if (next !== repeat) throw new Error('The new passwords differ.');
    await changePassword(current, next);
  }, 'The password was not changed');
  const password = { secureTextEntry: true, autoCapitalize: 'none', maxLength: 128 } as const;
  return (
    <Page title="Choose your own password" hint="An admin set the current one. Replace it to continue.">
      <Card>
        <Field {...password} accessibilityLabel="Current password" placeholder="Current password" value={current} onChangeText={setCurrent} />
        <Field {...password} accessibilityLabel="New password" placeholder={`New password (${PASSWORD_MIN_CHARS}+ characters)`} value={next} onChangeText={setNext} autoComplete="new-password" />
        <Field {...password} accessibilityLabel="Repeat the new password" placeholder="Repeat the new password" value={repeat} onChangeText={setRepeat} autoComplete="new-password" />
        <ErrorText>{error}</ErrorText>
        <PrimaryButton label="Change password" busy={busy} disabled={busy || !current || !next} onPress={submit} />
      </Card>
      <Text style={ui.hint} onPress={logout} accessibilityRole="button">Log out</Text>
    </Page>
  );
}

/** While it is unknown whether the user is logged in. */
export function StartScreen() {
  const { error, retry, logout } = useAuth();
  if (!error) return <ActivityIndicator style={{ flex: 1 }} color={colors.primary} />;
  return (
    <Page title="Could not check your login" hint="Your login is kept until the server can be reached.">
      <ErrorText>{error}</ErrorText>
      <PrimaryButton label="Try again" busy={false} onPress={retry} />
      <Text style={ui.hint} onPress={logout} accessibilityRole="button">Log out</Text>
    </Page>
  );
}
