import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { explain } from '@shared/errors';
import { useT } from '../i18n';

/**
 * Loads data each time the screen gains focus, with pull-to-refresh and error state.
 * `load` must be stable; another one, for example with other filters, starts without the old data.
 * If loads overlap, only the latest one updates the screen.
 */
export function useFocusLoader<T>(load: () => Promise<T>) {
  const { t } = useT();
  const [loaded, setLoaded] = useState<{ load: () => Promise<T>; data: T } | null>(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState<'idle' | 'loading' | 'refreshing'>('idle');
  const latest = useRef(0);

  const run = useCallback(
    async (next: 'loading' | 'refreshing') => {
      const id = ++latest.current;
      setStatus(next);
      setError('');
      try {
        const result = await load();
        if (id === latest.current) setLoaded({ load, data: result });
      } catch (e) {
        if (id === latest.current) setError(explain(t, e));
      } finally {
        if (id === latest.current) setStatus('idle');
      }
    },
    [load, t],
  );

  const reload = useCallback(() => { run('loading'); }, [run]);
  const refresh = useCallback(() => { run('refreshing'); }, [run]);
  useFocusEffect(reload);

  // Never the answer to an earlier question.
  const data = loaded?.load === load ? loaded.data : null;
  return { data, error, loading: status === 'loading', refreshing: status === 'refreshing', reload, refresh };
}
