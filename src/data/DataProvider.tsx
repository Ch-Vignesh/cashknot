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

  // Offline queue: send it when the connection is back, and say when it's done.
  useEffect(() => {
    const sync = store.syncing;
    if (!sync) return;
    // The most changes seen waiting since the last "Synced" message.
    let waiting = sync.syncStatus().pending;
    const offStatus = sync.subscribeSync(() => {
      const now = sync.syncStatus();
      waiting = Math.max(waiting, now.pending);
      if (waiting > 0 && now.pending === 0 && !now.offline && !now.syncing) {
        toast.show({
          message: `Synced ${waiting} ${waiting === 1 ? 'change' : 'changes'} made offline.`,
        });
        waiting = 0;
      }
    });
    const offDropped = sync.onDropped((error) =>
      toast.show({ message: `A change made offline couldn't be saved: ${error.message}` }),
    );
    const trySync = () => {
      if (sync.syncStatus().pending > 0) void sync.sync();
    };
    window.addEventListener('online', trySync);
    const timer = window.setInterval(trySync, 30_000);
    return () => {
      offStatus();
      offDropped();
      window.removeEventListener('online', trySync);
      window.clearInterval(timer);
    };
  }, [store, toast]);

  // Back in the tab: pick up changes made in the widget or on another device.
  useEffect(() => {
    if (!store.syncing) return;
    let lastRefresh = Date.now();
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || Date.now() - lastRefresh < 20_000) return;
      lastRefresh = Date.now();
      void store.refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [store]);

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
