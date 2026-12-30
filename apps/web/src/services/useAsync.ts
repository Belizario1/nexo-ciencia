import { useEffect, useState } from 'react';

interface AsyncState<T> {
  key: string;
  revision: number;
  data?: T;
  error?: string;
  loading: boolean;
}

export function useAsync<T>(load: (signal: AbortSignal) => Promise<T>, key: string, enabled = true) {
  const [state, setState] = useState<AsyncState<T>>({ key, revision: 0, loading: enabled });
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    setState({ key, revision, loading: true });
    load(controller.signal).then(data => {
      if (!controller.signal.aborted) setState({ key, revision, data, loading: false });
    }).catch((error: Error) => {
      if (!controller.signal.aborted) setState({ key, revision, error: error.message, loading: false });
    });
    return () => controller.abort();
  }, [key, revision, enabled]);

  // Never present the result from a prior identifier while a new request is pending.
  const current = enabled && state.key === key && state.revision === revision
    ? state : { data: undefined, error: undefined, loading: enabled };
  return { data: current.data, error: current.error, loading: current.loading,
    retry: () => setRevision(value => value + 1) };
}
