import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { errorMessage } from '@shared/http';

/**
 * Loads data each time the screen gains focus, with pull-to-refresh and error state.
 * `load` must be stable. If loads overlap, only the latest one updates the screen.
 */
export function useFocusLoader<T>(load: () => Promise<T>, fallbackError: string) {
  const [data, setData] = useState<T | null>(null);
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
        if (id === latest.current) setData(result);
      } catch (e) {
        if (id === latest.current) setError(errorMessage(e, fallbackError));
      } finally {
        if (id === latest.current) setStatus('idle');
      }
    },
    [load, fallbackError],
  );

  const reload = useCallback(() => { run('loading'); }, [run]);
  const refresh = useCallback(() => { run('refreshing'); }, [run]);
  useFocusEffect(reload);

  return { data, error, loading: status === 'loading', refreshing: status === 'refreshing', reload, refresh };
}
