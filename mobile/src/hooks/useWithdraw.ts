import { useCallback } from 'react';
import { Alert } from 'react-native';
import { explain } from '@shared/errors';
import { HttpError } from '@shared/http';
import { api } from '../api/client';
import { useT } from '../i18n';

const withdrawn = new Set<string>();
/** Another screen may still hold a story that was withdrawn here, and be unable to load again. */
export const isWithdrawn = (id: string) => withdrawn.has(id);

/** Asks first, then deletes the story. `onDone` also runs after a failure, to show what is stored now. */
export function useWithdraw(onDone: () => void) {
  const { t } = useT();
  return useCallback((id: string, code: string) => {
    const run = async () => {
      try {
        const { status } = await api.withdrawConsent(id);
        if (status !== 'revoked') throw new Error(t('notConfirmed'));
        withdrawn.add(id);
      } catch (e) {
        // An earlier reply may have been lost.
        if (e instanceof HttpError && e.status === 404) withdrawn.add(id);
        Alert.alert(t('withdraw'), `${t('withdrawFailed')} ${explain(t, e)}`);
      }
      onDone();
    };
    Alert.alert(t('withdraw'), t('withdrawConfirmRef', { ref: code }), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('withdrawYes'), style: 'destructive', onPress: () => void run() },
    ]);
  }, [onDone, t]);
}
