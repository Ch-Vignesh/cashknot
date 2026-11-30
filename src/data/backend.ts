import type { Account, Entry, RepeatRule, Settings, Tag } from '../domain/types';

/** Everything one user has stored. Every figure on screen is computed from this. */
export interface Snapshot {
  accounts: Account[];
  tags: Tag[];
  /** Including soft-deleted entries: the repeat engine needs them. */
  entries: Entry[];
  repeatRules: RepeatRule[];
  settings: Settings;
}

export type BackendKind = 'browser' | 'memory' | 'account';

/**
 * Where the data lives. The app only ever talks to this interface: this
 * browser's IndexedDB (local mode), memory (tests), or the user's Supabase
 * account. Writes are upserts by id; deleting an entry is an upsert with
 * deletedAt set.
 */
export interface Backend {
  /** Short name shown in settings, e.g. "This browser". */
  readonly label: string;
  readonly kind: BackendKind;
  /**
   * Fits data from elsewhere (a backup, sample data, this browser's data)
   * to this backend before it's merged in or replaces what's there. The
   * Supabase backend gives non-UUID ids fresh UUIDs and reuses the account's
   * own tags and accounts with the same names.
   */
  prepareImport?(incoming: Snapshot, current: Snapshot): Snapshot;
  load(): Promise<Snapshot>;
  putEntries(entries: readonly Entry[]): Promise<void>;
  putAccount(account: Account): Promise<void>;
  putTag(tag: Tag): Promise<void>;
  putRepeatRule(rule: RepeatRule): Promise<void>;
  putSettings(settings: Settings): Promise<void>;
  /** Only for accounts and tags nothing refers to; the store checks first. */
  deleteAccount(id: string): Promise<void>;
  deleteTag(id: string): Promise<void>;
  /** Replaces everything, for "Import → Replace", sample data and "Delete all data". */
  replaceAll(snapshot: Snapshot): Promise<void>;
  /** What's on screen now, for backends that keep a copy on the device. */
  remember?(snapshot: Snapshot): void;
}
