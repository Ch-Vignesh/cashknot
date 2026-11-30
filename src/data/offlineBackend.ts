import type { Account, Entry, RepeatRule, Settings, Tag } from '../domain/types';
import type { Backend, Snapshot } from './backend';
import { BackendError } from './supabaseBackend';

/**
 * Offline support around the Supabase backend:
 *
 * - Every load is remembered on the device, so the app opens without internet.
 * - A save that fails only because the device is offline is queued (the
 *   "outbox") instead of being undone; the change stays on screen.
 * - The outbox is sent in order when the connection is back. Ids are UUIDs
 *   made on the device and writes are upserts, so sending twice is harmless.
 *
 * Replacing everything (import, sample data, Delete all) needs the internet.
 */

export type OutboxOp =
  | { type: 'entries'; entries: Entry[] }
  | { type: 'account'; account: Account }
  | { type: 'tag'; tag: Tag }
  | { type: 'rule'; rule: RepeatRule }
  | { type: 'settings'; settings: Settings }
  | { type: 'deleteAccount'; id: string }
  | { type: 'deleteTag'; id: string };

export interface StoredOp {
  seq: number;
  op: OutboxOp;
}

/** Where the cached snapshot and the outbox live (IndexedDB in the app, memory in tests). */
export interface OfflineStorage {
  readSnapshot(): Promise<Snapshot | null>;
  writeSnapshot(snapshot: Snapshot): Promise<void>;
  /** Oldest first. */
  readOutbox(): Promise<StoredOp[]>;
  append(op: OutboxOp): Promise<void>;
  remove(seq: number): Promise<void>;
  clear(): Promise<void>;
}

export interface SyncStatus {
  /** Changes saved on this device that haven't reached the server yet. */
  pending: number;
  /** The last request failed for lack of a connection. */
  offline: boolean;
  syncing: boolean;
}

export interface SyncingBackend extends Backend {
  syncStatus(): SyncStatus;
  subscribeSync(listener: () => void): () => void;
  /** Sends the outbox now (also safe to call when there's nothing to send). */
  sync(): Promise<void>;
  /** A queued change the server refused for good (not a connection problem). */
  onDropped(listener: (error: Error) => void): () => void;
}

export const isOfflineError = (error: unknown): boolean =>
  error instanceof BackendError && error.code === 'offline';

export function isSyncingBackend(backend: Backend): backend is SyncingBackend {
  return typeof (backend as Partial<SyncingBackend>).syncStatus === 'function';
}

function upsert<T extends { id: string }>(list: readonly T[], items: readonly T[]): T[] {
  const byId = new Map(list.map((item) => [item.id, item]));
  for (const item of items) byId.set(item.id, item);
  return [...byId.values()];
}

/** The snapshot with queued changes applied on top, as the server will have it. */
export function applyOps(snapshot: Snapshot, ops: readonly OutboxOp[]): Snapshot {
  let next = snapshot;
  for (const op of ops) {
    switch (op.type) {
      case 'entries':
        next = { ...next, entries: upsert(next.entries, op.entries) };
        break;
      case 'account':
        next = { ...next, accounts: upsert(next.accounts, [op.account]) };
        break;
      case 'tag':
        next = { ...next, tags: upsert(next.tags, [op.tag]) };
        break;
      case 'rule':
        next = { ...next, repeatRules: upsert(next.repeatRules, [op.rule]) };
        break;
      case 'settings':
        next = { ...next, settings: op.settings };
        break;
      case 'deleteAccount':
        next = { ...next, accounts: next.accounts.filter((a) => a.id !== op.id) };
        break;
      case 'deleteTag':
        next = { ...next, tags: next.tags.filter((t) => t.id !== op.id) };
        break;
    }
  }
  return next;
}

