import React, { useState } from 'react';
import { Text } from 'react-native';
import { PASSWORD_MIN_CHARS } from '@shared/auth';
import { useAuth } from '../auth';
import { useSubmit } from '../hooks/useSubmit';
import { useT } from '../i18n';
import { ErrorText, Group, PasswordField, PrimaryButton, ui } from './ui';

export function ChangePasswordForm({ onDone }: { onDone?: () => void }) {
  const { changePassword } = useAuth();
  const { t } = useT();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const { busy, error, submit } = useSubmit(async () => {
    if (next.length < PASSWORD_MIN_CHARS) throw new Error(t('passwordShort', { n: PASSWORD_MIN_CHARS }));
    if (next !== repeat) throw new Error(t('passwordsDiffer'));
    await changePassword(current, next);
    onDone?.();
  }, t('passwordNotChanged'));
  const newLabel = t('newPassword', { n: PASSWORD_MIN_CHARS });
  return (
    <>
      <Group>
        <Text style={ui.label}>{t('currentPassword')}</Text>
        <PasswordField accessibilityLabel={t('currentPassword')} value={current} onChangeText={setCurrent} autoComplete="current-password" />
      </Group>
      <Group>
        <Text style={ui.label}>{newLabel}</Text>
        <PasswordField accessibilityLabel={newLabel} value={next} onChangeText={setNext} autoComplete="new-password" />
      </Group>
      <Group>
        <Text style={ui.label}>{t('repeatPassword')}</Text>
        <PasswordField accessibilityLabel={t('repeatPassword')} value={repeat} onChangeText={setRepeat} autoComplete="new-password" />
      </Group>
      <Text style={ui.hint}>{t('logsOutOthers')}</Text>
      <ErrorText>{error}</ErrorText>
      <PrimaryButton label={t('changePassword')} busy={busy} disabled={busy || !current || !next} onPress={submit} />
    </>
  );
}
