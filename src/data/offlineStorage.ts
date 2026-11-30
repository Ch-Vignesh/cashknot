import { Dexie, type EntityTable } from 'dexie';
import type { Snapshot } from './backend';
import {
  createMemoryOfflineStorage,
  type OfflineStorage,
  type OutboxOp,
  type StoredOp,
} from './offlineBackend';

/**
 * The offline cache and outbox in this browser's IndexedDB, one set per
 * logged-in user. Cleared on log out.
 */

interface SnapshotRow {
  userId: string;
  snapshot: Snapshot;
  savedAt: string;
}

interface OutboxRow {
  seq?: number;
  userId: string;
  op: OutboxOp;
}

type OfflineDb = Dexie & {
  snapshots: EntityTable<SnapshotRow, 'userId'>;
  outbox: EntityTable<OutboxRow, 'seq'>;
};

let db: OfflineDb | null = null;

function open(): OfflineDb {
  if (!db) {
    db = new Dexie('cashknot-offline') as OfflineDb;
    // Never change a shipped version: add version(2) with an upgrade instead.
    db.version(1).stores({ snapshots: 'userId', outbox: '++seq, userId' });
  }
  return db;
}

function indexedDbStorage(userId: string): OfflineStorage {
  return {
    async readSnapshot() {
      return (await open().snapshots.get(userId))?.snapshot ?? null;
    },
    async writeSnapshot(snapshot) {
      await open().snapshots.put({ userId, snapshot, savedAt: new Date().toISOString() });
    },
    async readOutbox(): Promise<StoredOp[]> {
      const rows = await open().outbox.where('userId').equals(userId).sortBy('seq');
      return rows.map((row) => ({ seq: row.seq ?? 0, op: row.op }));
    },
    async append(op) {
      await open().outbox.add({ userId, op });
    },
    async remove(seq) {
      await open().outbox.delete(seq);
    },
    async clear() {
      const d = open();
      await d.transaction('rw', d.snapshots, d.outbox, async () => {
        await d.snapshots.delete(userId);
        await d.outbox.where('userId').equals(userId).delete();
      });
    },
  };
}

/**
 * IndexedDB when the browser allows it; if it's blocked (some private
 * windows), memory for this tab, so the app still works online.
 */
export function createOfflineStorage(userId: string): OfflineStorage {
  const primary = indexedDbStorage(userId);
  const fallback = createMemoryOfflineStorage();
  let useFallback = false;
  const guard =
    <A extends unknown[], R>(name: keyof OfflineStorage) =>
    async (...args: A): Promise<R> => {
      if (!useFallback) {
        try {
          return await (primary[name] as (...a: A) => Promise<R>)(...args);
        } catch {
          useFallback = true;
        }
      }
      return (fallback[name] as (...a: A) => Promise<R>)(...args);
    };
  return {
    readSnapshot: guard('readSnapshot'),
    writeSnapshot: guard('writeSnapshot'),
    readOutbox: guard('readOutbox'),
    append: guard('append'),
    remove: guard('remove'),
    clear: guard('clear'),
  };
}

/** On log out: nothing about the user stays in this browser. */
export async function clearOfflineData(userId: string): Promise<void> {
  try {
    await indexedDbStorage(userId).clear();
  } catch {
    // Storage blocked: nothing was kept.
  }
}
