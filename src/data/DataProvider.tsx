import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { monthOf, type MonthKey } from '../domain/calc';
import { todayLocal } from '../domain/dates';
import { AuthSplash } from '../features/auth/AuthSplash';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';
import { useToast } from '../ui/toastContext';
import type { Backend } from './backend';
import { DataContext, type DataContextValue } from './dataContext';
import { DataStore } from './store';
import { useToday } from './useToday';

/**
 * Loads one user's data and keeps it in memory for every screen. Also runs
 * the repeat engine on start, when the tab comes back into focus, and at
 * midnight, as the spec asks.
 */
export function DataProvider({ backend, children }: { backend: Backend; children: ReactNode }) {
  const [store] = useState(() => new DataStore(backend));
  const state = useSyncExternalStore(store.subscribe, store.getState);
  const today = useToday();
  const [month, setMonth] = useState<MonthKey>(() => monthOf(todayLocal()));
  const toast = useToast();

  useEffect(() => {
    void store.load();
  }, [store]);

  // Any save that fails is undone on screen; say why.
  useEffect(
    () => store.onWriteError((error) => toast.show({ message: `Not saved. ${error.message}` })),
    [store, toast],
  );

  const ready = state.status === 'ready';
  // Rules change on import, sample data, resume and edits: re-run then too.
  const rules = state.data.repeatRules;
  useEffect(() => {
    if (!ready) return;
    const run = () => {
      store
        .runRepeats(todayLocal())
        .then((added) => {
          if (added > 0) {
            toast.show({
              message: `Added ${added} repeating ${added === 1 ? 'entry' : 'entries'}`,
            });
          }
        })
        .catch(() => toast.show({ message: "Couldn't add repeating entries. Try reloading." }));
    };
    run();
    const onVisible = () => {
      if (document.visibilityState === 'visible') run();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [store, ready, today, rules, toast]);

  const value = useMemo<DataContextValue>(
    () => ({ state, store, today, month, setMonth }),
    [state, store, today, month],
  );

  if (state.status === 'loading') return <AuthSplash />;
  if (state.status === 'error') {
    return (
      <main id="main" style={{ maxWidth: 520, margin: '0 auto', padding: 'var(--space-6)' }}>
        <Notice tone="error" title="Couldn't load your data">
          <p>{state.error}</p>
        </Notice>
        <div style={{ marginTop: 'var(--space-4)' }}>
          <Button onClick={() => void store.load()}>Try again</Button>
        </div>
      </main>
    );
  }

  return <DataContext value={value}>{children}</DataContext>;
}
