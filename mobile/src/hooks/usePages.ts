import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PAGE_SIZE } from '@shared/api';
import { explain } from '@shared/errors';
import { useT } from '../i18n';
import { useFocusLoader } from './useFocusLoader';

/**
 * A list that is loaded page by page. `load` and `idOf` must be stable. The pages after the first
 * one are dropped whenever the first one is loaded again.
 */
export function usePages<T>(load: (offset: number) => Promise<T[]>, idOf: (row: T) => string) {
  const { t } = useT();
  const { data: first, ...state } = useFocusLoader(useCallback(() => load(0), [load]));
  const [pages, setPages] = useState<T[][]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState('');
  const current = useRef(first);
  useEffect(() => {
    current.current = first;
    setPages([]);
    setLoadingMore(false);
    setMoreError('');
  }, [first]);

  const loadMore = async () => {
    setLoadingMore(true);
    setMoreError('');
    try {
      const page = await load((pages.length + 1) * PAGE_SIZE);
      if (current.current === first) setPages((p) => [...p, page]);
    } catch (e) {
      if (current.current === first) setMoreError(explain(t, e));
    } finally {
      if (current.current === first) setLoadingMore(false);
    }
  };

  // Something added in the meantime moves the others, so one can be on two pages.
  const rows = useMemo(
    () => [...new Map([first ?? [], ...pages].flat().map((row) => [idOf(row), row])).values()],
    [first, pages, idOf],
  );
  const last = pages.length ? pages[pages.length - 1] : first;
  return { ...state, rows, loaded: first !== null, hasMore: last?.length === PAGE_SIZE, loadingMore, moreError, loadMore };
}