export function withOfflineSupport(
  inner: Backend,
  storage: OfflineStorage,
  { rememberDelayMs = 400 }: { rememberDelayMs?: number } = {},
): SyncingBackend {
  let status: SyncStatus = { pending: 0, offline: false, syncing: false };
  const listeners = new Set<() => void>();
  const dropListeners = new Set<(error: Error) => void>();
  const setStatus = (patch: Partial<SyncStatus>) => {
    const next = { ...status, ...patch };
    if (
      next.pending === status.pending &&
      next.offline === status.offline &&
      next.syncing === status.syncing
    ) {
      return;
    }
    status = next;
    listeners.forEach((listener) => listener());
  };

  // One thing at a time, in order: writes, flushes and loads never overlap.
  let chain: Promise<unknown> = Promise.resolve();
  function serial<T>(task: () => Promise<T>): Promise<T> {
    const run = chain.then(task, task);
    chain = run.catch(() => undefined);
    return run;
  }

  function apply(op: OutboxOp): Promise<void> {
    switch (op.type) {
      case 'entries':
        return inner.putEntries(op.entries);
      case 'account':
        return inner.putAccount(op.account);
      case 'tag':
        return inner.putTag(op.tag);
      case 'rule':
        return inner.putRepeatRule(op.rule);
      case 'settings':
        return inner.putSettings(op.settings);
      case 'deleteAccount':
        return inner.deleteAccount(op.id);
      case 'deleteTag':
        return inner.deleteTag(op.id);
    }
  }

  /** Sends queued changes oldest first; stops at the first connection failure. */
  async function flushNow(): Promise<void> {
    const ops = await storage.readOutbox();
    setStatus({ pending: ops.length });
    if (ops.length === 0) return;
    setStatus({ syncing: true });
    try {
      for (const { seq, op } of ops) {
        try {
          await apply(op);
        } catch (error) {
          if (isOfflineError(error)) {
            setStatus({ offline: true });
            return;
          }
          // Refused for good (for example it breaks a database rule): drop it
          // so the rest can go, and say so.
          const failure = error instanceof Error ? error : new Error(String(error));
          dropListeners.forEach((listener) => listener(failure));
        }
        await storage.remove(seq);
        setStatus({ pending: status.pending - 1 });
      }
      setStatus({ offline: false });
    } finally {
      setStatus({ syncing: false });
    }
  }

  function write(op: OutboxOp): Promise<void> {
    return serial(async () => {
      // Behind older queued changes: wait in line, so the order holds
      // (an account before the entries that use it).
      if (status.pending > 0) {
        await storage.append(op);
        setStatus({ pending: status.pending + 1 });
        if (!status.offline) void sync();
        return;
      }
      try {
        await apply(op);
        setStatus({ offline: false });
      } catch (error) {
        if (!isOfflineError(error)) throw error;
        await storage.append(op);
        setStatus({ pending: status.pending + 1, offline: true });
      }
    });
  }

  const sync = () => serial(flushNow);

  let rememberTimer: ReturnType<typeof setTimeout> | null = null;

  return {
    label: inner.label,
    kind: inner.kind,
    prepareImport: inner.prepareImport,

    load: () =>
      serial(async () => {
        await flushNow();
        try {
          const fresh = await inner.load();
          setStatus({ offline: false });
          const merged = applyOps(
            fresh,
            (await storage.readOutbox()).map((s) => s.op),
          );
          await storage.writeSnapshot(merged);
          return merged;
        } catch (error) {
          if (!isOfflineError(error)) throw error;
          const cached = await storage.readSnapshot();
          if (!cached) throw error;
          setStatus({ offline: true });
          return applyOps(
            cached,
            (await storage.readOutbox()).map((s) => s.op),
          );
        }
      }),

    remember(snapshot) {
      if (rememberTimer) clearTimeout(rememberTimer);
      rememberTimer = setTimeout(() => {
        rememberTimer = null;
        void storage.writeSnapshot(snapshot);
      }, rememberDelayMs);
    },

    putEntries: (entries) => write({ type: 'entries', entries: [...entries] }),
    putAccount: (account) => write({ type: 'account', account }),
    putTag: (tag) => write({ type: 'tag', tag }),
    putRepeatRule: (rule) => write({ type: 'rule', rule }),
    putSettings: (settings) => write({ type: 'settings', settings }),
    deleteAccount: (id) => write({ type: 'deleteAccount', id }),
    deleteTag: (id) => write({ type: 'deleteTag', id }),

    replaceAll: (snapshot) =>
      serial(async () => {
        await flushNow();
        if (status.pending > 0) {
          throw new BackendError(
            'This needs the internet. Your other changes are saved on this device and will sync first.',
            'offline',
          );
        }
        try {
          await inner.replaceAll(snapshot);
        } catch (error) {
          if (isOfflineError(error)) setStatus({ offline: true });
          throw error;
        }
      }),

    syncStatus: () => status,
    subscribeSync(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    sync,
    onDropped(listener) {
      dropListeners.add(listener);
      return () => {
        dropListeners.delete(listener);
      };
    },
  };
}

/** Keeps everything in memory: for tests, and when IndexedDB is blocked. */
export function createMemoryOfflineStorage(): OfflineStorage & {
  snapshot: Snapshot | null;
  outbox: StoredOp[];
} {
  let seq = 0;
  const storage = {
    snapshot: null as Snapshot | null,
    outbox: [] as StoredOp[],
    async readSnapshot() {
      return storage.snapshot ? structuredClone(storage.snapshot) : null;
    },
    async writeSnapshot(snapshot: Snapshot) {
      storage.snapshot = structuredClone(snapshot);
    },
    async readOutbox() {
      return storage.outbox.map((s) => structuredClone(s));
    },
    async append(op: OutboxOp) {
      storage.outbox.push({ seq: ++seq, op: structuredClone(op) });
    },
    async remove(removed: number) {
      storage.outbox = storage.outbox.filter((s) => s.seq !== removed);
    },
    async clear() {
      storage.snapshot = null;
      storage.outbox = [];
    },
  };
  return storage;
}
