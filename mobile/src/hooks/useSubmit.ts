import { useState } from 'react';
import { explain } from '@shared/errors';
import { useT } from '../i18n';

/** Runs a submit handler while tracking its progress and error. */
export function useSubmit(action: () => Promise<void>, fallbackError: string) {
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async () => {
    setError('');
    setBusy(true);
    try {
      await action();
    } catch (e) {
      setError(explain(t, e, fallbackError));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, submit };
}
