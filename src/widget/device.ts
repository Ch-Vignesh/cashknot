import type { Entry } from '../domain/types';
import { WidgetError, type Api, type Session } from './api';
import type { WidgetData } from './summary';

/**
 * What the widget keeps on the phone: the session (in the Keychain), the last
 * data it loaded (so it shows numbers offline), and an outbox of entries
 * added offline. An entry always goes into the outbox first, so it's never
 * lost; the outbox is sent on every run that has a connection.
 */

/** Small synchronous storage: files in Scriptable, a Map in tests. */
export interface KeyValue {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

export interface SessionStore {
  get(): Session | null;
  set(session: Session): void;
  clear(): void;
}

const CACHE = 'cache.json';
const OUTBOX = 'outbox.json';

interface Cached {
  userId: string;
  savedAt: string;
  data: WidgetData;
}

function readJson<T>(kv: KeyValue, key: string): T | null {
  const text = kv.get(key);
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

export function readOutbox(kv: KeyValue): Entry[] {
  return readJson<Entry[]>(kv, OUTBOX) ?? [];
}

function writeOutbox(kv: KeyValue, entries: readonly Entry[]): void {
  if (entries.length === 0) kv.remove(OUTBOX);
  else kv.set(OUTBOX, JSON.stringify(entries));
}

/** The loaded data with entries still waiting in the outbox on top. */
export function withOutbox(data: WidgetData, outbox: readonly Entry[]): WidgetData {
  if (outbox.length === 0) return data;
  const byId = new Map(data.entries.map((e) => [e.id, e]));
  for (const entry of outbox) byId.set(entry.id, entry);
  return { ...data, entries: [...byId.values()] };
}

/** Sends the outbox. Entries the server refuses for good are dropped and named. */
export async function flushOutbox(
  api: Api,
  session: Session,
  kv: KeyValue,
): Promise<{ sent: number; dropped: string[] }> {
  const outbox = readOutbox(kv);
  if (outbox.length === 0) return { sent: 0, dropped: [] };
  try {
    await api.putEntries(session, outbox);
    writeOutbox(kv, []);
    return { sent: outbox.length, dropped: [] };
  } catch (error) {
    if (!(error instanceof WidgetError) || error.code !== 'server') throw error;
  }
  // One of them is refused: send them one by one and drop only that one.
  const left: Entry[] = [];
  const dropped: string[] = [];
  let sent = 0;
  for (const entry of outbox) {
    try {
      await api.putEntries(session, [entry]);
      sent += 1;
    } catch (error) {
      if (error instanceof WidgetError && error.code === 'server')
        dropped.push(entry.title || 'An entry');
      else left.push(entry);
    }
  }
  writeOutbox(kv, left);
  return { sent, dropped };
}

export type LoadState = 'ok' | 'offline' | 'signed-out';

export interface Loaded {
  state: LoadState;
  data: WidgetData | null;
  /** Entries added on this phone that haven't reached the server. */
  pending: number;
  /** When the data shown was loaded (ISO), or null. */
  updatedAt: string | null;
}

/**
 * Everything a run needs: a fresh session, the outbox sent, the latest data
 * (or the last saved copy when offline), with waiting entries on top.
 */
export async function loadForWidget(
  api: Api,
  kv: KeyValue,
  sessions: SessionStore,
  fromDate: string,
): Promise<Loaded> {
  let session = sessions.get();
  if (!session)
    return { state: 'signed-out', data: null, pending: readOutbox(kv).length, updatedAt: null };

  const cached = (): Loaded => {
    const copy = readJson<Cached>(kv, CACHE);
    const usable = copy && copy.userId === session?.userId ? copy : null;
    const outbox = readOutbox(kv);
    return {
      state: 'offline',
      data: usable ? withOutbox(usable.data, outbox) : null,
      pending: outbox.length,
      updatedAt: usable?.savedAt ?? null,
    };
  };

  try {
    session = await api.fresh(session);
    sessions.set(session);
    await flushOutbox(api, session, kv);
    const data = await api.load(session, fromDate);
    const savedAt = new Date().toISOString();
    kv.set(CACHE, JSON.stringify({ userId: session.userId, savedAt, data } satisfies Cached));
    const outbox = readOutbox(kv);
    return {
      state: 'ok',
      data: withOutbox(data, outbox),
      pending: outbox.length,
      updatedAt: savedAt,
    };
  } catch (error) {
    if (error instanceof WidgetError && error.code === 'signed-out') {
      sessions.clear();
      return { state: 'signed-out', data: null, pending: readOutbox(kv).length, updatedAt: null };
    }
    if (error instanceof WidgetError && error.code === 'offline') return cached();
    throw error;
  }
}

/** Saves an entry: into the outbox first, then sent straight away if possible. */
export async function saveEntry(
  api: Api,
  kv: KeyValue,
  sessions: SessionStore,
  entry: Entry,
): Promise<{ synced: boolean }> {
  writeOutbox(kv, [...readOutbox(kv), entry]);
  const session = sessions.get();
  if (!session) return { synced: false };
  try {
    const live = await api.fresh(session);
    sessions.set(live);
    await flushOutbox(api, live, kv);
    return { synced: !readOutbox(kv).some((e) => e.id === entry.id) };
  } catch (error) {
    if (error instanceof WidgetError && (error.code === 'offline' || error.code === 'signed-out')) {
      return { synced: false };
    }
    throw error;
  }
}

/** Signing out of the widget forgets the session and the saved copy (not the outbox). */
export function forgetDevice(kv: KeyValue, sessions: SessionStore): void {
  sessions.clear();
  kv.remove(CACHE);
}
