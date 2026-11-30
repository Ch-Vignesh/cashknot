import { DEFAULT_SETTINGS, DEFAULT_TAGS } from '../db/defaults';
import type { Backend, Snapshot } from './backend';

export interface MemoryBackend extends Backend {
  /** What's "stored" right now; tests read it to check writes. */
  readonly snapshot: Snapshot;
}

function upsert<T extends { id: string }>(list: readonly T[], items: readonly T[]): T[] {
  const byId = new Map(list.map((item) => [item.id, item]));
  for (const item of items) byId.set(item.id, item);
  return [...byId.values()];
}

/**
 * Keeps data in memory only. Used by tests, and as a fallback when the
 * browser blocks IndexedDB (some private windows).
 */
export function createMemoryBackend(initial: Partial<Snapshot> = {}): MemoryBackend {
  let snapshot: Snapshot = {
    accounts: [],
    tags: [...DEFAULT_TAGS],
    entries: [],
    repeatRules: [],
    settings: { ...DEFAULT_SETTINGS },
    ...initial,
  };

  return {
    label: 'This tab only',
    kind: 'memory',
    get snapshot() {
      return snapshot;
    },
    async load() {
      return structuredClone(snapshot);
    },
    async putEntries(entries) {
      snapshot = { ...snapshot, entries: upsert(snapshot.entries, entries) };
    },
    async putAccount(account) {
      snapshot = { ...snapshot, accounts: upsert(snapshot.accounts, [account]) };
    },
    async putTag(tag) {
      snapshot = { ...snapshot, tags: upsert(snapshot.tags, [tag]) };
    },
    async putRepeatRule(rule) {
      snapshot = { ...snapshot, repeatRules: upsert(snapshot.repeatRules, [rule]) };
    },
    async putSettings(settings) {
      snapshot = { ...snapshot, settings };
    },
    async deleteAccount(id) {
      snapshot = { ...snapshot, accounts: snapshot.accounts.filter((a) => a.id !== id) };
    },
    async deleteTag(id) {
      snapshot = { ...snapshot, tags: snapshot.tags.filter((t) => t.id !== id) };
    },
    async replaceAll(next) {
      snapshot = structuredClone(next);
    },
  };
}
