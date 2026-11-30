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

/**
 * Where the data lives. The app only ever talks to this interface, so moving
 * from this browser's IndexedDB to Supabase means writing one new backend.
 * Writes are upserts by id; deleting an entry is an upsert with deletedAt set.
 */
export interface Backend {
  /** Short name shown in settings, e.g. "This browser". */
  readonly label: string;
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
}
